import { roleLabel } from './constants.js'
import { todayISO } from '../lib/format.js'
import { documentStepsFor, documentsForRequest, stageSettled, stepLock } from './documents.js'
import { paymentRequestsOf, processingPaymentAmount } from './paymentRequests.js'
import {
  canOpenRequest,
  openableRequests,
  requestAssignedTo,
  seesAllRecords,
  visibleProjects as scopedProjects,
  visibleRequests as scopedRequests,
} from './visibility.js'
import {
  alreadyActed,
  disbursed,
  invoiceOutstanding,
  lockedAmount,
  pendingLevel,
  requestTotal,
  userMayDecide,
} from './workflow.js'

export function currentUser(state) {
  return state.users.find((user) => user.id === state.sessionUserId) || null
}

export function person(state, id) {
  return state.users.find((user) => user.id === id) || null
}

export function personName(state, id) {
  return person(state, id)?.name || 'Unknown officer'
}

export function projectById(state, id) {
  return state.projects.find((project) => project.id === id) || null
}

export function supplierById(state, id) {
  return state.suppliers.find((supplier) => supplier.id === id) || null
}

export function supplierAccount(supplier) {
  if (!supplier) return { bankName: '', accountName: '', accountNumber: '', bankCode: '' }
  return {
    bankName: String(supplier.bankName || '').trim(),
    accountName: String(supplier.accountName || '').trim(),
    accountNumber: String(supplier.accountNumber || '').trim(),
    bankCode: String(supplier.bankCode || '').trim(),
  }
}

export function accountSummary(supplier) {
  const account = supplierAccount(supplier)
  return [account.bankName, account.accountNumber].filter(Boolean).join(' · ')
}

export function requestById(state, id) {
  return state.requests.find((request) => request.id === id) || null
}

export function visibleRequests(state, user) {
  return scopedRequests(state, user)
}

export function visibleProjects(state, user) {
  return scopedProjects(state, user)
}

export { canOpenRequest, openableRequests, requestAssignedTo, seesAllRecords }

export function quotesFor(state, requestId) {
  return state.quotations
    .filter((quote) => quote.requestId === requestId)
    .sort((a, b) => a.amount - b.amount)
}

export function ordersForRequest(state, requestId) {
  return state.orders.filter((order) => order.requestId === requestId)
}

export function invoicesForRequest(state, requestId) {
  return state.invoices.filter((invoice) => invoice.requestId === requestId)
}

export function paymentsForInvoice(state, invoiceId) {
  return state.payments.filter((payment) => payment.invoiceId === invoiceId)
}

const APPROVED_REQUEST = new Set(['approved', 'sourcing', 'recommended', 'po_issued', 'closed', 'completed', 'paused', 'abandoned'])

export function requestFigures(state, request) {
  if (!request) return { approved: 0, approvedStage: '', committed: 0, actual: 0, toBalance: 0, extra: 0, total: 0 }
  const orders = state.orders.filter((order) => order.requestId === request.id && order.status !== 'cancelled')
  const committed = orders.reduce((sum, order) => sum + Number(order.total), 0)
  const approvedQuote = state.quotations.find((quote) => quote.requestId === request.id && quote.status === 'approved')
  const storedApproved = request.approvedCost != null && request.approvedCost !== ''
  const approved = storedApproved
    ? Number(request.approvedCost) || 0
    : approvedQuote
      ? Number(approvedQuote.amount)
      : APPROVED_REQUEST.has(request.status) ? requestTotal(request) : 0
  const approvedStage = storedApproved
    ? (request.approvedCostStageLabel || (request.approvedCostSource === 'manual' ? 'Entered by creator' : ''))
    : approvedQuote
      ? 'Quotation approval'
      : ''
  const invoiceIds = new Set(
    state.invoices.filter((invoice) => invoice.requestId === request.id).map((invoice) => invoice.id),
  )
  const linkedPayments = state.payments.filter((payment) => payment.paymentRequestId && payment.requestId === request.id)
  const linkedPaid = linkedPayments.reduce((sum, payment) => sum + disbursed(payment), 0)
  const invoicePaid = state.payments
    .filter((payment) => invoiceIds.has(payment.invoiceId) && !payment.paymentRequestId)
    .reduce((sum, payment) => sum + disbursed(payment), 0)
  const recordedRequestIds = new Set(linkedPayments.filter((payment) => disbursed(payment) > 0).map((payment) => payment.paymentRequestId))
  const legacyPaid = paymentRequestsOf(request)
    .filter((item) => item.status === 'disbursed' && !item.archived && !recordedRequestIds.has(item.id))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const requestPaid = linkedPaid + legacyPaid
  const actual = invoicePaid + requestPaid
  const extra = processingPaymentAmount(request)
  return {
    approved,
    approvedStage,
    committed,
    actual,
    toBalance: approved - committed,
    extra,
    total: committed + extra + requestPaid,
  }
}

