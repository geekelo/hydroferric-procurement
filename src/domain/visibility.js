import { isUncategorizedProject } from './projects.js'

const ALL_RECORDS = new Set(['admin', 'finance', 'management'])

export function seesAllRecords(user) {
  return Boolean(user && ALL_RECORDS.has(user.role))
}

export function projectById(state, id) {
  return (state.projects || []).find((project) => project.id === id) || null
}

export function requestAssignedTo(request, userId) {
  if (!request || !userId) return false
  const levels = [...(request.approval?.levels || []), ...(request.quoteApproval?.levels || [])]
  if (levels.some((level) => level.designatedUserId === userId || level.actorId === userId)) return true
  return (request.documentFlow || []).some((step) => step.approverId === userId)
}

export function ownsProject(state, user, projectId) {
  if (!user || !projectId) return false
  return projectById(state, projectId)?.ownerId === user.id
}

export function canOpenRequest(state, user, request) {
  if (!user || !request) return false
  if (seesAllRecords(user)) return true
  if (request.requesterId === user.id) return true
  if (ownsProject(state, user, request.projectId)) return true
  return requestAssignedTo(request, user.id)
}

export function openableRequests(state, user) {
  if (!user) return []
  return (state.requests || []).filter((request) => canOpenRequest(state, user, request))
}

// Requests page: people see the requests they created, unless they see every record.
export function visibleRequests(state, user) {
  if (!user) return []
  if (seesAllRecords(user)) return state.requests || []
  return (state.requests || []).filter((request) => request.requesterId === user.id)
}

export function canSeeProject(state, user, project) {
  if (!user || !project) return false
  if (seesAllRecords(user)) return true
  if (isUncategorizedProject(project)) return true
  if (project.ownerId === user.id) return true
  return (state.requests || []).some((request) => request.projectId === project.id && request.requesterId === user.id)
}

// Projects page: owned projects, plus projects where this person created a request.
export function visibleProjects(state, user) {
  if (!user) return []
  return (state.projects || []).filter((project) => canSeeProject(state, user, project))
}

// New request form still needs a project to file against, including a first request.
export function requestableProjects(state, user) {
  if (!user) return []
  if (seesAllRecords(user)) return state.projects || []
  const listed = new Set(visibleProjects(state, user).map((project) => project.id))
  return (state.projects || []).filter((project) => (
    listed.has(project.id)
    || isUncategorizedProject(project)
    || project.ownerId === user.id
    || project.department === user.department
  ))
}

export function projectRequests(state, user, project) {
  if (!user || !project) return []
  const rows = (state.requests || []).filter((request) => request.projectId === project.id)
  if (seesAllRecords(user) || project.ownerId === user.id) return rows
  return rows.filter((request) => request.requesterId === user.id)
}

function stripPrivateRequests(request, user) {
  let next = request
  if (!(user.role === 'admin' || user.role === 'management') && next.flagRequests) {
    const { flagRequests, ...rest } = next
    next = rest
  }
  if (!(user.role === 'admin' || user.role === 'management' || next.requesterId === user.id) && next.editRequests) {
    const { editRequests, ...rest } = next
    next = rest
  }
  return next
}

export function scopeWorkspace(state, user) {
  if (!state || !user) return state
  if (seesAllRecords(user)) {
    if (user.role === 'admin' || user.role === 'management') return state
    return {
      ...state,
      requests: (state.requests || []).map((request) => stripPrivateRequests(request, user)),
    }
  }
  const requests = openableRequests(state, user)
  const requestIds = new Set(requests.map((request) => request.id))
  const projectIds = new Set([
    ...requestableProjects(state, user).map((project) => project.id),
    ...requests.map((request) => request.projectId),
  ])
  const projects = (state.projects || [])
    .filter((project) => projectIds.has(project.id))
    .map((project) => ({
      ...project,
      documents: (project.documents || []).filter((document) => !document.requestId || requestIds.has(document.requestId)),
    }))
  const quotations = (state.quotations || []).filter((item) => requestIds.has(item.requestId))
  const orders = (state.orders || []).filter((item) => requestIds.has(item.requestId))
  const invoices = (state.invoices || []).filter((item) => requestIds.has(item.requestId))
  const invoiceIds = new Set(invoices.map((item) => item.id))
  const payments = (state.payments || []).filter((item) => invoiceIds.has(item.invoiceId) || requestIds.has(item.requestId))
  const verifications = (state.verifications || []).filter((item) => requestIds.has(item.requestId) || item.assigneeId === user.id)
  return {
    ...state,
    requests: requests.map((request) => stripPrivateRequests(request, user)),
    projects,
    quotations,
    orders,
    invoices,
    payments,
    verifications,
  }
}
