import { useState } from 'react'
import { selectedAttachments } from '../attachments.js'
import { providerById, providerName } from '../providers.js'
import { lang, t, fill } from '../i18n.js'

const pages = a => a.kind === 'image' ? [a.image] : a.scanned ? a.scans : a.texts

export function AttachmentConsent({ files, ai, onCancel, onConfirm }) {
  const zh = lang === 'zh'
  const [picked, setPicked] = useState(() => Object.fromEntries(files.map(a => [a.id, pages(a).map((_, i) => i + 1)])))
  const toggle = (id, n) => setPicked(old => ({ ...old, [id]: old[id].includes(n) ? old[id].filter(p => p !== n) : [...old[id], n] }))
  const selected = selectedAttachments(files, picked)
  const vision = selected.some(a => a.kind === 'image' || a.scanned)
  return (
    <div className="sheet-backdrop consent-backdrop" onClick={onCancel}>
      <section className="sheet data-sheet" role="dialog" aria-modal="true" aria-label={t('attach.confirm')} onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{t('attach.confirm')}</h3>
        <div className="sheet-scroll">
          <p>{zh ? '接收方' : 'Recipient'} · {providerName(providerById(ai.provider), lang)}</p>
          <p className="muted small">{ai.baseUrl} · {ai.model}</p>
          {vision && <p className="small">{zh ? '图片及扫描页交给看图模型转写' : 'Photos and scan pages are transcribed by'} · {ai.visionModel || t('attach.noVision')}</p>}
          <p className="small">{zh ? '仅将勾选的图片、扫描页用于识别。文字版 PDF 在本机提取，所选文字和识别结果会随问题发给导师。可能产生费用，请先去掉敏感信息。' : 'Only checked images and scans go for recognition. Text PDFs are extracted locally. Selected text and transcripts go to your tutor with the question. Charges may apply. Remove sensitive details first.'}</p>
          {files.map(a => <div key={a.id} className="consent-file">
            <b>{a.name}</b>
            {a.kind === 'pdf' && <p className="muted small">{zh ? '可选页数' : 'Available pages'} {pages(a).length} / {a.pages} · {a.scanned ? (zh ? '页面图片' : 'Scans') : (zh ? '提取文字' : 'Text')}</p>}
            {pages(a).map((page, i) => <label key={i} className="page-choice">
              <input type="checkbox" checked={picked[a.id].includes(i + 1)} onChange={() => toggle(a.id, i + 1)} />
              {a.kind === 'pdf' && <span>{fill(t('attach.page'), { n: i + 1 })}</span>}
              {a.kind === 'image' || a.scanned ? <img src={page} alt={a.name} /> : <span className="page-sample">{page}</span>}
            </label>)}
          </div>)}
        </div>
        <button type="button" className="btn btn-primary" disabled={!selected.length || (vision && !ai.visionModel)}
          onClick={() => onConfirm(selected)}>{zh ? '确认发送所选内容' : 'Send selection'}</button>
        <button type="button" className="btn" onClick={onCancel}>{zh ? '取消，保留草稿' : 'Cancel and keep draft'}</button>
      </section>
    </div>
  )
}
