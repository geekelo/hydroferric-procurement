import { canManageRequest, isRequestCreator, isRequestOfficer } from './desk.js'
import { hasPrivilege } from './privileges.js'
import { canOpenRequest } from './visibility.js'
import { approvalCandidates, usersForLevel } from './workflow.js'

export const DEFAULT_DOCUMENT_STEPS = [
  {
    id: 'request',
    label: 'Request Initiating Documents',
    description: 'Documents that start this request.',
    before: 'the request can be approved',
    locked: true,
  },
]

// Older workspaces stored these on every request. Each request now keeps stage 1
// and any stages added for that request.
const LEGACY_SHARED_STAGE_IDS = new Set(['quotation', 'vendor_invoice', 'po_waybill', 'mobilization'])

// Kept for older call sites; prefer documentStepsFor(request).
export const DOCUMENT_STEPS = DEFAULT_DOCUMENT_STEPS

export function defaultDocumentFlow() {
  return DEFAULT_DOCUMENT_STEPS.map((step) => ({ ...step }))
}

export function normalizeDocumentStep(step) {
  const id = String(step?.id || '').trim()
  const storedLabel = String(step?.label || '').trim()
  const label = id === 'request' && (!storedLabel || storedLabel === 'Request initiating documents')
    ? 'Request Initiating Documents'
    : storedLabel
  const before = String(step?.before || 'the next action can proceed').trim()
  const storedDescription = String(step?.description || '').trim()
  const description = storedDescription && !(id === 'request' && storedDescription === 'the request can be approved')
    ? storedDescription
    : (id === 'request' ? 'Documents that start this request.' : before)
  const approverId = String(step?.approverId || '').trim() || null
  const decision = ['approved', 'rejected'].includes(step?.decision) ? step.decision : null
  const priorApproverIds = [...new Set((Array.isArray(step?.priorApproverIds) ? step.priorApproverIds : [])
    .map((id) => String(id || '').trim())
    .filter((id) => id && id !== approverId))]
  return {
    id,
    label,
    description,
    before,
    locked: true,
    approverId,
    priorApproverIds,
    decision,
    decidedBy: step?.decidedBy || null,
    decidedAt: step?.decidedAt || null,
    decisionNote: String(step?.decisionNote || '').trim(),
    flagged: Boolean(step?.flagged),
    flaggedBy: step?.flaggedBy || null,
    flaggedAt: step?.flaggedAt || null,
    flagNote: String(step?.flagNote || '').trim(),
    paymentInvoice: Boolean(step?.paymentInvoice),
  }
}

function legacySharedFlow(steps) {
  return (steps || []).filter((step) => LEGACY_SHARED_STAGE_IDS.has(String(step?.id || '').trim())).length >= 2
}

export function documentStepsFor(request) {
  const steps = request?.documentFlow
  const source = Array.isArray(steps) ? steps : []
  const dropLegacy = legacySharedFlow(source)
  return source
    .map((step) => normalizeDocumentStep(step))
    .filter((step) => step.id && step.label && !(dropLegacy && LEGACY_SHARED_STAGE_IDS.has(step.id)))
}

export function firstDocumentStep(request) {
  return documentStepsFor(request)[0] || null
}

export function openFlowStepId(state, request) {
  const steps = documentStepsFor(request)
  const files = documentsForRequest(state, request)
  return steps.find((step) => !stageSettled(request, step.id, files.filter((file) => file.category === step.id)))?.id || ''
}

export function canReorderFlowStep(state, request, stepId) {
  const steps = documentStepsFor(request)
  const index = steps.findIndex((step) => step.id === stepId)
  const openId = openFlowStepId(state, request)
  const openIndex = steps.findIndex((step) => step.id === openId)
  return index > openIndex && openIndex >= 0
}

export function flowStepSlug(label) {
  const base = String(label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40)
  return base || 'stage'
}

// A stage has been reviewed once any document on it (filed or linked) is approved or rejected.
export function flowStepReviewed(state, request, stepId) {
  if (!request || !stepId) return false
  return documentsForRequest(state, request).some(
    (file) => file.category === stepId && ['approved', 'rejected'].includes(file.status),
  )
}

