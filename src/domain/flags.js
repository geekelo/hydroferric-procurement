import { isRequestOfficer, isRequestParty } from './desk.js'
import { documentStepsFor } from './documents.js'
import { pendingPaymentRequestCount as pendingPaymentRequestRecordCount } from './paymentRequests.js'
import { requestAssignedTo } from './visibility.js'

export const FLAG_ARCHIVE_DAYS = 30

export const OPERATIONAL_STATUSES = [
  'processing',
  'unpaid_in_progress',
  'partly_paid_in_progress',
  'paid_in_progress',
  'unpaid_done',
  'partly_paid_done',
  'paid_done',
  'paid_completed',
  'completed',
  'paused',
  'abandoned',
]

export const JOB_STATUSES = [
  'unpaid_in_progress',
  'partly_paid_in_progress',
  'paid_in_progress',
  'unpaid_done',
  'partly_paid_done',
  'paid_done',
]

export const CLOSE_OUTCOMES = {
  completing: 'completed',
  closing: 'paused',
  abandoning: 'abandoned',
}

export const CLOSE_OUTCOME_LABELS = {
  completed: 'Completed',
  paused: 'Paused',
  abandoned: 'Abandoned',
}

export const PAYMENT_REQUEST_STATUSES = ['processing', ...JOB_STATUSES]

export function isOpenPaymentRequest(state, request) {
  if (!request || request.archived || request.paymentReturned) return false
  return PAYMENT_REQUEST_STATUSES.includes(displayStatus(state, request))
}

export function isReturnedPaymentRequest(request) {
  return Boolean(request && !request.archived && request.paymentReturned)
}

export function openPaymentRequests(state) {
  return (state?.requests || []).filter((request) => isOpenPaymentRequest(state, request))
}

export function returnedPaymentRequests(state) {
  return (state?.requests || []).filter((request) => isReturnedPaymentRequest(request))
}

export function pendingPaymentRequestCount(state) {
  return pendingPaymentRequestRecordCount(state)
}

export function canReturnPaymentRequest(user, request) {
  return Boolean(user && user.active !== false && (user.role === 'finance' || user.role === 'admin') && request && !request.archived && !requestIsClosed(request) && !request.paymentReturned)
}

export function canReopenPaymentRequest(user, request) {
  return Boolean(user && user.active !== false && (user.role === 'finance' || user.role === 'admin') && request && !request.archived && !requestIsClosed(request) && request.paymentReturned)
}

export function canFlag(user) {
  return Boolean(user && user.active !== false && (user.role === 'management' || user.role === 'admin'))
}

export function canSeeFlagRequests(user) {
  return canFlag(user)
}

export function canRequestFlag(user, request) {
  if (!user || !request || user.active === false || request.archived || requestIsClosed(request)) return false
  if (canFlag(user)) return false
  if (isRequestParty(user, request)) return true
  return requestAssignedTo(request, user.id)
}

export function openFlagRequests(request) {
  return (request?.flagRequests || []).filter((item) => item.status === 'open')
}

export function commentIsLeadership(state, authorId) {
  const user = (state?.users || []).find((item) => item.id === authorId)
  return Boolean(user && (user.role === 'management' || user.role === 'admin'))
}

export function stageAllowsFlaggedUpload(state, request, step) {
  if (!request || !step || request.archived) return false
  if (request.flagged || step.flagged) return true
  return requestDocuments(state, request).some((file) => file.category === step.id && file.flagged)
}

export function stripFlagRequests(state, user) {
  if (!state || canSeeFlagRequests(user)) return state
  return {
    ...state,
    requests: (state.requests || []).map((request) => {
      if (!request.flagRequests) return request
      const { flagRequests, ...rest } = request
      return rest
    }),
  }
}

export function canArchiveFlagged(user, request) {
  if (!user || !request || user.active === false) return false
  return user.role === 'management' || user.role === 'admin' || isRequestParty(user, request)
}

export function requestIsClosed(request) {
  return Boolean(request && (request.closed || ['completed', 'paused', 'abandoned', 'closed'].includes(request.status) || ['completed', 'paused', 'abandoned'].includes(request.operationalStatus)))
}

export function canSetJobStatus(user, request) {
  return Boolean(user && request && user.active !== false && isRequestOfficer(user, request) && !requestIsClosed(request))
}

export function canCloseRequest(user, request) {
  if (!user || !request || user.active === false || request.archived || requestIsClosed(request)) return false
  if (!isRequestOfficer(user, request)) return false
  return !['draft', 'saved', 'cancelled', 'rejected'].includes(request.status)
}

export function canMarkPaidCompleted(user) {
  return Boolean(user && user.active !== false && (user.role === 'finance' || user.role === 'admin'))
}

export function requestDocuments(state, request) {
  if (!request) return []
  const project = (state.projects || []).find((item) => item.id === request.projectId)
  return (project?.documents || []).filter((item) => item.requestId === request.id)
}

export function requestHasFlag(state, request) {
  if (!request || request.archived) return false
  if (request.flagged) return true
  if (documentStepsFor(request).some((step) => step.flagged)) return true
  return requestDocuments(state, request).some((file) => file.flagged)
}

export function requestActionsLocked(state, request) {
  return Boolean(request?.archived) || requestIsClosed(request) || requestHasFlag(state, request)
}

export function requestPaymentsLocked(state, request) {
  return Boolean(request?.archived) || requestHasFlag(state, request)
}

