import { monthKey, todayISO, uid } from '../lib/format.js'
import { roleLabel } from './constants.js'
import { hasPrivilege, hasReviewerPrivileges, privilegeOverrides } from './privileges.js'
import { canDelegateStage, canManageRequest, ensureRequestOfficers, requestCanRevise, requestOfficerId } from './desk.js'
import { canRequestEdit, canSeeEditRequests, openEditRequests } from './edits.js'
import { approvalBlock, canApproveAssignedDocument, canAssignDocumentApprover, canCommentOnRequest, canEditDocumentFlow, canFileDocuments, canFileOnRequest, canMarkMobilizationPaid, canReorderFlowStep, canResolveRequestComments, canUploadMobilizationReceipt, documentStepsFor, documentsDecided, documentsForRequest, ensureApprovedCosts, ensureDocumentFlows, ensureRequestComments, firstStageApprovalBlock, flowStepReviewed, flowStepSlug, looksLikeQuotation, priorApproverIdsAfterChange, quotationAmountOnStage, stageContainsQuotation, stageSettled, stepLock, sweepClosedCommentArchive, visibleDocumentCategory } from './documents.js'
import { CLOSE_OUTCOMES, CLOSE_OUTCOME_LABELS, EXECUTION_DATE_KINDS, JOB_STATUSES, canArchiveFlagged, canCloseRequest, canFlag, canMarkPaidCompleted, canReopenPaymentRequest, canRequestFlag, canReturnPaymentRequest, canSetExecutionDates, canSetJobStatus, isOpenPaymentRequest, requestActionsLocked, requestHasFlag, requestIsClosed, requestPaymentsLocked, stageAllowsFlaggedUpload, sweepFlaggedArchive } from './flags.js'
import { canAddAnotherSchedule, canChangePaymentSchedule, canCreatePaymentRequest, canDeclineScheduledPayment, canDeletePayment, canDeletePaymentRequest, canManageReturnedPaymentRequest, canPayPaymentRequest, canResumeConfirmedPayment, canReturnPaymentRequestRecord, canSchedulePaymentRequest, canStopConfirmedPayment, currentSeriesInstance, firstPaymentOccurrenceOnOrAfter, invoiceStagesFor, isPaymentRequestKind, nextPaymentOccurrenceAfter, parsePaymentSchedule, paymentIsDeleted, paymentIsStopped, paymentReceiverDetails, paymentRequestKindLabel, paymentRequestReadyForAccounts, paymentRequestScheduleDate, paymentRequestsOf, paymentScheduleMissingMessage, paymentSchedulePayload, paymentScheduleTypeLabel, paymentSeriesId, seriesPaymentRequests, storedPaymentSchedulePayload } from './paymentRequests.js'
import { createSeed } from './seed.js'
import { canCreateProject, canDeleteProject, canDeleteRequest, canEditProject, ensureUncategorizedProject, isUncategorizedProject, uncategorizedProject } from './projects.js'
import { PAYMENT_TERMS } from './filters.js'
import { canManageVendors, canReviewVendorOnRequest, vendorIsActive, vendorUsedOnPayment, withVendorDefaults } from './vendors.js'
import {
  alreadyActed,
  applyDecision,
  buildPoItems,
  defaultChecklist,
  disbursed,
  freshLevels,
  invoiceOutstanding,
  lockedAmount,
  mapById,
  nextNumber,
  nowIso,
  paymentLevels,
  pendingLevel,
  poInvoiced,
  quotationLevels,
  requestLevels,
  requestTotal,
  userMayDecide,
  usersForLevel,
} from './workflow.js'
import { requestFigures } from './selectors.js'

function actor(state) {
  return state.users.find((user) => user.id === state.sessionUserId) || null
}

function flash(state, tone, text, focus = null) {
  return { ...state, flash: { tone, text, at: Date.now(), focus } }
}

function deny(state, text) {
  return flash(state, 'bad', text)
}

function can(user, roles) {
  if (!user || user.active === false) return false
  if (user.role === 'admin') return true
  return roles.includes(user.role)
}

function scheduleDocumentBlock(state, schedule, stepId) {
  for (const line of schedule.lines || []) {
    const invoice = state.invoices.find((item) => item.id === line.invoiceId)
    const request = state.requests.find((item) => item.id === invoice?.requestId)
    const block = approvalBlock(state, request, stepId)
    if (block) return block
  }
  return ''
}

function addProjectDocument(state, { projectId, category, requestId, name, size, description, fileId, mimeType, type, amount }) {
  const user = actor(state)
  const project = state.projects.find((item) => item.id === projectId)
  if (!project) return deny(state, 'Project not found.')
  const request = state.requests.find((item) => item.id === requestId && item.projectId === projectId)
  if (!request) return deny(state, 'Choose the request this document belongs to.')
  if (!canFileOnRequest(user, request, project)) return deny(state, 'Only the OIC, the HOD, procurement, the MD and the site admin can upload documents.')
  const step = documentStepsFor(request).find((item) => item.id === category)
  if (!step) return deny(state, "Choose a document category on this request's flow.")
  const fileName = String(name || '').trim()
  const about = String(description || '').trim()
  if (!fileName) return deny(state, 'Choose a document to upload.')
  if (!about) return deny(state, 'Describe what this document is about.')
  const quoted = looksLikeQuotation(fileName, about, step.label, step.description)
  const quotedAmount = Number(amount)
  if (quoted && !(quotedAmount > 0)) return deny(state, 'Enter the quotation amount.')
  const waiting = stepLock(state, request, category)
  if (waiting) return deny(state, `LOCKED (Waiting for approval of ${waiting}).`)
  const flaggedUpload = stageAllowsFlaggedUpload(state, request, step)
  if (step.decision === 'approved' && !flaggedUpload) return deny(state, 'This stage is already approved.')
  const document = {
    id: uid('doc'),
    category,
    requestId,
    name: fileName,
    size: Number(size) || 0,
    type: String(mimeType || (type && type !== 'add-project-document' ? type : '') || '').trim(),
    fileId: String(fileId || '').trim(),
    uploadedBy: user.id,
    uploadedAt: nowIso(),
    status: 'pending',
    description: about,
    paymentStatus: category === 'mobilization' ? 'pending' : '',
    receiptName: '',
    receiptDescription: '',
    amount: quotedAmount > 0 ? quotedAmount : '',
  }
  const next = { ...project, documents: [...(project.documents || []), document] }
  let nextState = { ...state, projects: mapById(state.projects, projectId, () => next) }
  if (step.decision === 'rejected' || (step.decision === 'approved' && flaggedUpload)) {
    const flow = documentStepsFor(request).map((item) => (
      item.id === category ? { ...item, decision: null, decidedBy: null, decidedAt: null, decisionNote: '' } : item
    ))
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => ({ ...request, documentFlow: flow })),
    }
  }
  nextState = recordRequestHistory(nextState, request.id, user.id, 'Document filed', `${step.label}: ${fileName}`)
  return flash(
    audit(
      nextState,
      'Document filed',
      'project',
      projectId,
      `${step.label}: ${fileName}`,
    ),
    'good',
    `${fileName} filed under ${step.label}.`,
  )
}

function addRequestFlowStep(state, { requestId, label, description }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canEditDocumentFlow(user, request, state)) return deny(state, 'Only the person who created this request and the site admin can change this flow.')
  const name = String(label || '').trim()
  const about = String(description || '').trim()
  if (name.length < 3) return deny(state, 'Name the new stage.')
  if (about.length < 3) return deny(state, 'Describe the new stage.')
  const flow = documentStepsFor(request)
  if (flow.some((step) => step.label.toLowerCase() === name.toLowerCase())) return deny(state, 'That stage is already on this flow.')
  let id = flowStepSlug(name)
  let n = 2
  while (flow.some((step) => step.id === id)) {
    id = `${flowStepSlug(name)}_${n}`
    n += 1
  }
  const step = { id, label: name, description: about, before: about, locked: true }
  const next = addHistory(
    { ...request, documentFlow: [...flow, step] },
    user.id,
    'Document stage added',
    name,
  )
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => next) }, 'Document stage added', 'request', request.id, `${request.number}: ${name}`),
    'good',
    `${name} added to the document flow.`,
  )
}

function removeRequestFlowStep(state, { requestId, stepId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canEditDocumentFlow(user, request, state)) return deny(state, 'Only the person who created this request and the site admin can change this flow.')
  const flow = documentStepsFor(request)
  const step = flow.find((item) => item.id === stepId)
  if (!step) return deny(state, 'That stage is not on this flow.')
  if (flowStepReviewed(state, request, stepId)) return deny(state, 'A stage with an approval or rejection cannot be removed.')
  const project = state.projects.find((item) => item.id === request.projectId)
  const documents = (project?.documents || []).filter((doc) => !(doc.requestId === request.id && (doc.category === stepId || (stepId === 'mobilization' && doc.category === 'invoice'))))
  const nextRequest = addHistory(
    { ...request, documentFlow: flow.filter((item) => item.id !== stepId) },
    user.id,
    'Document stage removed',
    step.label,
  )
  let nextState = {
    ...state,
    requests: mapById(state.requests, request.id, () => nextRequest),
  }
  if (project) {
    nextState = {
      ...nextState,
      projects: mapById(nextState.projects, project.id, () => ({ ...project, documents })),
    }
  }
  return flash(
    audit(nextState, 'Document stage removed', 'request', request.id, `${request.number}: ${step.label}`),
    'good',
    `${step.label} removed from the document flow.`,
  )
}

function reorderRequestFlowStep(state, { requestId, stepId, direction }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canEditDocumentFlow(user, request, state)) return deny(state, 'Only the person who created this request and the site admin can change this flow.')
  const flow = documentStepsFor(request)
  const index = flow.findIndex((item) => item.id === stepId)
  const step = flow[index]
  if (!step) return deny(state, 'That stage is not on this flow.')
  if (!canReorderFlowStep(state, request, stepId)) return deny(state, 'Only a locked stage can be reordered.')
  const offset = direction === 'up' ? -1 : direction === 'down' ? 1 : 0
  if (!offset) return deny(state, 'Choose whether to move the stage up or down.')
  const target = index + offset
  if (target < 0 || target >= flow.length || !canReorderFlowStep(state, request, flow[target].id)) {
    return deny(state, 'That stage cannot move further.')
  }
  const nextFlow = [...flow]
  nextFlow[index] = flow[target]
  nextFlow[target] = step
  const next = addHistory(
    { ...request, documentFlow: nextFlow },
    user.id,
    'Document stage reordered',
    `${step.label} moved ${direction}`,
  )
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => next) }, 'Document stage reordered', 'request', request.id, `${request.number}: ${step.label}`),
    'good',
    `${step.label} moved ${direction}.`,
  )
}

function assignDocumentApprover(state, { requestId, stepId, approverId }) {
  const user = actor(state)
  if (!user) return deny(state, 'Sign in first.')
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canAssignDocumentApprover(user, request, state)) return deny(state, 'You cannot assign approval for this stage.')
  const flow = documentStepsFor(request)
  const step = flow.find((item) => item.id === stepId)
  if (!step) return deny(state, 'That stage is not on this flow.')
  const rows = documentsForRequest(state, request).filter((file) => file.category === stepId)
  if (stageSettled(request, stepId, rows)) return deny(state, 'A fully approved stage cannot be reassigned.')
  const approver = approverId ? state.users.find((item) => item.id === approverId && item.active !== false) : null
  if (approverId && !approver) return deny(state, 'Choose an active officer.')
  if (approver && approver.id === request.requesterId) return deny(state, 'The person who created this request cannot be assigned to review it.')
  if (approver && hasReviewerPrivileges(user) && approver.id === user.id) {
    return deny(state, 'You cannot assign this approval to yourself.')
  }
  const nextFlow = flow.map((item) => (item.id === stepId ? {
    ...item,
    approverId: approver?.id || null,
    priorApproverIds: priorApproverIdsAfterChange(item, rows, approver?.id || null),
  } : item))
  const nextRequest = addHistory(
    { ...request, documentFlow: nextFlow },
    user.id,
    approver ? 'Document approval assigned' : 'Document approval cleared',
    approver ? `${step.label}: ${approver.name}` : step.label,
  )
  let nextState = {
    ...state,
    requests: mapById(state.requests, request.id, () => nextRequest),
  }
  nextState = audit(nextState, approver ? 'Document approval assigned' : 'Document approval cleared', 'request', request.id, `${request.number}: ${step.label}`)
  if (approver) {
    nextState = notify(nextState, [approver.id], {
      title: `${request.number} Documents Assigned to You`,
      body: `Accept or reject each document on ${step.label}, then approve or disapprove the stage.`,
      href: `#/requests/${request.id}`,
    })
  }
  return flash(nextState, 'good', approver ? `${approver.name} will approve ${step.label}.` : 'Approval assignment cleared.')
}

function findFiledDocument(state, projectId, documentId) {
  const project = state.projects.find((item) => item.id === projectId)
  const document = (project?.documents || []).find((item) => item.id === documentId)
  return { project, document }
}

function requestForDocument(state, document) {
  return state.requests.find((item) => item.id === document?.requestId) || null
}

function approveDocument(state, { projectId, documentId }) {
  const user = actor(state)
  const { project, document } = findFiledDocument(state, projectId, documentId)
  if (!document) return deny(state, 'Document not found.')
  const request = requestForDocument(state, document)
  if (!canApproveAssignedDocument(state, user, request, visibleDocumentCategory(request, document.category))) {
    return deny(state, 'Only the assigned officer can accept this document.')
  }
  const step = request ? documentStepsFor(request).find((item) => item.id === visibleDocumentCategory(request, document.category)) : null
  if (step?.decision === 'approved') return deny(state, 'This stage is already approved.')
  if (document.status === 'approved') return deny(state, 'An accepted document cannot be changed.')
  if (document.status === 'rejected') return deny(state, 'A rejected document cannot be accepted. Upload a replacement instead.')
  const next = {
    ...project,
    documents: project.documents.map((item) => item.id === documentId ? { ...item, status: 'approved', approvedBy: user.id, approvedAt: nowIso() } : item),
  }
  let reviewed = markProcessing({ ...state, projects: mapById(state.projects, projectId, () => next) }, request, user.id)
  if (request) reviewed = recordRequestHistory(reviewed, request.id, user.id, 'Document accepted', `${step?.label || 'Stage'}: ${document.name}`)
  return flash(
    audit(reviewed, 'Document approved', 'project', projectId, document.name),
    'good',
    `${document.name} accepted.`,
  )
}

function rejectDocument(state, { projectId, documentId, reason }) {
  const user = actor(state)
  const { project, document } = findFiledDocument(state, projectId, documentId)
  if (!document) return deny(state, 'Document not found.')
  const request = requestForDocument(state, document)
  if (!canApproveAssignedDocument(state, user, request, visibleDocumentCategory(request, document.category))) {
    return deny(state, 'Only the assigned officer can reject this document.')
  }
  const step = request ? documentStepsFor(request).find((item) => item.id === visibleDocumentCategory(request, document.category)) : null
  if (step?.decision === 'approved') return deny(state, 'This stage is already approved.')
  if (document.status === 'approved') return deny(state, 'An accepted document cannot be rejected.')
  if (document.status === 'rejected') return state
  const note = String(reason || '').trim()
  if (note.length < 3) return deny(state, 'Say why this document is rejected.')
  const next = {
    ...project,
    documents: project.documents.map((item) => item.id === documentId ? {
      ...item,
      status: 'rejected',
      rejectedBy: user.id,
      rejectedAt: nowIso(),
      rejectionNote: note,
    } : item),
  }
  let reviewed = markProcessing({ ...state, projects: mapById(state.projects, projectId, () => next) }, request, user.id)
  if (request) reviewed = recordRequestHistory(reviewed, request.id, user.id, 'Document rejected', `${step?.label || 'Stage'}: ${document.name} · ${note}`)
  return flash(
    audit(reviewed, 'Document rejected', 'project', projectId, `${document.name}: ${note}`),
    'good',
    `${document.name} rejected.`,
  )
}

function approveFlowStep(state, { projectId, requestId, stepId }) {
  const user = actor(state)
  const project = state.projects.find((item) => item.id === projectId)
  const request = state.requests.find((item) => item.id === requestId && item.projectId === projectId)
  if (!project || !request) return deny(state, 'Request not found.')
  if (!canApproveAssignedDocument(state, user, request, stepId)) {
    return deny(state, 'Only the assigned officer can approve this stage.')
  }
  const step = documentStepsFor(request).find((item) => item.id === stepId)
  if (!step) return deny(state, 'That stage is not on this flow.')
  const waiting = stepLock(state, request, stepId)
  if (waiting) return deny(state, `LOCKED (Waiting for approval of ${waiting}).`)
  if (step.decision === 'approved') return deny(state, 'This stage is already approved.')
  const rows = documentsForRequest(state, request).filter((file) => file.category === stepId)
  if (!documentsDecided(rows)) return deny(state, 'Accept or reject every document before deciding this stage.')
  const decidedAt = nowIso()
  const nextFlow = documentStepsFor(request).map((item) => (
    item.id === stepId ? { ...item, decision: 'approved', decidedBy: user.id, decidedAt, decisionNote: '' } : item
  ))
  const approvedStep = nextFlow.find((item) => item.id === stepId)
  let nextRequest = markProcessingRequest({ ...request, documentFlow: nextFlow }, user.id)
  const filled = fillApprovedCostFromStage({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, nextRequest, approvedStep)
  const costChanged = filled.approvedCost !== request.approvedCost || filled.approvedCostStageId !== request.approvedCostStageId
  nextRequest = addHistory(filled, user.id, 'Document stage approved', step.label)
  if (costChanged && filled.approvedCostSource === 'stage') {
    nextRequest = addHistory(nextRequest, user.id, 'Approved cost filled', `${step.label} · ${moneyLabel(filled.approvedCost)}`)
  }
  let nextState = audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Document stage approved', 'request', requestId, `${request.number}: ${step.label}`)
  const released = paymentRequestsOf(nextRequest).filter((item) => (
    item.status === 'pending'
    && !item.archived
    && item.invoiceStageId === stepId
    && paymentRequestReadyForAccounts(nextRequest, item)
    && !paymentRequestReadyForAccounts(request, item)
  ))
  for (const item of released) {
    nextState = notify(nextState, financeIds(nextState), {
      title: `${item.number} Waiting on Accounts`,
      body: `${nextRequest.number}: ${item.reason}`,
      href: `#/requests/${nextRequest.id}`,
    })
  }
  nextState = notifyRequestParties(nextState, nextRequest, {
    title: `${request.number} Stage Approved`,
    body: `${step.label} was approved.`,
    href: `#/requests/${request.id}`,
  })
  return flash(
    nextState,
    'good',
    `${step.label} approved.`,
  )
}

function rejectFlowStep(state, { projectId, requestId, stepId, reason }) {
  const user = actor(state)
  const project = state.projects.find((item) => item.id === projectId)
  const request = state.requests.find((item) => item.id === requestId && item.projectId === projectId)
  if (!project || !request) return deny(state, 'Request not found.')
  if (!canApproveAssignedDocument(state, user, request, stepId)) {
    return deny(state, 'Only the assigned officer can disapprove this stage.')
  }
  const step = documentStepsFor(request).find((item) => item.id === stepId)
  if (!step) return deny(state, 'That stage is not on this flow.')
  const waiting = stepLock(state, request, stepId)
  if (waiting) return deny(state, `LOCKED (Waiting for approval of ${waiting}).`)
  const note = String(reason || '').trim()
  if (note.length < 3) return deny(state, 'Say why this stage is disapproved.')
  if (step.decision === 'approved') return deny(state, 'An approved stage cannot be disapproved.')
  const rows = documentsForRequest(state, request).filter((file) => file.category === stepId)
  if (!documentsDecided(rows)) return deny(state, 'Accept or reject every document before deciding this stage.')
  const decidedAt = nowIso()
  const nextFlow = documentStepsFor(request).map((item) => (
    item.id === stepId ? { ...item, decision: 'rejected', decidedBy: user.id, decidedAt, decisionNote: note } : item
  ))
  const nextRequest = addHistory(
    markProcessingRequest({ ...request, documentFlow: nextFlow }, user.id),
    user.id,
    'Document stage disapproved',
    `${step.label}: ${note}`,
  )
  let nextState = audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Document stage disapproved', 'request', requestId, `${request.number}: ${step.label}`)
  nextState = notifyRequestParties(nextState, nextRequest, {
    title: `${request.number} Stage Disapproved`,
    body: `${step.label} was disapproved. ${note}`,
    href: `#/requests/${request.id}`,
  })
  return flash(
    nextState,
    'good',
    `${step.label} disapproved.`,
  )
}

function deleteDocument(state, { projectId, documentId }) {
  const user = actor(state)
  const { project, document } = findFiledDocument(state, projectId, documentId)
  if (!project || !document) return deny(state, 'Document not found.')
  const request = requestForDocument(state, document)
  if (!canFileOnRequest(user, request, project)) return deny(state, 'Only the OIC, the HOD, procurement, the MD and the site admin can delete an unreviewed document.')
  if (document.status === 'approved' || document.status === 'rejected') {
    return deny(state, 'An approved or rejected document cannot be deleted.')
  }
  if ((document.status || 'pending') !== 'pending') return deny(state, 'Only an unreviewed document can be deleted.')
  const next = { ...project, documents: project.documents.filter((item) => item.id !== documentId) }
  let nextState = { ...state, projects: mapById(state.projects, projectId, () => next) }
  if (document.requestId) nextState = recordRequestHistory(nextState, document.requestId, user.id, 'Document deleted', document.name)
  return flash(
    audit(nextState, 'Unreviewed document deleted', 'project', projectId, document.name),
    'good',
    `${document.name} deleted.`,
  )
}

function setMobilizationPayment(state, { projectId, documentId, paymentStatus }) {
  const user = actor(state)
  const { project, document } = findFiledDocument(state, projectId, documentId)
  if (!document || document.category !== 'mobilization' && document.category !== 'invoice') return deny(state, 'Choose a mobilisation invoice.')
  if (!canMarkMobilizationPaid(user, project)) return deny(state, 'Accounts, the HOD, the MD or the site admin marks a mobilisation invoice paid or pending.')
  if (document.status !== 'approved') return deny(state, 'Approve the mobilisation invoice before marking it paid or pending.')
  const status = paymentStatus === 'paid' ? 'paid' : 'pending'
  const next = {
    ...project,
    documents: project.documents.map((item) => item.id === documentId ? { ...item, category: 'mobilization', paymentStatus: status } : item),
  }
  let nextState = { ...state, projects: mapById(state.projects, projectId, () => next) }
  if (document.requestId) {
    nextState = recordRequestHistory(nextState, document.requestId, user.id, status === 'paid' ? 'Mobilisation invoice marked paid' : 'Mobilisation invoice marked pending', document.name)
  }
  return flash(
    audit(nextState, status === 'paid' ? 'Mobilisation invoice marked paid' : 'Mobilisation invoice marked pending', 'project', projectId, document.name),
    'good',
    status === 'paid' ? `${document.name} marked paid. Upload the receipt beside it.` : `${document.name} marked pending.`,
  )
}

function requestIdForComment(state, { requestId, projectId, documentId }) {
  if (requestId) return requestId
  const { document } = findFiledDocument(state, projectId, documentId)
  return document?.requestId || ''
}

function findRequestComment(state, requestId, commentId) {
  const request = state.requests.find((item) => item.id === requestId)
  const comment = (request?.comments || []).find((item) => item.id === commentId)
  return { request, comment }
}

function addRequestComment(state, action) {
  const user = actor(state)
  const requestId = requestIdForComment(state, action)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canCommentOnRequest(user, state, request)) return deny(state, 'Anyone on this request can comment.')
  const body = String(action.text || '').trim()
  if (!body) return deny(state, 'Write a comment.')
  const comment = { id: uid('cmt'), text: body, authorId: user.id, at: nowIso(), resolved: false, hidden: false, resolutionNote: '' }
  const next = { ...request, comments: [...(request.comments || []), comment] }
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => next) }
  nextState = recordRequestHistory(nextState, request.id, user.id, 'Comment added', body)
  return flash(
    audit(nextState, 'Comment added', 'request', request.id, `${request.number}: ${body}`),
    'good',
    'Comment added.',
  )
}

