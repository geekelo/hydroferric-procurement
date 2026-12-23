import { useEffect, useMemo, useState } from 'react'
import { PAYMENT_CONTROL, PAYMENT_STATUS, SCHEDULE_STATUS } from '../domain/constants.js'
import { isAccountsDepartment } from '../domain/desk.js'
import { hasPrivilege } from '../domain/privileges.js'
import { accountSummary, currentUser, personName, supplierById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { disbursed, invoiceOutstanding, lockedAmount, pendingLevel, userMayDecide, alreadyActed } from '../domain/workflow.js'
import { formatDate, formatWhen, money, todayISO } from '../lib/format.js'
import { PAYMENT_WINDOWS, dateInRange, paymentTermLabel, paymentWindowRange } from '../domain/filters.js'
import { paymentReceiverDetails, paymentRequestOccurrenceDate, paymentRequestOccursInRange, paymentRequestScheduleDate, paymentScheduleLabel, paymentScheduleTypeLabel, scheduledPaymentRequests } from '../domain/paymentRequests.js'
import { FileActions } from '../components/FileActions.jsx'
import { fileAccept, storeUploadedFile } from '../lib/files.js'
import { DecisionForm, Empty, Field, Notice, PageHead, ReceiverAccount, StatusBadge, Timeline } from '../components/ui.jsx'

function shift(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return todayISO(date)
}

export function Payments({ view = 'all' }) {
  const { state, createSchedule } = useStore()
  const user = currentUser(state)
  const canSchedules = (hasPrivilege(user, 'see_schedules') || isAccountsDepartment(user)) && view !== 'disbursements'
  const canDisbursements = hasPrivilege(user, 'see_disbursements') && view !== 'schedules'
  const canCreate = hasPrivilege(user, 'act_create_schedule') && view !== 'disbursements'
  const [from, setFrom] = useState(shift(-45))
  const [to, setTo] = useState(shift(30))
  const [picked, setPicked] = useState({})
  const [windowId, setWindowId] = useState('month')
  const [panel, setPanel] = useState(() => (canSchedules ? 'schedules' : 'disbursements'))
  const range = paymentWindowRange(windowId)
  const own = new Set(state.requests.filter((request) => request.requesterId === user.id).map((request) => request.id))
  const eligible = useMemo(() => state.invoices.filter((invoice) => {
    if (!['approved', 'partially_paid'].includes(invoice.status)) return false
    if (invoice.dueDate < from || invoice.dueDate > to) return false
    if (!dateInRange(invoice.dueDate, range.from, range.to)) return false
    return invoiceOutstanding(invoice) - lockedAmount(state, invoice.id) > 0
  }), [state, from, to, range.from, range.to])

  useEffect(() => {
    if (panel === 'schedules' && !canSchedules && canDisbursements) setPanel('disbursements')
    if (panel === 'disbursements' && !canDisbursements && canSchedules) setPanel('schedules')
  }, [panel, canSchedules, canDisbursements])

  function toggle(invoice) {
    setPicked((current) => {
      const next = { ...current }
      if (next[invoice.id]) delete next[invoice.id]
      else next[invoice.id] = invoiceOutstanding(invoice) - lockedAmount(state, invoice.id)
      return next
    })
  }

  const visibleSchedules = state.schedules
    .filter((schedule) => user.role !== 'requester' || own.has(schedule.requestId) || schedule.lines.some((line) => own.has(state.invoices.find((invoice) => invoice.id === line.invoiceId)?.requestId)))
    .filter((schedule) => {
      if (schedule.kind === 'payment-request') {
        const item = scheduledPaymentRequests(state).find((row) => row.id === schedule.paymentRequestId)
        return item ? paymentRequestOccursInRange(item, range.from, range.to) : dateInRange(schedule.date || schedule.from, range.from, range.to)
      }
      return !(schedule.to < range.from || schedule.from > range.to)
    })
  const visibleScheduledRequests = scheduledPaymentRequests(state)
    .filter((item) => user.role !== 'requester' || item.requesterId === user.id || item.createdBy === user.id)
    .filter((item) => paymentRequestOccursInRange(item, range.from, range.to))
  const visiblePayments = state.payments
    .filter((payment) => user.role !== 'requester' || own.has(payment.requestId) || own.has(state.invoices.find((invoice) => invoice.id === payment.invoiceId)?.requestId))
    .filter((payment) => {
      if (payment.paymentRequestId) {
        const item = scheduledPaymentRequests(state).find((row) => row.id === payment.paymentRequestId)
        if (item) return paymentRequestOccursInRange(item, range.from, range.to)
        return dateInRange(payment.scheduleDate, range.from, range.to)
      }
      const dates = (payment.disbursements || []).map((item) => item.date)
      if (dates.length) return dates.some((day) => dateInRange(day, range.from, range.to))
      return true
    })

  if (!canSchedules && !canDisbursements) {
    return <Empty title="Payments are not on your desk" text="Ask an administrator to grant schedule or disbursement access." />
  }

  return (
    <>
      <PageHead
        kicker={view === 'all' ? '03 / Payments' : 'Account'}
        title={view === 'disbursements' ? 'Disbursements' : view === 'schedules' ? 'Scheduled payments' : 'Payments'}
        lead={view === 'disbursements'
          ? 'Recorded bank confirmations and the amounts already paid.'
          : view === 'schedules'
            ? 'Collate invoices that fall due in a window, then obtain authorisation for the scheduled payment.'
            : 'Collate invoices that fall due in a window, obtain authorisation, then record the bank confirmation and receipt.'}
      />
      <Notice>{PAYMENT_CONTROL}</Notice>
      <div className="toolbar filter-grid">
        <select value={windowId} onChange={(event) => setWindowId(event.target.value)} aria-label="Payment filter">
          {PAYMENT_WINDOWS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
      {canCreate && canSchedules ? (
        <form className="card card-pad stack" onSubmit={(event) => {
          event.preventDefault()
          const lines = Object.entries(picked).map(([invoiceId, amount]) => ({ invoiceId, amount: Number(amount) }))
          createSchedule({ from, to, lines })
        }}>
          <div className="card-head"><h2>Payment Window</h2></div>
          <div className="form-grid">
            <Field label="From"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="To"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          </div>
          {eligible.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th></th><th>Invoice</th><th>Supplier</th><th>Terms</th><th>Due</th><th>Open</th><th>Schedule</th></tr></thead>
                <tbody>
                  {eligible.map((invoice) => {
                    const open = invoiceOutstanding(invoice) - lockedAmount(state, invoice.id)
                    return (
                      <tr key={invoice.id}>
                        <td><input type="checkbox" checked={Boolean(picked[invoice.id])} onChange={() => toggle(invoice)} aria-label={`Include ${invoice.reference}`} /></td>
                        <td data-label="Invoice"><a href={`#/invoices/${invoice.id}`}>{invoice.reference}</a></td>
                        <td data-label="Supplier">{supplierById(state, invoice.supplierId)?.name}</td>
                        <td data-label="Terms">{paymentTermLabel(supplierById(state, invoice.supplierId))}</td>
                        <td data-label="Due">{formatDate(invoice.dueDate)}</td>
                        <td className="num" data-label="Open">{money(open)}</td>
                        <td data-label="Schedule">{picked[invoice.id] ? <input type="number" min="1" max={open} value={picked[invoice.id]} onChange={(event) => setPicked({ ...picked, [invoice.id]: event.target.value })} aria-label="Amount" /> : null}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="hint">No approved invoice is due inside this window.</p>}
          <button className="btn btn-primary" type="submit">Create Schedule</button>
        </form>
      ) : null}
      {canSchedules && canDisbursements ? (
        <div className="tabs pay-tabs" role="tablist" aria-label="Payment lists">
          <button type="button" role="tab" className={`tab ${panel === 'schedules' ? 'on' : ''}`} aria-selected={panel === 'schedules'} onClick={() => setPanel('schedules')}>Schedules</button>
          <button type="button" role="tab" className={`tab ${panel === 'disbursements' ? 'on' : ''}`} aria-selected={panel === 'disbursements'} onClick={() => setPanel('disbursements')}>Disbursements</button>
        </div>
      ) : null}
      <section className={`split pay-split show-${panel}`}>
        {canSchedules ? (
          <article className="card card-pad" data-panel="schedules">
            <h2>Scheduled payment requests</h2>
            {visibleScheduledRequests.length ? visibleScheduledRequests.map((item) => (
              <p key={item.id}>
                <a href={item.paymentId ? `#/payments/${item.paymentId}` : `#/requests/${item.requestId}`}>{item.number}</a>
                {' · '}{item.vendorName}
                {' · '}{money(item.amount)}
                {' · '}{item.scheduleType === 'one-off' ? `One-time · ${formatDate(item.scheduleDate)}` : paymentScheduleLabel(item)}
                {' · '}<StatusBadge map={{ scheduled: { label: 'Scheduled', tone: 'info' }, processing: { label: 'Processing', tone: 'teal' }, disbursed: { label: 'Disbursed', tone: 'good' } }} status={item.status} />
              </p>
            )) : <p className="hint">No scheduled payment requests in this filter.</p>}
            <h2>Schedules</h2>
            {visibleSchedules.length ? visibleSchedules.map((schedule) => {
              const item = schedule.kind === 'payment-request' ? scheduledPaymentRequests(state).find((row) => row.id === schedule.paymentRequestId) : null
              const shownDate = item ? paymentRequestOccurrenceDate(item, range.from, range.to) : (schedule.date || schedule.from)
              return (
              <p key={schedule.id}>
                <a href={`#/payments/${schedule.id}`}>{schedule.number}</a>
                {' · '}{schedule.kind === 'payment-request' ? `${formatDate(shownDate)} · ${schedule.scheduleTypeLabel || paymentScheduleTypeLabel(schedule)}` : `${formatDate(schedule.from)} – ${formatDate(schedule.to)}`}
                {' · '}<StatusBadge map={SCHEDULE_STATUS} status={schedule.status} />
              </p>
              )
            }) : <p className="hint">No schedules in this filter.</p>}
          </article>
        ) : null}
        {canDisbursements ? (
          <article className="card card-pad" data-panel="disbursements">
            <h2>Disbursements</h2>
            {visiblePayments.length ? visiblePayments.map((payment) => (
              <p key={payment.id}><a href={`#/payments/${payment.id}`}>{payment.number}</a> · {payment.vendorName || supplierById(state, payment.supplierId)?.name || 'Payment'} · {money(disbursed(payment))} of {money(payment.approvedAmount)}</p>
            )) : <p className="hint">No disbursements in this filter.</p>}
          </article>
        ) : null}
      </section>
    </>
  )
}

export function PaymentRecord({ id }) {
  const { state } = useStore()
  const user = currentUser(state)
  const schedule = state.schedules.find((item) => item.id === id)
  if (schedule) {
    if (!hasPrivilege(user, 'see_schedules') && !isAccountsDepartment(user)) return <Empty title="Schedules are not on your desk" />
    return <ScheduleDetail schedule={schedule} />
  }
  const payment = state.payments.find((item) => item.id === id)
  if (payment) {
    if (!hasPrivilege(user, 'see_disbursements')) return <Empty title="Disbursements are not on your desk" />
    return <PaymentDetail payment={payment} />
  }
  return <Empty title="Payment record not found" />
}

function ScheduleDetail({ schedule }) {
  const { state, submitSchedule, decideSchedule } = useStore()
  const user = currentUser(state)
  const [comment, setComment] = useState('')
  const level = schedule.status === 'pending_approval' ? pendingLevel(schedule.approval?.levels) : null
  const canDecide = level && userMayDecide(state, user, level) && !alreadyActed(schedule.approval?.levels || [], user)
  const total = schedule.kind === 'payment-request' ? Number(schedule.amount) || 0 : schedule.lines.reduce((sum, line) => sum + Number(line.amount), 0)
  const request = state.requests.find((item) => item.id === schedule.requestId)
  const paymentRequest = request?.paymentRequests?.find((item) => item.id === schedule.paymentRequestId)
  if (schedule.kind === 'payment-request') {
    return (
      <>
        <PageHead kicker="03 / Payments" title={schedule.number} lead={`${paymentScheduleTypeLabel(paymentRequest || schedule)} · prepared by ${personName(state, schedule.createdBy)}`}>
          <StatusBadge map={SCHEDULE_STATUS} status={schedule.status} />
        </PageHead>
        <Notice>{PAYMENT_CONTROL}</Notice>
        <article className="card card-pad">
          <dl className="meta">
            <div><dt>Date</dt><dd>{formatDate(schedule.date || paymentRequestScheduleDate(paymentRequest) || schedule.from)}</dd></div>
            <div><dt>Schedule type</dt><dd>{paymentRequest?.scheduleType === 'recurrent' ? paymentScheduleLabel(paymentRequest) : (schedule.scheduleTypeLabel || paymentScheduleTypeLabel(paymentRequest || schedule))}</dd></div>
            <div><dt>Request</dt><dd>{request ? <a href={`#/requests/${request.id}`}>{request.number} · {request.title}</a> : '—'}</dd></div>
            <div><dt>Receiver details</dt><dd>{schedule.receiverDetails || paymentReceiverDetails(paymentRequest) || '—'}</dd></div>
            <div><dt>Amount</dt><dd>{money(total)}</dd></div>
            <div><dt>Payment request</dt><dd>{paymentRequest?.number || '—'}</dd></div>
          </dl>
        </article>
        <article className="card card-pad">
          <h2>Payments on This Schedule</h2>
          {state.payments.filter((payment) => payment.scheduleId === schedule.id).map((payment) => (
            <p key={payment.id}><a href={`#/payments/${payment.id}`}>{payment.number}</a> · {payment.status} · {money(disbursed(payment))}</p>
          ))}
        </article>
      </>
    )
  }
  return (
    <>
      <PageHead kicker="03 / Payments" title={schedule.number} lead={`${formatDate(schedule.from)} to ${formatDate(schedule.to)} · prepared by ${personName(state, schedule.createdBy)}`}>
        <StatusBadge map={SCHEDULE_STATUS} status={schedule.status} />
      </PageHead>
      <Notice>{PAYMENT_CONTROL}</Notice>
      <article className="card card-pad">
        <table className="table">
          <thead><tr><th>Invoice</th><th>Supplier</th><th>Due</th><th>Scheduled</th></tr></thead>
          <tbody>
            {schedule.lines.map((line) => {
              const invoice = state.invoices.find((item) => item.id === line.invoiceId)
              const supplier = supplierById(state, invoice?.supplierId)
              const account = accountSummary(supplier)
              return (
                <tr key={line.invoiceId}>
                  <td data-label="Invoice"><a href={`#/invoices/${invoice?.id}`}>{invoice?.reference}</a></td>
                  <td data-label="Supplier">
                    <strong>{supplier?.name || '—'}</strong>
                    {account ? <span className="hint block">{account}</span> : <span className="hint block">No account on file</span>}
                  </td>
                  <td data-label="Due">{formatDate(invoice?.dueDate)}</td>
                  <td className="num" data-label="Scheduled">{money(line.amount)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="po-total">Schedule total <strong>{money(total)}</strong></p>
      </article>
      {schedule.status === 'draft' && hasPrivilege(user, 'act_create_schedule') ? (
        <button className="btn btn-primary" type="button" onClick={() => submitSchedule(schedule.id)}>Submit for Authorisation</button>
      ) : null}
      {canDecide ? (
        <article className="card card-pad">
          <DecisionForm
            comment={comment}
            setComment={setComment}
            approveLabel="Authorise"
            note="This authorises the record. It does not execute a bank transfer."
            onApprove={() => decideSchedule(schedule.id, 'approve', comment)}
            onReject={() => decideSchedule(schedule.id, 'reject', comment)}
          />
        </article>
      ) : null}
      <article className="card card-pad">
        <h2>Payments on This Schedule</h2>
        {state.payments.filter((payment) => payment.scheduleId === schedule.id).map((payment) => (
          <p key={payment.id}><a href={`#/payments/${payment.id}`}>{payment.number}</a> · {payment.status} · {money(disbursed(payment))}</p>
        ))}
      </article>
    </>
  )
}

function PaymentDetail({ payment }) {
  const { state, confirmPayment, notifySupplier } = useStore()
  const user = currentUser(state)
  const invoice = state.invoices.find((item) => item.id === payment.invoiceId)
  const supplier = supplierById(state, payment.supplierId)
  const request = state.requests.find((item) => item.id === payment.requestId)
  const paymentRequest = request?.paymentRequests?.find((item) => item.id === payment.paymentRequestId)
  const remaining = Number(payment.approvedAmount) - disbursed(payment)
  const [form, setForm] = useState({ date: todayISO(), reference: '', amount: remaining > 0 ? remaining : '', receiptName: '', fileId: '', mimeType: '' })
  const [fileError, setFileError] = useState('')
  const canConfirm = hasPrivilege(user, 'act_confirm_payment')
  const canNotify = hasPrivilege(user, 'act_notify_supplier')
  const failed = [...payment.notifications].reverse().find((item) => item.status === 'failed')
  const receiver = payment.receiverDetails || paymentReceiverDetails(paymentRequest)
  return (
    <>
      <PageHead kicker="03 / Payments" title={payment.number} lead={`${payment.vendorName || supplier?.name || 'Supplier'}${invoice?.reference ? ` · invoice ${invoice.reference}` : request ? ` · ${request.number}` : ''}`}>
        <StatusBadge map={PAYMENT_STATUS} status={payment.status} />
      </PageHead>
      <Notice>{PAYMENT_CONTROL}</Notice>
      <article className="card card-pad">
        <dl className="meta">
          <div><dt>Authorised</dt><dd>{money(payment.approvedAmount)}</dd></div>
          <div><dt>Recorded</dt><dd>{money(disbursed(payment))}</dd></div>
          <div><dt>Remaining</dt><dd>{money(remaining)}</dd></div>
          <div><dt>Department</dt><dd>{payment.department}</dd></div>
          {payment.paymentRequestId ? (
            <>
              <div><dt>Date</dt><dd>{formatDate(payment.scheduleDate || paymentRequestScheduleDate(paymentRequest))}</dd></div>
              <div><dt>Schedule type</dt><dd>{paymentRequest?.scheduleType === 'recurrent' ? paymentScheduleLabel(paymentRequest) : paymentScheduleTypeLabel(paymentRequest || payment)}</dd></div>
              <div><dt>Request</dt><dd>{request ? <a href={`#/requests/${request.id}`}>{request.number} · {request.title}</a> : '—'}</dd></div>
              <div><dt>Receiver details</dt><dd>{receiver || '—'}</dd></div>
            </>
          ) : null}
        </dl>
        <h2>Payment Receiver</h2>
        {payment.paymentRequestId ? (
          <p>{receiver || 'No receiver details on this payment request.'}</p>
        ) : (
          <>
            <p className="hint">{supplier?.name || 'Supplier'} · account details on the supplier file.</p>
            <ReceiverAccount supplier={supplier} />
          </>
        )}
        <h2>Confirmations</h2>
        {payment.disbursements.length ? (
          <table className="table">
            <thead><tr><th>Date</th><th>Reference</th><th>Receipt</th><th>By</th><th>Amount</th></tr></thead>
            <tbody>
              {payment.disbursements.map((item) => (
                <tr key={item.id}>
                  <td data-label="Date">{formatDate(item.date)}</td>
                  <td data-label="Reference">{item.reference}</td>
                  <td data-label="Receipt">
                    {item.receiptName}
                    {item.fileId ? <FileActions fileId={item.fileId} name={item.receiptName} type={item.type || item.mimeType} compact /> : null}
                  </td>
                  <td data-label="By">{personName(state, item.recordedBy)}</td>
                  <td className="num" data-label="Amount">{money(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="hint">No bank confirmation has been recorded yet.</p>}
      </article>
      {canConfirm && remaining > 0 ? (
        <form className="card card-pad stack" onSubmit={(event) => {
          event.preventDefault()
          confirmPayment({ id: payment.id, ...form, amount: Number(form.amount) })
        }}>
          <h2>Record Payment Confirmation</h2>
          <div className="form-grid">
            <Field label="Payment Date"><input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></Field>
            <Field label="Bank Reference"><input value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} required /></Field>
            <Field label="Amount"><input type="number" min="1" max={remaining} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
            <Field label="Transaction Receipt">
              <input
                type="file"
                accept={fileAccept()}
                onChange={async (event) => {
                  const file = event.target.files?.[0]
                  if (!file) {
                    setForm({ ...form, receiptName: '', fileId: '', mimeType: '' })
                    return
                  }
                  try {
                    const stored = await storeUploadedFile(file)
                    setFileError('')
                    setForm({ ...form, receiptName: stored.name, fileId: stored.id, mimeType: stored.type })
                  } catch (err) {
                    setFileError(err.message || 'The file could not be uploaded.')
                  }
                }}
              />
            </Field>
          </div>
          {form.receiptName ? (
            <>
              <p className="hint">Receipt on file: {form.receiptName}</p>
              {form.fileId ? <FileActions fileId={form.fileId} name={form.receiptName} type={form.mimeType} compact /> : null}
            </>
          ) : <p className="hint">Upload the receipt before saving. A full or partial amount is allowed.</p>}
          {fileError ? <p className="hint file-error">{fileError}</p> : null}
          <button className="btn btn-primary" type="submit">Record Confirmation</button>
        </form>
      ) : null}
      <article className="card card-pad stack">
        <div className="card-head">
          <h2>Supplier Notification</h2>
          {canNotify && payment.disbursements.length ? (
            <button className="btn btn-teal" type="button" onClick={() => notifySupplier(payment.id)}>{failed ? 'Retry Notice' : 'Notify Supplier'}</button>
          ) : null}
        </div>
        <p className="hint">Notices go out only after a confirmation is on file. To {supplier?.email || 'no email'}.</p>
        {payment.notifications.length ? (
          <Timeline items={[...payment.notifications].reverse().map((item) => ({
            id: item.id,
            action: `Attempt ${item.attempt} · ${item.status}`,
            meta: `${item.to} · ${formatWhen(item.at)}`,
            comment: item.detail,
          }))} />
        ) : <p className="hint">No attempts yet.</p>}
      </article>
    </>
  )
}
