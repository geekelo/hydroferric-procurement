import { canSeePayments, hasPrivilege } from './privileges.js'

const APPROVING = ['reviewer', 'approver', 'verifier']

// Department heads and procurement assign who decides each approval stage.
export function isHod(user) {
  return Boolean(user && ['requester', 'procurement'].includes(user.role))
}

// An HOD names the officer for a stage on a request in their remit. Procurement is a department HOD.
export function canDelegateStage(user, request) {
  if (!user || !request || user.active === false) return false
  if (!hasPrivilege(user, 'act_designate_stage')) return false
  if (user.role === 'admin') return true
  if (user.role === 'procurement') return true
  if (user.role === 'requester') return request.department === user.department || request.requesterId === user.id
  return false
}

export function deskOf(user) {
  if (!user) return null
  if (APPROVING.includes(user.role)) return 'approving'
  if (user.role === 'finance') return 'accounts'
  if (user.role === 'management') return 'executive'
  if (user.role === 'admin') return 'admin'
  return 'department'
}

export function homeHash(user) {
  const desk = deskOf(user)
  if (desk === 'approving') return '#/pending'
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
    { href: '#/pending', label: 'Pending', icon: 'check', badge: 'pending' },
    { href: '#/done', label: 'Done', icon: 'audit' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
  ],
  department: [
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
    { href: '#/reports', label: 'Reports', icon: 'chart' },
  ],
  accounts: [
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
    { href: '#/payments', label: 'Payments', icon: 'pay' },
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/reports', label: 'Reports', icon: 'chart' },
  ],
  executive: [
    { href: '#/activity', label: 'Activity', icon: 'audit' },
    { href: '#/projects', label: 'Projects', icon: 'project' },
    { href: '#/notifications', label: 'Notifications', icon: 'bell', badge: 'notes' },
    { href: '#/requests', label: 'Requests', icon: 'file' },
    { href: '#/payments', label: 'Payments', icon: 'pay' },
    { href: '#/reports', label: 'Reports', icon: 'chart' },
  ],
}

function withComments(items) {
  const comments = { href: '#/comments', label: 'Comments', icon: 'comment', badge: 'comments' }
  const index = items.findIndex((item) => item.href === '#/notifications')
  if (index < 0) return [comments, ...items]
  return [...items.slice(0, index + 1), comments, ...items.slice(index + 1)]
}

const NAV_PRIVILEGE = {
  '#/pending': 'see_pending',
  '#/done': 'see_done',
  '#/projects': 'see_projects',
  '#/requests': 'see_requests',
  '#/reports': 'see_reports',
  '#/activity': 'see_activity',
  '#/admin': 'see_admin',
}

export function navFor(user) {
  const desk = deskOf(user)
  const items = desk === 'admin' ? [...NAV.executive, { href: '#/admin', label: 'Users and Roles', icon: 'admin' }] : NAV[desk] || NAV.department
  const allowed = withComments(items).filter((item) => {
    if (item.href === '#/payments') return canSeePayments(user)
    const key = NAV_PRIVILEGE[item.href]
    return !key || hasPrivilege(user, key)
  })
  return allowed.length ? allowed : withComments(items).filter((item) => item.href === '#/notifications' || item.href === '#/comments')
}

export function reportKinds(user) {
  const desk = deskOf(user)
  if (desk === 'accounts') return ['disbursements', 'invoices', 'requests']
  if (desk === 'department') return ['requests', 'projects']
  return ['requests', 'disbursements', 'projects']
}
