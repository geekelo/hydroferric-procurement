import { useState } from 'react'
import { createPortal } from 'react-dom'
import { documentStepsFor } from '../domain/documents.js'
import { EXECUTION_DATE_KINDS, canSetExecutionDates } from '../domain/flags.js'
import { formatDate } from '../lib/format.js'
import { Icon } from './Icons.jsx'
import { Field, Modal } from './ui.jsx'

export function ExecutionDatesCard({ request, user, store }) {
  const [editing, setEditing] = useState(null)
  const canSet = canSetExecutionDates(user, request)
  const approvedStages = documentStepsFor(request).filter((step) => step.decision === 'approved')

  return (
    <article className="card rq-card">
      <h2 className="rq-h2"><Icon name="audit" size={20} /> Execution dates</h2>
      <p className="hint">Record the start, end and closed dates for execution, with the approved stage for each. Completing or closing needs all three dates. Abandoning can close without them.</p>
      <div className="rq-exec-dates">
        {EXECUTION_DATE_KINDS.map((kind) => {
          const date = request[kind.dateKey]
          const stageLabel = request[kind.stageLabelKey]
          return (
            <article key={kind.id} className="rq-exec-date">
              <header>
                <strong>{kind.title}</strong>
                {canSet ? (
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => setEditing(kind)}>
                    {date ? 'Edit' : 'Add'}
                  </button>
                ) : null}
              </header>
              <p>{date ? formatDate(date) : 'Not recorded'}</p>
              <p className="muted">{stageLabel ? `Stage: ${stageLabel}` : kind.stagePrompt}</p>
            </article>
          )
        })}
      </div>
      {editing ? createPortal(
        <ExecutionDateDialog
          kind={editing}
          request={request}
          stages={approvedStages}
          onCancel={() => setEditing(null)}
          onSubmit={(payload) => {
            store.setExecutionDate({ requestId: request.id, kind: editing.id, ...payload })
            setEditing(null)
          }}
        />,
        document.body,
      ) : null}
    </article>
  )
}

function ExecutionDateDialog({ kind, request, stages, onCancel, onSubmit }) {
  const [date, setDate] = useState(request[kind.dateKey] || '')
  const [stageId, setStageId] = useState(request[kind.stageIdKey] || '')
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError(`Enter the ${kind.dateLabel.toLowerCase()}.`)
      return
    }
    if (!stageId) {
      setError(kind.stagePrompt)
      return
    }
    onSubmit({ date, stageId })
  }

  return (
    <Modal title={kind.title} onClose={onCancel}>
      <form className="stack" onSubmit={submit} noValidate>
        <Field label={kind.dateLabel}>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </Field>
        <Field label={kind.stagePrompt}>
          <select value={stageId} onChange={(event) => setStageId(event.target.value)} required>
            <option value="">Choose an approved stage</option>
            {stages.map((step) => <option key={step.id} value={step.id}>{step.label}</option>)}
          </select>
        </Field>
        {stages.length ? null : <p className="hint">Approve a document stage before recording this date.</p>}
        {error ? <p className="file-error">{error}</p> : null}
        <div className="btn-row">
          <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" type="submit">Save</button>
        </div>
      </form>
    </Modal>
  )
}
