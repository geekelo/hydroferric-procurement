import { todayISO } from '../lib/format.js'
import { isRequestOfficer } from './desk.js'
import { documentStepsFor } from './documents.js'

function isAccountsUser(user) {
  return Boolean(user && user.active !== false && (user.role === 'finance' || user.department === 'Finance' || user.department === 'Accounts'))
}

export const PAYMENT_REQUEST_KINDS = [
  { id: 'part', label: 'Part payment' },
  { id: 'full', label: 'Full payment' },
  { id: 'extra', label: 'Extra payment' },
  { id: 'miscellaneous', label: 'Miscellaneous' },
]

export function isPaymentRequestKind(kind) {
  return PAYMENT_REQUEST_KINDS.some((item) => item.id === kind)
}

export function paymentRequestKind(kind) {
  return isPaymentRequestKind(kind) ? kind : 'part'
}

export const PAYMENT_REQUEST_RECORD_STATUSES = ['pending', 'scheduled', 'returned', 'processing', 'disbursed', 'declined', 'confirmed']

export const PAYMENT_REQUEST_STATUS = {
  pending: { label: 'Pending', tone: 'warn' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  returned: { label: 'Returned', tone: 'bad' },
  processing: { label: 'Processing', tone: 'teal' },
  disbursed: { label: 'Paid', tone: 'good' },
  declined: { label: 'Declined', tone: 'bad' },
  confirmed: { label: 'Confirmed', tone: 'good' },
  archived: { label: 'Archived', tone: 'neutral' },
}

export const PAYMENT_INSTANCE_STATUS = {
  scheduled: { label: 'Scheduled', tone: 'info' },
  processing: { label: 'Processing', tone: 'teal' },
  paid: { label: 'Paid', tone: 'good' },
  declined: { label: 'Declined', tone: 'bad' },
}

export const PAYMENT_ACCOUNT_STATUS = {
  resumed: { label: 'Resumed', tone: 'good' },
  stopped: { label: 'Stopped', tone: 'warn' },
  processing: { label: 'Processing', tone: 'teal' },
}

export const OPEN_PAYMENT_REQUEST_RECORD_STATUSES = ['pending']

export const CONFIRMED_PAYMENT_REQUEST_STATUSES = ['scheduled', 'processing', 'disbursed', 'declined', 'confirmed']

export const SCHEDULED_PAYMENT_REQUEST_STATUSES = ['scheduled', 'processing', 'disbursed']

export const CONFIRMED_ACCOUNT_FILTERS = ['resumed', 'stopped', 'processing']

export const SCHEDULE_TYPES = [
  { id: 'one-off', label: 'One time' },
  { id: 'recurrent', label: 'Recurrent' },
  { id: 'immediate', label: 'Immediate' },
]

export const RECURRENCE_FREQUENCIES = [
  { id: 'daily', label: 'Everyday' },
  { id: 'weekly', label: 'Every week' },
  { id: 'biweekly', label: 'Every 2 weeks' },
  { id: 'monthly', label: 'Every month' },
  { id: 'mid-month', label: 'Every Mid-month' },
  { id: 'end-of-month', label: 'Every end of month payment' },
  { id: 'month-day', label: 'Every particular day of the month' },
]

const STORED_RECURRENCE_FREQUENCIES = [
  { id: 'friday', label: 'Friday Payment' },
  { id: 'other', label: 'Other payment terms' },
]

const WEEKDAY_NAMES = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
}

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

export function paymentRequestReadyForAccounts(request, item) {
  const stageId = String(item?.invoiceStageId || '').trim()
  if (!stageId) return true
  const step = documentStepsFor(request).find((entry) => entry.id === stageId)
  return step?.decision === 'approved'
}

export function pendingPaymentRequestRecords(state) {
  return allPaymentRequests(state).filter((item) => {
    if (item.status !== 'pending' || item.archived) return false
    const request = (state?.requests || []).find((row) => row.id === item.requestId)
    return paymentRequestReadyForAccounts(request, item)
  })
}

