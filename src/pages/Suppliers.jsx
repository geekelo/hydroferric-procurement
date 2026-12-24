import { useState } from 'react'
import { PAYMENT_TERMS } from '../domain/filters.js'
import { currentUser, personName } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { disbursed, invoiceOutstanding } from '../domain/workflow.js'
import {
  canManageVendors,
  canSeeInactiveVendors,
  vendorIsActive,
  vendorUsedOnPayment,
  visibleVendors,
  withVendorDefaults,
} from '../domain/vendors.js'
import { formatWhen, money } from '../lib/format.js'
import { Icon } from '../components/Icons.jsx'
import { Badge, ConfirmDialog, Empty, Field, Modal, PageHead } from '../components/ui.jsx'

const EMPTY = {
  name: '',
  category: 'General',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  taxId: '',
  specialNotes: '',
  paymentTerms: '',
  paymentDays: '',
  bankName: '',
  accountName: '',
  accountNumber: '',
  bankCode: '',
  documentName: '',
}

export function Suppliers() {
  const { state } = useStore()
  const user = currentUser(state)
  const manage = canManageVendors(user)
  const seeInactive = canSeeInactiveVendors(user)
  const [tab, setTab] = useState('active')
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const pool = visibleVendors(state, user).filter((supplier) => {
    if (!seeInactive) return vendorIsActive(supplier)
    return tab === 'inactive' ? !vendorIsActive(supplier) : vendorIsActive(supplier)
  })
  const rows = pool.filter((supplier) => !needle || `${supplier.name} ${supplier.category}`.toLowerCase().includes(needle))
  return (
    <>
      <PageHead kicker={manage ? 'Administration' : 'Vendors'} title="Vendors" info={manage ? 'Add vendors, keep bank details, and set a vendor inactive or active with a reason.' : 'Active vendors, bank details and reviews.'}>
        {manage ? <a className="btn btn-ghost" href="#/suppliers/new">Add vendor</a> : null}
      </PageHead>
      {seeInactive ? (
        <div className="tabs">
          <button type="button" className={`tab ${tab === 'active' ? 'on' : ''}`} onClick={() => setTab('active')}>Active</button>
          <button type="button" className={`tab ${tab === 'inactive' ? 'on' : ''}`} onClick={() => setTab('inactive')}>Inactive</button>
        </div>
      ) : null}
      <div className="toolbar">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search vendors" aria-label="Search vendors" />
      </div>
      <div className="cards">
        {rows.length ? rows.map((supplier) => {
          const paid = state.payments.filter((payment) => payment.supplierId === supplier.id).reduce((sum, payment) => sum + disbursed(payment), 0)
          const open = state.invoices.filter((invoice) => invoice.supplierId === supplier.id && !['rejected', 'duplicate'].includes(invoice.status)).reduce((sum, invoice) => sum + invoiceOutstanding(invoice), 0)
          return (
            <a key={supplier.id} className="card card-pad supplier-card" href={`#/suppliers/${supplier.id}`}>
              <Badge tone={vendorIsActive(supplier) ? 'good' : 'neutral'}>{vendorIsActive(supplier) ? 'active' : 'inactive'}</Badge>
              <strong>{supplier.name}</strong>
              <span>{supplier.category}</span>
              <span>{supplier.bankName || supplier.accountNumber ? [supplier.bankName, supplier.accountNumber].filter(Boolean).join(' · ') : 'No bank details'}</span>
              <em>{(supplier.reviews || []).length === 1 ? '1 review' : `${(supplier.reviews || []).length} reviews`} · Paid {money(paid)} · open {money(open)}</em>
            </a>
          )
        }) : <Empty title={tab === 'inactive' ? 'No Inactive Vendors' : 'No Vendors Yet'} text={manage ? 'Add a vendor before a payment request can name one.' : 'Active vendors appear here once they are added.'} />}
      </div>
    </>
  )
}

export function SupplierForm({ id }) {
  const { state, saveSupplier } = useStore()
  const user = currentUser(state)
  const existing = withVendorDefaults(state.suppliers.find((supplier) => supplier.id === id))
  const [form, setForm] = useState(existing ? { ...EMPTY, ...existing, documentName: '' } : EMPTY)
  if (!canManageVendors(user)) return <Empty title="You Cannot Add or Edit Vendors" />
  if (id && !existing) return <Empty title="Vendor Not Found" />
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  return (
    <>
      <PageHead kicker="Administration" title={existing ? existing.name : 'New Vendor'} />
      <form className="card card-pad stack" onSubmit={(event) => { event.preventDefault(); saveSupplier(form) }}>
        <VendorFields form={form} set={set} />
        <button className="btn btn-primary" type="submit">Save vendor</button>
      </form>
    </>
  )
}

