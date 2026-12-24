export const UNCATEGORIZED_PROJECT_ID = 'p-uncategorized'
export const UNCATEGORIZED_PROJECT_NAME = 'Uncategorized Requests'
export const UNCATEGORIZED_PROJECT_CODE = 'UNCAT'
export const UNCATEGORIZED_HOME_REQUEST_ID = 'req-0zk8ea2ai'

export function isUncategorizedProject(project) {
  return Boolean(project && (project.id === UNCATEGORIZED_PROJECT_ID || project.uncategorized))
}

function requestHash(requestId, requests) {
  if (requests && requestId === UNCATEGORIZED_HOME_REQUEST_ID && !requests.some((request) => request.id === requestId)) {
    return '#/requests'
  }
  return `#/requests/${requestId}`
}

export function projectPageHash(projectOrId, requestId = '', requests = null) {
  const id = typeof projectOrId === 'string' ? projectOrId : projectOrId?.id
  if (id === UNCATEGORIZED_PROJECT_ID || projectOrId?.uncategorized) {
    return requestHash(requestId || UNCATEGORIZED_HOME_REQUEST_ID, requests)
  }
  return id ? `#/projects/${id}${requestId ? `?request=${requestId}` : ''}` : '#/projects'
}

export function uncategorizedRedirectHash(hash, requests = null) {
  const raw = String(hash || '').replace(/^#/, '')
  const [path, search = ''] = raw.split('?')
  const parts = path.split('/').filter(Boolean)
  if (parts[0] !== 'projects' || parts[1] !== UNCATEGORIZED_PROJECT_ID || parts[2] === 'edit') return ''
  const requestId = new URLSearchParams(search).get('request') || UNCATEGORIZED_HOME_REQUEST_ID
  return requestHash(requestId, requests)
}

export function uncategorizedProject(state) {
  return (state?.projects || []).find((project) => isUncategorizedProject(project)) || null
}

export function defaultUncategorizedProject(state) {
  const admin = (state?.users || []).find((user) => user.role === 'admin' && user.active !== false)
  return {
    id: UNCATEGORIZED_PROJECT_ID,
    code: UNCATEGORIZED_PROJECT_CODE,
    name: UNCATEGORIZED_PROJECT_NAME,
    department: 'Administration',
    ownerId: admin?.id || '',
    budget: 0,
    site: '',
    paymentHold: false,
    status: 'active',
    description: 'Requests stay here until they are filed against another project.',
    startDate: '',
    endDate: '',
    milestones: [],
    updates: [],
    documents: [],
    uncategorized: true,
  }
}

export function ensureUncategorizedProject(state) {
  if (!state) return state
  const existing = uncategorizedProject(state)
  if (existing) {
    if (existing.id === UNCATEGORIZED_PROJECT_ID && existing.uncategorized && existing.name === UNCATEGORIZED_PROJECT_NAME) return state
    return {
      ...state,
      projects: (state.projects || []).map((project) => (
        project.id === existing.id
          ? { ...project, id: UNCATEGORIZED_PROJECT_ID, name: UNCATEGORIZED_PROJECT_NAME, code: project.code || UNCATEGORIZED_PROJECT_CODE, uncategorized: true }
          : project
      )),
      requests: (state.requests || []).map((request) => (
        request.projectId === existing.id ? { ...request, projectId: UNCATEGORIZED_PROJECT_ID } : request
      )),
    }
  }
  return { ...state, projects: [defaultUncategorizedProject(state), ...(state.projects || [])] }
}

export function canCreateProject(user) {
  return Boolean(user && user.active !== false)
}

export function canEditProject(user, project) {
  if (!user || !project || user.active === false) return false
  if (isUncategorizedProject(project)) return user.role === 'admin'
  return user.role === 'admin' || project.ownerId === user.id
}

export function projectRequestCount(state, projectId) {
  return (state?.requests || []).filter((request) => request.projectId === projectId).length
}

export function canDeleteProject(state, user, project) {
  if (!user || !project || user.active === false) return false
  if (isUncategorizedProject(project)) return false
  if (user.role === 'admin') return true
  return project.ownerId === user.id && projectRequestCount(state, project.id) === 0
}

export function canDeleteRequest(user) {
  return Boolean(user && user.active !== false && user.role === 'admin')
}