export function pendingPaymentRequestCount(state) {
  return pendingPaymentRequestRecords(state).length
}

export function paymentIsDeleted(item) {
  return Boolean(item?.paymentDeleted)
}

export function paymentIsStopped(item) {
  return Boolean(item?.paymentStopped || item?.recurrenceStopped)
}

export function isPaymentRequestInstance(item) {
  const id = String(item?.id || '')
  const seriesId = String(item?.seriesId || '')
  return Boolean(id && seriesId && seriesId !== id)
}

export function isPaymentRequestParent(item) {
  return Boolean(item) && !isPaymentRequestInstance(item)
}

export function paymentRequestIsConfirmed(item) {
  return CONFIRMED_PAYMENT_REQUEST_STATUSES.includes(item?.status)
}

export function paymentRequestParentStatus(item) {
  if (!item) return 'pending'
  if (item.archived) return 'archived'
  if (item.status === 'pending') return 'pending'
  if (item.status === 'returned') return 'returned'
  if (paymentRequestIsConfirmed(item)) return 'confirmed'
  return item.status || 'pending'
}

export function paymentInstanceDisplayStatus(item) {
  if (item?.status === 'disbursed') return 'paid'
  if (item?.status === 'declined' || item?.status === 'returned') return 'declined'
  if (item?.status === 'processing') return 'processing'
  if (item?.status === 'scheduled' || item?.status === 'confirmed') return 'scheduled'
  return item?.status || 'scheduled'
}

export function paymentRequestParentsOf(request) {
  return paymentRequestsOf(request).filter(isPaymentRequestParent)
}

export function parentPaymentRequests(state) {
  return allPaymentRequests(state).filter(isPaymentRequestParent)
}

export function paymentRequestParentOf(request, item) {
  if (!item) return null
  const seriesId = paymentSeriesId(item)
  return paymentRequestsOf(request).find((row) => row.id === seriesId) || item
}

export function paymentRequestInstances(request, item) {
  return seriesPaymentRequests(request, item).filter((row) => !row.archived && (paymentRequestIsConfirmed(row) || row.status === 'declined'))
}

export function paymentRequestAccountStatus(request, item) {
  const parent = paymentRequestParentOf(request, item) || item
  const instances = paymentRequestInstances(request, parent)
  if (paymentIsStopped(parent) || instances.some(paymentIsStopped)) return 'stopped'
  if (instances.some((row) => row.status === 'processing')) return 'processing'
  return 'resumed'
}

export function scheduledPaymentRequests(state) {
  return allPaymentRequests(state).filter((item) => SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status) && !item.archived && !paymentIsDeleted(item))
}

export function scheduledOnlyPaymentRequests(state) {
  return allPaymentRequests(state).filter((item) => item.status === 'scheduled' && !item.archived && !paymentIsDeleted(item) && !paymentIsStopped(item))
}

export function payingPaymentRequests(state) {
  return allPaymentRequests(state).filter((item) => item.status === 'processing' && !item.archived && !paymentIsDeleted(item) && !paymentIsStopped(item))
}

export function disbursedPaymentRequests(state) {
  return allPaymentRequests(state).filter((item) => item.status === 'disbursed' && !item.archived && !paymentIsDeleted(item))
}

export function scheduledPaymentAmount(request) {
  return paymentRequestsOf(request)
    .filter((item) => SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status) && !item.archived && !paymentIsDeleted(item))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
}

export function processingPaymentAmount(request) {
  return paymentRequestsOf(request)
    .filter((item) => ['scheduled', 'processing'].includes(item.status) && !item.archived && !paymentIsDeleted(item))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
}

export function paidPaymentRequestAmount(request) {
  return paymentRequestsOf(request)
    .filter((item) => item.status === 'disbursed' && !item.archived && !paymentIsDeleted(item))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
}

