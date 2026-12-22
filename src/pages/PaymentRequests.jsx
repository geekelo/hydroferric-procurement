import { useMemo, useState } from 'react'
import { PAYMENT_REQUEST_STATUS, allPaymentRequests, OPEN_PAYMENT_REQUEST_RECORD_STATUSES } from '../domain/paymentRequests.js'
import { projectById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatDate, money } from '../lib/format.js'
import { Empty, PageHead, StatusBadge } from '../components/ui.jsx'

export function PaymentRequests({ tab = 'open' }) {
  const { state } = useStore()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const returnedTab = tab === 'returned'
  const rows = useMemo(() => allPaymentRequests(state)
    .filter((item) => returnedTab ? item.status === 'returned' && !item.archived : OPEN_PAYMENT_REQUEST_RECORD_STATUSES.includes(item.status) && !item.archived)
    .filter((item) => !status || item.status === status)
    .filter((item) => {
      const needle = query.trim().toLowerCase()
      if (!needle) return true
      return [item.number, item.requestNumber, item.requestTitle, item.vendorName, item.reason].join(' ').toLowerCase().includes(needle)
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [state, returnedTab, status, query])
  const openCount = allPaymentRequests(state).filter((item) => OPEN_PAYMENT_REQUEST_RECORD_STATUSES.includes(item.status) && !item.archived).length
  const returnedCount = allPaymentRequests(state).filter((item) => item.status === 'returned' && !item.archived).length
  const statusOptions = returnedTab ? ['returned'] : OPEN_PAYMENT_REQUEST_RECORD_STATUSES

  return (
    <>
      <PageHead
        kicker="Account"
        title="Payment requests"
        lead={returnedTab ? 'Payment requests accounts sent back. The creator can archive or resend them.' : 'Payment requests waiting on accounts. Schedule or return a pending request from the requisition.'}
      />
      <div className="cm-tabs desk-tabs" role="tablist" aria-label="Payment requests">
        <a className={`cm-tab ${returnedTab ? '' : 'on'}`} href="#/payment-requests" role="tab" aria-selected={!returnedTab}>Open ({openCount})</a>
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
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td data-label="Number"><a className="link" href={`#/requests/${item.requestId}`}>{item.number}</a></td>
                  <td data-label="Request">
                    <strong>{item.requestNumber}</strong>
                    <span className="muted">{item.requestTitle} · {projectById(state, item.projectId)?.code}</span>
                  </td>
                  <td data-label="Vendor">{item.vendorName}</td>
                  <td data-label="Type">{item.kind === 'full' ? 'Full payment' : 'Part payment'}</td>
                  <td data-label="Status"><StatusBadge map={PAYMENT_REQUEST_STATUS} status={item.status} /></td>
                  <td data-label="Expected">{formatDate(item.expectedDate)}</td>
                  <td className="num" data-label="Amount">{money(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No payment requests in this view" text="Make a payment request on a requisition." />}
    </>
  )
}
