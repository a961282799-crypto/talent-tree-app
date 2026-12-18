import { findCycle, goalsOf, NODE_TYPES, topoOrder } from './graph.js'

const invalid = () => { throw new Error('invalid backup') }
const check = ok => { if (!ok) invalid() }
const record = v => v && typeof v === 'object' && !Array.isArray(v)
const nodeId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9_]{0,63}$/.test(id) && !(id in Object.prototype)
const chatId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id) && !(id in Object.prototype)
const clean = (key, v) => {
  if (['__proto__', 'constructor', 'prototype'].includes(key)) invalid()
  if (record(v) && v.id === key && (Array.isArray(v.prerequisites) || Array.isArray(v.messages) || typeof v.name === 'string')) return v
  if (['apiKey', 'api_key', 'authorization', 'reasoning', 'settings', 'thumb', 'scans', 'image', 'recipient'].includes(key)) return undefined
  return v
}

/** Export visible learning data, never provider configuration or original files. */
export function makeBackup({ knowledge, chats, settings }, includeChats = true) {
  const data = { app: 'talent-tree', version: 2, exportedAt: new Date().toISOString(), knowledge }
  if (includeChats) data.chats = chats
  const keys = Object.values(settings?.providers ?? {}).map(p => p.apiKey).filter(k => k?.length >= 6)
  const json = JSON.stringify(data, (key, value) => {
    let v = clean(key, value)
    if (typeof v === 'string') for (const secret of keys) v = v.replaceAll(secret, '[redacted]')
    return v
  })
  return JSON.parse(json)
}

function validateKnowledge(knowledge) {
  check(record(knowledge) && record(knowledge.nodes) && (knowledge.version ?? 1) === 1)
  const { nodes, goals, hidden } = knowledge
  for (const [id, n] of Object.entries(nodes)) {
    check(nodeId(id) && record(n) && id === n.id && typeof n.name === 'string' && n.name.trim())
    check(Array.isArray(n.prerequisites) && n.prerequisites.every(p => nodeId(p) && Object.hasOwn(nodes, p)))
    check(n.type === undefined || NODE_TYPES.includes(n.type))
    check(n.mastery === undefined || [0, 1, 2, 3].includes(n.mastery))
    for (const key of ['summary','hook']) check(n[key] === undefined || typeof n[key] === 'string')
    if (n.aliases !== undefined) check(Array.isArray(n.aliases) && n.aliases.every(x => typeof x === 'string'))
    if (n.glossary !== undefined) check(Array.isArray(n.glossary) && n.glossary.every(x => typeof x?.term === 'string' && typeof x.meaning === 'string'))
    if (n.history !== undefined) check(Array.isArray(n.history) && n.history.every(h => record(h) && typeof h.evidence === 'string' && [0,1,2,3].includes(h.level)))
  }
  check(!findCycle(nodes))
  if (goals !== undefined) {
    check(record(goals))
    for (const [id, g] of Object.entries(goals)) check(nodeId(id) && g?.id === id && Object.hasOwn(nodes, id))
  }
  if (hidden !== undefined) check(Array.isArray(hidden) && hidden.every(nodeId))
}

function validateChats(chats) {
  check(record(chats))
  for (const [id, c] of Object.entries(chats)) {
    check(chatId(id) && id === c?.id && typeof c.title === 'string')
    check(Array.isArray(c.goals) && c.goals.every(g => nodeId(g?.id) && typeof g.name === 'string'))
    if (c.taskIds !== undefined) check(Array.isArray(c.taskIds) && c.taskIds.every(nodeId))
    for (const key of ['createdAt', 'updatedAt']) if (c[key] !== undefined) check(Number.isFinite(c[key]))
    check(Array.isArray(c.messages))
    for (const m of c.messages) {
      check(record(m) && ['user','assistant','error','tool'].includes(m.role) && typeof m.content === 'string')
      check(m.task === undefined || typeof m.task === 'string')
      if (m.at !== undefined) check(Number.isFinite(m.at))
      check(m.label === undefined || typeof m.label === 'string')
      if (m.attachments !== undefined) check(Array.isArray(m.attachments) && m.attachments.every(a => record(a) && typeof a.name === 'string' && ['image','pdf'].includes(a.kind)))
      if (m.display) {
        if (m.display.level !== undefined) check([0, 1, 2, 3].includes(m.display.level))
        check(record(m.display))
        if (m.display.type === 'plan') check(nodeId(m.display.goal?.id) && typeof m.display.goal.name === 'string')
        for (const k of ['name','into','from','message']) if (m.display[k] !== undefined) check(typeof m.display[k] === 'string')
      }
    }
  }
}