export function canCreatePaymentRequest(user, request) {
  if (!user || user.active === false || !request || request.archived || request.closed || ['completed', 'paused', 'abandoned', 'closed'].includes(request.status) || request.listedOnly) return false
  return user.role === 'admin' || isRequestOfficer(user, request)
}

export function canAddAnotherSchedule(user, request, paymentRequest) {
  if (!user || user.active === false || !request || request.archived || request.listedOnly || !paymentRequest) return false
  if (paymentRequest.archived || paymentIsDeleted(paymentRequest)) return false
  if (!paymentRequestIsConfirmed(paymentRequest)) return false
  return user.role === 'admin' || user.role === 'finance' || user.department === 'Finance' || user.department === 'Accounts'
}

export function canDeletePaymentRequest(user, request, paymentRequest) {
  if (!canCreatePaymentRequest(user, request) || !paymentRequest) return false
  return paymentRequest.status === 'pending' && !paymentRequest.archived
}

export function canDeletePayment(user) {
  return Boolean(user && user.active !== false && (user.role === 'admin' || user.role === 'management'))
}

export function paymentSeriesId(item) {
  return String(item?.seriesId || item?.id || '')
}

export function seriesPaymentRequests(request, item) {
  const seriesId = paymentSeriesId(item)
  return paymentRequestsOf(request)
    .filter((row) => paymentSeriesId(row) === seriesId)
    .sort((a, b) => String(a.scheduleDate || a.expectedDate || '').localeCompare(String(b.scheduleDate || b.expectedDate || '')))
}

export function currentSeriesInstance(request, item) {
  const open = seriesPaymentRequests(request, item).filter((row) => !row.archived && !paymentIsDeleted(row))
  return open[open.length - 1] || item
}

export function canManagePaymentSchedule(user, request) {
  return canSetPaymentRequestStatus(user, request)
}

export function canChangePaymentSchedule(user, request, paymentRequest) {
  if (!canManagePaymentSchedule(user, request) || !paymentRequest || paymentRequest.archived || paymentIsDeleted(paymentRequest) || paymentIsStopped(paymentRequest)) return false
  return paymentRequest.status === 'scheduled'
}

export function canChangeRecurrentPayment(user, request, paymentRequest) {
  return canStopConfirmedPayment(user, request, paymentRequest)
}

export function canStopConfirmedPayment(user, request, paymentRequest) {
  if (!canManagePaymentSchedule(user, request) || !paymentRequest || paymentRequest.archived || paymentIsDeleted(paymentRequest)) return false
  const parent = paymentRequestParentOf(request, paymentRequest) || paymentRequest
  if (!paymentRequestIsConfirmed(parent) && !paymentRequestIsConfirmed(paymentRequest)) return false
  return !paymentIsStopped(parent) && !paymentIsStopped(paymentRequest)
}

export function canResumeConfirmedPayment(user, request, paymentRequest) {
  if (!canManagePaymentSchedule(user, request) || !paymentRequest || paymentRequest.archived || paymentIsDeleted(paymentRequest)) return false
  const parent = paymentRequestParentOf(request, paymentRequest) || paymentRequest
  if (!paymentRequestIsConfirmed(parent) && !paymentRequestIsConfirmed(paymentRequest)) return false
  return paymentIsStopped(parent) || paymentIsStopped(paymentRequest)
}

export function canPayPaymentRequest(user, request, paymentRequest) {
  if (!canSetPaymentRequestStatus(user, request) || !paymentRequest || paymentRequest.archived || paymentIsDeleted(paymentRequest) || paymentIsStopped(paymentRequest)) return false
  return paymentRequest.status === 'scheduled' || paymentRequest.status === 'processing'
}

export function canDeclineScheduledPayment(user, request, paymentRequest) {
  if (!canSetPaymentRequestStatus(user, request) || !paymentRequest || paymentRequest.archived || paymentIsDeleted(paymentRequest) || paymentIsStopped(paymentRequest)) return false
  return paymentRequest.status === 'scheduled'
}

