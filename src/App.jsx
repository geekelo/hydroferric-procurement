import { useEffect, useState } from 'react'
import { Shell } from './components/Shell.jsx'
import { StoreProvider, useStore } from './domain/store.jsx'
import { currentUser } from './domain/selectors.js'
import { deskOf, homeHash, isAccountsDepartment } from './domain/desk.js'
import { canSeeSection, hasPrivilege } from './domain/privileges.js'
import { Admin } from './pages/Admin.jsx'
import { Activity, Notifications } from './pages/Dashboard.jsx'
import { InvoiceDetail, InvoiceForm } from './pages/Invoices.jsx'
import { Login } from './pages/Login.jsx'
import { OrderDetail } from './pages/Orders.jsx'
import { PaymentRecord, Payments } from './pages/Payments.jsx'
import { ProjectDetail, ProjectForm, Projects } from './pages/Projects.jsx'
import { UNCATEGORIZED_PROJECT_ID, projectPageHash, uncategorizedRedirectHash } from './domain/projects.js'
import { Reports } from './pages/Reports.jsx'
import { RequestDetail } from './pages/RequestDetail.jsx'
import { RequestForm } from './pages/RequestForm.jsx'
import { PaymentRequestDetail, PaymentRequests } from './pages/PaymentRequests.jsx'
import { paymentRequestsHashFromParam } from './domain/paymentRequests.js'
import { Requests } from './pages/Requests.jsx'
import { SupplierDetail, SupplierForm, Suppliers } from './pages/Suppliers.jsx'
import { LoadingScreen } from './components/LoadingScreen.jsx'
import { Drawer, Empty } from './components/ui.jsx'

