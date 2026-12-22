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
}

export const OPEN_PAYMENT_REQUEST_RECORD_STATUSES = ['pending', 'scheduled', 'processing']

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

export function canCreatePaymentRequest(user, request) {
  if (!user || user.active === false || !request || request.archived || request.listedOnly) return false
  return user.role === 'admin' || request.requesterId === user.id
}

export function canDeletePaymentRequest(user, request, paymentRequest) {
  if (!canCreatePaymentRequest(user, request) || !paymentRequest) return false
  return paymentRequest.status === 'pending'
}

export function canSetPaymentRequestStatus(user, request) {
  if (!user || user.active === false || !request || request.archived) return false
  return user.role === 'admin' || isAccountsUser(user)
}

export function invoiceStagesFor(request) {
  return documentStepsFor(request).map((step) => ({
    id: step.id,
    label: step.label,
    approved: step.decision === 'approved',
  }))
}

export function normalizePaymentRequest(item) {
  const status = PAYMENT_REQUEST_RECORD_STATUSES.includes(item?.status) ? item.status : 'pending'
  const kind = item?.kind === 'full' ? 'full' : 'part'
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
    createdBy: item?.createdBy || null,
    createdAt: item?.createdAt || null,
    statusBy: item?.statusBy || null,
    statusAt: item?.statusAt || null,
  }
}

export function paymentRequestKindLabel(kind) {
  return PAYMENT_REQUEST_KINDS.find((item) => item.id === kind)?.label || 'Part payment'
}
