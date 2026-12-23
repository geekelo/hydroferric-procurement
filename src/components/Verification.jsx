import { useState } from 'react'
import { approvalBlock } from '../domain/documents.js'
import { requestById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { StepDocuments } from './Documents.jsx'
import { Field, InfoTip } from './ui.jsx'

export function VerificationCard({ verification, user, assignee, saveVerification, compact = false }) {
  const { state } = useStore()
  const [checklist, setChecklist] = useState(verification.checklist)
  const [deliveryConfirmed, setDeliveryConfirmed] = useState(verification.deliveryConfirmed)
  const [remarks, setRemarks] = useState(verification.remarks)
  const allowed = user.role === 'admin' || user.id === verification.assigneeId
  if (verification.status !== 'assigned') return null
  const request = requestById(state, verification.requestId)
  const payload = { id: verification.id, checklist, deliveryConfirmed, remarks, evidence: verification.evidence }
  const documentBlock = approvalBlock(state, request, 'po_waybill')
  return (
    <article className="card card-pad stack">
      <div className="card-head">
        <h2>{verification.number} · Delivery Checklist</h2>
        {!compact ? <a href={`#/projects/${verification.projectId}?verification=${verification.id}`}>Open project</a> : null}
      </div>
      {request ? <p className="hint">{request.number} · {request.title}</p> : null}
      {!allowed ? <p className="hint">Assigned to {assignee}. Sign in as that verifier to complete it.</p> : null}
      {request ? <StepDocuments request={request} through="po_waybill" /> : null}
      <div className="check-list">
        {checklist.map((item) => (
          <label key={item.id} className="check">
            <input type="checkbox" checked={item.done} disabled={!allowed} onChange={(event) => setChecklist(checklist.map((line) => line.id === item.id ? { ...line, done: event.target.checked } : line))} />
            {item.label}
          </label>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={deliveryConfirmed} disabled={!allowed} onChange={(event) => setDeliveryConfirmed(event.target.checked)} /> Delivery confirmed</label>
      <p className="hint"><InfoTip label="Delivery document instructions">Photographs and the waybill are filed on the request by the HOD, procurement, accounts, the MD or the site admin. A project verifier cannot upload them.</InfoTip></p>
      <div className="chips">{(verification.evidence || []).map((file) => <span key={file.id} className="chip">{file.name}</span>)}</div>
      <Field label="Remarks"><textarea rows={3} value={remarks} disabled={!allowed} onChange={(event) => setRemarks(event.target.value)} /></Field>
      {documentBlock ? <p className="hint">{documentBlock}</p> : null}
      {allowed ? (
        <div className="btn-row">
          <button className="btn btn-ghost" type="button" onClick={() => saveVerification(payload)}>Save progress</button>
          <button className="btn btn-primary" type="button" onClick={() => saveVerification({ ...payload, decision: 'approve' })} disabled={Boolean(documentBlock)}>Confirm delivery</button>
          <button className="btn btn-danger" type="button" onClick={() => saveVerification({ ...payload, decision: 'reject' })}>Refuse delivery</button>
        </div>
      ) : null}
    </article>
  )
}