export function projectFigures(state, projectId) {
  const project = projectById(state, projectId)
  const orders = state.orders.filter((order) => order.projectId === projectId && order.status !== 'cancelled')
  const committed = orders.reduce((sum, order) => sum + Number(order.total), 0)
  const projectRequests = (state.requests || []).filter((request) => request.projectId === projectId)
  const requestIds = new Set(projectRequests.map((request) => request.id))
  const linkedPayments = state.payments.filter((payment) => payment.paymentRequestId && requestIds.has(payment.requestId))
  const linkedPaid = linkedPayments.reduce((sum, payment) => sum + disbursed(payment), 0)
  const recordedRequestIds = new Set(linkedPayments.filter((payment) => disbursed(payment) > 0).map((payment) => payment.paymentRequestId))
  const legacyPaid = projectRequests.reduce((sum, request) => (
    sum + paymentRequestsOf(request)
      .filter((item) => item.status === 'disbursed' && !item.archived && !recordedRequestIds.has(item.id))
      .reduce((inner, item) => inner + (Number(item.amount) || 0), 0)
  ), 0)
  const requestPaid = linkedPaid + legacyPaid
  const actual = state.payments
    .filter((payment) => payment.projectId === projectId && !payment.paymentRequestId)
    .reduce((sum, payment) => sum + disbursed(payment), 0) + requestPaid
  const approved = project?.budget || 0
  const extra = projectRequests.reduce((sum, request) => sum + processingPaymentAmount(request), 0)
  return {
    budget: approved,
    approved,
    committed,
    actual,
    outstanding: Math.max(0, committed - actual),
    available: approved - committed,
    toBalance: approved - committed,
    extra,
    total: committed + extra + requestPaid,
  }
}

export function effectiveInvoiceStatus(invoice, today = todayISO()) {
  if (!invoice) return 'submitted'
  if (['rejected', 'duplicate', 'held', 'paid', 'partially_paid'].includes(invoice.status)) return invoice.status
  if (invoiceOutstanding(invoice) > 0 && invoice.dueDate < today && ['approved', 'scheduled'].includes(invoice.status)) {
    return 'overdue'
  }
  return invoice.status
}

export function requestStage(state, request) {
  if (['saved', 'draft', 'returned', 'in_approval'].includes(request.status)) return 'request'
  if (['approved', 'sourcing', 'recommended'].includes(request.status)) return 'quotation'
  if (['rejected', 'cancelled'].includes(request.status)) return 'closed'
  if (['closed', 'completed', 'paused', 'abandoned'].includes(request.status) || request.closed) return 'close'
  const invoices = state.invoices.filter((invoice) => invoice.requestId === request.id && !['rejected', 'duplicate'].includes(invoice.status))
  const openVerification = state.verifications.some(
    (item) => item.requestId === request.id && item.status === 'assigned',
  )
  if (openVerification || invoices.some((invoice) => invoice.status === 'held')) return 'verify'
  if (!invoices.length) return 'po'
  if (invoices.some((invoice) => invoiceOutstanding(invoice) > 0)) return 'pay'
  return 'close'
}

