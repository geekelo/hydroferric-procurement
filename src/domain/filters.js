// Filter terms and derived dates shared by the procurement and accounts lists.

export const PAYMENT_WINDOWS = [
  { id: 'month', label: 'All payments for this month' },
  { id: 'today', label: 'Payments for today' },
  { id: 'tomorrow', label: 'Payments for tomorrow' },
  { id: 'week', label: 'Payments for this week' },
  { id: 'nextweek', label: 'Payments for next week' },
]

function padDay(value) {
  return String(value).padStart(2, '0')
}

function isoFromDate(date) {
  return `${date.getFullYear()}-${padDay(date.getMonth() + 1)}-${padDay(date.getDate())}`
}

function startOfWeek(date) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const day = next.getDay()
  next.setDate(next.getDate() + (day === 0 ? -6 : 1 - day))
  return next
}

export function paymentWindowRange(id, today = new Date()) {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (id === 'today') {
    const iso = isoFromDate(day)
    return { from: iso, to: iso }
  }
  if (id === 'tomorrow') {
    const next = new Date(day)
    next.setDate(day.getDate() + 1)
    const iso = isoFromDate(next)
    return { from: iso, to: iso }
  }
  if (id === 'week' || id === 'nextweek') {
    const start = startOfWeek(day)
    if (id === 'nextweek') start.setDate(start.getDate() + 7)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    return { from: isoFromDate(start), to: isoFromDate(end) }
  }
  const from = new Date(day.getFullYear(), day.getMonth(), 1)
  const to = new Date(day.getFullYear(), day.getMonth() + 1, 0)
  return { from: isoFromDate(from), to: isoFromDate(to) }
}

export function dateInRange(value, from, to) {
  const day = String(value || '').slice(0, 10)
  if (!from && !to) return true
  if (!day) return false
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}

export const PAYMENT_TERMS = [
  { id: 'daily', label: 'Paid daily' },
  { id: 'weekly', label: 'Paid weekly' },
  { id: 'every2weeks', label: 'Every 2 weeks' },
  { id: 'every3weeks', label: 'Every 3 weeks' },
  { id: 'monthly', label: 'Paid monthly' },
  { id: 'eom', label: 'At the end of the month' },
  { id: 'yearly', label: 'Paid yearly' },
  { id: 'nextweek', label: 'In the next week' },
  { id: 'next2weeks', label: 'In the next 2 weeks' },
  { id: 'days', label: 'In number of days' },
]

export function paymentTermLabel(supplier) {
  const term = PAYMENT_TERMS.find((item) => item.id === supplier?.paymentTerms)
  if (!term) return '—'
  if (term.id === 'days') return supplier.paymentDays ? `${supplier.paymentDays} days` : term.label
  return term.label
}

// A supplier matches when it has the chosen term, and, for "in number of days", the chosen day count (if one is given).
export function supplierTermMatches(supplier, terms, days) {
  if (!terms) return true
  if (supplier?.paymentTerms !== terms) return false
  if (terms === 'days' && days) return Number(supplier.paymentDays) === Number(days)
  return true
}

const SIGNED = new Set(['approved'])

function dayOf(value) {
  return value ? String(value).slice(0, 10) : ''
}

// Start: execution start date, then the day the request was submitted.
// End: execution end date. Closed: execution closed date, then the day the request was closed.
export function requestDates(state, request) {
  const submitted = request.history?.find((entry) => /^Request submitted|^Request resubmitted/.test(entry.action))
  const start = dayOf(request.executionStartDate) || dayOf(submitted?.at || request.createdAt)
  const invoiceIds = new Set((state.invoices || []).filter((invoice) => invoice.requestId === request.id).map((invoice) => invoice.id))
  const paidDays = (state.payments || [])
    .filter((payment) => invoiceIds.has(payment.invoiceId) || payment.requestId === request.id)
    .flatMap((payment) => (payment.disbursements || []).map((entry) => dayOf(entry.date)))
    .filter(Boolean)
    .sort()
  const firstPaid = paidDays[0] || ''
  const signoffs = [
    ...(request.approval?.levels || []),
    ...(request.quoteApproval?.levels || []),
  ].filter((level) => SIGNED.has(level.status) && level.at).map((level) => dayOf(level.at))
  const verified = (state.verifications || [])
    .filter((item) => item.requestId === request.id && item.status === 'approved' && item.decidedAt)
    .map((item) => dayOf(item.decidedAt))
  const beforePayment = [...signoffs, ...verified].filter((day) => !firstPaid || day <= firstPaid).sort()
  return {
    start,
    end: dayOf(request.executionEndDate) || beforePayment.at(-1) || '',
    paid: dayOf(request.executionClosedDate) || dayOf(request.closedAt) || paidDays.at(-1) || '',
    closed: dayOf(request.executionClosedDate) || dayOf(request.closedAt) || '',
  }
}

export function requestInStartClosedRange(state, request, from, to) {
  const dates = requestDates(state, request)
  if (from && (!dates.start || dates.start < from)) return false
  if (to && (!dates.closed || dates.closed > to)) return false
  return true
}

// Suppliers that quoted on, were recommended for, or were issued an order for the request.
export function requestVendorIds(state, request) {
  const ids = new Set()
  for (const quote of state.quotations || []) {
    if (quote.requestId === request.id && ['received', 'recommended', 'approved'].includes(quote.status)) ids.add(quote.supplierId)
  }
  for (const order of state.orders || []) {
    if (order.requestId === request.id && order.status !== 'cancelled') ids.add(order.supplierId)
  }
  for (const item of request.paymentRequests || []) {
    if (item.supplierId) ids.add(item.supplierId)
  }
  return ids
}

export function requestVendorLabels(state, request) {
  const names = new Set()
  for (const id of requestVendorIds(state, request)) {
    const name = (state.suppliers || []).find((item) => item.id === id)?.name
    if (name) names.add(name)
  }
  for (const item of request.paymentRequests || []) {
    if (item.vendorName) names.add(item.vendorName)
  }
  return [...names]
}

export function requestHasVendor(state, request, vendor) {
  if (!vendor) return true
  if (requestVendorIds(state, request).has(vendor)) return true
  const labels = requestVendorLabels(state, request).map((name) => name.toLowerCase())
  if (labels.includes(String(vendor).toLowerCase())) return true
  const supplier = (state.suppliers || []).find((item) => item.id === vendor)
  return Boolean(supplier && labels.includes(String(supplier.name || '').toLowerCase()))
}

// A request matches a payment term when any supplier that quoted on it, or was ordered from, has that term.
export function requestTermMatches(state, request, terms, days) {
  if (!terms) return true
  return [...requestVendorIds(state, request)].some((id) => supplierTermMatches(state.suppliers.find((item) => item.id === id), terms, days))
}

export function vesselsOf(requests) {
  return [...new Set(requests.map((request) => String(request.vessel || '').trim()).filter(Boolean))].sort()
}

export function requestMatches(state, request, { keyword = '', from = '', to = '', vessel = '', vendor = '' }) {
  const needle = keyword.trim().toLowerCase()
  if (needle) {
    const vendors = requestVendorLabels(state, request)
    const text = [request.number, request.title, request.vessel || '', ...vendors].join(' ').toLowerCase()
    if (!text.includes(needle)) return false
  }
  const { start } = requestDates(state, request)
  if (from && (!start || start < from)) return false
  if (to && (!start || start > to)) return false
  if (vessel && request.vessel !== vessel) return false
  if (vendor && !requestHasVendor(state, request, vendor)) return false
  return true
}
