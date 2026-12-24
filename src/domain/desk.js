import { canSeePayments, hasPrivilege } from './privileges.js'

const APPROVING = ['reviewer', 'approver', 'verifier']

// Department heads raise requisitions. The OIC and the site admin manage a request.
export function isHod(user) {
  return Boolean(user && ['requester', 'procurement'].includes(user.role))
}

export function requestOfficerId(request) {
  return request?.oicId || request?.requesterId || ''
}

export function isRequestCreator(user, request) {
  return Boolean(user && request && user.id === request.requesterId)
}

export function isRequestOfficer(user, request) {
  return Boolean(user && request && user.id === requestOfficerId(request))
}

export function isRequestParty(user, request) {
  return isRequestCreator(user, request) || isRequestOfficer(user, request)
}

// The OIC manages the request. Older records without an OIC treat the creator as the OIC.
export function canManageRequest(user, request) {
  if (!user || !request || user.active === false) return false
  return user.role === 'admin' || isRequestOfficer(user, request)
}

export function ensureRequestOfficers(state) {
  if (!state?.requests) return state
  let changed = false
  const requests = state.requests.map((request) => {
    if (request.oicId) return request
    changed = true
    return { ...request, oicId: request.requesterId || null }
  })
  return changed ? { ...state, requests } : state
}

export function requestIsSaved(request) {
  return Boolean(request && (request.status === 'saved' || request.status === 'draft'))
}

export function requestCanRevise(request) {
  return requestIsSaved(request) || request?.status === 'returned'
}

// The OIC names the officer for a stage. The site admin can do the same.
export function canDelegateStage(user, request) {
  return canManageRequest(user, request)
}

export function deskOf(user) {
  if (!user) return null
  if (APPROVING.includes(user.role)) return 'approving'
  if (user.role === 'finance') return 'accounts'
  if (user.role === 'management') return 'executive'
  if (user.role === 'admin') return 'admin'
  return 'department'
}

export function isAccountsDepartment(user) {
  return Boolean(user && user.active !== false && (user.role === 'finance' || user.department === 'Finance' || user.department === 'Accounts'))
}

export function homeHash(user) {
  const desk = deskOf(user)
  if (desk === 'approving') return '#/desk'
  if (desk === 'accounts') return canSeePayments(user) ? '#/payments' : '#/reports'
  if (desk === 'executive' || desk === 'admin') return '#/reports'
  return '#/projects'
}

export function deskLabel(user) {
  if (user?.role === 'verifier') return 'Verifying'
  const desk = deskOf(user)
  if (desk === 'approving') return 'Approving'
  if (desk === 'accounts') return 'Accounts'
  if (desk === 'executive') return 'Managing director'
  if (desk === 'admin') return 'Administration'
  return user?.department || 'Department'
}

const NAV = {
  approving: [
    { href: '#/desk', label: 'Tasks', icon: 'check', badge: 'pending' },
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/suppliers', label: 'Vendors', icon: 'building' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
  ],
  department: [
    { href: '#/desk', label: 'Tasks', icon: 'check', badge: 'pending' },
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/suppliers', label: 'Vendors', icon: 'building' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
    { href: '#/reports', label: 'Reports', icon: 'chart' },
  ],
  accounts: [
    { href: '#/desk', label: 'Tasks', icon: 'check', badge: 'pending' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
    { href: '#/payments', label: 'Payments', icon: 'pay' },
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/suppliers', label: 'Vendors', icon: 'building' },
    { href: '#/reports', label: 'Reports', icon: 'chart' },
  ],
  executive: [
    { href: '#/desk', label: 'Tasks', icon: 'check', badge: 'pending' },
    { href: '#/activity', label: 'Activity', icon: 'audit' },
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/payments', label: 'Payments', icon: 'pay' },
    { href: '#/suppliers', label: 'Vendors', icon: 'building' },
    { href: '#/reports', label: 'Reports', icon: 'chart' },
  ],
}

const NAV_ORDER = ['#/notifications', '#/activity', '#/payments', '#/suppliers', '#/reports', '#/admin']

function canSeeVendorsMenu(user) {
  return Boolean(user && ['admin', 'management'].includes(user.role) && hasPrivilege(user, 'see_suppliers'))
}

function takeNav(items, href) {
  return items.find((item) => item.href === href) || null
}

const NAV_PRIVILEGE = {
  '#/projects': 'see_projects',
  '#/requests': 'see_requests',
  '#/reports': 'see_reports',
  '#/activity': 'see_activity',
  '#/admin': 'see_admin',
  '#/suppliers': 'see_suppliers',
}

export function accountNavFor(user) {
  if (!isAccountsDepartment(user)) return []
  const items = []
  if (hasPrivilege(user, 'see_requests')) {
    items.push({ section: 'Account', href: '#/payment-requests', label: 'Payment Requests', icon: 'invoice', badge: 'paymentRequests' })
    items.push({ href: '#/account-requests', label: 'Requests', icon: 'file' })
  }
  items.push({ href: '#/payments', label: 'Scheduled Payments', icon: 'pay' })
  if (hasPrivilege(user, 'see_disbursements')) {
    items.push({ href: '#/disbursements', label: 'Disbursements', icon: 'pay' })
  }
  if (hasPrivilege(user, 'see_reports')) {
    items.push({ href: '#/reports', label: 'Reports', icon: 'chart' })
  }
  if (items.length && !items[0].section) items[0] = { ...items[0], section: 'Account' }
  return items
}

export function navFor(user) {
  const desk = deskOf(user)
  const items = desk === 'admin' ? [...NAV.executive, { href: '#/admin', label: 'Users and Roles', icon: 'admin' }] : NAV[desk] || NAV.department
  const allowed = items.filter((item) => {
    if (item.href === '#/payments') return canSeePayments(user)
    if (item.href === '#/desk') return hasPrivilege(user, 'see_pending') || hasPrivilege(user, 'see_done')
    if (item.href === '#/suppliers') return canSeeVendorsMenu(user)
    const key = NAV_PRIVILEGE[item.href]
    return !key || hasPrivilege(user, key)
  })
  const myDesk = ['#/desk', '#/requests', '#/projects'].map((href) => takeNav(allowed, href)).filter(Boolean)
  if (myDesk.length) myDesk[0] = { ...myDesk[0], section: 'My Desk' }
  const notifications = takeNav(allowed, '#/notifications')
  if (user.role === 'management') {
    const insight = ['#/activity', '#/payments', '#/suppliers', '#/reports'].map((href) => takeNav(allowed, href)).filter(Boolean)
    if (insight.length) insight[0] = { ...insight[0], section: 'Insight' }
    const next = [...myDesk, notifications, ...insight].filter(Boolean)
    return next.length ? next : [{ href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' }]
  }
  const rest = NAV_ORDER.map((href) => takeNav(allowed, href)).filter(Boolean)
  const main = isAccountsDepartment(user)
    ? rest.filter((item) => item.href !== '#/payments' && item.href !== '#/reports')
    : rest
  const next = [...myDesk, ...main, ...accountNavFor(user)]
  return next.length ? next : [{ href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' }]
}

export function reportKinds(user) {
  const desk = deskOf(user)
  if (desk === 'accounts') return ['payments']
  if (desk === 'department') return ['requests', 'projects']
  if (desk === 'executive' || desk === 'admin') return ['payments', 'requests']
  return ['requests', 'payments']
}
