import { useMemo, useState } from 'react'
import {
  CONFIRMED_ACCOUNT_FILTERS,
  PAYMENT_ACCOUNT_STATUS,
  PAYMENT_INSTANCE_STATUS,
  PAYMENT_REQUEST_STATUS,
  canAddAnotherSchedule,
  canResumeConfirmedPayment,
  canStopConfirmedPayment,
  isPaymentRequestInstance,
  parentPaymentRequests,
  paymentIsDeleted,
  paymentRequestAccountStatus,
  paymentRequestDetailHash,
  paymentRequestDisplayStatus,
  paymentRequestInstances,
  paymentRequestIsConfirmed,
  paymentRequestKindLabel,
  paymentRequestParentOf,
  paymentRequestReadyForAccounts,
  paymentInstanceDisplayStatus,
  paymentRequestStageLabel,
  paymentRequestsListHash,
  paymentScheduleLabel,
  paymentScheduleMissingMessage,
  allPaymentRequests,
} from '../domain/paymentRequests.js'
import { requestPaymentsLocked } from '../domain/flags.js'
import { currentUser, personName, projectById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatDate, formatWhen, money } from '../lib/format.js'
import { FileActions } from '../components/FileActions.jsx'
import { Icon } from '../components/Icons.jsx'
import { PaymentRequestDeskActions, paymentRequestFullRequestHash } from '../components/PaymentRequests.jsx'
import { Empty, Notice, PageHead, StatusBadge } from '../components/ui.jsx'

function confirmedTabOf(tab) {
  return tab === 'confirmed' || tab === 'accepted'
}

