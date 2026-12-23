import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { REQUEST_STATUS, requestStatusParts, statusMeta } from '../domain/constants.js'
import { fileAccept, storeUploadedFile } from '../lib/files.js'
import { FileActions } from './FileActions.jsx'
import { Icon } from './Icons.jsx'

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge tone-${tone}`}>{children}</span>
}

export function StatusBadge({ map, status }) {
  const meta = statusMeta(map, status)
  const parts = map === REQUEST_STATUS ? requestStatusParts(status) : null
  if (parts) {
    return (
      <span className="status-pair" title={meta.label}>
        {parts.map((part) => <Badge key={part.label} tone={part.tone}>{part.label}</Badge>)}
      </span>
    )
  }
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

export function InfoTip({ label = 'Instructions', children }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 320 })
  const button = useRef(null)
  const pop = useRef(null)
  const id = useRef(`info-${Math.random().toString(36).slice(2, 9)}`)

  function place() {
    const rect = button.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.min(320, window.innerWidth - 24)
    let left = rect.left
    if (left + width > window.innerWidth - 12) left = window.innerWidth - width - 12
    if (left < 12) left = 12
    const height = pop.current?.offsetHeight || 160
    let top = rect.bottom + 8
    if (top + height > window.innerHeight - 12) top = Math.max(12, rect.top - height - 8)
    setPos({ top, left, width })
  }

  useLayoutEffect(() => {
    if (!open) return undefined
    place()
    const frame = window.requestAnimationFrame(place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onDoc = (event) => {
      if (button.current?.contains(event.target) || pop.current?.contains(event.target)) return
      setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span className={`info-tip ${open ? 'open' : ''}`}>
      <button
        ref={button}
        className="info-tip-btn"
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id.current}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setOpen((value) => !value)
        }}
      >
        <Icon name="info" size={15} />
      </button>
      {open ? createPortal(
        <span
          ref={pop}
          className="info-tip-pop"
          id={id.current}
          role="note"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          {children}
        </span>,
        document.body,
      ) : null}
    </span>
  )
}

export function PageHead({ kicker, title, lead, info, children, wideLead = false }) {
  return (
    <header className="page-head">
      <div>
        <p className="kicker">{kicker}</p>
        <div className="page-title">
          <h1>{title}</h1>
          {info ? <InfoTip label={`${title} instructions`}>{info}</InfoTip> : null}
        </div>
        {lead ? <p className={`lead${wideLead ? ' wide' : ''}`}>{lead}</p> : null}
      </div>
      {children ? <div className="head-actions">{children}</div> : null}
    </header>
  )
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint ? <small className="hint">{hint}</small> : null}
    </label>
  )
}

// A panel that slides in from the right. On a phone it is a full page by default, or a popup when `mobile="popup"`.
export function Drawer({ title, onClose, children, head = null, mobile = 'page', className = '' }) {
  const panel = useRef(null)
  const closer = useRef(onClose)
  useEffect(() => {
    closer.current = onClose
  })
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      if (document.querySelector('.modal-back')) return
      closer.current()
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div className={`drawer-back mobile-${mobile}`} onClick={onClose} role="presentation">
      <aside
        ref={panel}
        className={`drawer ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-bar">
          {head ? <div className="drawer-head">{head}</div> : (
            <>
              <button className="drawer-back-btn" type="button" onClick={onClose}>
                <span aria-hidden="true">‹</span> Back
              </button>
              <strong className="drawer-title">{title}</strong>
            </>
          )}
          <button className="icon-btn drawer-close" type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  )
}

export function Modal({ title, onClose, children, wide = false, className = '', head = null }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div
        className={`modal ${wide ? 'modal-wide' : ''} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          {head || <h2>{title}</h2>}
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, text, confirmLabel = 'Continue', cancelLabel = 'Cancel', onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="lead">{text}</p>
      <div className="btn-row">
        <button className="btn btn-ghost" type="button" onClick={onCancel}>{cancelLabel}</button>
        <button className="btn btn-primary" type="button" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}

export function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {text ? <p>{text}</p> : null}
      {action || null}
    </div>
  )
}

export function Notice({ children, tone = 'teal' }) {
  return <div className={`notice tone-${tone}`}>{children}</div>
}

function CopyValue({ value, label }) {
  const [copied, setCopied] = useState(false)
  if (!value) return <span>—</span>
  return (
    <span className="copy-value">
      <span>{value}</span>
      <button
        className="copy-btn"
        type="button"
        aria-label={`Copy ${label}`}
        title={copied ? 'Copied' : `Copy ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1400)
          } catch {
            /* Clipboard may be blocked; the value remains visible. */
          }
        }}
      >
        <Icon name={copied ? 'check' : 'copy'} size={14} />
      </button>
    </span>
  )
}