export function canSetPaymentRequestStatus(user, request) {
  if (!user || user.active === false || !request || request.archived) return false
  return user.role === 'admin' || isAccountsUser(user)
}

export function canSchedulePaymentRequest(user, request, paymentRequest) {
  return canSetPaymentRequestStatus(user, request) && paymentRequest?.status === 'pending' && !paymentRequest.archived && paymentRequestReadyForAccounts(request, paymentRequest)
}

export function canReturnPaymentRequestRecord(user, request, paymentRequest) {
  return canSetPaymentRequestStatus(user, request) && paymentRequest?.status === 'pending' && !paymentRequest.archived && paymentRequestReadyForAccounts(request, paymentRequest)
}

export function canManageReturnedPaymentRequest(user, request, paymentRequest) {
  if (!user || user.active === false || !request || request.archived || !paymentRequest) return false
  if (paymentRequest.status !== 'returned' || paymentRequest.archived) return false
  return user.role === 'admin' || paymentRequest.createdBy === user.id || isRequestOfficer(user, request)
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

export function isDatedScheduleType(scheduleType) {
  return scheduleType === 'one-off' || scheduleType === 'immediate'
}

function resolveScheduleType(value) {
  return SCHEDULE_TYPES.some((item) => item.id === value) ? value : ''
}

function isKnownFrequency(value) {
  return RECURRENCE_FREQUENCIES.some((item) => item.id === value)
    || STORED_RECURRENCE_FREQUENCIES.some((item) => item.id === value)
}

function ordinalDay(value) {
  const day = Number(value)
  const teen = day % 100
  if (teen >= 11 && teen <= 13) return `${day}th`
  switch (day % 10) {
    case 1: return `${day}st`
    case 2: return `${day}nd`
    case 3: return `${day}rd`
    default: return `${day}th`
  }
}

function monthDayFromPayload(payload) {
  const raw = payload?.monthDay ?? payload?.monthDays?.[0] ?? payload?.recurrence?.monthDays?.[0]
  const day = Number(raw)
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : 0
}

function emptyRecurrence() {
  return { frequency: '', weekdays: [], monthDays: [], otherTerms: '', endOfMonth: false }
}

function lastDayOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
}

export function parseOtherPaymentTerms(text) {
  const terms = String(text || '').trim()
  if (terms.length < 3) return { error: 'Write the other payment terms, for example every 12th.' }
  const lower = terms.toLowerCase()
  const monthDays = []
  const weekdays = []
  const endOfMonth = /\b(end of (the )?month|month[- ]end|last day)\b/.test(lower)
  if (/\bmid[- ]?month\b/.test(lower)) monthDays.push(15)
  for (const match of lower.matchAll(/\b(\d{1,2})(st|nd|rd|th)\b/g)) {
    monthDays.push(Number(match[1]))
  }
  for (const match of lower.matchAll(/\b(?:every|on the|on)\s+(\d{1,2})(?!\s*(?:weeks?|days?|months?))\b/g)) {
    monthDays.push(Number(match[1]))
  }
  for (const [name, id] of Object.entries(WEEKDAY_NAMES)) {
    if (new RegExp(`\\b${name}s?\\b`).test(lower)) weekdays.push(id)
  }
  const nextMonthDays = uniqueNumbers(monthDays, 1, 31)
  const nextWeekdays = uniqueNumbers(weekdays, 0, 6)
  if (!nextMonthDays.length && !nextWeekdays.length && !endOfMonth) {
    return { error: 'Write other payment terms such as every 12th.' }
  }
  return {
    terms,
    weekdays: nextWeekdays,
    monthDays: nextMonthDays,
    endOfMonth,
  }
}

