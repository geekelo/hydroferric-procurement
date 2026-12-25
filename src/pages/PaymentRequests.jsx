import { useMemo, useState } from 'react'
import {
  PAYMENT_REQUEST_STATUS,
  SCHEDULED_PAYMENT_REQUEST_STATUSES,
  allPaymentRequests,
  OPEN_PAYMENT_REQUEST_RECORD_STATUSES,
  canAddAnotherSchedule,
  paymentIsDeleted,
  paymentRequestDetailHash,
  paymentRequestDisplayStatus,
  paymentRequestKindLabel,
  paymentRequestReadyForAccounts,
  paymentRequestStageLabel,
  paymentRequestsListHash,
  paymentScheduleLabel,
  paymentScheduleMissingMessage,
} from '../domain/paymentRequests.js'
import { requestPaymentsLocked } from '../domain/flags.js'
import { currentUser, personName, projectById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatDate, formatWhen, money } from '../lib/format.js'
import { FileActions } from '../components/FileActions.jsx'
import { PaymentRequestDeskActions, paymentRequestFullRequestHash } from '../components/PaymentRequests.jsx'
import { Empty, Notice, PageHead, StatusBadge } from '../components/ui.jsx'

export function PaymentRequests({ tab = 'open' }) {
  const { state } = useStore()
  const user = currentUser(state)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const returnedTab = tab === 'returned'
  const acceptedTab = tab === 'accepted'
  const rows = useMemo(() => allPaymentRequests(state)
    .filter((item) => {
      if (item.archived) return false
      if (returnedTab) return item.status === 'returned'
      if (acceptedTab) return SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status)
      if (!OPEN_PAYMENT_REQUEST_RECORD_STATUSES.includes(item.status)) return false
      const request = (state.requests || []).find((row) => row.id === item.requestId)
      return paymentRequestReadyForAccounts(request, item)
    })
    .filter((item) => !status || item.status === status)
    .filter((item) => {
      const needle = query.trim().toLowerCase()
      if (!needle) return true
      return [item.number, item.requestNumber, item.requestTitle, item.vendorName, item.reason, paymentRequestStageLabel(item)].join(' ').toLowerCase().includes(needle)
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [state, returnedTab, acceptedTab, status, query])
  const openCount = allPaymentRequests(state).filter((item) => {
    if (!OPEN_PAYMENT_REQUEST_RECORD_STATUSES.includes(item.status) || item.archived) return false
    const request = (state.requests || []).find((row) => row.id === item.requestId)
    return paymentRequestReadyForAccounts(request, item)
  }).length
  const returnedCount = allPaymentRequests(state).filter((item) => item.status === 'returned' && !item.archived).length
  const acceptedCount = allPaymentRequests(state).filter((item) => SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status) && !item.archived).length
  const statusOptions = returnedTab ? ['returned'] : acceptedTab ? SCHEDULED_PAYMENT_REQUEST_STATUSES : OPEN_PAYMENT_REQUEST_RECORD_STATUSES
  const lead = returnedTab
    ? 'Payment requests accounts sent back. The creator can archive or resend them.'
    : acceptedTab
      ? 'Scheduled payment requests. Add another schedule to start a new payment on the same requisition.'
      : 'Payment requests waiting on accounts. Open a payment request to read it, then schedule or return it.'

  return (
    <>
      <PageHead
        kicker="Account"
        title="Payment Requests"
        info={lead}
      />
      <div className="cm-tabs desk-tabs" role="tablist" aria-label="Payment Requests">
        <a className={`cm-tab ${!returnedTab && !acceptedTab ? 'on' : ''}`} href="#/payment-requests" role="tab" aria-selected={!returnedTab && !acceptedTab}>Open ({openCount})</a>
        <a className={`cm-tab ${acceptedTab ? 'on' : ''}`} href="#/payment-requests/accepted" role="tab" aria-selected={acceptedTab}>Accepted ({acceptedCount})</a>
        <a className={`cm-tab ${returnedTab ? 'on' : ''}`} href="#/payment-requests/returned" role="tab" aria-selected={returnedTab}>Returned ({returnedCount})</a>
      </div>
      <div className="toolbar filter-grid">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Keyword: number, request, vendor, stage or reason" aria-label="Keyword" />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {statusOptions.map((id) => <option key={id} value={id}>{PAYMENT_REQUEST_STATUS[id].label}</option>)}
        </select>
      </div>
      {rows.length ? (
        <div className="table-wrap card">
          <table className="table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Request</th>
                <th>Vendor</th>
                <th>Type</th>
                <th>Stage</th>
                <th>Status</th>
                <th>Expected</th>
                <th>Amount</th>
                {acceptedTab ? <th>Schedule</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                const request = (state.requests || []).find((row) => row.id === item.requestId)
                const canAdd = acceptedTab && canAddAnotherSchedule(user, request, item)
                const stage = paymentRequestStageLabel(item)
                return (
                  <tr key={item.id}>
                    <td data-label="Number"><a className="link" href={paymentRequestDetailHash(item.id, tab)}>{item.number}</a></td>
                    <td data-label="Request">
                      <strong>{item.requestNumber}</strong>
                      <span className="muted">{item.requestTitle} · {projectById(state, item.projectId)?.code}</span>
                    </td>
                    <td data-label="Vendor">{item.vendorName || '—'}</td>
                    <td data-label="Type">{paymentRequestKindLabel(item.kind)}</td>
                    <td data-label="Stage">{stage || '—'}</td>
                    <td data-label="Status"><StatusBadge map={PAYMENT_REQUEST_STATUS} status={item.status} /></td>
                    <td data-label="Expected">{formatDate(item.expectedDate)}</td>
                    <td className="num" data-label="Amount">{money(item.amount)}</td>
                    {acceptedTab ? (
                      <td data-label="Schedule">
                        {canAdd ? <a className="btn btn-small btn-primary" href={paymentRequestFullRequestHash(item.requestId, 'accepted', { addSchedule: item.id })}>Add another schedule</a> : '—'}
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No Payment Requests in This View" text={acceptedTab ? 'Scheduled payment requests appear here after accounts accepts them.' : 'Make a payment request on a requisition.'} />}
    </>
  )
}

export function PaymentRequestDetail({ id, tab = 'open' }) {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const item = allPaymentRequests(state).find((row) => row.id === id)
  const request = item ? (state.requests || []).find((row) => row.id === item.requestId) : null
  const listHash = paymentRequestsListHash(tab)
  if (!item || !request) {
    return <Empty title="Payment Request Not Found" action={<a className="btn btn-primary" href={listHash}>Back to payment requests</a>} />
  }
  if (item.status === 'pending' && !paymentRequestReadyForAccounts(request, item)) {
    return <Empty title="Payment Request Waiting for Invoice Approval" text="This payment request shows on Account after the invoice stage is approved." action={<a className="btn btn-primary" href={listHash}>Back to payment requests</a>} />
  }

  const locked = requestPaymentsLocked(state, request)
  const stage = paymentRequestStageLabel(item)
  const displayStatus = paymentRequestDisplayStatus(item)
  const bank = [item.bankName, item.accountName, item.accountNumber, item.bankCode].filter(Boolean).join(' · ')
  const canAdd = canAddAnotherSchedule(user, request, item)

  return (
    <>
      <PageHead
        kicker="Account"
        title={item.number}
        lead={`${paymentRequestKindLabel(item.kind)} · ${money(item.amount)} · ${item.requestNumber}`}
        info="Read this payment request, open the full requisition if you need it, then schedule or return a pending request."
      >
        <StatusBadge map={PAYMENT_REQUEST_STATUS} status={displayStatus} />
      </PageHead>
      <div className="btn-row payreq-account-nav">
        <a className="btn btn-ghost" href={listHash}>Back to payment requests</a>
        <a className="btn btn-primary" href={paymentRequestFullRequestHash(request.id, tab)}>View full request</a>
      </div>
      <article className="card card-pad">
        <h2>Payment Request Details</h2>
        <dl className="meta">
          <div><dt>Number</dt><dd>{item.number}</dd></div>
          <div><dt>Status</dt><dd><StatusBadge map={PAYMENT_REQUEST_STATUS} status={displayStatus} /></dd></div>
          <div><dt>Amount</dt><dd>{money(item.amount)}</dd></div>
          <div><dt>Payment type</dt><dd>{paymentRequestKindLabel(item.kind)}</dd></div>
          <div><dt>Request</dt><dd>{item.requestNumber} · {item.requestTitle}</dd></div>
          <div><dt>Project</dt><dd>{projectById(state, item.projectId)?.name || '—'}</dd></div>
          <div><dt>Reason for payment</dt><dd>{item.reason || '—'}</dd></div>
          <div><dt>Invoice required</dt><dd>{item.invoiceRequired || item.invoiceStageId ? 'Yes' : 'No'}</dd></div>
          <div><dt>Approved invoice</dt><dd>{item.invoiceApproved ? 'Yes' : item.invoiceStageId ? 'Waiting for approval' : 'No'}</dd></div>
          {stage ? <div><dt>Stage</dt><dd>{stage}</dd></div> : null}
          <div><dt>Vendor</dt><dd>{item.vendorName || '—'}</dd></div>
          <div><dt>Bank details</dt><dd>{bank || '—'}</dd></div>
          {item.paymentDetails ? <div><dt>Extra payment details/notes</dt><dd>{item.paymentDetails}</dd></div> : null}
          <div><dt>Expected payment</dt><dd>{formatDate(item.expectedDate)}</dd></div>
          {item.note ? <div><dt>Note</dt><dd>{item.note}</dd></div> : null}
          {item.status === 'returned' && item.returnNote ? <div><dt>Returned</dt><dd>{item.returnNote}</dd></div> : null}
          {item.scheduleType ? <div><dt>Schedule</dt><dd>{item.scheduleType === 'one-off' ? `One time · ${formatDate(item.scheduleDate || item.expectedDate)}` : item.scheduleType === 'immediate' ? `Immediate · ${formatDate(item.scheduleDate || item.expectedDate)}` : `${paymentScheduleLabel(item)}${item.scheduleDate ? ` · ${formatDate(item.scheduleDate)}` : ''}${item.recurrenceStopped ? ' · Stopped' : ''}`}</dd></div> : item.status === 'pending' ? <div><dt>Schedule</dt><dd>{paymentScheduleMissingMessage(item)}</dd></div> : null}
          {item.paymentId && !paymentIsDeleted(item) ? <div><dt>Payment</dt><dd><a href={`#/payments/${item.paymentId}`}>Open payment</a></dd></div> : null}
          {item.status === 'disbursed' && item.receiptName ? (
            <div>
              <dt>Success receipt</dt>
              <dd>
                {item.receiptName}
                {item.receiptFileId ? <FileActions fileId={item.receiptFileId} name={item.receiptName} type={item.receiptType} compact /> : null}
              </dd>
            </div>
          ) : null}
        </dl>
        <p className="muted">Made by {personName(state, item.createdBy)} · {formatWhen(item.createdAt)}</p>
        {paymentIsDeleted(item) ? <p className="hint">Payment deleted by {personName(state, item.paymentDeletedBy)}.</p> : null}
      </article>
      <article className="card card-pad">
        <h2>Account Action</h2>
        {locked ? <Notice tone="warn">Payment requests stay locked while this requisition is flagged or archived.</Notice> : null}
        <PaymentRequestDeskActions request={request} item={item} user={user} store={store} locked={locked} />
        {canAdd ? (
          <div className="btn-row">
            <a className="btn btn-primary" href={paymentRequestFullRequestHash(request.id, tab, { addSchedule: item.id })}>Add another schedule</a>
          </div>
        ) : null}
        {!locked && item.status !== 'pending' && !canAdd ? (
          <p className="hint">{item.status === 'returned' ? 'This payment request was returned. The creator can archive or resend it.' : item.status === 'scheduled' ? 'This payment request is accepted and on Scheduled payments.' : item.status === 'processing' ? 'This payment request is Paying.' : item.status === 'disbursed' ? 'This payment request is disbursed.' : 'No account action is waiting on this payment request.'}</p>
        ) : null}
      </article>
    </>
  )
}
