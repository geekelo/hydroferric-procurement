import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { QUOTE_STATUS, REQUEST_STATUS, URGENCIES, requestStatusParts, roleLabel, statusMeta } from '../domain/constants.js'
import {
  currentUser,
  invoicesForRequest,
  ordersForRequest,
  personName,
  projectById,
  quotesFor,
  requestFigures,
  supplierById,
} from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import {
  alreadyActed,
  pendingLevel,
  userMayDecide,
} from '../domain/workflow.js'
import { isRequestCreator, isRequestOfficer, requestIsSaved, requestOfficerId } from '../domain/desk.js'
import { canDirectlyEditRequest, canRequestEdit, canSeeEditRequests, openEditRequests } from '../domain/edits.js'
import { fileSize, formatWhen, money } from '../lib/format.js'
import { ApprovedCostEditor, DOCUMENT_WORKFLOW_INFO, DocumentWorkflow, FlagControl, RequestComments, StepDocuments } from '../components/Documents.jsx'
import { approvalBlock, canFileDocuments, canFileOnRequest, documentStepsFor, documentsForRequest, stageSettled } from '../domain/documents.js'
import { canOpenRequest } from '../domain/visibility.js'
import { JOB_STATUSES, canArchiveFlagged, canCloseRequest, canFlag, canRequestFlag, canSeeFlagRequests, canSeeRequestTimeline, canSetJobStatus, commentIsLeadership, displayStatus, openFlagRequests, requestActionsLocked, requestHasFlag, requestIsClosed, requestPaymentsLocked } from '../domain/flags.js'
import { Icon } from '../components/Icons.jsx'
import { FileActions } from '../components/FileActions.jsx'
import { fileAccept, storeUploadedFile } from '../lib/files.js'
import { canDeleteRequest } from '../domain/projects.js'
import { PaymentRequestsCard, VendorReviewsCard } from '../components/PaymentRequests.jsx'
import { Chain, ConfirmDialog, DecisionForm, Empty, Field, InfoTip, Modal, Notice, StatusBadge, Timeline } from '../components/ui.jsx'

