import { documentStepsFor } from './documents.js'

function isAccountsUser(user) {
  return Boolean(user && user.active !== false && (user.role === 'finance' || user.department === 'Finance' || user.department === 'Accounts'))
}

export const PAYMENT_REQUEST_KINDS = [
  { id: 'part', label: 'Part payment' },
  { id: 'full', label: 'Full payment' },
]

export const PAYMENT_REQUEST_RECORD_STATUSES = ['pending', 'scheduled', 'returned', 'processing', 'disbursed']

export const PAYMENT_REQUEST_STATUS = {
  pending: { label: 'Pending', tone: 'warn' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  returned: { label: 'Returned', tone: 'bad' },
  processing: { label: 'Processing', tone: 'teal' },
  disbursed: { label: 'Disbursed', tone: 'good' },
  archived: { label: 'Archived', tone: 'neutral' },
}

export const OPEN_PAYMENT_REQUEST_RECORD_STATUSES = ['pending']

export const SCHEDULED_PAYMENT_REQUEST_STATUSES = ['scheduled', 'processing', 'disbursed']

export const SCHEDULE_TYPES = [
  { id: 'one-off', label: 'One-off' },
  { id: 'recurrent', label: 'Recurrent' },
]

export const RECURRENCE_FREQUENCIES = [
  { id: 'daily', label: 'Everyday' },
  { id: 'weekly', label: 'Every week' },
  { id: 'biweekly', label: 'Every 2 weeks' },
  { id: 'monthly', label: 'Every month' },
]

export const WEEKDAYS = [
  { id: 1, label: 'Monday' },
  { id: 2, label: 'Tuesday' },
  { id: 3, label: 'Wednesday' },
  { id: 4, label: 'Thursday' },
  { id: 5, label: 'Friday' },
  { id: 6, label: 'Saturday' },
  { id: 0, label: 'Sunday' },
]

export const MONTH_DATES = Array.from({ length: 31 }, (_, index) => index + 1)

export function paymentRequestsOf(request) {
  return Array.isArray(request?.paymentRequests) ? request.paymentRequests : []
}

export function allPaymentRequests(state) {
  return (state?.requests || []).flatMap((request) => (
    paymentRequestsOf(request).map((item) => ({ ...item, requestId: request.id, requestNumber: request.number, requestTitle: request.title, projectId: request.projectId, department: request.department, requesterId: request.requesterId }))
  ))
}

export function pendingPaymentRequestRecords(state) {
  return allPaymentRequests(state).filter((item) => item.status === 'pending' && !item.archived)
}

export function pendingPaymentRequestCount(state) {
  return pendingPaymentRequestRecords(state).length
}

export function scheduledPaymentRequests(state) {
  return allPaymentRequests(state).filter((item) => SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status) && !item.archived)
}

export function scheduledPaymentAmount(request) {
  return paymentRequestsOf(request)
    .filter((item) => SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status) && !item.archived)
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
}

export function canCreatePaymentRequest(user, request) {
  if (!user || user.active === false || !request || request.archived || request.listedOnly) return false
  return user.role === 'admin' || request.requesterId === user.id
}

export function canDeletePaymentRequest(user, request, paymentRequest) {
  if (!canCreatePaymentRequest(user, request) || !paymentRequest) return false
  return paymentRequest.status === 'pending' && !paymentRequest.archived
}

export function canSetPaymentRequestStatus(user, request) {
  if (!user || user.active === false || !request || request.archived) return false
  return user.role === 'admin' || isAccountsUser(user)
}

export function canSchedulePaymentRequest(user, request, paymentRequest) {
  return canSetPaymentRequestStatus(user, request) && paymentRequest?.status === 'pending' && !paymentRequest.archived
}

export function canReturnPaymentRequestRecord(user, request, paymentRequest) {
  return canSetPaymentRequestStatus(user, request) && paymentRequest?.status === 'pending' && !paymentRequest.archived
}

export function canManageReturnedPaymentRequest(user, request, paymentRequest) {
  if (!user || user.active === false || !request || request.archived || !paymentRequest) return false
  if (paymentRequest.status !== 'returned' || paymentRequest.archived) return false
  return user.role === 'admin' || paymentRequest.createdBy === user.id || request.requesterId === user.id
}

export function invoiceStagesFor(request) {
  return documentStepsFor(request).map((step) => ({
    id: step.id,
    label: step.label,
    approved: step.decision === 'approved',
  }))
}

function uniqueNumbers(values, min, max) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value >= min && value <= max))]
    .sort((a, b) => a - b)
}