// Approval officers review and approve. They never upload into the document flow.
const APPROVAL_ROLES = new Set(['reviewer', 'approver', 'verifier'])
// Non-approval roles file documents: HOD (requester), procurement, MD and site admin.
// Accounts can still attach invoice files, but they do not upload into a request stage.
const UPLOAD_ROLES = ['requester', 'procurement', 'finance', 'management', 'admin']
const APPROVE_ROLES = ['reviewer', 'approver', 'verifier', 'management', 'admin']
export function canFileDocuments(user) {
  return Boolean(user && hasPrivilege(user, 'act_file_documents') && UPLOAD_ROLES.includes(user.role) && !APPROVAL_ROLES.has(user.role))
}

export function canApproveDocuments(user) {
  return Boolean(user && hasPrivilege(user, 'act_approve_documents') && APPROVE_ROLES.includes(user.role))
}

export function canAssignDocumentApprover(user, request, _state) {
  return canManageRequest(user, request)
}

export function documentApprovalCandidates(state, request, actor = null) {
  return approvalCandidates(state, { request, actor, excludeRequester: true })
}

export function assignedDocumentApproverId(request, stepId) {
  const step = documentStepsFor(request).find((item) => item.id === stepId)
  return step?.approverId || null
}

export function documentReviewerIds(rows) {
  const ids = new Set()
  for (const file of rows || []) {
    if (file?.approvedBy) ids.add(file.approvedBy)
    if (file?.rejectedBy) ids.add(file.rejectedBy)
  }
  return ids
}

export function priorApproverIdsAfterChange(step, rows, nextApproverId) {
  const previous = Array.isArray(step?.priorApproverIds) ? step.priorApproverIds : []
  const reviewed = documentReviewerIds(rows)
  const next = previous.filter((id) => id && id !== nextApproverId)
  if (step?.approverId && step.approverId !== nextApproverId && reviewed.has(step.approverId) && !next.includes(step.approverId)) {
    next.push(step.approverId)
  }
  return next
}

export function listedPriorApproverIds(step, rows) {
  const reviewed = documentReviewerIds(rows)
  return (Array.isArray(step?.priorApproverIds) ? step.priorApproverIds : [])
    .filter((id) => id && id !== step?.approverId && reviewed.has(id))
}

export function canApproveAssignedDocument(state, user, request, stepId) {
  if (!user || user.active === false) return false
  if (!request) return canApproveDocuments(user)
  const approverId = assignedDocumentApproverId(request, stepId)
  if (approverId) return user.id === approverId
  return canApproveDocuments(user)
}

export function canFileOnProject(user, project) {
  if (!canFileDocuments(user) || !project) return false
  if (user.role === 'requester') return project.department === user.department || project.ownerId === user.id
  return true
}

export function canFileOnRequest(user, request, project) {
  if (!user || user.active === false || !request) return false
  if (user.role === 'finance') return false
  if (canManageRequest(user, request)) return true
  if (isRequestCreator(user, request) && !isRequestOfficer(user, request)) return false
  return canFileOnProject(user, project)
}

export function canUploadMobilizationReceipt(user, request, project) {
  if (!user || user.active === false || !request) return false
  if (user.role === 'finance') return canFileDocuments(user)
  return canFileOnRequest(user, request, project)
}

export function canEditDocumentFlow(user, request, _state) {
  return canManageRequest(user, request)
}

// Anyone who can open the request can read the flow and leave a comment on the request.
export function canCommentOnRequest(user, state, request) {
  if (!user || !request || user.active === false) return false
  if (['management', 'finance', 'admin', 'procurement', 'approver', 'reviewer', 'verifier'].includes(user.role)) return true
  if (isRequestOfficer(user, request)) return true
  if (user.role === 'requester' && (request.requesterId === user.id || request.department === user.department)) return true
  const levels = [...(request.approval?.levels || []), ...(request.quoteApproval?.levels || [])]
  if (levels.some((level) => usersForLevel(state, level).includes(user.id))) return true
  if (documentStepsFor(request).some((step) => step.approverId === user.id)) return true
  return state.verifications.some((item) => item.requestId === request.id && item.assigneeId === user.id)
}

export const COMMENT_ARCHIVE_DAYS = 30

export function canResolveRequestComments(user, request) {
  if (!user || !request || user.active === false) return false
  return user.role === 'admin' || isRequestOfficer(user, request)
}

export function commentRequestHref(comment) {
  const requestId = comment?.request?.id || comment?.requestId
  if (!requestId) return '#/notifications?tab=comments'
  const params = new URLSearchParams()
  if (comment.id) params.set('comment', comment.id)
  const query = params.toString()
  return `#/requests/${requestId}${query ? `?${query}` : ''}`
}

