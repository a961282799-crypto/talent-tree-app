import { buildSnapshot, closure, describeSnapshot, normalizeName, validatePlan } from './graph.js'
import { executeTool } from './tutor.js'

// Chat history may contain several successive plans. Only the active goal and
// its prerequisites belong to a normal request. A batch review opts into its due points.
export function taskIds(chat) {
  return chat.taskIds ?? chat.goals.slice(-1).map(g => g.id)
}

export function taskKnowledge(knowledge, ids) {
  const roots = ids.filter(id => Object.hasOwn(knowledge.nodes, id))
  const allowed = closure(knowledge, roots)
  return { version: 1, nodes: Object.fromEntries([...allowed].map(id => [id, knowledge.nodes[id]])) }
}

export function taskHistory(chat, recipient) {
  const ids = taskIds(chat).join(',')
  const last = chat.messages.findLastIndex(m => m.role === 'user')
  if (last < 0) return []
  const out = []
  let include = false
  for (let i = 0; i < last; i++) {
    const m = chat.messages[i]
    if (m.role === 'user') {
      include = m.recipient === recipient && m.task === ids
      // Attachment text is authorized for the turn which selected it, not for silent replay.
      if (include && m.attachments?.length) {
        if (m.label) out.push({ role: 'user', content: m.label })
        else include = false
      } else if (include) out.push(m)
    } else if (include && m.role === 'assistant' && !m.tool_calls?.length && m.content) {
      out.push({ role: 'assistant', content: m.content })
    }
  }
  // This turn's tool calls and responses are paired, even for thinking models.
  return [...out, ...chat.messages.slice(last)]
}

export function runTaskTool(name, args, { knowledge, chat, ...other }) {
  const ids = taskIds(chat)
  const scoped = taskKnowledge(knowledge, ids)
  const allowed = id => typeof id === 'string' && Object.hasOwn(scoped.nodes, id)
  const goals = ids.filter(allowed).map(id => ({ id, name: scoped.nodes[id].name }))
  const denied = () => ({
    text: 'Error: outside the current task. Use only the current tree or provide a self-contained plan with distinct ids.',
    knowledge, goals: chat.goals, taskIds: ids, display: { type: 'error', message: 'outside task' },
  })
  if (name === 'techtree_view') {
    if (args?.goal_id !== undefined && !allowed(args.goal_id)) return denied()
    const result = executeTool(name, args, { ...other, knowledge: scoped, goals })
    return { ...result, knowledge, goals: chat.goals, taskIds: ids }
  }
  if (name === 'techtree_record' && !allowed(args?.node_id)) return denied()
  if (name === 'techtree_merge' && (!allowed(args?.from_id) || !allowed(args?.into_id))) return denied()
  if (name === 'techtree_plan') {
    // New plans may reuse a point by exact name locally. Guessing a foreign id alone is insufficient.
    let plan
    try { plan = validatePlan(args) }
    catch (error) {
      const message = error.message
      return { ...denied(), text: 'Error: ' + message, display: { type: 'error', message } }
    }
    const supplied = new Set(plan.nodes.map(n => n.id))
    for (const node of plan.nodes) {
      const old = knowledge.nodes[node.id]
      if (node.id in Object.prototype) return denied()
      if (old && !allowed(node.id) && normalizeName(old.name) !== normalizeName(node.name)) return denied()
      if (node.prerequisites.some(p => !allowed(p) && !supplied.has(p))) return denied()
    }
  }
  const result = executeTool(name, args, { ...other, knowledge, goals })
  if (result.display.type === 'error') {
    if (name === 'techtree_plan' || name === 'techtree_merge') return denied()
    return { ...result, goals: chat.goals, taskIds: ids }
  }
  let nextIds = ids
  let allGoals = chat.goals
  if (result.display.type === 'plan') {
    const goal = result.display.goal
    nextIds = [goal.id]
    allGoals = [...chat.goals.filter(g => g.id !== goal.id), goal]
    // Global near-duplicate candidates and unrelated goals must not appear in a tool response.
    const snapshot = buildSnapshot(result.knowledge, [goal], other.now)
    result.text = describeSnapshot(snapshot, other.now)
    result.display.total = snapshot.nodes.length
    result.display.lit = snapshot.nodes.filter(n => n.mastery >= 1).length
  } else if (result.display.type === 'merge') {
    const { fromId, intoId, into } = result.display
    nextIds = [...new Set(ids.map(id => id === fromId ? intoId : id))]
    allGoals = chat.goals.map(g => g.id === fromId ? { id: intoId, name: into } : g)
      .filter((g, i, list) => list.findIndex(other => other.id === g.id) === i)
  }
  return { ...result, goals: allGoals, taskIds: nextIds }
}
