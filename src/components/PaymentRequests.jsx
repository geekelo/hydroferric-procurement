import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  MONTH_DATES,
  PAYMENT_ACCOUNT_STATUS,
  PAYMENT_INSTANCE_STATUS,
  PAYMENT_REQUEST_KINDS,
  PAYMENT_REQUEST_STATUS,
  RECURRENCE_FREQUENCIES,
  SCHEDULE_TYPES,
  WEEKDAYS,
  canAddAnotherSchedule,
  canChangePaymentSchedule,
  canCreatePaymentRequest,
  canDeletePayment,
  canDeletePaymentRequest,
  canManageReturnedPaymentRequest,
  canResumeConfirmedPayment,
  canReturnPaymentRequestRecord,
  canSchedulePaymentRequest,
  canStopConfirmedPayment,
  invoiceStagesFor,
  paymentScheduleMissingMessage,
  isPaymentRequestKind,
  parsePaymentSchedule,
  paymentRequestKind,
  paymentIsDeleted,
  paymentInstanceDisplayStatus,
  paymentRequestAccountStatus,
  paymentRequestDisplayStatus,
  paymentRequestInstances,
  paymentRequestIsConfirmed,
  paymentRequestKindLabel,
  paymentRequestParentsOf,
  paymentRequestsFromParam,
  paymentRequestsOf,
  paymentRequestReadyForAccounts,
  paymentScheduleLabel,
  paymentSchedulePayload,
  scheduleFormFromItem,
} from '../domain/paymentRequests.js'
import { documentApprovalCandidates } from '../domain/documents.js'
import { personName, supplierAccount, supplierById } from '../domain/selectors.js'
import { activeVendors, canReviewVendorOnRequest, vendorReviewFor, vendorsOnRequestPayments, withVendorDefaults } from '../domain/vendors.js'
import { formatDate, formatWhen, money, todayISO } from '../lib/format.js'
import { fileAccept, storeUploadedFile } from '../lib/files.js'
import { FileActions } from './FileActions.jsx'
import { Icon } from './Icons.jsx'
import { ConfirmDialog, Empty, Field, InfoTip, Modal, Notice, StatusBadge } from './ui.jsx'

const CREATE_VENDOR = '__create__'

const EMPTY_FORM = {
  amount: '',
  kind: 'part',
  reason: '',
  invoiceRequired: 'no',
  invoiceApproved: 'no',
  invoiceStageId: '',
  invoiceStageName: '',
  invoiceStageDescription: '',
  invoiceApproverId: '',
  invoiceFile: null,
  vendorChoice: '',
  supplierId: '',
  vendorName: '',
  bankName: '',
  accountName: '',
  accountNumber: '',
  bankCode: '',
  paymentDetails: '',
  scheduleType: 'one-off',
  scheduleDate: '',
  frequency: 'weekly',
  weekdays: [],
  monthDays: [],
  monthDay: 12,
  otherTerms: '',
}

const EMPTY_SCHEDULE = {
  scheduleType: 'one-off',
  scheduleDate: '',
  frequency: 'weekly',
  weekdays: [],
  monthDays: [],
  monthDay: 12,
  otherTerms: '',
}

