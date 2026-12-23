import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { REQUEST_STATUS, URGENCIES } from '../domain/constants.js'
import { canApproveAssignedDocument, canAssignDocumentApprover, canCommentOnRequest, canEditDocumentFlow, canFileOnRequest, canMarkMobilizationPaid, canReorderFlowStep, canResolveRequestComments, commentsForRequest, documentApprovalCandidates, documentStepsFor, documentsDecided, documentsForRequest, flowStepReviewed, listedPriorApproverIds, looksLikeQuotation, missingSteps, stageSettled, stepLock } from '../domain/documents.js'
import { canFlag, commentIsLeadership, displayStatus, documentActionsLocked, requestActionsLocked, requestIsClosed, stageActionsLocked, stageAllowsFlaggedUpload } from '../domain/flags.js'
import { currentUser, personName, requestFigures } from '../domain/selectors.js'
import { isRequestParty, requestOfficerId } from '../domain/desk.js'
import { canOpenProjectRequest, projectRequests } from '../domain/visibility.js'
import { useStore } from '../domain/store.jsx'
import { requestTotal } from '../domain/workflow.js'
import { fileSize, formatDate, formatWhen, money, monthKey, monthLabel } from '../lib/format.js'
import { AVATAR_TONES, initials } from '../lib/people.js'
import { Icon } from './Icons.jsx'
import { PAYMENT_TERMS, requestDates, requestMatches, requestTermMatches, requestVendorIds, vesselsOf } from '../domain/filters.js'
import { ConfirmDialog, Drawer, Field, InfoTip, Modal, StatusBadge } from './ui.jsx'