export function flowCounts(state, user) {
  const counts = { request: 0, quotation: 0, po: 0, verify: 0, pay: 0, close: 0 }
  for (const request of openableRequests(state, user)) {
    if (['rejected', 'cancelled'].includes(request.status)) continue
    counts[requestStage(state, request)] += 1
  }
  return counts
}

function decisionTask(type, record, title, detail, href) {
  return { id: `${type}-${record.id}`, kind: 'decision', type, recordId: record.id, title, detail, href }
}

export function myTasks(state, user) {
  if (!user) return []
  const tasks = []
  const today = todayISO()

  for (const request of openableRequests(state, user)) {
    if ((request.oicId || request.requesterId) === user.id && (request.status === 'saved' || request.status === 'draft')) {
      tasks.push({ id: `saved-${request.id}`, kind: 'work', type: 'saved', recordId: request.id, title: `Open ${request.number}`, detail: request.title, href: `#/requests/${request.id}` })
    }
    if ((request.oicId || request.requesterId) === user.id && request.status === 'returned') {
      tasks.push({ id: `return-${request.id}`, kind: 'work', type: 'returned', recordId: request.id, title: `Revise ${request.number}`, detail: 'Returned with comments. Update the request.', href: `#/requests/${request.id}/edit` })
    }
    const level = request.status === 'in_approval' ? pendingLevel(request.approval?.levels) : null
    if (level && userMayDecide(state, user, level, request) && !alreadyActed(request.approval.levels, user)) {
      tasks.push(decisionTask('request', request, `Decide ${request.number}`, `${request.title} · ${roleLabel(level.role)} level · ${moneySafe(requestTotal(request))}`, `#/requests/${request.id}`))
    }
    const quoteLevel = request.status === 'recommended' ? pendingLevel(request.quoteApproval?.levels) : null
    if (quoteLevel && userMayDecide(state, user, quoteLevel, request) && !alreadyActed(request.quoteApproval.levels, user)) {
      tasks.push(decisionTask('quotation', request, `Quotation on ${request.number}`, request.title, `#/requests/${request.id}`))
    }
    if (['procurement', 'admin'].includes(user.role) && request.status === 'approved') {
      tasks.push({ id: `source-${request.id}`, kind: 'work', type: 'source', recordId: request.id, title: `Source ${request.number}`, detail: 'Approved. Collect supplier quotations.', href: `#/requests/${request.id}` })
    }
    if (['procurement', 'admin'].includes(user.role) && request.status === 'sourcing') {
      const count = state.quotations.filter((quote) => quote.requestId === request.id && quote.status === 'received').length
      tasks.push({
        id: `sourcing-${request.id}`,
        kind: 'work',
        type: 'sourcing',
        recordId: request.id,
        title: count >= 2 ? `Recommend a Quote for ${request.number}` : `Add Quotations to ${request.number}`,
        detail: count >= 2 ? `${count} offers are ready to compare.` : 'At least two quotations are required before a recommendation.',
        href: `#/requests/${request.id}`,
      })
    }
    if (['procurement', 'finance', 'admin'].includes(user.role) && request.status === 'po_issued') {
      const live = state.invoices.filter((invoice) => invoice.requestId === request.id && !['rejected', 'duplicate'].includes(invoice.status))
      if (!live.length) {
        tasks.push({ id: `invoice-${request.id}`, kind: 'work', type: 'invoice', recordId: request.id, title: `Record an Invoice for ${request.number}`, detail: 'The purchase order has been issued.', href: `#/invoices/new?request=${request.id}` })
      }
    }
    if (['procurement', 'finance', 'admin'].includes(user.role) && requestStage(state, request) === 'close' && request.status === 'po_issued') {
      tasks.push({ id: `close-${request.id}`, kind: 'work', type: 'close', recordId: request.id, title: `Close ${request.number}`, detail: 'Expenditure is complete and can be reconciled.', href: `#/requests/${request.id}` })
    }
  }

  for (const invoice of state.invoices) {
    if (!['finance', 'admin'].includes(user.role)) break
    if (invoice.status === 'duplicate') {
      tasks.push({ id: `dup-${invoice.id}`, kind: 'work', type: 'duplicate', recordId: invoice.id, title: `Review Duplicate ${invoice.reference}`, detail: 'Same supplier reference is already on file.', href: `#/invoices/${invoice.id}` })
    }
    if (invoice.status === 'mismatch' || invoice.status === 'submitted') {
      tasks.push({ id: `match-${invoice.id}`, kind: 'work', type: 'match', recordId: invoice.id, title: `Match ${invoice.reference}`, detail: invoice.matchNote, href: `#/invoices/${invoice.id}` })
    }
    if (['approved', 'partially_paid'].includes(invoice.status) && invoiceOutstanding(invoice) > lockedAmount(state, invoice.id) && invoice.dueDate <= today) {
      tasks.push({ id: `due-${invoice.id}`, kind: 'work', type: 'schedule', recordId: invoice.id, title: `Schedule ${invoice.reference}`, detail: invoice.dueDate < today ? 'Overdue and clear for a payment window.' : 'Due inside the current window.', href: '#/payments' })
    }
  }

  for (const verification of state.verifications) {
    if (verification.status === 'assigned' && (user.role === 'admin' || user.id === verification.assigneeId)) {
      const request = requestById(state, verification.requestId)
      tasks.push({ id: `ver-${verification.id}`, kind: 'work', type: 'verify', recordId: verification.id, title: `Verify ${verification.number}`, detail: request?.title || 'Delivery checklist', href: `#/projects/${verification.projectId}?verification=${verification.id}` })
    }
  }

  for (const schedule of state.schedules) {
    const level = schedule.status === 'pending_approval' ? pendingLevel(schedule.approval?.levels) : null
    if (level && userMayDecide(state, user, level) && !alreadyActed(schedule.approval.levels, user)) {
      tasks.push(decisionTask('schedule', schedule, `Authorise ${schedule.number}`, schedule.comment || 'Payment schedule', `#/payments/${schedule.id}`))
    }
  }

  for (const order of state.orders) {
    if (!order.increasePending) continue
    const level = { role: 'approver', status: 'pending', designatedUserId: state.policy.quotationApproverId }
    if (userMayDecide(state, user, level) || user.role === 'management') {
      tasks.push({ id: `inc-${order.id}`, kind: 'decision', type: 'increase', recordId: order.id, title: `Approve Increase on ${order.number}`, detail: order.increasePending.reason, href: `#/orders/${order.id}` })
    }
  }

  for (const payment of state.payments) {
    if (!['finance', 'admin'].includes(user.role)) break
    const remaining = Number(payment.approvedAmount) - disbursed(payment)
    if (payment.status === 'authorised' && remaining > 0) {
      tasks.push({ id: `confirm-${payment.id}`, kind: 'work', type: 'confirm', recordId: payment.id, title: `Record Payment ${payment.number}`, detail: 'Authorised. Record the bank confirmation and receipt.', href: `#/payments/${payment.id}` })
    }
    const failed = [...payment.notifications].reverse().find((item) => item.status === 'failed')
    const sentAfter = payment.notifications.some((item) => item.status === 'sent' && item.attempt > (failed?.attempt || 0))
    if (failed && !sentAfter && disbursed(payment) > 0) {
      tasks.push({ id: `retry-${payment.id}`, kind: 'work', type: 'notify', recordId: payment.id, title: `Retry Notice for ${payment.number}`, detail: failed.detail, href: `#/payments/${payment.id}` })
    }
  }

  return tasks
}