// A legacy raw graph or v1 backup contains no conversations. Replacing such a
// graph keeps existing conversations, which can still be read on this device.
export function parseBackup(input) {
  const obj = JSON.parse(JSON.stringify(input), clean)
  check(record(obj) && (!('app' in obj) || obj.app === 'talent-tree') && [1, 2].includes(obj.version ?? 1))
  const k = obj.knowledge ?? obj
  validateKnowledge(k)
  const knowledge = { version: 1, nodes: k.nodes }
  if (k.goals) knowledge.goals = k.goals
  if (k.hidden) knowledge.hidden = k.hidden
  const chats = obj.version === 2 ? obj.chats : undefined
  if (chats !== undefined) validateChats(chats)
  return { knowledge, chats }
}

function freeId(id, used) {
  for (let i = 2; ; i++) {
    const suffix = '_copy' + i
    const next = id.slice(0, 64 - suffix.length) + suffix
    if (!used.has(next)) { used.add(next); return next }
  }
}

function remapChat(chat, id, resolve) {
  const goal = g => ({ ...g, id: resolve(g.id) })
  return { ...chat, id, goals: chat.goals.map(goal),
    ...(chat.taskIds ? { taskIds: chat.taskIds.map(resolve) } : {}), messages: chat.messages.map(m => {
    const message = { ...m }
    // Imported history remains visible locally. It cannot authorize a network replay.
    delete message.recipient
    if (message.task) message.task = message.task.split(',').map(resolve).join(',')
    if (message.display) {
      const d = { ...message.display }
      if (d.goal) d.goal = goal(d.goal)
      for (const key of ['id', 'intoId', 'fromId']) if (d[key]) d[key] = resolve(d[key])
      message.display = d
    }
    return message
  }) }
}

export function prepareImport(current, input, mode = 'merge') {
  const data = parseBackup(input)
  const incoming = data.knowledge
  const added = Object.keys(incoming.nodes)
  // Local thumbnails and private model fields are intentionally absent from a backup.
  // Compare the transferable representation to keep round trips idempotent.
  const same = (a, b) => JSON.stringify(a, clean) === JSON.stringify(b, clean)
  const summary = { points: added.length, chats: Object.keys(data.chats ?? {}).length, conflicts: 0, duplicates: 0 }
  if (mode === 'replace') {
    const chats = data.chats === undefined ? current.chats : Object.fromEntries(
      Object.entries(data.chats).map(([id, chat]) => [id, remapChat(chat, id, x => x)]))
    return { knowledge: incoming, chats, summary }
  }
  check(mode === 'merge')
  const local = current.knowledge
  const nodes = { ...local.nodes }
  const used = new Set([...Object.keys(nodes), ...added])
  const remap = new Map()
  const resolve = x => remap.get(x) ?? x
  // Process prerequisites first, so a copied child never silently points into a different tree.
  for (const id of topoOrder(incoming.nodes, new Set(added))) {
    const source = incoming.nodes[id]
    const n = { ...source, prerequisites: source.prerequisites.map(resolve) }
    if (nodes[id]) {
      if (same(nodes[id], n)) { summary.duplicates++; continue }
      remap.set(id, freeId(id, used))
      summary.conflicts++
    }
    nodes[resolve(id)] = { ...n, id: resolve(id) }
  }
  const goals = Object.fromEntries(goalsOf(local).map(g => [g.id, g]))
  for (const g of goalsOf(incoming)) {
    const id = resolve(g.id)
    if (!goals[id]) goals[id] = { ...g, id }
  }
  const hidden = new Set(local.hidden ?? [])
  for (const id of incoming.hidden ?? []) if (!local.nodes[resolve(id)]) hidden.add(resolve(id))
  const knowledge = { version: 1, nodes, goals, hidden: [...hidden] }
  validateKnowledge(knowledge)
  const chats = { ...current.chats }
  const taken = new Set([...Object.keys(chats), ...Object.keys(data.chats ?? {})])
  for (const [id, c] of Object.entries(data.chats ?? {})) {
    const mapped = remapChat(c, id, resolve)
    if (chats[id] && same(remapChat(chats[id], id, x => x), mapped)) { summary.duplicates++; continue }
    const next = chats[id] ? freeId(id, taken) : id
    if (next !== id) summary.conflicts++
    chats[next] = { ...mapped, id: next }
  }
  return { knowledge, chats, summary }
}

// Fixed parameters keep untrusted files from controlling KDF cost.
const base64 = bytes => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
const unbase64 = s => Uint8Array.from(atob(s), x => x.charCodeAt(0))
async function derive(password, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt }, raw,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt','decrypt'])
}
export async function encodeBackup(data, password = '') {
  const json = JSON.stringify(data)
  if (!password) return json
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(password, salt), new TextEncoder().encode(json))
  return JSON.stringify({ app: 'talent-tree', encrypted: 1, salt: base64(salt), iv: base64(iv), payload: base64(new Uint8Array(cipher)) })
}
export async function decodeBackup(obj, password = '') {
  if (!obj?.encrypted) return obj
  check(obj.app === 'talent-tree' && obj.encrypted === 1 && password)
  const salt = unbase64(obj.salt), iv = unbase64(obj.iv)
  check(salt.length === 16 && iv.length === 12)
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await derive(password, salt), unbase64(obj.payload))
  return JSON.parse(new TextDecoder().decode(data))
}
