import { useState } from 'react'
import { updateProvider, updateSettings, useApp } from '../storage.js'
import { ConnectionTest, ProviderGuide } from './ProviderGuide.jsx'
import { DataControls } from './DataControls.jsx'
import { PrivacyNotice } from './PrivacyNotice.jsx'
import { PROVIDERS, activeAI, providerById, providerName } from '../providers.js'
import { fill, lang, t } from '../i18n.js'
import { confirmAction } from '../native.js'

const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0'
const LANGUAGES = [
  { id: 'system', label: () => t('settings.language.system') },
  { id: 'zh', label: () => '简体中文' },
  { id: 'en', label: () => 'English' },
]

export function Settings({ updates }) {
  const settings = useApp(s => s.settings)
  const [show, setShow] = useState(false)
  const preset = providerById(settings.provider)
  const active = activeAI(settings)
  const own = settings.providers?.[preset.id] ?? {}
  const custom = preset.id === 'custom'
  // The free-text model field shows for a model outside the suggestions, or when asked for.
  const [other, setOther] = useState(false)
  const otherOpen = preset.models.length === 0 || other || Boolean(own.model && !preset.models.includes(own.model))
  const setOwn = patch => updateProvider(preset.id, patch)
  const changeUrl = async value => {
    if (own.apiKey && value !== (own.baseUrl ?? '') && !await confirmAction(t('settings.rekey'))) return
    setOwn({ baseUrl: value })
  }

  return (
    <div className="screen">
      <header className="topbar topbar-home"><div className="brand"><span>{t('settings.title')}</span></div></header>
      <div className="scroll settings">
        {updates.enabled && (
          <section className="group">
            <p className="small">{fill(t('settings.version'), { v: updates.version || VERSION })}</p>
            {updates.release && <p className="small">{fill(t('update.available'), { v: updates.release.version })}</p>}
            {updates.release && (
              <button type="button" className="row-btn" disabled={Boolean(updates.busy)} onClick={updates.install}>
                {t('update.download')}
              </button>
            )}
            <button type="button" className="row-btn" disabled={Boolean(updates.busy)} onClick={() => updates.check(true)}>
              {t('update.check')}
            </button>
            <p className="muted small" role="status">
              {updates.busy ? t(`update.${updates.busy}`) : updates.status ? t(updates.status) : null}
            </p>
          </section>
        )}
        <h2 className="section-title">{t('settings.ai')}</h2>
        <div className="group">
          <label className="field">
            <span>{t('settings.provider')}</span>
            <select value={preset.id} onChange={e => { updateSettings({ provider: e.target.value }); setShow(false); setOther(false) }}>
              {PROVIDERS.map(p => <option key={p.id} value={p.id}>{providerName(p, lang)}</option>)}
            </select>
          </label>

          <ProviderGuide key={preset.id} preset={preset} />
          <label className="field">
            <span>{t('settings.apiKey')}</span>
            <div className="field-row">
              <input
                type={show ? 'text' : 'password'} autoComplete="off" autoCapitalize="off" spellCheck={false}
                placeholder={t('settings.apiKey.placeholder')}
                value={own.apiKey ?? ''}
                onChange={e => setOwn({ apiKey: e.target.value.trim() })}
              />
              <button type="button" className="btn btn-small" onClick={() => setShow(v => !v)}>{show ? t('settings.hide') : t('settings.show')}</button>
            </div>
          </label>

          <div className="field">
            <span>{t('settings.model')}</span>
            {preset.models.length > 0 && (
              <div className="model-chips" role="radiogroup" aria-label={t('settings.model')}>
                {preset.models.map(m => (
                  <button key={m} type="button" role="radio" aria-checked={!otherOpen && active.model === m} className={`chip${!otherOpen && active.model === m ? ' chip-on' : ''}`} onClick={() => { setOther(false); setOwn({ model: m === preset.models[0] ? '' : m }) }}>
                    {m}
                  </button>
                ))}
                <button type="button" role="radio" aria-checked={otherOpen} className={`chip chip-other${otherOpen ? ' chip-on' : ''}`} onClick={() => setOther(true)}>{t('settings.model.otherChip')}</button>
              </div>
            )}
            {otherOpen && (
              <input
                autoComplete="off" autoCapitalize="off" spellCheck={false} autoFocus={preset.models.length > 0}
                placeholder={t('settings.model.placeholder')}
                value={own.model ?? ''}
                aria-label={t('settings.model.other')}
                onChange={e => setOwn({ model: e.target.value.trim() })}
              />
            )}
            {otherOpen && <small className="hint">{t('settings.model.hint')}</small>}
          </div>

          <label className="field">
            <span>{t('settings.visionModel')}</span>
            <input
              autoComplete="off" autoCapitalize="off" spellCheck={false}
              placeholder={preset.visionModel || t('settings.model.placeholder')}
              value={own.visionModel ?? ''}
              onChange={e => setOwn({ visionModel: e.target.value.trim() })}
            />
            <small className="hint">{t(preset.visionModel ? 'settings.visionModel.hint' : 'settings.visionModel.none')}</small>
          </label>

          <label className="field">
            <span>{t('settings.baseUrl')}</span>
            <input
              type="url" autoComplete="off" autoCapitalize="off" spellCheck={false}
              placeholder={preset.baseUrl || 'https://example.com/v1'}
              value={own.baseUrl ?? ''}
              onChange={e => changeUrl(e.target.value.trim())}
            />
            {!custom && <small className="hint">{t('settings.baseUrl.hint')}</small>}
          </label>

          <ConnectionTest active={active} />
        </div>

        <h2 className="section-title">{t('settings.language')}</h2>
        <div className="group">
          <div className="segmented" role="radiogroup" aria-label={t('settings.language')}>
            {LANGUAGES.map(l => (
              <button key={l.id} type="button" role="radio" aria-checked={(settings.language ?? 'system') === l.id} onClick={() => updateSettings({ language: l.id })}>
                {l.label()}
              </button>
            ))}
          </div>
          <p className="muted small">{t('settings.language.note')}</p>
        </div>

        <DataControls />

        <h2 className="section-title">{t('settings.about')}</h2>
        <div className="group">
          <p className="small">{t('app.name')}{!updates.enabled && ` · ${fill(t('settings.version'), { v: VERSION })}`}</p>
          <p className="muted small">{t('settings.privacy')}</p>
          <PrivacyNotice />
        </div>
      </div>
    </div>
  )
}