function recurrenceFromFrequency(payload) {
  const frequency = isKnownFrequency(payload?.frequency) ? payload.frequency : ''
  if (!frequency) return { error: 'Choose the frequency.' }
  const weekdays = uniqueNumbers(payload?.weekdays, 0, 6)
  const monthDays = uniqueNumbers(payload?.monthDays, 1, 31)
  if (frequency === 'friday') {
    return { recurrence: { frequency, weekdays: [5], monthDays: [], otherTerms: '', endOfMonth: false } }
  }
  if (frequency === 'mid-month') {
    return { recurrence: { frequency, weekdays: [], monthDays: [15], otherTerms: '', endOfMonth: false } }
  }
  if (frequency === 'end-of-month') {
    return { recurrence: { frequency, weekdays: [], monthDays: [], otherTerms: '', endOfMonth: true } }
  }
  if (frequency === 'other') {
    const parsed = parseOtherPaymentTerms(payload?.otherTerms || payload?.recurrence?.otherTerms)
    if (parsed.error) return parsed
    return {
      recurrence: {
        frequency,
        weekdays: parsed.weekdays,
        monthDays: parsed.monthDays,
        otherTerms: parsed.terms,
        endOfMonth: parsed.endOfMonth,
      },
    }
  }
  if ((frequency === 'weekly' || frequency === 'biweekly') && !weekdays.length) {
    return { error: 'Choose the day or days of the week.' }
  }
  if (frequency === 'monthly' && !monthDays.length) return { error: 'Choose the date or dates of the month.' }
  if (frequency === 'month-day') {
    const day = monthDayFromPayload(payload)
    if (!day) return { error: 'Enter a day of the month from 1 to 31.' }
    return { recurrence: { frequency, weekdays: [], monthDays: [day], otherTerms: '', endOfMonth: false } }
  }
  return {
    recurrence: {
      frequency,
      weekdays: frequency === 'weekly' || frequency === 'biweekly' ? weekdays : [],
      monthDays: frequency === 'monthly' ? monthDays : [],
      otherTerms: '',
      endOfMonth: false,
    },
  }
}

export function paymentSchedulePayload(source = {}) {
  const scheduleType = resolveScheduleType(source.scheduleType)
  return {
    scheduleType,
    scheduleDate: String(source.scheduleDate || (isDatedScheduleType(scheduleType) ? source.expectedDate : '') || '').trim(),
    frequency: source.frequency || source.recurrence?.frequency || '',
    weekdays: source.weekdays || source.recurrence?.weekdays || [],
    monthDays: source.monthDays || source.recurrence?.monthDays || [],
    monthDay: source.monthDay || source.monthDays?.[0] || source.recurrence?.monthDays?.[0] || '',
    otherTerms: source.otherTerms || source.recurrence?.otherTerms || '',
    expectedDate: String(source.expectedDate || '').trim(),
  }
}

export function storedPaymentSchedulePayload(item = {}) {
  const scheduleType = resolveScheduleType(item.scheduleType)
  return {
    scheduleType,
    scheduleDate: String(item.scheduleDate || (isDatedScheduleType(scheduleType) ? item.expectedDate : '') || '').trim(),
    frequency: item.recurrence?.frequency || item.frequency || '',
    weekdays: item.recurrence?.weekdays || item.weekdays || [],
    monthDays: item.recurrence?.monthDays || item.monthDays || [],
    monthDay: item.monthDay || item.recurrence?.monthDays?.[0] || item.monthDays?.[0] || '',
    otherTerms: item.recurrence?.otherTerms || item.otherTerms || '',
    expectedDate: String(item.expectedDate || '').trim(),
  }
}

export function paymentScheduleMissingMessage(item) {
  const payload = storedPaymentSchedulePayload(item)
  if (!payload.scheduleType) return 'Schedule details missing.'
  if (payload.scheduleType === 'one-off' || payload.scheduleType === 'immediate') {
    return /^\d{4}-\d{2}-\d{2}$/.test(payload.scheduleDate) ? '' : 'Date is missing.'
  }
  return parsePaymentSchedule(payload).error ? 'Schedule details missing.' : ''
}

export function hasPaymentSchedule(item) {
  return !paymentScheduleMissingMessage(item)
}

