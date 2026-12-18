// AI, connection probes and visual transcription share this cancellation boundary.
const pending = new Set()

export function startRequest() {
  const controller = new AbortController()
  pending.add(controller)
  controller.signal.addEventListener('abort', () => pending.delete(controller), { once: true })
  return controller
}

export function finishRequest(controller) {
  pending.delete(controller)
}

export function cancelRequests() {
  for (const controller of pending) controller.abort()
}