function resolveRequestComment(state, action) {
  const user = actor(state)
  const requestId = requestIdForComment(state, action)
  const { request, comment } = findRequestComment(state, requestId, action.commentId)
  if (!request) return deny(state, 'Request not found.')
  if (!canResolveRequestComments(user, request)) return deny(state, 'The OIC or the site admin closes comments on this requisition.')
  if (!comment) return deny(state, 'Comment not found.')
  if (comment.resolved) return state
  const note = String(action.resolutionNote || '').trim()
  const next = {
    ...request,
    comments: request.comments.map((entry) => entry.id === comment.id ? {
      ...entry,
      resolved: true,
      resolvedBy: user.id,
      resolvedAt: nowIso(),
      resolutionNote: note,
    } : entry),
  }
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => next) }
  nextState = recordRequestHistory(nextState, request.id, user.id, 'Comment closed', request.number)
  return flash(
    audit(nextState, 'Comment closed', 'request', request.id, request.number),
    'good',
    'Comment closed.',
  )
}

function hideRequestComment(state, action) {
  const user = actor(state)
  const requestId = requestIdForComment(state, action)
  const { request, comment } = findRequestComment(state, requestId, action.commentId)
  if (!request) return deny(state, 'Request not found.')
  if (!canResolveRequestComments(user, request)) return deny(state, 'The OIC or the site admin hides a closed comment.')
  if (!comment?.resolved) return deny(state, 'Close the comment before hiding it.')
  const next = {
    ...request,
    comments: request.comments.map((entry) => entry.id === comment.id ? { ...entry, hidden: true } : entry),
  }
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => next) }
  nextState = recordRequestHistory(nextState, request.id, user.id, 'Comment hidden', request.number)
  return flash(
    audit(nextState, 'Comment hidden', 'request', request.id, request.number),
    'good',
    'Closed comment hidden from the comments list.',
  )
}

function archiveRequestComment(state, action) {
  const user = actor(state)
  const requestId = requestIdForComment(state, action)
  const { request, comment } = findRequestComment(state, requestId, action.commentId)
  if (!request) return deny(state, 'Request not found.')
  if (!canResolveRequestComments(user, request)) return deny(state, 'The OIC or the site admin archives closed comments on this requisition.')
  if (!comment?.resolved) return deny(state, 'Close the comment before archiving it.')
  const archived = Boolean(action.archived)
  const next = {
    ...request,
    comments: request.comments.map((entry) => entry.id === comment.id ? { ...entry, archived, archivedAt: archived ? nowIso() : null } : entry),
  }
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => next) }
  nextState = recordRequestHistory(nextState, request.id, user.id, archived ? 'Comment archived' : 'Comment restored', request.number)
  return flash(
    audit(nextState, archived ? 'Comment archived' : 'Comment restored', 'request', request.id, request.number),
    'good',
    archived ? 'Comment archived by year and month.' : 'Comment restored to Closed.',
  )
}

// Archives every resolved comment of one month ("2026-10") that the user is allowed to manage.
function archiveCommentMonth(state, { month }) {
  const user = actor(state)
  let count = 0
  const stamp = nowIso()
  const requests = state.requests.map((request) => {
    if (!request.comments?.length) return request
    if (!canResolveRequestComments(user, request)) return request
    return {
      ...request,
      comments: request.comments.map((entry) => {
        if (!entry.resolved || entry.hidden || entry.archived || monthKey(entry.resolvedAt || entry.at) !== month) return entry
        count += 1
        return { ...entry, archived: true, archivedAt: stamp }
      }),
    }
  })
  if (!count) return deny(state, 'No closed comments to archive for that month.')
  let nextState = { ...state, requests }
  for (const request of requests) {
    const archivedHere = (request.comments || []).some((entry) => entry.archived && entry.archivedAt === stamp)
    if (!archivedHere) continue
    nextState = recordRequestHistory(nextState, request.id, user.id, 'Closed comments archived', month)
  }
  return flash(
    audit(nextState, 'Comments archived', 'request', 'comments', `${count} resolved ${count === 1 ? 'comment' : 'comments'} from ${month}`),
    'good',
    `${count} closed ${count === 1 ? 'comment' : 'comments'} archived.`,
  )
}

function addMobilizationReceipt(state, { projectId, documentId, name, size, description, fileId, mimeType, type }) {
  const user = actor(state)
  const { project, document } = findFiledDocument(state, projectId, documentId)
  if (!project) return deny(state, 'Project not found.')
  if (!document) return deny(state, 'Mobilisation invoice not found.')
  const request = requestForDocument(state, document)
  if (!canUploadMobilizationReceipt(user, request, project)) return deny(state, 'Only accounts, the OIC, the HOD, procurement, the MD and the site admin can upload a mobilisation receipt.')
  if (document.paymentStatus !== 'paid') return deny(state, 'Mark the mobilisation invoice paid before uploading its receipt.')
  const fileName = String(name || '').trim()
  const about = String(description || '').trim()
  if (!fileName) return deny(state, 'Choose a receipt to upload.')
  if (!about) return deny(state, 'Describe what this receipt is about.')
  const next = {
    ...project,
    documents: project.documents.map((item) => item.id === documentId ? {
      ...item,
      category: 'mobilization',
      receiptName: fileName,
      receiptDescription: about,
      receiptSize: Number(size) || 0,
      receiptType: String(mimeType || (type && type !== 'add-mobilization-receipt' ? type : '') || '').trim(),
      receiptFileId: String(fileId || '').trim(),
      receiptUploadedBy: user.id,
      receiptUploadedAt: nowIso(),
    } : item),
  }
  let nextState = { ...state, projects: mapById(state.projects, projectId, () => next) }
  if (document.requestId) nextState = recordRequestHistory(nextState, document.requestId, user.id, 'Receipt filed', `${document.name}: ${fileName}`)
  return flash(
    audit(nextState, 'Receipt filed', 'project', projectId, `${document.name}: ${fileName}`),
    'good',
    `${fileName} filed beside ${document.name}.`,
  )
}

function audit(state, action, entityType, entityId, detail) {
  return {
    ...state,
    audit: [
      {
        id: uid('aud'),
        at: nowIso(),
        actorId: state.sessionUserId,
        action,
        entityType,
        entityId,
        detail,
      },
      ...state.audit,
    ].slice(0, 400),
  }
}

function notify(state, userIds, note) {
  const ids = [...new Set(userIds.filter((id) => id && id !== state.sessionUserId))]
  if (!ids.length) return state
  const items = ids.map((userId) => ({
    id: uid('ntf'),
    userId,
    at: nowIso(),
    read: false,
    ...note,
  }))
  return { ...state, notifications: [...items, ...state.notifications].slice(0, 250) }
}

function notifyRequestParties(state, request, note) {
  return notify(state, [requestOfficerId(request), request?.requesterId], note)
}

const DISMISS_KINDS = new Set(['notification', 'assigned', 'comment', 'flagged'])

function dismissItem(state, action) {
  const user = actor(state)
  if (!user) return deny(state, 'Sign in to dismiss this item.')
  const kind = String(action.kind || '')
  const targetId = String(action.targetId || '')
  if (!DISMISS_KINDS.has(kind) || !targetId) return deny(state, 'That item cannot be dismissed.')
  const existing = (state.dismissals || []).some((item) => item.userId === user.id && item.kind === kind && item.targetId === targetId)
  if (existing) return state
  const row = {
    id: uid('dsm'),
    userId: user.id,
    kind,
    targetId,
    title: String(action.title || 'Dismissed item'),
    detail: String(action.detail || ''),
    href: String(action.href || '#/notifications'),
    sourceAt: action.sourceAt || nowIso(),
    at: nowIso(),
  }
  let notifications = state.notifications || []
  if (kind === 'notification') {
    notifications = notifications.map((item) => (
      item.id === targetId && item.userId === user.id ? { ...item, read: true, dismissed: true } : item
    ))
  }
  return {
    ...state,
    notifications,
    dismissals: [row, ...(state.dismissals || [])].slice(0, 400),
  }
}

function addHistory(request, actorId, action, comment = '') {
  return {
    ...request,
    updatedAt: nowIso(),
    history: [...(request.history || []), { id: uid('h'), at: nowIso(), actorId, action, comment }],
  }
}

function recordRequestHistory(state, requestId, actorId, action, comment = '') {
  const request = (state.requests || []).find((item) => item.id === requestId)
  if (!request) return state
  return { ...state, requests: mapById(state.requests, requestId, () => addHistory(request, actorId, action, comment)) }
}

function requestIdsForSchedule(state, schedule) {
  const ids = new Set()
  if (schedule?.requestId) ids.add(schedule.requestId)
  for (const line of schedule?.lines || []) {
    const invoice = (state.invoices || []).find((item) => item.id === line.invoiceId)
    if (invoice?.requestId) ids.add(invoice.requestId)
  }
  return [...ids]
}

function recordScheduleHistory(state, schedule, actorId, action, comment = '') {
  return requestIdsForSchedule(state, schedule).reduce(
    (next, requestId) => recordRequestHistory(next, requestId, actorId, action, comment),
    state,
  )
}

function fillApprovedCostFromStage(state, request, step) {
  if (!stageContainsQuotation(state, request, step)) return request
  const quoted = quotationAmountOnStage(state, request, step.id)
  const amount = quoted > 0 ? quoted : requestTotal(request)
  if (!(amount > 0)) return request
  return {
    ...request,
    approvedCost: amount,
    approvedCostStageId: step.id,
    approvedCostStageLabel: step.label,
    approvedCostSource: 'stage',
  }
}

function setApprovedCost(state, { requestId, amount }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!user || user.id !== requestOfficerId(request)) return deny(state, 'The OIC enters the approved cost.')
  if (request.archived) return deny(state, 'This request is archived.')
  if (requestActionsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before changing the approved cost.')
  const value = Number(amount)
  if (!(value > 0)) return deny(state, 'Enter the approved cost.')
  const previous = request.approvedCost != null && request.approvedCost !== '' ? Number(request.approvedCost) : null
  if (previous != null && Math.abs(previous - value) < 0.01) return deny(state, 'That is already the approved cost.')
  const nextRequest = addHistory(
    {
      ...request,
      approvedCost: value,
      approvedCostSource: 'manual',
      approvedCostStageId: request.approvedCostStageId || '',
      approvedCostStageLabel: request.approvedCostStageLabel || '',
    },
    user.id,
    previous == null ? 'Approved cost entered' : 'Approved cost updated',
    previous == null ? moneyLabel(value) : `${moneyLabel(previous)} to ${moneyLabel(value)}`,
  )
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, previous == null ? 'Approved cost entered' : 'Approved cost updated', 'request', request.id, request.number),
    'good',
    previous == null ? 'Approved cost saved.' : 'Approved cost updated.',
  )
}

function moneyLabel(value) {
  return `₦${Number(value || 0).toLocaleString('en-NG')}`
}

function procurementIds(state) {
  return state.users.filter((user) => user.active && user.role === 'procurement').map((user) => user.id)
}

function financeIds(state) {
  return state.users.filter((user) => user.active && user.role === 'finance').map((user) => user.id)
}

function normaliseRequest(payload) {
  return {
    id: payload.id || null,
    title: String(payload.title || '').trim(),
    department: payload.department || '',
    projectId: payload.projectId || '',
    urgency: payload.urgency || 'normal',
    vessel: String(payload.vessel || '').trim(),
    justification: String(payload.justification || '').trim(),
    oicId: String(payload.oicId || '').trim() || null,
    items: (payload.items || []).map((item) => ({
      id: item.id || uid('item'),
      description: String(item.description || '').trim(),
      qty: Number(item.qty),
      unit: item.unit || 'pcs',
      unitCost: Number(item.unitCost),
    })),
    attachments: (payload.attachments || []).map((file) => ({
      id: file.id || uid('att'),
      name: String(file.name || '').trim(),
      size: Number(file.size) || 0,
      type: String(file.type || '').trim(),
      fileId: String(file.fileId || '').trim(),
    })).filter((file) => file.name),
  }
}

function validateRequest(draft, state) {
  if (draft.title.length < 3) return 'Give the request a title.'
  if (!draft.department) return 'Choose a department.'
  if (!state.projects.some((project) => project.id === draft.projectId)) return 'Allocate the request to a project.'
  if (draft.justification.length < 8) return 'Add a short justification.'
  if (draft.oicId && !state.users.some((person) => person.id === draft.oicId && person.active !== false)) return 'Choose an active officer as the OIC.'
  if (draft.items.some((item) => item.description.length < 2 || !(item.qty > 0) || Number.isNaN(item.unitCost) || item.unitCost < 0)) {
    return 'Each line needs a description, a quantity and a cost.'
  }
  return ''
}

function moveRequestProject(state, requestId, fromId, toId) {
  if (!fromId || !toId || fromId === toId) return state
  const moving = (state.projects.find((project) => project.id === fromId)?.documents || []).filter((document) => document.requestId === requestId)
  return {
    ...state,
    requests: (state.requests || []).map((request) => (request.id === requestId ? { ...request, projectId: toId } : request)),
    projects: (state.projects || []).map((project) => {
      if (project.id === fromId) return { ...project, documents: (project.documents || []).filter((document) => document.requestId !== requestId) }
      if (project.id === toId) return { ...project, documents: [...(project.documents || []), ...moving] }
      return project
    }),
    orders: (state.orders || []).map((item) => (item.requestId === requestId ? { ...item, projectId: toId } : item)),
    invoices: (state.invoices || []).map((item) => (item.requestId === requestId ? { ...item, projectId: toId } : item)),
    payments: (state.payments || []).map((item) => (item.requestId === requestId ? { ...item, projectId: toId } : item)),
    verifications: (state.verifications || []).map((item) => (item.requestId === requestId ? { ...item, projectId: toId } : item)),
  }
}

function saveRequest(state, payload) {
  const user = actor(state)
  if (!user) return deny(state, 'Sign in to save a request.')
  state = ensureUncategorizedProject(state)
  const fallback = uncategorizedProject(state)
  const draft = normaliseRequest({ ...payload, projectId: payload?.projectId || fallback?.id || '' })
  const error = validateRequest(draft, state)
  if (error) return deny(state, error)
  if (draft.id) {
    const existing = state.requests.find((item) => item.id === draft.id)
    if (!existing) return deny(state, 'Request not found.')
    if (!requestCanRevise(existing)) return deny(state, 'Only a saved or a returned request can be edited.')
    if (!canManageRequest(user, existing)) return deny(state, 'Only the OIC can edit this request.')
    if (existing.archived) return deny(state, 'This request is archived.')
    if (requestHasFlag(state, existing)) return deny(state, 'This request is flagged. Send an Edit Request if the details need to change.')
    const next = addHistory(
      {
        ...existing,
        ...draft,
        id: existing.id,
        status: existing.status === 'draft' ? 'saved' : existing.status,
        requesterId: existing.requesterId,
        oicId: draft.oicId || existing.oicId || existing.requesterId,
        number: existing.number,
        createdAt: existing.createdAt,
        approval: existing.approval,
        quoteApproval: existing.quoteApproval,
        documentFlow: documentStepsFor(existing),
        history: existing.history,
      },
      user.id,
      'Request updated',
    )
    const updated = { ...state, requests: mapById(state.requests, existing.id, () => next) }
    const moved = draft.projectId !== existing.projectId ? moveRequestProject(updated, existing.id, existing.projectId, draft.projectId) : updated
    let nextState = audit(moved, 'Request updated', 'request', existing.id, next.number)
    if (next.oicId && next.oicId !== (existing.oicId || existing.requesterId) && next.oicId !== user.id) {
      nextState = notify(nextState, [next.oicId], {
        title: `${next.number} Assigned to You as OIC`,
        body: `${next.title} is now on your desk.`,
        href: `#/requests/${existing.id}`,
      })
    }
    return flash(
      nextState,
      'good',
      'Request saved.',
    )
  }
  if (!user || user.active === false) return deny(state, 'Sign in to raise a request.')
  if (!hasPrivilege(user, 'act_create_request')) return deny(state, 'You do not have privilege to raise requests.')
  const numbered = nextNumber(state.counters, 'requests', 'PR')
  const created = addHistory(
    {
      ...draft,
      id: uid('req'),
      number: numbered.number,
      status: 'saved',
      requesterId: user.id,
      oicId: draft.oicId || user.id,
      createdAt: nowIso(),
      approval: null,
      quoteApproval: null,
      documentFlow: [],
      paymentRequests: [],
      comments: [],
      history: [],
    },
    user.id,
    'Request saved',
  )
  let nextState = audit(
    { ...state, counters: numbered.counters, requests: [created, ...state.requests] },
    'Request saved',
    'request',
    created.id,
    created.number,
  )
  if (created.oicId && created.oicId !== user.id) {
    nextState = notify(nextState, [created.oicId], {
      title: `${created.number} Assigned to You as OIC`,
      body: `${created.title} is now on your desk.`,
      href: `#/requests/${created.id}`,
    })
  }
  return flash(
    nextState,
    'good',
    `${created.number} saved.`,
    `#/requests/${created.id}`,
  )
}

function submitRequest(state, id) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === id)
  if (!request) return deny(state, 'Request not found.')
  if (!canManageRequest(user, request)) return deny(state, 'Only the OIC can submit this request.')
  if (!requestCanRevise(request)) return deny(state, 'This request is not ready to submit.')
  const requestDocs = firstStageApprovalBlock(state, request)
  if (requestDocs) return deny(state, requestDocs)
  const levels = freshLevels(requestLevels(requestTotal(request), state.policy))
  const resubmitted = request.status === 'returned'
  const next = addHistory(
    { ...request, status: 'in_approval', approval: { levels } },
    user.id,
    resubmitted ? 'Request resubmitted' : 'Request submitted',
  )
  let nextState = audit(
    { ...state, requests: mapById(state.requests, id, () => next) },
    resubmitted ? 'Request resubmitted' : 'Request submitted',
    'request',
    id,
    `${next.number} entered approval.`,
  )
  nextState = notify(nextState, usersForLevel(nextState, levels[0], next), {
    title: 'Request to Review',
    body: `${next.number} ${next.title} is waiting for the ${levels[0].role}.`,
    href: `#/requests/${id}`,
  })
  return flash(nextState, 'good', `${next.number} submitted for approval.`)
}

function decideRequest(state, { id, decision, comment }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === id)
  if (!request || request.status !== 'in_approval') return deny(state, 'This request is not awaiting a decision.')
  const levels = request.approval?.levels || []
  const level = pendingLevel(levels)
  if (user?.id === request.requesterId) return deny(state, 'You cannot review a request you raised.')
  if (!userMayDecide(state, user, level, request)) return deny(state, 'This decision sits with another officer.')
  if (alreadyActed(levels, user)) return deny(state, 'You already decided an earlier level. A different officer must take this one.')
  if ((decision === 'reject' || decision === 'return') && String(comment || '').trim().length < 3) {
    return deny(state, 'Add a comment so the requester knows what happened.')
  }
  if (decision === 'approve') {
    const block = firstStageApprovalBlock(state, request)
    if (block) return deny(state, block)
  }
  const result = applyDecision(levels, user, decision, comment)
  if (result.error) return deny(state, result.error)
  let status = 'in_approval'
  let approval = { levels: result.levels }
  let action = 'Approval recorded'
  if (result.stopped === 'return') {
    status = 'returned'
    approval = null
    action = 'Returned for correction'
  } else if (result.stopped === 'reject') {
    status = 'rejected'
    action = 'Request rejected'
  } else if (result.done) {
    status = 'approved'
    action = 'Initial approval completed'
  }
  const next = addHistory(markProcessingRequest({ ...request, status, approval }, user.id), user.id, action, comment || '')
  let nextState = audit(
    { ...state, requests: mapById(state.requests, id, () => next) },
    action,
    'request',
    id,
    `${request.number}: ${comment || action}`,
  )
  if (result.pending) {
    nextState = notify(nextState, usersForLevel(nextState, result.pending, request), {
      title: 'Approval Waiting',
      body: `${request.number} ${request.title} needs the ${result.pending.role} level.`,
      href: `#/requests/${id}`,
    })
  }
  if (status === 'returned' || status === 'rejected') {
    nextState = notify(nextState, [request.requesterId], {
      title: status === 'returned' ? 'Request Returned' : 'Request Rejected',
      body: `${request.number} ${status === 'returned' ? 'needs a correction.' : 'was rejected.'}`,
      href: status === 'returned' ? `#/requests/${id}/edit` : `#/requests/${id}`,
    })
  }
  if (status === 'approved') {
    nextState = notify(nextState, procurementIds(nextState), {
      title: 'Ready to Source',
      body: `${request.number} is approved. Collect supplier quotations.`,
      href: `#/requests/${id}`,
    })
  }
  const message =
    status === 'approved'
      ? `${request.number} is approved for sourcing.`
      : status === 'returned'
        ? `${request.number} was returned to the requester.`
        : status === 'rejected'
          ? `${request.number} was rejected.`
          : 'Decision recorded. The next officer has been notified.'
  return flash(nextState, 'good', message)
}

function commentOnRequest(state, { id, comment }) {
  const user = actor(state)
  if (!user) return deny(state, 'Sign in to comment.')
  const text = String(comment || '').trim()
  if (text.length < 2) return deny(state, 'Write a comment first.')
  const request = state.requests.find((item) => item.id === id)
  if (!request) return deny(state, 'Request not found.')
  const next = addHistory(request, user.id, 'Comment', text)
  return flash(audit({ ...state, requests: mapById(state.requests, id, () => next) }, 'Comment', 'request', id, text), 'good', 'Comment added to the history.')
}

function addQuotation(state, payload) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_source') || !can(user, ['procurement'])) return deny(state, 'You do not have privilege to record quotations.')
  const request = state.requests.find((item) => item.id === payload.requestId)
  if (!request || !['approved', 'sourcing'].includes(request.status)) {
    return deny(state, 'Quotations open after approval, and close once a recommendation is sent.')
  }
  const supplier = state.suppliers.find((item) => item.id === payload.supplierId && item.status === 'active')
  if (!supplier) return deny(state, 'Choose an active supplier.')
  const amount = Number(payload.amount)
  if (!(amount > 0)) return deny(state, 'Enter the quoted amount.')
  if (!String(payload.reference || '').trim() || !String(payload.deliveryTerms || '').trim()) {
    return deny(state, 'Add the supplier reference and the delivery terms.')
  }
  const open = state.quotations.some(
    (quote) => quote.requestId === request.id && quote.supplierId === supplier.id && ['received', 'recommended'].includes(quote.status),
  )
  if (open) return deny(state, 'This supplier already has an open quotation on the request.')
  const numbered = nextNumber(state.counters, 'quotations', 'QT')
  const created = {
    id: uid('q'),
    number: numbered.number,
    requestId: request.id,
    supplierId: supplier.id,
    reference: String(payload.reference).trim(),
    amount,
    deliveryTerms: String(payload.deliveryTerms).trim(),
    leadDays: Number(payload.leadDays) || 0,
    validity: payload.validity || '',
    warranty: payload.warranty || '',
    notes: payload.notes || '',
    priceNote: payload.priceNote || '',
    deliveryNote: payload.deliveryNote || '',
    qualityNote: payload.qualityNote || '',
    complianceNote: payload.complianceNote || '',
    attachmentName: payload.attachmentName && canFileDocuments(user) ? payload.attachmentName : '',
    fileId: payload.attachmentName && canFileDocuments(user) ? String(payload.fileId || '').trim() : '',
    status: 'received',
    recommended: false,
    justification: '',
    createdAt: nowIso(),
    createdBy: user.id,
  }
  const nextRequest = addHistory(
    { ...request, status: 'sourcing' },
    user.id,
    'Quotation received',
    `${supplier.name} · ${created.reference}`,
  )
  const nextState = audit(
    {
      ...state,
      counters: numbered.counters,
      quotations: [created, ...state.quotations],
      requests: mapById(state.requests, request.id, () => nextRequest),
    },
    'Quotation recorded',
    'quotation',
    created.id,
    `${created.number} from ${supplier.name} on ${request.number}.`,
  )
  const kept = Boolean(payload.attachmentName) && canFileDocuments(user)
  const dropped = Boolean(payload.attachmentName) && !kept
  return flash(
    nextState,
    'good',
    dropped
      ? `${created.number} recorded from ${supplier.name}. The file was not added. Only the HOD, procurement, accounts, the MD and the site admin can upload documents.`
      : `${created.number} recorded from ${supplier.name}.`,
  )
}

