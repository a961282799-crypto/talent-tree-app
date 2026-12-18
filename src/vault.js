import { Capacitor, registerPlugin } from '@capacitor/core'
import { PROVIDERS, DEFAULT_PROVIDER } from './providers.js'

const nativeVault = Capacitor.isNativePlatform() ? registerPlugin('TalentVault') : null

// Settings are a strict allow-list. Secrets must never reach Preferences, localStorage or backups.
export function publicSettings(settings) {
  const providers = {}
  for (const { id } of PROVIDERS) {
    const own = settings.providers?.[id]
    if (!own) continue
    const { baseUrl, model, visionModel } = own
    // Do not write URL credentials or query tokens into ordinary settings.
    const safeUrl = typeof baseUrl === 'string' && !/[?#@]/.test(baseUrl) ? baseUrl : ''
    providers[id] = { baseUrl: safeUrl, model, visionModel }
  }
  return {
    language: settings.language, onboarded: settings.onboarded,
    provider: PROVIDERS.some(p => p.id === settings.provider) ? settings.provider : DEFAULT_PROVIDER,
    providers,
  }
}

function secrets(settings) {
  const records = {}
  for (const { id, baseUrl } of PROVIDERS) {
    const own = settings.providers?.[id]
    if (own?.apiKey && !/[?#@]/.test(own.baseUrl || '')) records[id] = { key: own.apiKey, url: own.baseUrl || baseUrl }
  }
  return records
}

export async function saveKeys(settings, vault = nativeVault) {
  if (!vault) return // browsers keep keys in this page's memory only
  const records = secrets(settings)
  if (!Object.keys(records).length) return vault.erase()
  const value = JSON.stringify(records)
  await vault.write({ value })
  if ((await vault.read())?.value !== value) throw new Error('vault_verify')
}

// Never bind a credential to another endpoint, even after an interrupted settings change.
export async function loadKeys(settings, vault = nativeVault) {
  const safe = publicSettings(settings)
  const old = secrets(settings)
  const stored = vault ? JSON.parse((await vault.read())?.value || '{}') : {}
  for (const { id, baseUrl } of PROVIDERS) {
    const entry = old[id] || stored[id]
    const own = safe.providers[id] ?? {}
    if (typeof entry?.key === 'string' && entry.key && entry.url === (own.baseUrl || baseUrl)) {
      safe.providers[id] = { ...own, apiKey: entry.key }
    }
  }
  if (Object.keys(old).length || stored.openai) await saveKeys(safe, vault)
  return safe
}

export async function eraseKeys() {
  if (nativeVault) await nativeVault.erase()
}