export function canSeeRequestTimeline(user) {
  return Boolean(user && user.active !== false && (user.role === 'management' || user.role === 'admin'))
}

export function canSetExecutionDates(user, request) {
  if (!user || !request || user.active === false || request.archived || requestIsClosed(request)) return false
  return isRequestOfficer(user, request) || user.role === 'admin' || user.role === 'finance'
}

export function executionDatesReady(request) {
  return Boolean(
    request?.executionStartDate
    && request?.executionStartStageId
    && request?.executionEndDate
    && request?.executionEndStageId
    && request?.executionClosedDate
    && request?.executionClosedStageId,
  )
}

export const EXECUTION_DATE_KINDS = [
  {
    id: 'start',
    title: 'Start Date for Execution',
    dateLabel: 'Date',
    stagePrompt: 'Add stage where the Purchasing order or Waybill or permission to execute was approved.',
    dateKey: 'executionStartDate',
    stageIdKey: 'executionStartStageId',
    stageLabelKey: 'executionStartStageLabel',
    history: 'Start date for execution recorded',
  },
  {
    id: 'end',
    title: 'End Date for Execution',
    dateLabel: 'Date',
    stagePrompt: 'Add stage where the execution was confirmed and approved.',
    dateKey: 'executionEndDate',
    stageIdKey: 'executionEndStageId',
    stageLabelKey: 'executionEndStageLabel',
    history: 'End date for execution recorded',
  },
  {
    id: 'closed',
    title: 'Closed Date for Execution',
    dateLabel: 'Date of final payment',
    stagePrompt: 'Add stage where the final invoice for payment was approved.',
    dateKey: 'executionClosedDate',
    stageIdKey: 'executionClosedStageId',
    stageLabelKey: 'executionClosedStageLabel',
    history: 'Closed date for execution recorded',
  },
]

export function stageActionsLocked(state, request, stepId) {
  if (requestActionsLocked(state, request)) return true
  const step = documentStepsFor(request).find((item) => item.id === stepId)
  return Boolean(step?.flagged)
}

export function documentActionsLocked(state, request, document) {
  if (!document) return requestActionsLocked(state, request)
  if (stageActionsLocked(state, request, document.category)) return true
  return Boolean(document.flagged)
}

export function displayStatus(state, request) {
  if (!request) return ''
  if (request.archived) return 'archived'
  if (requestHasFlag(state, request)) return 'flagged'
  if (requestIsClosed(request)) return request.closeOutcome || request.operationalStatus || 'closed'
  if (request.operationalStatus) return request.operationalStatus
  if (request.status === 'draft') return 'saved'
  return request.status
}

export function flagStartedAt(state, request) {
  const times = []
  if (request?.flaggedAt) times.push(request.flaggedAt)
  for (const step of documentStepsFor(request)) {
    if (step.flaggedAt) times.push(step.flaggedAt)
  }
  for (const file of requestDocuments(state, request)) {
    if (file.flaggedAt) times.push(file.flaggedAt)
  }
  return times.sort()[0] || null
}

export function flagIsStale(state, request, now = Date.now()) {
  const started = flagStartedAt(state, request)
  if (!started || request?.archived) return false
  const age = now - new Date(started).getTime()
  return Number.isFinite(age) && age >= FLAG_ARCHIVE_DAYS * 24 * 60 * 60 * 1000
}

export function canSeeFlaggedRequest(state, user, request) {
  if (!user || !request) return false
  if (user.role === 'management' || user.role === 'admin' || user.role === 'finance') return true
  if (isRequestParty(user, request)) return true
  const project = (state.projects || []).find((item) => item.id === request.projectId)
  if (project?.ownerId === user.id) return true
  if ((request.documentFlow || []).some((step) => step.approverId === user.id)) return true
  const levels = [...(request.approval?.levels || []), ...(request.quoteApproval?.levels || [])]
  return levels.some((level) => level.designatedUserId === user.id)
}

export function flaggedRequests(state, user, { archived = false } = {}) {
  return (state.requests || []).filter((request) => {
    if (!canSeeFlaggedRequest(state, user, request)) return false
    if (archived) return Boolean(request.archived)
    return requestHasFlag(state, request)
  })
}

export function flaggedNavCount(state, user) {
  const flagged = flaggedRequests(state, user).length
  if (!canSeeFlagRequests(user)) return flagged
  const open = (state.requests || []).reduce((sum, request) => sum + openFlagRequests(request).length, 0)
  const edits = (state.requests || []).reduce((sum, request) => sum + (request.editRequests || []).filter((item) => item.status === 'open').length, 0)
  return flagged + open + edits
}

export function pendingFlagRequests(state, user) {
  if (!canSeeFlagRequests(user)) return []
  const rows = []
  for (const request of state.requests || []) {
    for (const item of openFlagRequests(request)) {
      rows.push({ ...item, request })
    }
  }
  return rows.sort((a, b) => String(b.requestedAt || '').localeCompare(String(a.requestedAt || '')))
}

export function sweepFlaggedArchive(state, now = Date.now()) {
  if (!state?.requests) return state
  let changed = false
  const requests = state.requests.map((request) => {
    if (!flagIsStale(state, request, now)) return request
    changed = true
    return {
      ...request,
      archived: true,
      archivedAt: new Date(now).toISOString(),
      archivedBy: null,
      archiveNote: 'Flagged for more than 30 days.',
    }
  })
  return changed ? { ...state, requests } : state
}