function recommendQuotation(state, { requestId, quotationId, justification }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_source') || !can(user, ['procurement'])) return deny(state, 'You do not have privilege to recommend a quotation.')
  const text = String(justification || '').trim()
  if (text.length < 8) return deny(state, 'Explain why this quotation should be approved.')
  const request = state.requests.find((item) => item.id === requestId)
  if (!request || request.status !== 'sourcing') return deny(state, 'A recommendation can be sent while the request is in sourcing.')
  const quotes = state.quotations.filter((quote) => quote.requestId === requestId && quote.status === 'received')
  if (quotes.length < 2) return deny(state, 'Add at least two quotations so the approver can compare them.')
  const chosen = quotes.find((quote) => quote.id === quotationId)
  if (!chosen) return deny(state, 'Choose one of the open quotations.')
  const levels = freshLevels(quotationLevels(chosen.amount, state.policy))
  const quotations = state.quotations.map((quote) =>
    quote.id === chosen.id ? { ...quote, status: 'recommended', recommended: true, justification: text } : quote,
  )
  const nextRequest = addHistory(
    { ...request, status: 'recommended', quoteApproval: { levels } },
    user.id,
    'Quotation recommended',
    text,
  )
  let nextState = audit(
    { ...state, quotations, requests: mapById(state.requests, requestId, () => nextRequest) },
    'Quotation recommended',
    'quotation',
    chosen.id,
    `${chosen.number} sent for designated approval.`,
  )
  nextState = notify(nextState, usersForLevel(nextState, levels[0], nextRequest), {
    title: 'Quotation Recommendation',
    body: `${chosen.reference} is recommended on ${request.number}.`,
    href: `#/requests/${requestId}`,
  })
  return flash(nextState, 'good', 'Recommendation sent to the designated approver.')
}

function issueOrder(state, request, chosen, levels, user, comment) {
  const numbered = nextNumber(state.counters, 'orders', 'PO')
  const order = {
    id: uid('po'),
    number: numbered.number,
    requestId: request.id,
    quotationId: chosen.id,
    supplierId: chosen.supplierId,
    projectId: request.projectId,
    items: buildPoItems(request, chosen.amount),
    total: chosen.amount,
    deliveryTerms: chosen.deliveryTerms,
    issuedAt: nowIso(),
    issuedBy: user.id,
    status: 'issued',
    revisions: [],
    cancellation: null,
    increasePending: null,
  }
  const supplier = state.suppliers.find((item) => item.id === chosen.supplierId)
  const quotations = state.quotations.map((quote) => {
    if (quote.id === chosen.id) return { ...quote, status: 'approved', recommended: true }
    if (quote.requestId === request.id && quote.status === 'received') return { ...quote, status: 'superseded' }
    return quote
  })
  let nextRequest = addHistory(
    {
      ...request,
      status: 'po_issued',
      quoteApproval: { levels },
      approvedCost: Number(chosen.amount) || request.approvedCost,
      approvedCostStageId: request.approvedCostStageId || 'quotation',
      approvedCostStageLabel: request.approvedCostStageLabel || 'Quotation approval',
      approvedCostSource: 'stage',
    },
    user.id,
    `Purchase order ${order.number} issued to ${supplier?.name || 'the supplier'}`,
    comment || '',
  )
  if (Number(chosen.amount) > 0) {
    nextRequest = addHistory(nextRequest, user.id, 'Approved cost filled', `Quotation approval · ${moneyLabel(chosen.amount)}`)
  }
  let nextState = audit(
    {
      ...state,
      counters: numbered.counters,
      orders: [order, ...state.orders],
      quotations,
      requests: mapById(state.requests, request.id, () => nextRequest),
    },
    'Purchase order issued',
    'order',
    order.id,
    `${order.number} generated from ${chosen.number} after quotation approval.`,
  )
  nextState = notify(nextState, [request.requesterId, ...procurementIds(nextState)], {
    title: 'Purchase Order Issued',
    body: `${order.number} is ready for ${supplier?.name || 'the supplier'}.`,
    href: `#/orders/${order.id}`,
  })
  return flash(nextState, 'good', `${order.number} generated and issued.`, `#/orders/${order.id}`)
}

function decideQuotation(state, { requestId, decision, comment }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request || request.status !== 'recommended') return deny(state, 'No quotation is waiting for approval.')
  const levels = request.quoteApproval?.levels || []
  const level = pendingLevel(levels)
  if (user?.id === request.requesterId) return deny(state, 'You cannot review a request you raised.')
  if (!userMayDecide(state, user, level, request)) return deny(state, 'This quotation sits with the designated approver.')
  if (alreadyActed(levels, user)) return deny(state, 'You already decided an earlier level. A different officer must take this one.')
  if (decision === 'reject' && String(comment || '').trim().length < 3) return deny(state, 'Say why the recommendation is rejected.')
  if (decision !== 'reject') {
    const block = approvalBlock(state, request, 'quotation')
    if (block) return deny(state, block)
  }
  const result = applyDecision(levels, user, decision === 'reject' ? 'reject' : 'approve', comment)
  if (result.error) return deny(state, result.error)
  if (result.stopped === 'reject') {
    const quotations = state.quotations.map((quote) =>
      quote.requestId === requestId && quote.status === 'recommended'
        ? { ...quote, status: 'rejected', recommended: false }
        : quote,
    )
    const nextRequest = addHistory({ ...request, status: 'sourcing', quoteApproval: null }, user.id, 'Recommendation rejected', comment)
    let nextState = audit(
      { ...state, quotations, requests: mapById(state.requests, requestId, () => nextRequest) },
      'Recommendation rejected',
      'request',
      requestId,
      comment,
    )
    nextState = notify(nextState, procurementIds(nextState), {
      title: 'Recommendation Rejected',
      body: `${request.number} is back in sourcing.`,
      href: `#/requests/${requestId}`,
    })
    return flash(nextState, 'good', 'Recommendation rejected. Procurement can choose another offer.')
  }
  if (!result.done) {
    const nextRequest = addHistory(
      { ...request, quoteApproval: { levels: result.levels } },
      user.id,
      'Quotation approval recorded',
      comment || '',
    )
    let nextState = audit(
      { ...state, requests: mapById(state.requests, requestId, () => nextRequest) },
      'Quotation approval recorded',
      'request',
      requestId,
      comment || request.number,
    )
    nextState = notify(nextState, usersForLevel(nextState, result.pending, request), {
      title: 'Quotation Needs Another Approval',
      body: `${request.number} is above the executive threshold.`,
      href: `#/requests/${requestId}`,
    })
    return flash(nextState, 'good', 'Recorded. The next approver has been notified.')
  }
  const chosen = state.quotations.find((quote) => quote.requestId === requestId && quote.status === 'recommended')
  if (!chosen) return deny(state, 'The recommended quotation is missing.')
  return issueOrder(state, request, chosen, result.levels, user, comment)
}

function revisePo(state, { id, reason, deliveryTerms, total }) {
  const user = actor(state)
  if (!can(user, ['procurement'])) return deny(state, 'Procurement logs purchase order revisions.')
  const order = state.orders.find((item) => item.id === id)
  if (!order || order.status === 'cancelled' || order.status === 'closed') return deny(state, 'This purchase order cannot be revised.')
  if (order.increasePending) return deny(state, 'An increase is already waiting for approval.')
  const text = String(reason || '').trim()
  if (text.length < 3) return deny(state, 'Record why the order is changing.')
  const nextTotal = Number(total)
  if (!(nextTotal > 0)) return deny(state, 'Enter the revised total.')
  const request = state.requests.find((item) => item.id === order.requestId)
  if (nextTotal > order.total) {
    const next = {
      ...order,
      increasePending: {
        total: nextTotal,
        reason: text,
        deliveryTerms: deliveryTerms || order.deliveryTerms,
        requestedBy: user.id,
        at: nowIso(),
      },
    }
    let nextState = audit(
      { ...state, orders: mapById(state.orders, id, () => next) },
      'Increase requested',
      'order',
      id,
      `${order.number} increase requested. ${text}`,
    )
    nextState = notify(
      nextState,
      usersForLevel(nextState, { role: 'approver', designatedUserId: state.policy.quotationApproverId, status: 'pending' }),
      {
        title: 'Purchase Order Increase',
        body: `${order.number} needs approval before the total can rise.`,
        href: `#/orders/${id}`,
      },
    )
    return flash(nextState, 'good', 'Increase sent for approval. The issued total still stands.')
  }
  const revision = { id: uid('rev'), at: nowIso(), actorId: user.id, reason: text, previousTotal: order.total, total: nextTotal }
  const next = {
    ...order,
    total: nextTotal,
    deliveryTerms: deliveryTerms || order.deliveryTerms,
    items: request ? buildPoItems(request, nextTotal) : order.items,
    revisions: [...order.revisions, revision],
  }
  let nextState = { ...state, orders: mapById(state.orders, id, () => next) }
  if (request) {
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Purchase order revised', text)),
    }
  }
  return flash(audit(nextState, 'Purchase order revised', 'order', id, `${order.number}: ${text}`), 'good', `${order.number} revision logged.`)
}

function decideIncrease(state, { id, decision, comment }) {
  const user = actor(state)
  const order = state.orders.find((item) => item.id === id)
  if (!order?.increasePending) return deny(state, 'No increase is waiting.')
  const level = { role: 'approver', status: 'pending', designatedUserId: state.policy.quotationApproverId }
  const needsManagement = order.increasePending.total > state.policy.quotationManagementAbove
  const allowed = userMayDecide(state, user, level) || (needsManagement && user?.role === 'management') || user?.role === 'admin'
  if (!allowed) return deny(state, 'An approver needs to authorise a higher total.')
  if (decision === 'reject') {
    if (String(comment || '').trim().length < 3) return deny(state, 'Say why the increase is refused.')
    const next = { ...order, increasePending: null }
    return flash(
      audit({ ...state, orders: mapById(state.orders, id, () => next) }, 'Increase refused', 'order', id, comment),
      'good',
      'Increase refused. The issued total is unchanged.',
    )
  }
  const pending = order.increasePending
  const request = state.requests.find((item) => item.id === order.requestId)
  const block = approvalBlock(state, request, 'po_waybill')
  if (block) return deny(state, block)
  const revision = {
    id: uid('rev'),
    at: nowIso(),
    actorId: user.id,
    reason: pending.reason,
    previousTotal: order.total,
    total: pending.total,
  }
  const next = {
    ...order,
    total: pending.total,
    deliveryTerms: pending.deliveryTerms || order.deliveryTerms,
    items: request ? buildPoItems(request, pending.total) : order.items,
    revisions: [...order.revisions, revision],
    increasePending: null,
  }
  let nextState = { ...state, orders: mapById(state.orders, id, () => next) }
  if (request) {
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Purchase order increase approved', pending.reason)),
    }
  }
  return flash(
    audit(nextState, 'Purchase order increased', 'order', id, `${order.number} revised after approval.`),
    'good',
    `${order.number} updated to the approved total.`,
  )
}

function cancelPo(state, { id, reason }) {
  const user = actor(state)
  if (!can(user, ['procurement', 'approver'])) return deny(state, 'Procurement or an approver can cancel an order.')
  const text = String(reason || '').trim()
  if (text.length < 3) return deny(state, 'Record why the order is cancelled.')
  const order = state.orders.find((item) => item.id === id)
  if (!order || order.status === 'cancelled') return deny(state, 'This order is already cancelled.')
  const paid = state.invoices.some(
    (invoice) => invoice.poId === order.id && state.payments.some((payment) => payment.invoiceId === invoice.id && disbursed(payment) > 0),
  )
  if (paid) return deny(state, 'A payment is already recorded against this order, so it cannot be cancelled.')
  const next = { ...order, status: 'cancelled', cancellation: { at: nowIso(), by: user.id, reason: text }, increasePending: null }
  const invoices = state.invoices.map((invoice) =>
    invoice.poId === order.id && !['paid', 'rejected', 'duplicate'].includes(invoice.status)
      ? {
          ...invoice,
          status: 'rejected',
          history: [...invoice.history, { id: uid('h'), at: nowIso(), actorId: user.id, action: 'Invoice rejected because the purchase order was cancelled', comment: text }],
        }
      : invoice,
  )
  const request = state.requests.find((item) => item.id === order.requestId)
  let nextState = { ...state, orders: mapById(state.orders, id, () => next), invoices }
  if (request) {
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => addHistory({ ...request, status: 'cancelled' }, user.id, 'Purchase order cancelled', text)),
    }
  }
  return flash(audit(nextState, 'Purchase order cancelled', 'order', id, `${order.number}: ${text}`), 'good', `${order.number} cancelled.`)
}

function saveSupplier(state, payload) {
  const user = actor(state)
  if (!canManageVendors(user) || !hasPrivilege(user, 'act_manage_suppliers')) return deny(state, 'You do not have privilege to manage vendors.')
  const name = String(payload.name || '').trim()
  if (name.length < 2) return deny(state, 'Enter the vendor name.')
  const record = {
    name,
    category: payload.category || 'General',
    contactName: payload.contactName || '',
    email: String(payload.email || '').trim(),
    phone: payload.phone || '',
    address: payload.address || '',
    taxId: payload.taxId || '',
    specialNotes: String(payload.specialNotes || '').trim(),
    paymentTerms: PAYMENT_TERMS.some((term) => term.id === payload.paymentTerms) ? payload.paymentTerms : '',
    paymentDays: payload.paymentTerms === 'days' && Number(payload.paymentDays) > 0 ? Math.round(Number(payload.paymentDays)) : null,
    bankName: String(payload.bankName || '').trim(),
    accountName: String(payload.accountName || '').trim(),
    accountNumber: String(payload.accountNumber || '').trim(),
    bankCode: String(payload.bankCode || '').trim(),
  }
  if (payload.id) {
    const existing = withVendorDefaults(state.suppliers.find((item) => item.id === payload.id))
    if (!existing) return deny(state, 'Vendor not found.')
    const documents = payload.documentName
      ? [...existing.documents, { id: uid('doc'), name: payload.documentName }]
      : existing.documents
    const next = { ...existing, ...record, documents, status: existing.status }
    return flash(
      audit({ ...state, suppliers: mapById(state.suppliers, payload.id, () => next) }, 'Vendor updated', 'supplier', payload.id, name),
      'good',
      'Vendor updated.',
    )
  }
  const created = {
    ...record,
    id: uid('s'),
    status: 'active',
    statusReason: '',
    statusHistory: [],
    reviews: [],
    documents: payload.documentName ? [{ id: uid('doc'), name: payload.documentName }] : [],
  }
  return flash(
    audit({ ...state, suppliers: [created, ...state.suppliers] }, 'Vendor added', 'supplier', created.id, name),
    'good',
    `${name} added.`,
  )
}

function setVendorStatus(state, action) {
  const user = actor(state)
  if (!canManageVendors(user) || !hasPrivilege(user, 'act_manage_suppliers')) return deny(state, 'You do not have privilege to manage vendors.')
  const vendor = withVendorDefaults(state.suppliers.find((item) => item.id === action.id))
  if (!vendor) return deny(state, 'Vendor not found.')
  const status = action.status === 'inactive' ? 'inactive' : action.status === 'active' ? 'active' : ''
  if (!status) return deny(state, 'Choose active or inactive.')
  if (vendor.status === status) return deny(state, status === 'inactive' ? 'This vendor is already inactive.' : 'This vendor is already active.')
  const reason = String(action.reason || '').trim()
  if (reason.length < 3) return deny(state, status === 'inactive' ? 'Give a reason for setting this vendor inactive.' : 'Give a reason for reactivating this vendor.')
  const entry = { id: uid('vst'), at: nowIso(), by: user.id, status, reason }
  const next = { ...vendor, status, statusReason: reason, statusHistory: [entry, ...vendor.statusHistory] }
  const label = status === 'inactive' ? 'Vendor set inactive' : 'Vendor reactivated'
  return flash(
    audit({ ...state, suppliers: mapById(state.suppliers, vendor.id, () => next) }, label, 'supplier', vendor.id, `${vendor.name}: ${reason}`),
    'good',
    status === 'inactive' ? `${vendor.name} is inactive.` : `${vendor.name} is active again.`,
  )
}

function deleteVendor(state, action) {
  const user = actor(state)
  if (!canManageVendors(user) || !hasPrivilege(user, 'act_manage_suppliers')) return deny(state, 'You do not have privilege to manage vendors.')
  const vendor = withVendorDefaults(state.suppliers.find((item) => item.id === action.id))
  if (!vendor) return deny(state, 'Vendor not found.')
  if (vendorUsedOnPayment(state, vendor)) return deny(state, 'This vendor is on a payment. Set the vendor inactive instead of deleting.')
  return flash(
    audit({ ...state, suppliers: state.suppliers.filter((item) => item.id !== vendor.id) }, 'Vendor deleted', 'supplier', vendor.id, vendor.name),
    'good',
    `${vendor.name} deleted.`,
    '#/suppliers',
  )
}

function reviewVendor(state, action) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === action.requestId)
  const vendor = withVendorDefaults(state.suppliers.find((item) => item.id === action.vendorId))
  if (!request) return deny(state, 'Request not found.')
  if (!vendor) return deny(state, 'Vendor not found.')
  if (!canReviewVendorOnRequest(user, request, vendor, state)) return deny(state, 'Only the request creator can review a vendor used on payments under that request.')
  const text = String(action.text || '').trim()
  if (text.length < 3) return deny(state, 'Write the vendor review.')
  const existing = vendor.reviews.find((review) => review.requestId === request.id && review.authorId === user.id)
  const review = {
    id: existing?.id || uid('vrv'),
    requestId: request.id,
    requestNumber: request.number,
    authorId: user.id,
    text,
    at: nowIso(),
  }
  const reviews = existing
    ? vendor.reviews.map((item) => (item.id === existing.id ? review : item))
    : [review, ...vendor.reviews]
  const next = { ...vendor, reviews }
  return flash(
    audit({ ...state, suppliers: mapById(state.suppliers, vendor.id, () => next) }, existing ? 'Vendor review updated' : 'Vendor reviewed', 'supplier', vendor.id, `${vendor.name} · ${request.number}`),
    'good',
    existing ? 'Vendor review updated.' : 'Vendor review saved.',
  )
}

function saveInvoice(state, payload) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_record_invoice') || !can(user, ['finance', 'procurement'])) return deny(state, 'You do not have privilege to record invoices.')
  const order = state.orders.find((item) => item.id === payload.poId)
  if (!order || order.status === 'cancelled' || order.status === 'closed') return deny(state, 'Choose a live purchase order.')
  if (order.increasePending) return deny(state, 'Resolve the pending order increase before invoicing.')
  const reference = String(payload.reference || '').trim()
  const amount = Number(payload.amount)
  if (!reference || !(amount > 0) || !payload.invoiceDate || !payload.dueDate) return deny(state, 'Reference, dates and amount are required.')
  if (payload.dueDate < payload.invoiceDate) return deny(state, 'The due date cannot be before the invoice date.')
  const request = state.requests.find((item) => item.id === order.requestId)
  const duplicate = state.invoices.find(
    (invoice) =>
      invoice.supplierId === order.supplierId &&
      invoice.reference.toLowerCase() === reference.toLowerCase() &&
      invoice.status !== 'rejected',
  )
  let status = 'submitted'
  let matchNote = 'Supplier and project match the purchase order. Waiting for finance to accept the match.'
  let duplicateOf = null
  if (duplicate) {
    status = 'duplicate'
    duplicateOf = duplicate.id
    matchNote = 'Same supplier and invoice reference as an invoice already on file.'
  } else {
    const remaining = order.total - poInvoiced(state, order.id)
    const tolerance = Number(state.policy.varianceTolerance) || 0
    if (amount > remaining + tolerance) {
      status = 'mismatch'
      matchNote = 'Invoice is above the open purchase order balance and needs a mismatch review.'
    } else if (amount + tolerance < remaining) {
      matchNote = 'Partial invoice inside the open purchase order balance. Waiting for finance to accept the match.'
    }
  }
  const numbered = nextNumber(state.counters, 'invoices', 'INV')
  const created = {
    id: uid('inv'),
    reference,
    supplierId: order.supplierId,
    poId: order.id,
    projectId: order.projectId,
    requestId: order.requestId,
    department: request?.department || '',
    invoiceDate: payload.invoiceDate,
    dueDate: payload.dueDate,
    amount,
    description: payload.description || '',
    attachmentName: payload.attachmentName && canFileDocuments(user) ? payload.attachmentName : '',
    fileId: payload.attachmentName && canFileDocuments(user) ? String(payload.fileId || '').trim() : '',
    status,
    matchNote,
    duplicateOf,
    paidAmount: 0,
    priorStatus: null,
    createdAt: nowIso(),
    createdBy: user.id,
    history: [
      {
        id: uid('h'),
        at: nowIso(),
        actorId: user.id,
        action: status === 'duplicate' ? 'Flagged as a duplicate invoice reference' : 'Invoice recorded',
        comment: matchNote,
      },
    ],
  }
  let nextState = {
    ...state,
    counters: numbered.counters,
    invoices: [created, ...state.invoices],
  }
  if (request) {
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Invoice submitted', `${reference} · ${status}`)),
    }
  }
  nextState = audit(
    nextState,
    status === 'duplicate' ? 'Duplicate invoice flagged' : 'Invoice recorded',
    'invoice',
    created.id,
    `${reference} on ${order.number}. ${matchNote}`,
  )
  const tone = status === 'submitted' ? 'good' : 'bad'
  const message =
    status === 'duplicate'
      ? `${reference} flagged as a duplicate.`
      : status === 'mismatch'
        ? `${reference} flagged because it does not match the purchase order.`
        : `${reference} recorded. Finance still needs to accept the match.`
  const droppedFile = Boolean(payload.attachmentName) && !canFileDocuments(user)
  return flash(
    nextState,
    tone,
    droppedFile ? `${message} The file was not added. Only the HOD, procurement, accounts, the MD and the site admin can upload documents.` : message,
    `#/invoices/${created.id}`,
  )
}