export function parsePaymentSchedule(payload) {
  const scheduleType = resolveScheduleType(payload?.scheduleType)
  if (!scheduleType) return { error: 'Choose one time, recurrent or immediate.' }
  if (scheduleType === 'one-off') {
    const scheduleDate = String(payload?.scheduleDate || payload?.expectedDate || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleDate)) return { error: 'Enter the expected date of payment.' }
    return {
      schedule: {
        scheduleType,
        scheduleDate,
        recurrence: emptyRecurrence(),
      },
    }
  }
  if (scheduleType === 'immediate') {
    const scheduleDate = String(payload?.scheduleDate || payload?.expectedDate || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleDate)) return { error: 'Enter the expected date of payment.' }
    return {
      schedule: {
        scheduleType,
        scheduleDate,
        recurrence: emptyRecurrence(),
      },
    }
  }
  const parsed = recurrenceFromFrequency(payload)
  if (parsed.error) return parsed
  return {
    schedule: {
      scheduleType,
      scheduleDate: '',
      recurrence: parsed.recurrence,
    },
  }
}

function weekdayLabels(ids) {
  return WEEKDAYS.filter((day) => ids.includes(day.id)).map((day) => day.label)
}

export function paymentReceiverDetails(item) {
  return [item?.bankName, item?.accountName, item?.accountNumber, item?.bankCode, item?.paymentDetails]
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .join(' · ')
}

export function paymentScheduleTypeLabel(item) {
  if (item?.scheduleType === 'recurrent') return 'Recurrent'
  if (item?.scheduleType === 'one-off') return 'One time'
  if (item?.scheduleType === 'immediate') return 'Immediate'
  return '—'
}

function parseDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null
  const [year, month, day] = String(value).split('-').map(Number)
  return new Date(year, month - 1, day)
}

function dayISO(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function eachDay(from, to, visit) {
  const start = parseDay(from)
  const end = parseDay(to)
  if (!start || !end || start > end) return false
  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    if (visit(new Date(cursor))) return true
  }
  return false
}

export function paymentRequestOccursInRange(item, from, to) {
  if (!from || !to) return true
  if (!item || item.archived) return false
  if (item.scheduleDate && (item.seriesId || isDatedScheduleType(item.scheduleType) || !item.scheduleType)) {
    return item.scheduleDate >= from && item.scheduleDate <= to
  }
  if (isDatedScheduleType(item.scheduleType) || !item.scheduleType) {
    const date = item.scheduleDate || item.expectedDate || ''
    return Boolean(date && date >= from && date <= to)
  }
  const frequency = item.recurrence?.frequency
  if (frequency === 'daily') return true
  if (frequency === 'friday') return eachDay(from, to, (date) => date.getDay() === 5)
  if (frequency === 'weekly' || frequency === 'biweekly') {
    const days = item.recurrence?.weekdays || []
    return eachDay(from, to, (date) => days.includes(date.getDay()))
  }
  if (frequency === 'mid-month') return eachDay(from, to, (date) => date.getDate() === 15)
  if (frequency === 'end-of-month') return eachDay(from, to, (date) => date.getDate() === lastDayOfMonth(date))
  if (frequency === 'monthly' || frequency === 'month-day') {
    const dates = item.recurrence?.monthDays || []
    return eachDay(from, to, (date) => dates.includes(date.getDate()))
  }
  if (frequency === 'other') {
    const weekdays = item.recurrence?.weekdays || []
    const monthDays = item.recurrence?.monthDays || []
    const endOfMonth = Boolean(item.recurrence?.endOfMonth)
    return eachDay(from, to, (date) => (
      weekdays.includes(date.getDay())
      || monthDays.includes(date.getDate())
      || (endOfMonth && date.getDate() === lastDayOfMonth(date))
    ))
  }
  return false
}

