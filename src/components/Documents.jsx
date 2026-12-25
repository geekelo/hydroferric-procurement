import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { REQUEST_STATUS, URGENCIES } from '../domain/constants.js'
import { canApproveAssignedDocument, canAssignDocumentApprover, canCommentOnRequest, canEditDocumentFlow, canFileOnRequest, canMarkMobilizationPaid, canReorderFlowStep, canResolveRequestComments, canUploadMobilizationReceipt, commentsForRequest, documentApprovalCandidates, documentStepsFor, documentsDecided, documentsForRequest, flowStepReviewed, listedPriorApproverIds, looksLikeQuotation, missingSteps, stageSettled, stepLock } from '../domain/documents.js'
import { canFlag, commentIsLeadership, displayStatus, documentActionsLocked, requestActionsLocked, requestIsClosed, stageActionsLocked, stageAllowsFlaggedUpload } from '../domain/flags.js'
import { currentUser, personName } from '../domain/selectors.js'
import { isRequestParty, requestOfficerId } from '../domain/desk.js'
import { canOpenProjectRequest, projectRequests } from '../domain/visibility.js'
import { useStore } from '../domain/store.jsx'
import { requestTotal } from '../domain/workflow.js'
import { fileSize, formatDate, formatWhen, money, monthKey, monthLabel } from '../lib/format.js'
import { AVATAR_TONES, initials } from '../lib/people.js'
import { Icon } from './Icons.jsx'
import { PAYMENT_TERMS, requestDates, requestMatches, requestTermMatches, requestVendorIds, vesselsOf } from '../domain/filters.js'
import { projectPageHash } from '../domain/projects.js'
import { ConfirmDialog, Drawer, Field, InfoTip, Modal, StatusBadge } from './ui.jsx'

export const DOCUMENT_WORKFLOW_INFO = 'Add the first stage with its name and description. After it is created, the stage is locked. Later stages use Add New Stage. Locked stages can be reordered. Accept or reject each document, then approve or disapprove the stage. When the open stage is approved, the next stage opens.'
import { FileActions, FileViewer } from './FileActions.jsx'
import { fileAccept, storeUploadedFile } from '../lib/files.js'

const STATUS_ICON = {
  closed: 'check',
  approved: 'check',
  po_issued: 'check',
  recommended: 'admin',
  in_approval: 'admin',
  rejected: 'close',
  cancelled: 'close',
  returned: 'close',
}