function resolveInvoice(state, { id, decision, comment }) {
  const user = actor(state)
  if (!can(user, ['finance'])) return deny(state, 'Finance resolves invoice matches.')
  const invoice = state.invoices.find((item) => item.id === id)
  if (!invoice) return deny(state, 'Invoice not found.')
  const text = String(comment || '').trim()
  const order = state.orders.find((item) => item.id === invoice.poId)
  const project = state.projects.find((item) => item.id === invoice.projectId)
  const request = state.requests.find((item) => item.id === invoice.requestId)

  if (decision === 'reject') {
    if (text.length < 3) return deny(state, 'Say why the invoice is rejected.')
    const next = {
      ...invoice,
      status: 'rejected',
      history: [...invoice.history, { id: uid('h'), at: nowIso(), actorId: user.id, action: 'Invoice rejected', comment: text }],
    }
    let nextState = { ...state, invoices: mapById(state.invoices, id, () => next) }
    if (request) {
      nextState = { ...nextState, requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Invoice rejected', text)) }
    }
    return flash(audit(nextState, 'Invoice rejected', 'invoice', id, text), 'good', 'Invoice rejected.')
  }
  if (decision === 'accept' || decision === 'accept-variance') {
    const block = approvalBlock(state, request, 'vendor_invoice')
    if (block) return deny(state, block)
  }

  if (decision === 'release') {
    if (invoice.status !== 'duplicate') return deny(state, 'Only a duplicate can be released.')
    const remaining = order.total - poInvoiced({ ...state, invoices: state.invoices.filter((item) => item.id !== invoice.id) }, order.id)
    const status = invoice.amount > remaining + (Number(state.policy.varianceTolerance) || 0) ? 'mismatch' : 'submitted'
    const next = {
      ...invoice,
      status,
      duplicateOf: null,
      matchNote: 'Released from the duplicate flag for a fresh match.',
      history: [...invoice.history, { id: uid('h'), at: nowIso(), actorId: user.id, action: 'Duplicate released', comment: text }],
    }
    return flash(
      audit({ ...state, invoices: mapById(state.invoices, id, () => next) }, 'Duplicate released', 'invoice', id, invoice.reference),
      'good',
      'Duplicate released. Complete the match review.',
    )
  }

  if (!['submitted', 'mismatch'].includes(invoice.status)) return deny(state, 'This invoice is not waiting for a match decision.')
  if (invoice.status === 'mismatch' && decision !== 'accept-variance') return deny(state, 'Accept the variance explicitly, or reject the invoice.')
  if (decision === 'accept-variance' && text.length < 3) return deny(state, 'Record why the variance is accepted.')

  const needsHold = Boolean(project?.paymentHold)
  let counters = state.counters
  let verifications = state.verifications
  let nextInvoice = invoice
  if (needsHold) {
    const milestone = (project.milestones || []).find((item) => item.verificationRequired && item.status !== 'verified')
    const owner = state.users.find((item) => item.id === project.ownerId)
    const assignee = owner?.role === 'verifier' && owner.active ? owner.id : state.users.find((item) => item.role === 'verifier' && item.active)?.id
    const numbered = nextNumber(counters, 'verifications', 'VER')
    counters = numbered.counters
    verifications = [
      {
        id: uid('ver'),
        number: numbered.number,
        projectId: project.id,
        poId: order.id,
        invoiceId: invoice.id,
        requestId: invoice.requestId,
        milestoneId: milestone?.id || null,
        assigneeId: assignee,
        status: 'assigned',
        checklist: defaultChecklist(),
        deliveryConfirmed: false,
        remarks: '',
        evidence: [],
        createdAt: nowIso(),
        decidedAt: null,
        decidedBy: null,
      },
      ...verifications,
    ]
    nextInvoice = {
      ...invoice,
      status: 'held',
      matchNote: text || invoice.matchNote,
      history: [...invoice.history, { id: uid('h'), at: nowIso(), actorId: user.id, action: 'Match accepted and payment held for verification', comment: text }],
    }
  } else {
    nextInvoice = {
      ...invoice,
      status: 'approved',
      matchNote: text || invoice.matchNote,
      history: [
        ...invoice.history,
        { id: uid('h'), at: nowIso(), actorId: user.id, action: decision === 'accept-variance' ? 'Variance accepted' : 'Match accepted', comment: text },
      ],
    }
  }
  let nextState = { ...state, counters, verifications, invoices: mapById(state.invoices, id, () => nextInvoice) }
  if (request) {
    nextState = {
      ...nextState,
      requests: mapById(
        nextState.requests,
        request.id,
        () => addHistory(request, user.id, nextInvoice.status === 'held' ? 'Invoice held for verification' : 'Invoice approved for payment', text),
      ),
    }
  }
  if (nextInvoice.status === 'held') {
    const verification = verifications[0]
    nextState = notify(nextState, [verification.assigneeId], {
      title: 'Verification Assigned',
      body: `${verification.number} must be approved before ${invoice.reference} can be paid.`,
      href: `#/projects/${project.id}?verification=${verification.id}`,
    })
  }
  nextState = audit(nextState, nextInvoice.status === 'held' ? 'Invoice held' : 'Invoice approved', 'invoice', id, invoice.reference)
  return flash(
    nextState,
    'good',
    nextInvoice.status === 'held' ? 'Matched. Payment is held until verification is approved.' : 'Invoice approved for payment.',
  )
}

function saveVerification(state, { id, checklist, deliveryConfirmed, remarks, evidence, decision }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_verify_delivery')) return deny(state, 'You do not have privilege to verify delivery.')
  const verification = state.verifications.find((item) => item.id === id)
  if (!verification || verification.status !== 'assigned') return deny(state, 'This verification is already decided.')
  if (!(user?.role === 'admin' || user?.id === verification.assigneeId)) return deny(state, 'This checklist is assigned to another verifier.')
  const next = {
    ...verification,
    checklist: checklist || verification.checklist,
    deliveryConfirmed: Boolean(deliveryConfirmed),
    remarks: remarks ?? verification.remarks,
    evidence: evidence || verification.evidence,
  }
  if (!decision) {
    return flash({ ...state, verifications: mapById(state.verifications, id, () => next) }, 'good', 'Verification progress saved.')
  }
  const request = state.requests.find((item) => item.id === verification.requestId)
  const invoice = state.invoices.find((item) => item.id === verification.invoiceId)
  if (decision === 'approve') {
    const block = approvalBlock(state, request, 'po_waybill')
    if (block) return deny(state, block)
  }
  if (decision === 'reject') {
    if (String(remarks || '').trim().length < 3) return deny(state, 'Record why delivery is refused.')
    const refused = { ...next, status: 'rejected', decidedAt: nowIso(), decidedBy: user.id }
    let invoices = state.invoices
    if (invoice) {
      invoices = mapById(invoices, invoice.id, () => ({
        ...invoice,
        status: 'rejected',
        history: [...invoice.history, { id: uid('h'), at: nowIso(), actorId: user.id, action: 'Invoice rejected after delivery was refused', comment: remarks }],
      }))
    }
    let nextState = { ...state, invoices, verifications: mapById(state.verifications, id, () => refused) }
    if (request) nextState = { ...nextState, requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Delivery refused', remarks)) }
    nextState = notify(nextState, [...procurementIds(nextState), ...financeIds(nextState)], {
      title: 'Delivery Refused',
      body: `${verification.number} was refused. The invoice cannot be paid.`,
      href: `#/projects/${verification.projectId}`,
    })
    return flash(audit(nextState, 'Delivery refused', 'verification', id, remarks), 'good', 'Delivery refused and the invoice was rejected.')
  }
  if (next.checklist.some((item) => !item.done) || !next.deliveryConfirmed) {
    return deny(state, 'Complete every checklist item and confirm delivery before approving.')
  }
  if (String(next.remarks || '').trim().length < 3) return deny(state, 'Add the project remarks before approving.')
  const approved = { ...next, status: 'approved', decidedAt: nowIso(), decidedBy: user.id }
  let invoices = state.invoices
  if (invoice && invoice.status === 'held') {
    invoices = mapById(invoices, invoice.id, () => ({
      ...invoice,
      status: 'approved',
      history: [...invoice.history, { id: uid('h'), at: nowIso(), actorId: user.id, action: 'Verification released the invoice for payment', comment: next.remarks }],
    }))
  }
  let projects = state.projects
  const project = state.projects.find((item) => item.id === verification.projectId)
  if (project) {
    projects = mapById(projects, project.id, () => ({
      ...project,
      milestones: project.milestones.map((item) => (item.id === verification.milestoneId ? { ...item, status: 'verified' } : item)),
      updates: [{ id: uid('pu'), at: nowIso(), actorId: user.id, text: `${verification.number} approved. ${next.remarks}` }, ...project.updates],
    }))
  }
  let nextState = { ...state, invoices, projects, verifications: mapById(state.verifications, id, () => approved) }
  if (request) nextState = { ...nextState, requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Delivery verified', next.remarks)) }
  nextState = notify(nextState, financeIds(nextState), {
    title: 'Invoice Released',
    body: invoice ? `${invoice.reference} can now be scheduled for payment.` : `${verification.number} approved.`,
    href: invoice ? `#/invoices/${invoice.id}` : `#/projects/${verification.projectId}`,
  })
  return flash(audit(nextState, 'Delivery verified', 'verification', id, verification.number), 'good', 'Verification approved. The payment hold is lifted.')
}

function payableLine(state, schedule, invoice, amount) {
  if (!invoice) return 'An invoice on the schedule could not be found.'
  if (!['approved', 'partially_paid'].includes(invoice.status)) return `${invoice.reference} is not payable yet.`
  if (invoice.dueDate < schedule.from || invoice.dueDate > schedule.to) return `${invoice.reference} does not fall in this window.`
  const open = invoiceOutstanding(invoice) - lockedAmount(state, invoice.id)
  if (!(amount > 0) || amount > open + 0.01) return `${invoice.reference} can only be scheduled up to the open balance.`
  return ''
}

function createSchedule(state, { from, to, lines }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_create_schedule') || !can(user, ['finance', 'admin'])) {
    return deny(state, 'You do not have privilege to prepare a payment schedule.')
  }
  if (!from || !to || from > to) return deny(state, 'Choose a valid payment window.')
  const holder = { from, to }
  const clean = []
  for (const line of lines || []) {
    const invoice = state.invoices.find((item) => item.id === line.invoiceId)
    const amount = Number(line.amount)
    const error = payableLine(state, holder, invoice, amount)
    if (error) return deny(state, error)
    clean.push({ invoiceId: invoice.id, amount, priorStatus: invoice.status })
  }
  if (!clean.length) return deny(state, 'Select at least one invoice in the window.')
  const numbered = nextNumber(state.counters, 'schedules', 'PS')
  const schedule = {
    id: uid('sch'),
    number: numbered.number,
    from,
    to,
    createdBy: user.id,
    createdAt: nowIso(),
    status: 'draft',
    comment: '',
    decidedBy: null,
    decidedAt: null,
    approval: null,
    lines: clean,
  }
  const invoices = state.invoices.map((invoice) => {
    const line = clean.find((item) => item.invoiceId === invoice.id)
    if (!line) return invoice
    return { ...invoice, status: 'scheduled', priorStatus: line.priorStatus }
  })
  let nextState = audit(
    { ...state, counters: numbered.counters, schedules: [schedule, ...state.schedules], invoices },
    'Payment schedule drafted',
    'schedule',
    schedule.id,
    `${schedule.number} ${from} to ${to}.`,
  )
  nextState = recordScheduleHistory(nextState, schedule, user.id, 'Payment schedule drafted', schedule.number)
  return flash(nextState, 'good', `${schedule.number} drafted. Submit it for authorisation.`, `#/payments/${schedule.id}`)
}

function updateSchedule(state, { id, lines }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_create_schedule') || !can(user, ['finance', 'admin'])) {
    return deny(state, 'You do not have privilege to edit a payment schedule.')
  }
  const schedule = state.schedules.find((item) => item.id === id)
  if (!schedule || schedule.status !== 'draft') return deny(state, 'Only a draft schedule can be edited.')
  const restored = state.invoices.map((invoice) => {
    const line = schedule.lines.find((item) => item.invoiceId === invoice.id)
    if (!line) return invoice
    return { ...invoice, status: line.priorStatus || 'approved', priorStatus: null }
  })
  const virtual = { ...state, invoices: restored, schedules: state.schedules.filter((item) => item.id !== id) }
  const clean = []
  for (const line of lines || []) {
    const invoice = restored.find((item) => item.id === line.invoiceId)
    const amount = Number(line.amount)
    const error = payableLine(virtual, schedule, invoice, amount)
    if (error) return deny(state, error)
    clean.push({ invoiceId: invoice.id, amount, priorStatus: invoice.status })
  }
  if (!clean.length) return deny(state, 'Keep at least one invoice on the draft.')
  const invoices = restored.map((invoice) => {
    const line = clean.find((item) => item.invoiceId === invoice.id)
    if (!line) return invoice
    return { ...invoice, status: 'scheduled', priorStatus: line.priorStatus }
  })
  let nextState = audit(
    { ...state, invoices, schedules: mapById(state.schedules, id, () => ({ ...schedule, lines: clean })) },
    'Payment schedule updated',
    'schedule',
    id,
    schedule.number,
  )
  nextState = recordScheduleHistory(nextState, { ...schedule, lines: clean }, user.id, 'Payment schedule updated', schedule.number)
  return flash(nextState, 'good', 'Schedule updated.')
}

function submitSchedule(state, id) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_create_schedule') || !can(user, ['finance', 'admin'])) {
    return deny(state, 'You do not have privilege to submit a payment schedule.')
  }
  const schedule = state.schedules.find((item) => item.id === id)
  if (!schedule || schedule.status !== 'draft') return deny(state, 'Only a draft schedule can be submitted.')
  if (!schedule.lines.length) return deny(state, 'The schedule has no invoices.')
  const scheduleBlock = scheduleDocumentBlock(state, schedule, 'mobilization')
  if (scheduleBlock) return deny(state, scheduleBlock)
  const total = schedule.lines.reduce((sum, line) => sum + Number(line.amount), 0)
  const levels = freshLevels(paymentLevels(total, state.policy))
  const next = { ...schedule, status: 'pending_approval', approval: { levels } }
  let nextState = audit(
    { ...state, schedules: mapById(state.schedules, id, () => next) },
    'Payment schedule submitted',
    'schedule',
    id,
    schedule.number,
  )
  nextState = recordScheduleHistory(nextState, schedule, user.id, 'Payment schedule submitted', schedule.number)
  nextState = notify(nextState, usersForLevel(nextState, levels[0]), {
    title: 'Payment Authorisation',
    body: `${schedule.number} is waiting for authorisation.`,
    href: `#/payments/${id}`,
  })
  return flash(nextState, 'good', `${schedule.number} sent for authorisation.`)
}

function decideSchedule(state, { id, decision, comment }) {
  const user = actor(state)
  const schedule = state.schedules.find((item) => item.id === id)
  if (!schedule || schedule.status !== 'pending_approval') return deny(state, 'This schedule is not waiting for authorisation.')
  const levels = schedule.approval?.levels || []
  const level = pendingLevel(levels)
  if (!userMayDecide(state, user, level)) return deny(state, 'A designated approver authorises this schedule.')
  if (alreadyActed(levels, user)) return deny(state, 'You already decided an earlier level. A different officer must take this one.')
  if (decision === 'reject' && String(comment || '').trim().length < 3) return deny(state, 'Say why the schedule is rejected.')
  if (decision !== 'reject') {
    const block = scheduleDocumentBlock(state, schedule, 'mobilization')
    if (block) return deny(state, block)
  }
  const result = applyDecision(levels, user, decision === 'reject' ? 'reject' : 'approve', comment)
  if (result.error) return deny(state, result.error)
  if (result.stopped === 'reject') {
    const invoices = state.invoices.map((invoice) => {
      const line = schedule.lines.find((item) => item.invoiceId === invoice.id)
      if (!line) return invoice
      return { ...invoice, status: line.priorStatus || 'approved' }
    })
    const next = { ...schedule, status: 'rejected', approval: { levels: result.levels }, decidedBy: user.id, decidedAt: nowIso(), comment: comment || '' }
    let nextState = audit({ ...state, invoices, schedules: mapById(state.schedules, id, () => next) }, 'Payment schedule rejected', 'schedule', id, comment)
    nextState = recordScheduleHistory(nextState, schedule, user.id, 'Payment schedule rejected', comment)
    return flash(
      nextState,
      'good',
      'Schedule rejected and the invoices were released.',
    )
  }
  if (!result.done) {
    const next = { ...schedule, approval: { levels: result.levels } }
    let nextState = audit(
      { ...state, schedules: mapById(state.schedules, id, () => next) },
      'Payment authorisation recorded',
      'schedule',
      id,
      comment || '',
    )
    nextState = recordScheduleHistory(nextState, schedule, user.id, 'Payment authorisation recorded', comment || schedule.number)
    nextState = notify(nextState, usersForLevel(nextState, result.pending), {
      title: 'Payment Needs Another Authorisation',
      body: `${schedule.number} is above the executive threshold.`,
      href: `#/payments/${id}`,
    })
    return flash(nextState, 'good', 'Recorded. The next approver has been notified.')
  }
  let counters = state.counters
  const payments = []
  for (const line of schedule.lines) {
    const invoice = state.invoices.find((item) => item.id === line.invoiceId)
    const numbered = nextNumber(counters, 'payments', 'PAY')
    counters = numbered.counters
    payments.push({
      id: uid('pay'),
      number: numbered.number,
      scheduleId: schedule.id,
      invoiceId: line.invoiceId,
      supplierId: invoice.supplierId,
      projectId: invoice.projectId,
      department: invoice.department,
      amountDue: line.amount,
      approvedAmount: line.amount,
      status: 'authorised',
      disbursements: [],
      notifications: [],
      createdAt: nowIso(),
    })
  }
  const next = { ...schedule, status: 'authorised', approval: { levels: result.levels }, decidedBy: user.id, decidedAt: nowIso() }
  let nextState = {
    ...state,
    counters,
    payments: [...payments, ...state.payments],
    schedules: mapById(state.schedules, id, () => next),
  }
  nextState = audit(
    nextState,
    'Payment schedule authorised',
    'schedule',
    id,
    `${schedule.number} authorised by ${user.name}. No bank transfer was executed.`,
  )
  nextState = recordScheduleHistory(nextState, schedule, user.id, 'Payment schedule authorised', schedule.number)
  nextState = notify(nextState, financeIds(nextState), {
    title: 'Schedule Authorised',
    body: `${schedule.number} can be confirmed once the bank payment is made outside this system.`,
    href: `#/payments/${payments[0]?.id || id}`,
  })
  return flash(nextState, 'good', `${schedule.number} authorised. Record the bank confirmation and receipt. It does not move the money.`)
}

function confirmPayment(state, { id, date, reference, amount, receiptName, fileId, mimeType, type }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_confirm_payment') || !can(user, ['finance'])) return deny(state, 'You do not have privilege to record payment confirmation.')
  const payment = state.payments.find((item) => item.id === id)
  if (!payment) return deny(state, 'Payment not found.')
  const invoice = payment.invoiceId ? state.invoices.find((item) => item.id === payment.invoiceId) : null
  if (payment.invoiceId && !invoice) return deny(state, 'Invoice not found.')
  const value = Number(amount)
  const referenceText = String(reference || '').trim()
  const receipt = String(receiptName || '').trim()
  if (payment.deleted || payment.status === 'deleted') return deny(state, 'This payment was deleted.')
  if (payment.paymentRequestId && payment.status !== 'authorised' && payment.status !== 'paying' && payment.status !== 'confirmed') {
    return deny(state, 'Pay this payment with PAY NOW, or export it and then mark it PAID.')
  }
  if (!date || !receipt) return deny(state, 'Date and the success receipt are required.')
  if (!payment.paymentRequestId && !referenceText) return deny(state, 'Date, bank reference and the receipt file are required.')
  if (!(value > 0)) return deny(state, 'Enter the amount that was paid.')
  const room = Number(payment.approvedAmount) - disbursed(payment)
  if (room <= 0) return deny(state, 'This authorisation is already fully recorded.')
  if (value > room + 0.01) return deny(state, 'The amount is above the authorised balance.')
  if (invoice && value > invoiceOutstanding(invoice) + 0.01) return deny(state, 'The amount is above the invoice balance.')
  const recordedReference = referenceText || receipt
  const entry = { id: uid('dis'), date, reference: recordedReference, amount: value, receiptName: receipt, fileId: String(fileId || '').trim(), type: String(mimeType || (type && type !== 'confirm-payment' ? type : '') || '').trim(), recordedBy: user.id, at: nowIso() }
  const paidOnPayment = disbursed(payment) + value
  const fullyPaid = paidOnPayment + 0.01 >= Number(payment.approvedAmount)
  const nextPayment = {
    ...payment,
    disbursements: [...payment.disbursements, entry],
    status: fullyPaid ? 'confirmed' : 'authorised',
  }
  let nextState = {
    ...state,
    payments: mapById(state.payments, id, () => nextPayment),
  }
  if (invoice) {
    const paidAmount = Number(invoice.paidAmount) + value
    const invoiceStatus = paidAmount + 0.01 >= Number(invoice.amount) ? 'paid' : 'partially_paid'
    const nextInvoice = {
      ...invoice,
      paidAmount,
      status: invoiceStatus,
      history: [
        ...invoice.history,
        {
          id: uid('h'),
          at: nowIso(),
          actorId: user.id,
          action: invoiceStatus === 'paid' ? 'Invoice fully paid' : 'Partial payment recorded',
          comment: `${referenceText} · ${receipt}`,
        },
      ],
    }
    nextState = { ...nextState, invoices: mapById(state.invoices, invoice.id, () => nextInvoice) }
  }
  const request = state.requests.find((item) => item.id === (invoice?.requestId || payment.requestId))
  if (request) {
    let nextRequest = addHistory(request, user.id, 'Payment confirmation recorded', `${payment.number} · ${recordedReference}`)
    if (payment.paymentRequestId) {
      const paymentRequest = paymentRequestsOf(nextRequest).find((item) => item.id === payment.paymentRequestId)
      if (paymentRequest) {
        nextRequest = replacePaymentRequest(nextRequest, paymentRequest.id, {
          ...paymentRequest,
          status: fullyPaid ? 'disbursed' : 'processing',
          receiptName: receipt,
          receiptFileId: String(fileId || '').trim(),
          receiptType: String(mimeType || '').trim(),
          statusBy: user.id,
          statusAt: nowIso(),
        })
        nextRequest = addHistory(
          nextRequest,
          user.id,
          fullyPaid ? 'Payment request paid' : 'Payment request processing',
          paymentRequest.number,
        )
      }
    }
    nextRequest = applyPaymentProgress(nextState, nextRequest, user.id)
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => nextRequest),
    }
    if (payment.paymentRequestId && fullyPaid) {
      const paidRequest = paymentRequestsOf(nextRequest).find((item) => item.id === payment.paymentRequestId)
      if (paidRequest) nextState = replicateRecurrentPayment(nextState, paidRequest, user.id)
    }
  }
  const schedule = nextState.schedules.find((item) => item.id === payment.scheduleId)
  if (schedule) {
    const related = nextState.payments.filter((item) => item.scheduleId === schedule.id)
    if (related.length && related.every((item) => item.status === 'confirmed')) {
      nextState = { ...nextState, schedules: mapById(nextState.schedules, schedule.id, () => ({ ...schedule, status: 'completed' })) }
    }
  }
  return flash(
    audit(nextState, 'Payment recorded', 'payment', id, `${payment.number} ${referenceText}. Receipt ${receipt}. The bank transfer was recorded, not executed.`),
    'good',
    'Payment confirmation recorded. You can now notify the supplier.',
  )
}

