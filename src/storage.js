/**
 * App state kept on the phone: the knowledge map, conversations and settings.
 *
 * Secrets are kept separately from preferences. In browsers they never leave memory
 * except for the authorized AI requests. Backups and restores omit settings.
 */
import { useSyncExternalStore } from 'react'
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { emptyStore, mergeNodes } from './graph.js'
import { DEFAULT_PROVIDER, PROVIDERS, providerById } from './providers.js'
import { publicSettings, loadKeys, saveKeys, eraseKeys } from './vault.js'
import { makeBackup, prepareImport } from './backup.js'
import { cancelRequests } from './requests.js'
import { clearSharedFiles } from './native.js'
import { setLanguage } from './i18n.js'

const K_KNOWLEDGE = 'tt.knowledge.v1'
const K_BACKUP = 'tt.rollback.v2'
const K_PENDING = 'tt.import.pending'
const K_SETTINGS = 'tt.settings.v1'
const K_CHAT_INDEX = 'tt.chats.v1'
const K_CHAT = id => `tt.chat.${id}`

export const DEFAULT_SETTINGS = {
  /** 'system' | 'zh' | 'en' */
  language: 'system',
  /** Which AI service to use (see providers.js). */
  provider: DEFAULT_PROVIDER,
  /** Per service: { apiKey, model, baseUrl }; switching services keeps each key. */
  providers: {},
}

/** Settings saved by version 1.0 kept one DeepSeek key, address and model at the top level. */
export function migrateSettings(saved) {
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_SETTINGS }
  const { apiKey, baseUrl, model, ...rest } = saved
  const out = { ...DEFAULT_SETTINGS, ...rest, providers: { ...(rest.providers ?? {}) } }
  if (rest.provider !== 'openai' && (apiKey || model || (baseUrl && baseUrl !== 'https://api.deepseek.com'))) {
    const legacyModel = model === 'deepseek-chat' || model === 'deepseek-reasoner' ? '' : model
    out.providers.deepseek = { apiKey: apiKey ?? '', model: legacyModel ?? '', baseUrl: baseUrl === 'https://api.deepseek.com' ? '' : baseUrl ?? '', ...out.providers.deepseek }
  }
  if (!PROVIDERS.some(p => p.id === out.provider)) out.provider = DEFAULT_PROVIDER
  delete out.providers.openai
  return out
}

const native = Capacitor.isNativePlatform()

async function getRaw(key) {
  if (native) return (await Preferences.get({ key })).value
  try { return localStorage.getItem(key) } catch { return null }
}

async function setRaw(key, value) {
  if (native) return Preferences.set({ key, value })
  localStorage.setItem(key, value)
}

async function removeRaw(key) {
  if (native) return Preferences.remove({ key })
  localStorage.removeItem(key)
}

const parse = (raw, fallback) => {
  try {
    const value = JSON.parse(raw)
    return value ?? fallback
  } catch {
    return fallback
  }
}

let state = {
  ready: false,
  vaultError: false,
  storageError: false,
  hasBackup: false,
  restoring: false,
  knowledge: emptyStore(),
  settings: DEFAULT_SETTINGS,
  /** id -> conversation */
  chats: {},
  /** id -> { content, status } while a reply is being generated */
  live: {},
}
const listeners = new Set()

function set(patch) {
  state = { ...state, ...patch }
  listeners.forEach(fn => fn())
}

export function getState() {
  return state
}

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Subscribe a component to part of the state. */
export function useApp(selector) {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state))
}

// Writes are queued per key so the newest value always lands last.
const pending = new Map()
let flushing = Promise.resolve()
let vaultRevision = 0
function persist(key, value) {
  pending.set(key, value)
  flushing = flushing.then(async () => {
    if (!pending.has(key)) return
    const v = pending.get(key)
    pending.delete(key)
    if (v === undefined) await removeRaw(key)
    else await setRaw(key, JSON.stringify(v))
  }).catch(() => set({ storageError: true }))
}

