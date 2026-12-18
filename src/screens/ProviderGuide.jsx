import { startRequest, finishRequest } from '../requests.js'
import { useEffect, useRef, useState } from 'react'
import { testConnection } from '../ai.js'
import { t, lang } from '../i18n.js'
import { isNative } from '../native.js'
import { useApp } from '../storage.js'

export function ProviderGuide({ preset }) {
  const [copied, setCopied] = useState(false)
  const warning = useApp(s => s.vaultError)
  const zh = lang === 'zh'
  const url = preset.keyUrl
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch { window.prompt(zh ? '长按复制网址' : 'Copy URL', url) }
  }
  return (
    <div className="provider-guide">
      {warning && <p className="test-error" role="alert">{t('settings.vaultError')}</p>}
      {url && <>
        <div className="guide-links">
          <a className="link" target="_blank" rel="noopener noreferrer" href={preset.site}>{zh ? '官网' : 'Website'}</a>
          <a className="link" target="_blank" rel="noopener noreferrer" href={url}>{zh ? '申请密钥' : 'Get a key'}</a>
          <a className="link" target="_blank" rel="noopener noreferrer" href={preset.docs}>{zh ? '官方教程' : 'Docs'}</a>
          <a className="link" target="_blank" rel="noopener noreferrer" href={preset.pricing}>{zh ? '费用说明' : 'Pricing'}</a>
        </div>
        <div className="guide-address"><a href={url} target="_blank" rel="noopener noreferrer">{url}</a>
          <button type="button" className="link" onClick={copy}>{copied ? (zh ? '已复制' : 'Copied') : (zh ? '复制网址' : 'Copy URL')}</button>
        </div>
      </>}
      <details>
        <summary>{zh ? '第一次使用？跟着步骤配置 API' : 'New to API keys? Follow these steps'}</summary>
        <ol>
          <li>{zh ? 'API Key 是调用 AI 的专用密钥。服务商可能按用量收费，测试也可能计费。先确认价格和可用额度。' : 'An API key lets this app use AI. Check the provider’s rates and balance. Tests may also cost money.'}</li>
          <li>{preset.guide?.[lang] ?? (zh ? '只连接你信任的服务。先按服务商说明填好完整的 HTTPS 接口地址和模型 ID，再填写专用密钥。' : 'Use a trusted provider. Enter its HTTPS base URL and model ID before pasting your dedicated API key.')}</li>
          <li>{zh ? '复制新密钥，回到这里粘贴到 API Key 输入框。不要把密钥发到聊天、截图或公开留言里。' : 'Paste the new key into the API Key field. Never share it in messages, screenshots or public posts.'}</li>
          <li>{zh ? '先用默认模型，点「测试连接」。文字可用后即可开始学习。发图片或扫描件还需要支持看图的模型，可在设置里填写。' : 'Test the default model to start learning. Images and scans need a vision model, configurable in Settings.'}</li>
        </ol>
      </details>
      <p className="muted">{isNative ? t('settings.aiNote') : t('settings.webKey')}</p>
    </div>
  )
}

export function ConnectionTest({ active }) {
  const [status, setStatus] = useState({ state: '', message: '' })
  const controller = useRef(null)
  useEffect(() => {
    setStatus({ state: '', message: '' })
    return () => controller.current?.abort()
  }, [active.provider, active.apiKey, active.baseUrl, active.model, active.visionModel])
  const run = async () => {
    const request = startRequest()
    controller.current = request
    setStatus({ state: 'loading', message: '' })
    const timer = setTimeout(() => {
      if (request.signal.aborted) return
      request.abort()
      setStatus({ state: 'error', message: t('error.network') })
    }, 30000)
    try {
      await testConnection(active, request.signal)
      if (!request.signal.aborted) setStatus({ state: 'ok', message: t('settings.testOk') })
    } catch (e) {
      if (!request.signal.aborted) setStatus({ state: 'error', message: e.message })
    } finally {
      clearTimeout(timer)
      finishRequest(request)
      if (controller.current === request) {
        controller.current = null
        setStatus(s => s.state === 'loading' ? { state: '', message: '' } : s)
      }
    }
  }
  const busy = status.state === 'loading'
  return <div className="field-row connection-test">
    <button className="btn btn-primary" type="button" onClick={run}
      disabled={!active.apiKey || !active.model || !active.baseUrl || !!busy}>
      {busy ? t('settings.testing') : t('settings.test')}
    </button>
    {status.message && <span className={'test-result test-' + status.state} role="status">{status.message}</span>}
  </div>
}