export function paymentRequestScheduleDate(item, today = todayISO()) {
  if (!item) return ''
  if (item.scheduleDate) return item.scheduleDate
  if (isDatedScheduleType(item.scheduleType)) return item.expectedDate || ''
  if (item.scheduleType !== 'recurrent') return item.expectedDate || ''
  return firstPaymentOccurrenceOnOrAfter(item, today)
}

function recurrenceProbe(item) {
  return { ...item, scheduleType: 'recurrent', archived: false, scheduleDate: '', seriesId: '' }
}

export function firstPaymentOccurrenceOnOrAfter(item, fromDate = todayISO()) {
  if (!item) return ''
  if (isDatedScheduleType(item.scheduleType)) return item.scheduleDate || item.expectedDate || ''
  const start = parseDay(fromDate)
  if (!start) return item.expectedDate || ''
  for (let offset = 0; offset < 400; offset += 1) {
    const cursor = new Date(start)
    cursor.setDate(start.getDate() + offset)
    const iso = dayISO(cursor)
    if (paymentRequestOccursInRange(recurrenceProbe(item), iso, iso)) return iso
  }
  return item.expectedDate || ''
}

export function nextPaymentOccurrenceAfter(item, afterDate) {
  const start = parseDay(afterDate)
  if (!start || !item) return ''
  for (let offset = 1; offset < 400; offset += 1) {
    const cursor = new Date(start)
    cursor.setDate(start.getDate() + offset)
    const iso = dayISO(cursor)
    if (paymentRequestOccursInRange(recurrenceProbe(item), iso, iso)) return iso
  }
  return ''
}

export function paymentRequestOccurrenceDate(item, from, to) {
  if (!item) return ''
  if (item.scheduleDate) return item.scheduleDate
  if (isDatedScheduleType(item.scheduleType) || !item.scheduleType) return item.scheduleDate || item.expectedDate || ''
  const next = paymentRequestScheduleDate(item)
  if (next && (!from || next >= from) && (!to || next <= to)) return next
  const start = parseDay(from)
  const end = parseDay(to)
  if (!start || !end || start > end) return next
  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    const iso = dayISO(cursor)
    if (paymentRequestOccursInRange(item, iso, iso)) return iso
  }
  return next
}