/** Load everything from storage. Call once before rendering. */
export async function loadState() {
  const saved = parse(await getRaw(K_SETTINGS), null)
  const migrated = migrateSettings(saved)
  let settings
  try {
    settings = await loadKeys(migrated)
  } catch {
    // A locked or unavailable vault must never cause plaintext storage.
    settings = await loadKeys(migrated, null)
    set({ vaultError: true })
  }
  if (saved) {
    try { await setRaw(K_SETTINGS, JSON.stringify(publicSettings(settings))) }
    catch {
      set({ storageError: true })
      try { await removeRaw(K_SETTINGS) } catch {}
    }
  }
  const hasBackup = !!(await getRaw(K_BACKUP))
  if (hasBackup && await getRaw(K_PENDING)) {
    try {
      await writeLearning(JSON.parse(await getRaw(K_BACKUP)))
      await removeRaw(K_PENDING)
    } catch { set({ storageError: true }) }
  }
  const knowledge = parse(await getRaw(K_KNOWLEDGE), null)
  setLanguage(settings.language)
  const index = parse(await getRaw(K_CHAT_INDEX), [])
  const chats = {}
  for (const id of Array.isArray(index) ? index : []) {
    const chat = parse(await getRaw(K_CHAT(id)), null)
    if (chat && chat.id === id) chats[id] = chat
  }
  set({
    ready: true, hasBackup,
    knowledge: knowledge && typeof knowledge.nodes === 'object' ? knowledge : emptyStore(),
    settings,
    chats,
  })
}

// ---- knowledge map ---------------------------------------------------------

export function setKnowledge(knowledge) {
  set({ knowledge })
  persist(K_KNOWLEDGE, knowledge)
}

/** Remove a goal from the list; its nodes and mastery stay in the map. */
export function forgetGoal(goalId) {
  const k = state.knowledge
  const goals = { ...(k.goals ?? {}) }
  delete goals[goalId]
  // Maps without a recorded goal list infer goals from sink nodes; record the rest explicitly.
  setKnowledge({ ...k, goals, hidden: [...new Set([...(k.hidden ?? []), goalId])] })
}

// ---- settings --------------------------------------------------------------

/** Change the key, model or address of one AI service. */
export function updateProvider(id, patch) {
  if (!PROVIDERS.some(p => p.id === id)) return
  const old = state.settings.providers[id] ?? {}
  const preset = providerById(id)
  const changedUrl = 'baseUrl' in patch && (patch.baseUrl || preset.baseUrl) !== (old.baseUrl || preset.baseUrl)
  const own = { ...old, ...patch }
  if (changedUrl && old.apiKey) own.apiKey = ''
  updateSettings({ providers: { ...state.settings.providers, [id]: own } })
  if ('apiKey' in patch || (changedUrl && old.apiKey)) {
    const revision = ++vaultRevision
    flushing = flushing.then(async () => {
      // Coalesce keystrokes. A subsequent clear is queued after pending native writes.
      if (revision !== vaultRevision) return
      await saveKeys(state.settings)
      set({ vaultError: false })
    }).catch(() => set({ vaultError: true }))
  }
}

export function updateSettings(patch) {
  const settings = { ...state.settings, ...patch }
  if (patch.language !== undefined) setLanguage(settings.language)
  set({ settings })
  persist(K_SETTINGS, publicSettings(settings))
}

// ---- conversations ---------------------------------------------------------

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

function saveIndex(chats) {
  persist(K_CHAT_INDEX, Object.keys(chats))
}

export function createChat({ goals = [], title = '' } = {}) {
  const now = Date.now()
  const chat = { id: newId(), title, goals, messages: [], createdAt: now, updatedAt: now }
  const chats = { ...state.chats, [chat.id]: chat }
  set({ chats })
  saveIndex(chats)
  persist(K_CHAT(chat.id), chat)
  return chat
}

export function updateChat(id, change) {
  const old = state.chats[id]
  if (!old) return undefined
  const chat = { ...change(old), updatedAt: Date.now() }
  set({ chats: { ...state.chats, [id]: chat } })
  persist(K_CHAT(id), chat)
  return chat
}

/** After a merge: every conversation that showed `fromId` as a goal shows `intoId` instead. */
export function replaceGoalEverywhere(fromId, intoId, intoName) {
  for (const chat of Object.values(state.chats)) {
    if (!chat.goals.some(g => g.id === fromId) && !chat.taskIds?.includes(fromId)) continue
    updateChat(chat.id, c => ({
      ...c,
      ...(c.taskIds ? { taskIds: [...new Set(c.taskIds.map(id => id === fromId ? intoId : id))] } : {}),
      goals: c.goals.map(g => (g.id === fromId ? { id: intoId, name: intoName } : g)).filter((g, i, all) => all.findIndex(x => x.id === g.id) === i),
    }))
  }
}

