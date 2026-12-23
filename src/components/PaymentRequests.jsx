import { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  MONTH_DATES,
  PAYMENT_REQUEST_KINDS,
  PAYMENT_REQUEST_STATUS,
  RECURRENCE_FREQUENCIES,
  SCHEDULE_TYPES,
  WEEKDAYS,
  canCreatePaymentRequest,
  canDeletePaymentRequest,
  canManageReturnedPaymentRequest,
  canReturnPaymentRequestRecord,
  canSchedulePaymentRequest,
  invoiceStagesFor,
  parsePaymentSchedule,
  paymentRequestDisplayStatus,
  paymentRequestKindLabel,
  paymentRequestsOf,
  paymentScheduleLabel,
} from '../domain/paymentRequests.js'
import { personName, supplierAccount, supplierById } from '../domain/selectors.js'
import { formatDate, formatWhen, money } from '../lib/format.js'
import { Icon } from './Icons.jsx'
import { ConfirmDialog, Empty, Field, Modal, Notice, StatusBadge } from './ui.jsx'

const EMPTY_FORM = {
  amount: '',
  kind: 'part',
  reason: '',
  invoiceApproved: 'no',
  invoiceStageId: '',
  supplierId: '',
  vendorName: '',
  bankName: '',
  accountName: '',
  accountNumber: '',
  bankCode: '',
  paymentDetails: '',
  expectedDate: '',
  note: '',
}

const EMPTY_SCHEDULE = {
  scheduleType: 'one-off',
  scheduleDate: '',
  frequency: 'weekly',
  weekdays: [],
  monthDays: [],
}