export function paymentScheduleLabel(item) {
  if (!item || item.scheduleType === 'one-off') {
    return item?.scheduleDate ? `One time · ${item.scheduleDate}` : 'One time'
  }
  if (item.scheduleType === 'immediate') return 'Immediate'
  if (item.scheduleType !== 'recurrent') return ''
  const frequency = item.recurrence?.frequency
  if (frequency === 'friday') return 'Recurrent · Friday Payment'
  if (frequency === 'mid-month') return 'Recurrent · Every Mid-month'
  if (frequency === 'end-of-month') return 'Recurrent · Every end of month payment'
  if (frequency === 'month-day') {
    const day = (item.recurrence?.monthDays || [])[0]
    return day ? `Recurrent · Every ${ordinalDay(day)} of the month` : 'Recurrent · Every particular day of the month'
  }
  if (frequency === 'other') {
    const terms = String(item.recurrence?.otherTerms || '').trim()
    return terms ? `Recurrent · Other payment terms · ${terms}` : 'Recurrent · Other payment terms'
  }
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

export function scheduleFormFromItem(item) {
  const scheduleType = resolveScheduleType(item?.scheduleType) || 'one-off'
  const recurrence = item?.recurrence || {}
  let frequency = recurrence.frequency || 'weekly'
  const otherTerms = String(recurrence.otherTerms || '').trim()
  let weekdays = uniqueNumbers(recurrence.weekdays, 0, 6)
  let monthDays = uniqueNumbers(recurrence.monthDays, 1, 31)
  if (frequency === 'friday') {
    frequency = 'weekly'
    weekdays = [5]
  } else if (frequency === 'other' && monthDays.length === 1 && !weekdays.length && !recurrence.endOfMonth) {
    frequency = 'month-day'
  } else if (frequency === 'other' && recurrence.endOfMonth && !monthDays.length && !weekdays.length) {
    frequency = 'end-of-month'
  }
  if (!RECURRENCE_FREQUENCIES.some((entry) => entry.id === frequency)) frequency = 'weekly'
  return {
    scheduleType,
    scheduleDate: item?.scheduleDate || item?.expectedDate || '',
    frequency,
    weekdays,
    monthDays,
    monthDay: monthDays[0] || 12,
    otherTerms,
  }
}

export function normalizePaymentRequest(item) {
  const status = PAYMENT_REQUEST_RECORD_STATUSES.includes(item?.status) ? item.status : 'pending'
  const kind = paymentRequestKind(item?.kind)
  const scheduleType = resolveScheduleType(item?.scheduleType)
  const frequency = isKnownFrequency(item?.recurrence?.frequency) ? item.recurrence.frequency : ''
  return {
    id: String(item?.id || ''),
    number: String(item?.number || ''),
    amount: Number(item?.amount) || 0,
    kind,
    reason: String(item?.reason || '').trim(),
    invoiceRequired: Boolean(item?.invoiceRequired) || Boolean(item?.invoiceApproved) || Boolean(String(item?.invoiceStageId || '').trim()),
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
    scheduleId: String(item?.scheduleId || '').trim(),
    paymentId: String(item?.paymentId || '').trim(),
    seriesId: String(item?.seriesId || item?.id || '').trim(),
    recurrenceStopped: Boolean(item?.recurrenceStopped) || Boolean(item?.paymentStopped),
    paymentStopped: Boolean(item?.paymentStopped) || Boolean(item?.recurrenceStopped),
    paymentDeleted: Boolean(item?.paymentDeleted),
    paymentDeletedBy: item?.paymentDeletedBy || null,
    paymentDeletedAt: item?.paymentDeletedAt || null,
    receiptName: String(item?.receiptName || '').trim(),
    receiptFileId: String(item?.receiptFileId || '').trim(),
    receiptType: String(item?.receiptType || '').trim(),
    addedAfterClose: Boolean(item?.addedAfterClose),
    fromPaymentRequestId: String(item?.fromPaymentRequestId || '').trim(),
    recurrence: {
      frequency,
      weekdays: uniqueNumbers(item?.recurrence?.weekdays, 0, 6),
      monthDays: uniqueNumbers(item?.recurrence?.monthDays, 1, 31),
      otherTerms: String(item?.recurrence?.otherTerms || '').trim(),
      endOfMonth: Boolean(item?.recurrence?.endOfMonth) || frequency === 'end-of-month',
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

export function paymentRequestsTab(tab) {
  if (tab === 'returned') return 'returned'
  if (tab === 'confirmed' || tab === 'accepted') return 'confirmed'
  return 'pending'
}

export function paymentRequestsListHash(tab = 'pending') {
  const next = paymentRequestsTab(tab)
  return next === 'pending' ? '#/payment-requests' : `#/payment-requests/${next}`
}

export function paymentRequestsFromParam(tab = 'pending') {
  const next = paymentRequestsTab(tab)
  return next === 'pending' ? 'payment-requests' : `payment-requests/${next}`
}

export function paymentRequestsHashFromParam(from) {
  if (from === 'payment-requests' || from === 'payment-requests/pending') return '#/payment-requests'
  if (from === 'payment-requests/confirmed' || from === 'payment-requests/accepted') return '#/payment-requests/confirmed'
  if (from === 'payment-requests/returned') return '#/payment-requests/returned'
  return ''
}

export function paymentRequestDetailHash(id, tab = 'pending') {
  const next = paymentRequestsTab(tab)
  return next === 'pending' ? `#/payment-requests/${id}` : `#/payment-requests/${id}?tab=${next}`
}

export function paymentRequestStageLabel(item) {
  if (!item?.invoiceStageId && !item?.invoiceApproved) return ''
  return String(item.invoiceStageLabel || '').trim()
}

export function paymentRequestDisplayStatus(item) {
  return paymentRequestParentStatus(item)
}