export function RequestList({ project, openRequestId = '' }) {
  const { state, addProjectDocument } = useStore()
  const [openId, setOpenId] = useState(openRequestId)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [filters, setFilters] = useState(false)
  const [vendor, setVendor] = useState('')
  const [vessel, setVessel] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [terms, setTerms] = useState('')
  const [days, setDays] = useState('')
  const user = currentUser(state)
  const showTerms = ['finance', 'admin'].includes(user.role)
  const requests = projectRequests(state, user, project)
  const [tab, setTab] = useState('mine')
  const mine = requests.filter((request) => isRequestParty(user, request))
  const others = requests.filter((request) => !isRequestParty(user, request))
  const pool = tab === 'mine' ? mine : others
  const vessels = vesselsOf(requests)
  const vendors = [...new Set(requests.flatMap((request) => [...requestVendorIds(state, request)]))]
    .map((id) => state.suppliers.find((item) => item.id === id))
    .filter((item) => item && (item.status !== 'inactive' || ['admin', 'management'].includes(user.role)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const shown = pool
    .filter((request) => status === 'all' || request.status === status)
    .filter((request) => requestMatches(state, request, { keyword: query, from, to, vessel, vendor }))
    .filter((request) => requestTermMatches(state, request, terms, days))
    .sort((a, b) => {
      const diff = new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
      if (diff) return sort === 'newest' ? -diff : diff
      return sort === 'newest' ? b.number.localeCompare(a.number) : a.number.localeCompare(b.number)
    })
  const openRequest = mine.find((request) => request.id === openId)
  return (
    <section className="req-board">
      <div>
        <div className="req-board-head">
          <h2>Requests</h2>
          <InfoTip label="Project request instructions">{requests.length} {requests.length === 1 ? 'request' : 'requests'} on this project. You can open the requests you created and the requests where you are the OIC.</InfoTip>
        </div>
        <div className="cm-tabs" role="tablist" aria-label="Project requests">
          <button className={`cm-tab ${tab === 'mine' ? 'on' : ''}`} type="button" onClick={() => setTab('mine')}>My Requests ({mine.length})</button>
          <button className={`cm-tab ${tab === 'others' ? 'on' : ''}`} type="button" onClick={() => setTab('others')}>Other Requests ({others.length})</button>
        </div>
      </div>
      <div className={`req-tools ${filters ? 'open' : ''}`}>
        <label className="req-search">
          <Icon name="search" size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search number, title, vessel or vendor" aria-label="Search requisitions" />
        </label>
        <button className="req-filter" type="button" aria-expanded={filters} aria-label="Filter requisitions" onClick={() => setFilters((value) => !value)}>
          <Icon name="filter" size={18} />
        </button>
        <select aria-label="All statuses" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">All statuses</option>
          {Object.entries(REQUEST_STATUS).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
        </select>
        <select aria-label="Newest first" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <select aria-label="Vendor" value={vendor} onChange={(event) => setVendor(event.target.value)}>
          <option value="">All vendors</option>
          {vendors.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </select>
        <select aria-label="Vessel where used" value={vessel} onChange={(event) => setVessel(event.target.value)} disabled={!vessels.length}>
          <option value="">All vessels</option>
          {vessels.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        {showTerms ? (
          <>
            <select aria-label="Payment terms" value={terms} onChange={(event) => { setTerms(event.target.value); if (event.target.value !== 'days') setDays('') }}>
              <option value="">All payment terms</option>
              {PAYMENT_TERMS.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
            </select>
            {terms === 'days' ? (
              <input className="req-days" type="number" min="1" value={days} onChange={(event) => setDays(event.target.value)} placeholder="Number of days" aria-label="Number of days" />
            ) : null}
          </>
        ) : null}
        <label className="req-date">
          <span>Started from</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Started from" />
        </label>
        <label className="req-date">
          <span>to</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Started to" />
        </label>
      </div>
      {shown.length ? (
        <div className="stack">
          {shown.map((request) => (
            <RequestRow
              key={request.id}
              request={request}
              locked={!canOpenProjectRequest(user, request)}
              onOpen={() => { if (canOpenProjectRequest(user, request)) setOpenId(request.id) }}
            />
          ))}
        </div>
      ) : <p className="hint">{pool.length ? 'No requisitions match these filters.' : tab === 'mine' ? 'You have no requests on this project.' : 'No other requests on this project.'}</p>}
      {openRequest ? (
        <Drawer className="request-drawer" mobile="popup" title={`${openRequest.number} · ${openRequest.title}`} head={<RequestPopupHead request={openRequest} project={project} state={state} />} onClose={() => setOpenId('')}>
          <RequestDocuments
            state={state}
            request={openRequest}
            allowed={canFileOnRequest(user, openRequest, project)}
            onOpenRequest={() => setOpenId('')}
            onFile={async (category, file, description, amount) => {
              const stored = await storeUploadedFile(file)
              addProjectDocument({
                projectId: project.id,
                category,
                requestId: openRequest.id,
                name: stored.name,
                size: stored.size,
                mimeType: stored.type,
                fileId: stored.id,
                description,
                amount,
              })
            }}
          />
        </Drawer>
      ) : null}
    </section>
  )
}

function RequestRow({ request, onOpen, locked = false }) {
  const { state } = useStore()
  const comments = commentsForRequest(state, request.id)
  const unresolved = comments.filter((comment) => !comment.resolved && !comment.hidden).length
  const shownStatus = displayStatus(state, request)
  const dates = requestDates(state, request)
  const body = (
    <>
      <span className="req-ico"><Icon name={shownStatus === 'flagged' ? 'flag' : 'file'} size={18} /></span>
      <span className="req-id">
        <strong>{shownStatus === 'flagged' ? <><Icon name="flag" size={13} /> </> : null}{request.number}</strong>
        <span>{request.title}</span>
        {locked ? <span>{personName(state, request.requesterId)} · View only</span> : null}
      </span>
      <span className="req-meta">
        <span className="req-money"><Icon name="pay" size={15} />{money(requestTotal(request))}</span>
        <span className="req-comments">
          <Icon name="comment" size={15} />
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          {unresolved ? <b>{unresolved} new</b> : null}
        </span>
      </span>
      <span className="req-status">
        {STATUS_ICON[shownStatus] ? <Icon name={STATUS_ICON[shownStatus]} size={13} /> : null}
        <StatusBadge map={REQUEST_STATUS} status={shownStatus} />
      </span>
      <span className="req-dates">
        <span><Icon name="calendar" size={14} /> Start <b>{formatDate(dates.start)}</b></span>
        <span><Icon name="flag" size={14} /> End <b>{formatDate(dates.end)}</b></span>
        <span><Icon name="check" size={14} /> Paid <b>{formatDate(dates.paid)}</b></span>
        {request.vessel ? <span className="req-vessel"><Icon name="box" size={14} /> {request.vessel}</span> : null}
      </span>
      <span className="req-go" aria-hidden="true">{locked ? <Icon name="lock" size={16} /> : <Icon name="chevron" size={16} />}</span>
    </>
  )
  if (locked) return <div className={`request-row locked status-${shownStatus}`}>{body}</div>
  return (
    <button className={`request-row status-${shownStatus}`} type="button" onClick={onOpen}>
      {body}
    </button>
  )
}

function requestedAt(request) {
  return request.history?.find((entry) => /submitted/i.test(entry.action))?.at || request.createdAt
}

function RequestPopupHead({ request, project, state }) {
  return (
    <div className="popup-id">
      <span className="req-ico"><Icon name="file" size={18} /></span>
      <span className="popup-copy">
        <strong>{request.number} <span>|</span> {request.title}</strong>
        <span>Requisition for {project?.name} · Creator: {personName(state, request.requesterId)} · Requested on {formatWhen(requestedAt(request))}</span>
      </span>
      <StatusBadge map={REQUEST_STATUS} status={displayStatus(state, request)} />
    </div>
  )
}

function RequisitionFacts({ state, request, project }) {
  const urgency = URGENCIES.find((item) => item.id === request.urgency)
  const tone = request.urgency === 'critical' || request.urgency === 'high' ? 'bad' : 'info'
  return (
    <section className="req-facts">
      <div>
        <Fact icon="admin" label="OIC">{personName(state, requestOfficerId(request))}</Fact>
        <Fact icon="building" label="Department">{request.department}</Fact>
        <Fact icon="flag" label="Urgency"><span className={`badge tone-${tone}`}>{urgency?.label || request.urgency}</span></Fact>
      </div>
      <div>
        <Fact icon="project" label="Project"><a href={projectPageHash(project, request.id)}>{project?.name}</a></Fact>
        <Fact icon="calendar" label="Date requested">{formatWhen(requestedAt(request))}</Fact>
        <Fact icon="invoice" label="Estimate (total)">{money(requestTotal(request))}</Fact>
        <Fact icon="quotes" label="Description">{request.justification}</Fact>
      </div>
      {request.attachments?.length ? (
        <div className="rq-desc-docs">
          <h3>Description Documents</h3>
          <div className="chips">
            {request.attachments.map((file) => (
              <span key={file.id} className="chip rq-file">
                <Icon name="clip" size={16} />
                {file.name}
                {file.fileId ? <FileActions fileId={file.fileId} name={file.name} type={file.type} compact /> : null}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function Fact({ icon, label, children }) {
  return (
    <p className="fact">
      <Icon name={icon} size={16} />
      <small>{label}</small>
      <strong>{children}</strong>
    </p>
  )
}

function RequestDocuments({ state, request, allowed, onFile, onOpenRequest }) {
  const project = state.projects.find((item) => item.id === request.projectId)
  return (
    <div className="stack">
      <RequisitionFacts state={state} request={request} project={project} />
      <p className="hint desk-only"><a href={`#/requests/${request.id}`} onClick={onOpenRequest}>Open requisition</a></p>
      <div className="doc-mobile">
        <div className="req-chip">
          <span>
            <strong>{request.number}</strong>
            <span>{request.title}</span>
          </span>
          <StatusBadge map={REQUEST_STATUS} status={displayStatus(state, request)} />
        </div>
        <RequestProgress request={request} state={state} />
        <div className="doc-flow-info">
          <InfoTip label="Document workflow instructions">
            <p>Everyone can view the flow. Only the HOD, procurement, the MD or the site admin can upload. Approving officers review documents and decide the stage.</p>
          </InfoTip>
        </div>
      </div>
      <DocumentWorkflow request={request} allowed={allowed} onFile={onFile} />
      <RequestComments request={request} />
      <RequestCommentFab request={request} />
    </div>
  )
}

// Full document flow: visible to everyone who can open the request. Uploads stay with non-approval roles.
export function DocumentWorkflow({ request, allowed = false, onFile = null, focusStage = '', focusDocument = '', hideFlowInfo = false }) {
  const { state, addProjectDocument, addRequestFlowStep, removeRequestFlowStep, reorderRequestFlowStep, assignDocumentApprover, approveDocument, rejectDocument, approveFlowStep, rejectFlowStep, deleteDocument, setMobilizationPayment, addMobilizationReceipt } = useStore()
  const user = currentUser(state)
  const project = state.projects.find((item) => item.id === request.projectId)
  const locked = requestActionsLocked(state, request)
  const canUpload = !request.archived && (allowed || canFileOnRequest(user, request, project))
  const canEditFlow = !locked && canEditDocumentFlow(user, request, state)
  const [stageName, setStageName] = useState('')
  const [stageDescription, setStageDescription] = useState('')
  const [stageFormOpen, setStageFormOpen] = useState(false)
  const fileHandler = onFile || (async (category, file, description, amount) => {
    const stored = await storeUploadedFile(file)
    addProjectDocument({
      projectId: project.id,
      category,
      requestId: request.id,
      name: stored.name,
      size: stored.size,
      mimeType: stored.type,
      fileId: stored.id,
      description,
      amount,
    })
  })
  const steps = documentStepsFor(request)
  const files = documentsForRequest(state, request)
  useEffect(() => {
    const target = focusDocument ? `doc-${focusDocument}` : focusStage ? `stage-${focusStage}` : ''
    if (!target) return undefined
    const timer = window.setTimeout(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 320)
    return () => window.clearTimeout(timer)
  }, [focusDocument, focusStage])
  const canAssign = canAssignDocumentApprover(user, request, state)
  const approvalChoices = documentApprovalCandidates(state, request, user)
  const canMarkPaid = canMarkMobilizationPaid(user, project)
  const canReceipt = !request.archived && canUploadMobilizationReceipt(user, request, project)
  const panel = (item, index) => (
    <CategoryPanel
      state={state}
      request={request}
      step={item}
      index={index}
      rows={files.filter((file) => file.category === item.id)}
      waiting={stepLock(state, request, item.id)}
      allowed={canUpload}
      canReceipt={canReceipt}
      canApprove={!locked && canApproveAssignedDocument(state, user, request, item.id)}
      focusDocument={focusDocument}
      canAssign={!locked && canAssign && !stepLock(state, request, item.id)}
      approvalChoices={approvalChoices}
      onAssign={(approverId) => assignDocumentApprover(request.id, item.id, approverId)}
      canMarkPaid={canMarkPaid}
      canMove={canEditFlow && canReorderFlowStep(state, request, item.id)}
      canMoveUp={canReorderFlowStep(state, request, steps[index - 1]?.id)}
      canMoveDown={canReorderFlowStep(state, request, steps[index + 1]?.id)}
      onMove={(direction) => reorderRequestFlowStep(request.id, item.id, direction)}
      canRemove={canEditFlow && !flowStepReviewed(state, request, item.id)}
      onRemove={() => removeRequestFlowStep(request.id, item.id)}
      onFile={fileHandler}
      onApprove={(id) => approveDocument(project.id, id)}
      onReject={(id, reason) => rejectDocument(project.id, id, reason)}
      onApproveStage={() => approveFlowStep(project.id, request.id, item.id)}
      onRejectStage={(reason) => rejectFlowStep(project.id, request.id, item.id, reason)}
      onDelete={(id) => deleteDocument(project.id, id)}
      onPayment={(id, paymentStatus) => setMobilizationPayment(project.id, id, paymentStatus)}
      onReceipt={async (id, receipt, description) => {
        const stored = await storeUploadedFile(receipt)
        addMobilizationReceipt({
          projectId: project.id,
          documentId: id,
          name: stored.name,
          size: stored.size,
          mimeType: stored.type,
          fileId: stored.id,
          description,
        })
      }}
    />
  )
  return (
    <div className="doc-stages">
      {hideFlowInfo ? null : (
        <div className="doc-work-title">
          <h3>Document Workflow</h3>
          <InfoTip label="Document workflow instructions">{DOCUMENT_WORKFLOW_INFO}</InfoTip>
        </div>
      )}
      {steps.length ? steps.map((item, index) => {
        const waiting = stepLock(state, request, item.id)
        const ready = stageSettled(request, item.id, files.filter((file) => file.category === item.id))
        return (
          <section key={item.id} id={`stage-${item.id}`} className={`doc-stage-card ${ready ? 'ready' : ''} ${waiting ? 'locked' : ''} ${item.id === focusStage ? 'focus' : ''}`}>
            {panel(item, index)}
          </section>
        )
      }) : <p className="hint">No document stages on this request yet.</p>}
      {canEditFlow ? <NewStageButton first={!steps.length} onClick={() => setStageFormOpen(true)} /> : null}
      {canEditFlow && stageFormOpen ? (
        <StageCreateForm
          first={!steps.length}
          name={stageName}
          description={stageDescription}
          onName={setStageName}
          onDescription={setStageDescription}
          onClose={() => {
            setStageFormOpen(false)
            setStageName('')
            setStageDescription('')
          }}
          onCreate={() => {
            addRequestFlowStep(request.id, stageName.trim(), stageDescription.trim())
            setStageName('')
            setStageDescription('')
            setStageFormOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}

function StageNotice({ tone = 'info', icon, title, action = null, children }) {
  return (
    <div className={`doc-notice doc-notice-${tone}${action ? ' doc-notice-split' : ''}`} role="status">
      <span className="doc-notice-mark"><Icon name={icon} size={15} /></span>
      <div className="doc-notice-copy">
        <strong>{title}</strong>
        {children ? <div className="doc-notice-body">{children}</div> : null}
      </div>
      {action ? <div className="doc-notice-action">{action}</div> : null}
    </div>
  )
}

function NewStageButton({ onClick, first = false }) {
  return (
    <button className="doc-new-stage" type="button" onClick={onClick}>
      <Icon name="plus" size={16} />
      {first ? 'ADD FIRST STAGE' : 'ADD NEW STAGE'}
    </button>
  )
}

function StageCreateForm({ first = false, name, description, onName, onDescription, onClose, onCreate }) {
  const ready = name.trim().length >= 3 && description.trim().length >= 3
  return (
    <Modal title={first ? 'Add First Stage' : 'Add New Stage'} onClose={onClose}>
      <form
        className="doc-stage-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!ready) return
          onCreate()
        }}
      >
        <Field label="Stage name">
          <input value={name} onChange={(event) => onName(event.target.value)} placeholder="Name this stage" aria-label="New stage name" autoFocus />
        </Field>
        <Field label="Description">
          <textarea value={description} onChange={(event) => onDescription(event.target.value)} placeholder="What this stage is for" aria-label="New stage description" rows={3} />
        </Field>
        <div className="btn-row">
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" disabled={!ready}>Create stage</button>
        </div>
      </form>
    </Modal>
  )
}

function stageStatus(step, rows, locked, ready) {
  if (locked) return { label: 'Locked', tone: 'pill-locked' }
  if (ready || step.decision === 'approved') return { label: 'Approved', tone: 'pill-approved' }
  if (step.decision === 'rejected') return { label: 'Disapproved', tone: 'pill-bad' }
  return { label: 'Requested Document', tone: rows.length ? 'pill-wait' : 'pill-open' }
}

function StaffSearchSelect({ value, people, onChange, label }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef(null)
  const search = useRef(null)
  const selected = people.find((person) => person.id === value)
  const needle = query.trim().toLowerCase()
  const filtered = people.filter((person) => `${person.name} ${person.department || ''}`.toLowerCase().includes(needle))
  const showNone = !needle || 'none'.includes(needle)
  const shown = selected ? `${selected.name}${selected.department ? ` · ${selected.department}` : ''}` : 'None'

  useEffect(() => {
    if (!open) return undefined
    const onDoc = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    window.addEventListener('keydown', onKey)
    const timer = window.setTimeout(() => search.current?.focus(), 0)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
    }
  }, [open])

  function choose(next) {
    onChange(next)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className={`doc-staff-pick ${open ? 'open' : ''}`} ref={root}>
      <button
        className="doc-staff-pick-btn"
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{shown}</span>
        <Icon name={open ? 'chevronup' : 'chevron'} size={14} />
      </button>
      {open ? (
        <div className="doc-staff-pick-pop">
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search staff name"
            aria-label="Search staff name"
          />
          <div className="doc-staff-pick-list" role="listbox" aria-label={label}>
            {showNone ? <button className={`doc-staff-pick-option ${value ? '' : 'on'}`} type="button" role="option" aria-selected={!value} onClick={() => choose('')}>None</button> : null}
            {filtered.map((person) => (
              <button
                key={person.id}
                className={`doc-staff-pick-option ${person.id === value ? 'on' : ''}`}
                type="button"
                role="option"
                aria-selected={person.id === value}
                onClick={() => choose(person.id)}
              >
                {person.name}{person.department ? ` · ${person.department}` : ''}
              </button>
            ))}
            {needle && !filtered.length ? <p className="doc-staff-pick-empty">No staff match that name.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function RequestProgress({ request, state }) {
  const files = documentsForRequest(state, request)
  const stages = documentStepsFor(request).map((step) => ({
    id: step.id,
    label: step.label,
    done: stageSettled(request, step.id, files.filter((file) => file.category === step.id)),
  }))
  const current = stages.findIndex((step) => !step.done)
  return (
    <ol className="doc-progress">
      {stages.map((step, index) => (
        <li key={step.id} className={step.done ? 'done' : index === current ? 'current' : ''}>
          <span>{step.done ? <Icon name="check" size={12} /> : index + 1}</span>
          {step.label}
        </li>
      ))}
    </ol>
  )
}

function CategoryPanel({ state, request, step, index = 0, rows, waiting, allowed, canReceipt = false, canApprove, canAssign = false, approvalChoices = [], onAssign, canMarkPaid, canMove = false, canMoveUp = false, canMoveDown = false, onMove, canRemove = false, onRemove, onFile, onApprove, onReject, onApproveStage, onRejectStage, onDelete, onPayment, onReceipt, focusDocument = '' }) {
  const { flagRecord, unflagRecord } = useStore()
  const user = currentUser(state)
  const settled = stageSettled(request, step.id, rows)
  const decided = documentsDecided(rows)
  const pending = rows.filter((file) => file.stored && file.status === 'pending')
  const frozen = stageActionsLocked(state, request, step.id)
  const uploadOpen = stageAllowsFlaggedUpload(state, request, step)
  const canUploadHere = allowed && !waiting && !request.archived && (!settled || uploadOpen) && (!frozen || uploadOpen)
  const status = stageStatus(step, rows, waiting, settled)
  const canReviewDocuments = canApprove && !waiting && !frozen && step.decision !== 'approved'
  const canDecideStage = canApprove && !waiting && !frozen && decided && step.decision !== 'approved'
  const assignedName = step.approverId ? personName(state, step.approverId) : ''
  const priorApproverNames = listedPriorApproverIds(step, rows).map((id) => personName(state, id)).filter(Boolean)
  const approvedName = step.decision === 'approved' && step.decidedBy ? personName(state, step.decidedBy) : assignedName
  const canChangeApproval = canAssign && !waiting && !frozen && step.decision !== 'approved'
  const [rejectingStage, setRejectingStage] = useState(false)
  const [stageReason, setStageReason] = useState('')
  const [confirm, setConfirm] = useState(null)
  const assignedApproverId = step.approverId || ''
  const [draftApproverId, setDraftApproverId] = useState(assignedApproverId)
  const [draftSourceId, setDraftSourceId] = useState(assignedApproverId)
  if (draftSourceId !== assignedApproverId) {
    setDraftSourceId(assignedApproverId)
    setDraftApproverId(assignedApproverId)
  }
  const stageApproved = step.decision === 'approved' || settled
  const focusedHere = Boolean(focusDocument && rows.some((file) => file.id === focusDocument))
  const [docsOpen, setDocsOpen] = useState(() => focusedHere || !stageApproved)
  const stageDescription = step.description || (step.before ? `Required before ${step.before}.` : '')
  useEffect(() => {
    if (focusedHere) {
      setDocsOpen(true)
      return
    }
    if (stageApproved) setDocsOpen(false)
  }, [focusedHere, stageApproved])
  return (
    <>
      <header className="doc-stage-head">
        <span className={`doc-step-index ${settled ? 'ready' : ''} ${waiting ? 'locked' : ''}`}>{settled ? <Icon name="check" size={14} /> : waiting ? <Icon name="lock" size={14} /> : index + 1}</span>
        <div className="doc-stage-id">
          <div className="doc-stage-title">
            <h3>{step.flagged ? <><Icon name="flag" size={16} /> </> : null}{step.label}</h3>
            <InfoTip label="Stage instructions">
              <ul>
                <li>The name and description of this stage are locked.</li>
                <li>Accept or reject each filed document first. A rejected document does not block the stage. Then approve or disapprove the stage.</li>
                <li>The next stage opens only after this stage is approved.</li>
                {step.decision === 'rejected' ? <li>This stage is disapproved. Upload a replacement, then review the documents again.</li> : null}
                {canRemove ? <li>No document has been accepted or rejected on this stage yet.</li> : null}
                <li>Select a document, or use the eye icon, to view it. Use the tick to accept it or the cross to reject it.</li>
                <li>Approved stages keep uploaded documents collapsed. Open stages show their documents.</li>
                {!allowed && !waiting ? <li>View only. The HOD, procurement, the MD or the site admin uploads documents for this stage.</li> : null}
                <li>Assign an officer from any department to review documents and decide this stage.</li>
              </ul>
            </InfoTip>
          </div>
          {stageDescription ? <p className="doc-stage-desc">{stageDescription}</p> : null}
        </div>
        <div className="doc-stage-actions">
          <div className="doc-stage-status">
            <span className={`pill ${step.flagged || frozen ? 'pill-bad' : status.tone}`}>{step.flagged ? 'Flagged' : frozen ? 'Locked' : status.label}</span>
            {step.decision === 'approved' && approvedName ? <span className="doc-stage-by">by {approvedName}</span> : null}
          </div>
          {canMove ? (
            <>
              <button className="doc-icon-btn" type="button" title="Move up" aria-label={`Move ${step.label} up`} disabled={!canMoveUp} onClick={() => onMove('up')}><Icon name="chevronup" size={15} /></button>
              <button className="doc-icon-btn" type="button" title="Move down" aria-label={`Move ${step.label} down`} disabled={!canMoveDown} onClick={() => onMove('down')}><Icon name="chevron" size={15} /></button>
            </>
          ) : null}
          {canRemove ? <button className="btn btn-small btn-ghost" type="button" onClick={onRemove}>Remove stage</button> : null}
        </div>
      </header>
      {canFlag(user) && !request.archived && !requestIsClosed(request) ? (
        <FlagControl
          flagged={step.flagged}
          onFlag={(note) => flagRecord({ requestId: request.id, target: 'stage', stepId: step.id, note })}
          onUnflag={() => unflagRecord({ requestId: request.id, target: 'stage', stepId: step.id })}
        />
      ) : null}
      {frozen ? <StageNotice tone="lock" icon="flag" title={requestIsClosed(request) ? 'Request Closed' : 'Request Flagged'}>{requestIsClosed(request) ? 'This request is closed. Stage actions stay locked.' : uploadOpen ? 'Review stays locked until this request is unflagged. Uploads are still allowed on this flagged stage.' : 'Actions stay locked until this request is unflagged.'}</StageNotice> : null}
      {waiting ? <StageNotice tone="lock" icon="lock" title="Stage Locked">Waiting for approval of {waiting}.</StageNotice> : null}
      {step.decision === 'rejected' ? (
        <StageNotice tone="bad" icon="close" title="Stage Disapproved">
          {step.decisionNote ? <p>{step.decisionNote}</p> : null}
          <p>Upload a replacement, then review the documents again.</p>
        </StageNotice>
      ) : null}
      {!waiting && step.decision !== 'approved' ? (
        <div className="doc-assign">
          <StageNotice
            tone={approvedName ? 'info' : 'wait'}
            icon="admin"
            title={approvedName ? 'Assigned for Approval' : 'Approval Not Assigned'}
            action={canChangeApproval ? (
              <div className="rq-delegate">
                <button className="btn btn-small btn-primary doc-assign-btn" type="button" onClick={() => onAssign(draftApproverId)}>
                  {step.approverId ? 'Reassign' : 'Assign'}
                </button>
                <StaffSearchSelect
                  value={draftApproverId}
                  people={approvalChoices}
                  onChange={setDraftApproverId}
                  label={`${step.approverId ? 'Reassign' : 'Assign'} approval for ${step.label}`}
                />
              </div>
            ) : null}
          >
            {priorApproverNames.length ? (
              <p className="doc-assign-prior">Previously reviewed by {priorApproverNames.join(', ')}</p>
            ) : null}
            {approvedName ? <strong className="doc-assign-name">{approvedName}</strong> : null}
          </StageNotice>
        </div>
      ) : null}
      {rows.length ? (
        <>
          <button
            className={`doc-files-toggle ${docsOpen ? 'open' : ''}`}
            type="button"
            aria-expanded={docsOpen}
            aria-controls={`stage-docs-${step.id}`}
            onClick={() => setDocsOpen((open) => !open)}
          >
            <span className="doc-files-toggle-mark" aria-hidden="true">
              <Icon name={docsOpen ? 'chevronup' : 'chevron'} size={22} />
            </span>
            <span className="doc-files-toggle-copy">
              <strong>{docsOpen ? 'Hide documents' : 'Show documents'}</strong>
              <small>{rows.length} {rows.length === 1 ? 'document' : 'documents'} uploaded</small>
            </span>
          </button>
          {docsOpen ? (
            <div className="doc-tiles" id={`stage-docs-${step.id}`}>
              {rows.map((file) => (
                <DocumentCard
                  key={file.id}
                  state={state}
                  request={request}
                  file={file}
                  canApprove={canReviewDocuments}
                  canMarkPaid={!frozen && canMarkPaid}
                  canUpload={!frozen && allowed}
                  canReceipt={!frozen && canReceipt}
                  onApprove={() => onApprove(file.id)}
                  onReject={(reason) => onReject(file.id, reason)}
                  onDelete={() => onDelete(file.id)}
                  onPayment={(paymentStatus) => onPayment(file.id, paymentStatus)}
                  onReceipt={(receipt, description) => onReceipt(file.id, receipt, description)}
                  focused={file.id === focusDocument}
                />
              ))}
            </div>
          ) : null}
        </>
      ) : <p className="hint">{waiting ? 'Nothing to show until the previous stage is approved.' : 'Nothing filed yet.'}</p>}
      {canApprove && !waiting && pending.length ? <StageNotice tone="wait" icon="file" title="Documents Waiting for Review">Accept or reject every filed document before deciding this stage.</StageNotice> : null}
      {canDecideStage ? (
        <div className="doc-stage-review">
          <StageNotice tone="info" icon="check" title="Ready for a Stage Decision">Every filed document has been reviewed. A rejected document does not block this stage. Approve or disapprove it.</StageNotice>
          <div className="btn-row">
            <button className="btn btn-primary btn-small" type="button" onClick={() => setConfirm('approve')}>Approve stage</button>
            <button className="btn btn-ghost btn-small" type="button" onClick={() => setRejectingStage((open) => !open)}>Disapprove stage</button>
          </div>
          {rejectingStage ? (
            <form
              className="upload-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (stageReason.trim().length < 3) return
                setConfirm('disapprove')
              }}
            >
              <Field label="Reason for disapproving this stage">
                <textarea required minLength={3} rows={2} value={stageReason} onChange={(event) => setStageReason(event.target.value)} placeholder="Why this stage is disapproved" />
              </Field>
              <button className="btn btn-small btn-primary" type="submit">Disapprove stage</button>
            </form>
          ) : null}
        </div>
      ) : null}
      {canUploadHere ? (
        <UploadBox
          label={`Upload ${step.label} for ${request.number}`}
          onUpload={({ file, description, amount }) => onFile(step.id, file, description, amount)}
          quotation={looksLikeQuotation(step.label, step.description, step.before)}
        />
      ) : null}
      {confirm ? (
        <ConfirmDialog
          title={confirm === 'approve' ? 'Approve This Stage?' : 'Disapprove This Stage?'}
          text={confirm === 'approve' ? 'Continue to approve this stage, or cancel to leave it unchanged.' : 'Continue to disapprove this stage, or cancel to leave it unchanged.'}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm === 'approve') onApproveStage()
            else {
              onRejectStage(stageReason.trim())
              setStageReason('')
              setRejectingStage(false)
            }
            setConfirm(null)
          }}
        />
      ) : null}
    </>
  )
}

export function StepDocuments({ request, through }) {
  const { state } = useStore()
  if (!request) return null
  const flow = documentStepsFor(request)
  const end = flow.findIndex((step) => step.id === through)
  const steps = end < 0 ? flow : flow.slice(0, end + 1)
  const files = documentsForRequest(state, request)
  const missing = missingSteps(state, request, through)
  return (
    <div className="stack">
      {missing.length ? <p className="hint">{missing.map((step) => step.label).join(', ')} must be approved on this request before this can be approved.</p> : null}
      {steps.map((step) => {
        const waiting = stepLock(state, request, step.id)
        const rows = files.filter((file) => file.category === step.id)
        return (
          <div key={step.id}>
            <strong>{step.label}</strong>
            {waiting ? <p className="doc-lock">LOCKED (Waiting for approval of {waiting})</p> : null}
            <FileList state={state} files={rows} />
          </div>
        )
      })}
      <p className="hint"><a href={projectPageHash(request.projectId, request.id)}>Open this request on the project</a></p>
    </div>
  )
}

function DocumentCard({ state, request, file, canApprove, canMarkPaid, canUpload, canReceipt = false, onApprove, onReject, onDelete, onPayment, onReceipt, focused = false }) {
  const frozen = documentActionsLocked(state, request, file)
  const [viewing, setViewing] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const tone = file.status === 'approved' ? 'good' : file.status === 'rejected' ? 'bad' : 'wait'
  const kind = (file.name.split('.').pop() || 'file').slice(0, 4).toUpperCase()
  const reviewable = file.stored && file.status === 'pending' && canApprove && !frozen
  const closeReject = () => {
    setRejecting(false)
    setReason('')
  }
  return (
    <div className={`doc-tile tone-${tone} ${focused ? 'focus' : ''}`} id={`doc-${file.id}`}>
      <button className="doc-tile-open" type="button" title={`View ${file.name}`} aria-label={file.name} onClick={() => setViewing(true)}>
        <span className={`doc-chip tone-${tone}`} aria-hidden="true">{kind}</span>
        <strong>{file.flagged ? <><Icon name="flag" size={13} /> </> : null}{file.name}</strong>
        {file.description ? <span className="doc-tile-desc">{file.description}</span> : null}
        <span className="doc-tile-meta">
          {file.uploadedBy ? personName(state, file.uploadedBy) : file.source}
          {file.uploadedAt ? ` · ${formatWhen(file.uploadedAt)}` : ''}
        </span>
      </button>
      <div className="doc-tile-foot">
        <span className={`pill ${file.flagged ? 'pill-bad' : `pill-${tone}`}`}>{file.flagged ? 'Flagged' : file.status === 'approved' ? 'Accepted' : file.status === 'rejected' ? 'Rejected' : 'Pending review'}</span>
        <span className="doc-tile-actions">
          <button className="doc-tile-view-btn" type="button" title={`View ${file.name}`} aria-label={`View ${file.name}`} onClick={() => setViewing(true)}>
            <Icon name="eye" size={16} />
            View
          </button>
          {reviewable ? (
            <span className="doc-tile-review">
              <button className="doc-icon-btn accept" type="button" title="Accept" aria-label={`Accept ${file.name}`} onClick={onApprove}><Icon name="check" size={16} /></button>
              <button className="doc-icon-btn reject" type="button" title="Reject" aria-label={`Reject ${file.name}`} onClick={() => setRejecting(true)}><Icon name="close" size={16} /></button>
            </span>
          ) : null}
        </span>
      </div>
      {viewing ? createPortal(
        <FileViewer fileId={file.fileId} name={file.name} type={file.type} onClose={() => setViewing(false)}>
          <DocumentDetails
            state={state}
            request={request}
            file={file}
            frozen={frozen}
            reviewable={reviewable}
            canMarkPaid={canMarkPaid}
            canUpload={canUpload}
            canReceipt={canReceipt}
            onApprove={() => { onApprove(); setViewing(false) }}
            onReject={() => { setViewing(false); setRejecting(true) }}
            onDelete={() => { onDelete(); setViewing(false) }}
            onPayment={onPayment}
            onReceipt={onReceipt}
          />
        </FileViewer>,
        document.body,
      ) : null}
      {rejecting && reviewable ? createPortal(
        <Modal title={`Reject ${file.name}`} onClose={closeReject}>
          <form
            className="upload-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (reason.trim().length < 3) return
              onReject(reason.trim())
              closeReject()
            }}
          >
            <Field label="Reason for rejection">
              <textarea required minLength={3} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why this document is rejected" autoFocus />
            </Field>
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={closeReject}>Cancel</button>
              <button className="btn btn-primary" type="submit">Reject document</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
    </div>
  )
}

function DocumentDetails({ state, request, file, frozen, reviewable, canMarkPaid, canUpload, canReceipt = false, onApprove, onReject, onDelete, onPayment, onReceipt }) {
  const { flagRecord, unflagRecord } = useStore()
  const user = currentUser(state)
  const mobilization = file.category === 'mobilization'
  return (
    <div className="doc-view-details">
      {file.description ? <p>{file.description}</p> : null}
      <p className="hint">
        {file.source}
        {file.uploadedBy ? ` · ${personName(state, file.uploadedBy)}` : ''}
        {file.uploadedAt ? ` · ${formatWhen(file.uploadedAt)}` : ''}
        {file.size ? ` · ${fileSize(file.size)}` : ''}
      </p>
      {Number(file.amount) > 0 ? <p>Quotation amount <strong>{money(file.amount)}</strong></p> : null}
      {file.status === 'approved' && file.approvedBy ? <p className="hint">Accepted by {personName(state, file.approvedBy)}</p> : null}
      {file.status === 'rejected' && file.rejectedBy ? <p className="hint">Rejected by {personName(state, file.rejectedBy)}</p> : null}
      {file.rejectionNote ? <p className="doc-reject-note">{file.rejectionNote}</p> : null}
      <div className="pay-row">
        {reviewable ? <button className="btn btn-primary btn-small" type="button" onClick={onApprove}><Icon name="check" size={14} /> Accept</button> : null}
        {reviewable ? <button className="btn btn-ghost btn-small" type="button" onClick={onReject}><Icon name="close" size={14} /> Reject</button> : null}
        {file.stored && file.status === 'pending' && canUpload && !frozen ? (
          <button className="btn btn-ghost btn-small" type="button" onClick={onDelete}>Delete</button>
        ) : null}
        {canFlag(user) && !request.archived ? (
          <FlagControl
            flagged={file.flagged}
            onFlag={(note) => flagRecord({ requestId: request.id, target: 'document', documentId: file.id, note })}
            onUnflag={() => unflagRecord({ requestId: request.id, target: 'document', documentId: file.id })}
          />
        ) : null}
      </div>
      {mobilization && file.status === 'approved' && !file.stored ? (
        <span>{file.paymentStatus === 'paid' ? 'Paid' : 'Pending'}{file.receiptName ? ` · Receipt · ${file.receiptName}` : ''}</span>
      ) : null}
      {mobilization && file.status === 'approved' && file.stored ? (
        <div className="pay-row">
          <button className={`btn btn-small ${file.paymentStatus === 'pending' ? 'btn-primary' : 'btn-ghost'}`} type="button" disabled={!canMarkPaid} onClick={() => onPayment('pending')}>Pending</button>
          <button className={`btn btn-small ${file.paymentStatus === 'paid' ? 'btn-primary' : 'btn-ghost'}`} type="button" disabled={!canMarkPaid} onClick={() => onPayment('paid')}>Paid</button>
          {file.paymentStatus === 'paid' ? (
            file.receiptName ? (
              <span>Receipt · {file.receiptName}{file.receiptDescription ? ` · ${file.receiptDescription}` : ''}</span>
            ) : (
              <span>{canReceipt ? 'Upload the receipt' : 'Waiting for the receipt'}</span>
            )
          ) : null}
        </div>
      ) : null}
      {file.receiptFileId ? <FileActions fileId={file.receiptFileId} name={file.receiptName} type={file.receiptType} /> : null}
      {mobilization && file.stored && file.status === 'approved' && file.paymentStatus === 'paid' && canReceipt ? (
        <UploadBox label={`Upload receipt for ${file.name}`} button="Upload receipt" onUpload={({ file: receipt, description }) => onReceipt(receipt, description)} />
      ) : null}
    </div>
  )
}

function UploadBox({ label, button = 'Upload', onUpload, quotation = false }) {
  const fileInput = useRef(null)
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function clearFile() {
    setFile(null)
    if (fileInput.current) fileInput.current.value = ''
  }
  const quoted = quotation || looksLikeQuotation(file?.name, description)
  return (
    <form
      className="upload-form upload-zone"
      onSubmit={async (event) => {
        event.preventDefault()
        if (!file || !description.trim() || busy) return
        if (quoted && !(Number(amount) > 0)) {
          setError('Enter the quotation amount.')
          return
        }
        const form = event.currentTarget
        setBusy(true)
        setError('')
        try {
          await onUpload({ file, description: description.trim(), amount: quoted ? Number(amount) : '' })
          setDescription('')
          setAmount('')
          clearFile()
          form.reset()
        } catch (err) {
          setError(err.message || 'The file could not be uploaded.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <Field label="Description">
        <textarea required rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What this document is about" />
      </Field>
      {quoted ? (
        <Field label="Quotation amount">
          <input required type="number" min="1" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </Field>
      ) : null}
      {error ? <p className="hint file-error">{error}</p> : null}
      <div className="upload-form-actions">
        <div className="file-pick-control">
          <input
            ref={fileInput}
            className="sr"
            type="file"
            accept={fileAccept()}
            aria-label={label}
            onChange={(event) => setFile(event.target.files?.[0] || null)}
          />
          {file ? (
            <button className="file-pick-btn" type="button" onClick={clearFile}>Remove</button>
          ) : (
            <button className="file-pick-btn" type="button" onClick={() => fileInput.current?.click()}>Choose file</button>
          )}
          {file ? <span className="file-pick-name">{file.name}</span> : null}
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Uploading…' : button}</button>
      </div>
    </form>
  )
}

export function CommentEntry({ state, request, comment, openResolve = false, focused = false }) {
  const { resolveRequestComment, hideRequestComment } = useStore()
  const user = currentUser(state)
  const canResolve = canResolveRequestComments(user, request)
  const name = personName(state, comment.authorId)
  const tone = AVATAR_TONES[name.length % AVATAR_TONES.length]
  const leadership = commentIsLeadership(state, comment.authorId)
  const author = (state.users || []).find((item) => item.id === comment.authorId)
  const [resolving, setResolving] = useState(openResolve)
  return (
    <article id={`cmt-${comment.id}`} className={`comment ${comment.resolved ? 'resolved' : ''} ${leadership ? 'lead' : ''} ${focused ? 'focus' : ''}`}>
      <span className={`avatar tone-${tone}`} aria-hidden="true">{initials(name)}</span>
      <div className="cm-body">
        <div className="cm-meta">
          <strong>{name}</strong>
          {leadership ? <span className="cm-lead-tag">{author?.role === 'admin' ? 'Site admin' : 'MD'}</span> : null}
          <time>{formatWhen(comment.at)}</time>
          {comment.resolved ? null : <span className="cm-tag new">New</span>}
        </div>
        <p>{comment.text}</p>
      </div>
      <div className="cm-tools">
        {comment.resolved ? (
          <span className="cm-state done">
            <Icon name="check" size={14} />
            <span>Closed{comment.resolvedBy ? ` by ${personName(state, comment.resolvedBy)}` : ''}{comment.resolutionNote ? ` · ${comment.resolutionNote}` : ''}{comment.archived ? ` · Archived to ${monthLabel(monthKey(comment.resolvedAt || comment.at), true)}` : ''}{comment.hidden ? ' · Hidden from the comments list' : ''}</span>
          </span>
        ) : canResolve && !resolving ? (
          <button className="btn btn-small btn-primary cm-open-resolve" type="button" onClick={() => setResolving(true)}>
            <Icon name="check" size={16} /> Close
          </button>
        ) : canResolve ? null : (
          <span className="cm-state open">OPEN</span>
        )}
        {comment.resolved && !comment.hidden && canResolve ? (
          <button className="cm-hide" type="button" onClick={() => hideRequestComment(request.id, comment.id)}>
            <Icon name="eyeoff" size={16} /> Hide
          </button>
        ) : null}
      </div>
      {resolving && !comment.resolved && canResolve ? (
        <ResolveNoteForm
          onCancel={() => setResolving(false)}
          onResolve={(note) => resolveRequestComment(request.id, comment.id, note)}
        />
      ) : null}
    </article>
  )
}

export function ResolveNoteForm({ onResolve, onCancel }) {
  const [note, setNote] = useState('')
  return (
    <form
      className="cm-resolve"
      onSubmit={(event) => {
        event.preventDefault()
        onResolve(note.trim())
        setNote('')
      }}
    >
      <label className="cm-resolve-field">
        <span>Close note <small>Optional</small></span>
        <textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="How this was closed" />
      </label>
      <div className="cm-resolve-actions">
        <button className="btn btn-small btn-ghost" type="button" onClick={() => { setNote(''); onCancel() }}>Cancel</button>
        <button className="btn btn-small btn-primary" type="submit"><Icon name="check" size={16} /> Close</button>
      </div>
    </form>
  )
}

function CommentComposer({ onSubmit }) {
  const [text, setText] = useState('')
  return (
    <form
      className="cm-composer"
      onSubmit={(event) => {
        event.preventDefault()
        if (!text.trim()) return
        onSubmit(text.trim())
        setText('')
      }}
    >
      <textarea required rows={1} aria-label="Comment" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a comment..." />
      <button className="btn btn-small btn-primary" type="submit">Add comment</button>
    </form>
  )
}

export function RequestComments({ request, focusComment = '' }) {
  const { state, addRequestComment } = useStore()
  const user = currentUser(state)
  const comments = commentsForRequest(state, request.id)
  const unresolved = comments.filter((comment) => !comment.resolved && !comment.hidden).length
  const canComment = !requestActionsLocked(state, request) && canCommentOnRequest(user, state, request)
  useEffect(() => {
    if (!focusComment) return undefined
    const timer = window.setTimeout(() => {
      document.getElementById(`cmt-${focusComment}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 320)
    return () => window.clearTimeout(timer)
  }, [focusComment])
  return (
    <section className="card rq-card cm-card" id="request-comments">
      <div className="cm-head">
        <h2 className="rq-h2"><Icon name="comment" size={20} /> Comments</h2>
        <span className="cm-count">
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          {unresolved ? <b>{unresolved} new</b> : null}
        </span>
      </div>
      {canComment ? (
        <CommentComposer onSubmit={(text) => addRequestComment(request.id, text)} />
      ) : null}
      {comments.length ? (
        <div className="comment-list">
          {comments.map((comment) => (
            <CommentEntry
              key={comment.id}
              state={state}
              request={request}
              comment={comment}
              focused={comment.id === focusComment}
              openResolve={comment.id === focusComment}
            />
          ))}
        </div>
      ) : (
        <div className="cm-empty">
          <span className="cm-empty-ico"><Icon name="comment" size={22} /></span>
          <strong>No comments yet</strong>
          <span>Comments belong to this request. Use the comment button to add one from anywhere on the page.</span>
        </div>
      )}
    </section>
  )
}

export function RequestCommentFab({ request }) {
  const { state, addRequestComment } = useStore()
  const user = currentUser(state)
  const [open, setOpen] = useState(false)
  const canComment = Boolean(request) && !requestActionsLocked(state, request) && canCommentOnRequest(user, state, request)
  if (!canComment) return null
  return createPortal(
    <>
      {open ? null : (
        <button className="comment-fab" type="button" aria-label="Add a comment" title="Add a comment" onClick={() => setOpen(true)}>
          <Icon name="comment" size={22} />
        </button>
      )}
      {open ? (
        <Modal title={`Comment on ${request.number}`} onClose={() => setOpen(false)}>
          <CommentComposer
            onSubmit={(text) => {
              addRequestComment(request.id, text)
              setOpen(false)
            }}
          />
        </Modal>
      ) : null}
    </>,
    document.body,
  )
}

export function FlagControl({ flagged, onFlag, onUnflag, flagLabel = 'Flag', unflagLabel = 'Unflag' }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const close = () => {
    setOpen(false)
    setNote('')
  }
  if (flagged) {
    return <button className="btn btn-small btn-ghost" type="button" onClick={onUnflag}><Icon name="flag" size={14} /> {unflagLabel}</button>
  }
  return (
    <>
      <button className="btn btn-small btn-ghost" type="button" onClick={() => setOpen(true)}><Icon name="flag" size={14} /> {flagLabel}</button>
      {open ? createPortal(
        <Modal title={flagLabel} onClose={close}>
          <form
            className="flag-popup"
            onSubmit={(event) => {
              event.preventDefault()
              if (note.trim().length < 3) return
              onFlag(note.trim())
              close()
            }}
          >
            <label className="flag-popup-field">
              <span>Compulsory comment</span>
              <textarea required minLength={3} rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why this is being flagged" aria-label="Flag comment" />
            </label>
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={close}>Cancel</button>
              <button className="btn btn-primary" type="submit">Flag</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
    </>
  )
}

function FileList({ state, files }) {
  if (!files.length) return <p className="hint">Nothing filed yet.</p>
  return (
    <ul className="doc-list">
      {files.map((file) => (
        <li key={file.id}>
          <strong>{file.name}</strong>
          {file.description ? <span>{file.description}</span> : null}
          <span>
            {file.status === 'approved' ? 'Accepted' : file.status === 'rejected' ? 'Rejected' : 'Pending review'}
            {file.uploadedBy ? ` · ${personName(state, file.uploadedBy)}` : ''}
            {file.uploadedAt ? ` · ${formatWhen(file.uploadedAt)}` : ''}
          </span>
          {file.fileId ? <FileActions fileId={file.fileId} name={file.name} type={file.type} compact /> : null}
        </li>
      ))}
    </ul>
  )
}