function notifySupplier(state, paymentId) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_notify_supplier') || !can(user, ['finance'])) return deny(state, 'You do not have privilege to notify suppliers.')
  const payment = state.payments.find((item) => item.id === paymentId)
  if (!payment) return deny(state, 'Payment not found.')
  if (!payment.disbursements.length) return deny(state, 'Record a payment confirmation before notifying the supplier.')
  const supplier = state.suppliers.find((item) => item.id === payment.supplierId)
  const attempt = payment.notifications.length + 1
  const email = supplier?.email || ''
  const sent = email.includes('@')
  const entry = {
    id: uid('pn'),
    at: nowIso(),
    to: email || 'No email on the supplier file',
    status: sent ? 'sent' : 'failed',
    attempt,
    detail: sent ? 'Payment confirmation sent with the receipt attached.' : 'No valid supplier email. Notice failed.',
  }
  const next = { ...payment, notifications: [...payment.notifications, entry] }
  const invoice = payment.invoiceId ? state.invoices.find((item) => item.id === payment.invoiceId) : null
  const request = state.requests.find((item) => item.id === (invoice?.requestId || payment.requestId))
  let nextState = { ...state, payments: mapById(state.payments, paymentId, () => next) }
  if (request) {
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, sent ? 'Supplier notified of payment' : 'Supplier notification failed', entry.detail)),
    }
  }
  nextState = audit(
    nextState,
    sent ? 'Supplier notified' : 'Supplier notification failed',
    'payment',
    paymentId,
    `${payment.number} attempt ${attempt} to ${entry.to}. ${entry.detail}`,
  )
  return flash(nextState, sent ? 'good' : 'bad', sent ? `Notice sent to ${email}.` : 'Notice failed. Add a supplier email, then retry.')
}

function jobLooksDone(status) {
  return ['unpaid_done', 'partly_paid_done', 'paid_done', 'paid_completed'].includes(status)
}

function jobStatusLabel(status) {
  return {
    unpaid_in_progress: 'Unpaid in Progress',
    partly_paid_in_progress: 'Partly Paid in Progress',
    paid_in_progress: 'Paid in Progress',
    unpaid_done: 'Unpaid Done',
    partly_paid_done: 'Partly Paid Done',
    paid_done: 'Paid Done',
  }[status] || status
}

function paymentProgressLabel(status) {
  return {
    partly_paid_in_progress: 'Partly Paid in Progress',
    partly_paid_done: 'Partly Paid Done',
    paid_in_progress: 'Paid in Progress',
    paid_done: 'Paid Done',
  }[status] || status
}

function applyPaymentProgress(state, request, actorId) {
  if (!request || request.archived || requestIsClosed(request) || !request.operationalStatus) return request
  const figures = requestFigures(state, request)
  const paid = Number(figures.actual) || 0
  if (!(paid > 0)) return request
  const approved = Number(figures.approved) || 0
  const fullyPaid = approved > 0 && paid + 0.01 >= approved
  const done = jobLooksDone(request.operationalStatus)
  const nextStatus = fullyPaid
    ? (done ? 'paid_done' : 'paid_in_progress')
    : (done ? 'partly_paid_done' : 'partly_paid_in_progress')
  if (request.operationalStatus === nextStatus) return request
  return addHistory({
    ...request,
    operationalStatus: nextStatus,
    operationalStatusAt: nowIso(),
    operationalStatusBy: actorId,
  }, actorId, `Status changed to ${paymentProgressLabel(nextStatus)}`, fullyPaid ? 'Payment recorded in full.' : 'Partial payment recorded.')
}

function approvedStageIds(request) {
  return documentStepsFor(request).filter((step) => step.decision === 'approved').map((step) => step.id)
}

function setExecutionDate(state, action) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === (action.requestId || action.id))
  if (!request) return deny(state, 'Request not found.')
  if (!canSetExecutionDates(user, request)) return deny(state, 'The creator, accounts or the site admin records the execution dates.')
  const kind = EXECUTION_DATE_KINDS.find((item) => item.id === action.kind)
  if (!kind) return deny(state, 'Choose the start date, end date or closed date for execution.')
  const date = String(action.date || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return deny(state, `Enter the ${kind.title.toLowerCase()}.`)
  const approvedIds = new Set(approvedStageIds(request))
  const stageId = String(action.stageId || '').trim()
  if (!approvedIds.has(stageId)) return deny(state, kind.stagePrompt)
  const stage = documentStepsFor(request).find((step) => step.id === stageId)
  const nextRequest = addHistory({
    ...request,
    [kind.dateKey]: date,
    [kind.stageIdKey]: stage.id,
    [kind.stageLabelKey]: stage.label,
  }, user.id, kind.history, `${date} · ${stage.label}`)
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, kind.history, 'request', request.id, `${request.number} · ${date}`),
    'good',
    `${kind.title} saved.`,
  )
}

function closeRequest(state, action) {
  const user = actor(state)
  const id = action.id || action.requestId
  const request = state.requests.find((item) => item.id === id)
  if (!request) return deny(state, 'Request not found.')
  if (!canCloseRequest(user, request)) return deny(state, 'The OIC closes this request.')
  if (requestActionsLocked(state, request)) return deny(state, 'This request is locked.')
  if (requestIsClosed(request)) return deny(state, 'This request is already closed.')
  const allPaymentMade = action.allPaymentMade === true || action.allPaymentMade === 'yes'
  const fullyExecuted = action.fullyExecuted === true || action.fullyExecuted === 'yes'
  if (action.allPaymentMade !== true && action.allPaymentMade !== false && action.allPaymentMade !== 'yes' && action.allPaymentMade !== 'no') {
    return deny(state, 'Say whether all payment has been made.')
  }
  if (action.fullyExecuted !== true && action.fullyExecuted !== false && action.fullyExecuted !== 'yes' && action.fullyExecuted !== 'no') {
    return deny(state, 'Say whether the request has been fully executed and confirmed.')
  }
  if (!(action.understandNoReopen === true || action.understandNoReopen === 'yes')) {
    return deny(state, 'Confirm that a closed request cannot be reopened.')
  }
  const jobStatus = String(action.jobStatus || action.closeJobStatus || '').trim()
  if (!JOB_STATUSES.includes(jobStatus)) return deny(state, 'Choose the job status.')
  const outcomeKey = String(action.outcome || '').trim()
  const closeOutcome = CLOSE_OUTCOMES[outcomeKey] || (['completed', 'paused', 'abandoned'].includes(outcomeKey) ? outcomeKey : '')
  if (!closeOutcome) return deny(state, 'Choose whether you are closing, abandoning or completing.')
  const approvedIds = new Set(approvedStageIds(request))
  const selected = [...new Set((Array.isArray(action.confirmedStageIds) ? action.confirmedStageIds : [])
    .map((item) => String(item || '').trim())
    .filter((item) => approvedIds.has(item)))]
  if (fullyExecuted && approvedIds.size && !selected.length) {
    return deny(state, 'Select the stages where confirmations for this execution were approved.')
  }
  const notes = String(action.notes || action.note || '').trim()
  const stageLabels = documentStepsFor(request)
    .filter((step) => selected.includes(step.id))
    .map((step) => step.label)
  const historyNote = [
    `All payment made: ${allPaymentMade ? 'Yes' : 'No'}`,
    `Fully executed and confirmed: ${fullyExecuted ? 'Yes' : 'No'}`,
    `Job status: ${jobStatusLabel(jobStatus)}`,
    stageLabels.length ? `Confirmed stages: ${stageLabels.join(', ')}` : '',
    notes,
  ].filter(Boolean).join(' · ')
  const abandonedClosedDate = closeOutcome === 'abandoned' && !request.executionClosedDate ? todayISO() : request.executionClosedDate
  const nextRequest = addHistory({
    ...request,
    status: 'closed',
    closed: true,
    closedAt: nowIso(),
    closedBy: user.id,
    closeOutcome,
    closeNotes: notes,
    closeAllPaymentMade: allPaymentMade,
    closeFullyExecuted: fullyExecuted,
    closeJobStatus: jobStatus,
    closeConfirmedStageIds: selected,
    executionClosedDate: abandonedClosedDate || request.executionClosedDate || '',
    operationalStatus: closeOutcome,
    operationalStatusAt: nowIso(),
    operationalStatusBy: user.id,
  }, user.id, `Request closed as ${CLOSE_OUTCOME_LABELS[closeOutcome]}`, historyNote)
  let nextState = {
    ...state,
    requests: mapById(state.requests, id, () => nextRequest),
  }
  const order = state.orders.find((item) => item.requestId === id && item.status !== 'cancelled')
  if (order) {
    nextState = { ...nextState, orders: mapById(nextState.orders, order.id, () => ({ ...order, status: 'closed' })) }
  }
  const project = state.projects.find((item) => item.id === request.projectId)
  if (project) {
    nextState = {
      ...nextState,
      projects: mapById(nextState.projects, project.id, () => ({
        ...project,
        updates: [{ id: uid('pu'), at: nowIso(), actorId: user.id, text: `${request.number} closed as ${CLOSE_OUTCOME_LABELS[closeOutcome]}.` }, ...project.updates],
      })),
    }
  }
  return flash(
    audit(nextState, 'Request closed', 'request', id, `${request.number} closed as ${CLOSE_OUTCOME_LABELS[closeOutcome]}.`),
    'good',
    `${request.number} is ${CLOSE_OUTCOME_LABELS[closeOutcome]}. Edit status is Closed.`,
  )
}

function saveProject(state, payload) {
  const user = actor(state)
  if (!canCreateProject(user)) return deny(state, 'Sign in to create a project.')
  const name = String(payload.name || '').trim()
  const code = String(payload.code || '').trim()
  if (name.length < 3 || !code || !(Number(payload.budget) > 0)) return deny(state, 'Name, code and budget are required.')
  const milestones = (payload.milestones || [])
    .filter((item) => String(item.name || '').trim())
    .map((item) => ({
      id: item.id || uid('m'),
      name: String(item.name).trim(),
      dueDate: item.dueDate || '',
      status: item.status || 'pending',
      verificationRequired: Boolean(item.verificationRequired),
    }))
  const fields = {
    name,
    code,
    department: payload.department || 'Projects',
    ownerId: user.role === 'admin' ? (payload.ownerId || user.id) : user.id,
    budget: Number(payload.budget),
    site: payload.site || '',
    paymentHold: Boolean(payload.paymentHold),
    status: payload.status || 'active',
    description: payload.description || '',
    startDate: payload.startDate || '',
    endDate: payload.endDate || '',
    milestones,
  }
  if (payload.id) {
    const existing = state.projects.find((item) => item.id === payload.id)
    if (!existing) return deny(state, 'Project not found.')
    if (!canEditProject(user, existing)) return deny(state, 'You can edit a project you created.')
    if (isUncategorizedProject(existing)) return deny(state, 'Uncategorized Requests stays in place.')
    const next = { ...existing, ...fields, ownerId: user.role === 'admin' ? fields.ownerId : existing.ownerId }
    return flash(audit({ ...state, projects: mapById(state.projects, payload.id, () => next) }, 'Project updated', 'project', payload.id, name), 'good', 'Project updated.')
  }
  const created = { ...fields, id: uid('p'), updates: [], documents: [] }
  return flash(audit({ ...state, projects: [created, ...state.projects] }, 'Project added', 'project', created.id, name), 'good', 'Project added.', `#/projects/${created.id}`)
}

function deleteProject(state, { projectId }) {
  const user = actor(state)
  state = ensureUncategorizedProject(state)
  const project = state.projects.find((item) => item.id === projectId)
  if (!project) return deny(state, 'Project not found.')
  if (isUncategorizedProject(project)) return deny(state, 'Uncategorized Requests cannot be deleted.')
  const requests = (state.requests || []).filter((request) => request.projectId === project.id)
  if (requests.length && user?.role !== 'admin') return deny(state, 'A project can be deleted only when it has no requests.')
  if (!canDeleteProject(state, user, project) && !(user?.role === 'admin' && requests.length)) {
    return deny(state, 'You can delete a project you created when it has no requests.')
  }
  const fallback = uncategorizedProject(state)
  let nextState = state
  if (requests.length) {
    if (!fallback) return deny(state, 'Uncategorized Requests is missing.')
    for (const request of requests) {
      nextState = moveRequestProject(nextState, request.id, project.id, fallback.id)
      nextState = {
        ...nextState,
        requests: mapById(nextState.requests, request.id, (item) => addHistory(item, user.id, 'Moved to Uncategorized Requests', `Moved from ${project.name}.`)),
      }
    }
  }
  nextState = {
    ...nextState,
    projects: nextState.projects.filter((item) => item.id !== project.id),
  }
  const moved = requests.length ? ` ${requests.length} ${requests.length === 1 ? 'request' : 'requests'} moved to Uncategorized Requests.` : ''
  return flash(audit(nextState, 'Project deleted', 'project', project.id, project.name), 'good', `${project.name} deleted.${moved}`, '#/projects')
}

function deleteRequest(state, { requestId }) {
  const user = actor(state)
  if (!canDeleteRequest(user)) return deny(state, 'Only the site admin can delete a request.')
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  const invoiceIds = new Set((state.invoices || []).filter((item) => item.requestId === request.id).map((item) => item.id))
  const nextState = {
    ...state,
    requests: state.requests.filter((item) => item.id !== request.id),
    projects: (state.projects || []).map((project) => ({
      ...project,
      documents: (project.documents || []).filter((document) => document.requestId !== request.id),
    })),
    quotations: (state.quotations || []).filter((item) => item.requestId !== request.id),
    orders: (state.orders || []).filter((item) => item.requestId !== request.id),
    invoices: (state.invoices || []).filter((item) => item.requestId !== request.id),
    payments: (state.payments || []).filter((item) => item.requestId !== request.id && !invoiceIds.has(item.invoiceId)),
    verifications: (state.verifications || []).filter((item) => item.requestId !== request.id),
    schedules: (state.schedules || []).map((schedule) => ({
      ...schedule,
      lines: (schedule.lines || []).filter((line) => !invoiceIds.has(line.invoiceId)),
    })),
    notifications: (state.notifications || []).filter((item) => item.href !== `#/requests/${request.id}`),
  }
  return flash(audit(nextState, 'Request deleted', 'request', request.id, request.number), 'good', `${request.number} deleted.`, '#/requests')
}

function projectUpdate(state, { id, text }) {
  const user = actor(state)
  const project = state.projects.find((item) => item.id === id)
  if (!project) return deny(state, 'Project not found.')
  const allowed = can(user, ['verifier', 'procurement', 'management', 'finance']) || project.ownerId === user?.id
  if (!allowed) return deny(state, 'You cannot post on this project.')
  const note = String(text || '').trim()
  if (note.length < 3) return deny(state, 'Write the update.')
  const next = { ...project, updates: [{ id: uid('pu'), at: nowIso(), actorId: user.id, text: note }, ...project.updates] }
  return flash({ ...state, projects: mapById(state.projects, id, () => next) }, 'good', 'Update posted.')
}

function designateStage(state, { requestId, chain, index, designatedUserId }) {
  const user = actor(state)
  if (!user) return deny(state, 'Sign in first.')
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canDelegateStage(user, request)) return deny(state, 'Only the person who created this request and the site admin can delegate a stage.')
  if (!['approval', 'quoteApproval'].includes(chain)) return deny(state, 'That approval chain is not on the request.')
  const block = request[chain]
  const levels = block?.levels || []
  const level = levels[index]
  if (!level) return deny(state, 'That stage is not on the chain.')
  if (!['pending', 'waiting'].includes(level.status)) return deny(state, 'A decided stage cannot be reassigned.')
  const designated = designatedUserId ? state.users.find((item) => item.id === designatedUserId && item.active !== false) : null
  if (designatedUserId && !designated) return deny(state, 'Choose an active officer.')
  if (designated && designated.id === request.requesterId) return deny(state, 'The person who raised this request cannot be assigned to review it.')
  if (designated && hasReviewerPrivileges(user) && designated.id === user.id) {
    return deny(state, 'You cannot assign this approval to yourself.')
  }
  const nextLevels = levels.map((item, i) => (i === index ? { ...item, designatedUserId: designated?.id || null } : item))
  const nextRequest = addHistory(
    { ...request, [chain]: { ...block, levels: nextLevels } },
    user.id,
    designated ? `${roleLabel(level.role)} stage delegated` : `${roleLabel(level.role)} stage cleared`,
    designated ? designated.name : 'No named officer',
  )
  let nextState = {
    ...state,
    requests: mapById(state.requests, request.id, () => nextRequest),
  }
  nextState = audit(nextState, designated ? 'Stage delegated' : 'Stage cleared', 'request', request.id, `${request.number}: ${roleLabel(level.role)}`)
  if (designated) {
    nextState = notify(nextState, [designated.id], {
      title: `${request.number} Delegated to You`,
      body: `The HOD named you for the ${roleLabel(level.role)} stage.`,
      href: `#/requests/${request.id}`,
    })
  }
  return flash(nextState, 'good', designated ? `${designated.name} will decide the ${roleLabel(level.role)} stage.` : 'Delegation cleared.')
}

function normalisePrivileges(role, privileges) {
  if (!privileges || typeof privileges !== 'object') return {}
  return privilegeOverrides(role, privileges)
}

function saveUser(state, payload) {
  const user = actor(state)
  if (!user) return deny(state, 'Sign in first.')
  if (!hasPrivilege(user, 'act_manage_users')) return deny(state, 'You do not have privilege to manage people and roles.')
  if (!payload.id) {
    const name = String(payload.name || '').trim()
    const email = String(payload.email || '').trim()
    if (name.length < 3 || !email.includes('@')) return deny(state, 'Name and a valid email are required.')
    const role = payload.role || 'requester'
    const created = {
      id: uid('u'),
      name,
      email,
      role,
      title: payload.title || '',
      department: payload.department || 'Projects',
      active: true,
      privileges: normalisePrivileges(role, payload.privileges),
      passwordDigest: payload.passwordDigest || '',
      delegateId: null,
      delegateActive: false,
    }
    return flash(audit({ ...state, users: [...state.users, created] }, 'Person added', 'user', created.id, name), 'good', `${name} can now sign in.`)
  }
  const existing = state.users.find((item) => item.id === payload.id)
  if (!existing) return deny(state, 'Person not found.')
  const role = payload.role || existing.role
  const next = {
    ...existing,
    name: payload.name?.trim() || existing.name,
    email: payload.email?.trim() || existing.email,
    role,
    department: payload.department || existing.department,
    title: payload.title ?? existing.title,
    active: payload.active !== false,
    privileges: payload.privileges !== undefined ? normalisePrivileges(role, payload.privileges) : (existing.privileges || {}),
    passwordDigest: payload.passwordDigest || existing.passwordDigest || '',
    delegateId: null,
    delegateActive: false,
  }
  const remainingAdmins = state.users.filter((item) => item.id !== existing.id && item.role === 'admin' && item.active && hasPrivilege(item, 'act_manage_users'))
  if (existing.role === 'admin' && existing.active && (next.role !== 'admin' || !next.active || !hasPrivilege(next, 'act_manage_users')) && !remainingAdmins.length) {
    return deny(state, 'Keep at least one active administrator who can manage people.')
  }
  let nextState = { ...state, users: mapById(state.users, existing.id, () => next) }
  if (state.sessionUserId === existing.id && !next.active) nextState = { ...nextState, sessionUserId: null }
  return flash(audit(nextState, 'Person updated', 'user', existing.id, next.name), 'good', `${next.name} updated.`)
}

function savePolicy(state, policy) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_manage_users')) return deny(state, 'You do not have privilege to change approval policy.')
  const next = {
    singleLevelBelow: Number(policy.singleLevelBelow) || 0,
    bandStandard: Number(policy.bandStandard),
    bandElevated: Number(policy.bandElevated),
    quotationApproverId: policy.quotationApproverId,
    quotationManagementAbove: Number(policy.quotationManagementAbove),
    paymentManagementAbove: Number(policy.paymentManagementAbove),
    varianceTolerance: Number(policy.varianceTolerance) || 0,
  }
  if (!(next.bandStandard > next.singleLevelBelow) || !(next.bandElevated > next.bandStandard)) {
    return deny(state, 'Each threshold must sit above the one before it.')
  }
  if (!state.users.some((item) => item.id === next.quotationApproverId && item.active)) {
    return deny(state, 'Choose an active designated quotation approver.')
  }
  return flash(audit({ ...state, policy: next }, 'Approval policy updated', 'policy', 'policy', 'Thresholds saved.'), 'good', 'Approval policy saved. Requests submitted from now on use it.')
}

function withProcessing(request, actorId) {
  if (!request || request.operationalStatus) return request
  return addHistory(
    { ...request, operationalStatus: 'processing', operationalStatusAt: nowIso(), operationalStatusBy: actorId },
    actorId,
    'Status changed to Processing',
  )
}

function markProcessing(state, request, actorId) {
  if (!request) return state
  const current = state.requests.find((item) => item.id === request.id)
  if (!current) return state
  const next = withProcessing(current, actorId)
  if (next === current) return state
  return { ...state, requests: mapById(state.requests, request.id, () => next) }
}

function markProcessingRequest(request, actorId) {
  return withProcessing(request, actorId)
}

function flagStamp(user, note) {
  return {
    flagged: true,
    flaggedBy: user.id,
    flaggedAt: nowIso(),
    flagNote: String(note || '').trim(),
  }
}

function clearFlag() {
  return { flagged: false, flaggedBy: null, flaggedAt: null, flagNote: '' }
}

function flagTargets(state, request) {
  const project = state.projects.find((item) => item.id === request.projectId)
  return {
    request: Boolean(request.flagged),
    stages: documentStepsFor(request).filter((step) => step.flagged).map((step) => step.label),
    documents: (project?.documents || []).filter((file) => file.requestId === request.id && file.flagged).map((file) => file.name),
  }
}

function notifyFlagWatchers(state, request, title, body) {
  const ids = new Set([request.requesterId])
  for (const step of documentStepsFor(request)) {
    if (step.approverId) ids.add(step.approverId)
  }
  for (const level of [...(request.approval?.levels || []), ...(request.quoteApproval?.levels || [])]) {
    if (level.designatedUserId) ids.add(level.designatedUserId)
  }
  for (const user of state.users) {
    if (user.active && user.role === 'reviewer') ids.add(user.id)
  }
  return notify(state, [...ids], { title, body, href: `#/requests/${request.id}` })
}