function parseRoute(hash) {
  const raw = (hash || '#/').replace(/^#/, '')
  const [path, search = ''] = raw.split('?')
  return { parts: path.split('/').filter(Boolean), search: new URLSearchParams(search) }
}

// A request or payment record opens in a panel over the page the user came from.
function isDetailPanel(hash) {
  const [section, id, action] = parseRoute(hash).parts
  if (section === 'requests' && id && id !== 'new' && action !== 'edit' && action !== 'edit-request') return true
  if (section === 'payments' && id) return true
  return false
}

function Workspace() {
  const { state, ready, busy } = useStore()
  const [nav, setNav] = useState(() => {
    const first = window.location.hash || '#/'
    return { hash: first, base: isDetailPanel(first) ? '' : first, fromPanel: false }
  })
  const hash = nav.hash
  useEffect(() => {
    const applyHash = (incoming) => {
      const next = (ready ? uncategorizedRedirectHash(incoming, state.requests) : '') || incoming || '#/'
      if (next !== (window.location.hash || '#/')) window.history.replaceState(null, '', next)
      return next
    }
    const current = applyHash(window.location.hash || '#/')
    setNav((prev) => (prev.hash === current ? prev : { hash: current, base: isDetailPanel(current) ? '' : current, fromPanel: false }))
    const onChange = () => {
      const next = applyHash(window.location.hash || '#/')
      setNav((prev) => ({
        hash: next,
        base: isDetailPanel(next) ? prev.base : next,
        fromPanel: isDetailPanel(prev.hash) && !isDetailPanel(next),
      }))
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [ready, state.requests])
  const panelOpen = isDetailPanel(hash)
  const keepScroll = panelOpen || nav.fromPanel
  useEffect(() => {
    if (!keepScroll) window.scrollTo(0, 0)
  }, [hash, keepScroll])

  const user = currentUser(state)
  const [section, id] = parseRoute(hash).parts
  const title = {
    requests: 'Requests',
    desk: 'Notifications',
    pending: 'Notifications',
    done: 'Notifications',
    notifications: 'Notifications',
    comments: 'Notifications',
    flagged: 'Notifications',
    activity: 'Activity',
    quotations: 'Quotations',
    orders: 'Purchase Orders',
    suppliers: 'Vendors',
    invoices: 'Invoices',
    projects: 'Projects',
    payments: 'Payments',
    disbursements: 'Scheduled Payments',
    'payment-requests': 'Payment Requests',
    'account-requests': 'Requests',
    reports: 'Reports',
    admin: 'Users and Roles',
  }[section] || 'Requisitions'
  useEffect(() => {
    document.title = `${user ? title : 'Sign In'} · Hydroferric Requisitions`
  }, [title, user])

  const desk = deskOf(user)
  const home = user ? homeHash(user) : '#/'
  useEffect(() => {
    if (!user) return
    if (!section || section === 'overview' || section === 'dashboard' || section === 'approvals' && desk !== 'approving') {
      if (window.location.hash !== home) window.location.hash = home
    }
    if (section === 'approvals' && desk === 'approving' && window.location.hash !== '#/notifications?tab=assigned') {
      window.location.hash = '#/notifications?tab=assigned'
    }
    if ((section === 'desk' || section === 'pending' || section === 'done') && window.location.hash !== '#/notifications?tab=assigned') {
      window.location.hash = '#/notifications?tab=assigned'
    }
  }, [user, section, desk, home])

  if (ready === false) {
    return <LoadingScreen label="Connecting to Hydroferric" />
  }
  if (!user) {
    return (
      <>
        <Login />
        {busy ? <LoadingScreen overlay label="Signing in" /> : null}
      </>
    )
  }
  const homeLink = <a className="btn btn-primary" href={home}>Back to your desk</a>
  const build = (target) => {
    const route = parseRoute(target)
    const [part, key, verb] = route.parts
    const query = route.search
    if (!part || part === 'overview' || part === 'dashboard' || part === 'approvals') return build(home)
    if (!pageAllowed(desk, part, key, user, verb)) return <Empty title="That Page Is Not on Your Desk" action={homeLink} />
    if (part === 'desk' || part === 'pending' || part === 'done') return <Notifications tab="assigned" />
    if (part === 'notifications') return <Notifications tab={query.get('tab') || ''} />
    if (part === 'comments') return <Notifications tab="comments" />
    if (part === 'flagged') return <Notifications tab="flagged" />
    if (part === 'activity') return <Activity />
    if (part === 'requests' && key === 'new') return <RequestForm key={query.get('project') || 'new'} projectId={query.get('project') || ''} />
    if (part === 'requests' && verb === 'edit') return <RequestForm key={key} id={key} />
    if (part === 'requests' && verb === 'edit-request') return <RequestForm key={`${key}-edit-request`} id={key} mode="edit-request" />
    if (part === 'requests' && key) return <RequestDetail key={`${key}?${query.toString()}`} id={key} />
    if (part === 'requests') return <Requests key={query.get('department') || 'all'} department={query.get('department') || ''} />
    if (part === 'payment-requests' && key && key !== 'accepted' && key !== 'confirmed' && key !== 'returned' && key !== 'pending') return <PaymentRequestDetail key={key} id={key} tab={query.get('tab') === 'accepted' || query.get('tab') === 'confirmed' ? 'confirmed' : query.get('tab') === 'returned' ? 'returned' : 'pending'} />
    if (part === 'payment-requests') return <PaymentRequests key={`payment-requests-${key || 'pending'}`} tab={key === 'returned' ? 'returned' : key === 'accepted' || key === 'confirmed' ? 'confirmed' : 'pending'} />
    if (part === 'account-requests') return <Requests key="account-requests" paymentView="account" />
    if (part === 'orders' && key) return <OrderDetail key={key} id={key} />
    if (part === 'suppliers' && key === 'new') return <SupplierForm key="new" />
    if (part === 'suppliers' && verb === 'edit') return <SupplierForm key={`${key}-edit`} id={key} />
    if (part === 'suppliers' && key) return <SupplierDetail key={key} id={key} />
    if (part === 'suppliers') return <Suppliers />
    if (part === 'invoices' && key === 'new') return <InvoiceForm key={query.get('po') || 'new'} poId={query.get('po') || ''} />
    if (part === 'invoices' && key) return <InvoiceDetail key={key} id={key} />
    if (part === 'projects' && key === 'new') return <ProjectForm key="new" />
    if (part === 'projects' && verb === 'edit') return <ProjectForm key={key} id={key} />
    if (part === 'projects' && key) return <ProjectDetail key={key} id={key} verificationId={query.get('verification') || ''} requestId={query.get('request') || ''} />
    if (part === 'projects') return <Projects />
    if (part === 'payments' && key) return <PaymentRecord key={key} id={key} />
    if (part === 'payments') return <Payments key={`payments-${query.get('tab') || 'schedules'}`} view={desk === 'accounts' || isAccountsDepartment(user) ? 'schedules' : 'all'} tab={query.get('tab') || ''} />
    if (part === 'disbursements') return <Payments key="payments-paid" view={desk === 'accounts' || isAccountsDepartment(user) ? 'schedules' : 'all'} tab="paid" />
    if (part === 'reports') return <Reports />
    if (part === 'admin') return <Admin />
    return <Empty title="That Page Is Not on Your Desk" action={homeLink} />
  }

  // Detail records open over the page the user came from.
  const request = panelOpen && section === 'requests' ? state.requests.find((item) => item.id === id) : null
  const schedule = panelOpen && section === 'payments' ? state.schedules.find((item) => item.id === id) : null
  const payment = panelOpen && section === 'payments' && !schedule ? state.payments.find((item) => item.id === id) : null
  const paymentPanel = Boolean(schedule || payment || (panelOpen && section === 'payments'))
  const fallback = request?.projectId && desk !== 'approving' && desk !== 'accounts'
    ? (request.projectId === UNCATEGORIZED_PROJECT_ID ? '#/requests' : projectPageHash(request.projectId))
    : paymentPanel
      ? '#/payments'
      : home
  const base = panelOpen ? nav.base || fallback : hash
  const paymentRequestsReturn = panelOpen ? paymentRequestsHashFromParam(parseRoute(hash).search.get('from') || '') : ''
  const close = () => { window.location.hash = paymentRequestsReturn || base }
  const drawerTitle = request?.number || schedule?.number || payment?.number || (paymentPanel ? 'Payment' : 'Requisition')
  return (
    <Shell hash={base}>
      {build(base)}
      {panelOpen ? (
        <Drawer
          className={paymentPanel ? 'payment-drawer' : 'request-drawer'}
          mobile={paymentPanel ? 'sheet' : 'page'}
          title={drawerTitle}
          onClose={close}
        >
          {build(hash)}
        </Drawer>
      ) : null}
      {busy ? <LoadingScreen overlay label="Waiting for the API" /> : null}
    </Shell>
  )
}

function pageAllowed(desk, section, id, user, verb = '') {
  if (!section || section === 'overview' || section === 'dashboard' || section === 'approvals') return true
  if (!canSeeSection(user, section)) return false
  if (['payment-requests', 'account-requests', 'disbursements'].includes(section)) {
    return isAccountsDepartment(user) || user.role === 'admin'
  }
  const lists = {
    approving: ['desk', 'pending', 'done', 'projects', 'requests', 'suppliers', 'notifications', 'comments', 'flagged'],
    department: ['desk', 'pending', 'done', 'projects', 'requests', 'suppliers', 'notifications', 'comments', 'flagged', 'reports'],
    accounts: ['desk', 'pending', 'done', 'notifications', 'comments', 'flagged', 'payments', 'disbursements', 'payment-requests', 'account-requests', 'projects', 'requests', 'suppliers', 'reports'],
    executive: ['desk', 'pending', 'done', 'activity', 'projects', 'notifications', 'comments', 'flagged', 'requests', 'payments', 'suppliers', 'reports'],
    admin: ['desk', 'pending', 'done', 'activity', 'projects', 'notifications', 'comments', 'flagged', 'requests', 'payments', 'disbursements', 'payment-requests', 'account-requests', 'reports', 'admin', 'suppliers'],
  }
  if ((lists[desk] || []).includes(section)) {
    if (section === 'requests' && id === 'new') return hasPrivilege(user, 'act_create_request')
    if (section === 'suppliers' && (id === 'new' || verb === 'edit')) return hasPrivilege(user, 'act_manage_suppliers')
    return true
  }
  if (section === 'requests' && id === 'new') return hasPrivilege(user, 'act_create_request')
  if (section === 'invoices' && id === 'new') return desk !== 'approving' && hasPrivilege(user, 'act_record_invoice')
  if (section === 'projects' && id === 'new') return desk === 'admin'
  if (section === 'suppliers' && (id === 'new' || verb === 'edit')) return hasPrivilege(user, 'act_manage_suppliers')
  const records = ['requests', 'projects', 'payments', 'orders', 'invoices', 'suppliers']
  return Boolean(id) && records.includes(section) && canSeeSection(user, section)
}

export default function App() {
  return (
    <StoreProvider>
      <Workspace />
    </StoreProvider>
  )
}
