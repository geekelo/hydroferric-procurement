import { useMemo, useState } from 'react'
import { DEPARTMENTS, REQUEST_STATUS, URGENCIES } from '../domain/constants.js'
import { hasPrivilege } from '../domain/privileges.js'
import { displayStatus, isOpenPaymentRequest, isReturnedPaymentRequest, OPERATIONAL_STATUSES, openPaymentRequests, PAYMENT_REQUEST_STATUSES, returnedPaymentRequests } from '../domain/flags.js'
import { currentUser, projectById, visibleRequests } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { requestDates, requestMatches, vesselsOf } from '../domain/filters.js'
import { visibleVendors } from '../domain/vendors.js'
import { requestTotal } from '../domain/workflow.js'
import { formatDate, money } from '../lib/format.js'
import { Icon } from '../components/Icons.jsx'
import { Badge, Empty, PageHead, StatusBadge } from '../components/ui.jsx'

const ACCOUNT_REQUEST_STATUSES = OPERATIONAL_STATUSES

export function Requests({ department: initialDepartment = '', paymentView = '', paymentTab = 'open' }) {
  const { state } = useStore()
  const user = currentUser(state)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [department, setDepartment] = useState(initialDepartment)
  const [vendor, setVendor] = useState('')
  const [vessel, setVessel] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const wide = user.role === 'management' || user.role === 'admin' || user.role === 'finance'
  const canCreate = hasPrivilege(user, 'act_create_request') && !paymentView
  const paymentStatuses = paymentView === 'open' ? PAYMENT_REQUEST_STATUSES : paymentView === 'account' ? ACCOUNT_REQUEST_STATUSES : null
  const visible = useMemo(() => (paymentView ? (state.requests || []) : visibleRequests(state, user)), [state, user, paymentView])
  const vessels = useMemo(() => vesselsOf(visible), [visible])
  const openCount = paymentView === 'open' ? openPaymentRequests(state).length : 0
  const returnedCount = paymentView === 'open' ? returnedPaymentRequests(state).length : 0
  const returnedTab = paymentView === 'open' && paymentTab === 'returned'
  const rows = useMemo(() => visible
    .filter((request) => {
      if (paymentView === 'open') return returnedTab ? isReturnedPaymentRequest(request) : isOpenPaymentRequest(state, request)
      return !paymentStatuses || paymentStatuses.includes(displayStatus(state, request))
    })
    .filter((request) => !status || displayStatus(state, request) === status)
    .filter((request) => !department || request.department === department)
    .filter((request) => requestMatches(state, request, { keyword: query, from, to, vessel, vendor }))
    .sort((a, b) => b.number.localeCompare(a.number)), [state, visible, paymentView, paymentStatuses, returnedTab, query, status, department, vendor, vessel, from, to])

  const lead = paymentView === 'open'
    ? (returnedTab
      ? 'Payment requests accounts sent back. Open a row to follow that requisition.'
      : 'Requests waiting on accounts. These are processing, unpaid, partly paid, or paid until the creator closes them.')
    : paymentView === 'account'
      ? 'Requests with payment statuses, from processing through partly paid, paid, completed, paused and abandoned.'
      : 'Requests you created, and requests where you are the OIC. Open a row to follow that requisition.'
  const title = paymentView === 'open' ? 'Payment Requests' : 'Requests'
  const statusOptions = paymentStatuses
    ? paymentStatuses.map((id) => [id, REQUEST_STATUS[id]]).filter(([, meta]) => meta)
    : Object.entries(REQUEST_STATUS)

  return (
    <>
      <PageHead kicker={paymentView ? 'Account' : user.department} title={title} lead={lead}>
        {canCreate ? <a className="btn btn-primary" href="#/requests/new">New request</a> : null}
      </PageHead>
      {paymentView === 'open' ? (
        <div className="cm-tabs desk-tabs" role="tablist" aria-label="Payment Requests">
          <a className={`cm-tab ${returnedTab ? '' : 'on'}`} href="#/payment-requests" role="tab" aria-selected={!returnedTab}>Open ({openCount})</a>
          <a className={`cm-tab ${returnedTab ? 'on' : ''}`} href="#/payment-requests/returned" role="tab" aria-selected={returnedTab}>Returned ({returnedCount})</a>
        </div>
      ) : null}
      <div className="toolbar filter-grid">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Keyword: number, title, vessel or vendor" aria-label="Keyword" />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {statusOptions.map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
        </select>
        {wide ? (
          <select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Department">
            <option value="">All departments</option>
            {DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
          </select>
        ) : null}
        <select value={vendor} onChange={(event) => setVendor(event.target.value)} aria-label="Vendor">
          <option value="">All vendors</option>
          {[...visibleVendors(state, user)].sort((a, b) => a.name.localeCompare(b.name)).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </select>
        <select value={vessel} onChange={(event) => setVessel(event.target.value)} aria-label="Vessel where used" disabled={!vessels.length}>
          <option value="">All vessels</option>
          {vessels.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <label className="filter-date">
          <span>Started from</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Started from" />
        </label>
        <label className="filter-date">
          <span>to</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Started to" />
        </label>
      </div>
      {rows.length ? (
        <div className="table-wrap card">
          <table className="table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Request</th>
                <th>Project</th>
                <th>Urgency</th>
                <th>Status</th>
                <th>Start</th>
                <th>End</th>
                <th>Closed (paid)</th>
                <th>Estimate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((request) => {
                const dates = requestDates(state, request)
                return (
                  <tr key={request.id}>
                    <td data-label="Number"><a className="link" href={`#/requests/${request.id}`}>{displayStatus(state, request) === 'flagged' ? <Icon name="flag" size={14} /> : null} {request.number}</a></td>
                    <td data-label="Request">
                      <strong>{request.title}</strong>
                      <span className="muted">{request.department}{request.vessel ? ` · ${request.vessel}` : ''}</span>
                    </td>
                    <td data-label="Project">{projectById(state, request.projectId)?.code}</td>
                    <td data-label="Urgency"><Badge tone={request.urgency === 'critical' || request.urgency === 'high' ? 'warn' : 'neutral'}>{URGENCIES.find((item) => item.id === request.urgency)?.label}</Badge></td>
                    <td data-label="Status">{request.paymentReturned ? <Badge tone="warn">Returned</Badge> : <StatusBadge map={REQUEST_STATUS} status={displayStatus(state, request)} />}</td>
                    <td data-label="Start">{formatDate(dates.start)}</td>
                    <td data-label="End">{formatDate(dates.end)}</td>
                    <td data-label="Closed (paid)">{formatDate(dates.paid)}</td>
                    <td className="num" data-label="Estimate">{money(requestTotal(request))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No Requests in This View" text="Clear a filter, or raise a new request." />}
    </>
  )
}