function flagRecord(state, { requestId, target, stepId, documentId, note }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canFlag(user)) return deny(state, 'Only the MD and the site admin can flag a request, stage or document.')
  if (request.archived) return deny(state, 'An archived request cannot be flagged.')
  const comment = String(note || '').trim()
  if (comment.length < 3) return deny(state, 'Leave a comment when flagging.')
  const project = state.projects.find((item) => item.id === request.projectId)
  const stamp = flagStamp(user, comment)
  let nextState = state
  let label = request.number
  if (target === 'request') {
    if (request.flagged) return deny(state, 'This request is already flagged.')
    const nextRequest = addHistory(closeOpenFlagRequests({ ...request, ...stamp }, 'flagged', user.id), user.id, 'Request flagged', `${user.name}: ${stamp.flagNote}`)
    nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  } else if (target === 'stage') {
    const step = documentStepsFor(request).find((item) => item.id === stepId)
    if (!step) return deny(state, 'That stage is not on this flow.')
    if (step.flagged) return deny(state, 'This stage is already flagged.')
    label = `${request.number}: ${step.label}`
    const nextFlow = documentStepsFor(request).map((item) => item.id === stepId ? { ...item, ...stamp } : item)
    const nextRequest = addHistory(closeOpenFlagRequests({ ...request, documentFlow: nextFlow }, 'flagged', user.id, { target: 'stage', stepId }), user.id, 'Stage flagged', `${user.name}: ${step.label} · ${stamp.flagNote}`)
    nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  } else if (target === 'document') {
    const document = (project?.documents || []).find((item) => item.id === documentId && item.requestId === request.id)
    if (!document) return deny(state, 'Document not found.')
    if (document.flagged) return deny(state, 'This document is already flagged.')
    label = `${request.number}: ${document.name}`
    const nextProject = {
      ...project,
      documents: project.documents.map((item) => item.id === documentId ? { ...item, ...stamp } : item),
    }
    const nextRequest = addHistory(closeOpenFlagRequests(request, 'flagged', user.id, { target: 'document', documentId }), user.id, 'Document flagged', `${user.name}: ${document.name} · ${stamp.flagNote}`)
    nextState = {
      ...state,
      projects: mapById(state.projects, project.id, () => nextProject),
      requests: mapById(state.requests, request.id, () => nextRequest),
    }
  } else {
    return deny(state, 'Choose a request, stage or document to flag.')
  }
  const flagged = nextState.requests.find((item) => item.id === request.id)
  nextState = notifyFlagWatchers(nextState, flagged, `${request.number} Flagged`, `${label} was flagged. Actions stay locked until it is unflagged.`)
  return flash(audit(nextState, 'Flagged', 'request', request.id, label), 'good', `${label} flagged.`)
}

function unflagRecord(state, { requestId, target, stepId, documentId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canFlag(user)) return deny(state, 'Only the MD and the site admin can unflag a request, stage or document.')
  const project = state.projects.find((item) => item.id === request.projectId)
  let nextState = state
  let label = request.number
  if (target === 'request') {
    if (!request.flagged) return deny(state, 'This request is not flagged.')
    const nextRequest = addHistory({ ...request, ...clearFlag() }, user.id, 'Request unflagged', `Unflagged by ${user.name}`)
    nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  } else if (target === 'stage') {
    const step = documentStepsFor(request).find((item) => item.id === stepId)
    if (!step?.flagged) return deny(state, 'This stage is not flagged.')
    label = `${request.number}: ${step.label}`
    const nextFlow = documentStepsFor(request).map((item) => item.id === stepId ? { ...item, ...clearFlag() } : item)
    const nextRequest = addHistory({ ...request, documentFlow: nextFlow }, user.id, 'Stage unflagged', `${step.label} · Unflagged by ${user.name}`)
    nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  } else if (target === 'document') {
    const document = (project?.documents || []).find((item) => item.id === documentId && item.requestId === request.id)
    if (!document?.flagged) return deny(state, 'This document is not flagged.')
    label = `${request.number}: ${document.name}`
    const nextProject = {
      ...project,
      documents: project.documents.map((item) => item.id === documentId ? { ...item, ...clearFlag() } : item),
    }
    const nextRequest = addHistory(request, user.id, 'Document unflagged', `${document.name} · Unflagged by ${user.name}`)
    nextState = {
      ...state,
      projects: mapById(state.projects, project.id, () => nextProject),
      requests: mapById(state.requests, request.id, () => nextRequest),
    }
  } else {
    return deny(state, 'Choose a request, stage or document to unflag.')
  }
  return flash(audit(nextState, 'Unflagged', 'request', request.id, label), 'good', `${label} unflagged.`)
}

function closeOpenFlagRequests(request, status, actorId, match = null) {
  const flagRequests = (request.flagRequests || []).map((item) => {
    if (item.status !== 'open') return item
    if (match?.target && item.target !== match.target) return item
    if (match?.stepId && item.stepId !== match.stepId) return item
    if (match?.documentId && item.documentId !== match.documentId) return item
    return { ...item, status, decidedBy: actorId, decidedAt: nowIso() }
  })
  return { ...request, flagRequests }
}

function notifyFlagAdmins(state, title, body, href) {
  const ids = state.users.filter((user) => user.active && (user.role === 'management' || user.role === 'admin')).map((user) => user.id)
  return notify(state, ids, { title, body, href })
}

function requestFlag(state, { requestId, target = 'request', stepId, documentId, reason }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canRequestFlag(user, request)) return deny(state, 'Only the creator or someone assigned to this request can request a flag.')
  const note = String(reason || '').trim()
  if (note.length < 3) return deny(state, 'Give a reason for requesting a flag.')
  const project = state.projects.find((item) => item.id === request.projectId)
  let label = request.number
  if (target === 'stage') {
    const step = documentStepsFor(request).find((item) => item.id === stepId)
    if (!step) return deny(state, 'That stage is not on this flow.')
    label = `${request.number}: ${step.label}`
  } else if (target === 'document') {
    const document = (project?.documents || []).find((item) => item.id === documentId && item.requestId === request.id)
    if (!document) return deny(state, 'Document not found.')
    label = `${request.number}: ${document.name}`
  } else if (target !== 'request') {
    return deny(state, 'Choose a request, stage or document to request a flag for.')
  }
  const already = (request.flagRequests || []).some((item) => (
    item.status === 'open'
    && item.requestedBy === user.id
    && item.target === target
    && (item.stepId || null) === (stepId || null)
    && (item.documentId || null) === (documentId || null)
  ))
  if (already) return deny(state, 'You already asked for this to be flagged.')
  const item = {
    id: uid('frq'),
    target,
    stepId: stepId || null,
    documentId: documentId || null,
    reason: note,
    requestedBy: user.id,
    requestedAt: nowIso(),
    status: 'open',
  }
  const nextRequest = addHistory({ ...request, flagRequests: [...(request.flagRequests || []), item] }, user.id, 'Flag requested', `${user.name}: ${note}`)
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notifyFlagAdmins(nextState, `${request.number} Flag Requested`, `${user.name} asked for ${label} to be flagged.`, `#/requests/${request.id}`)
  return flash(audit(nextState, 'Flag requested', 'request', request.id, label), 'good', 'Flag request sent to the MD and the site admin.')
}

function ignoreFlagRequest(state, { requestId, flagRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canFlag(user)) return deny(state, 'Only the MD and the site admin can ignore a flag request.')
  const item = (request.flagRequests || []).find((entry) => entry.id === flagRequestId)
  if (!item || item.status !== 'open') return deny(state, 'That flag request is no longer open.')
  const nextRequest = addHistory(closeOpenFlagRequests(request, 'ignored', user.id, { target: item.target, stepId: item.stepId, documentId: item.documentId }), user.id, 'Flag request ignored', `${user.name} ignored a flag request.`)
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notify(nextState, [item.requestedBy], { title: `${request.number} Flag Request Ignored`, body: 'The MD or the site admin looked at the flag request and left the request unflagged.', href: `#/requests/${request.id}` })
  return flash(audit(nextState, 'Flag request ignored', 'request', request.id, request.number), 'good', 'Flag request ignored.')
}

function closeEditRequest(request, editRequestId, status, actorId, closeOthers = false) {
  const editRequests = (request.editRequests || []).map((item) => {
    if (item.status !== 'open') return item
    if (item.id === editRequestId) return { ...item, status, decidedBy: actorId, decidedAt: nowIso() }
    if (closeOthers) return { ...item, status: 'ignored', decidedBy: actorId, decidedAt: nowIso() }
    return item
  })
  return { ...request, editRequests }
}

function applyApprovedEdit(state, request, proposed) {
  const next = {
    ...request,
    title: proposed.title,
    department: proposed.department,
    projectId: proposed.projectId,
    urgency: proposed.urgency,
    vessel: proposed.vessel,
    justification: proposed.justification,
    items: proposed.items,
    attachments: proposed.attachments,
    oicId: proposed.oicId || request.oicId || request.requesterId,
  }
  if (request.status === 'in_approval' && requestTotal(next) !== requestTotal(request)) {
    next.approval = { levels: freshLevels(requestLevels(requestTotal(next), state.policy)) }
  }
  let nextState = state
  if (proposed.projectId !== request.projectId) {
    nextState = moveRequestProject({ ...nextState, requests: mapById(nextState.requests, request.id, () => next) }, request.id, request.projectId, proposed.projectId)
  }
  return { nextState, next }
}

function requestEdit(state, { requestId, request: payload, reason }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canRequestEdit(state, user, request)) return deny(state, 'Send an Edit Request after this request can no longer be edited directly.')
  const proposed = normaliseRequest({ ...payload, id: request.id })
  const error = validateRequest(proposed, state)
  if (error) return deny(state, error)
  const note = String(reason || '').trim()
  if (note.length < 3) return deny(state, 'Give a reason for this Edit Request.')
  const already = openEditRequests(request).some((item) => item.requestedBy === user.id)
  if (already) return deny(state, 'You already have an Edit Request waiting for the MD and the site admin.')
  const item = {
    id: uid('erq'),
    reason: note,
    proposed,
    requestedBy: user.id,
    requestedAt: nowIso(),
    status: 'open',
  }
  const nextRequest = addHistory({ ...request, editRequests: [...(request.editRequests || []), item] }, user.id, 'Edit requested', `${user.name}: ${note}`)
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notifyFlagAdmins(nextState, `${request.number} Edit Requested`, `${user.name} asked to change ${request.number}.`, `#/requests/${request.id}`)
  return flash(audit(nextState, 'Edit requested', 'request', request.id, request.number), 'good', 'Edit Request sent to the MD and the site admin.', `#/requests/${request.id}`)
}

function approveEditRequest(state, { requestId, editRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canSeeEditRequests(user)) return deny(state, 'Only the MD and the site admin can approve an Edit Request.')
  if (request.archived) return deny(state, 'This request is archived.')
  if (requestHasFlag(state, request)) return deny(state, 'This request is flagged. Unflag it before approving an Edit Request.')
  const item = (request.editRequests || []).find((entry) => entry.id === editRequestId)
  if (!item || item.status !== 'open') return deny(state, 'That Edit Request is no longer open.')
  const proposed = normaliseRequest({ ...item.proposed, id: request.id })
  const error = validateRequest(proposed, state)
  if (error) return deny(state, error)
  const applied = applyApprovedEdit(state, request, proposed)
  const nextRequest = addHistory(
    closeEditRequest(applied.next, item.id, 'approved', user.id, true),
    user.id,
    'Edit Request approved',
    `${user.name} approved the new details.`,
  )
  let nextState = { ...applied.nextState, requests: mapById(applied.nextState.requests, request.id, () => nextRequest) }
  nextState = notify(nextState, [item.requestedBy], {
    title: `${request.number} Edit Approved`,
    body: 'The MD or the site admin approved the Edit Request. The request details were replaced.',
    href: `#/requests/${request.id}`,
  })
  return flash(audit(nextState, 'Edit Request approved', 'request', request.id, request.number), 'good', `${request.number} details replaced.`)
}

function ignoreEditRequest(state, { requestId, editRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canSeeEditRequests(user)) return deny(state, 'Only the MD and the site admin can ignore an Edit Request.')
  const item = (request.editRequests || []).find((entry) => entry.id === editRequestId)
  if (!item || item.status !== 'open') return deny(state, 'That Edit Request is no longer open.')
  const nextRequest = addHistory(closeEditRequest(request, item.id, 'ignored', user.id), user.id, 'Edit Request ignored', `${user.name} ignored an Edit Request.`)
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notify(nextState, [item.requestedBy], {
    title: `${request.number} Edit Ignored`,
    body: 'The MD or the site admin looked at the Edit Request and left the current details in place.',
    href: `#/requests/${request.id}`,
  })
  return flash(audit(nextState, 'Edit Request ignored', 'request', request.id, request.number), 'good', 'Edit Request ignored.')
}

function archiveFlaggedRequest(state, { requestId, note }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canArchiveFlagged(user, request)) return deny(state, 'Only the creator, the MD or the site admin can archive a flagged request.')
  if (request.archived) return deny(state, 'This request is already archived.')
  if (!requestHasFlag(state, request)) return deny(state, 'Only a flagged request can be archived.')
  const nextRequest = addHistory({
    ...request,
    archived: true,
    archivedAt: nowIso(),
    archivedBy: user.id,
    archiveNote: String(note || '').trim() || 'Moved to archive.',
  }, user.id, 'Flagged request archived', String(note || '').trim())
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Flagged request archived', 'request', request.id, request.number),
    'good',
    `${request.number} moved to archive.`,
  )
}

function returnPaymentRequest(state, { requestId, note }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canReturnPaymentRequest(user, request)) return deny(state, 'Accounts returns a payment request.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before returning the payment request.')
  if (!isOpenPaymentRequest(state, request)) return deny(state, 'Only an open payment request can be returned.')
  const reason = String(note || '').trim()
  if (reason.length < 3) return deny(state, 'Say why the payment request is returned.')
  const nextRequest = addHistory({
    ...request,
    paymentReturned: true,
    paymentReturnedAt: nowIso(),
    paymentReturnedBy: user.id,
    paymentReturnNote: reason,
  }, user.id, 'Payment request returned', reason)
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notify(nextState, [request.requesterId], {
    title: `${request.number} Payment Request Returned`,
    body: reason,
    href: `#/requests/${request.id}`,
  })
  return flash(audit(nextState, 'Payment request returned', 'request', request.id, `${request.number}: ${reason}`), 'good', `${request.number} moved to Returned.`)
}

function reopenPaymentRequest(state, { requestId, note }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (!canReopenPaymentRequest(user, request)) return deny(state, 'Accounts reopens a returned payment request.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before reopening the payment request.')
  const nextRequest = addHistory({
    ...request,
    paymentReturned: false,
    paymentReturnedAt: '',
    paymentReturnedBy: '',
    paymentReturnNote: '',
  }, user.id, 'Payment request reopened', String(note || '').trim())
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Payment request reopened', 'request', request.id, request.number),
    'good',
    `${request.number} is open again.`,
  )
}

function createPaymentRequest(state, action) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === action.requestId)
  if (!request) return deny(state, 'Request not found.')
  const source = paymentRequestsOf(request).find((item) => item.id === action.fromPaymentRequestId)
  const addingSchedule = Boolean(source && canAddAnotherSchedule(user, request, source))
  if (!canCreatePaymentRequest(user, request) && !addingSchedule) return deny(state, 'Only the OIC or the site admin can make a payment request.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before making a payment request.')
  const amount = addingSchedule ? Number(source.amount) : Number(action.amount)
  if (!Number.isFinite(amount) || amount <= 0) return deny(state, 'Enter the payment amount.')
  const kind = addingSchedule ? (isPaymentRequestKind(source.kind) ? source.kind : 'part') : (isPaymentRequestKind(action.kind) ? action.kind : '')
  if (!kind) return deny(state, 'Choose part payment, full payment, extra payment or miscellaneous.')
  const reason = addingSchedule ? String(source.reason || '').trim() : String(action.reason || '').trim()
  if (reason.length < 3) return deny(state, 'Give a reason for payment.')
  const invoiceRequired = addingSchedule
    ? Boolean(source.invoiceRequired) || Boolean(source.invoiceApproved) || Boolean(source.invoiceStageId)
    : Boolean(action.invoiceRequired) || Boolean(action.invoiceApproved) || Boolean(action.uploadInvoice)
  const invoiceApproved = addingSchedule ? Boolean(source.invoiceApproved) : invoiceRequired && Boolean(action.invoiceApproved)
  const uploadInvoice = !addingSchedule && invoiceRequired && !invoiceApproved
  let workingRequest = request
  let workingProject = state.projects.find((item) => item.id === request.projectId) || null
  let stage = addingSchedule
    ? (source.invoiceStageId ? { id: source.invoiceStageId, label: source.invoiceStageLabel || '' } : null)
    : invoiceStagesFor(workingRequest).find((item) => item.id === action.invoiceStageId) || null
  if (!addingSchedule && invoiceRequired && invoiceApproved && !stage) return deny(state, 'Say which stage approved the invoice or request.')
  if (uploadInvoice) {
    if (!workingProject) return deny(state, 'Project not found.')
    if (!canFileOnRequest(user, workingRequest, workingProject)) return deny(state, 'Only the OIC, the HOD, procurement, the MD and the site admin can upload documents.')
    const stageName = String(action.invoiceStageName || '').trim()
    const stageDescription = String(action.invoiceStageDescription || '').trim()
    const fileName = String(action.invoiceFileName || '').trim()
    const fileId = String(action.invoiceFileId || '').trim()
    if (stageName.length < 3) return deny(state, 'Name the new stage.')
    if (stageDescription.length < 3) return deny(state, 'Describe the new stage.')
    if (!fileName || !fileId) return deny(state, 'Choose the invoice file.')
    const flow = documentStepsFor(workingRequest)
    if (flow.some((step) => step.label.toLowerCase() === stageName.toLowerCase())) return deny(state, 'That stage is already on this flow.')
    let stageId = flowStepSlug(stageName)
    let n = 2
    while (flow.some((step) => step.id === stageId)) {
      stageId = `${flowStepSlug(stageName)}_${n}`
      n += 1
    }
    const approverId = String(action.invoiceApproverId || '').trim()
    const approver = approverId ? state.users.find((item) => item.id === approverId && item.active !== false) : null
    if (!approver) return deny(state, 'Select the approver.')
    if (approver.id === workingRequest.requesterId) return deny(state, 'The person who created this request cannot be assigned to review it.')
    if (hasReviewerPrivileges(user) && approver.id === user.id) return deny(state, 'You cannot assign this approval to yourself.')
    const createdStage = {
      id: stageId,
      label: stageName,
      description: stageDescription,
      before: stageDescription,
      locked: true,
      paymentInvoice: true,
      approverId: approver.id,
    }
    workingRequest = addHistory(
      { ...workingRequest, documentFlow: [...flow, createdStage] },
      user.id,
      'Document stage added',
      stageName,
    )
    const document = {
      id: uid('doc'),
      category: stageId,
      requestId: workingRequest.id,
      name: fileName,
      size: Number(action.invoiceFileSize) || 0,
      type: String(action.invoiceFileType || '').trim(),
      fileId,
      uploadedBy: user.id,
      uploadedAt: nowIso(),
      status: 'pending',
      description: stageDescription,
      paymentStatus: '',
      receiptName: '',
      receiptDescription: '',
      amount: '',
    }
    workingProject = { ...workingProject, documents: [...(workingProject.documents || []), document] }
    workingRequest = addHistory(workingRequest, user.id, 'Document filed', `${stageName}: ${fileName}`)
    workingRequest = addHistory(workingRequest, user.id, 'Document approval assigned', `${stageName}: ${approver.name}`)
    stage = { id: stageId, label: stageName, approved: false }
  }
  let suppliers = state.suppliers || []
  let supplierId = String(action.supplierId || '').trim()
  let supplier = supplierId ? withVendorDefaults(suppliers.find((item) => item.id === supplierId)) : null
  if (supplierId && (!supplier || !vendorIsActive(supplier))) return deny(state, 'Choose an active vendor.')
  const createVendor = Boolean(action.createVendor) && !supplierId
  const bankName = String(action.bankName || '').trim()
  const accountName = String(action.accountName || '').trim()
  const accountNumber = String(action.accountNumber || '').trim()
  const bankCode = String(action.bankCode || '').trim()
  if (createVendor) {
    const name = String(action.vendorName || '').trim()
    if (name.length < 2) return deny(state, 'Enter the vendor name.')
    if (![bankName, accountName, accountNumber].some(Boolean)) return deny(state, 'Enter the bank details.')
    const duplicate = suppliers.find((item) => String(item.name || '').trim().toLowerCase() === name.toLowerCase())
    if (duplicate) return deny(state, 'A vendor with this name already exists. Choose that vendor.')
    supplier = {
      id: uid('s'),
      name,
      category: 'General',
      contactName: '',
      email: '',
      phone: '',
      address: '',
      taxId: '',
      specialNotes: '',
      paymentTerms: '',
      paymentDays: null,
      bankName,
      accountName,
      accountNumber,
      bankCode,
      status: 'active',
      statusReason: '',
      statusHistory: [],
      reviews: [],
      documents: [],
    }
    suppliers = [supplier, ...suppliers]
    supplierId = supplier.id
  }
  const vendorName = supplier?.name || ''
  const resolvedBankName = bankName || String(supplier?.bankName || '').trim()
  const resolvedAccountName = accountName || String(supplier?.accountName || '').trim()
  const resolvedAccountNumber = accountNumber || String(supplier?.accountNumber || '').trim()
  const resolvedBankCode = bankCode || String(supplier?.bankCode || '').trim()
  const paymentDetails = String(action.paymentDetails || '').trim()
  if (![resolvedBankName, resolvedAccountName, resolvedAccountNumber].some(Boolean)) return deny(state, 'Enter the bank details.')
  const parsedSchedule = parsePaymentSchedule(paymentSchedulePayload(action))
  if (parsedSchedule.error) return deny(state, parsedSchedule.error)
  const datedSchedule = parsedSchedule.schedule.scheduleType !== 'recurrent'
  const expectedDate = String(
    (datedSchedule ? parsedSchedule.schedule.scheduleDate : '')
    || action.expectedDate
    || firstPaymentOccurrenceOnOrAfter({
      scheduleType: parsedSchedule.schedule.scheduleType,
      scheduleDate: datedSchedule ? parsedSchedule.schedule.scheduleDate : '',
      recurrence: parsedSchedule.schedule.recurrence,
      expectedDate: '',
      archived: false,
    })
    || todayISO(),
  ).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)) return deny(state, 'Enter the expected date of payment.')
  const numbered = nextNumber(state.counters, 'paymentRequests', 'PRQ')
  const created = {
    id: uid('prq'),
    number: numbered.number,
    amount,
    kind,
    reason,
    invoiceRequired,
    invoiceApproved,
    invoiceStageId: stage && (invoiceApproved || uploadInvoice) ? stage.id : '',
    invoiceStageLabel: stage && (invoiceApproved || uploadInvoice) ? stage.label : '',
    supplierId: supplier?.id || '',
    vendorName,
    bankName: resolvedBankName,
    accountName: resolvedAccountName,
    accountNumber: resolvedAccountNumber,
    bankCode: resolvedBankCode,
    paymentDetails,
    expectedDate,
    note: '',
    status: 'pending',
    returnNote: '',
    archived: false,
    archivedAt: null,
    archivedBy: null,
    scheduleType: parsedSchedule.schedule.scheduleType,
    scheduleDate: parsedSchedule.schedule.scheduleType === 'recurrent' ? '' : parsedSchedule.schedule.scheduleDate,
    scheduleId: '',
    paymentId: '',
    seriesId: '',
    recurrenceStopped: false,
    paymentStopped: false,
    paymentDeleted: false,
    paymentDeletedBy: null,
    paymentDeletedAt: null,
    receiptName: '',
    receiptFileId: '',
    receiptType: '',
    recurrence: parsedSchedule.schedule.recurrence,
    createdBy: user.id,
    createdAt: nowIso(),
    statusBy: user.id,
    statusAt: nowIso(),
    addedAfterClose: requestIsClosed(request),
    fromPaymentRequestId: addingSchedule ? source.id : '',
  }
  if (addingSchedule) {
    const seriesId = paymentSeriesId(source)
    const scheduledItem = {
      ...created,
      status: 'scheduled',
      seriesId,
      scheduleDate: created.scheduleType === 'recurrent'
        ? firstPaymentOccurrenceOnOrAfter({ ...created, archived: false, scheduleDate: '' })
        : created.scheduleDate,
      recurrenceStopped: paymentIsStopped(source),
      paymentStopped: paymentIsStopped(source),
    }
    const records = requestPaymentRecords({ ...state, counters: numbered.counters }, workingRequest, scheduledItem, user.id)
    const nextRequest = addHistory({
      ...workingRequest,
      paymentRequests: [records.paymentRequest, ...paymentRequestsOf(workingRequest)],
    }, user.id, 'Another schedule added', `${records.paymentRequest.number} · ${records.payment.number}`)
    let nextState = {
      ...state,
      counters: records.counters,
      suppliers,
      requests: mapById(state.requests, request.id, () => nextRequest),
      projects: workingProject ? mapById(state.projects, workingProject.id, () => workingProject) : state.projects,
      schedules: [records.schedule, ...(state.schedules || [])],
      payments: [records.payment, ...(state.payments || [])],
    }
    if (createVendor && supplier) nextState = audit(nextState, 'Vendor added', 'supplier', supplier.id, supplier.name)
    nextState = notify(nextState, [request.requesterId].filter(Boolean), {
      title: `${records.paymentRequest.number} Is Scheduled`,
      body: `${request.number} has another scheduled payment.`,
      href: `#/requests/${request.id}`,
    })
    return flash(
      audit(nextState, 'Another schedule added', 'request', request.id, records.paymentRequest.number),
      'good',
      `${records.paymentRequest.number} is scheduled.`,
    )
  }
  const nextRequest = addHistory({
    ...workingRequest,
    paymentRequests: [created, ...paymentRequestsOf(workingRequest)],
  }, user.id, 'Payment request made', `${created.number} · ${paymentRequestKindLabel(kind)} · ${reason}`)
  let nextState = {
    ...state,
    counters: numbered.counters,
    suppliers,
    requests: mapById(state.requests, request.id, () => nextRequest),
    projects: workingProject ? mapById(state.projects, workingProject.id, () => workingProject) : state.projects,
  }
  if (paymentRequestReadyForAccounts(nextRequest, created)) {
    nextState = notify(nextState, financeIds(state), {
      title: `${created.number} Waiting on Accounts`,
      body: `${request.number}: ${reason}`,
      href: `#/requests/${request.id}`,
    })
  }
  if (uploadInvoice && created.invoiceStageId) {
    const approverId = documentStepsFor(nextRequest).find((step) => step.id === created.invoiceStageId)?.approverId
    if (approverId) {
      nextState = notify(nextState, [approverId], {
        title: `${request.number} Documents Assigned to You`,
        body: `Accept or reject each document on ${created.invoiceStageLabel}, then approve or disapprove the stage.`,
        href: `#/requests/${request.id}`,
      })
    }
  }
  if (createVendor && supplier) nextState = audit(nextState, 'Vendor added', 'supplier', supplier.id, supplier.name)
  const ready = paymentRequestReadyForAccounts(nextRequest, created)
  return flash(
    audit(nextState, 'Payment request made', 'request', request.id, created.number),
    'good',
    ready ? `${created.number} is pending.` : `${created.number} is waiting for invoice approval.`,
  )
}