// Older workspaces stored comments on documents. Lift them onto the request once.
export function ensureRequestComments(state) {
  if (!state?.requests) return state
  const lifted = new Map()
  let documentsChanged = false
  const projects = (state.projects || []).map((project) => {
    let projectChanged = false
    const documents = (project.documents || []).map((document) => {
      if (!document.comments?.length) return document
      if (document.requestId) {
        const rows = lifted.get(document.requestId) || []
        for (const comment of document.comments) rows.push(comment)
        lifted.set(document.requestId, rows)
      }
      projectChanged = true
      documentsChanged = true
      return { ...document, comments: [] }
    })
    return projectChanged ? { ...project, documents } : project
  })
  let requestsChanged = false
  const requests = state.requests.map((request) => {
    const existing = Array.isArray(request.comments) ? request.comments : []
    const extra = (lifted.get(request.id) || []).filter((comment) => !existing.some((entry) => entry.id === comment.id))
    if (Array.isArray(request.comments) && !extra.length) return request
    requestsChanged = true
    return { ...request, comments: extra.length ? [...existing, ...extra] : existing }
  })
  if (!documentsChanged && !requestsChanged) return state
  return {
    ...state,
    requests: requestsChanged ? requests : state.requests,
    projects: documentsChanged ? projects : state.projects,
  }
}

export function sweepClosedCommentArchive(state, now = Date.now()) {
  if (!state?.requests) return state
  let changed = false
  const cutoff = COMMENT_ARCHIVE_DAYS * 24 * 60 * 60 * 1000
  const requests = state.requests.map((request) => {
    if (!request.comments?.length) return request
    let requestChanged = false
    const comments = request.comments.map((comment) => {
      if (!comment.resolved || comment.hidden || comment.archived) return comment
      const closedAt = comment.resolvedAt || comment.at
      const age = now - new Date(closedAt).getTime()
      if (!Number.isFinite(age) || age < cutoff) return comment
      requestChanged = true
      changed = true
      return { ...comment, archived: true, archivedAt: new Date(now).toISOString() }
    })
    return requestChanged ? { ...request, comments } : request
  })
  return changed ? { ...state, requests } : state
}

export function commentsForRequest(state, requestId) {
  const request = (state.requests || []).find((item) => item.id === requestId)
  return [...(request?.comments || [])].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
}

// Notifications → Comments: MD, finance, site admin, the creator, the OIC,
// and people assigned to that request's approval or document stages.
export function canSeeCommentInbox(state, user, request) {
  if (!user || !request || user.active === false) return false
  return canOpenRequest(state, user, request)
}

export function menuComments(state, user) {
  const rows = []
  for (const request of state.requests || []) {
    if (!canSeeCommentInbox(state, user, request)) continue
    for (const comment of request.comments || []) {
      if (comment.hidden) continue
      rows.push({
        ...comment,
        requestId: request.id,
        projectId: request.projectId,
        request,
      })
    }
  }
  return rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
}

export function canMarkMobilizationPaid(user, project) {
  if (!user || !project) return false
  if (['finance', 'management', 'admin'].includes(user.role)) return true
  return canFileOnProject(user, project)
}

function push(rows, doc) {
  if (!doc?.name || !doc.category) return
  rows.push(doc)
}

function filedCategory(category) {
  if (category === 'invoice') return 'mobilization'
  if (category === 'uploaded_invoice') return 'vendor_invoice'
  return category
}

export function visibleDocumentCategory(request, category) {
  const filed = filedCategory(category)
  const steps = documentStepsFor(request)
  if (steps.some((step) => step.id === filed)) return filed
  return steps[0]?.id || filed
}

