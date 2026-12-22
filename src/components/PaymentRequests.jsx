import { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  PAYMENT_REQUEST_KINDS,
  PAYMENT_REQUEST_RECORD_STATUSES,
  PAYMENT_REQUEST_STATUS,
  canCreatePaymentRequest,
  canDeletePaymentRequest,
  canSetPaymentRequestStatus,
  invoiceStagesFor,
  paymentRequestKindLabel,
  paymentRequestsOf,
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

export function PaymentRequestsCard({ request, user, store, state, locked }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [returning, setReturning] = useState(null)
  const [returnNote, setReturnNote] = useState('')
  const rows = paymentRequestsOf(request)
  const canCreate = !locked && canCreatePaymentRequest(user, request)
  const canStatus = !locked && canSetPaymentRequestStatus(user, request)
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

  function submit() {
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
  }

  return (
    <article className="card rq-card">
      <div className="rq-payreq-head">
        <h2 className="rq-h2"><Icon name="invoice" size={20} /> Payment requests</h2>
        {canCreate ? <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>Make payment request</button> : null}
      </div>
      <p className="hint">A payment request sits on this requisition. It is separate from the document stages.</p>
      {rows.length ? (
        <div className="rq-payreq-list">
          {rows.map((item) => {
            const canDelete = !locked && canDeletePaymentRequest(user, request, item)
            return (
              <article key={item.id} className="rq-payreq">
                <header>
                  <div>
                    <strong>{item.number}</strong>
                    <span className="muted">{paymentRequestKindLabel(item.kind)} · {money(item.amount)}</span>
                  </div>
                  <StatusBadge map={PAYMENT_REQUEST_STATUS} status={item.status} />
                </header>
                <dl className="rq-payreq-facts">
                  <div><dt>Reason</dt><dd>{item.reason}</dd></div>
                  <div><dt>Invoice approved</dt><dd>{item.invoiceApproved ? `Yes · ${item.invoiceStageLabel || 'Stage recorded'}` : 'No'}</dd></div>
                  <div><dt>Vendor</dt><dd>{item.vendorName}</dd></div>
                  <div><dt>Bank / payment details</dt><dd>{[item.bankName, item.accountName, item.accountNumber, item.paymentDetails].filter(Boolean).join(' · ') || '—'}</dd></div>
                  <div><dt>Expected payment</dt><dd>{formatDate(item.expectedDate)}</dd></div>
                  {item.note ? <div><dt>Note</dt><dd>{item.note}</dd></div> : null}
                  {item.status === 'returned' && item.returnNote ? <div><dt>Returned</dt><dd>{item.returnNote}</dd></div> : null}
                </dl>
                <p className="muted">Made by {personName(state, item.createdBy)} · {formatWhen(item.createdAt)}</p>
                {canStatus ? (
                  <div className="btn-row">
                    {PAYMENT_REQUEST_RECORD_STATUSES.filter((status) => status !== item.status).map((status) => (
                      <button
                        key={status}
                        className={`btn btn-small ${status === 'returned' ? 'btn-ghost' : 'btn-ghost'}`}
                        type="button"
                        onClick={() => {
                          if (status === 'returned') {
                            setReturning(item)
                            setReturnNote('')
                            return
                          }
                          store.setPaymentRequestStatus(request.id, item.id, status)
                        }}
                      >
                        {PAYMENT_REQUEST_STATUS[status].label}
                      </button>
                    ))}
                  </div>
                ) : null}
                {canDelete ? (
                  <button className="btn btn-danger btn-small" type="button" onClick={() => setPendingDelete(item)}>Delete</button>
                ) : item.status !== 'pending' ? (
                  <p className="hint">This payment request can no longer be deleted.</p>
                ) : null}
              </article>
            )
          })}
        </div>
      ) : <Empty title="No payment requests" text="Make a payment request when this requisition needs a part or full payment." />}
      {open ? createPortal(
        <Modal title="Make payment request" wide onClose={() => setOpen(false)}>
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
          <div className="btn-row">
            <button className="btn btn-ghost" type="button" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn-primary" type="button" onClick={submit}>Make payment request</button>
          </div>
        </Modal>,
        document.body,
      ) : null}
      {returning ? createPortal(
        <Modal title="Return payment request" onClose={() => setReturning(null)}>
          <Field label="Reason">
            <textarea rows={3} value={returnNote} onChange={(event) => setReturnNote(event.target.value)} required minLength={3} placeholder="Why this payment request is returned" />
          </Field>
          <div className="btn-row">
            <button className="btn btn-ghost" type="button" onClick={() => setReturning(null)}>Cancel</button>
            <button className="btn btn-primary" type="button" onClick={() => {
              if (returnNote.trim().length < 3) return
              store.setPaymentRequestStatus(request.id, returning.id, 'returned', returnNote.trim())
              setReturning(null)
            }}>Return</button>
          </div>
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