function deletePaymentRequest(state, { requestId, paymentRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canDeletePaymentRequest(user, request, paymentRequest)) {
    return deny(state, paymentRequest.status === 'pending' ? 'Only the creator or the site admin can delete a pending payment request.' : 'A payment request can be deleted only while it is pending.')
  }
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before deleting a payment request.')
  const nextRequest = addHistory({
    ...request,
    paymentRequests: paymentRequestsOf(request).filter((item) => item.id !== paymentRequest.id),
  }, user.id, 'Payment request deleted', paymentRequest.number)
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Payment request deleted', 'request', request.id, paymentRequest.number),
    'good',
    `${paymentRequest.number} deleted.`,
  )
}

function replacePaymentRequest(request, paymentRequestId, nextItem) {
  return {
    ...request,
    paymentRequests: paymentRequestsOf(request).map((item) => item.id === paymentRequestId ? nextItem : item),
  }
}

function requestPaymentRecords(state, request, paymentRequest, userId) {
  const scheduleNumber = nextNumber(state.counters, 'schedules', 'PS')
  const paymentNumber = nextNumber(scheduleNumber.counters, 'payments', 'PAY')
  const date = paymentRequestScheduleDate(paymentRequest)
  const receiver = paymentReceiverDetails(paymentRequest)
  const schedule = {
    id: uid('sch'),
    number: scheduleNumber.number,
    kind: 'payment-request',
    paymentRequestId: paymentRequest.id,
    requestId: request.id,
    from: date,
    to: date,
    date,
    scheduleType: paymentRequest.scheduleType,
    scheduleTypeLabel: paymentScheduleTypeLabel(paymentRequest),
    recurrence: paymentRequest.recurrence || { frequency: '', weekdays: [], monthDays: [] },
    vendorName: paymentRequest.vendorName,
    receiverDetails: receiver,
    amount: Number(paymentRequest.amount) || 0,
    createdBy: userId,
    createdAt: nowIso(),
    status: 'authorised',
    comment: '',
    decidedBy: userId,
    decidedAt: nowIso(),
    approval: null,
    lines: [],
  }
  const payment = {
    id: uid('pay'),
    number: paymentNumber.number,
    scheduleId: schedule.id,
    invoiceId: '',
    paymentRequestId: paymentRequest.id,
    requestId: request.id,
    supplierId: paymentRequest.supplierId || '',
    projectId: request.projectId,
    department: request.department,
    vendorName: paymentRequest.vendorName,
    receiverDetails: receiver,
    scheduleType: paymentRequest.scheduleType,
    scheduleDate: date,
    amountDue: Number(paymentRequest.amount) || 0,
    approvedAmount: Number(paymentRequest.amount) || 0,
    status: paymentRequest.paymentDeleted ? 'deleted' : paymentRequest.status === 'disbursed' ? 'confirmed' : paymentRequest.status === 'processing' ? 'paying' : 'authorised',
    deleted: Boolean(paymentRequest.paymentDeleted),
    disbursements: [],
    notifications: [],
    createdAt: nowIso(),
  }
  return {
    counters: paymentNumber.counters,
    schedule,
    payment,
    paymentRequest: { ...paymentRequest, scheduleId: schedule.id, paymentId: payment.id },
  }
}

function replicateRecurrentPayment(state, paymentRequest, userId) {
  if (!paymentRequest || paymentRequest.scheduleType !== 'recurrent' || paymentIsStopped(paymentRequest) || paymentRequest.archived || paymentIsDeleted(paymentRequest)) {
    return state
  }
  const request = (state.requests || []).find((item) => item.id === paymentRequest.requestId)
    || (state.requests || []).find((row) => paymentRequestsOf(row).some((item) => item.id === paymentRequest.id))
  if (!request) return state
  const seriesId = paymentSeriesId(paymentRequest)
  const series = seriesPaymentRequests(request, paymentRequest)
    .filter((item) => !item.archived && !paymentIsDeleted(item) && ['scheduled', 'processing', 'disbursed'].includes(item.status))
  if (!series.length || series.some((item) => paymentIsStopped(item))) return state
  const latestDate = paymentRequest.scheduleDate || paymentRequestScheduleDate(paymentRequest)
  const nextDate = nextPaymentOccurrenceAfter(paymentRequest, latestDate)
  if (!latestDate || !nextDate) return state
  if (series.some((item) => item.scheduleDate === nextDate)) return state
  const numbered = nextNumber(state.counters, 'paymentRequests', 'PRQ')
  const spawned = {
    ...paymentRequest,
    id: uid('prq'),
    number: numbered.number,
    seriesId,
    scheduleDate: nextDate,
    status: 'scheduled',
    scheduleId: '',
    paymentId: '',
    receiptName: '',
    receiptFileId: '',
    receiptType: '',
    paymentDeleted: false,
    paymentDeletedBy: null,
    paymentDeletedAt: null,
    createdAt: nowIso(),
    statusAt: nowIso(),
    statusBy: userId,
  }
  const created = requestPaymentRecords({ ...state, counters: numbered.counters }, request, spawned, userId)
  const afterClose = requestIsClosed(request)
  const nextRequest = addHistory({
    ...request,
    paymentRequests: [{ ...created.paymentRequest, addedAfterClose: afterClose }, ...paymentRequestsOf(request)],
  }, userId, afterClose ? 'Recurrent payment instance created after close' : 'Recurrent payment instance created', `${created.paymentRequest.number} · ${nextDate}`)
  return {
    ...state,
    counters: created.counters,
    schedules: [created.schedule, ...(state.schedules || [])],
    payments: [created.payment, ...(state.payments || [])],
    requests: mapById(state.requests, request.id, () => nextRequest),
  }
}

export { ensureApprovedCosts, ensureDocumentFlows, ensureRequestComments, ensureRequestOfficers }

export function ensurePaymentProgress(state) {
  if (!state?.requests) return state
  let changed = false
  const requests = state.requests.map((request) => {
    const next = applyPaymentProgress(state, request, request.requesterId)
    if (next !== request) changed = true
    return next
  })
  return changed ? { ...state, requests } : state
}

export function ensureRecurrentPaymentInstances(state) {
  const today = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  let counters = state.counters || {}
  let schedules = [...(state.schedules || [])]
  let payments = [...(state.payments || [])]
  let changed = false
  const requests = (state.requests || []).map((request) => {
    let nextRequest = request
    const items = paymentRequestsOf(nextRequest)
    const seriesIds = [...new Set(items.filter((item) => item.scheduleType === 'recurrent').map((item) => paymentSeriesId(item)))]
    for (const seriesId of seriesIds) {
      let guard = 0
      while (guard < 60) {
        guard += 1
        const series = seriesPaymentRequests(nextRequest, { id: seriesId, seriesId })
          .filter((item) => !item.archived && !paymentIsDeleted(item) && ['scheduled', 'processing', 'disbursed'].includes(item.status))
        if (!series.length) break
        const latest = series[series.length - 1]
        if (paymentIsStopped(latest) || series.some((item) => paymentIsStopped(item))) break
        let latestDate = latest.scheduleDate || firstPaymentOccurrenceOnOrAfter(latest, todayIso)
        if (!latest.scheduleDate && latestDate) {
          nextRequest = replacePaymentRequest(nextRequest, latest.id, { ...latest, scheduleDate: latestDate, seriesId: latest.seriesId || seriesId })
          const payment = payments.find((row) => row.id === latest.paymentId || row.paymentRequestId === latest.id)
          if (payment) payments = payments.map((row) => row.id === payment.id ? { ...row, scheduleDate: latestDate } : row)
          const schedule = schedules.find((row) => row.id === latest.scheduleId || row.paymentRequestId === latest.id)
          if (schedule) schedules = schedules.map((row) => row.id === schedule.id ? { ...row, date: latestDate, from: latestDate, to: latestDate } : row)
          changed = true
        }
        if (!latestDate || latestDate > todayIso) break
        const nextDate = nextPaymentOccurrenceAfter(latest, latestDate)
        if (!nextDate) break
        if (series.some((item) => item.scheduleDate === nextDate)) break
        const numbered = nextNumber(counters, 'paymentRequests', 'PRQ')
        counters = numbered.counters
        const spawned = {
          ...latest,
          id: uid('prq'),
          number: numbered.number,
          seriesId,
          scheduleDate: nextDate,
          status: 'scheduled',
          scheduleId: '',
          paymentId: '',
          receiptName: '',
          receiptFileId: '',
          receiptType: '',
          paymentDeleted: false,
          paymentDeletedBy: null,
          paymentDeletedAt: null,
          createdAt: new Date().toISOString(),
          statusAt: new Date().toISOString(),
        }
        const created = requestPaymentRecords({ ...state, counters }, nextRequest, spawned, latest.statusBy || nextRequest.requesterId)
        counters = created.counters
        schedules = [created.schedule, ...schedules]
        payments = [created.payment, ...payments]
        const afterClose = requestIsClosed(nextRequest)
        nextRequest = {
          ...nextRequest,
          paymentRequests: [{ ...created.paymentRequest, addedAfterClose: afterClose }, ...paymentRequestsOf(nextRequest)],
        }
        nextRequest = addHistory(
          nextRequest,
          latest.statusBy || nextRequest.requesterId,
          afterClose ? 'Recurrent payment instance created after close' : 'Recurrent payment instance created',
          `${created.paymentRequest.number} · ${nextDate}`,
        )
        changed = true
      }
    }
    return nextRequest
  })
  if (!changed) return state
  return { ...state, counters, schedules, payments, requests }
}

export function ensureScheduledRequestPayments(state) {
  let counters = state.counters || {}
  let schedules = [...(state.schedules || [])]
  let payments = [...(state.payments || [])]
  let changed = false
  const requests = (state.requests || []).map((request) => {
    let nextRequest = request
    for (const item of paymentRequestsOf(request)) {
      if (!['scheduled', 'processing', 'disbursed'].includes(item.status) || item.archived || paymentIsDeleted(item)) continue
      const existingPayment = payments.find((payment) => payment.paymentRequestId === item.id || payment.id === item.paymentId)
      const existingSchedule = schedules.find((schedule) => schedule.paymentRequestId === item.id || schedule.id === item.scheduleId)
      if (existingPayment && existingSchedule) {
        if (item.paymentId !== existingPayment.id || item.scheduleId !== existingSchedule.id) {
          nextRequest = replacePaymentRequest(nextRequest, item.id, { ...item, paymentId: existingPayment.id, scheduleId: existingSchedule.id })
          changed = true
        }
        continue
      }
      const created = requestPaymentRecords({ ...state, counters }, request, item, item.statusBy || request.requesterId)
      counters = created.counters
      if (!existingSchedule) schedules = [created.schedule, ...schedules]
      if (!existingPayment) payments = [created.payment, ...payments]
      nextRequest = replacePaymentRequest(nextRequest, item.id, {
        ...item,
        scheduleId: existingSchedule?.id || created.schedule.id,
        paymentId: existingPayment?.id || created.payment.id,
      })
      changed = true
    }
    return nextRequest
  })
  if (!changed) return state
  return { ...state, counters, schedules, payments, requests }
}

function schedulePaymentRequest(state, action) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === action.requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before scheduling a payment request.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === action.paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canSchedulePaymentRequest(user, request, paymentRequest)) return deny(state, 'Accounts schedules a pending payment request.')
  const missing = paymentScheduleMissingMessage(paymentRequest)
  if (missing) return deny(state, missing)
  const parsed = parsePaymentSchedule(storedPaymentSchedulePayload(paymentRequest))
  if (parsed.error) return deny(state, parsed.error)
  const scheduledItem = {
    ...paymentRequest,
    status: 'scheduled',
    returnNote: '',
    archived: false,
    scheduleType: parsed.schedule.scheduleType,
    scheduleDate: parsed.schedule.scheduleType === 'recurrent'
      ? firstPaymentOccurrenceOnOrAfter({ ...paymentRequest, scheduleType: 'recurrent', recurrence: parsed.schedule.recurrence, archived: false })
      : parsed.schedule.scheduleDate,
    seriesId: paymentRequest.id,
    recurrenceStopped: false,
    paymentStopped: false,
    recurrence: parsed.schedule.recurrence,
    statusBy: user.id,
    statusAt: nowIso(),
  }
  const created = requestPaymentRecords(state, request, scheduledItem, user.id)
  const nextRequest = addHistory(
    replacePaymentRequest(request, paymentRequest.id, created.paymentRequest),
    user.id,
    'Payment request confirmed',
    `${paymentRequest.number} · ${created.payment.number}`,
  )
  let nextState = {
    ...state,
    counters: created.counters,
    requests: mapById(state.requests, request.id, () => nextRequest),
    schedules: [created.schedule, ...(state.schedules || [])],
    payments: [created.payment, ...(state.payments || [])],
  }
  nextState = notify(nextState, [request.requesterId, paymentRequest.createdBy].filter(Boolean), {
    title: `${paymentRequest.number} Is Confirmed`,
    body: `${request.number} payment request is confirmed. The scheduled instance is on Scheduled payments.`,
    href: `#/payment-requests/${paymentRequest.id}?tab=confirmed`,
  })
  return flash(audit(nextState, 'Payment request confirmed', 'request', request.id, paymentRequest.number), 'good', `${paymentRequest.number} is confirmed.`, `#/payment-requests/confirmed`)
}

function setPaymentRequestStatus(state, { requestId, paymentRequestId, status, note }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before updating a payment request.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  const nextStatus = String(status || '')
  if (nextStatus !== 'returned') return deny(state, 'Schedule a pending payment request, or return it with a reason.')
  if (!canReturnPaymentRequestRecord(user, request, paymentRequest)) return deny(state, 'Accounts returns a pending payment request.')
  const reason = String(note || '').trim()
  if (reason.length < 3) return deny(state, 'Say why the payment request is returned.')
  const nextItem = {
    ...paymentRequest,
    status: 'returned',
    returnNote: reason,
    statusBy: user.id,
    statusAt: nowIso(),
  }
  const nextRequest = addHistory(
    replacePaymentRequest(request, paymentRequest.id, nextItem),
    user.id,
    'Payment request returned',
    `${paymentRequest.number} · ${reason}`,
  )
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notify(nextState, [request.requesterId, paymentRequest.createdBy].filter(Boolean), {
    title: `${paymentRequest.number} Is Returned`,
    body: reason,
    href: `#/requests/${request.id}`,
  })
  return flash(audit(nextState, 'Payment request returned', 'request', request.id, paymentRequest.number), 'good', `${paymentRequest.number} is returned.`)
}

function archivePaymentRequest(state, { requestId, paymentRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before archiving a payment request.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canManageReturnedPaymentRequest(user, request, paymentRequest)) return deny(state, 'The creator can archive a returned payment request.')
  const nextItem = {
    ...paymentRequest,
    archived: true,
    archivedAt: nowIso(),
    archivedBy: user.id,
  }
  const nextRequest = addHistory(
    replacePaymentRequest(request, paymentRequest.id, nextItem),
    user.id,
    'Payment request archived',
    paymentRequest.number,
  )
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Payment request archived', 'request', request.id, paymentRequest.number),
    'good',
    `${paymentRequest.number} archived.`,
  )
}

function resendPaymentRequest(state, { requestId, paymentRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before resending a payment request.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canManageReturnedPaymentRequest(user, request, paymentRequest)) return deny(state, 'The creator can resend a returned payment request.')
  const nextItem = {
    ...paymentRequest,
    status: 'pending',
    returnNote: '',
    archived: false,
    archivedAt: null,
    archivedBy: null,
    scheduleType: paymentRequest.scheduleType || '',
    scheduleDate: paymentRequest.scheduleDate || '',
    scheduleId: '',
    paymentId: '',
    seriesId: '',
    recurrenceStopped: false,
    paymentStopped: false,
    recurrence: paymentRequest.recurrence || { frequency: '', weekdays: [], monthDays: [] },
    statusBy: user.id,
    statusAt: nowIso(),
  }
  const nextRequest = addHistory(
    replacePaymentRequest(request, paymentRequest.id, nextItem),
    user.id,
    'Payment request resent',
    paymentRequest.number,
  )
  let nextState = { ...state, requests: mapById(state.requests, request.id, () => nextRequest) }
  nextState = notify(nextState, financeIds(state), {
    title: `${paymentRequest.number} Waiting on Accounts`,
    body: `${request.number}: ${paymentRequest.reason}`,
    href: `#/requests/${request.id}`,
  })
  return flash(audit(nextState, 'Payment request resent', 'request', request.id, paymentRequest.number), 'good', `${paymentRequest.number} is pending again.`)
}

function findPaymentRequest(state, paymentRequestId) {
  for (const request of state.requests || []) {
    const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
    if (paymentRequest) return { request, paymentRequest }
  }
  return { request: null, paymentRequest: null }
}

function markPaymentsPaying(state, { paymentIds }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_confirm_payment') && user?.role !== 'admin' && user?.role !== 'finance') {
    return deny(state, 'Accounts exports selected payments for processing.')
  }
  const ids = [...new Set((Array.isArray(paymentIds) ? paymentIds : []).map((id) => String(id || '').trim()).filter(Boolean))]
  if (!ids.length) return deny(state, 'Select the payments to export.')
  for (const paymentId of ids) {
    const payment = state.payments.find((item) => item.id === paymentId)
    if (!payment) return deny(state, 'Payment not found.')
    if (payment.deleted || payment.status === 'deleted') return deny(state, `${payment.number} was deleted.`)
    if (payment.status !== 'authorised' && payment.status !== 'paying') return deny(state, `${payment.number} is not waiting on Scheduled payments.`)
    if (payment.paymentRequestId) {
      const found = findPaymentRequest(state, payment.paymentRequestId)
      if (found.request && requestPaymentsLocked(state, found.request)) return deny(state, 'This request is flagged. Unflag it before paying.')
      if (found.paymentRequest && paymentIsStopped(found.paymentRequest)) return deny(state, `${found.paymentRequest.number} is stopped. Resume it before processing.`)
    }
  }
  let nextState = state
  const marked = []
  for (const paymentId of ids) {
    const payment = nextState.payments.find((item) => item.id === paymentId)
    if (payment.status === 'paying') {
      marked.push(payment)
      continue
    }
    const nextPayment = { ...payment, status: 'paying', payingAt: nowIso(), payingBy: user.id }
    nextState = { ...nextState, payments: mapById(nextState.payments, payment.id, () => nextPayment) }
    if (payment.paymentRequestId) {
      const found = findPaymentRequest(nextState, payment.paymentRequestId)
      if (found.request && found.paymentRequest) {
        const nextItem = {
          ...found.paymentRequest,
          status: 'processing',
          statusBy: user.id,
          statusAt: nowIso(),
        }
        const nextRequest = addHistory(
          replacePaymentRequest(found.request, found.paymentRequest.id, nextItem),
          user.id,
          'Payment request processing',
          `${found.paymentRequest.number} · ${payment.number}`,
        )
        nextState = { ...nextState, requests: mapById(nextState.requests, found.request.id, () => nextRequest) }
      }
    }
    marked.push(nextPayment)
  }
  return flash(
    audit(nextState, 'Payments exported for processing', 'payment', marked[0]?.id, marked.map((item) => item.number).join(', ')),
    'good',
    `${marked.length} payment${marked.length === 1 ? '' : 's'} moved to Processing.`,
  )
}

