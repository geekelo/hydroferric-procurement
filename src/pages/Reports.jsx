import { useState } from 'react'
import { DEPARTMENTS, REQUEST_STATUS } from '../domain/constants.js'
import { reportKinds } from '../domain/desk.js'
import { PAYMENT_REQUEST_STATUS } from '../domain/paymentRequests.js'
import { buildReport } from '../domain/reports.js'
import { currentUser } from '../domain/selectors.js'
import { canSeeInactiveVendors, visibleVendors } from '../domain/vendors.js'
import { useStore } from '../domain/store.jsx'
import { downloadPdf, downloadXlsx } from '../lib/export.js'
import { Empty, PageHead } from '../components/ui.jsx'
import { ReportSummary } from './ReportSummary.jsx'

const KINDS = [
  { id: 'requests', label: 'Requests' },
  { id: 'payments', label: 'Payments' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'disbursements', label: 'Payments' },
  { id: 'projects', label: 'Projects' },
]

const STATUS = {
  requests: REQUEST_STATUS,
  payments: PAYMENT_REQUEST_STATUS,
}

export function Reports() {
  const { state } = useStore()
  const user = currentUser(state)
  const allowed = reportKinds(user)
  const kinds = KINDS.filter((item) => allowed.includes(item.id))
  const lockedDepartment = user.role === 'requester' ? user.department : ''
  const [kind, setKind] = useState(kinds[0]?.id || 'requests')
  const [filters, setFilters] = useState({ department: lockedDepartment, projectId: '', status: '', from: '', to: '', keyword: '', vendor: '', vessel: '', terms: '', days: '' })
  const effective = lockedDepartment ? { ...filters, department: lockedDepartment } : filters
  const rows = buildReport(state, kind, effective)
  const headers = rows[0] ? Object.keys(rows[0]) : (kind === 'payments'
    ? ['Payment', 'Request', 'Title', 'Vendor', 'Type', 'Amount', 'Status', 'Schedule', 'Expected date', 'Paid date', 'Department', 'Project', 'Start date', 'Closed date']
    : ['Number', 'Title', 'Department', 'Project', 'Vessel', 'Vendors', 'Status', 'Urgency', 'Requester', 'Estimate', 'Approved cost', 'Amount paid', 'Start date', 'End date', 'Closed date'])
  const showVendor = ['requests', 'payments'].includes(kind)
  const vendorOptions = [...new Map([
    ...visibleVendors(state, user).map((supplier) => [supplier.id, supplier.name]),
    ...(canSeeInactiveVendors(user) ? (state.requests || []).flatMap((request) => (request.paymentRequests || []).map((item) => [item.supplierId || item.vendorName, item.vendorName])) : []),
  ].filter(([, name]) => name)).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])))
  const set = (key) => (event) => setFilters({ ...filters, [key]: event.target.value })
  const accounts = user.role === 'finance'
  const lead = accounts
    ? 'Payments only. The date filter uses the request start date and the closed date.'
    : ['management', 'admin'].includes(user.role)
      ? 'Payments and requests. The date filter uses the request start date and the closed date.'
      : 'Export the current list as PDF or XLSX. The date filter uses the request start date and the closed date.'
  const fileStem = `hydroferric-${kind}-report`

  return (
    <>
      <PageHead kicker={accounts ? 'Accounts' : user.role === 'requester' ? user.department : 'Reports'} title="Reports" lead={lead}>
        <button className="btn btn-ghost" type="button" onClick={() => downloadPdf(`${fileStem}.pdf`, rows, headers, accounts ? 'Accounts Payments Report' : 'Report')}>PDF</button>
        <button className="btn btn-primary" type="button" onClick={() => downloadXlsx(`${fileStem}.xlsx`, rows, 'Report', headers)}>XLSX</button>
      </PageHead>
      <ReportSummary state={state} user={user} kind={kind} filters={effective} locked={lockedDepartment} />
      {kinds.length > 1 ? (
        <div className="tabs">
          {kinds.map((item) => (
            <button key={item.id} type="button" className={`tab ${kind === item.id ? 'on' : ''}`} onClick={() => { setKind(item.id); setFilters({ ...filters, status: '', vendor: '', vessel: '', terms: '', days: '' }) }}>{item.label}</button>
          ))}
        </div>
      ) : null}
      <div className="toolbar filter-grid">
        <input type="search" value={filters.keyword} onChange={set('keyword')} placeholder={kind === 'requests' ? 'Keyword: number, title, vessel or vendor' : 'Keyword: payment, request, vendor or reason'} aria-label="Keyword" />
        {showVendor ? (
          <select value={filters.vendor} onChange={set('vendor')} aria-label="Vendor">
            <option value="">All vendors</option>
            {vendorOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        ) : null}
        {lockedDepartment ? null : (
          <select value={filters.department} onChange={set('department')} aria-label="Department">
            <option value="">All departments</option>
            {DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
          </select>
        )}
        <select value={filters.projectId} onChange={set('projectId')} aria-label="Project">
          <option value="">All projects</option>
          {state.projects.map((project) => <option key={project.id} value={project.id}>{project.code}</option>)}
        </select>
        {STATUS[kind] ? (
          <select value={filters.status} onChange={set('status')} aria-label="Status">
            <option value="">All</option>
            {Object.entries(STATUS[kind]).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
          </select>
        ) : null}
        <label className="filter-date">Start date<input type="date" value={filters.from} onChange={set('from')} aria-label="Start date" /></label>
        <label className="filter-date">Closed date<input type="date" value={filters.to} onChange={set('to')} aria-label="Closed date" /></label>
      </div>
      {rows.length ? (
        <div className="table-wrap card">
          <table className="table">
            <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>{headers.map((header) => <td key={header} data-label={header}>{row[header]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="Nothing Matches This Filter" text="Reports show live payments and requests. Clear a filter, or wait until a record is created." />}
    </>
  )
}