export function parsePaymentSchedule(payload) {
  const scheduleType = payload?.scheduleType === 'recurrent' ? 'recurrent' : payload?.scheduleType === 'one-off' ? 'one-off' : ''
  if (!scheduleType) return { error: 'Choose one-off or recurrent.' }
  if (scheduleType === 'one-off') {
    const scheduleDate = String(payload?.scheduleDate || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleDate)) return { error: 'Choose the payment date.' }
    return {
      schedule: {
        scheduleType,
        scheduleDate,
        recurrence: { frequency: '', weekdays: [], monthDays: [] },
      },
    }
  }
  const frequency = RECURRENCE_FREQUENCIES.some((item) => item.id === payload?.frequency) ? payload.frequency : ''
  if (!frequency) return { error: 'Choose how often this payment repeats.' }
  const weekdays = uniqueNumbers(payload?.weekdays, 0, 6)
  const monthDays = uniqueNumbers(payload?.monthDays, 1, 31)
  if ((frequency === 'weekly' || frequency === 'biweekly') && !weekdays.length) {
    return { error: 'Choose the day or days of the week.' }
  }
  if (frequency === 'monthly' && !monthDays.length) return { error: 'Choose the date or dates of the month.' }
  return {
    schedule: {
      scheduleType,
      scheduleDate: '',
      recurrence: {
        frequency,
        weekdays: frequency === 'weekly' || frequency === 'biweekly' ? weekdays : [],
        monthDays: frequency === 'monthly' ? monthDays : [],
      },
    },
  }
}

function weekdayLabels(ids) {
  return WEEKDAYS.filter((day) => ids.includes(day.id)).map((day) => day.label)
}

export function paymentScheduleLabel(item) {
  if (!item || item.scheduleType === 'one-off') {
    return item?.scheduleDate ? `One-off · ${item.scheduleDate}` : 'One-off'
  }
  if (item.scheduleType !== 'recurrent') return ''
  const frequency = item.recurrence?.frequency
  if (frequency === 'daily') return 'Recurrent · Everyday'
  if (frequency === 'weekly' || frequency === 'biweekly') {
    const days = weekdayLabels(item.recurrence?.weekdays || [])
    const prefix = frequency === 'weekly' ? 'Every week' : 'Every 2 weeks'
    return days.length ? `Recurrent · ${prefix} · ${days.join(', ')}` : `Recurrent · ${prefix}`
  }
  if (frequency === 'monthly') {
    const dates = item.recurrence?.monthDays || []
    return dates.length ? `Recurrent · Every month · ${dates.join(', ')}` : 'Recurrent · Every month'
  }
  return 'Recurrent'
}

export function normalizePaymentRequest(item) {
  const status = PAYMENT_REQUEST_RECORD_STATUSES.includes(item?.status) ? item.status : 'pending'
  const kind = item?.kind === 'full' ? 'full' : 'part'
  const scheduleType = item?.scheduleType === 'recurrent' ? 'recurrent' : item?.scheduleType === 'one-off' ? 'one-off' : ''
  const frequency = RECURRENCE_FREQUENCIES.some((entry) => entry.id === item?.recurrence?.frequency) ? item.recurrence.frequency : ''
  return {
    id: String(item?.id || ''),
    number: String(item?.number || ''),
    amount: Number(item?.amount) || 0,
    kind,
    reason: String(item?.reason || '').trim(),
    invoiceApproved: Boolean(item?.invoiceApproved),
    invoiceStageId: String(item?.invoiceStageId || '').trim(),
    invoiceStageLabel: String(item?.invoiceStageLabel || '').trim(),
    supplierId: String(item?.supplierId || '').trim(),
    vendorName: String(item?.vendorName || '').trim(),
    bankName: String(item?.bankName || '').trim(),
    accountName: String(item?.accountName || '').trim(),
    accountNumber: String(item?.accountNumber || '').trim(),
    bankCode: String(item?.bankCode || '').trim(),
    paymentDetails: String(item?.paymentDetails || '').trim(),
    expectedDate: String(item?.expectedDate || '').trim(),
    note: String(item?.note || '').trim(),
    status,
    returnNote: String(item?.returnNote || '').trim(),
    archived: Boolean(item?.archived),
    archivedAt: item?.archivedAt || null,
    archivedBy: item?.archivedBy || null,
    scheduleType,
    scheduleDate: String(item?.scheduleDate || '').trim(),
    recurrence: {
      frequency,
      weekdays: uniqueNumbers(item?.recurrence?.weekdays, 0, 6),
      monthDays: uniqueNumbers(item?.recurrence?.monthDays, 1, 31),
    },
    createdBy: item?.createdBy || null,
    createdAt: item?.createdAt || null,
    statusBy: item?.statusBy || null,
    statusAt: item?.statusAt || null,
  }
}

export function paymentRequestKindLabel(kind) {
  return PAYMENT_REQUEST_KINDS.find((item) => item.id === kind)?.label || 'Part payment'
}

export function paymentRequestDisplayStatus(item) {
  return item?.archived ? 'archived' : item?.status
}