/** Merge two knowledge points by hand (from a node's detail card). */
export function mergeKnowledge(fromId, intoId) {
  const next = mergeNodes(state.knowledge, fromId, intoId)
  setKnowledge(next)
  replaceGoalEverywhere(fromId, intoId, next.nodes[intoId].name)
  return next.nodes[intoId]
}

export function deleteChat(id) {
  const chats = { ...state.chats }
  delete chats[id]
  set({ chats })
  saveIndex(chats)
  persist(K_CHAT(id), undefined)
}

/** Most recently used conversation that already shows this goal. */
export function chatForGoal(goalId) {
  return Object.values(state.chats)
    .filter(c => c.goals.some(g => g.id === goalId))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0]
}

export function setLive(id, value) {
  const live = { ...state.live }
  if (value === null) delete live[id]
  else live[id] = value
  set({ live })
}

// ---- whole-app data --------------------------------------------------------

export function exportData(includeChats = true) {
  return makeBackup(state, includeChats)
}

async function keys() {
  return native ? (await Preferences.keys()).keys : Object.keys(localStorage)
}

async function writeLearning({ knowledge, chats }) {
  // Delete obsolete chat records first so a rollback can also recover after quota exhaustion.
  for (const key of await keys()) {
    if (key.startsWith('tt.chat.') && !Object.hasOwn(chats, key.slice(8))) await removeRaw(key)
  }
  await setRaw(K_KNOWLEDGE, JSON.stringify(knowledge))
  for (const chat of Object.values(chats)) await setRaw(K_CHAT(chat.id), JSON.stringify(chat))
  await setRaw(K_CHAT_INDEX, JSON.stringify(Object.keys(chats)))
}

async function exclusive(job) {
  if (state.restoring) throw new Error('busy')
  set({ restoring: true })
  cancelRequests()
  try {
    await flushing
    return await job()
  } finally { set({ restoring: false }) }
}

export async function importData(input, mode = 'merge') {
  return exclusive(async () => {
    const before = { knowledge: state.knowledge, chats: state.chats }
    const { knowledge, chats, summary } = prepareImport(before, input, mode)
    // A durable snapshot must exist before the first destructive write.
    await setRaw(K_BACKUP, JSON.stringify(before))
    set({ hasBackup: true })
    await setRaw(K_PENDING, '1')
    try {
      await writeLearning({ knowledge, chats })
      await removeRaw(K_PENDING)
    } catch (error) {
      await writeLearning(before)
      await removeRaw(K_PENDING)
      throw error
    }
    set({ knowledge, chats, live: {} })
    return summary
  })
}

export async function undoImport() {
  return exclusive(async () => {
    const previous = JSON.parse(await getRaw(K_BACKUP))
    if (!previous) throw new Error('missing snapshot')
    await setRaw(K_PENDING, '1')
    await writeLearning(previous)
    await removeRaw(K_PENDING)
    await removeRaw(K_BACKUP)
    set({ ...previous, live: {}, hasBackup: false })
  })
}

export async function clearAll(keepSettings = false) {
  return exclusive(async () => {
    const failures = []
    const attempt = async fn => { try { await fn() } catch { failures.push(true) } }
    // Never erase unrelated storage owned by other applications on the same origin.
    if (!keepSettings) {
      await attempt(eraseKeys)
      await attempt(() => removeRaw(K_SETTINGS))
    }
    await attempt(async () => {
      for (const key of await keys()) {
        if (key.startsWith('tt.') && key !== K_SETTINGS) await attempt(() => removeRaw(key))
      }
    })
    await attempt(clearSharedFiles)
    if (!keepSettings) setLanguage(DEFAULT_SETTINGS.language)
    set({
      knowledge: emptyStore(), chats: {}, live: {}, hasBackup: false,
      ...(keepSettings ? {} : { settings: { ...DEFAULT_SETTINGS, providers: {} }, vaultError: false }),
      storageError: !!failures.length,
    })
    if (failures.length) throw new Error('incomplete erase')
  })
}