function assignedStageReviews(state, user) {
  if (!user) return []
  const rows = []
  for (const request of openableRequests(state, user)) {
    const files = documentsForRequest(state, request)
    for (const step of documentStepsFor(request)) {
      if (step.approverId !== user.id) continue
      const stepFiles = files.filter((file) => file.category === step.id)
      const reviewed = ['approved', 'rejected'].includes(step.decision) || stageSettled(request, step.id, stepFiles)
      const waiting = stepLock(state, request, step.id)
      rows.push({
        id: `stage-${request.id}-${step.id}`,
        kind: 'decision',
        type: 'document',
        recordId: request.id,
        stepId: step.id,
        title: step.label,
        stageLabel: step.label,
        requestNumber: request.number,
        detail: reviewed
          ? `${step.decision === 'rejected' ? 'Disapproved' : 'Reviewed'} · ${request.title}`
          : waiting
            ? `Waiting for ${waiting} · ${request.title}`
            : `Review this stage · ${request.title}`,
        href: `#/requests/${request.id}`,
        at: step.decidedAt || request.updatedAt || request.createdAt,
        settled: reviewed,
        waiting: Boolean(waiting),
      })
    }
  }
  return rows
}

export function pendingItems(state, user) {
  const decisions = myTasks(state, user).filter((task) => task.kind === 'decision' || task.type === 'verify')
  const reviews = assignedStageReviews(state, user).filter((row) => !row.settled && !row.waiting)
  return [...reviews, ...decisions]
}