export function SupplierDetail({ id }) {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const supplier = withVendorDefaults(state.suppliers.find((item) => item.id === id))
  const manage = canManageVendors(user)
  const [statusOpen, setStatusOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  if (!supplier) return <Empty title="Vendor Not Found" />
  if (!vendorIsActive(supplier) && !canSeeInactiveVendors(user)) return <Empty title="Vendor Not Found" />
  const quotes = state.quotations.filter((quote) => quote.supplierId === id)
  const invoices = state.invoices.filter((invoice) => invoice.supplierId === id)
  const payments = state.payments.filter((payment) => payment.supplierId === id)
  const used = vendorUsedOnPayment(state, supplier)
  const nextStatus = vendorIsActive(supplier) ? 'inactive' : 'active'
  return (
    <>
      <PageHead kicker={manage ? 'Administration' : 'Vendors'} title={supplier.name} lead={`${supplier.category} · ${supplier.contactName || 'No contact'} · ${supplier.email || 'No email on file'}`}>
        {manage ? <a className="btn btn-ghost" href={`#/suppliers/${supplier.id}/edit`}>Edit</a> : null}
        {manage ? (
          <button className="btn btn-primary" type="button" onClick={() => { setStatusOpen(true); setReason(''); setReasonError('') }}>
            {vendorIsActive(supplier) ? 'Set inactive' : 'Reactivate'}
          </button>
        ) : null}
        {manage && !used ? <button className="btn btn-danger" type="button" onClick={() => setConfirmDelete(true)}>Delete</button> : null}
      </PageHead>
      {!vendorIsActive(supplier) ? <p className="hint">Inactive. {supplier.statusReason || 'No reason recorded.'}</p> : null}
      {manage && used ? <p className="hint">This vendor is on a payment, so it can be set inactive. It cannot be deleted.</p> : null}
      <article className="card card-pad">
        <dl className="meta">
          <div><dt>Phone</dt><dd>{supplier.phone || '—'}</dd></div>
          <div><dt>Address</dt><dd>{supplier.address || '—'}</dd></div>
          <div><dt>Tax ID</dt><dd>{supplier.taxId || '—'}</dd></div>
          <div><dt>Status</dt><dd>{vendorIsActive(supplier) ? 'Active' : 'Inactive'}</dd></div>
          <div><dt>Account Name</dt><dd>{supplier.accountName || '—'}</dd></div>
          <div><dt>Bank</dt><dd>{supplier.bankName || '—'}</dd></div>
          <div><dt>Account Number</dt><dd>{supplier.accountNumber || '—'}</dd></div>
          <div><dt>Bank Code</dt><dd>{supplier.bankCode || '—'}</dd></div>
        </dl>
        <div className="chips">{(supplier.documents || []).map((doc) => <span key={doc.id} className="chip">{doc.name}</span>)}</div>
      </article>
      {supplier.specialNotes ? (
        <article className="card card-pad">
          <h2>Special Review Notes</h2>
          <p>{supplier.specialNotes}</p>
        </article>
      ) : null}
      <CollapsibleCard id="supplier-reviews" title="Reviews">
        {(supplier.reviews || []).length ? supplier.reviews.map((review) => (
          <p key={review.id}><strong>{personName(state, review.authorId)}</strong> · {review.requestNumber || 'Request'} · {formatWhen(review.at)}<br />{review.text}</p>
        )) : <p className="hint">No reviews yet.</p>}
      </CollapsibleCard>
      {manage && (supplier.statusHistory || []).length ? (
        <article className="card card-pad">
          <h2>Status History</h2>
          {supplier.statusHistory.map((entry) => (
            <p key={entry.id}>{entry.status === 'inactive' ? 'Set inactive' : 'Reactivated'} by {personName(state, entry.by)} · {formatWhen(entry.at)}<br />{entry.reason}</p>
          ))}
        </article>
      ) : null}
      <div className="split">
        <CollapsibleCard id="supplier-quotations" title="Quotations">
          {quotes.length ? quotes.map((quote) => <p key={quote.id}><a href={`#/requests/${quote.requestId}`}>{quote.number}</a> · {money(quote.amount)} · {quote.status}</p>) : <p className="hint">No quotations.</p>}
        </CollapsibleCard>
        <CollapsibleCard id="supplier-invoices" title="Invoices and Payments">
          {invoices.map((invoice) => <p key={invoice.id}><a href={`#/invoices/${invoice.id}`}>{invoice.reference}</a> · {invoice.status} · {money(invoiceOutstanding(invoice))} open</p>)}
          {payments.map((payment) => <p key={payment.id}><a href={`#/payments/${payment.id}`}>{payment.number}</a> · {money(disbursed(payment))} recorded</p>)}
          {!invoices.length && !payments.length ? <p className="hint">No invoices yet.</p> : null}
        </CollapsibleCard>
      </div>
      {statusOpen ? (
        <Modal title={nextStatus === 'inactive' ? 'Set Vendor Inactive' : 'Reactivate Vendor'} onClose={() => setStatusOpen(false)}>
          <form className="stack" onSubmit={(event) => {
            event.preventDefault()
            if (reason.trim().length < 3) {
              setReasonError(nextStatus === 'inactive' ? 'Give a reason for setting this vendor inactive.' : 'Give a reason for reactivating this vendor.')
              return
            }
            store.setVendorStatus(supplier.id, nextStatus, reason)
            setStatusOpen(false)
          }}>
            <Field label={nextStatus === 'inactive' ? 'Reason for setting inactive' : 'Reason for reactivating'}>
              <textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} required minLength={3} />
            </Field>
            {reasonError ? <p className="file-error">{reasonError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => setStatusOpen(false)}>Cancel</button>
              <button className="btn btn-primary" type="submit">{nextStatus === 'inactive' ? 'Set inactive' : 'Reactivate'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {confirmDelete ? (
        <ConfirmDialog
          title="Delete Vendor"
          text={`${supplier.name} has not been added to a payment. Delete this vendor?`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { store.deleteVendor(supplier.id); setConfirmDelete(false) }}
        />
      ) : null}
    </>
  )
}

function CollapsibleCard({ id, title, children }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="card card-pad supplier-section">
      <button
        className="supplier-section-toggle"
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <h2>{title}</h2>
        <Icon name={open ? 'chevronup' : 'chevron'} size={18} />
      </button>
      <div id={id} className="supplier-section-body" hidden={!open}>{children}</div>
    </article>
  )
}

function VendorFields({ form, set }) {
  return (
    <div className="form-grid">
      <Field label="Name" className="span-2"><input value={form.name} onChange={set('name')} required /></Field>
      <Field label="Category"><input value={form.category} onChange={set('category')} /></Field>
      <Field label="Payment terms">
        <select value={form.paymentTerms || ''} onChange={set('paymentTerms')}>
          <option value="">Not agreed</option>
          {PAYMENT_TERMS.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
        </select>
      </Field>
      {form.paymentTerms === 'days' ? (
        <Field label="Number of days" hint="Counted from the invoice date">
          <input type="number" min="1" value={form.paymentDays || ''} onChange={set('paymentDays')} />
        </Field>
      ) : null}
      <Field label="Contact"><input value={form.contactName} onChange={set('contactName')} /></Field>
      <Field label="Email"><input type="email" value={form.email} onChange={set('email')} placeholder="Needed for payment notices" /></Field>
      <Field label="Phone"><input value={form.phone} onChange={set('phone')} /></Field>
      <Field label="Tax ID"><input value={form.taxId} onChange={set('taxId')} /></Field>
      <Field label="Address" className="span-2"><input value={form.address} onChange={set('address')} /></Field>
      <Field label="Account Name"><input value={form.accountName} onChange={set('accountName')} /></Field>
      <Field label="Bank"><input value={form.bankName} onChange={set('bankName')} /></Field>
      <Field label="Account Number"><input value={form.accountNumber} onChange={set('accountNumber')} /></Field>
      <Field label="Bank Code"><input value={form.bankCode} onChange={set('bankCode')} /></Field>
      <Field label="Special review notes" className="span-2" hint="These notes pop up when this vendor is selected for a payment.">
        <textarea rows={3} value={form.specialNotes || ''} onChange={set('specialNotes')} />
      </Field>
      <Field label="Add a document on file" className="span-2"><input value={form.documentName} onChange={set('documentName')} placeholder="Certificate name" /></Field>
    </div>
  )
}