export function RequestDetail({ id }) {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const request = state.requests.find((item) => item.id === id)
  if (!request) return <Empty title="Request Not Found" />
  if (request.listedOnly || !canOpenRequest(state, user, request)) {
    return <Empty title="This Request Is Not on Your Desk" />
  }

  const project = projectById(state, request.projectId)
  const quotes = quotesFor(state, request.id)
  const order = ordersForRequest(state, request.id).find((item) => item.status !== 'cancelled') || ordersForRequest(state, request.id)[0]
  const invoices = invoicesForRequest(state, request.id)
  const level = request.status === 'in_approval' ? pendingLevel(request.approval?.levels) : null
  const quoteLevel = request.status === 'recommended' ? pendingLevel(request.quoteApproval?.levels) : null
  const shownStatus = displayStatus(state, request)
  const locked = requestActionsLocked(state, request)
  const paymentsLocked = requestPaymentsLocked(state, request)
  const focus = requestFocus()
  const canSource = !locked && ['procurement', 'admin'].includes(user.role) && ['approved', 'sourcing'].includes(request.status)
  const canClose = !locked && canCloseRequest(user, request)
  const closed = requestIsClosed(request)

  const filed = documentsForRequest(state, request)
  const steps = documentStepsFor(request).map((step) => ({
    label: step.label,
    done: stageSettled(request, step.id, filed.filter((file) => file.category === step.id)),
  }))
  const urgency = URGENCIES.find((item) => item.id === request.urgency)
  const urgencyTone = request.urgency === 'critical' || request.urgency === 'high' ? 'bad' : 'info'
  const related = [
    quotes.find((quote) => quote.status === 'approved' || quote.status === 'recommended') ? { href: '#/quotations', label: quotes.find((quote) => quote.status === 'approved' || quote.status === 'recommended')?.number } : null,
    order ? { href: `#/orders/${order.id}`, label: order.number } : null,
    invoices[0] ? { href: `#/invoices/${invoices[0].id}`, label: invoices[0].reference } : null,
  ].filter(Boolean)

  const canEdit = canDirectlyEditRequest(state, user, request)
  const canAskEdit = canRequestEdit(state, user, request)
  const canSubmit = canEdit
  const canRemove = canDeleteRequest(user)

  return (
    <div className="rq-page">
      <RequestDrawerBar>
        <nav className="crumbs" aria-label="Breadcrumb">
          <a href={`#/projects/${project?.id}`}>{project?.name || 'Project'}</a>
          <span aria-hidden="true">›</span>
          <strong>{request.number}</strong>
        </nav>
        <div className="rq-drawer-actions">
          {canFlag(user) && !request.archived && !closed ? (
            <FlagControl
              flagged={request.flagged}
              flagLabel="Flag Request"
              unflagLabel="Unflag request"
              onFlag={(note) => store.flagRecord({ requestId: request.id, target: 'request', note })}
              onUnflag={() => store.unflagRecord({ requestId: request.id, target: 'request' })}
            />
          ) : null}
          {canRequestFlag(user, request) ? (
            <RequestFlagForm onSubmit={(reason) => store.requestFlag({ requestId: request.id, target: 'request', reason })} />
          ) : null}
          {requestHasFlag(state, request) && canArchiveFlagged(user, request) ? (
            <button className="btn btn-ghost" type="button" onClick={() => store.archiveFlaggedRequest(request.id)}>Move to archive</button>
          ) : null}
          {canEdit ? (
            <a className="btn btn-ghost" href={`#/requests/${request.id}/edit`}><Icon name="edit" size={16} /> Edit request</a>
          ) : null}
          {canAskEdit ? (
            <a className="btn btn-ghost" href={`#/requests/${request.id}/edit-request`}><Icon name="edit" size={16} /> Edit Request</a>
          ) : null}
          {canSubmit ? (
            <button className="btn btn-primary" type="button" onClick={() => store.submitRequest(request.id)}>
              {request.status === 'returned' ? 'Resubmit' : 'Submit'}
            </button>
          ) : null}
          {canRemove ? (
            <button className="btn btn-danger" type="button" onClick={() => setConfirmDelete(true)}>Delete request</button>
          ) : null}
        </div>
      </RequestDrawerBar>
      <header className="rq-head">
        <div>
          <h1>{shownStatus === 'flagged' ? <><Icon name="flag" size={20} /> </> : null}{request.title}</h1>
          <p className="lead">{request.justification}</p>
          <p className="rq-creator"><Icon name="admin" size={16} /> Created by <strong>{personName(state, request.requesterId)}</strong> · OIC <strong>{personName(state, requestOfficerId(request))}</strong></p>
        </div>
        <div className="rq-mark">
          <small>Request status</small>
          <RequestStatusMark status={shownStatus} />
          {closed ? <small>Edit status is Closed</small> : null}
        </div>
      </header>
      {isRequestCreator(user, request) && !isRequestOfficer(user, request) && user.role !== 'admin' ? <Notice>You created this request. The OIC edits it and assigns the reviewer. You can follow progress here.</Notice> : null}
      {closed ? <Notice tone="warn">This request is closed. Edit status is Closed. It cannot be reopened.</Notice> : null}
      {closed && request.closeNotes ? <Notice>{request.closeNotes}</Notice> : null}
      {locked && !closed ? <Notice tone="warn">{request.archived ? 'This flagged request is archived. Actions stay locked.' : 'This request is flagged. Approval, stages and new stages stay locked until it is unflagged. Uploads stay open on a flagged stage. Request details stay locked.'}</Notice> : null}
      {canSeeFlagRequests(user) ? <FlagRequestPanel request={request} state={state} store={store} /> : null}
      {canSeeEditRequests(user) ? <EditRequestPanel request={request} state={state} store={store} /> : null}
      {openEditRequests(request).length && !canSeeEditRequests(user) ? <Notice>An Edit Request is waiting for the MD and the site admin. The current details stay in place until it is approved.</Notice> : null}
      {!locked ? <JobStatusCard request={request} user={user} store={store} /> : null}
      <PaymentRequestsCard request={request} user={user} store={store} state={state} locked={paymentsLocked} addScheduleId={focus.addSchedule} />
      <VendorReviewsCard request={request} user={user} store={store} state={state} />
      <ApprovedCostEditor request={request} user={user} locked={locked} />
      <article className="card rq-card rq-progress">
        <Progress steps={steps} />
      </article>
      <article className="card rq-card">
        <h2 className="rq-h2"><Icon name="file" size={20} /> Requisition Details</h2>
        <div className="rq-facts">
          <div>
            <RqFact icon="po" label="Number">{request.number}</RqFact>
            <RqFact icon="layers" label="Department">{request.department}</RqFact>
            <RqFact icon="flag" label="Urgency"><span className={`badge tone-${urgencyTone}`}>{urgency?.label || request.urgency}</span></RqFact>
          </div>
          <div>
            <RqFact icon="admin" label="Creator">{personName(state, request.requesterId)}</RqFact>
            <RqFact icon="admin" label="OIC">{personName(state, requestOfficerId(request))}</RqFact>
            <RqFact icon="project" label="Project"><a href={`#/projects/${project?.id}`}>{project?.name}</a></RqFact>
            <RqFact icon="quotes" label="Description">{request.justification}</RqFact>
          </div>
        </div>
        <div className="rq-items">
          <table className="table">
            <thead><tr><th>Description</th><th>Qty</th></tr></thead>
            <tbody>
              {request.items.map((item) => (
                <tr key={item.id}>
                  <td data-label="Description">{item.description}</td>
                  <td data-label="Qty">{item.qty} {item.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {request.attachments?.length ? (
          <div className="rq-desc-docs">
            <h3>Description Documents</h3>
            <div className="chips">
              {request.attachments.map((file) => (
                <span key={file.id} className="chip rq-file">
                  <Icon name="clip" size={16} />
                  {file.name} · {fileSize(file.size)}
                  {file.fileId ? <FileActions fileId={file.fileId} name={file.name} type={file.type} compact /> : null}
                </span>
              ))}
            </div>
          </div>
        ) : null}
        {related.length ? (
          <div className="rq-related">
            <small>Related Records</small>
            <Chain links={related} />
          </div>
        ) : null}
      </article>
      {level && !locked ? <RequestDecision request={request} level={level} user={user} state={state} store={store} /> : null}
      {requestIsSaved(request) ? <Notice>Saved. Approve the initiating documents, then submit this request for approval.</Notice> : null}
      {request.status === 'returned' ? <Notice tone="warn">Returned. Edit the request and resubmit so the approval chain can start again.</Notice> : null}
      {request.status === 'approved' && canSource ? <Notice>Approved. Collect at least two supplier quotations, then recommend one.</Notice> : null}
      <QuoteBoard request={request} quotes={quotes} canSource={canSource} user={user} state={state} store={store} quoteLevel={locked ? null : quoteLevel} />
      <article className="card rq-card">
        <h2 className="rq-h2"><Icon name="file" size={20} /> Document Workflow <InfoTip label="Document workflow instructions">{DOCUMENT_WORKFLOW_INFO}</InfoTip></h2>
        <DocumentWorkflow request={request} allowed={canFileOnRequest(user, request, project)} focusStage={focus.stage} focusDocument={focus.document} focusComment={focus.comment} hideFlowInfo />
      </article>
      {canClose ? (
        <article className="card rq-card">
          <h2 className="rq-h2">Close Request <InfoTip label="Close request instructions">The OIC closes the request. Once closed it cannot be reopened, and edit status becomes Closed.</InfoTip></h2>
          <button className="btn btn-primary" type="button" onClick={() => setCloseOpen(true)}>Close request</button>
        </article>
      ) : null}
      <RequestComments request={request} />
      <article className="card rq-card rq-history">
        <button
          className="rq-history-toggle"
          type="button"
          aria-expanded={historyOpen}
          aria-controls="request-history"
          onClick={() => setHistoryOpen((open) => !open)}
        >
          <h2 className="rq-h2"><Icon name="audit" size={20} /> History</h2>
          <Icon name={historyOpen ? 'chevronup' : 'chevron'} size={18} />
        </button>
        {historyOpen ? (
          <div id="request-history">
            <Timeline items={[...request.history].reverse().map((item) => {
              const author = (state.users || []).find((person) => person.id === item.actorId)
              const lead = commentIsLeadership(state, item.actorId)
              return {
                id: item.id,
                action: item.action,
                meta: `${personName(state, item.actorId)} · ${formatWhen(item.at)}`,
                comment: item.comment,
                lead,
                leadLabel: author?.role === 'admin' ? 'Site admin' : lead ? 'MD' : '',
              }
            })} />
            {locked ? null : <CommentBox requestId={request.id} />}
          </div>
        ) : null}
      </article>
      {canSeeRequestTimeline(user) ? (
        <article className="card rq-card rq-history">
          <h2 className="rq-h2"><Icon name="audit" size={20} /> Timeline <InfoTip label="Timeline instructions">The MD and the site admin see every action on this request, including payments added after close.</InfoTip></h2>
          <Timeline items={[...request.history].reverse().map((item) => {
            const author = (state.users || []).find((person) => person.id === item.actorId)
            const lead = commentIsLeadership(state, item.actorId)
            return {
              id: `timeline-${item.id}`,
              action: item.action,
              meta: `${personName(state, item.actorId)} · ${formatWhen(item.at)}`,
              comment: item.comment,
              lead,
              leadLabel: author?.role === 'admin' ? 'Site admin' : lead ? 'MD' : '',
            }
          })} />
        </article>
      ) : null}
      {confirmDelete ? (
        <ConfirmDialog
          title="Delete Request"
          text={`Delete ${request.number}? This removes the request and its documents.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { store.deleteRequest(request.id); setConfirmDelete(false) }}
        />
      ) : null}
      {closeOpen && !closed ? (
        <CloseRequestDialog
          request={request}
          figures={requestFigures(state, request)}
          onCancel={() => setCloseOpen(false)}
          onSubmit={(payload) => store.closeRequest({ id: request.id, ...payload })}
        />
      ) : null}
    </div>
  )
}

function RequestStatusMark({ status }) {
  const parts = requestStatusParts(status)
  const meta = statusMeta(REQUEST_STATUS, status)
  if (parts) {
    return (
      <span className="status-pair rq-status-pair" title={meta.label}>
        {parts.map((part) => (
          <span key={part.label} className={`rq-status tone-${part.tone}`}>
            <i className="rq-status-dot" aria-hidden="true" />
            {part.label}
          </span>
        ))}
      </span>
    )
  }
  return (
    <span className={`rq-status tone-${meta.tone}`}>
      {status === 'flagged' ? <Icon name="flag" size={16} /> : <i className="rq-status-dot" aria-hidden="true" />}
      {['approved', 'closed', 'po_issued', 'completed'].includes(status) ? <Icon name="check" size={16} /> : null}
      {meta.label}
    </span>
  )
}

function JobStatusCard({ request, user, store }) {
  const canJob = canSetJobStatus(user, request) && request.operationalStatus && request.operationalStatus !== 'paid_completed'
  if (!canJob) return null
  return (
    <article className="card rq-card">
      <h2 className="rq-h2">Job Status <InfoTip label="Job status instructions">The creator sets the job status while the work is underway. After a payment the request stays partly paid, or moves to paid when the approved cost is covered. Each change is recorded in history.</InfoTip></h2>
      <label className="field rq-job-status">
        <span>Status</span>
        <select
          value={JOB_STATUSES.includes(request.operationalStatus) ? request.operationalStatus : ''}
          onChange={(event) => {
            if (event.target.value && event.target.value !== request.operationalStatus) {
              store.setOperationalStatus(request.id, event.target.value)
            }
          }}
        >
          {JOB_STATUSES.includes(request.operationalStatus) ? null : <option value="">Choose a status</option>}
          {JOB_STATUSES.map((status) => (
            <option key={status} value={status}>{REQUEST_STATUS[status].label}</option>
          ))}
        </select>
      </label>
    </article>
  )
}

function CloseRequestDialog({ request, figures, onCancel, onSubmit }) {
  const approvedStages = documentStepsFor(request).filter((step) => step.decision === 'approved')
  const [allPaymentMade, setAllPaymentMade] = useState('')
  const [fullyExecuted, setFullyExecuted] = useState('')
  const [confirmedStageIds, setConfirmedStageIds] = useState([])
  const [understandNoReopen, setUnderstandNoReopen] = useState(false)
  const [outcome, setOutcome] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const canSubmit = Boolean(allPaymentMade && fullyExecuted && understandNoReopen && outcome && (fullyExecuted !== 'yes' || !approvedStages.length || confirmedStageIds.length))

  function toggleStage(stepId) {
    setConfirmedStageIds((current) => (current.includes(stepId) ? current.filter((id) => id !== stepId) : [...current, stepId]))
  }

  return (
    <Modal title="Close Request" onClose={onCancel} wide className="close-popup">
      <form
        className="close-form"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!canSubmit || saving) return
          setSaving(true)
          try {
            await onSubmit({
              allPaymentMade,
              fullyExecuted,
              confirmedStageIds: fullyExecuted === 'yes' ? confirmedStageIds : [],
              understandNoReopen: true,
              outcome,
              notes,
            })
          } finally {
            setSaving(false)
          }
        }}
      >
        <p className="hint">Paid {money(figures.actual)} of approved {money(figures.approved)}.</p>
        <fieldset className="pay-choice">
          <legend>Has all payment been made?</legend>
          <div className="pay-choice-grid">
            <label className={`pay-choice-item ${allPaymentMade === 'yes' ? 'on' : ''}`}><input type="radio" name="all-payment" checked={allPaymentMade === 'yes'} onChange={() => setAllPaymentMade('yes')} /> Yes</label>
            <label className={`pay-choice-item ${allPaymentMade === 'no' ? 'on' : ''}`}><input type="radio" name="all-payment" checked={allPaymentMade === 'no'} onChange={() => setAllPaymentMade('no')} /> No</label>
          </div>
        </fieldset>
        <fieldset className="pay-choice">
          <legend>Has the request been fully executed and confirmed?</legend>
          <div className="pay-choice-grid">
            <label className={`pay-choice-item ${fullyExecuted === 'yes' ? 'on' : ''}`}><input type="radio" name="fully-executed" checked={fullyExecuted === 'yes'} onChange={() => setFullyExecuted('yes')} /> Yes</label>
            <label className={`pay-choice-item ${fullyExecuted === 'no' ? 'on' : ''}`}><input type="radio" name="fully-executed" checked={fullyExecuted === 'no'} onChange={() => { setFullyExecuted('no'); setConfirmedStageIds([]) }} /> No</label>
          </div>
        </fieldset>
        {fullyExecuted === 'yes' ? (
          <fieldset className="pay-choice">
            <legend>Select the stages where confirmations for this execution were approved</legend>
            {approvedStages.length ? (
              <div className="pay-choice-grid">
                {approvedStages.map((step) => (
                  <label key={step.id} className={`pay-choice-item ${confirmedStageIds.includes(step.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={confirmedStageIds.includes(step.id)} onChange={() => toggleStage(step.id)} />
                    {step.label}
                  </label>
                ))}
              </div>
            ) : <p className="hint">No approved stages are on this request.</p>}
          </fieldset>
        ) : null}
        <label className={`pay-choice-item close-understand ${understandNoReopen ? 'on' : ''}`}>
          <input type="checkbox" checked={understandNoReopen} onChange={(event) => setUnderstandNoReopen(event.target.checked)} />
          Do you understand that once closed you can no longer reopen this request? Yes
        </label>
        <fieldset className="pay-choice">
          <legend>Are you closing, abandoning or completing?</legend>
          <div className="pay-choice-grid">
            <label className={`pay-choice-item ${outcome === 'closing' ? 'on' : ''}`}><input type="radio" name="close-outcome" checked={outcome === 'closing'} onChange={() => setOutcome('closing')} /> Closing</label>
            <label className={`pay-choice-item ${outcome === 'abandoning' ? 'on' : ''}`}><input type="radio" name="close-outcome" checked={outcome === 'abandoning'} onChange={() => setOutcome('abandoning')} /> Abandoning</label>
            <label className={`pay-choice-item ${outcome === 'completing' ? 'on' : ''}`}><input type="radio" name="close-outcome" checked={outcome === 'completing'} onChange={() => setOutcome('completing')} /> Completing</label>
          </div>
        </fieldset>
        <Field label="Notes">
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
        </Field>
        <div className="btn-row">
          <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" type="submit" disabled={!canSubmit || saving}>Close</button>
        </div>
      </form>
    </Modal>
  )
}

function Progress({ steps }) {
  const current = steps.findIndex((step) => !step.done)
  return (
    <div className="rq-steps-wrap">
      <ol className="rq-steps">
        {steps.map((step, index) => (
          <li key={step.label} className={step.done ? 'done' : index === current ? 'current' : ''}>
            <span>{step.done ? <Icon name="check" size={13} /> : null}</span>
            {step.label}
          </li>
        ))}
      </ol>
    </div>
  )
}

function RqFact({ icon, label, children }) {
  return (
    <div className="rq-fact">
      <span className="rq-fact-ico"><Icon name={icon} size={18} /></span>
      <span>
        <small>{label}</small>
        <strong>{children}</strong>
      </span>
    </div>
  )
}

function RequestDecision({ request, level, user, state, store }) {
  const [comment, setComment] = useState('')
  const ownRequest = user.id === request.requesterId
  const allowed = !ownRequest && userMayDecide(state, user, level, request) && !alreadyActed(request.approval.levels, user)
  if (ownRequest) {
    return <Notice>You raised this request, so another officer must review it.</Notice>
  }
  if (!allowed) {
    return <Notice>Waiting for the {roleLabel(level.role)}. You will be notified if it reaches your desk.</Notice>
  }
  const block = approvalBlock(state, request, 'request')
  return (
    <article className="card card-pad stack">
      <h2>Your Decision</h2>
      <StepDocuments request={request} through="request" />
      <DecisionForm
        comment={comment}
        setComment={setComment}
        note={block || (level.designatedUserId ? `Delegated to you as ${roleLabel(level.role)}.` : `This is the ${roleLabel(level.role)} level.`)}
        approveDisabled={Boolean(block)}
        approveLabel="Approve level"
        onApprove={() => store.decideRequest(request.id, 'approve', comment)}
        onReturn={() => store.decideRequest(request.id, 'return', comment)}
        onReject={() => store.decideRequest(request.id, 'reject', comment)}
      />
    </article>
  )
}

function QuoteBoard({ request, quotes, canSource, user, state, store, quoteLevel }) {
  const [form, setForm] = useState({ supplierId: state.suppliers.find((supplier) => supplier.status !== 'inactive')?.id || '', reference: '', amount: '', deliveryTerms: '', leadDays: '', validity: '', warranty: '', notes: '', attachmentName: '', fileId: '', fileType: '', priceNote: '', deliveryNote: '', qualityNote: '', complianceNote: '' })
  const [fileError, setFileError] = useState('')
  const [chosen, setChosen] = useState(quotes.find((quote) => quote.status === 'received')?.id || '')
  const [justification, setJustification] = useState('')
  const [comment, setComment] = useState('')
  if (!quotes.length && !canSource) return null
  const canDecide = quoteLevel && user.id !== request.requesterId && userMayDecide(state, user, quoteLevel, request) && !alreadyActed(request.quoteApproval.levels, user)
  return (
    <article className="card card-pad stack">
      <div className="card-head"><h2>Quotations</h2></div>
      {quotes.length ? (
        <div className="compare">
          {quotes.map((quote) => {
            const supplier = supplierById(state, quote.supplierId)
            return (
              <label key={quote.id} className={`quote-card ${quote.status === 'recommended' || quote.status === 'approved' ? 'pick' : ''}`}>
                {canSource && quote.status === 'received' ? (
                  <input type="radio" name="recommend" checked={chosen === quote.id} onChange={() => setChosen(quote.id)} />
                ) : null}
                <StatusBadge map={QUOTE_STATUS} status={quote.status} />
                <strong>{supplier?.name}</strong>
                <b>{money(quote.amount)}</b>
                <span>{quote.reference} · {quote.leadDays} days · {quote.deliveryTerms}</span>
                <span>Warranty {quote.warranty || '—'} · valid {quote.validity || '—'}</span>
                <span>{[quote.priceNote, quote.deliveryNote, quote.qualityNote, quote.complianceNote].filter(Boolean).join(' · ')}</span>
                {quote.justification ? <p>{quote.justification}</p> : null}
                {quote.attachmentName ? (
                  <em className="chip quote-file">
                    {quote.attachmentName}
                    {quote.fileId ? <FileActions fileId={quote.fileId} name={quote.attachmentName} compact /> : null}
                  </em>
                ) : null}
              </label>
            )
          })}
        </div>
      ) : <p className="hint">No quotations yet.</p>}
      {canSource ? (
        <form className="stack" onSubmit={(event) => {
          event.preventDefault()
          store.addQuotation({ ...form, requestId: request.id, amount: Number(form.amount), leadDays: Number(form.leadDays) })
        }}>
          <h3>Record a Quotation</h3>
          <div className="form-grid">
            <Field label="Supplier">
              <select value={form.supplierId} onChange={(event) => setForm({ ...form, supplierId: event.target.value })}>
                {state.suppliers.filter((supplier) => supplier.status === 'active').map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </select>
            </Field>
            <Field label="Supplier reference"><input value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} required /></Field>
            <Field label="Amount (NGN)"><input type="number" min="1" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
            <Field label="Lead time (days)"><input type="number" min="0" value={form.leadDays} onChange={(event) => setForm({ ...form, leadDays: event.target.value })} /></Field>
            <Field label="Delivery terms" className="span-2"><input value={form.deliveryTerms} onChange={(event) => setForm({ ...form, deliveryTerms: event.target.value })} required /></Field>
            <Field label="Valid until"><input type="date" value={form.validity} onChange={(event) => setForm({ ...form, validity: event.target.value })} /></Field>
            <Field label="Warranty"><input value={form.warranty} onChange={(event) => setForm({ ...form, warranty: event.target.value })} /></Field>
            <Field label="Price note"><input value={form.priceNote} onChange={(event) => setForm({ ...form, priceNote: event.target.value })} /></Field>
            <Field label="Delivery note"><input value={form.deliveryNote} onChange={(event) => setForm({ ...form, deliveryNote: event.target.value })} /></Field>
            <Field label="Quality note"><input value={form.qualityNote} onChange={(event) => setForm({ ...form, qualityNote: event.target.value })} /></Field>
            <Field label="Compliance note"><input value={form.complianceNote} onChange={(event) => setForm({ ...form, complianceNote: event.target.value })} /></Field>
            {canFileDocuments(user) ? (
              <Field label="Quotation file" className="span-2">
                <input
                  type="file"
                  accept={fileAccept()}
                  onChange={async (event) => {
                    const file = event.target.files?.[0]
                    if (!file) {
                      setForm({ ...form, attachmentName: '', fileId: '', fileType: '' })
                      return
                    }
                    try {
                      const stored = await storeUploadedFile(file)
                      setFileError('')
                      setForm({ ...form, attachmentName: stored.name, fileId: stored.id, fileType: stored.type })
                    } catch (err) {
                      setFileError(err.message || 'The file could not be uploaded.')
                    }
                  }}
                />
                {form.attachmentName ? <FileActions fileId={form.fileId} name={form.attachmentName} type={form.fileType} compact /> : null}
                {fileError ? <p className="hint file-error">{fileError}</p> : null}
              </Field>
            ) : <p className="hint span-2"><InfoTip label="Quotation file instructions">The quotation file is added on the request by the HOD, procurement, accounts, the MD or the site admin.</InfoTip></p>}
          </div>
          <button className="btn btn-teal" type="submit">Add quotation</button>
        </form>
      ) : null}
      {canSource && request.status === 'sourcing' ? (
        <div className="stack">
          <Field label="Why this quotation">
            <textarea rows={3} value={justification} onChange={(event) => setJustification(event.target.value)} placeholder="Price, delivery, quality and compliance." />
          </Field>
          <button className="btn btn-primary" type="button" onClick={() => store.recommendQuotation(request.id, chosen, justification)}>Send recommendation</button>
        </div>
      ) : null}
      {canDecide ? (
        <>
          <StepDocuments request={request} through="quotation" />
          <DecisionForm
            comment={comment}
            setComment={setComment}
            note={approvalBlock(state, request, 'quotation') || (quoteLevel.designatedUserId ? 'Delegated quotation approval. Approving issues the purchase order.' : 'Quotation approval. Approving issues the purchase order.')}
            approveDisabled={Boolean(approvalBlock(state, request, 'quotation'))}
            approveLabel="Approve and issue order"
            onApprove={() => store.decideQuotation(request.id, 'approve', comment)}
            onReject={() => store.decideQuotation(request.id, 'reject', comment)}
          />
        </>
      ) : null}
      {quoteLevel && !canDecide ? (
        <Notice>
          {user.id === request.requesterId
            ? 'You raised this request, so another officer must approve the quotation.'
            : `The recommendation is with ${quoteLevel.designatedUserId ? personName(state, quoteLevel.designatedUserId) : roleLabel(quoteLevel.role)}.`}
        </Notice>
      ) : null}
    </article>
  )
}

function RequestDrawerBar({ children }) {
  const [slot, setSlot] = useState(null)
  useLayoutEffect(() => {
    const bar = document.querySelector('.request-drawer .drawer-bar')
    if (!bar) return undefined
    const node = document.createElement('div')
    node.className = 'rq-drawer-bar'
    bar.insertBefore(node, bar.firstChild)
    bar.classList.add('has-request-bar')
    setSlot(node)
    return () => {
      node.remove()
      bar.classList.remove('has-request-bar')
    }
  }, [])
  if (!slot) return null
  return createPortal(children, slot)
}

function RequestFlagForm({ onSubmit }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const close = () => {
    setOpen(false)
    setReason('')
  }
  return (
    <>
      <button className="btn btn-ghost" type="button" onClick={() => setOpen(true)}><Icon name="flag" size={16} /> Request flag</button>
      {open ? createPortal(
        <Modal title="Request Flag" onClose={close}>
          <form
            className="flag-popup"
            onSubmit={(event) => {
              event.preventDefault()
              if (reason.trim().length < 3) return
              onSubmit(reason.trim())
              close()
            }}
          >
            <label className="flag-popup-field">
              <span>Reason for requesting flag</span>
              <textarea required minLength={3} rows={4} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why this request should be flagged" aria-label="Reason for requesting flag" />
            </label>
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={close}>Cancel</button>
              <button className="btn btn-primary" type="submit">Send flag request</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
    </>
  )
}

function EditRequestPanel({ request, state, store }) {
  const rows = openEditRequests(request)
  if (!rows.length) return null
  return (
    <article className="card rq-card flag-request-panel">
      <h2 className="rq-h2"><Icon name="edit" size={20} /> Edit Requests <InfoTip label="Edit request instructions">Only the MD and the site admin see these requests. Approve one to replace the current details, or ignore it.</InfoTip></h2>
      {rows.map((item) => (
        <div key={item.id} className="flag-request-row">
          <div>
            <strong>{personName(state, item.requestedBy)}</strong>
            <span>{formatWhen(item.requestedAt)} · {item.proposed?.title || request.title}</span>
            <p>{item.reason}</p>
            <p className="muted">{item.proposed?.justification}</p>
          </div>
          <div className="btn-row">
            <button className="btn btn-small btn-ghost" type="button" onClick={() => store.ignoreEditRequest(request.id, item.id)}>Ignore</button>
            <button className="btn btn-small btn-primary" type="button" onClick={() => store.approveEditRequest(request.id, item.id)}>Approve</button>
          </div>
        </div>
      ))}
    </article>
  )
}

function FlagRequestPanel({ request, state, store }) {
  const rows = openFlagRequests(request)
  if (!rows.length) return null
  return (
    <article className="card rq-card flag-request-panel">
      <h2 className="rq-h2"><Icon name="flag" size={20} /> Flag Requests <InfoTip label="Flag request instructions">Only the MD and the site admin see these requests. Ignore one, or flag the request with a compulsory comment.</InfoTip></h2>
      {rows.map((item) => (
        <div key={item.id} className="flag-request-row">
          <div>
            <strong>{personName(state, item.requestedBy)}</strong>
            <span>{formatWhen(item.requestedAt)} · {item.target === 'stage' ? 'Stage' : item.target === 'document' ? 'Document' : 'Request'}</span>
            <p>{item.reason}</p>
          </div>
          <div className="btn-row">
            <button className="btn btn-small btn-ghost" type="button" onClick={() => store.ignoreFlagRequest(request.id, item.id)}>Ignore</button>
            <FlagControl
              flagged={false}
              flagLabel="Flag"
              onFlag={(note) => store.flagRecord({
                requestId: request.id,
                target: item.target || 'request',
                stepId: item.stepId,
                documentId: item.documentId,
                note,
              })}
            />
          </div>
        </div>
      ))}
    </article>
  )
}

function requestFocus() {
  const search = new URLSearchParams((window.location.hash.split('?')[1] || ''))
  return {
    stage: search.get('stage') || '',
    document: search.get('document') || '',
    comment: search.get('comment') || '',
    addSchedule: search.get('addSchedule') || '',
  }
}

function CommentBox({ requestId }) {
  const { comment } = useStore()
  const [text, setText] = useState('')
  return (
    <form className="stack" onSubmit={(event) => { event.preventDefault(); comment(requestId, text); setText('') }}>
      <textarea rows={2} aria-label="Add a comment" placeholder="Add a comment..." value={text} onChange={(event) => setText(event.target.value)} />
      <button className="btn btn-primary rq-add" type="submit">Add to history</button>
    </form>
  )
}