export function assignedItems(state, user) {
  if (!user) return []
  const rows = []
  const seen = new Set()
  const push = (row) => {
    if (!row?.id || seen.has(row.id)) return
    seen.add(row.id)
    rows.push(row)
  }

  for (const row of assignedStageReviews(state, user)) {
    if (row.settled) continue
    push({
      ...row,
      kind: 'document',
      sourceAt: row.at,
    })
  }

  const pendingRequestIds = new Set(
    pendingItems(state, user)
      .filter((task) => task.type === 'request' || task.type === 'quotation')
      .map((task) => task.recordId),
  )

  for (const request of openableRequests(state, user)) {
    const levels = [...(request.approval?.levels || []), ...(request.quoteApproval?.levels || [])]
    const designated = levels.some((level) => level.designatedUserId === user.id && (!level.status || level.status === 'pending'))
    if (!designated || pendingRequestIds.has(request.id)) continue
    push({
      id: `assigned-request-${request.id}`,
      kind: 'request',
      type: request.status === 'recommended' ? 'quotation' : 'request',
      recordId: request.id,
      title: request.title,
      requestNumber: request.number,
      detail: 'Request assigned to you',
      href: `#/requests/${request.id}`,
      sourceAt: request.updatedAt || request.createdAt,
    })
  }

  for (const task of pendingItems(state, user)) {
    if (task.type === 'document') continue
    const request = task.type === 'request' || task.type === 'quotation' ? requestById(state, task.recordId) : null
    const verification = task.type === 'verify' ? (state.verifications || []).find((item) => item.id === task.recordId) : null
    const verificationRequest = verification ? requestById(state, verification.requestId) : null
    push({
      ...task,
      kind: task.type === 'document' ? 'document' : 'request',
      requestNumber: request?.number || verificationRequest?.number || '',
      sourceAt: request?.updatedAt || request?.createdAt || verification?.assignedAt || verification?.createdAt || '',
    })
  }

  return rows
}