export function documentsForRequest(state, request) {
  if (!request) return []
  const project = state.projects.find((item) => item.id === request.projectId)
  const rows = []
  for (const quote of state.quotations.filter((item) => item.requestId === request.id && item.attachmentName && ['approved', 'recommended'].includes(item.status))) {
    push(rows, {
      id: `quote-${quote.id}`,
      category: 'quotation',
      name: quote.attachmentName,
      fileId: quote.fileId || '',
      requestId: request.id,
      uploadedBy: quote.createdBy,
      uploadedAt: quote.createdAt,
      source: quote.status === 'approved' ? 'Approved quotation' : 'Recommended quotation',
      status: quote.status === 'approved' ? 'approved' : 'pending',
      stored: false,
    })
  }
  for (const invoice of state.invoices.filter((item) => item.requestId === request.id && item.attachmentName && item.status !== 'rejected' && item.status !== 'duplicate')) {
    push(rows, {
      id: `uploaded-${invoice.id}`,
      category: 'vendor_invoice',
      name: invoice.attachmentName,
      fileId: invoice.fileId || '',
      requestId: request.id,
      uploadedBy: invoice.createdBy,
      uploadedAt: invoice.createdAt,
      source: "Vendor's invoice",
      status: ['submitted', 'mismatch'].includes(invoice.status) ? 'pending' : 'approved',
      stored: false,
    })
  }
  for (const order of state.orders.filter((item) => item.requestId === request.id && item.status !== 'cancelled')) {
    push(rows, {
      id: `order-${order.id}`,
      category: 'po_waybill',
      name: `${order.number}.pdf`,
      requestId: request.id,
      uploadedBy: order.issuedBy,
      uploadedAt: order.issuedAt,
      source: 'Purchase order',
      status: 'approved',
      stored: false,
    })
  }
  for (const file of project?.documents || []) {
    if (file.requestId !== request.id) continue
    const category = visibleDocumentCategory(request, file.category)
    push(rows, {
      ...file,
      projectId: project.id,
      category,
      description: file.description || '',
      source: 'Filed on the request',
      status: file.status === 'rejected' ? 'rejected' : file.status === 'approved' || (file.category === 'invoice' && !file.status) ? 'approved' : 'pending',
      stored: true,
      paymentStatus: category === 'mobilization' ? (file.paymentStatus === 'paid' ? 'paid' : 'pending') : undefined,
      receiptName: file.receiptName || '',
      receiptDescription: file.receiptDescription || '',
      receiptFileId: file.receiptFileId || '',
      receiptType: file.receiptType || '',
    })
  }
  for (const invoice of state.invoices.filter((item) => item.requestId === request.id && item.attachmentName && !['rejected', 'duplicate', 'submitted', 'mismatch'].includes(item.status))) {
    if (rows.some((row) => row.category === 'mobilization' && row.name === invoice.attachmentName)) continue
    const receipt = state.payments
      .find((payment) => payment.invoiceId === invoice.id)
      ?.disbursements?.find((entry) => entry.receiptName)
    const paid = ['paid', 'partially_paid'].includes(invoice.status)
    push(rows, {
      id: `mob-${invoice.id}`,
      category: 'mobilization',
      name: invoice.attachmentName,
      fileId: invoice.fileId || '',
      requestId: request.id,
      uploadedBy: invoice.createdBy,
      uploadedAt: invoice.createdAt,
      source: 'Mobilisation invoice',
      status: 'approved',
      stored: false,
      paymentStatus: paid ? 'paid' : 'pending',
      receiptName: paid && receipt ? receipt.receiptName : '',
      receiptFileId: paid && receipt ? receipt.fileId || '' : '',
      receiptType: paid && receipt ? receipt.type || '' : '',
    })
  }
  return rows
}

export function categorySettled(files) {
  return files.length > 0 && files.every((file) => file.status === 'approved')
}

export function reviewableDocuments(files) {
  return files.filter((file) => file.stored)
}

export function documentsDecided(files) {
  const rows = reviewableDocuments(files)
  return rows.length > 0 && rows.every((file) => ['approved', 'rejected'].includes(file.status))
}

export function documentsAccepted(files) {
  const rows = reviewableDocuments(files)
  return rows.length > 0 && rows.every((file) => file.status === 'approved')
}

const PAST_DOCUMENT_GATE = new Set(['approved', 'sourcing', 'recommended', 'po_issued', 'closed', 'completed', 'paused', 'abandoned'])

export function stageSettled(request, stepId, files) {
  const step = documentStepsFor(request).find((item) => item.id === stepId)
  if (step?.decision === 'approved') return true
  if (step?.decision === 'rejected') return false
  // Older records finished a stage by approving every document.
  return Boolean(request && PAST_DOCUMENT_GATE.has(request.status) && categorySettled(files))
}