export function PaymentRequests({ tab = 'pending' }) {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [openInstances, setOpenInstances] = useState({})
  const returnedTab = tab === 'returned'
  const confirmedTab = confirmedTabOf(tab)
  const pendingTab = !returnedTab && !confirmedTab
  const rows = useMemo(() => parentPaymentRequests(state)
    .filter((item) => {
      if (item.archived) return false
      if (returnedTab) return item.status === 'returned'
      if (confirmedTab) return paymentRequestIsConfirmed(item)
      if (item.status !== 'pending') return false
      const request = (state.requests || []).find((row) => row.id === item.requestId)
      return paymentRequestReadyForAccounts(request, item)
    })
    .filter((item) => {
      if (!status) return true
      if (confirmedTab) {
        const request = (state.requests || []).find((row) => row.id === item.requestId)
        return paymentRequestAccountStatus(request, item) === status
      }
      return item.status === status
    })
    .filter((item) => {
      const needle = query.trim().toLowerCase()
      if (!needle) return true
      return [item.number, item.requestNumber, item.requestTitle, item.vendorName, item.reason, paymentRequestStageLabel(item)].join(' ').toLowerCase().includes(needle)
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [state, returnedTab, confirmedTab, status, query])
  const pendingCount = parentPaymentRequests(state).filter((item) => {
    if (item.status !== 'pending' || item.archived) return false
    const request = (state.requests || []).find((row) => row.id === item.requestId)
    return paymentRequestReadyForAccounts(request, item)
  }).length
  const returnedCount = parentPaymentRequests(state).filter((item) => item.status === 'returned' && !item.archived).length
  const confirmedCount = parentPaymentRequests(state).filter((item) => paymentRequestIsConfirmed(item) && !item.archived).length
  const statusOptions = confirmedTab ? CONFIRMED_ACCOUNT_FILTERS : returnedTab ? ['returned'] : ['pending']
  const lead = returnedTab
    ? 'Payment requests accounts sent back. The creator can archive or resend them.'
    : confirmedTab
      ? 'Confirmed payment requests. Open one to see its payment instances, then stop or resume the payment.'
      : 'Payment requests waiting on accounts. Open a payment request to read it, then schedule or return it.'

  return (
    <>
      <PageHead
        kicker="Account"
        title="Payment Requests"
        info={lead}
      />
      <div className="cm-tabs desk-tabs" role="tablist" aria-label="Payment Requests">
        <a className={`cm-tab ${pendingTab ? 'on' : ''}`} href="#/payment-requests" role="tab" aria-selected={pendingTab}>Pending ({pendingCount})</a>
        <a className={`cm-tab ${returnedTab ? 'on' : ''}`} href="#/payment-requests/returned" role="tab" aria-selected={returnedTab}>Returned ({returnedCount})</a>
        <a className={`cm-tab ${confirmedTab ? 'on' : ''}`} href="#/payment-requests/confirmed" role="tab" aria-selected={confirmedTab}>Confirmed ({confirmedCount})</a>
      </div>
      <div className="toolbar filter-grid">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Keyword: number, request, vendor, stage or reason" aria-label="Keyword" />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
          <option value="">{confirmedTab ? 'All account statuses' : 'All statuses'}</option>
          {statusOptions.map((id) => (
            <option key={id} value={id}>{(confirmedTab ? PAYMENT_ACCOUNT_STATUS : PAYMENT_REQUEST_STATUS)[id].label}</option>
          ))}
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
                {confirmedTab ? <th>Account</th> : null}
                {confirmedTab ? <th>Instances</th> : null}
                <th>Expected</th>
                <th>Amount</th>
                {confirmedTab ? <th>Payment</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                const request = (state.requests || []).find((row) => row.id === item.requestId)
                const canAdd = confirmedTab && canAddAnotherSchedule(user, request, item)
                const canStop = confirmedTab && canStopConfirmedPayment(user, request, item)
                const canResume = confirmedTab && canResumeConfirmedPayment(user, request, item)
                const stage = paymentRequestStageLabel(item)
                const instances = confirmedTab ? paymentRequestInstances(request, item) : []
                const accountStatus = confirmedTab ? paymentRequestAccountStatus(request, item) : ''
                return (
                  <tr key={item.id}>
                    <td data-label="Number"><a className="link" href={paymentRequestDetailHash(item.id, confirmedTab ? 'confirmed' : tab)}>{item.number}</a></td>
                    <td data-label="Request">
                      <strong>{item.requestNumber}</strong>
                      <span className="muted">{item.requestTitle} · {projectById(state, item.projectId)?.code}</span>
                    </td>
                    <td data-label="Vendor">{item.vendorName || '—'}</td>
                    <td data-label="Type">{paymentRequestKindLabel(item.kind)}</td>
                    <td data-label="Stage">{stage || '—'}</td>
                    <td data-label="Status"><StatusBadge map={PAYMENT_REQUEST_STATUS} status={paymentRequestDisplayStatus(item)} /></td>
                    {confirmedTab ? <td data-label="Account"><StatusBadge map={PAYMENT_ACCOUNT_STATUS} status={accountStatus} /></td> : null}
                    {confirmedTab ? (
                      <td data-label="Instances">
                        {instances.length ? (
                          <div className="payreq-instance-fold">
                            <button
                              className="payreq-instance-toggle"
                              type="button"
                              aria-expanded={Boolean(openInstances[item.id])}
                              onClick={() => setOpenInstances((current) => ({ ...current, [item.id]: !current[item.id] }))}
                            >
                              <span>{`${instances.length} instance${instances.length === 1 ? '' : 's'}`}</span>
                              <Icon name={openInstances[item.id] ? 'chevronup' : 'chevron'} size={16} />
                            </button>
                            {openInstances[item.id] ? instances.map((instance) => (
                              <span key={instance.id} className="payreq-instance-chip">
                                {instance.number} · {PAYMENT_INSTANCE_STATUS[paymentInstanceDisplayStatus(instance)]?.label || instance.status}
                              </span>
                            )) : null}
                          </div>
                        ) : '—'}
                      </td>
                    ) : null}
                    <td data-label="Expected">{formatDate(item.expectedDate)}</td>
                    <td className="num" data-label="Amount">{money(item.amount)}</td>
                    {confirmedTab ? (
                      <td data-label="Payment">
                        <div className="btn-row">
                          {canStop ? <button className="btn btn-small btn-ghost" type="button" onClick={() => store.stopConfirmedPayment(item.requestId, item.id)}>Stop</button> : null}
                          {canResume ? <button className="btn btn-small btn-primary" type="button" onClick={() => store.resumeConfirmedPayment(item.requestId, item.id)}>Resume</button> : null}
                          {canAdd ? <a className="btn btn-small btn-primary" href={paymentRequestFullRequestHash(item.requestId, 'confirmed', { addSchedule: item.id })}>Add another schedule</a> : null}
                          {!canStop && !canResume && !canAdd ? '—' : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No Payment Requests in This View" text={confirmedTab ? 'Confirmed payment requests appear here after accounts schedules them.' : 'Make a payment request on a requisition.'} />}
    </>
  )
}

export function PaymentRequestDetail({ id, tab = 'pending' }) {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const [instancesOpen, setInstancesOpen] = useState(false)
  const found = allPaymentRequests(state).find((row) => row.id === id)
  const request = found ? (state.requests || []).find((row) => row.id === found.requestId) : null
  const item = found && request && isPaymentRequestInstance(found) ? (paymentRequestParentOf(request, found) || found) : found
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
  const instances = paymentRequestInstances(request, item)
  const accountStatus = paymentRequestIsConfirmed(item) ? paymentRequestAccountStatus(request, item) : ''
  const detailTab = paymentRequestIsConfirmed(item) ? 'confirmed' : item.status === 'returned' ? 'returned' : tab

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
        <a className="btn btn-ghost" href={paymentRequestsListHash(detailTab)}>Back to payment requests</a>
        <a className="btn btn-primary" href={paymentRequestFullRequestHash(request.id, detailTab)}>View full request</a>
      </div>
      <article className="card card-pad">
        <h2>Payment Request Details</h2>
        <dl className="meta">
          <div><dt>Number</dt><dd>{item.number}</dd></div>
          <div><dt>Status</dt><dd><StatusBadge map={PAYMENT_REQUEST_STATUS} status={displayStatus} /></dd></div>
          {accountStatus ? <div><dt>Account</dt><dd><StatusBadge map={PAYMENT_ACCOUNT_STATUS} status={accountStatus} /></dd></div> : null}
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
          {item.scheduleType ? <div><dt>Schedule</dt><dd>{item.scheduleType === 'one-off' ? `One time · ${formatDate(item.scheduleDate || item.expectedDate)}` : item.scheduleType === 'immediate' ? `Immediate · ${formatDate(item.scheduleDate || item.expectedDate)}` : `${paymentScheduleLabel(item)}${item.scheduleDate ? ` · ${formatDate(item.scheduleDate)}` : ''}${accountStatus === 'stopped' ? ' · Stopped' : ''}`}</dd></div> : item.status === 'pending' ? <div><dt>Schedule</dt><dd>{paymentScheduleMissingMessage(item)}</dd></div> : null}
        </dl>
        <p className="muted">Made by {personName(state, item.createdBy)} · {formatWhen(item.createdAt)}</p>
        {paymentIsDeleted(item) ? <p className="hint">Payment deleted by {personName(state, item.paymentDeletedBy)}.</p> : null}
      </article>
      {instances.length ? (
        <article className="card card-pad">
          <div className="payreq-instance-fold">
            <button
              className="payreq-instance-toggle"
              type="button"
              aria-expanded={instancesOpen}
              onClick={() => setInstancesOpen((value) => !value)}
            >
              <span>Payment Instances · {instances.length}</span>
              <Icon name={instancesOpen ? 'chevronup' : 'chevron'} size={16} />
            </button>
            {instancesOpen ? (
              <div className="payreq-instance-list">
                {instances.map((instance) => {
                  const instanceStatus = paymentInstanceDisplayStatus(instance)
                  return (
                    <div key={instance.id} className="payreq-instance">
                      <div>
                        <strong>{instance.number}</strong>
                        <span className="muted">{formatDate(instance.scheduleDate || instance.expectedDate)} · {money(instance.amount)}</span>
                        {instance.status === 'declined' && instance.returnNote ? <span className="muted">{instance.returnNote}</span> : null}
                        {instance.paymentId && !paymentIsDeleted(instance) && instance.status !== 'declined' ? <a href={`#/payments/${instance.paymentId}`}>Open payment</a> : null}
                        {instance.status === 'disbursed' && instance.receiptName ? (
                          <span>
                            {instance.receiptName}
                            {instance.receiptFileId ? <FileActions fileId={instance.receiptFileId} name={instance.receiptName} type={instance.receiptType} compact /> : null}
                          </span>
                        ) : null}
                      </div>
                      <StatusBadge map={PAYMENT_INSTANCE_STATUS} status={instanceStatus} />
                    </div>
                  )
                })}
              </div>
            ) : null}
          </div>
        </article>
      ) : null}
      <article className="card card-pad">
        <h2>Account Action</h2>
        {locked ? <Notice tone="warn">Payment requests stay locked while this requisition is flagged or archived.</Notice> : null}
        <PaymentRequestDeskActions request={request} item={item} user={user} store={store} locked={locked} />
        {canAdd ? (
          <div className="btn-row">
            <a className="btn btn-primary" href={paymentRequestFullRequestHash(request.id, detailTab, { addSchedule: item.id })}>Add another schedule</a>
          </div>
        ) : null}
        {!locked && item.status !== 'pending' && !canAdd && !paymentRequestIsConfirmed(item) ? (
          <p className="hint">{item.status === 'returned' ? 'This payment request was returned. The creator can archive or resend it.' : 'No account action is waiting on this payment request.'}</p>
        ) : null}
        {!locked && paymentRequestIsConfirmed(item) ? (
          <p className="hint">{accountStatus === 'stopped' ? 'This payment is stopped. Resume it to continue.' : accountStatus === 'processing' ? 'A payment instance is Processing.' : 'This payment request is confirmed. Stop or resume the payment from here.'}</p>
        ) : null}
      </article>
    </>
  )
}
