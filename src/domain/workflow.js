import { uid } from '../lib/format.js'
import { hasPrivilege, hasReviewerPrivileges } from './privileges.js'

export const OPEN_INVOICE = new Set(['rejected', 'duplicate'])

export const CHECKLIST = [
  'Goods or milestone delivered as specified',
  'Quantities agree with the purchase order',
  'Quality is acceptable for project use',
  'Delivery evidence or photographs are on file',
  'Project remarks have been recorded',
]

export function nowIso() {
  return new Date().toISOString()
}

export function requestTotal(request) {
  return (request?.items || []).reduce((sum, item) => sum + Number(item.qty) * Number(item.unitCost), 0)
}

export function lineAmount(item) {
  if (item.amount != null) return Number(item.amount)
  return Number(item.qty) * Number(item.unitCost)
}

export function requestLevels(amount, policy) {
  if (amount <= policy.singleLevelBelow) return ['approver']
  if (amount <= policy.bandStandard) return ['reviewer', 'approver']
  if (amount <= policy.bandElevated) return ['reviewer', 'approver', 'finance']
  return ['reviewer', 'approver', 'finance', 'management']
}

export function quotationLevels(amount, policy) {
  const levels = [{ role: 'approver', designatedUserId: policy.quotationApproverId }]
  if (amount > policy.quotationManagementAbove) levels.push({ role: 'management' })
  return levels
}

export function paymentLevels(amount, policy) {
  const levels = [{ role: 'approver' }]
  if (amount > policy.paymentManagementAbove) levels.push({ role: 'management' })
  return levels
}

export function freshLevels(roles) {
  return roles.map((entry, index) => {
    const role = typeof entry === 'string' ? entry : entry.role
    const designatedUserId = typeof entry === 'string' ? null : entry.designatedUserId || null
    return {
      role,
      designatedUserId,
      status: index === 0 ? 'pending' : 'waiting',
      actorId: null,
      comment: '',
      at: null,
    }
  })
}

export function pendingLevel(levels = []) {
  return levels.find((level) => level.status === 'pending') || null
}

export function userMayDecide(state, user, level, request = null) {
  if (!user || !level || level.status !== 'pending' || user.active === false) return false
  // The person who raised a request cannot decide it at any approval stage.
  if (request?.requesterId && user.id === request.requesterId) return false
  // An assigned officer decides this stage even when their department role has no reviewer privileges.
  if (level.designatedUserId) return user.id === level.designatedUserId
  // Privilege toggle can remove decision rights even when the role would allow them.
  if (!hasPrivilege(user, 'act_decide_approvals')) return false
  if (user.role === 'admin') return true
  return user.role === level.role
}

export function alreadyActed(levels, user) {
  if (!user || user.role === 'admin') return false
  return levels.some((level) => level.actorId === user.id && level.status !== 'pending' && level.status !== 'waiting')
}

export function approvalCandidates(state, { request = null, actor = null, excludeRequester = true } = {}) {
  const hideSelf = Boolean(actor && hasReviewerPrivileges(actor))
  return (state.users || [])
    .filter((item) => item.active !== false)
    .filter((item) => !excludeRequester || !request?.requesterId || item.id !== request.requesterId)
    .filter((item) => !hideSelf || item.id !== actor.id)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function candidatesForLevel(state, level, request = null, actor = null) {
  if (!level) return []
  return approvalCandidates(state, { request, actor, excludeRequester: true })
}

export function applyDecision(levels, user, decision, comment) {
  const index = levels.findIndex((level) => level.status === 'pending')
  if (index < 0) return { error: 'Nothing is waiting for a decision.' }
  const next = levels.map((level) => ({ ...level }))
  if (decision === 'approve') {
    next[index] = { ...next[index], status: 'approved', actorId: user.id, comment: comment || '', at: nowIso() }
    if (index + 1 < next.length) {
      next[index + 1] = { ...next[index + 1], status: 'pending' }
      return { levels: next, done: false, pending: next[index + 1] }
    }
    return { levels: next, done: true, pending: null }
  }
  if (decision === 'return' || decision === 'reject') {
    next[index] = {
      ...next[index],
      status: decision === 'return' ? 'returned' : 'rejected',
      actorId: user.id,
      comment: comment || '',
      at: nowIso(),
    }
    return { levels: next, done: false, pending: null, stopped: decision }
  }
  return { error: 'Unknown decision.' }
}

export function usersForLevel(state, level, request = null) {
  if (!level) return []
  const creatorId = request?.requesterId || null
  if (level.designatedUserId) {
    if (creatorId && level.designatedUserId === creatorId) return []
    return [level.designatedUserId]
  }
  return state.users
    .filter((item) => item.active !== false && item.role === level.role)
    .filter((item) => !creatorId || item.id !== creatorId)
    .map((item) => item.id)
}

export function poInvoiced(state, poId, exceptId) {
  return state.invoices
    .filter((invoice) => invoice.poId === poId && invoice.id !== exceptId && !OPEN_INVOICE.has(invoice.status))
    .reduce((sum, invoice) => sum + Number(invoice.amount), 0)
}

export function invoiceOutstanding(invoice) {
  return Math.max(0, Number(invoice.amount) - Number(invoice.paidAmount || 0))
}

export function disbursed(payment) {
  return (payment?.disbursements || []).reduce((sum, item) => sum + Number(item.amount), 0)
}

export function lockedAmount(state, invoiceId) {
  let total = 0
  for (const schedule of state.schedules) {
    if (schedule.status !== 'draft' && schedule.status !== 'pending_approval') continue
    for (const line of schedule.lines) {
      if (line.invoiceId === invoiceId) total += Number(line.amount)
    }
  }
  for (const payment of state.payments) {
    if (payment.invoiceId !== invoiceId || payment.status === 'confirmed') continue
    total += Math.max(0, Number(payment.approvedAmount) - disbursed(payment))
  }
  return total
}

export function buildPoItems(request, amount) {
  const estimate = requestTotal(request)
  if (!request.items?.length || !estimate) {
    return [{ id: uid('poi'), description: request.title, qty: 1, unit: 'lot', unitCost: amount, amount }]
  }
  const lines = request.items.map((item) => {
    const share = (Number(item.qty) * Number(item.unitCost)) / estimate
    const exact = share * amount
    const qty = Number(item.qty)
    const unitCost = qty ? Math.round(exact / qty) : Math.round(exact)
    return {
      id: uid('poi'),
      description: item.description,
      qty,
      unit: item.unit,
      unitCost,
      amount: unitCost * qty,
    }
  })
  const drift = amount - lines.reduce((sum, line) => sum + line.amount, 0)
  if (lines.length && drift) lines[lines.length - 1].amount += drift
  return lines
}

export function nextNumber(counters, key, prefix) {
  const n = (counters[key] || 0) + 1
  return {
    counters: { ...counters, [key]: n },
    number: `${prefix}-2026-${String(n).padStart(4, '0')}`,
  }
}

export function mapById(list, id, fn) {
  return list.map((item) => (item.id === id ? fn(item) : item))
}

export function defaultChecklist() {
  return CHECKLIST.map((label) => ({ id: uid('chk'), label, done: false }))
}