function toggleNumber(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

function scheduleFromItem(item) {
  return scheduleFormFromItem(item)
}

export function PaymentRequestsCard({ request, user, store, state, locked, addScheduleId = '' }) {
  const [open, setOpen] = useState(false)
  const [fromPaymentRequestId, setFromPaymentRequestId] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [formSaving, setFormSaving] = useState(false)
  const invoiceFileInput = useRef(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [returning, setReturning] = useState(null)
  const [returnNote, setReturnNote] = useState('')
  const [returnError, setReturnError] = useState('')
  const [changing, setChanging] = useState(null)
  const [schedule, setSchedule] = useState(EMPTY_SCHEDULE)
  const [scheduleError, setScheduleError] = useState('')
  const [pendingPaymentDelete, setPendingPaymentDelete] = useState(null)
  const [vendorNotes, setVendorNotes] = useState(null)
  const rows = paymentRequestParentsOf(request)
  const canCreate = !locked && canCreatePaymentRequest(user, request)
  const beforeClose = rows.filter((item) => !item.addedAfterClose)
  const afterClose = rows.filter((item) => item.addedAfterClose)

  useEffect(() => {
    if (!addScheduleId || locked) return
    const source = paymentRequestsOf(request).find((item) => item.id === addScheduleId)
    if (source && canAddAnotherSchedule(user, request, source)) openAnotherSchedule(source)
  }, [addScheduleId, locked, request.id])
  const stages = invoiceStagesFor(request)
  const suppliers = activeVendors(state)
  const invoiceApprovers = documentApprovalCandidates(state, request, user)

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function chooseVendor(choice) {
    if (choice === CREATE_VENDOR) {
      setForm((current) => ({
        ...current,
        vendorChoice: CREATE_VENDOR,
        supplierId: '',
        vendorName: '',
        bankName: '',
        accountName: '',
        accountNumber: '',
        bankCode: '',
      }))
      return
    }
    if (!choice) {
      setForm((current) => ({
        ...current,
        vendorChoice: '',
        supplierId: '',
        vendorName: '',
        bankName: '',
        accountName: '',
        accountNumber: '',
        bankCode: '',
      }))
      return
    }
    const supplier = supplierById(state, choice)
    const account = supplierAccount(supplier)
    setForm((current) => ({
      ...current,
      vendorChoice: choice,
      supplierId: choice,
      vendorName: supplier?.name || '',
      bankName: account.bankName,
      accountName: account.accountName,
      accountNumber: account.accountNumber,
      bankCode: account.bankCode,
    }))
    if (supplier) setVendorNotes(supplier)
  }

  function paymentRequestFormError() {
    if (!fromPaymentRequestId) {
      if (!(Number(form.amount) > 0)) return 'Enter the payment amount.'
      if (!isPaymentRequestKind(form.kind)) return 'Choose part payment, full payment, extra payment or miscellaneous.'
      if (form.reason.trim().length < 3) return 'Give a reason for payment.'
      if (form.invoiceRequired === 'yes' && form.invoiceApproved === 'yes' && !form.invoiceStageId) return 'Say which stage approved the invoice or request.'
      if (form.invoiceRequired === 'yes' && form.invoiceApproved !== 'yes') {
        if (form.invoiceStageName.trim().length < 3) return 'Name the new stage.'
        if (form.invoiceStageDescription.trim().length < 3) return 'Describe the new stage.'
        if (!form.invoiceFile) return 'Please upload an invoice for approval.'
        if (!form.invoiceApproverId) return 'Select the approver.'
      }
    }
    if (form.vendorChoice === CREATE_VENDOR && form.vendorName.trim().length < 2) return 'Enter the vendor name.'
    if (![form.bankName, form.accountName, form.accountNumber].some((value) => String(value || '').trim())) {
      return 'Enter the bank details.'
    }
    const parsed = parsePaymentSchedule(paymentSchedulePayload(form))
    if (parsed.error) return parsed.error
    return ''
  }

  async function submit(event) {
    event.preventDefault()
    const error = paymentRequestFormError()
    if (error) {
      setFormError(error)
      return
    }
    const uploadingInvoice = !fromPaymentRequestId && form.invoiceRequired === 'yes' && form.invoiceApproved !== 'yes'
    let storedInvoice = null
    if (uploadingInvoice) {
      setFormSaving(true)
      try {
        storedInvoice = await storeUploadedFile(form.invoiceFile)
      } catch (err) {
        setFormSaving(false)
        setFormError(err.message || 'The invoice file could not be uploaded.')
        return
      }
    }
    store.createPaymentRequest({
      requestId: request.id,
      amount: form.amount,
      kind: form.kind,
      reason: form.reason,
      invoiceRequired: form.invoiceRequired === 'yes',
      invoiceApproved: form.invoiceRequired === 'yes' && form.invoiceApproved === 'yes',
      invoiceStageId: form.invoiceRequired === 'yes' && form.invoiceApproved === 'yes' ? form.invoiceStageId : '',
      uploadInvoice: uploadingInvoice,
      invoiceStageName: uploadingInvoice ? form.invoiceStageName.trim() : '',
      invoiceStageDescription: uploadingInvoice ? form.invoiceStageDescription.trim() : '',
      invoiceApproverId: uploadingInvoice ? form.invoiceApproverId : '',
      invoiceFileName: storedInvoice?.name || '',
      invoiceFileId: storedInvoice?.id || storedInvoice?.fileId || '',
      invoiceFileSize: storedInvoice?.size || 0,
      invoiceFileType: storedInvoice?.type || '',
      supplierId: form.vendorChoice === CREATE_VENDOR ? '' : form.supplierId,
      createVendor: form.vendorChoice === CREATE_VENDOR,
      vendorName: form.vendorName,
      bankName: form.bankName,
      accountName: form.accountName,
      accountNumber: form.accountNumber,
      bankCode: form.bankCode,
      paymentDetails: form.paymentDetails,
      expectedDate: form.scheduleType === 'immediate' ? todayISO() : form.scheduleType === 'one-off' ? form.scheduleDate : '',
      scheduleType: form.scheduleType,
      scheduleDate: form.scheduleType === 'immediate' ? todayISO() : form.scheduleType === 'one-off' ? form.scheduleDate : '',
      frequency: form.frequency,
      weekdays: form.weekdays,
      monthDays: form.frequency === 'month-day' ? [Number(form.monthDay)] : form.monthDays,
      monthDay: form.monthDay,
      otherTerms: form.otherTerms,
      fromPaymentRequestId,
    })
    setOpen(false)
    setFromPaymentRequestId('')
    setForm(EMPTY_FORM)
    setFormError('')
    setFormSaving(false)
  }

  function openAnotherSchedule(item) {
    setFromPaymentRequestId(item.id)
    const previous = withVendorDefaults(supplierById(state, item.supplierId))
    const keepVendor = previous && previous.status !== 'inactive'
    setForm({
      amount: item.amount ? String(item.amount) : '',
      kind: paymentRequestKind(item.kind),
      reason: item.reason || '',
      invoiceRequired: item.invoiceRequired || item.invoiceApproved || item.invoiceStageId ? 'yes' : 'no',
      invoiceApproved: item.invoiceApproved || item.invoiceStageId ? 'yes' : 'no',
      invoiceStageId: item.invoiceStageId || '',
      invoiceStageName: '',
      invoiceStageDescription: '',
      invoiceApproverId: '',
      invoiceFile: null,
      vendorChoice: keepVendor ? item.supplierId : '',
      supplierId: keepVendor ? item.supplierId : '',
      vendorName: keepVendor ? item.vendorName || '' : '',
      bankName: item.bankName || '',
      accountName: item.accountName || '',
      accountNumber: item.accountNumber || '',
      bankCode: item.bankCode || '',
      paymentDetails: item.paymentDetails || '',
      ...scheduleFromItem(item),
      scheduleDate: '',
    })
    setFormError('')
    setOpen(true)
  }

  function openSchedule(item) {
    store.schedulePaymentRequest({
      requestId: request.id,
      paymentRequestId: item.id,
    })
  }

  function submitSchedule(event) {
    event.preventDefault()
    const nextSchedule = schedule.scheduleType === 'immediate' ? { ...schedule, scheduleDate: todayISO() } : schedule
    const parsed = parsePaymentSchedule(nextSchedule)
    if (parsed.error) {
      setScheduleError(parsed.error)
      return
    }
    store.changePaymentSchedule({
      requestId: request.id,
      paymentRequestId: changing.id,
      ...nextSchedule,
    })
    setChanging(null)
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
        <h2 className="rq-h2"><Icon name="invoice" size={20} /> Payment Requests <InfoTip label="Payment request instructions">A payment request sits on this requisition. It is separate from the document stages.</InfoTip></h2>
        {canCreate ? <button className="btn btn-primary" type="button" onClick={() => { setFromPaymentRequestId(''); setForm(EMPTY_FORM); setFormError(''); setOpen(true) }}><Icon name="plus" size={16} /> REQUEST PAYMENT</button> : null}
      </div>
      {rows.length ? (
        <div className="rq-payreq-list">
          {beforeClose.map((item) => renderPaymentRequest(item))}
          {afterClose.length ? <h3 className="rq-payreq-after-close">Added After Request Was Closed:</h3> : null}
          {afterClose.map((item) => renderPaymentRequest(item))}
        </div>
      ) : <Empty title="No Payment Requests" text="Make a payment request when this requisition needs a part, full, extra or miscellaneous payment." />}
      {open ? createPortal(
        <Modal title={fromPaymentRequestId ? 'Add Another Schedule' : 'REQUEST PAYMENT'} wide onClose={() => { setOpen(false); setFromPaymentRequestId('') }}>
          <form className="stack" onSubmit={submit} noValidate>
          {fromPaymentRequestId ? null : (
          <>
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
          <Field label="Is invoice required for this request?">
            <select
              value={form.invoiceRequired}
              onChange={(event) => {
                const invoiceRequired = event.target.value
                setForm((current) => ({
                  ...current,
                  invoiceRequired,
                  invoiceApproved: invoiceRequired === 'yes' ? current.invoiceApproved : 'no',
                  invoiceStageId: invoiceRequired === 'yes' ? current.invoiceStageId : '',
                  invoiceStageName: invoiceRequired === 'yes' ? current.invoiceStageName : '',
                  invoiceStageDescription: invoiceRequired === 'yes' ? current.invoiceStageDescription : '',
                  invoiceApproverId: invoiceRequired === 'yes' ? current.invoiceApproverId : '',
                  invoiceFile: invoiceRequired === 'yes' ? current.invoiceFile : null,
                }))
              }}
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </Field>
          {form.invoiceRequired === 'yes' ? (
            <Field label="Is there an approved invoice for this payment?">
              <select
                value={form.invoiceApproved}
                onChange={(event) => {
                  const invoiceApproved = event.target.value
                  setForm((current) => ({
                    ...current,
                    invoiceApproved,
                    invoiceStageId: invoiceApproved === 'yes' ? current.invoiceStageId : '',
                    invoiceFile: invoiceApproved === 'yes' ? null : current.invoiceFile,
                  }))
                }}
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </Field>
          ) : null}
          {form.invoiceRequired === 'yes' && form.invoiceApproved === 'yes' ? (
            <Field label="What stage was invoice or request approved?">
              <select value={form.invoiceStageId} onChange={(event) => setField('invoiceStageId', event.target.value)}>
                <option value="">Choose a stage</option>
                {stages.map((step) => <option key={step.id} value={step.id}>{step.label}{step.approved ? ' · Approved' : ''}</option>)}
              </select>
            </Field>
          ) : null}
          {form.invoiceRequired === 'yes' && form.invoiceApproved !== 'yes' ? (
            <>
              <p className="hint">Please upload an invoice for approval</p>
              <Field label="Stage name">
                <input value={form.invoiceStageName} onChange={(event) => setField('invoiceStageName', event.target.value)} placeholder="Name this stage" />
              </Field>
              <Field label="Description">
                <textarea rows={3} value={form.invoiceStageDescription} onChange={(event) => setField('invoiceStageDescription', event.target.value)} placeholder="What this stage is for" />
              </Field>
              <Field label="File">
                <div className="file-pick-control">
                  <input
                    ref={invoiceFileInput}
                    className="sr"
                    type="file"
                    accept={fileAccept()}
                    aria-label="Invoice file"
                    onChange={(event) => setField('invoiceFile', event.target.files?.[0] || null)}
                  />
                  {form.invoiceFile ? (
                    <button className="file-pick-btn" type="button" onClick={() => { setField('invoiceFile', null); if (invoiceFileInput.current) invoiceFileInput.current.value = '' }}>Remove</button>
                  ) : (
                    <button className="file-pick-btn" type="button" onClick={() => invoiceFileInput.current?.click()}>Choose file</button>
                  )}
                  {form.invoiceFile ? <span className="file-pick-name">{form.invoiceFile.name}</span> : null}
                </div>
              </Field>
              <Field label="Select approver">
                <select value={form.invoiceApproverId} onChange={(event) => setField('invoiceApproverId', event.target.value)}>
                  <option value="">Choose an officer</option>
                  {invoiceApprovers.map((person) => <option key={person.id} value={person.id}>{person.name}{person.department ? ` · ${person.department}` : ''}</option>)}
                </select>
              </Field>
            </>
          ) : null}
          </>
          )}
          <Field label="Vendor">
            <select value={form.vendorChoice} onChange={(event) => chooseVendor(event.target.value)}>
              <option value="">No vendor</option>
              <option value={CREATE_VENDOR}>Create a vendor</option>
              {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </Field>
          {!suppliers.length ? <p className="hint">No active vendors yet. Create a vendor or fill the bank details for this payment.</p> : null}
          {form.vendorChoice === CREATE_VENDOR ? (
            <Field label="Vendor name">
              <input value={form.vendorName} onChange={(event) => setField('vendorName', event.target.value)} required minLength={2} />
            </Field>
          ) : null}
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
          {!form.vendorChoice ? <p className="hint">No vendor chosen. Fill in the bank details for this payment.</p> : null}
          <Field label="Extra payment details/notes">
            <textarea rows={2} value={form.paymentDetails} onChange={(event) => setField('paymentDetails', event.target.value)} placeholder="Any extra payment details or notes" />
          </Field>
          <ScheduleFields
            schedule={form}
            onChange={(next) => setForm((current) => ({ ...current, ...next }))}
          />
          {formError ? <p className="file-error">{formError}</p> : null}
          <div className="btn-row">
            <button className="btn btn-ghost" type="button" onClick={() => { setOpen(false); setFromPaymentRequestId('') }}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={formSaving}>{formSaving ? 'Saving…' : fromPaymentRequestId ? 'Add another schedule' : 'PROCEED'}</button>
          </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
      {vendorNotes ? createPortal(
        <Modal title={vendorNotes.name} onClose={() => setVendorNotes(null)}>
          <div className="stack">
            <p className="hint">{[vendorNotes.bankName, vendorNotes.accountName, vendorNotes.accountNumber, vendorNotes.bankCode].filter(Boolean).join(' · ') || 'No bank details on this vendor.'}</p>
            {vendorNotes.specialNotes ? (
              <>
                <h3>Special Review Notes</h3>
                <p>{vendorNotes.specialNotes}</p>
              </>
            ) : <p className="hint">No special review notes.</p>}
            <h3>Reviews</h3>
            {(vendorNotes.reviews || []).length ? vendorNotes.reviews.map((review) => (
              <p key={review.id}><strong>{personName(state, review.authorId)}</strong> · {review.requestNumber || 'Request'}<br />{review.text}</p>
            )) : <p className="hint">No reviews yet.</p>}
            <div className="btn-row">
              <button className="btn btn-primary" type="button" onClick={() => setVendorNotes(null)}>Continue</button>
            </div>
          </div>
        </Modal>,
        document.body,
      ) : null}
      {changing ? createPortal(
        <Modal title={`Change Schedule ${changing.number}`} wide onClose={() => setChanging(null)}>
          <form className="stack" onSubmit={submitSchedule} noValidate>
            <ScheduleFields schedule={schedule} onChange={setSchedule} />
            {scheduleError ? <p className="file-error">{scheduleError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => setChanging(null)}>Cancel</button>
              <button className="btn btn-primary" type="submit">Save schedule</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
      {returning ? createPortal(
        <Modal title="Return Payment Request" onClose={() => setReturning(null)}>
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
          title="Delete Payment Request"
          text={`Delete ${pendingDelete.number}? This is allowed only while it is pending.`}
          confirmLabel="Delete"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => { store.deletePaymentRequest(request.id, pendingDelete.id); setPendingDelete(null) }}
        />,
        document.body,
      ) : null}
      {pendingPaymentDelete ? createPortal(
        <ConfirmDialog
          title="Delete Payment"
          text={`Delete the payment for ${pendingPaymentDelete.number}? The payment request will say who deleted it.`}
          confirmLabel="Delete payment"
          onCancel={() => setPendingPaymentDelete(null)}
          onConfirm={() => { store.deletePayment({ paymentId: pendingPaymentDelete.paymentId, requestId: request.id, paymentRequestId: pendingPaymentDelete.id }); setPendingPaymentDelete(null) }}
        />,
        document.body,
      ) : null}
      {locked ? <Notice tone="warn">Payment requests stay locked while this requisition is flagged or archived.</Notice> : null}
    </article>
  )

  function renderPaymentRequest(item) {
    return (
      <PaymentRequestItem
        key={item.id}
        item={item}
        request={request}
        user={user}
        store={store}
        state={state}
        locked={locked}
        onSchedule={openSchedule}
        onReturn={(row) => { setReturning(row); setReturnNote(''); setReturnError('') }}
        onAddSchedule={openAnotherSchedule}
        onChangeSchedule={(row) => {
          setChanging(row)
          setSchedule(scheduleFromItem(row))
          setScheduleError('')
        }}
        onDelete={setPendingDelete}
        onDeletePayment={setPendingPaymentDelete}
      />
    )
  }
}

export function ScheduleFields({ schedule, onChange }) {
  return (
    <>
      <Field label="Schedule type">
        <select
          value={schedule.scheduleType}
          onChange={(event) => {
            const scheduleType = event.target.value
            onChange({
              ...schedule,
              scheduleType,
              scheduleDate: scheduleType === 'immediate'
                ? todayISO()
                : scheduleType === 'one-off' && schedule.scheduleType === 'immediate'
                  ? ''
                  : schedule.scheduleDate,
            })
          }}
        >
          {SCHEDULE_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </Field>
      {schedule.scheduleType === 'one-off' ? (
        <Field label="Expected date of payment">
          <input type="date" value={schedule.scheduleDate} onChange={(event) => onChange({ ...schedule, scheduleDate: event.target.value })} required />
        </Field>
      ) : null}
      {schedule.scheduleType === 'recurrent' ? (
        <>
          <Field label="Frequency">
            <select value={schedule.frequency} onChange={(event) => onChange({ ...schedule, frequency: event.target.value })}>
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
                      onChange={() => onChange({ ...schedule, weekdays: toggleNumber(schedule.weekdays, day.id) })}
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
                      onChange={() => onChange({ ...schedule, monthDays: toggleNumber(schedule.monthDays, day) })}
                    />
                    {day}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          {schedule.frequency === 'month-day' ? (
            <Field label="Day of the month">
              <div className="pay-month-day">
                <span>Every</span>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={schedule.monthDay || ''}
                  onChange={(event) => {
                    const monthDay = event.target.value
                    onChange({
                      ...schedule,
                      monthDay,
                      monthDays: monthDay ? [Number(monthDay)] : [],
                    })
                  }}
                  required
                />
                <span>of the month</span>
              </div>
            </Field>
          ) : null}
        </>
      ) : null}
    </>
  )
}

function PaymentRequestDescription({ text }) {
  const [expanded, setExpanded] = useState(false)
  const [needsToggle, setNeedsToggle] = useState(false)
  const ref = useRef(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node || expanded) return undefined
    const check = () => setNeedsToggle(node.scrollHeight > node.clientHeight + 1)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [text, expanded])

  if (!text) return null
  return (
    <div className="rq-payreq-desc">
      <p ref={ref} className={expanded ? '' : 'clamped'}>{text}</p>
      {needsToggle || expanded ? (
        <button
          className="rq-payreq-more"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      ) : null}
    </div>
  )
}

function PaymentRequestItem({
  item,
  request,
  user,
  store,
  state,
  locked,
  onSchedule,
  onReturn,
  onAddSchedule,
  onChangeSchedule,
  onDelete,
  onDeletePayment,
}) {
  const [open, setOpen] = useState(false)
  const [instancesOpen, setInstancesOpen] = useState(false)
  const detailsId = `payreq-details-${item.id}`
  const instancesId = `payreq-instances-${item.id}`
  const canDelete = !locked && canDeletePaymentRequest(user, request, item)
  const canSchedule = !locked && canSchedulePaymentRequest(user, request, item)
  const canReturn = !locked && canReturnPaymentRequestRecord(user, request, item)
  const canManageReturned = !locked && canManageReturnedPaymentRequest(user, request, item)
  const instances = paymentRequestInstances(request, item)
  const currentScheduled = instances.find((row) => canChangePaymentSchedule(user, request, row)) || item
  const canChange = !locked && canChangePaymentSchedule(user, request, currentScheduled)
  const canStop = !locked && canStopConfirmedPayment(user, request, item)
  const canResume = !locked && canResumeConfirmedPayment(user, request, item)
  const canAddSchedule = !locked && canAddAnotherSchedule(user, request, item)
  const canRemovePayment = canDeletePayment(user) && item.paymentId && !paymentIsDeleted(item)
  const displayStatus = paymentRequestDisplayStatus(item)
  const accountStatus = paymentRequestIsConfirmed(item) ? paymentRequestAccountStatus(request, item) : ''
  const missingSchedule = canSchedule ? paymentScheduleMissingMessage(item) : ''
  const hasActions = canSchedule || canReturn || canManageReturned || canChange || canStop || canResume || canAddSchedule || canRemovePayment || canDelete

  return (
    <article className={`rq-payreq ${open ? 'open' : ''}`}>
      <header>
        <button
          className="rq-payreq-toggle"
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={open ? `Hide details for ${item.number}` : `Show details for ${item.number}`}
          onClick={() => setOpen((value) => !value)}
        >
          <span>
            <strong>{item.number}</strong>
            <span className="muted">{paymentRequestKindLabel(item.kind)} · {money(item.amount)}</span>
          </span>
          <Icon name={open ? 'chevronup' : 'chevron'} size={18} />
        </button>
        <span className="rq-payreq-status">
          <StatusBadge map={PAYMENT_REQUEST_STATUS} status={displayStatus} />
          {accountStatus ? <StatusBadge map={PAYMENT_ACCOUNT_STATUS} status={accountStatus} /> : null}
        </span>
      </header>
      <PaymentRequestDescription text={item.reason} />
      {instances.length ? (
        <div className="payreq-instance-fold">
          <button
            className="payreq-instance-toggle"
            type="button"
            aria-expanded={instancesOpen}
            aria-controls={instancesId}
            onClick={() => setInstancesOpen((value) => !value)}
          >
            <span>{`${instances.length} instance${instances.length === 1 ? '' : 's'}`}</span>
            <Icon name={instancesOpen ? 'chevronup' : 'chevron'} size={16} />
          </button>
          {instancesOpen ? (
            <div id={instancesId} className="payreq-instance-list">
              {instances.map((instance) => (
                <PaymentInstanceLine key={instance.id} instance={{ ...instance, requestId: instance.requestId || request.id }} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {hasActions ? (
        <div className="rq-payreq-actions">
          {canSchedule || canReturn ? (
            <div className="btn-row">
              {canSchedule ? <button className="btn btn-small btn-primary" type="button" onClick={() => onSchedule(item)}>Schedule</button> : null}
              {canReturn ? <button className="btn btn-small btn-ghost" type="button" onClick={() => onReturn(item)}>Return</button> : null}
            </div>
          ) : null}
          {missingSchedule ? <p className="hint">{missingSchedule}</p> : null}
          {canManageReturned ? (
            <div className="btn-row">
              <button className="btn btn-small btn-primary" type="button" onClick={() => store.resendPaymentRequest(request.id, item.id)}>Resend</button>
              <button className="btn btn-small btn-ghost" type="button" onClick={() => store.archivePaymentRequest(request.id, item.id)}>Archive</button>
            </div>
          ) : null}
          {canChange || canStop || canResume || canAddSchedule ? (
            <div className="btn-row">
              {canAddSchedule ? <button className="btn btn-small btn-primary" type="button" onClick={() => onAddSchedule(item)}>Add another schedule</button> : null}
              {canStop ? <button className="btn btn-small btn-ghost" type="button" onClick={() => store.stopConfirmedPayment(request.id, item.id)}>Stop</button> : null}
              {canResume ? <button className="btn btn-small btn-primary" type="button" onClick={() => store.resumeConfirmedPayment(request.id, item.id)}>Resume</button> : null}
              {canChange ? <button className="btn btn-small btn-ghost" type="button" onClick={() => onChangeSchedule(currentScheduled)}>Change schedule</button> : null}
            </div>
          ) : null}
          {canRemovePayment ? (
            <button className="btn btn-danger btn-small" type="button" onClick={() => onDeletePayment(item)}>Delete payment</button>
          ) : null}
          {canDelete ? (
            <button className="btn btn-danger btn-small" type="button" onClick={() => onDelete(item)}>Delete</button>
          ) : null}
        </div>
      ) : null}
      <div id={detailsId} className="rq-payreq-details" hidden={!open}>
          <dl className="rq-payreq-facts">
            <div><dt>Invoice required</dt><dd>{item.invoiceRequired || item.invoiceStageId ? 'Yes' : 'No'}</dd></div>
            <div><dt>Approved invoice</dt><dd>{item.invoiceApproved ? `Yes · ${item.invoiceStageLabel || 'Stage recorded'}` : item.invoiceStageId ? `Waiting for ${item.invoiceStageLabel || 'stage approval'}` : 'No'}</dd></div>
            {item.status === 'pending' && !paymentRequestReadyForAccounts(request, item) ? <div><dt>Accounts</dt><dd>Shows after {item.invoiceStageLabel || 'the invoice stage'} is approved.</dd></div> : null}
            <div><dt>Vendor</dt><dd>{item.vendorName || '—'}</dd></div>
            <div><dt>Bank details</dt><dd>{[item.bankName, item.accountName, item.accountNumber, item.bankCode].filter(Boolean).join(' · ') || '—'}</dd></div>
            {item.paymentDetails ? <div><dt>Extra payment details/notes</dt><dd>{item.paymentDetails}</dd></div> : null}
            <div><dt>Expected payment</dt><dd>{formatDate(item.expectedDate)}</dd></div>
            {item.note ? <div><dt>Note</dt><dd>{item.note}</dd></div> : null}
            {item.status === 'returned' && item.returnNote ? <div><dt>Returned</dt><dd>{item.returnNote}</dd></div> : null}
            {item.scheduleType ? <div><dt>Schedule</dt><dd>{item.scheduleType === 'one-off' ? `One time · ${formatDate(item.scheduleDate || item.expectedDate)}` : item.scheduleType === 'immediate' ? `Immediate · ${formatDate(item.scheduleDate || item.expectedDate)}` : `${paymentScheduleLabel(item)}${item.scheduleDate ? ` · ${formatDate(item.scheduleDate)}` : ''}${accountStatus === 'stopped' ? ' · Stopped' : ''}`}</dd></div> : item.status === 'pending' ? <div><dt>Schedule</dt><dd>{paymentScheduleMissingMessage(item)}</dd></div> : null}
          </dl>
          <p className="muted">Made by {personName(state, item.createdBy)} · {formatWhen(item.createdAt)}</p>
          {paymentIsDeleted(item) ? <p className="hint">Payment deleted by {personName(state, item.paymentDeletedBy)}.</p> : null}
          {!canDelete && !(item.status === 'pending' && !item.archived) && !paymentIsDeleted(item) ? (
            <p className="hint">{item.archived ? 'This payment request is archived.' : paymentRequestIsConfirmed(item) ? (accountStatus === 'stopped' ? 'This payment is stopped. Resume it to continue.' : 'This payment request is confirmed. Its instances are listed above.') : 'This payment request can no longer be deleted.'}</p>
          ) : null}
      </div>
    </article>
  )
}

export function PaymentRequestDeskActions({ request, item, user, store, locked }) {
  const [returning, setReturning] = useState(false)
  const [returnNote, setReturnNote] = useState('')
  const [returnError, setReturnError] = useState('')
  const canSchedule = !locked && canSchedulePaymentRequest(user, request, item)
  const canReturn = !locked && canReturnPaymentRequestRecord(user, request, item)
  const canStop = !locked && canStopConfirmedPayment(user, request, item)
  const canResume = !locked && canResumeConfirmedPayment(user, request, item)
  const missingSchedule = canSchedule ? paymentScheduleMissingMessage(item) : ''
  if (!canSchedule && !canReturn && !canStop && !canResume) return null

  function openSchedule() {
    store.schedulePaymentRequest({
      requestId: request.id,
      paymentRequestId: item.id,
    })
  }

  function submitReturn(event) {
    event.preventDefault()
    if (returnNote.trim().length < 3) {
      setReturnError('Say why the payment request is returned.')
      return
    }
    store.setPaymentRequestStatus(request.id, item.id, 'returned', returnNote.trim())
    setReturning(false)
    setReturnNote('')
    setReturnError('')
  }

  return (
    <>
      <div className="btn-row">
        {canSchedule ? <button className="btn btn-primary" type="button" onClick={openSchedule}>Schedule</button> : null}
        {canReturn ? <button className="btn btn-ghost" type="button" onClick={() => { setReturning(true); setReturnNote(''); setReturnError('') }}>Return</button> : null}
        {canStop ? <button className="btn btn-ghost" type="button" onClick={() => store.stopConfirmedPayment(request.id, item.id)}>Stop</button> : null}
        {canResume ? <button className="btn btn-primary" type="button" onClick={() => store.resumeConfirmedPayment(request.id, item.id)}>Resume</button> : null}
      </div>
      {missingSchedule ? <p className="hint">{missingSchedule}</p> : null}
      {returning ? createPortal(
        <Modal title="Return Payment Request" onClose={() => setReturning(false)}>
          <form className="stack" onSubmit={submitReturn} noValidate>
            <Field label="Reason">
              <textarea rows={3} value={returnNote} onChange={(event) => setReturnNote(event.target.value)} required minLength={3} placeholder="Why this payment request is returned" />
            </Field>
            {returnError ? <p className="file-error">{returnError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => setReturning(false)}>Cancel</button>
              <button className="btn btn-primary" type="submit">Return</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
    </>
  )
}

export function paymentRequestFullRequestHash(requestId, tab = 'open', extra = {}) {
  const search = new URLSearchParams({ from: paymentRequestsFromParam(tab) })
  if (extra.addSchedule) search.set('addSchedule', extra.addSchedule)
  return `#/requests/${requestId}?${search.toString()}`
}

function paymentInstanceScheduleText(instance) {
  if (instance.scheduleType === 'one-off') return `One time · ${formatDate(instance.scheduleDate || instance.expectedDate)}`
  if (instance.scheduleType === 'immediate') return `Immediate · ${formatDate(instance.scheduleDate || instance.expectedDate)}`
  return `${paymentScheduleLabel(instance)}${instance.scheduleDate ? ` · ${formatDate(instance.scheduleDate)}` : ''}`
}

export function PaymentInstanceLine({ instance }) {
  const href = instance.paymentId && !paymentIsDeleted(instance) && instance.status !== 'declined'
    ? `#/payments/${instance.paymentId}`
    : instance.requestId
      ? `#/requests/${instance.requestId}?tab=cash`
      : ''
  return (
    <div className="payreq-instance-line">
      {href ? <a className="link" href={href}>{instance.number}</a> : <strong>{instance.number}</strong>}
      <span>{` · ${instance.vendorName || 'No vendor'} · ${money(instance.amount)} · ${paymentInstanceScheduleText(instance)}`}</span>
      <span className="payreq-instance-status">{' · '}<StatusBadge map={PAYMENT_INSTANCE_STATUS} status={paymentInstanceDisplayStatus(instance)} /></span>
      {instance.status === 'declined' && instance.returnNote ? <span className="muted">{instance.returnNote}</span> : null}
      {instance.status === 'disbursed' && instance.receiptName ? (
        <span>
          {instance.receiptName}
          {instance.receiptFileId ? <FileActions fileId={instance.receiptFileId} name={instance.receiptName} type={instance.receiptType} compact /> : null}
        </span>
      ) : null}
    </div>
  )
}

function VendorReviewLine({ review, state, showRequest = false }) {
  return (
    <p>
      <strong>{personName(state, review.authorId)}</strong>
      {showRequest ? ` · ${review.requestNumber || 'Request'}` : ''}
      {' · '}{formatWhen(review.at)}
      <br />
      {review.text}
    </p>
  )
}

function VendorReviewDialog({ vendor, request, user, store, state, onClose }) {
  const mine = vendorReviewFor(vendor, request.id, user.id)
  const canReview = canReviewVendorOnRequest(user, request, vendor, state)
  const reviews = (vendor.reviews || []).filter((review) => review.requestId === request.id)
  const [text, setText] = useState(mine?.text || '')
  const [saving, setSaving] = useState(false)
  return createPortal(
    <Modal title={`${mine && canReview ? 'Update review' : 'Review'} · ${vendor.name}`} onClose={onClose}>
      <div className="stack">
        <p className="hint">{request.number} · {request.title}</p>
        {reviews.length ? reviews.map((review) => (
          <VendorReviewLine key={review.id} review={review} state={state} />
        )) : <p className="hint">No review yet for this request.</p>}
        {canReview ? (
          <form
            className="stack"
            onSubmit={async (event) => {
              event.preventDefault()
              setSaving(true)
              try {
                const next = await store.reviewVendor({ vendorId: vendor.id, requestId: request.id, text })
                if (next?.flash?.tone === 'bad') {
                  setSaving(false)
                  return
                }
                onClose()
              } catch {
                setSaving(false)
              }
            }}
          >
            <Field label={mine ? 'Update your review' : 'Your review'}>
              <textarea rows={3} value={text} onChange={(event) => setText(event.target.value)} required minLength={3} />
            </Field>
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={onClose} disabled={saving}>Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={saving}>{mine ? 'Update review' : 'Save review'}</button>
            </div>
          </form>
        ) : (
          <div className="btn-row">
            <button className="btn btn-ghost" type="button" onClick={onClose}>Close</button>
          </div>
        )}
      </div>
    </Modal>,
    document.body,
  )
}

export function VendorReviewsCard({ request, user, store, state }) {
  const vendors = vendorsOnRequestPayments(state, request)
  const [openVendorId, setOpenVendorId] = useState('')
  if (!vendors.length) return null
  const openVendor = vendors.find((vendor) => vendor.id === openVendorId) || null
  return (
    <article className="card rq-card">
      <h2 className="rq-h2"><Icon name="building" size={20} /> Vendor Reviews <InfoTip label="Vendor review instructions">The request creator can review each vendor added to a payment under this request. Each review is saved against that vendor and this request.</InfoTip></h2>
      <div className="vr-list">
        {vendors.map((vendor) => {
          const mine = vendorReviewFor(vendor, request.id, user.id)
          const canReview = canReviewVendorOnRequest(user, request, vendor, state)
          const reviewed = Boolean(mine) || (vendor.reviews || []).some((review) => review.requestId === request.id)
          return (
            <div key={vendor.id} className="vr-row">
              {reviewed ? (
                <button className="btn btn-small btn-ghost vr-reviewed" type="button" onClick={() => setOpenVendorId(vendor.id)}>Reviewed</button>
              ) : canReview ? (
                <button className="btn btn-small btn-primary" type="button" onClick={() => setOpenVendorId(vendor.id)}>Review</button>
              ) : null}
              <a href={`#/suppliers/${vendor.id}`}>{vendor.name}</a>
            </div>
          )
        })}
      </div>
      {openVendor ? (
        <VendorReviewDialog
          vendor={openVendor}
          request={request}
          user={user}
          store={store}
          state={state}
          onClose={() => setOpenVendorId('')}
        />
      ) : null}
    </article>
  )
}