export const DOCUMENT_WORKFLOW_INFO = 'This request starts with initiating documents. Add a stage with its name and description. After it is created, the stage is locked. Locked stages can be reordered. Accept or reject each document, then approve or disapprove the stage. When the open stage is approved, the next stage opens.'
import { FileActions } from './FileActions.jsx'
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
        <span>Requisition for {project?.name} · Creator: {personName(state, request.requesterId)} · OIC: {personName(state, requestOfficerId(request))} · Requested on {formatWhen(requestedAt(request))}</span>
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
        <Fact icon="admin" label="Creator">{personName(state, request.requesterId)}</Fact>
        <Fact icon="admin" label="OIC">{personName(state, requestOfficerId(request))}</Fact>
        <Fact icon="building" label="Department">{request.department}</Fact>
        <Fact icon="flag" label="Urgency"><span className={`badge tone-${tone}`}>{urgency?.label || request.urgency}</span></Fact>
      </div>
      <div>
        <Fact icon="project" label="Project"><a href={`#/projects/${project?.id}`}>{project?.name}</a></Fact>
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
      <div className="req-items">
        <h3><Icon name="box" size={16} /> Items ({request.items?.length || 0})</h3>
        <table>
          <thead>
            <tr><th>Description</th><th>Qty</th><th>Estimate</th></tr>
          </thead>
          <tbody>
            {(request.items || []).map((item) => (
              <tr key={item.id}>
                <td data-label="Description">{item.description}</td>
                <td data-label="Qty">{item.qty} {item.unit}</td>
                <td data-label="Estimate">{money(item.qty * item.unitCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
      <CostFigures figures={requestFigures(state, request)} colorful />
      <ApprovedCostEditor request={request} user={currentUser(state)} locked={requestActionsLocked(state, request)} />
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
            <p>Everyone can view the flow. Only the HOD, procurement, accounts, the MD or the site admin can upload. Approving officers review and comment.</p>
          </InfoTip>
        </div>
      </div>
      <DocumentWorkflow request={request} allowed={allowed} onFile={onFile} />
    </div>
  )
}

// Full document flow: visible to everyone who can open the request. Uploads stay with non-approval roles.
export function DocumentWorkflow({ request, allowed = false, onFile = null, focusStage = '', focusDocument = '', focusComment = '', hideFlowInfo = false }) {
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
  const firstOpen = steps.find((step) => !stageSettled(request, step.id, files.filter((file) => file.category === step.id)))
  const focusedFile = files.find((file) => file.id === focusDocument)
  const focusedStage = focusedFile?.category || (steps.some((item) => item.id === focusStage) ? focusStage : '')
  const [selected, setSelected] = useState(focusedStage || firstOpen?.id || steps[0]?.id || '')
  useEffect(() => {
    if (focusedStage) setSelected(focusedStage)
  }, [focusedStage])
  useEffect(() => {
    if (!focusDocument) return undefined
    const timer = window.setTimeout(() => {
      const commentNodes = focusComment ? [...document.querySelectorAll(`[id="cmt-${CSS.escape(focusComment)}"]`)] : []
      const commentNode = commentNodes.find((item) => item.getClientRects().length > 0)
      const nodes = [...document.querySelectorAll(`[id="doc-${CSS.escape(focusDocument)}"]`)]
      const node = commentNode || nodes.find((item) => item.getClientRects().length > 0) || nodes[0]
      node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 320)
    return () => window.clearTimeout(timer)
  }, [focusDocument, focusComment, selected])
  const canAssign = canAssignDocumentApprover(user, request, state)
  const approvalChoices = documentApprovalCandidates(state, request, user)
  const canMarkPaid = canMarkMobilizationPaid(user, project)
  const activeId = steps.some((item) => item.id === selected) ? selected : (firstOpen?.id || steps[0]?.id || '')
  const step = steps.find((item) => item.id === activeId) || steps[0]
  const panel = (item) => (
    <CategoryPanel
      state={state}
      request={request}
      step={item}
      rows={files.filter((file) => file.category === item.id)}
      waiting={stepLock(state, request, item.id)}
      allowed={canUpload}
      canApprove={!locked && canApproveAssignedDocument(state, user, request, item.id)}
      focusDocument={focusDocument}
      focusComment={focusComment}
      canAssign={!locked && canAssign && !stepLock(state, request, item.id)}
      approvalChoices={approvalChoices}
      onAssign={(approverId) => assignDocumentApprover(request.id, item.id, approverId)}
      canMarkPaid={canMarkPaid}
      canRemove={canEditFlow && !flowStepReviewed(state, request, item.id) && steps.length > 1}
      onRemove={() => {
        removeRequestFlowStep(request.id, item.id)
        if (activeId === item.id) setSelected(steps.find((entry) => entry.id !== item.id)?.id || '')
      }}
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
  if (!step) return <p className="hint">No document stages on this request yet.</p>
  return (
    <>
      {hideFlowInfo ? null : (
        <div className="doc-flow-info doc-flow-info-mobile">
          <InfoTip label="Document workflow instructions">{DOCUMENT_WORKFLOW_INFO}</InfoTip>
        </div>
      )}
      <div className="doc-work">
        <aside className="stack">
          <div className="doc-work-title">
            <h3>Document Workflow</h3>
            {hideFlowInfo ? null : <InfoTip label="Document workflow instructions">{DOCUMENT_WORKFLOW_INFO}</InfoTip>}
          </div>
          {steps.map((item, index) => {
            const locked = stepLock(state, request, item.id)
            const itemRows = files.filter((file) => file.category === item.id)
            const ready = stageSettled(request, item.id, itemRows)
            const status = stageStatus(item, itemRows, locked, ready)
            const canReorder = canEditFlow && canReorderFlowStep(state, request, item.id)
            return (
              <div key={item.id} className={`doc-step-row ${item.id === step.id ? 'on' : ''}`}>
                <button className={`doc-step ${item.id === step.id ? 'on' : ''} ${ready ? 'ready' : ''} ${locked ? 'locked' : ''}`} type="button" onClick={() => setSelected(item.id)}>
                  <span className={`doc-step-index ${ready ? 'ready' : ''} ${locked ? 'locked' : ''}`}>{ready ? <Icon name="check" size={14} /> : locked ? <Icon name="lock" size={14} /> : index + 1}</span>
                  <span>
                    <strong>{item.flagged ? <><Icon name="flag" size={13} /> </> : null}{item.label}</strong>
                    {item.description ? <em>{item.description}</em> : null}
                    <span className={`pill ${status.tone}`}>{item.flagged ? 'Flagged' : status.label}</span>
                  </span>
                </button>
                {canReorder ? (
                  <div className="doc-step-move">
                    <button className="btn btn-small btn-ghost" type="button" aria-label={`Move ${item.label} up`} disabled={!canReorderFlowStep(state, request, steps[index - 1]?.id)} onClick={() => reorderRequestFlowStep(request.id, item.id, 'up')}>Up</button>
                    <button className="btn btn-small btn-ghost" type="button" aria-label={`Move ${item.label} down`} disabled={!canReorderFlowStep(state, request, steps[index + 1]?.id)} onClick={() => reorderRequestFlowStep(request.id, item.id, 'down')}>Down</button>
                  </div>
                ) : null}
              </div>
            )
          })}
          {canEditFlow ? <NewStageButton onClick={() => setStageFormOpen(true)} /> : null}
        </aside>
        <section className="stack doc-panel">
          {panel(step)}
        </section>
      </div>
      <div className="doc-accordion">
        {steps.map((item, index) => {
          const locked = stepLock(state, request, item.id)
          const itemRows = files.filter((file) => file.category === item.id)
          const ready = stageSettled(request, item.id, itemRows)
          const status = stageStatus(item, itemRows, locked, ready)
          const open = item.id === step.id
          return (
            <section key={item.id} className={`doc-acc ${open ? 'on' : ''} ${ready ? 'ready' : ''} ${locked ? 'locked' : ''}`}>
              <div className="doc-acc-bar">
                <button className="doc-acc-head" type="button" aria-expanded={open} onClick={() => setSelected(item.id)}>
                  <span className={`doc-step-index ${ready ? 'ready' : ''} ${locked ? 'locked' : ''}`}>{ready ? <Icon name="check" size={14} /> : locked ? <Icon name="lock" size={14} /> : index + 1}</span>
                  <span>
                    <strong>{item.flagged ? <><Icon name="flag" size={13} /> </> : null}{item.label}</strong>
                    {item.description ? <em>{item.description}</em> : null}
                    <span>{item.flagged ? 'Flagged' : categorySummary(itemRows, locked, ready, item)}</span>
                  </span>
                  <span className={`pill ${item.flagged ? 'pill-bad' : status.tone}`}>{item.flagged ? 'Flagged' : status.label}</span>
                  <span className="doc-chevron"><Icon name="chevron" size={16} /></span>
                </button>
                {canEditFlow && canReorderFlowStep(state, request, item.id) ? (
                  <div className="doc-step-move">
                    <button className="btn btn-small btn-ghost" type="button" aria-label={`Move ${item.label} up`} disabled={!canReorderFlowStep(state, request, steps[index - 1]?.id)} onClick={() => reorderRequestFlowStep(request.id, item.id, 'up')}>Up</button>
                    <button className="btn btn-small btn-ghost" type="button" aria-label={`Move ${item.label} down`} disabled={!canReorderFlowStep(state, request, steps[index + 1]?.id)} onClick={() => reorderRequestFlowStep(request.id, item.id, 'down')}>Down</button>
                  </div>
                ) : null}
              </div>
              {open ? <div className="doc-acc-body">{panel(item)}</div> : null}
            </section>
          )
        })}
        {canEditFlow ? <NewStageButton onClick={() => setStageFormOpen(true)} /> : null}
      </div>
      {canEditFlow && stageFormOpen ? (
        <StageCreateForm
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
    </>
  )
}

function StageNotice({ tone = 'info', icon, title, children }) {
  return (
    <div className={`doc-notice doc-notice-${tone}`} role="status">
      <span className="doc-notice-mark"><Icon name={icon} size={15} /></span>
      <div>
        <strong>{title}</strong>
        {children ? <div className="doc-notice-body">{children}</div> : null}
      </div>
    </div>
  )
}

function NewStageButton({ onClick }) {
  return (
    <button className="doc-new-stage" type="button" onClick={onClick}>
      <Icon name="plus" size={16} />
      NEW STAGE
    </button>
  )
}

function StageCreateForm({ name, description, onName, onDescription, onClose, onCreate }) {
  const ready = name.trim().length >= 3 && description.trim().length >= 3
  return (
    <Modal title="New Stage" onClose={onClose}>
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
  if (ready || step.decision === 'approved') return { label: 'Approved', tone: 'pill-good' }
  if (step.decision === 'rejected') return { label: 'Disapproved', tone: 'pill-bad' }
  return { label: 'Requested Document', tone: rows.length ? 'pill-wait' : 'pill-open' }
}

function categorySummary(rows, locked, ready, step) {
  const count = `${rows.length} ${rows.length === 1 ? 'document' : 'documents'}`
  if (locked) return `Locked · Opens after ${locked} is approved`
  if (ready || step?.decision === 'approved') return `${count} · Approved`
  if (step?.decision === 'rejected') return `${count} · Disapproved`
  return rows.length ? `${count} · Requested Document` : 'Requested Document'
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

function CategoryPanel({ state, request, step, rows, waiting, allowed, canApprove, canAssign = false, approvalChoices = [], onAssign, canMarkPaid, canRemove = false, onRemove, onFile, onApprove, onReject, onApproveStage, onRejectStage, onDelete, onPayment, onReceipt, focusDocument = '', focusComment = '' }) {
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
  const [changingApproval, setChangingApproval] = useState(false)
  const stageDescription = step.description || (step.before ? `Required before ${step.before}.` : '')
  return (
    <>
      <header className="doc-stage-head">
        <div className="doc-stage-id">
          <p className="doc-stage-kicker">Stage</p>
          <h3>{step.flagged ? <><Icon name="flag" size={16} /> </> : null}{step.label}</h3>
          {stageDescription ? <p className="doc-stage-desc">{stageDescription}</p> : null}
        </div>
        <div className="btn-row desk-only">
          <span className={`pill ${step.flagged || frozen ? 'pill-bad' : status.tone}`}>{step.flagged ? 'Flagged' : frozen ? 'Locked' : status.label}</span>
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
      <div className="doc-stage-tools">
        <InfoTip label="Stage instructions">
          <ul>
            <li>The name and description of this stage are locked.</li>
            <li>Accept or reject each filed document first. A rejected document does not block the stage. Then approve or disapprove the stage.</li>
            <li>The next stage opens only after this stage is approved.</li>
            {step.decision === 'rejected' ? <li>This stage is disapproved. Upload a replacement, then review the documents again.</li> : null}
            {canRemove ? <li>No document has been accepted or rejected on this stage yet.</li> : null}
            <li>Comments sit under the document they belong to. They cannot be deleted.</li>
            {!allowed && !waiting ? <li>View only. The HOD, procurement, accounts, the MD or the site admin uploads documents for this stage.</li> : null}
            <li>Assign an officer from any department to review documents and decide this stage.</li>
          </ul>
        </InfoTip>
      </div>
      {canRemove ? (
        <div className="doc-flow-remove">
          <button className="btn btn-small btn-ghost" type="button" onClick={onRemove}>Remove stage</button>
        </div>
      ) : null}
      {waiting ? <StageNotice tone="lock" icon="lock" title="Stage Locked">Waiting for approval of {waiting}.</StageNotice> : null}
      {step.decision === 'rejected' ? (
        <StageNotice tone="bad" icon="close" title="Stage Disapproved">
          {step.decisionNote ? <p>{step.decisionNote}</p> : null}
          <p>Upload a replacement, then review the documents again.</p>
        </StageNotice>
      ) : null}
      {!waiting ? (
        <div className="doc-assign">
          <StageNotice
            tone={approvedName ? 'info' : 'wait'}
            icon="admin"
            title={step.decision === 'approved' ? 'Stage Approved' : approvedName ? 'Assigned for Approval' : 'Approval Not Assigned'}
          >
            {priorApproverNames.length ? (
              <p className="doc-assign-prior">Previously reviewed by {priorApproverNames.join(', ')}</p>
            ) : null}
            {approvedName ? <strong className="doc-assign-name">{approvedName}</strong> : null}
          </StageNotice>
          {canChangeApproval ? (
            changingApproval ? (
              <label className="rq-delegate">
                <span>Assign for approval</span>
                <select
                  aria-label={`Change approval for ${step.label}`}
                  value={step.approverId || ''}
                  onChange={(event) => {
                    onAssign(event.target.value)
                    setChangingApproval(false)
                  }}
                >
                  <option value="">Any approving officer</option>
                  {approvalChoices.map((person) => (
                    <option key={person.id} value={person.id}>{person.name} · {person.department}</option>
                  ))}
                </select>
              </label>
            ) : (
              <button className="btn btn-small btn-ghost" type="button" onClick={() => setChangingApproval(true)}>Change approval</button>
            )
          ) : null}
        </div>
      ) : null}
      {rows.length ? rows.map((file) => (
        <DocumentRow
          key={file.id}
          state={state}
          request={request}
          file={file}
          canApprove={canReviewDocuments}
          canMarkPaid={!frozen && canMarkPaid}
          canUpload={!frozen && allowed}
          onApprove={() => onApprove(file.id)}
          onReject={(reason) => onReject(file.id, reason)}
          onDelete={() => onDelete(file.id)}
          onPayment={(paymentStatus) => onPayment(file.id, paymentStatus)}
          onReceipt={(receipt, description) => onReceipt(file.id, receipt, description)}
          focusDocument={focusDocument}
          focusComment={focusComment}
        />
      )) : <p className="hint">{waiting ? 'Nothing to show until the previous stage is approved.' : 'Nothing filed yet.'}</p>}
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
      <p className="hint"><a href={`#/projects/${request.projectId}?request=${request.id}`}>Open this request on the project</a></p>
    </div>
  )
}


const COST_MARKS = [
  ['approved', 'Approved cost', 'purple', 'check'],
  ['committed', 'Amount committed', 'teal', 'file'],
  ['toBalance', 'Amount to balance', 'magenta', 'audit'],
  ['extra', 'Scheduled Payments', 'warn', 'pay'],
  ['actual', 'Amount paid', 'good', 'check'],
  ['total', 'Total cost', 'good', 'chart'],
]

export function ApprovedCostEditor({ request, user, locked = false }) {
  const { state, setApprovedCost } = useStore()
  const figures = requestFigures(state, request)
  const [amount, setAmount] = useState(figures.approved > 0 ? String(figures.approved) : '')
  const canEdit = Boolean(user && request && user.id === (request.oicId || request.requesterId) && !locked && !request.archived)
  useEffect(() => {
    setAmount(figures.approved > 0 ? String(figures.approved) : '')
  }, [figures.approved, request?.id])
  if (!canEdit) return null
  return (
    <form
      className="card card-pad approved-cost-form"
      onSubmit={(event) => {
        event.preventDefault()
        setApprovedCost(request.id, Number(amount))
      }}
    >
      <Field label="Approved cost">
        <input type="number" min="1" value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </Field>
      <div className="doc-stage-tools">
        <InfoTip label="Approved cost instructions">
          {figures.approvedStage === 'Entered by creator' ? 'Entered by the OIC. The OIC can change this amount.' : figures.approvedStage ? `Approved on ${figures.approvedStage}. The OIC can change this amount.` : 'The OIC can enter the approved cost. It is also filled when a stage that contains a quotation is approved.'}
        </InfoTip>
      </div>
      <button className="btn btn-primary btn-small" type="submit">{figures.approved > 0 ? 'Update approved cost' : 'Save approved cost'}</button>
    </form>
  )
}

export function CostFigures({ figures, colorful = false }) {
  return (
    <section className={`stat-grid stats-six ${colorful ? 'cost-color' : ''}`}>
      {COST_MARKS.map(([key, label, tone, icon]) => (
        <article className={`stat tone-${tone}`} key={key}>
          {colorful ? <span className="cost-mark" aria-hidden="true"><Icon name={icon} size={16} /></span> : null}
          <span>{label}</span>
          <b>{money(figures[key])}</b>
          {key === 'approved' && figures.approvedStage ? <em>{figures.approvedStage}</em> : null}
        </article>
      ))}
    </section>
  )
}

function DocumentRow({ state, request, file, canApprove, canMarkPaid, canUpload, onApprove, onReject, onDelete, onPayment, onReceipt, focusDocument = '', focusComment = '' }) {
  const { flagRecord, unflagRecord } = useStore()
  const user = currentUser(state)
  const mobilization = file.category === 'mobilization'
  const frozen = documentActionsLocked(state, request, file)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const tone = file.status === 'approved' ? 'good' : file.status === 'rejected' ? 'bad' : 'wait'
  const kind = (file.name.split('.').pop() || 'file').slice(0, 4).toUpperCase()
  return (
    <div className={`doc-file tone-${tone} ${file.id === focusDocument ? 'focus' : ''}`} id={`doc-${file.id}`}>
      <div className="doc-main">
        <span className={`doc-chip tone-${tone}`} aria-hidden="true">{kind}</span>
        <span>
          <strong>{file.flagged ? <><Icon name="flag" size={13} /> </> : null}{file.name}</strong>
          {file.description ? <span>{file.description}</span> : null}
          {Number(file.amount) > 0 ? <span>Quotation amount {money(file.amount)}</span> : null}
          <span>
            {file.source}
            {file.uploadedBy ? ` · ${personName(state, file.uploadedBy)}` : ''}
            {file.uploadedAt ? ` · ${formatWhen(file.uploadedAt)}` : ''}
            {file.size ? ` · ${fileSize(file.size)}` : ''}
          </span>
          {file.status === 'approved' && file.approvedBy ? <span>Accepted by {personName(state, file.approvedBy)}</span> : null}
          {file.status === 'rejected' && file.rejectedBy ? <span>Rejected by {personName(state, file.rejectedBy)}</span> : null}
        </span>
        <span className={`pill ${file.flagged ? 'pill-bad' : `pill-${tone}`}`}>{file.flagged ? 'Flagged' : file.status === 'approved' ? 'Accepted' : file.status === 'rejected' ? 'Rejected' : 'Pending review'}</span>
      </div>
      {canFlag(user) && !request.archived ? (
        <FlagControl
          flagged={file.flagged}
          onFlag={(note) => flagRecord({ requestId: request.id, target: 'document', documentId: file.id, note })}
          onUnflag={() => unflagRecord({ requestId: request.id, target: 'document', documentId: file.id })}
        />
      ) : null}
      {file.rejectionNote ? <p className="doc-reject-note">{file.rejectionNote}</p> : null}
      {file.fileId ? <FileActions fileId={file.fileId} name={file.name} type={file.type} /> : null}
      <div className="pay-row">
        {file.stored && file.status === 'pending' && canApprove && !frozen ? (
          <button className="btn btn-primary btn-small" type="button" onClick={onApprove}>Accept</button>
        ) : null}
        {file.stored && file.status === 'pending' && canApprove && !frozen ? (
          <button className="btn btn-ghost btn-small" type="button" onClick={() => setRejecting((open) => !open)}>Reject</button>
        ) : null}
        {file.stored && file.status === 'pending' && canUpload && !frozen ? (
          <button className="btn btn-ghost btn-small" type="button" onClick={onDelete}>Delete</button>
        ) : null}
      </div>
      {rejecting && file.stored && file.status === 'pending' && canApprove ? (
        <form
          className="upload-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (reason.trim().length < 3) return
            onReject(reason.trim())
            setReason('')
            setRejecting(false)
          }}
        >
          <Field label="Reason for rejection">
            <textarea required minLength={3} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why this document is rejected" />
          </Field>
          <button className="btn btn-small btn-primary" type="submit">Reject document</button>
        </form>
      ) : null}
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
              <span>{canUpload ? 'Upload the receipt' : 'Waiting for the receipt'}</span>
            )
          ) : null}
        </div>
      ) : null}
      {file.receiptFileId ? <FileActions fileId={file.receiptFileId} name={file.receiptName} type={file.receiptType} /> : null}
      {mobilization && file.stored && file.status === 'approved' && file.paymentStatus === 'paid' && canUpload ? (
        <UploadBox label={`Upload receipt for ${file.name}`} button="Upload receipt" onUpload={({ file: receipt, description }) => onReceipt(receipt, description)} />
      ) : null}
      {file.stored ? <CommentThread state={state} request={request} file={file} locked={frozen} expand={file.id === focusDocument} focusComment={file.id === focusDocument ? focusComment : ''} /> : null}
    </div>
  )
}

function UploadBox({ label, button = 'Upload', onUpload, quotation = false }) {
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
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
          setFile(null)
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
      <input required type="file" accept={fileAccept()} aria-label={label} onChange={(event) => setFile(event.target.files?.[0] || null)} />
      {file ? <p className="hint">{file.name}</p> : null}
      {error ? <p className="hint file-error">{error}</p> : null}
      <button className="btn btn-small btn-primary" type="submit" disabled={busy}>{busy ? 'Uploading…' : button}</button>
    </form>
  )
}

function CommentThread({ state, request, file, locked = false, expand = false, focusComment = '' }) {
  const { addDocumentComment } = useStore()
  const user = currentUser(state)
  const comments = [...(file.comments || [])].sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
  const canComment = !locked && canCommentOnRequest(user, state, request)
  const [open, setOpen] = useState(expand)
  useEffect(() => {
    if (expand) setOpen(true)
  }, [expand])
  const latest = comments[comments.length - 1]
  const earlier = comments.slice(0, -1)
  const visible = open || earlier.length === 0 ? comments : (latest ? [latest] : [])
  if (!comments.length && !canComment) return null
  return (
    <div className="doc-file-comments">
      <div className="doc-comment-head">
        <span className="doc-comment-count">
          <Icon name="comment" size={14} />
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
        </span>
        {earlier.length ? (
          <button
            className="doc-comment-toggle"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name={open ? 'chevronup' : 'chevron'} size={15} />
            {open ? 'Hide earlier comments' : `Show ${earlier.length} earlier ${earlier.length === 1 ? 'comment' : 'comments'}`}
          </button>
        ) : null}
      </div>
      {visible.length ? (
        <div className="comment-list">
          {visible.map((comment) => (
            <CommentEntry key={comment.id} state={state} request={request} projectId={file.projectId} documentId={file.id} comment={comment} focused={comment.id === focusComment} />
          ))}
        </div>
      ) : <p className="hint">No comments on this document yet.</p>}
      {canComment ? (
        <CommentComposer onSubmit={(text) => addDocumentComment(file.projectId, file.id, text)} />
      ) : null}
    </div>
  )
}

export function CommentEntry({ state, request, projectId, documentId, comment, openResolve = false, focused = false }) {
  const { resolveDocumentComment, hideDocumentComment } = useStore()
  const user = currentUser(state)
  const canResolve = canResolveRequestComments(user, request)
  const name = personName(state, comment.authorId)
  const tone = AVATAR_TONES[name.length % AVATAR_TONES.length]
  const leadership = commentIsLeadership(state, comment.authorId)
  const author = (state.users || []).find((item) => item.id === comment.authorId)
  return (
    <article id={`cmt-${comment.id}`} className={`comment ${comment.resolved ? 'resolved' : ''} ${leadership ? 'lead' : ''} ${focused ? 'focus' : ''}`}>
      <span className={`avatar tone-${tone}`} aria-hidden="true">{initials(name)}</span>
      <div className="cm-body">
        <div className="cm-meta">
          <strong>{name}</strong>
          {leadership ? <span className="cm-lead-tag">{author?.role === 'admin' ? 'Site admin' : 'MD'}</span> : null}
          <time>{formatWhen(comment.at)}</time>
          {comment.resolved
            ? <span className="cm-tag done"><Icon name="check" size={12} /> Closed</span>
            : <span className="cm-tag new">New</span>}
        </div>
        <p>{comment.text}</p>
      </div>
      {comment.resolved ? (
        <span className="cm-state done">
          <Icon name="check" size={14} />
          <span>Closed{comment.resolvedBy ? ` by ${personName(state, comment.resolvedBy)}` : ''}{comment.resolutionNote ? ` · ${comment.resolutionNote}` : ''}{comment.archived ? ` · Archived to ${monthLabel(monthKey(comment.resolvedAt || comment.at), true)}` : ''}{comment.hidden ? ' · Hidden from the comments list' : ''}</span>
        </span>
      ) : canResolve ? (
        <ResolveForm startOpen={openResolve} onResolve={(note) => resolveDocumentComment(projectId, documentId, comment.id, note)} />
      ) : (
        <span className="cm-state open">OPEN</span>
      )}
      {comment.resolved && !comment.hidden && canResolve ? (
        <button className="cm-hide" type="button" onClick={() => hideDocumentComment(projectId, documentId, comment.id)}>
          <Icon name="eyeoff" size={16} /> Hide
        </button>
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

function ResolveForm({ onResolve, startOpen = false }) {
  const [open, setOpen] = useState(startOpen)
  if (!open) {
    return (
      <button className="btn btn-small btn-primary cm-open-resolve" type="button" onClick={() => setOpen(true)}>
        <Icon name="check" size={16} /> Close
      </button>
    )
  }
  return <ResolveNoteForm onResolve={onResolve} onCancel={() => setOpen(false)} />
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
      <textarea required rows={2} aria-label="Comment" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a comment on this upload..." />
      <button className="btn btn-small btn-primary" type="submit">Add comment</button>
    </form>
  )
}

export function RequestComments({ request }) {
  const { state } = useStore()
  const files = documentsForRequest(state, request).filter((file) => file.stored)
  const comments = commentsForRequest(state, request.id)
  const unresolved = comments.filter((comment) => !comment.resolved && !comment.hidden).length
  return (
    <section className="card rq-card cm-card">
      <div className="cm-head">
        <h2 className="rq-h2"><Icon name="comment" size={20} /> Comments</h2>
        <span className="cm-count">
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          {unresolved ? <b>{unresolved} new</b> : null}
        </span>
      </div>
      {files.length ? files.map((file) => (
        <article key={file.id} className="cm-thread">
          <header className="cm-file">
            <span className="cm-file-ico"><Icon name="file" size={16} /></span>
            <div>
              <strong>{file.name}</strong>
              {file.description ? <span>{file.description}</span> : null}
            </div>
          </header>
          <CommentThread state={state} request={request} file={file} locked={requestActionsLocked(state, request)} />
        </article>
      )) : (
        <div className="cm-empty">
          <span className="cm-empty-ico"><Icon name="comment" size={22} /></span>
          <strong>No comments yet</strong>
          <span>Comments appear under each uploaded document.</span>
        </div>
      )}
    </section>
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