function markPaymentsPaid(state, { paymentIds, from }) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_confirm_payment') && user?.role !== 'admin' && user?.role !== 'finance') {
    return deny(state, 'Accounts marks selected payments as Paid.')
  }
  const ids = [...new Set((Array.isArray(paymentIds) ? paymentIds : []).map((id) => String(id || '').trim()).filter(Boolean))]
  if (!ids.length) return deny(state, from === 'processing' ? 'Select the processing payments to mark Paid.' : 'Select the payments to pay now.')
  const expectedPaymentStatus = from === 'processing' ? 'paying' : 'authorised'
  const expectedRequestStatus = from === 'processing' ? 'processing' : 'scheduled'
  for (const paymentId of ids) {
    const payment = state.payments.find((item) => item.id === paymentId)
    if (!payment) return deny(state, 'Payment not found.')
    if (payment.deleted || payment.status === 'deleted') return deny(state, `${payment.number} was deleted.`)
    if (payment.status !== expectedPaymentStatus) {
      return deny(state, from === 'processing' ? `${payment.number} is not in Processing.` : `${payment.number} is not waiting on Scheduled payments.`)
    }
    if (payment.paymentRequestId) {
      const found = findPaymentRequest(state, payment.paymentRequestId)
      if (!found.request || !found.paymentRequest) return deny(state, 'Payment request not found.')
      if (requestPaymentsLocked(state, found.request)) return deny(state, 'This request is flagged. Unflag it before paying.')
      if (found.paymentRequest.status !== expectedRequestStatus) {
        return deny(state, from === 'processing' ? `${found.paymentRequest.number} is not in Processing.` : `${found.paymentRequest.number} is not scheduled.`)
      }
      if (paymentIsStopped(found.paymentRequest)) return deny(state, `${found.paymentRequest.number} is stopped. Resume it before paying.`)
      if (!canPayPaymentRequest(user, found.request, found.paymentRequest)) {
        return deny(state, 'Accounts pays a scheduled or processing payment request.')
      }
    }
  }
  let nextState = state
  const paid = []
  for (const paymentId of ids) {
    const payment = nextState.payments.find((item) => item.id === paymentId)
    const remaining = Number(payment.approvedAmount) - disbursed(payment)
    const amount = remaining > 0 ? remaining : Number(payment.approvedAmount) || 0
    const entry = {
      id: uid('dis'),
      date: todayISO(),
      reference: from === 'processing' ? 'Paid' : 'Pay now',
      amount,
      receiptName: '',
      fileId: '',
      type: '',
      recordedBy: user.id,
      at: nowIso(),
    }
    const nextPayment = {
      ...payment,
      disbursements: [...(payment.disbursements || []), entry],
      status: 'confirmed',
    }
    nextState = { ...nextState, payments: mapById(nextState.payments, payment.id, () => nextPayment) }
    if (payment.paymentRequestId) {
      const found = findPaymentRequest(nextState, payment.paymentRequestId)
      if (found.request && found.paymentRequest) {
        const nextItem = {
          ...found.paymentRequest,
          status: 'disbursed',
          statusBy: user.id,
          statusAt: nowIso(),
        }
        let nextRequest = addHistory(
          replacePaymentRequest(found.request, found.paymentRequest.id, nextItem),
          user.id,
          'Payment request paid',
          `${found.paymentRequest.number} · ${payment.number}`,
        )
        nextRequest = applyPaymentProgress(nextState, nextRequest, user.id)
        nextState = { ...nextState, requests: mapById(nextState.requests, found.request.id, () => nextRequest) }
        nextState = replicateRecurrentPayment(nextState, nextItem, user.id)
      }
    }
    const schedule = nextState.schedules.find((item) => item.id === payment.scheduleId)
    if (schedule) {
      const related = nextState.payments.filter((item) => item.scheduleId === schedule.id)
      if (related.length && related.every((item) => item.status === 'confirmed')) {
        nextState = { ...nextState, schedules: mapById(nextState.schedules, schedule.id, () => ({ ...schedule, status: 'completed' })) }
      }
    }
    paid.push(nextPayment)
  }
  return flash(
    audit(nextState, 'Payments marked Paid', 'payment', paid[0]?.id, paid.map((item) => item.number).join(', ')),
    'good',
    `${paid.length} payment${paid.length === 1 ? '' : 's'} marked Paid.`,
  )
}

function declineScheduledPayments(state, { paymentIds, note }) {
  const user = actor(state)
  const ids = [...new Set((Array.isArray(paymentIds) ? paymentIds : []).map((id) => String(id || '').trim()).filter(Boolean))]
  const reason = String(note || '').trim()
  if (!ids.length) return deny(state, 'Select the payments to decline.')
  if (reason.length < 3) return deny(state, 'Say why the payment is declined.')
  for (const paymentId of ids) {
    const payment = state.payments.find((item) => item.id === paymentId)
    if (!payment) return deny(state, 'Payment not found.')
    if (payment.deleted || payment.status === 'deleted') return deny(state, `${payment.number} was deleted.`)
    if (payment.status !== 'authorised') return deny(state, `${payment.number} is not waiting on Scheduled payments.`)
    if (!payment.paymentRequestId) return deny(state, `${payment.number} cannot be declined here.`)
    const found = findPaymentRequest(state, payment.paymentRequestId)
    if (!found.request || !found.paymentRequest) return deny(state, 'Payment request not found.')
    if (requestPaymentsLocked(state, found.request)) return deny(state, 'This request is flagged. Unflag it before declining a payment.')
    if (!canDeclineScheduledPayment(user, found.request, found.paymentRequest)) return deny(state, 'Accounts declines a scheduled payment.')
  }
  let nextState = state
  const declined = []
  for (const paymentId of ids) {
    const payment = nextState.payments.find((item) => item.id === paymentId)
    const found = findPaymentRequest(nextState, payment.paymentRequestId)
    const nextPayment = { ...payment, status: 'deleted', deleted: true, deletedBy: user.id, deletedAt: nowIso() }
    nextState = { ...nextState, payments: mapById(nextState.payments, payment.id, () => nextPayment) }
    if (payment.scheduleId) {
      const schedule = nextState.schedules.find((item) => item.id === payment.scheduleId)
      if (schedule) nextState = { ...nextState, schedules: mapById(nextState.schedules, schedule.id, () => ({ ...schedule, status: 'rejected' })) }
    }
    const nextItem = {
      ...found.paymentRequest,
      status: 'declined',
      returnNote: reason,
      statusBy: user.id,
      statusAt: nowIso(),
    }
    const nextRequest = addHistory(
      replacePaymentRequest(found.request, found.paymentRequest.id, nextItem),
      user.id,
      'Payment declined',
      `${found.paymentRequest.number} · ${reason}`,
    )
    nextState = { ...nextState, requests: mapById(nextState.requests, found.request.id, () => nextRequest) }
    nextState = notify(nextState, [found.request.requesterId, found.paymentRequest.createdBy].filter(Boolean), {
      title: `${found.paymentRequest.number} Is Declined`,
      body: reason,
      href: `#/requests/${found.request.id}`,
    })
    declined.push(found.paymentRequest)
  }
  return flash(
    audit(nextState, 'Payments declined', 'payment', ids[0], declined.map((item) => item.number).join(', ')),
    'good',
    `${declined.length} payment${declined.length === 1 ? '' : 's'} declined.`,
  )
}

function stopConfirmedPayment(state, { requestId, paymentRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before stopping a payment.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canStopConfirmedPayment(user, request, paymentRequest)) {
    return deny(state, 'Accounts stops a confirmed payment.')
  }
  const seriesId = paymentSeriesId(paymentRequest)
  const nextRequest = addHistory({
    ...request,
    paymentRequests: paymentRequestsOf(request).map((item) => (
      paymentSeriesId(item) === seriesId ? { ...item, recurrenceStopped: true, paymentStopped: true } : item
    )),
  }, user.id, 'Payment stopped', paymentRequest.number)
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Payment stopped', 'request', request.id, paymentRequest.number),
    'good',
    `${paymentRequest.number} is stopped.`,
  )
}

function resumeConfirmedPayment(state, { requestId, paymentRequestId }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestPaymentsLocked(state, request)) return deny(state, 'This request is flagged. Unflag it before resuming a payment.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canResumeConfirmedPayment(user, request, paymentRequest)) {
    return deny(state, 'Accounts resumes a stopped payment.')
  }
  const seriesId = paymentSeriesId(paymentRequest)
  const nextRequest = addHistory({
    ...request,
    paymentRequests: paymentRequestsOf(request).map((item) => (
      paymentSeriesId(item) === seriesId ? { ...item, recurrenceStopped: false, paymentStopped: false } : item
    )),
  }, user.id, 'Payment resumed', paymentRequest.number)
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Payment resumed', 'request', request.id, paymentRequest.number),
    'good',
    `${paymentRequest.number} is resumed.`,
  )
}

function changePaymentSchedule(state, action) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === action.requestId)
  if (!request) return deny(state, 'Request not found.')
  const paymentRequest = paymentRequestsOf(request).find((item) => item.id === action.paymentRequestId)
  if (!paymentRequest) return deny(state, 'Payment request not found.')
  if (!canChangePaymentSchedule(user, request, paymentRequest)) return deny(state, 'Accounts changes the schedule of a scheduled payment.')
  const current = currentSeriesInstance(request, paymentRequest)
  if (current.status !== 'scheduled') return deny(state, 'Change the schedule while the payment is still scheduled.')
  const parsed = parsePaymentSchedule(action)
  if (parsed.error) return deny(state, parsed.error)
  const seriesId = paymentSeriesId(paymentRequest)
  const todayIso = todayISO()
  const nextDate = parsed.schedule.scheduleType === 'recurrent'
    ? firstPaymentOccurrenceOnOrAfter({ ...current, scheduleType: 'recurrent', recurrence: parsed.schedule.recurrence, archived: false, scheduleDate: '' }, todayIso)
    : parsed.schedule.scheduleDate
  let payments = state.payments
  let schedules = state.schedules
  const nextItems = paymentRequestsOf(request).map((item) => {
    if (paymentSeriesId(item) !== seriesId) return item
    if (parsed.schedule.scheduleType !== 'recurrent' && item.id !== current.id && item.status === 'scheduled') {
      return { ...item, archived: true, recurrenceStopped: true, paymentStopped: true, archivedAt: nowIso(), archivedBy: user.id }
    }
    const appliesToCurrent = item.id === current.id && item.status === 'scheduled'
    const nextItem = {
      ...item,
      scheduleType: parsed.schedule.scheduleType,
      recurrence: parsed.schedule.recurrence,
      recurrenceStopped: paymentIsStopped(item),
      paymentStopped: paymentIsStopped(item),
      scheduleDate: appliesToCurrent ? nextDate : item.scheduleDate,
    }
    if (appliesToCurrent) {
      payments = payments.map((payment) => (
        payment.id === item.paymentId || payment.paymentRequestId === item.id
          ? { ...payment, scheduleDate: nextDate, scheduleType: parsed.schedule.scheduleType }
          : payment
      ))
      schedules = schedules.map((schedule) => (
        schedule.id === item.scheduleId || schedule.paymentRequestId === item.id
          ? { ...schedule, date: nextDate, from: nextDate, to: nextDate, scheduleType: parsed.schedule.scheduleType, recurrence: parsed.schedule.recurrence }
          : schedule
      ))
    }
    return nextItem
  })
  const nextRequest = addHistory({ ...request, paymentRequests: nextItems }, user.id, 'Payment schedule changed', `${paymentRequest.number} · ${nextDate}`)
  return flash(
    audit({ ...state, payments, schedules, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Payment schedule changed', 'request', request.id, paymentRequest.number),
    'good',
    `${paymentRequest.number} schedule updated.`,
  )
}

function deletePayment(state, { paymentId, requestId, paymentRequestId }) {
  const user = actor(state)
  if (!canDeletePayment(user)) return deny(state, 'Only the MD or the site admin can delete a payment.')
  const payment = (state.payments || []).find((item) => item.id === paymentId)
    || (state.payments || []).find((item) => item.paymentRequestId === paymentRequestId)
  if (!payment) return deny(state, 'Payment not found.')
  if (payment.deleted || payment.status === 'deleted') return deny(state, 'This payment is already deleted.')
  const found = findPaymentRequest(state, payment.paymentRequestId || paymentRequestId)
  const request = found.request || state.requests.find((item) => item.id === (requestId || payment.requestId))
  if (!request) return deny(state, 'Request not found.')
  const paymentRequest = found.paymentRequest
  const nextPayment = { ...payment, status: 'deleted', deleted: true, deletedBy: user.id, deletedAt: nowIso() }
  let nextState = { ...state, payments: mapById(state.payments, payment.id, () => nextPayment) }
  if (paymentRequest) {
    const nextItem = {
      ...paymentRequest,
      paymentDeleted: true,
      paymentDeletedBy: user.id,
      paymentDeletedAt: nowIso(),
    }
    const nextRequest = addHistory(
      replacePaymentRequest(request, paymentRequest.id, nextItem),
      user.id,
      'Payment deleted',
      `${payment.number} · Payment deleted by ${user.name}`,
    )
    nextState = { ...nextState, requests: mapById(nextState.requests, request.id, () => nextRequest) }
  } else {
    nextState = {
      ...nextState,
      requests: mapById(nextState.requests, request.id, () => addHistory(request, user.id, 'Payment deleted', `${payment.number} · Payment deleted by ${user.name}`)),
    }
  }
  return flash(
    audit(nextState, 'Payment deleted', 'payment', payment.id, `${payment.number} deleted by ${user.name}`),
    'good',
    `Payment deleted by ${user.name}.`,
  )
}

function setOperationalStatus(state, { requestId, status, note }) {
  const user = actor(state)
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return deny(state, 'Request not found.')
  if (requestActionsLocked(state, request)) return deny(state, requestIsClosed(request) ? 'This request is closed.' : 'This request is flagged. Unflag it before changing the status.')
  const nextStatus = String(status || '')
  if (nextStatus === 'paid_completed') {
    if (!canMarkPaidCompleted(user)) return deny(state, 'Accounts records a request as paid and completed.')
  } else if (JOB_STATUSES.includes(nextStatus)) {
    if (!canSetJobStatus(user, request)) return deny(state, 'Only the OIC can set the job status.')
  } else {
    return deny(state, 'Choose a job status.')
  }
  if (!request.operationalStatus) return deny(state, 'Review activity has to start before this status can be set.')
  if (request.operationalStatus === 'paid_completed' || requestIsClosed(request)) return deny(state, 'A closed request cannot change status.')
  const labels = {
    unpaid_in_progress: 'Unpaid in Progress',
    partly_paid_in_progress: 'Partly Paid in Progress',
    paid_in_progress: 'Paid in Progress',
    unpaid_done: 'Unpaid Done',
    partly_paid_done: 'Partly Paid Done',
    paid_done: 'Paid Done',
    paid_completed: 'Paid and Completed',
  }
  const nextRequest = addHistory({
    ...request,
    operationalStatus: nextStatus,
    operationalStatusAt: nowIso(),
    operationalStatusBy: user.id,
    paymentReturned: nextStatus === 'paid_completed' ? false : request.paymentReturned,
  }, user.id, `Status changed to ${labels[nextStatus]}`, String(note || '').trim())
  return flash(
    audit({ ...state, requests: mapById(state.requests, request.id, () => nextRequest) }, 'Request status changed', 'request', request.id, `${request.number}: ${labels[nextStatus]}`),
    'good',
    `${request.number} is now ${labels[nextStatus]}.`,
  )
}

function requestIdForAction(state, action) {
  if (action.requestId) return action.requestId
  if (action.request?.id) return action.request.id
  if (action.id && state.requests.some((item) => item.id === action.id)) return action.id
  if (action.documentId || action.projectId) {
    const project = state.projects.find((item) => item.id === action.projectId)
    const document = (project?.documents || []).find((item) => item.id === action.documentId)
    return document?.requestId || action.requestId || null
  }
  return null
}

function flagBlock(state, action) {
  const skip = new Set(['login', 'logout', 'clear-flash', 'read-notifications', 'read-notification', 'dismiss-item', 'flag-record', 'unflag-record', 'request-flag', 'ignore-flag-request', 'archive-flagged-request', 'request-edit', 'ignore-edit-request', 'save-user', 'save-policy', 'restore', 'reset-demo', 'delete-project', 'delete-request'])
  if (skip.has(action.type)) return null
  const requestId = requestIdForAction(state, action)
  if (!requestId) return null
  const request = state.requests.find((item) => item.id === requestId)
  if (!request) return null
  if (request.archived) return 'This request is archived.'
  if (requestIsClosed(request)) {
    const paymentWhenClosed = new Set([
      'create-payment-request',
      'delete-payment-request',
      'schedule-payment-request',
      'set-payment-request-status',
      'archive-payment-request',
      'resend-payment-request',
      'return-payment-request',
      'reopen-payment-request',
      'mark-payments-paying',
      'mark-payments-paid',
      'decline-scheduled-payments',
      'confirm-payment',
      'notify-supplier',
      'stop-recurrent-payment',
      'stop-confirmed-payment',
      'resume-confirmed-payment',
      'change-payment-schedule',
      'delete-payment',
      'review-vendor',
    ])
    if (paymentWhenClosed.has(action.type)) return null
    return 'This request is closed. It cannot be reopened.'
  }
  if (requestHasFlag(state, request)) {
    if (action.type === 'review-vendor') return null
    if (action.type === 'add-project-document') {
      const step = documentStepsFor(request).find((item) => item.id === action.category)
      if (step && stageAllowsFlaggedUpload(state, request, step)) return null
    }
    if (action.type === 'add-mobilization-receipt') {
      const project = state.projects.find((item) => item.id === action.projectId)
      const document = (project?.documents || []).find((item) => item.id === action.documentId)
      const step = documentStepsFor(request).find((item) => item.id === 'mobilization')
      if (document && step && (stageAllowsFlaggedUpload(state, request, step) || document.flagged)) return null
    }
    return 'This request is flagged. Unflag it before taking another action.'
  }
  return null
}

function restore(state, data) {
  const user = actor(state)
  if (!hasPrivilege(user, 'act_manage_users')) return deny(state, 'You do not have privilege to restore a backup.')
  if (!data || data.version !== 1 || !Array.isArray(data.users) || !Array.isArray(data.requests) || !data.policy) {
    return deny(state, 'That file is not a Hydroferric backup.')
  }
  return flash({ ...ensureUncategorizedProject(data), sessionUserId: user.id }, 'good', 'Backup restored.')
}

export function reducer(state, action) {
  state = ensurePaymentProgress(ensureRecurrentPaymentInstances(ensureApprovedCosts(ensureDocumentFlows(ensureScheduledRequestPayments(ensureUncategorizedProject(sweepClosedCommentArchive(sweepFlaggedArchive(ensureRequestComments(state)))))))))
  const blocked = flagBlock(state, action)
  if (blocked) return deny(state, blocked)
  switch (action.type) {
    case 'login':
      return login(state, action.email, action.password)
    case 'logout':
      return { ...state, sessionUserId: null, flash: null }
    case 'clear-flash':
      return state.flash ? { ...state, flash: null } : state
    case 'read-notifications':
      return {
        ...state,
        notifications: state.notifications.map((item) => (item.userId === state.sessionUserId ? { ...item, read: true } : item)),
      }
    case 'read-notification':
      return {
        ...state,
        notifications: state.notifications.map((item) => (item.id === action.id ? { ...item, read: true } : item)),
      }
    case 'dismiss-item':
      return dismissItem(state, action)
    case 'save-request':
      return saveRequest(state, action.request)
    case 'submit-request':
      return submitRequest(state, action.id)
    case 'decide-request':
      return decideRequest(state, action)
    case 'comment':
      return commentOnRequest(state, action)
    case 'add-quotation':
      return addQuotation(state, action.quotation)
    case 'recommend-quotation':
      return recommendQuotation(state, action)
    case 'decide-quotation':
      return decideQuotation(state, action)
    case 'revise-po':
      return revisePo(state, action)
    case 'decide-increase':
      return decideIncrease(state, action)
    case 'cancel-po':
      return cancelPo(state, action)
    case 'save-supplier':
      return saveSupplier(state, action.supplier)
    case 'set-vendor-status':
      return setVendorStatus(state, action)
    case 'delete-vendor':
      return deleteVendor(state, action)
    case 'review-vendor':
      return reviewVendor(state, action)
    case 'save-invoice':
      return saveInvoice(state, action.invoice)
    case 'resolve-invoice':
      return resolveInvoice(state, action)
    case 'save-verification':
      return saveVerification(state, action)
    case 'create-schedule':
      return createSchedule(state, action)
    case 'update-schedule':
      return updateSchedule(state, action)
    case 'submit-schedule':
      return submitSchedule(state, action.id)
    case 'decide-schedule':
      return decideSchedule(state, action)
    case 'confirm-payment':
      return confirmPayment(state, action)
    case 'notify-supplier':
      return notifySupplier(state, action.id)
    case 'close-request':
      return closeRequest(state, action)
    case 'save-project':
      return saveProject(state, action.project)
    case 'delete-project':
      return deleteProject(state, action)
    case 'delete-request':
      return deleteRequest(state, action)
    case 'project-update':
      return projectUpdate(state, action)
    case 'add-project-document':
      return addProjectDocument(state, action)
    case 'add-request-flow-step':
      return addRequestFlowStep(state, action)
    case 'remove-request-flow-step':
      return removeRequestFlowStep(state, action)
    case 'reorder-request-flow-step':
      return reorderRequestFlowStep(state, action)
    case 'assign-document-approver':
      return assignDocumentApprover(state, action)
    case 'approve-document':
      return approveDocument(state, action)
    case 'reject-document':
      return rejectDocument(state, action)
    case 'approve-flow-step':
      return approveFlowStep(state, action)
    case 'reject-flow-step':
      return rejectFlowStep(state, action)
    case 'delete-document':
      return deleteDocument(state, action)
    case 'set-mobilization-payment':
      return setMobilizationPayment(state, action)
    case 'add-mobilization-receipt':
      return addMobilizationReceipt(state, action)
    case 'add-request-comment':
    case 'add-document-comment':
      return addRequestComment(state, action)
    case 'resolve-request-comment':
    case 'resolve-document-comment':
      return resolveRequestComment(state, action)
    case 'hide-request-comment':
    case 'hide-document-comment':
      return hideRequestComment(state, action)
    case 'archive-request-comment':
    case 'archive-document-comment':
      return archiveRequestComment(state, action)
    case 'archive-comment-month':
      return archiveCommentMonth(state, action)
    case 'designate-stage':
      return designateStage(state, action)
    case 'sweep-flagged':
      return state
    case 'flag-record':
      return flagRecord(state, action)
    case 'unflag-record':
      return unflagRecord(state, action)
    case 'request-flag':
      return requestFlag(state, action)
    case 'ignore-flag-request':
      return ignoreFlagRequest(state, action)
    case 'request-edit':
      return requestEdit(state, action)
    case 'approve-edit-request':
      return approveEditRequest(state, action)
    case 'ignore-edit-request':
      return ignoreEditRequest(state, action)
    case 'archive-flagged-request':
      return archiveFlaggedRequest(state, action)
    case 'set-operational-status':
      return setOperationalStatus(state, action)
    case 'set-execution-date':
      return setExecutionDate(state, action)
    case 'set-approved-cost':
      return setApprovedCost(state, action)
    case 'return-payment-request':
      return returnPaymentRequest(state, action)
    case 'reopen-payment-request':
      return reopenPaymentRequest(state, action)
    case 'create-payment-request':
      return createPaymentRequest(state, action)
    case 'delete-payment-request':
      return deletePaymentRequest(state, action)
    case 'set-payment-request-status':
      return setPaymentRequestStatus(state, action)
    case 'schedule-payment-request':
      return schedulePaymentRequest(state, action)
    case 'archive-payment-request':
      return archivePaymentRequest(state, action)
    case 'resend-payment-request':
      return resendPaymentRequest(state, action)
    case 'mark-payments-paying':
      return markPaymentsPaying(state, action)
    case 'mark-payments-paid':
      return markPaymentsPaid(state, action)
    case 'decline-scheduled-payments':
      return declineScheduledPayments(state, action)
    case 'stop-recurrent-payment':
    case 'stop-confirmed-payment':
      return stopConfirmedPayment(state, action)
    case 'resume-confirmed-payment':
      return resumeConfirmedPayment(state, action)
    case 'change-payment-schedule':
      return changePaymentSchedule(state, action)
    case 'delete-payment':
      return deletePayment(state, action)
    case 'save-user':
      return saveUser(state, action.user)
    case 'save-policy':
      return savePolicy(state, action.policy)
    case 'restore':
      return restore(state, action.data)
    case 'reset-demo':
      return flash({ ...ensureUncategorizedProject(createSeed()), sessionUserId: state.sessionUserId }, 'good', 'Workspace cleared.')
    default:
      return state
  }
}

const DEMO_PASSWORD = 'Hydroferric#2026'

function login(state, email, password) {
  const needle = String(email || '').trim().toLowerCase()
  const user = state.users.find((item) => item.active && String(item.email || '').trim().toLowerCase() === needle)
  if (!user || String(password || '') !== DEMO_PASSWORD) return deny(state, 'Email or password is incorrect.')
  return { ...state, sessionUserId: user.id, flash: { tone: 'good', text: `Signed in as ${user.name}.`, at: Date.now(), focus: null } }
}