export function ReceiverAccount({ supplier, copyable = false, stacked = false }) {
  const account = {
    bankName: String(supplier?.bankName || '').trim(),
    accountName: String(supplier?.accountName || '').trim(),
    accountNumber: String(supplier?.accountNumber || '').trim(),
    bankCode: String(supplier?.bankCode || '').trim(),
  }
  return (
    <dl className={`meta receiver-account ${stacked ? 'stacked' : ''}`}>
      <div><dt>Account Name</dt><dd>{account.accountName || '—'}</dd></div>
      <div><dt>Bank</dt><dd>{account.bankName || '—'}</dd></div>
      <div>
        <dt>Account Number</dt>
        <dd>{copyable ? <CopyValue value={account.accountNumber} label="account number" /> : (account.accountNumber || '—')}</dd>
      </div>
      <div>
        <dt>Bank Code</dt>
        <dd>{copyable ? <CopyValue value={account.bankCode} label="bank code" /> : (account.bankCode || '—')}</dd>
      </div>
    </dl>
  )
}

export function Timeline({ items }) {
  if (!items?.length) return <p className="hint">No history yet.</p>
  return (
    <ol className="timeline">
      {items.map((item) => (
        <li key={item.id} className={item.lead ? 'lead' : ''}>
          <div>
            <strong>{item.action}</strong>
            <span>{item.meta}{item.lead ? ` · ${item.leadLabel || 'MD / Site admin'}` : ''}</span>
          </div>
          {item.comment ? <p>{item.comment}</p> : null}
        </li>
      ))}
    </ol>
  )
}

export function Chain({ links }) {
  const visible = links.filter(Boolean)
  if (!visible.length) return null
  return (
    <ol className="chain">
      {visible.map((link) => (
        <li key={link.href}>
          <a href={link.href}>{link.label}</a>
        </li>
      ))}
    </ol>
  )
}

export function DecisionForm({
  comment,
  setComment,
  onApprove,
  onReturn,
  onReject,
  approveLabel = 'Approve',
  note,
  approveDisabled = false,
}) {
  return (
    <div className="stack">
      {note ? <p className="hint">{note}</p> : null}
      <Field label="Comment">
        <textarea rows={3} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Stored with your name and the time." />
      </Field>
      <div className="btn-row">
        <button className="btn btn-primary" type="button" onClick={onApprove} disabled={approveDisabled}>{approveLabel}</button>
        {onReturn ? <button className="btn btn-ghost" type="button" onClick={onReturn}>Return</button> : null}
        {onReject ? <button className="btn btn-danger" type="button" onClick={onReject}>Reject</button> : null}
      </div>
    </div>
  )
}

export function FilesField({ label, files, onChange }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="field">
      <span>{label}</span>
      <input
        type="file"
        multiple
        accept={fileAccept()}
        disabled={busy}
        onChange={async (event) => {
          const picked = [...event.target.files]
          event.target.value = ''
          if (!picked.length) return
          setBusy(true)
          setError('')
          try {
            const stored = []
            for (const file of picked) {
              const saved = await storeUploadedFile(file)
              stored.push({
                id: saved.id,
                fileId: saved.id,
                name: saved.name,
                size: saved.size,
                type: saved.type,
              })
            }
            onChange([...(files || []), ...stored])
          } catch (err) {
            setError(err.message || 'The file could not be uploaded.')
          } finally {
            setBusy(false)
          }
        }}
      />
      {busy ? <small className="hint">Uploading…</small> : null}
      {error ? <small className="hint file-error">{error}</small> : null}
      <div className="file-pick-list">
        {(files || []).map((file) => (
          <div key={file.id} className="file-pick">
            <span>{file.name}</span>
            {file.fileId ? <FileActions fileId={file.fileId} name={file.name} type={file.type} compact /> : null}
            <button
              type="button"
              className="chip"
              onClick={() => onChange(files.filter((item) => item.id !== file.id))}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