export function stepLock(state, request, stepId) {
  const steps = documentStepsFor(request)
  const index = steps.findIndex((step) => step.id === stepId)
  if (index <= 0 || !request) return ''
  if (steps[index]?.paymentInvoice) return ''
  const previous = steps[index - 1]
  const files = documentsForRequest(state, request).filter((file) => file.category === previous.id)
  if (stageSettled(request, previous.id, files)) return ''
  return previous.label
}

export function missingSteps(state, request, throughStepId) {
  const steps = documentStepsFor(request)
  const end = steps.findIndex((step) => step.id === throughStepId)
  if (end < 0 || !request) return []
  const files = documentsForRequest(state, request)
  return steps.slice(0, end + 1).filter((step) => !stageSettled(request, step.id, files.filter((file) => file.category === step.id)))
}

export function approvalBlock(state, request, throughStepId) {
  const missing = missingSteps(state, request, throughStepId)
  if (!missing.length) return ''
  return `${missing.map((step) => step.label).join(', ')} must be approved on this request before this can be approved.`
}

export function firstStageApprovalBlock(state, request) {
  const first = firstDocumentStep(request)
  if (!first) return 'Add the first stage before this request can be submitted.'
  return approvalBlock(state, request, first.id)
}

function unusedDefaultFirstStage(state, request) {
  const flow = Array.isArray(request?.documentFlow) ? request.documentFlow : []
  if (flow.length !== 1) return false
  const step = flow[0]
  if (String(step?.id || '') !== 'request' || step?.decision) return false
  const project = (state.projects || []).find((item) => item.id === request.projectId)
  return !(project?.documents || []).some((file) => file.requestId === request.id && (!file.category || file.category === 'request'))
}

export function ensureDocumentFlows(state) {
  return {
    ...state,
    requests: (state.requests || []).map((request) => (
      unusedDefaultFirstStage(state, request) ? { ...request, documentFlow: [] } : request
    )),
  }
}

export function mobilizationCloseBlock(state, request) {
  if (!documentStepsFor(request).some((step) => step.id === 'mobilization')) return ''
  const paid = documentsForRequest(state, request).filter((file) => file.category === 'mobilization' && file.status === 'approved' && file.paymentStatus === 'paid')
  if (paid.some((file) => !file.receiptName)) return 'Upload a receipt beside each mobilisation invoice that is marked paid.'
  if (!paid.length) return 'Mark a mobilisation invoice paid and upload its receipt before this requisition can be closed.'
  return ''
}

export function looksLikeQuotation(...parts) {
  return parts.some((part) => /\bquot(?:e|es|ation|ations)\b/i.test(String(part || '')))
}

export function quotationDocumentsOnStage(state, request, stepId) {
  return documentsForRequest(state, request).filter((file) => (
    file.category === stepId && looksLikeQuotation(file.name, file.description, file.source)
  ))
}

export function stageContainsQuotation(state, request, step) {
  if (!step) return false
  if (looksLikeQuotation(step.label, step.description, step.before, step.id)) return true
  return quotationDocumentsOnStage(state, request, step.id).length > 0
}

export function quotationAmountOnStage(state, request, stepId) {
  const amounts = quotationDocumentsOnStage(state, request, stepId)
    .filter((file) => file.status !== 'rejected')
    .map((file) => Number(file.amount))
    .filter((value) => value > 0)
  if (!amounts.length) return 0
  return amounts.reduce((sum, value) => sum + value, 0)
}

export function approvedCostFromStages(state, request) {
  if (!request) return null
  const steps = documentStepsFor(request)
  for (const step of steps) {
    if (step.decision !== 'approved' || !stageContainsQuotation(state, request, step)) continue
    const quoted = quotationAmountOnStage(state, request, step.id)
    const amount = quoted > 0 ? quoted : (request.items || []).reduce((sum, item) => sum + Number(item.qty) * Number(item.unitCost), 0)
    if (!(amount > 0)) continue
    return {
      approvedCost: amount,
      approvedCostStageId: step.id,
      approvedCostStageLabel: step.label,
      approvedCostSource: 'stage',
    }
  }
  return null
}

export function ensureApprovedCosts(state) {
  let changed = false
  const requests = (state.requests || []).map((request) => {
    if (request.approvedCost != null && request.approvedCost !== '') return request
    const filled = approvedCostFromStages(state, request)
    if (!filled) return request
    changed = true
    return { ...request, ...filled }
  })
  return changed ? { ...state, requests } : state
}
