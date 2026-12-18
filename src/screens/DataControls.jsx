import { useRef, useState } from 'react'
import { clearAll, exportData, getState, importData, undoImport, useApp } from '../storage.js'
import { decodeBackup, encodeBackup, prepareImport } from '../backup.js'
import { useNav } from '../nav.js'
import { confirmAction, saveFile } from '../native.js'
import { lang, t } from '../i18n.js'

export function DataControls() {
  const nav = useNav()
  const zh = lang === 'zh'
  const file = useRef(null)
  const [panel, setPanel] = useState(null)
  const [secret, setSecret] = useState('')
  const [includeChats, setIncludeChats] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasBackup = useApp(s => s.hasBackup)
  const storageError = useApp(s => s.storageError)
  const restoring = useApp(s => s.restoring)
  const close = () => { setPanel(null); setSecret(''); setError('') }
  const run = async (job, failure) => {
    if (busy || restoring) return
    setBusy(true)
    setError('')
    try { await job() }
    catch { setError(failure) }
    finally { setBusy(false) }
  }
  const save = () => run(async () => {
    const json = await encodeBackup(exportData(includeChats), secret)
    const blob = new Blob([json], { type: 'application/json' })
    await saveFile(blob, 'talent-tree-' + Date.now() + '.json', 'application/json')
    close()
  }, t('toast.exportFailed'))
  const preview = input => {
    const { summary } = prepareImport(getState(), input)
    setSecret('')
    setPanel({ type: 'import', input, summary })
  }
  const pick = event => {
    const f = event.target.files?.[0]
    event.target.value = ''
    if (!f) return
    run(async () => {
      const input = JSON.parse(await f.text())
      if (input?.encrypted) setPanel({ type: 'unlock', input })
      else preview(input)
    }, t('settings.importFailed'))
  }
  const restore = mode => run(async () => {
    if (mode === 'replace' && !await confirmAction(zh ? '确认覆盖本机地图？备份含对话时也会替换对话。' : 'Replace the local map and, if included, chats?')) return
    await importData(panel.input, mode)
    close()
    nav.toast(zh ? '已导入。可在设置中撤销本次导入。' : 'Imported. You can undo this import in Settings.')
  }, zh ? '未能完成导入。请检查文件和可用空间。' : 'Could not complete import. Check the file and available space.')
  const undo = () => run(async () => {
    if (!await confirmAction(zh ? '回到上次导入前？导入后新增的学习记录也会被移除。' : 'Revert to the pre-import snapshot? Later progress will be lost.')) return
    await undoImport()
    nav.toast(zh ? '已恢复导入前的数据' : 'Previous data restored')
  }, zh ? '无法恢复，请检查存储空间。' : 'Could not restore. Check storage.')
  const erase = keep => run(async () => {
    if (!await confirmAction(keep ? t('settings.learningConfirm') : t('settings.clearConfirm'))) return
    await clearAll(keep)
    nav.toast(t('settings.cleared'))
  }, t('settings.storageError'))
  const s = panel?.summary
  return <>
    <h2 className="section-title">{t('settings.data')}</h2>
    <div className="group">
      <p className="muted small">{t('settings.dataNote')}</p>
      {storageError && <p role="alert" className="test-error small">{t('settings.storageError')}</p>}
      {!panel && error && <p role="alert" className="test-error small">{error}</p>}
      <button className="row-btn" disabled={busy} onClick={() => { close(); setPanel({ type: 'export' }) }}>{t('settings.export')}</button>
      <button className="row-btn" disabled={busy} onClick={() => file.current?.click()}>{t('settings.import')}</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={pick} />
      {hasBackup && <button className="row-btn" disabled={busy} onClick={undo}>{zh ? '撤销上次导入' : 'Undo last import'}</button>}
      <button className="row-btn" disabled={busy} onClick={() => erase(true)}>{t('settings.learningOnly')}</button>
      <button className="row-btn danger" disabled={busy} onClick={() => erase(false)}>{t('settings.clear')}</button>
    </div>
    {panel && <div className="sheet-backdrop data-backdrop" onClick={() => !busy && close()}>
      <section className="sheet data-sheet" role="dialog" aria-modal="true" aria-label={t(panel.type === 'export' ? 'settings.export' : 'settings.import')} onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{t(panel.type === 'export' ? 'settings.export' : 'settings.import')}</h3>
        {panel.type === 'export' && <>
          <label className="field">{zh ? '备份范围' : 'Contents'}
            <select value={includeChats ? 'all' : 'map'} onChange={e => setIncludeChats(e.target.value === 'all')}>
              <option value="all">{zh ? '换机备份 · 知识地图和聊天记录' : 'Transfer · Map and conversations'}</option>
              <option value="map">{zh ? '仅知识地图和学习进度' : 'Map and progress only'}</option>
            </select>
          </label>
          <p className="small">{zh ? '不包含 API 密钥、设置、原始附件和缩略图。学习依据和聊天可能含有个人信息及附件转写，请妥善保管。' : 'Keys, settings, original files and thumbnails are excluded. Evidence and chats may include personal details and transcripts.'}</p>
        </>}
        {panel.type !== 'import' && <label className="field">
          {panel.type === 'export' ? (zh ? '加密口令（可选，至少 8 位）' : 'Password (optional, 8+ characters)') : (zh ? '请输入备份口令' : 'Enter backup password')}
          <input type="password" autoComplete="off" value={secret} onChange={e => setSecret(e.target.value)} />
          {panel.type === 'export' && <small className="hint">{zh ? '留空将生成明文文件。口令无法找回，请另行保存。' : 'Leave empty for an unencrypted file. A forgotten password cannot be recovered.'}</small>}
        </label>}
        {panel.type === 'export' && <button className="btn btn-primary" disabled={busy || (!!secret && secret.length < 8)} onClick={save}>
          {zh ? (secret ? '加密导出' : '导出明文文件') : (secret ? 'Export encrypted' : 'Export unencrypted')}
        </button>}
        {panel.type === 'unlock' && <button className="btn btn-primary" disabled={busy || !secret}
          onClick={() => run(async () => preview(await decodeBackup(panel.input, secret)), zh ? '口令不正确或文件损坏。' : 'Invalid password or file.')}>{zh ? '解密并预览' : 'Decrypt and preview'}</button>}
        {s && <>
          <p>{zh ? `${s.points} 个知识点 · ${s.chats} 段对话 · ${s.conflicts} 处冲突 · ${s.duplicates} 条重复` : `${s.points} points · ${s.chats} chats · ${s.conflicts} conflicts · ${s.duplicates} duplicates`}</p>
          <p className="small">{zh ? '合并会跳过完全相同的记录，冲突内容另存副本。导入前自动保留一份本地快照，取代上一次快照。' : 'Merge skips identical records and keeps conflicting copies. A local recovery snapshot replaces the previous one.'}</p>
          <button className="btn btn-primary" disabled={busy} onClick={() => restore('merge')}>{zh ? '合并并保留本机进度' : 'Merge and keep local progress'}</button>
          <button className="row-btn danger" disabled={busy} onClick={() => restore('replace')}>{zh ? '覆盖导入…' : 'Replace…'}</button>
        </>}
        {error && <p role="alert" className="test-error small">{error}</p>}
        <button type="button" disabled={busy} className="btn" onClick={close}>{zh ? '取消' : 'Cancel'}</button>
      </section>
    </div>}
  </>
}
