import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { PAYMENT_CONTROL, PAYMENT_STATUS, SCHEDULE_STATUS } from '../domain/constants.js'
import { isAccountsDepartment, isRequestOfficer, isRequestParty } from '../domain/desk.js'
import { hasPrivilege } from '../domain/privileges.js'
import { accountSummary, currentUser, personName, supplierById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { disbursed, invoiceOutstanding, lockedAmount, pendingLevel, userMayDecide, alreadyActed } from '../domain/workflow.js'
import { formatDate, formatWhen, money, todayISO } from '../lib/format.js'
import { PAYMENT_WINDOWS, dateInRange, paymentTermLabel, paymentWindowRange } from '../domain/filters.js'
import {
  canChangePaymentSchedule,
  canResumeConfirmedPayment,
  canStopConfirmedPayment,
  canDeletePayment,
  payingPaymentRequests,
  paymentReceiverDetails,
  paymentRequestOccurrenceDate,
  paymentRequestOccursInRange,
  paymentRequestScheduleDate,
  paymentScheduleLabel,
  paymentScheduleTypeLabel,
  parsePaymentSchedule,
  scheduleFormFromItem,
  scheduledOnlyPaymentRequests,
  scheduledPaymentRequests,
} from '../domain/paymentRequests.js'
import { FileActions } from '../components/FileActions.jsx'
import { ScheduleFields } from '../components/PaymentRequests.jsx'
import { fileAccept, storeUploadedFile } from '../lib/files.js'
import { downloadPdf, downloadXlsx } from '../lib/export.js'
import { DecisionForm, Empty, Field, InfoTip, Modal, PageHead, ReceiverAccount, StatusBadge, Timeline } from '../components/ui.jsx'

function shift(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return todayISO(date)
}

function payingExportRows(state, payments) {
  return payments.map((payment) => {
    const request = state.requests.find((item) => item.id === payment.requestId)
    const item = request?.paymentRequests?.find((row) => row.id === payment.paymentRequestId)
    return {
      Payment: payment.number,
      'Payment request': item?.number || '',
      Request: request?.number || '',
      Vendor: payment.vendorName || item?.vendorName || supplierById(state, payment.supplierId)?.name || '',
      Bank: item?.bankName || '',
      'Account name': item?.accountName || '',
      'Account number': item?.accountNumber || '',
      'Bank code': item?.bankCode || '',
      Amount: item?.amount || payment.approvedAmount || '',
      'Extra payment details/notes': item?.paymentDetails || payment.receiverDetails || '',
      Date: payment.scheduleDate || item?.scheduleDate || '',
    }
  })
}

function paymentForRequestItem(state, item) {
  return (state.payments || []).find((payment) => payment.id === item.paymentId || payment.paymentRequestId === item.id) || null
}

function paymentPaidDay(payment) {
  const days = (payment.disbursements || [])
    .map((item) => String(item.date || item.at || '').slice(0, 10))
    .filter(Boolean)
    .sort()
  return days.at(-1) || String(payment.confirmedAt || payment.updatedAt || '').slice(0, 10)
}

export function Payments({ view = 'all', tab = '' }) {
  const store = useStore()
  const { state, createSchedule, markPaymentsPaying, markPaymentsPaid, declineScheduledPayments } = store
  const user = currentUser(state)
  const canSchedules = hasPrivilege(user, 'see_schedules') || isAccountsDepartment(user)
  const canPaying = canSchedules || hasPrivilege(user, 'see_disbursements')
  const canDisbursements = hasPrivilege(user, 'see_disbursements')
  const canCreate = hasPrivilege(user, 'act_create_schedule')
  const canPay = hasPrivilege(user, 'act_confirm_payment') || user.role === 'admin' || user.role === 'finance'
  const [from, setFrom] = useState(shift(-45))
  const [to, setTo] = useState(shift(30))
  const [picked, setPicked] = useState({})
  const [selected, setSelected] = useState({})
  const [processingSelected, setProcessingSelected] = useState({})
  const [windowId, setWindowId] = useState('month')
  const [paidFrom, setPaidFrom] = useState('')
  const [paidTo, setPaidTo] = useState('')
  const [panel, setPanel] = useState(() => (tab === 'paid' ? 'disbursements' : canSchedules ? 'schedules' : 'paying'))
  const [declining, setDeclining] = useState(false)
  const [declineNote, setDeclineNote] = useState('')
  const [declineError, setDeclineError] = useState('')
  const [changing, setChanging] = useState(null)
  const [schedule, setSchedule] = useState(null)
  const [scheduleError, setScheduleError] = useState('')
  const availablePanels = [
    canSchedules ? 'schedules' : null,
    canPaying ? 'paying' : null,
    canDisbursements ? 'disbursements' : null,
  ].filter(Boolean)
  const activePanel = availablePanels.includes(panel) ? panel : (availablePanels[0] || 'schedules')
  const range = paymentWindowRange(windowId)
  const own = new Set(state.requests.filter((request) => isRequestParty(user, request)).map((request) => request.id))
  const eligible = useMemo(() => state.invoices.filter((invoice) => {
    if (!['approved', 'partially_paid'].includes(invoice.status)) return false
    if (invoice.dueDate < from || invoice.dueDate > to) return false
    if (!dateInRange(invoice.dueDate, range.from, range.to)) return false
    return invoiceOutstanding(invoice) - lockedAmount(state, invoice.id) > 0
  }), [state, from, to, range.from, range.to])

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
  const visibleScheduledRequests = scheduledOnlyPaymentRequests(state)
    .filter((item) => user.role !== 'requester' || item.requesterId === user.id || isRequestOfficer(user, state.requests.find((request) => request.id === item.requestId)) || item.createdBy === user.id)
    .filter((item) => paymentRequestOccursInRange(item, range.from, range.to))
  const payingRequests = payingPaymentRequests(state)
    .filter((item) => user.role !== 'requester' || item.requesterId === user.id || isRequestOfficer(user, state.requests.find((request) => request.id === item.requestId)) || item.createdBy === user.id)
  const visiblePayments = state.payments
    .filter((payment) => !payment.deleted && payment.status !== 'deleted')
    .filter((payment) => payment.status === 'confirmed' || (!payment.paymentRequestId && disbursed(payment) > 0))
    .filter((payment) => user.role !== 'requester' || own.has(payment.requestId) || own.has(state.invoices.find((invoice) => invoice.id === payment.invoiceId)?.requestId))
    .filter((payment) => dateInRange(paymentPaidDay(payment), paidFrom, paidTo))
  const selectedPayments = visibleScheduledRequests
    .map((item) => paymentForRequestItem(state, item))
    .filter((payment) => payment && selected[payment.id])
  const selectedProcessingPayments = payingRequests
    .map((item) => paymentForRequestItem(state, item))
    .filter((payment) => payment && processingSelected[payment.id])

  async function payNow() {
    if (!selectedPayments.length) return
    try {
      await Promise.resolve(markPaymentsPaid(selectedPayments.map((payment) => payment.id), 'scheduled'))
      setSelected({})
      setPanel('disbursements')
    } catch {
      /* The store already shows the API error. */
    }
  }

  async function exportSelected(format) {
    if (!selectedPayments.length) return
    const rows = payingExportRows(state, selectedPayments)
    try {
      await Promise.resolve(markPaymentsPaying(selectedPayments.map((payment) => payment.id)))
      if (format === 'pdf') downloadPdf(`hydroferric-processing-${todayISO()}.pdf`, rows, null, 'Processing payments')
      else downloadXlsx(`hydroferric-processing-${todayISO()}.xlsx`, rows, 'Processing')
      setSelected({})
      setPanel('paying')
    } catch {
      /* The store already shows the API error. */
    }
  }

  async function markPaid() {
    if (!selectedProcessingPayments.length) return
    try {
      await Promise.resolve(markPaymentsPaid(selectedProcessingPayments.map((payment) => payment.id), 'processing'))
      setProcessingSelected({})
      setPanel('disbursements')
    } catch {
      /* The store already shows the API error. */
    }
  }

  async function submitDecline(event) {
    event.preventDefault()
    if (declineNote.trim().length < 3) {
      setDeclineError('Say why the payment is declined.')
      return
    }
    try {
      await Promise.resolve(declineScheduledPayments(selectedPayments.map((payment) => payment.id), declineNote.trim()))
      setSelected({})
      setDeclining(false)
      setDeclineNote('')
      setDeclineError('')
    } catch {
      /* The store already shows the API error. */
    }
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
      requestId: changing.requestId,
      paymentRequestId: changing.id,
      ...nextSchedule,
    })
    setChanging(null)
    setSchedule(null)
    setScheduleError('')
  }

  if (!canSchedules && !canDisbursements) {
    return <Empty title="Payments Are Not on Your Desk" text="Ask an administrator to grant schedule or disbursement access." />
  }

  return (
    <>
      <PageHead
        kicker={view === 'all' ? '03 / Payments' : 'Account'}
        title={view === 'schedules' ? 'Scheduled Payments' : 'Payments'}
        info={(
          <>
            <p>{view === 'schedules'
              ? 'Scheduled payments wait here. Pay now, decline, or export to Processing. Paid payments sit on the Paid tab.'
              : 'Pay scheduled payments now, or export them to Processing and mark them Paid.'}</p>
            <p>{PAYMENT_CONTROL}</p>
          </>
        )}
      />
      {activePanel === 'schedules' ? (
        <div className="toolbar filter-grid">
          <select value={windowId} onChange={(event) => setWindowId(event.target.value)} aria-label="Payment filter">
            {PAYMENT_WINDOWS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
      ) : null}
      {activePanel === 'disbursements' ? (
        <div className="toolbar filter-grid">
          <label className="filter-date">Date paid from<input type="date" value={paidFrom} onChange={(event) => setPaidFrom(event.target.value)} aria-label="Date paid from" /></label>
          <label className="filter-date">Date paid to<input type="date" value={paidTo} onChange={(event) => setPaidTo(event.target.value)} aria-label="Date paid to" /></label>
        </div>
      ) : null}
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
      {(canSchedules || canPaying || canDisbursements) && [canSchedules, canPaying, canDisbursements].filter(Boolean).length > 1 ? (
        <div className="tabs pay-tabs" role="tablist" aria-label="Payment lists">
          {canSchedules ? <button type="button" role="tab" className={`tab ${activePanel === 'schedules' ? 'on' : ''}`} aria-selected={activePanel === 'schedules'} onClick={() => setPanel('schedules')}>Schedules</button> : null}
          {canPaying ? <button type="button" role="tab" className={`tab ${activePanel === 'paying' ? 'on' : ''}`} aria-selected={activePanel === 'paying'} onClick={() => setPanel('paying')}>Processing</button> : null}
          {canDisbursements ? <button type="button" role="tab" className={`tab ${activePanel === 'disbursements' ? 'on' : ''}`} aria-selected={activePanel === 'disbursements'} onClick={() => setPanel('disbursements')}>Paid</button> : null}
        </div>
      ) : null}
      <section className={`split pay-split show-${activePanel}`}>
        {canSchedules ? (
          <article className="card card-pad" data-panel="schedules">
            <div className="card-head">
              <h2>Scheduled Payment Requests</h2>
              {canPay ? (
                <div className="btn-row">
                  <button className="btn btn-primary" type="button" disabled={!selectedPayments.length} onClick={() => { void payNow() }}>PAY NOW</button>
                  <button className="btn btn-ghost" type="button" disabled={!selectedPayments.length} onClick={() => { setDeclining(true); setDeclineNote(''); setDeclineError('') }}>Decline</button>
                  <button className="btn btn-ghost" type="button" disabled={!selectedPayments.length} onClick={() => { void exportSelected('xlsx') }}>Export XLSX</button>
                  <button className="btn btn-ghost" type="button" disabled={!selectedPayments.length} onClick={() => { void exportSelected('pdf') }}>Export PDF</button>
                </div>
              ) : null}
            </div>
            {visibleScheduledRequests.length ? visibleScheduledRequests.map((item) => {
              const payment = paymentForRequestItem(state, item)
              const request = state.requests.find((row) => row.id === item.requestId)
              return (
                <div key={item.id} className="pay-select-row">
                  <label className="pay-select-row">
                    {canPay && payment ? (
                      <input
                        type="checkbox"
                        checked={Boolean(selected[payment.id])}
                        onChange={() => setSelected((current) => {
                          const next = { ...current }
                          if (next[payment.id]) delete next[payment.id]
                          else next[payment.id] = true
                          return next
                        })}
                        aria-label={`Select ${item.number}`}
                      />
                    ) : <span />}
                    <span>
                      <a href={item.paymentId ? `#/payments/${item.paymentId}` : `#/requests/${item.requestId}`}>{item.number}</a>
                      {' · '}{item.vendorName || 'No vendor'}
                      {' · '}{money(item.amount)}
                      {' · '}{item.scheduleType === 'one-off' ? `One time · ${formatDate(item.scheduleDate)}` : item.scheduleType === 'immediate' ? `Immediate · ${formatDate(item.scheduleDate)}` : `${paymentScheduleLabel(item)} · ${formatDate(item.scheduleDate)}`}
                      {' · '}<StatusBadge map={{ scheduled: { label: 'Scheduled', tone: 'info' }, processing: { label: 'Processing', tone: 'teal' }, disbursed: { label: 'Paid', tone: 'good' } }} status={item.status} />
                    </span>
                  </label>
                  <span className="btn-row">
                    {request && canChangePaymentSchedule(user, request, item) ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => { setChanging(item); setSchedule(scheduleFormFromItem(item)); setScheduleError('') }}>Change schedule</button>
                    ) : null}
                    {request && canStopConfirmedPayment(user, request, item) ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => store.stopConfirmedPayment(request.id, item.id)}>Stop</button>
                    ) : null}
                  </span>
                </div>
              )
            }) : <p className="hint">No scheduled payment requests in this filter.</p>}
            <h2>Schedules</h2>
            {visibleSchedules.filter((schedule) => {
              if (schedule.kind !== 'payment-request') return true
              const item = scheduledPaymentRequests(state).find((row) => row.id === schedule.paymentRequestId)
              return item?.status === 'scheduled'
            }).length ? visibleSchedules.filter((schedule) => {
              if (schedule.kind !== 'payment-request') return true
              const item = scheduledPaymentRequests(state).find((row) => row.id === schedule.paymentRequestId)
              return item?.status === 'scheduled'
            }).map((schedule) => {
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
        {canPaying ? (
          <article className="card card-pad" data-panel="paying">
            <div className="card-head">
              <h2>Processing</h2>
              {canPay ? <button className="btn btn-primary" type="button" disabled={!selectedProcessingPayments.length} onClick={() => { void markPaid() }}>PAID</button> : null}
            </div>
            {payingRequests.length ? payingRequests.map((item) => {
              const payment = paymentForRequestItem(state, item)
              const request = state.requests.find((row) => row.id === item.requestId)
              return (
                <div key={item.id} className="pay-select-row">
                  <label className="pay-select-row">
                    {canPay && payment ? (
                      <input
                        type="checkbox"
                        checked={Boolean(processingSelected[payment.id])}
                        onChange={() => setProcessingSelected((current) => {
                          const next = { ...current }
                          if (next[payment.id]) delete next[payment.id]
                          else next[payment.id] = true
                          return next
                        })}
                        aria-label={`Select ${item.number}`}
                      />
                    ) : <span />}
                    <span>
                      <a href={payment ? `#/payments/${payment.id}` : `#/requests/${item.requestId}`}>{item.number}</a>
                      {' · '}{item.vendorName || 'No vendor'}
                      {' · '}{money(item.amount)}
                      {' · '}{formatDate(item.scheduleDate)}
                      {' · '}<StatusBadge map={{ processing: { label: 'Processing', tone: 'teal' } }} status="processing" />
                    </span>
                  </label>
                  <span className="btn-row">
                    {request && canStopConfirmedPayment(user, request, item) ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => store.stopConfirmedPayment(request.id, item.id)}>Stop</button>
                    ) : null}
                    {request && canResumeConfirmedPayment(user, request, item) ? (
                      <button className="btn btn-small btn-primary" type="button" onClick={() => store.resumeConfirmedPayment(request.id, item.id)}>Resume</button>
                    ) : null}
                    {canDeletePayment(user) && payment ? <button className="btn btn-small btn-danger" type="button" onClick={() => store.deletePayment({ paymentId: payment.id, requestId: item.requestId, paymentRequestId: item.id })}>Delete payment</button> : null}
                  </span>
                </div>
              )
            }) : <p className="hint">No payments are currently Processing.</p>}
          </article>
        ) : null}
        {canDisbursements ? (
          <article className="card card-pad" data-panel="disbursements">
            <h2>Paid</h2>
            {visiblePayments.length ? visiblePayments.map((payment) => {
              const request = state.requests.find((item) => item.id === payment.requestId)
              return (
                <div key={payment.id} className="pay-select-row">
                  <span>
                    <a href={`#/payments/${payment.id}`}>{payment.number}</a>
                    {' · '}{payment.vendorName || supplierById(state, payment.supplierId)?.name || 'Payment'}
                    {' · '}{money(disbursed(payment))} of {money(payment.approvedAmount)}
                    {paymentPaidDay(payment) ? ` · Paid ${formatDate(paymentPaidDay(payment))}` : ''}
                  </span>
                  <span className="btn-row">
                    {request ? <a className="btn btn-small btn-ghost" href={`#/requests/${request.id}`}>Open Request</a> : null}
                    {canDeletePayment(user) ? <button className="btn btn-small btn-danger" type="button" onClick={() => store.deletePayment({ paymentId: payment.id, requestId: payment.requestId, paymentRequestId: payment.paymentRequestId })}>Delete payment</button> : null}
                  </span>
                </div>
              )
            }) : <p className="hint">No paid payments in this date range.</p>}
          </article>
        ) : null}
      </section>
      {declining ? createPortal(
        <Modal title="Decline Payment" onClose={() => setDeclining(false)}>
          <form className="stack" onSubmit={submitDecline} noValidate>
            <Field label="Reason">
              <textarea rows={3} value={declineNote} onChange={(event) => setDeclineNote(event.target.value)} required minLength={3} placeholder="Why this payment is declined" />
            </Field>
            {declineError ? <p className="file-error">{declineError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => setDeclining(false)}>Cancel</button>
              <button className="btn btn-primary" type="submit">Decline</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
      {changing && schedule ? createPortal(
        <Modal title={`Change Schedule ${changing.number}`} wide onClose={() => { setChanging(null); setSchedule(null) }}>
          <form className="stack" onSubmit={submitSchedule} noValidate>
            <ScheduleFields schedule={schedule} onChange={setSchedule} />
            {scheduleError ? <p className="file-error">{scheduleError}</p> : null}
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" onClick={() => { setChanging(null); setSchedule(null) }}>Cancel</button>
              <button className="btn btn-primary" type="submit">Save schedule</button>
            </div>
          </form>
        </Modal>,
        document.body,
      ) : null}
    </>
  )
}

export function PaymentRecord({ id }) {
  const { state } = useStore()
  const user = currentUser(state)
  const schedule = state.schedules.find((item) => item.id === id)
  if (schedule) {
    if (!hasPrivilege(user, 'see_schedules') && !isAccountsDepartment(user)) return <Empty title="Schedules Are Not on Your Desk" />
    return <ScheduleDetail schedule={schedule} />
  }
  const payment = state.payments.find((item) => item.id === id)
  if (payment) {
    if (!hasPrivilege(user, 'see_disbursements')) return <Empty title="Paid Payments Are Not on Your Desk" />
    return <PaymentDetail payment={payment} />
  }
  return <Empty title="Payment Record Not Found" />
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
        <PageHead kicker="03 / Payments" title={schedule.number} lead={`${paymentScheduleTypeLabel(paymentRequest || schedule)} · prepared by ${personName(state, schedule.createdBy)}`} info={PAYMENT_CONTROL}>
          <StatusBadge map={SCHEDULE_STATUS} status={schedule.status} />
        </PageHead>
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
      <PageHead kicker="03 / Payments" title={schedule.number} lead={`${formatDate(schedule.from)} to ${formatDate(schedule.to)} · prepared by ${personName(state, schedule.createdBy)}`} info={PAYMENT_CONTROL}>
        <StatusBadge map={SCHEDULE_STATUS} status={schedule.status} />
      </PageHead>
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
  const requestPayment = Boolean(payment.paymentRequestId)
  const canRecord = canConfirm && remaining > 0 && !payment.deleted && payment.status !== 'deleted' && (!requestPayment || payment.status === 'paying' || payment.status === 'confirmed')
  return (
    <>
      <PageHead kicker="03 / Payments" title={payment.number} lead={`${payment.vendorName || supplier?.name || 'Supplier'}${invoice?.reference ? ` · invoice ${invoice.reference}` : request ? ` · ${request.number}` : ''}`} info={PAYMENT_CONTROL}>
        <StatusBadge map={PAYMENT_STATUS} status={payment.status} />
      </PageHead>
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
      {requestPayment && payment.status === 'authorised' ? <p className="hint"><InfoTip label="Payment recording instructions">Select this payment on Scheduled payments and click PAY NOW, or export it to Processing and then click PAID.</InfoTip></p> : null}
      {requestPayment && payment.status === 'paying' ? <p className="hint"><InfoTip label="Payment recording instructions">Select this payment on Processing and click PAID.</InfoTip></p> : null}
      {payment.deleted || payment.status === 'deleted' ? <p className="hint">Payment deleted by {personName(state, payment.deletedBy)}.</p> : null}
      {canRecord ? (
        <form className="card card-pad stack" onSubmit={(event) => {
          event.preventDefault()
          confirmPayment({ id: payment.id, ...form, amount: Number(form.amount) })
        }}>
          <h2>{requestPayment ? 'Paid' : 'Record Payment Confirmation'}</h2>
          <div className="form-grid">
            <Field label="Payment Date"><input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></Field>
            <Field label="Bank Reference"><input value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} required={!requestPayment} /></Field>
            <Field label="Amount"><input type="number" min="1" max={remaining} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
            <Field label={requestPayment ? 'Success receipt' : 'Transaction Receipt'}>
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
          <button className="btn btn-primary" type="submit">{requestPayment ? 'Save paid confirmation' : 'Record Confirmation'}</button>
        </form>
      ) : null}
      <article className="card card-pad stack">
        <div className="card-head">
          <h2>Supplier Notification</h2>
          {canNotify && payment.disbursements.length ? (
            <button className="btn btn-teal" type="button" onClick={() => notifySupplier(payment.id)}>{failed ? 'Retry Notice' : 'Notify Supplier'}</button>
          ) : null}
        </div>
        <p className="hint"><InfoTip label="Supplier notice instructions">Notices go out only after a confirmation is on file. To {supplier?.email || 'no email'}.</InfoTip></p>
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
