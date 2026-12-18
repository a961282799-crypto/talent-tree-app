import { lang } from '../i18n.js'
import { renderMarkdown } from '../markdown.js'
import policy from '../../PRIVACY.md?raw'

const html = renderMarkdown(policy).replaceAll('<a href=', '<a target="_blank" rel="noopener noreferrer" href=')

export function PrivacyNotice() {
  return <details className="privacy-note">
    <summary>{lang === 'zh' ? '隐私政策与联系方式' : 'Privacy and contact'}</summary>
    {lang !== 'zh' && <p>Learning data stays on your device until cleared. Your current task, selected attachments and API credentials go directly to the configured service for processing and authentication. Exported files may contain sensitive conversations. Use Settings to erase local records and keys. Contact Tao via GitHub Issues, which is public. Never post secrets or personal data. Full text in Chinese below.</p>}
    <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
  </details>
}