function toggleNumber(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export function PaymentRequestsCard({ request, user, store, state, locked }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [pendingDelete, setPendingDelete] = useState(null)
  const [returning, setReturning] = useState(null)
  const [returnNote, setReturnNote] = useState('')
  const [returnError, setReturnError] = useState('')
  const [scheduling, setScheduling] = useState(null)
  const [schedule, setSchedule] = useState(EMPTY_SCHEDULE)
  const [scheduleError, setScheduleError] = useState('')
  const rows = paymentRequestsOf(request)
  const canCreate = !locked && canCreatePaymentRequest(user, request)
  const stages = invoiceStagesFor(request)
  const suppliers = [...(state.suppliers || [])].filter((item) => item.status !== 'inactive').sort((a, b) => a.name.localeCompare(b.name))

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function chooseSupplier(supplierId) {
    const supplier = supplierById(state, supplierId)
    const account = supplierAccount(supplier)
    setForm((current) => ({
      ...current,
      supplierId,
      vendorName: supplier?.name || current.vendorName,
      bankName: account.bankName || current.bankName,
      accountName: account.accountName || current.accountName,
      accountNumber: account.accountNumber || current.accountNumber,
      bankCode: account.bankCode || current.bankCode,
    }))
  }

  function paymentRequestFormError() {
    if (!(Number(form.amount) > 0)) return 'Enter the payment amount.'
    if (!['part', 'full'].includes(form.kind)) return 'Choose part payment or full payment.'
    if (form.reason.trim().length < 3) return 'Give a reason for payment.'
    if (form.invoiceApproved === 'yes' && !form.invoiceStageId) return 'Say which stage approved the invoice.'
    if (form.vendorName.trim().length < 2) return 'Enter the vendor.'
    if (![form.bankName, form.accountName, form.accountNumber, form.paymentDetails].some((value) => String(value || '').trim())) {
      return 'Enter the bank or payment details.'
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expectedDate)) return 'Enter the expected date of payment.'
    return ''
  }

  function submit(event) {
    event.preventDefault()
    const error = paymentRequestFormError()
    if (error) {
      setFormError(error)
      return
    }
    store.createPaymentRequest({
      requestId: request.id,
      amount: form.amount,
      kind: form.kind,
      reason: form.reason,
      invoiceApproved: form.invoiceApproved === 'yes',
      invoiceStageId: form.invoiceStageId,
      supplierId: form.supplierId,
      vendorName: form.vendorName,
      bankName: form.bankName,
      accountName: form.accountName,
      accountNumber: form.accountNumber,
      bankCode: form.bankCode,
      paymentDetails: form.paymentDetails,
      expectedDate: form.expectedDate,
      note: form.note,
    })
    setOpen(false)
    setForm(EMPTY_FORM)
    setFormError('')
  }

  function openSchedule(item) {
    setScheduling(item)
    setSchedule({ ...EMPTY_SCHEDULE, scheduleDate: item.expectedDate || '' })
    setScheduleError('')
  }

  function submitSchedule(event) {
    event.preventDefault()
    const parsed = parsePaymentSchedule(schedule)
    if (parsed.error) {
      setScheduleError(parsed.error)
      return
    }
    store.schedulePaymentRequest({
      requestId: request.id,
      paymentRequestId: scheduling.id,
      ...schedule,
    })
    setScheduling(null)
    setSchedule(EMPTY_SCHEDULE)
    setScheduleError('')
  }

  function submitReturn(event) {
    event.preventDefault()
    if (returnNote.trim().length < 3) {
      setReturnError('Say why the payment request is returned.')
      return
    }
    store.setPaymentRequestStatus(request.id, returning.id, 'returned', returnNote.trim())
    setReturning(null)
    setReturnNote('')
    setReturnError('')
  }

  return (
    <article className="card rq-card">
      <div className="rq-payreq-head">
        <h2 className="rq-h2"><Icon name="invoice" size={20} /> Payment requests</h2>
        {canCreate ? <button className="btn btn-primary" type="button" onClick={() => { setFormError(''); setOpen(true) }}>Make payment request</button> : null}
      </div>
      <p className="hint">A payment request sits on this requisition. It is separate from the document stages.</p>
      {rows.length ? (
        <div className="rq-payreq-list">
          {rows.map((item) => {
            const canDelete = !locked && canDeletePaymentRequest(user, request, item)
            const canSchedule = !locked && canSchedulePaymentRequest(user, request, item)
            const canReturn = !locked && canReturnPaymentRequestRecord(user, request, item)
            const canManageReturned = !locked && canManageReturnedPaymentRequest(user, request, item)
            const displayStatus = paymentRequestDisplayStatus(item)
            return (
              <article key={item.id} className="rq-payreq">
                <header>
                  <div>
                    <strong>{item.number}</strong>
                    <span className="muted">{paymentRequestKindLabel(item.kind)} · {money(item.amount)}</span>
                  </div>
                  <StatusBadge map={PAYMENT_REQUEST_STATUS} status={displayStatus} />
                </header>
                <dl className="rq-payreq-facts">
                  <div><dt>Reason</dt><dd>{item.reason}</dd></div>
                  <div><dt>Invoice approved</dt><dd>{item.invoiceApproved ? `Yes · ${item.invoiceStageLabel || 'Stage recorded'}` : 'No'}</dd></div>
                  <div><dt>Vendor</dt><dd>{item.vendorName}</dd></div>
                  <div><dt>Bank / payment details</dt><dd>{[item.bankName, item.accountName, item.accountNumber, item.paymentDetails].filter(Boolean).join(' · ') || '—'}</dd></div>
                  <div><dt>Expected payment</dt><dd>{formatDate(item.expectedDate)}</dd></div>
                  {item.note ? <div><dt>Note</dt><dd>{item.note}</dd></div> : null}
                  {item.status === 'returned' && item.returnNote ? <div><dt>Returned</dt><dd>{item.returnNote}</dd></div> : null}
                  {item.scheduleType ? <div><dt>Schedule</dt><dd>{item.scheduleType === 'one-off' ? `One-time · ${formatDate(item.scheduleDate)}` : paymentScheduleLabel(item)}</dd></div> : null}
                  {item.paymentId ? <div><dt>Payment</dt><dd><a href={`#/payments/${item.paymentId}`}>Open payment</a></dd></div> : null}
                </dl>
                <p className="muted">Made by {personName(state, item.createdBy)} · {formatWhen(item.createdAt)}</p>
                {canSchedule || canReturn ? (
                  <div className="btn-row">
                    {canSchedule ? <button className="btn btn-small btn-primary" type="button" onClick={() => openSchedule(item)}>Schedule</button> : null}
                    {canReturn ? <button className="btn btn-small btn-ghost" type="button" onClick={() => { setReturning(item); setReturnNote(''); setReturnError('') }}>Return</button> : null}
                  </div>
                ) : null}
                {canManageReturned ? (
                  <div className="btn-row">
                    <button className="btn btn-small btn-primary" type="button" onClick={() => store.resendPaymentRequest(request.id, item.id)}>Resend</button>
                    <button className="btn btn-small btn-ghost" type="button" onClick={() => store.archivePaymentRequest(request.id, item.id)}>Archive</button>
                  </div>
                ) : null}
                {canDelete ? (
                  <button className="btn btn-danger btn-small" type="button" onClick={() => setPendingDelete(item)}>Delete</button>
                ) : item.status === 'pending' && !item.archived ? null : (
                  <p className="hint">{item.archived ? 'This payment request is archived.' : item.status === 'scheduled' || item.status === 'processing' ? 'This payment request is on Scheduled payments.' : item.status === 'disbursed' ? 'This payment request is disbursed.' : 'This payment request can no longer be deleted.'}</p>
                )}
              </article>
            )
          })}
        </div>
      ) : <Empty title="No payment requests" text="Make a payment request when this requisition needs a part or full payment." />}
      {open ? createPortal(
        <Modal title="Make payment request" wide onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={submit} noValidate>
          <div className="form-grid">
            <Field label="Amount">
              <input type="number" min="1" value={form.amount} onChange={(event) => setField('amount', event.target.value)} required />
            </Field>
            <Field label="Payment type">
              <select value={form.kind} onChange={(event) => setField('kind', event.target.value)}>
                {PAYMENT_REQUEST_KINDS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Reason for payment">
            <textarea rows={2} value={form.reason} onChange={(event) => setField('reason', event.target.value)} required minLength={3} />
          </Field>
          <div className="form-grid">
            <Field label="Has the invoice been approved?">
              <select value={form.invoiceApproved} onChange={(event) => setField('invoiceApproved', event.target.value)}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </Field>
            <Field label="What stage was invoice approved?">
              <select value={form.invoiceStageId} onChange={(event) => setField('invoiceStageId', event.target.value)} disabled={form.invoiceApproved !== 'yes'}>
                <option value="">Choose a stage</option>
                {stages.map((step) => <option key={step.id} value={step.id}>{step.label}{step.approved ? ' · Approved' : ''}</option>)}
              </select>
            </Field>
          </div>
          {suppliers.length ? (
            <Field label="Vendor">
              <select value={form.supplierId} onChange={(event) => chooseSupplier(event.target.value)}>
                <option value="">Type the vendor below</option>
                {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </select>
            </Field>
          ) : null}
          <Field label="Vendor name">
            <input value={form.vendorName} onChange={(event) => setField('vendorName', event.target.value)} required />
          </Field>
          <div className="form-grid">
            <Field label="Bank">
              <input value={form.bankName} onChange={(event) => setField('bankName', event.target.value)} />
            </Field>
            <Field label="Account name">
              <input value={form.accountName} onChange={(event) => setField('accountName', event.target.value)} />
            </Field>
            <Field label="Account number">
              <input value={form.accountNumber} onChange={(event) => setField('accountNumber', event.target.value)} />
            </Field>
            <Field label="Bank code">
              <input value={form.bankCode} onChange={(event) => setField('bankCode', event.target.value)} />
            </Field>
          </div>
          <Field label="Payment details">
            <textarea rows={2} value={form.paymentDetails} onChange={(event) => setField('paymentDetails', event.target.value)} placeholder="Any other bank or payment details" />
          </Field>
          <div className="form-grid">
            <Field label="Expected date of payment">
              <input type="date" value={form.expectedDate} onChange={(event) => setField('expectedDate', event.target.value)} required />
            </Field>
            <Field label="Note">
              <input value={form.note} onChange={(event) => setField('note', event.target.value)} />
            </Field>
          </div>
          {formError ? <p className="file-error">{formError}</p> : null}
          <div className="btn-row">
            <button className="btn btn-ghost" type="button" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn-primary" type="submit">Make payment request</button>
          </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
      {scheduling ? createPortal(
        <Modal title={`Schedule ${scheduling.number}`} wide onClose={() => setScheduling(null)}>
          <form className="stack" onSubmit={submitSchedule} noValidate>
            <Field label="Payment type">
              <select value={schedule.scheduleType} onChange={(event) => setSchedule({ ...schedule, scheduleType: event.target.value })}>
                {SCHEDULE_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
            {schedule.scheduleType === 'one-off' ? (
              <Field label="Payment date">
                <input type="date" value={schedule.scheduleDate} onChange={(event) => setSchedule({ ...schedule, scheduleDate: event.target.value })} required />
              </Field>
            ) : (
              <>
                <Field label="Repeats">
                  <select value={schedule.frequency} onChange={(event) => setSchedule({ ...schedule, frequency: event.target.value })}>
                    {RECURRENCE_FREQUENCIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </Field>
                {schedule.frequency === 'weekly' || schedule.frequency === 'biweekly' ? (
                  <fieldset className="pay-choice">
                    <legend>Day or days of the week</legend>
                    <div className="pay-choice-grid">
                      {WEEKDAYS.map((day) => (
                        <label key={day.id} className={`pay-choice-item ${schedule.weekdays.includes(day.id) ? 'on' : ''}`}>
                          <input
                            type="checkbox"
                            checked={schedule.weekdays.includes(day.id)}
                            onChange={() => setSchedule({ ...schedule, weekdays: toggleNumber(schedule.weekdays, day.id) })}
                          />
                          {day.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                {schedule.frequency === 'monthly' ? (
                  <fieldset className="pay-choice">
                    <legend>Date or dates of the month</legend>
                    <div className="pay-choice-grid dates">
                      {MONTH_DATES.map((day) => (
                        <label key={day} className={`pay-choice-item ${schedule.monthDays.includes(day) ? 'on' : ''}`}>
                          <input
                            type="checkbox"
                            checked={schedule.monthDays.includes(day)}
                            onChange={() => setSchedule({ ...schedule, monthDays: toggleNumber(schedule.monthDays, day) })}
                          />
                          {day}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
              </>
            )}
            {scheduleError ? <p className="file-error">{scheduleError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => setScheduling(null)}>Cancel</button>
              <button className="btn btn-primary" type="submit">Schedule payment</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
      {returning ? createPortal(
        <Modal title="Return payment request" onClose={() => setReturning(null)}>
          <form className="stack" onSubmit={submitReturn} noValidate>
            <Field label="Reason">
              <textarea rows={3} value={returnNote} onChange={(event) => setReturnNote(event.target.value)} required minLength={3} placeholder="Why this payment request is returned" />
            </Field>
            {returnError ? <p className="file-error">{returnError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => setReturning(null)}>Cancel</button>
              <button className="btn btn-primary" type="submit">Return</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
      {pendingDelete ? createPortal(
        <ConfirmDialog
          title="Delete payment request"
          text={`Delete ${pendingDelete.number}? This is allowed only while it is pending.`}
          confirmLabel="Delete"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => { store.deletePaymentRequest(request.id, pendingDelete.id); setPendingDelete(null) }}
        />,
        document.body,
      ) : null}
      {locked ? <Notice tone="warn">Payment requests stay locked while this requisition is flagged or archived.</Notice> : null}
    </article>
  )
}
