import { useMemo, useState } from 'react'
import { PAYMENT_REQUEST_STATUS, SCHEDULED_PAYMENT_REQUEST_STATUSES, allPaymentRequests, OPEN_PAYMENT_REQUEST_RECORD_STATUSES, canAddAnotherSchedule, paymentRequestKindLabel } from '../domain/paymentRequests.js'
import { currentUser, projectById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatDate, money } from '../lib/format.js'
import { Empty, PageHead, StatusBadge } from '../components/ui.jsx'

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
      return OPEN_PAYMENT_REQUEST_RECORD_STATUSES.includes(item.status)
    })
    .filter((item) => !status || item.status === status)
    .filter((item) => {
      const needle = query.trim().toLowerCase()
      if (!needle) return true
      return [item.number, item.requestNumber, item.requestTitle, item.vendorName, item.reason].join(' ').toLowerCase().includes(needle)
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [state, returnedTab, acceptedTab, status, query])
  const openCount = allPaymentRequests(state).filter((item) => OPEN_PAYMENT_REQUEST_RECORD_STATUSES.includes(item.status) && !item.archived).length
  const returnedCount = allPaymentRequests(state).filter((item) => item.status === 'returned' && !item.archived).length
  const acceptedCount = allPaymentRequests(state).filter((item) => SCHEDULED_PAYMENT_REQUEST_STATUSES.includes(item.status) && !item.archived).length
  const statusOptions = returnedTab ? ['returned'] : acceptedTab ? SCHEDULED_PAYMENT_REQUEST_STATUSES : OPEN_PAYMENT_REQUEST_RECORD_STATUSES
  const lead = returnedTab
    ? 'Payment requests accounts sent back. The creator can archive or resend them.'
    : acceptedTab
      ? 'Scheduled payment requests. Add another schedule to start a new payment on the same requisition.'
      : 'Payment requests waiting on accounts. Schedule or return a pending request from the requisition.'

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
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Keyword: number, request, vendor or reason" aria-label="Keyword" />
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
                return (
                  <tr key={item.id}>
                    <td data-label="Number"><a className="link" href={`#/requests/${item.requestId}`}>{item.number}</a></td>
                    <td data-label="Request">
                      <strong>{item.requestNumber}</strong>
                      <span className="muted">{item.requestTitle} · {projectById(state, item.projectId)?.code}</span>
                    </td>
                    <td data-label="Vendor">{item.vendorName || '—'}</td>
                    <td data-label="Type">{paymentRequestKindLabel(item.kind)}</td>
                    <td data-label="Status"><StatusBadge map={PAYMENT_REQUEST_STATUS} status={item.status} /></td>
                    <td data-label="Expected">{formatDate(item.expectedDate)}</td>
                    <td className="num" data-label="Amount">{money(item.amount)}</td>
                    {acceptedTab ? (
                      <td data-label="Schedule">
                        {canAdd ? <a className="btn btn-small btn-primary" href={`#/requests/${item.requestId}?addSchedule=${item.id}`}>Add another schedule</a> : '—'}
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