export function decidedItems(state, user) {
  if (!user) return []
  const rows = []
  const push = (row) => {
    if (row.at) rows.push(row)
  }
  for (const request of state.requests) {
    const levels = [...(request.approval?.levels || []), ...(request.quoteApproval?.levels || [])]
    for (const level of levels) {
      if (level.actorId !== user.id || level.status === 'pending') continue
      const outcome = level.status === 'approved' ? 'Approved' : level.status === 'returned' ? 'Returned' : 'Rejected'
      push({
        id: `${request.id}-${level.role}-${level.at}`,
        at: level.at,
        title: request.number,
        detail: `${outcome} · ${request.title}`,
        href: `#/requests/${request.id}`,
      })
    }
  }
  for (const schedule of state.schedules) {
    for (const level of schedule.approval?.levels || []) {
      if (level.actorId !== user.id || level.status === 'pending') continue
      push({
        id: `${schedule.id}-${level.at}`,
        at: level.at,
        title: schedule.number,
        detail: level.status === 'approved' ? 'Payment authorised' : 'Payment refused',
        href: `#/payments/${schedule.id}`,
      })
    }
  }
  for (const verification of state.verifications) {
    if (verification.decidedBy !== user.id) continue
    push({
      id: verification.id,
      at: verification.decidedAt,
      title: verification.number,
      detail: verification.status === 'approved' ? 'Delivery accepted' : 'Delivery refused',
      href: `#/projects/${verification.projectId}?verification=${verification.id}`,
    })
  }
  for (const row of assignedStageReviews(state, user)) {
    if (!row.settled) continue
    push({
      id: row.id,
      at: row.at,
      title: row.title,
      detail: row.detail,
      href: row.href,
    })
  }
  return rows.sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

export function departmentRollup(state) {
  const names = new Set([
    ...state.projects.map((project) => project.department),
    ...state.requests.map((request) => request.department),
  ])
  return [...names].sort().map((department) => {
    const requests = state.requests.filter((request) => request.department === department)
    const open = requests.filter((request) => !['closed', 'rejected', 'cancelled', 'completed', 'paused', 'abandoned'].includes(request.status) && !request.closed).length
    const projects = state.projects.filter((project) => project.department === department)
    const figures = projects.map((project) => projectFigures(state, project.id))
    return {
      department,
      requests: requests.length,
      open,
      committed: figures.reduce((sum, item) => sum + item.committed, 0),
      actual: figures.reduce((sum, item) => sum + item.actual, 0),
      total: figures.reduce((sum, item) => sum + item.total, 0),
    }
  })
}

function moneySafe(value) {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value || 0)
}

export function searchRecords(state, query) {
  const needle = query.trim().toLowerCase()
  if (needle.length < 2) return []
  const hits = []
  const push = (href, label, hint) => {
    if (`${label} ${hint}`.toLowerCase().includes(needle)) hits.push({ href, label, hint })
  }
  const user = currentUser(state)
  state.requests.forEach((request) => {
    if (request.listedOnly || (user && !canOpenRequest(state, user, request))) return
    push(`#/requests/${request.id}`, request.number, request.title)
  })
  state.orders.forEach((order) => push(`#/orders/${order.id}`, order.number, supplierById(state, order.supplierId)?.name || 'Purchase order'))
  state.invoices.forEach((invoice) => push(`#/invoices/${invoice.id}`, invoice.reference, supplierById(state, invoice.supplierId)?.name || 'Invoice'))
  state.suppliers.forEach((supplier) => {
    if (supplier.status === 'inactive' && user && !['admin', 'management'].includes(user.role)) return
    push(`#/suppliers/${supplier.id}`, supplier.name, supplier.category)
  })
  state.payments.forEach((payment) => push(`#/payments/${payment.id}`, payment.number, supplierById(state, payment.supplierId)?.name || 'Payment'))
  return hits.slice(0, 8)
}

export function dashboardStats(state, user) {
  const requests = openableRequests(state, user)
  const open = requests.filter((request) => !['closed', 'rejected', 'cancelled', 'completed', 'paused', 'abandoned'].includes(request.status) && !request.closed).length
  const tasks = myTasks(state, user)
  const quotesWaiting = state.requests.filter((request) => request.status === 'recommended').length
  const openOrders = state.orders.filter((order) => order.status === 'issued').length
  const today = todayISO()
  const overdue = state.invoices.filter((invoice) => effectiveInvoiceStatus(invoice, today) === 'overdue')
  const overdueValue = overdue.reduce((sum, invoice) => sum + invoiceOutstanding(invoice), 0)
  return {
    open,
    tasks: tasks.length,
    decisions: tasks.filter((task) => task.kind === 'decision').length,
    quotesWaiting,
    openOrders,
    overdue: overdue.length,
    overdueValue,
  }
}
