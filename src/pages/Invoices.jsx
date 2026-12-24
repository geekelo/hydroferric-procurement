import { useState } from 'react'
import { INVOICE_STATUS } from '../domain/constants.js'
import { canFileDocuments } from '../domain/documents.js'
import { isRequestParty } from '../domain/desk.js'
import { currentUser, effectiveInvoiceStatus, personName, projectById, supplierById } from '../domain/selectors.js'
import { projectPageHash } from '../domain/projects.js'
import { useStore } from '../domain/store.jsx'
import { invoiceOutstanding } from '../domain/workflow.js'
import { formatDate, formatWhen, money, todayISO } from '../lib/format.js'
import { downloadCsv, downloadExcel } from '../lib/export.js'
import { Icon } from '../components/Icons.jsx'
import { FileActions } from '../components/FileActions.jsx'
import { fileAccept, storeUploadedFile } from '../lib/files.js'
import { Empty, Field, InfoTip, Notice, PageHead, ReceiverAccount, StatusBadge, Timeline } from '../components/ui.jsx'

export function Invoices() {
  const { state } = useStore()
  const user = currentUser(state)
  const [status, setStatus] = useState('')
  const own = new Set(state.requests.filter((request) => isRequestParty(user, request)).map((request) => request.id))
  const rows = state.invoices
    .filter((invoice) => user.role !== 'requester' || own.has(invoice.requestId))
    .filter((invoice) => !status || invoice.status === status || effectiveInvoiceStatus(invoice) === status)

  function exportRows(kind) {
    const data = rows.map((invoice) => ({
      Reference: invoice.reference,
      Supplier: supplierById(state, invoice.supplierId)?.name || '',
      Due: invoice.dueDate,
      Amount: invoice.amount,
      Outstanding: invoiceOutstanding(invoice),
      Status: effectiveInvoiceStatus(invoice),
    }))
    if (kind === 'csv') downloadCsv('hydroferric-invoices.csv', data)
    else downloadExcel('hydroferric-invoices.xls', data)
  }

  return (
    <>
      <PageHead kicker="03 / Payments" title="Invoices" info="Invoices are tied to a purchase order. Duplicates and amounts above the order are flagged before anyone can schedule a payment.">
        {['finance', 'procurement', 'admin'].includes(user.role) ? <a className="btn btn-primary" href="#/invoices/new">Record invoice</a> : null}
        <button className="btn btn-ghost btn-small" type="button" onClick={() => exportRows('csv')}>CSV</button>
        <button className="btn btn-ghost btn-small" type="button" onClick={() => exportRows('xls')}>Excel</button>
      </PageHead>
      <div className="toolbar">
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Invoice status">
          <option value="">All statuses</option>
          <option value="overdue">Overdue</option>
          {Object.entries(INVOICE_STATUS).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
        </select>
      </div>
      {rows.length ? (
        <div className="table-wrap card">
          <table className="table">
            <thead>
              <tr><th>Reference</th><th>Supplier</th><th>Project</th><th>Due</th><th>Status</th><th>Outstanding</th></tr>
            </thead>
            <tbody>
              {rows.map((invoice) => {
                const tone = effectiveInvoiceStatus(invoice)
                return (
                  <tr key={invoice.id}>
                    <td data-label="Reference"><a className="link" href={`#/invoices/${invoice.id}`}>{invoice.reference}</a></td>
                    <td data-label="Supplier">{supplierById(state, invoice.supplierId)?.name}</td>
                    <td data-label="Project">{projectById(state, invoice.projectId)?.code}</td>
                    <td data-label="Due">{formatDate(invoice.dueDate)}</td>
                    <td data-label="Status">{tone === 'overdue' ? <StatusBadge map={{ overdue: { label: 'Overdue', tone: 'bad' } }} status="overdue" /> : <StatusBadge map={INVOICE_STATUS} status={invoice.status} />}</td>
                    <td className="num" data-label="Outstanding">{money(invoiceOutstanding(invoice))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No Invoices in This View" />}
    </>
  )
}

export function InvoiceForm({ poId }) {
  const { state, saveInvoice } = useStore()
  const user = currentUser(state)
  const orders = state.orders.filter((order) => order.status === 'issued')
  const [form, setForm] = useState({
    poId: poId || orders[0]?.id || '',
    reference: '',
    invoiceDate: todayISO(),
    dueDate: '',
    amount: '',
    description: '',
    attachmentName: '',
    fileId: '',
    fileType: '',
  })
  const [fileError, setFileError] = useState('')
  const order = state.orders.find((item) => item.id === form.poId)
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  return (
    <>
      <PageHead kicker="03 / Payments" title="Record an Invoice" info="Use the supplier’s own invoice reference. A repeated reference is kept and flagged, not silently dropped." />
      <form className="card card-pad stack" onSubmit={(event) => { event.preventDefault(); saveInvoice({ ...form, amount: Number(form.amount) }) }}>
        <div className="form-grid">
          <Field label="Purchase order" className="span-2">
            <select value={form.poId} onChange={set('poId')}>
              {orders.map((item) => <option key={item.id} value={item.id}>{item.number} · {supplierById(state, item.supplierId)?.name} · {money(item.total)}</option>)}
            </select>
          </Field>
          <Field label="Supplier reference"><input value={form.reference} onChange={set('reference')} required /></Field>
          <Field label="Amount"><input type="number" min="1" value={form.amount} onChange={set('amount')} required /></Field>
          <Field label="Invoice date"><input type="date" value={form.invoiceDate} onChange={set('invoiceDate')} required /></Field>
          <Field label="Due date"><input type="date" value={form.dueDate} onChange={set('dueDate')} required /></Field>
          <Field label="Description" className="span-2"><textarea rows={2} value={form.description} onChange={set('description')} /></Field>
          {canFileDocuments(user) ? (
            <Field label="Supporting document" className="span-2">
              <input
                type="file"
                accept={fileAccept()}
                onChange={async (event) => {
                  const file = event.target.files?.[0]
                  if (!file) {
                    setForm({ ...form, attachmentName: '', fileId: '', fileType: '' })
                    return
                  }
                  try {
                    const stored = await storeUploadedFile(file)
                    setFileError('')
                    setForm({ ...form, attachmentName: stored.name, fileId: stored.id, fileType: stored.type })
                  } catch (err) {
                    setFileError(err.message || 'The file could not be uploaded.')
                  }
                }}
              />
              {form.attachmentName ? <FileActions fileId={form.fileId} name={form.attachmentName} type={form.fileType} compact /> : null}
              {fileError ? <p className="hint file-error">{fileError}</p> : null}
            </Field>
          ) : <p className="hint span-2"><InfoTip label="Invoice file instructions">The invoice file is added on the request by the HOD, procurement, accounts, the MD or the site admin.</InfoTip></p>}
        </div>
        {order ? <p className="hint">Order total {money(order.total)}. Supplier {supplierById(state, order.supplierId)?.name}.</p> : null}
        <button className="btn btn-primary" type="submit">Save invoice</button>
      </form>
    </>
  )
}

export function InvoiceDetail({ id }) {
  const { state, resolveInvoice } = useStore()
  const user = currentUser(state)
  const invoice = state.invoices.find((item) => item.id === id)
  const [comment, setComment] = useState('')
  if (!invoice) return <Empty title="Invoice Not Found" />
  const request = state.requests.find((item) => item.id === invoice.requestId)
  if (user.role === 'requester' && request?.requesterId !== user.id) return <Empty title="This Invoice Is Not on Your Desk" />
  const order = state.orders.find((item) => item.id === invoice.poId)
  const project = projectById(state, invoice.projectId)
  const supplier = supplierById(state, invoice.supplierId)
  const duplicate = state.invoices.find((item) => item.id === invoice.duplicateOf)
  const tone = effectiveInvoiceStatus(invoice)
  const finance = ['finance', 'admin'].includes(user.role)
  const outstanding = invoiceOutstanding(invoice)
  const matchTone = invoice.status === 'duplicate' || invoice.status === 'mismatch' ? 'warn' : 'good'
  const paid = invoice.status === 'paid' || (Number(invoice.paidAmount) > 0 && outstanding <= 0)
  return (
    <div className="invoice-page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <a href="#/payments">Payments</a>
        <span aria-hidden="true">/</span>
        <strong>{invoice.reference}</strong>
      </nav>
      <header className="invoice-head">
        <div>
          <h1>{invoice.reference}</h1>
          <p className="lead">{invoice.description || invoice.matchNote || 'Supplier invoice'}</p>
        </div>
        <div className={`invoice-status tone-${tone === 'overdue' ? 'bad' : paid ? 'good' : 'info'}`}>
          {paid ? <Icon name="check" size={16} /> : null}
          {tone === 'overdue' ? 'Overdue' : (INVOICE_STATUS[invoice.status]?.label || invoice.status)}
        </div>
      </header>
      <section className="invoice-summary" aria-label="Invoice amounts">
        <div>
          <span>Invoice Amount</span>
          <strong>{money(invoice.amount)}</strong>
        </div>
        <div>
          <span>Amount Paid</span>
          <strong>{money(invoice.paidAmount)}</strong>
        </div>
        <div>
          <span>Outstanding</span>
          <strong>{money(outstanding)}</strong>
        </div>
      </section>
      <section className="invoice-grid">
        <article className="card card-pad invoice-panel">
          <h2>Invoice and Procurement Details</h2>
          <dl className="invoice-facts">
            <div><dt>Supplier</dt><dd><a href={`#/suppliers/${invoice.supplierId}`}>{supplier?.name || '—'}</a></dd></div>
            <div><dt>Project</dt><dd><a href={projectPageHash(invoice.projectId)}>{project?.name || '—'}</a></dd></div>
            <div><dt>Purchase Order</dt><dd>{order ? <a href={`#/orders/${order.id}`}>{order.number}</a> : '—'}</dd></div>
            <div><dt>Request</dt><dd>{request ? <a href={`#/requests/${request.id}`}>{request.number}</a> : '—'}</dd></div>
            <div><dt>Invoice Date</dt><dd>{formatDate(invoice.invoiceDate)}</dd></div>
            <div><dt>Due Date</dt><dd>{formatDate(invoice.dueDate)}</dd></div>
            <div>
              <dt>Document</dt>
              <dd>
                {invoice.attachmentName ? (
                  <span className="invoice-doc">
                    <Icon name="file" size={16} />
                    <span>{invoice.attachmentName}</span>
                    {invoice.fileId ? <FileActions fileId={invoice.fileId} name={invoice.attachmentName} compact /> : null}
                  </span>
                ) : '—'}
              </dd>
            </div>
          </dl>
        </article>
        <article className="card card-pad invoice-panel">
          <h2>Payment Receiver</h2>
          <ReceiverAccount supplier={supplier} copyable stacked />
        </article>
      </section>
      {invoice.matchNote ? (
        <div className={`invoice-match tone-${matchTone}`}>
          <Icon name="check" size={18} />
          <span>{invoice.matchNote}</span>
        </div>
      ) : null}
      {duplicate ? <p className="hint">Possible duplicate of <a href={`#/invoices/${duplicate.id}`}>{duplicate.reference}</a> recorded {formatDate(duplicate.createdAt)}.</p> : null}
      {finance && ['submitted', 'mismatch', 'duplicate'].includes(invoice.status) ? (
        <form className="card card-pad stack" onSubmit={(event) => event.preventDefault()}>
          <h2>Match Review</h2>
          <Field label="Comment"><textarea rows={2} value={comment} onChange={(event) => setComment(event.target.value)} /></Field>
          <div className="btn-row">
            {invoice.status === 'submitted' ? <button className="btn btn-primary" type="button" onClick={() => resolveInvoice(invoice.id, 'accept', comment)}>Accept match</button> : null}
            {invoice.status === 'mismatch' ? <button className="btn btn-primary" type="button" onClick={() => resolveInvoice(invoice.id, 'accept-variance', comment)}>Accept variance</button> : null}
            {invoice.status === 'duplicate' ? <button className="btn btn-teal" type="button" onClick={() => resolveInvoice(invoice.id, 'release', comment)}>Release duplicate</button> : null}
            <button className="btn btn-danger" type="button" onClick={() => resolveInvoice(invoice.id, 'reject', comment)}>Reject</button>
          </div>
        </form>
      ) : null}
      {invoice.status === 'held' ? <Notice tone="warn">Payment is held until project verification is approved.</Notice> : null}
      <article className="card card-pad">
        <h2>History</h2>
        <Timeline items={[...invoice.history].reverse().map((item) => ({
          id: item.id,
          action: item.action,
          meta: `${personName(state, item.actorId)} · ${formatWhen(item.at)}`,
          comment: item.comment,
        }))} />
      </article>
    </div>
  )
}
