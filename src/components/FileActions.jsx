import { useEffect, useState } from 'react'
import { downloadStoredFile, fileKind, loadStoredFile } from '../lib/files.js'
import { Icon } from './Icons.jsx'
import { Modal } from './ui.jsx'

export function FileActions({ fileId, name, type = '', compact = false }) {
  const [viewer, setViewer] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  if (!fileId) {
    return <p className="hint file-missing">The original file was not stored, so it cannot be viewed or downloaded.</p>
  }

  async function download() {
    setError('')
    setBusy('download')
    try {
      await downloadStoredFile(fileId, name)
    } catch (err) {
      setError(err.message || 'The file could not be downloaded.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className={`file-actions ${compact ? 'compact' : ''}`} onClick={(event) => event.stopPropagation()}>
      <button className="btn btn-small btn-ghost" type="button" onClick={() => { setError(''); setViewer(true) }}>
        <Icon name="eye" size={14} /> View
      </button>
      <button className="btn btn-small btn-ghost" type="button" onClick={download} disabled={busy === 'download'}>
        <Icon name="download" size={14} /> {busy === 'download' ? 'Downloading…' : 'Download'}
      </button>
      {error ? <p className="hint file-error">{error}</p> : null}
      {viewer ? <FileViewer fileId={fileId} name={name} type={type} onClose={() => setViewer(false)} onDownload={download} /> : null}
    </div>
  )
}

export function FileViewer({ fileId, name, type, onClose, onDownload, children = null }) {
  const [loaded, setLoaded] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const kind = fileKind(name, type || loaded?.type)

  async function save() {
    if (onDownload) return onDownload()
    setError('')
    setSaving(true)
    try {
      await downloadStoredFile(fileId, name)
    } catch (err) {
      setError(err.message || 'The file could not be downloaded.')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!fileId) return undefined
    let url = ''
    let cancelled = false
    ;(async () => {
      try {
        const file = await loadStoredFile(fileId)
        url = URL.createObjectURL(file.blob)
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        setLoaded({ ...file, url })
      } catch (err) {
        if (!cancelled) setError(err.message || 'The file could not be opened.')
      }
    })()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [fileId])

  return (
    <Modal title={name || 'Document'} onClose={onClose} wide className="file-viewer">
      {!fileId ? <p className="hint file-missing">The original file was not stored, so it cannot be viewed or downloaded.</p> : null}
      {error ? <p className="hint file-error">{error}</p> : null}
      {fileId && !error && !loaded ? <p className="hint">Opening the file…</p> : null}
      {loaded && kind === 'image' ? <img className="file-preview-image" src={loaded.url} alt={name} /> : null}
      {loaded && (kind === 'pdf' || kind === 'text') ? <iframe className="file-preview-frame" title={name} src={loaded.url} /> : null}
      {loaded && kind === 'file' ? (
        <div className="stack">
          <p className="lead">This file type opens after download. Use Download to save {name}.</p>
        </div>
      ) : null}
      {children}
      <div className="btn-row">
        <button className="btn btn-ghost" type="button" onClick={onClose}>Close</button>
        {fileId ? (
          <button className="btn btn-primary" type="button" onClick={save} disabled={saving}>
            <Icon name="download" size={14} /> {saving ? 'Downloading…' : 'Download'}
          </button>
        ) : null}
      </div>
    </Modal>
  )
}
