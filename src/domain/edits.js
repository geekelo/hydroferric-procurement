import { canManageRequest, requestCanRevise } from './desk.js'
import { canFlag, requestHasFlag, requestIsClosed } from './flags.js'

export function canSeeEditRequests(user) {
  return canFlag(user)
}

export function canDirectlyEditRequest(state, user, request) {
  if (!user || !request || user.active === false || request.archived || requestIsClosed(request)) return false
  if (!canManageRequest(user, request)) return false
  if (!requestCanRevise(request)) return false
  return !requestHasFlag(state, request)
}

export function canRequestEdit(state, user, request) {
  if (!user || !request || user.active === false || request.archived || requestIsClosed(request)) return false
  if (!canManageRequest(user, request)) return false
  return !canDirectlyEditRequest(state, user, request)
}

export function openEditRequests(request) {
  return (request?.editRequests || []).filter((item) => item.status === 'open')
}

export function pendingEditRequests(state, user) {
  if (!canSeeEditRequests(user)) return []
  const rows = []
  for (const request of state.requests || []) {
    for (const item of openEditRequests(request)) {
      rows.push({ ...item, request })
    }
  }
  return rows.sort((a, b) => String(b.requestedAt || '').localeCompare(String(a.requestedAt || '')))
}
