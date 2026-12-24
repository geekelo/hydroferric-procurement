import { useEffect, useState } from 'react'
import logo from '../assets/logo.png'
import { ROLE_TONE, roleLabel } from '../domain/constants.js'
import { homeHash, navFor } from '../domain/desk.js'
import { menuComments } from '../domain/documents.js'
import { flaggedNavCount, pendingPaymentRequestCount } from '../domain/flags.js'
import { currentUser, pendingItems } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { Icon } from './Icons.jsx'
import { Badge } from './ui.jsx'

export function Shell({ hash, children }) {
  const { state, logout } = useStore()
  const user = currentUser(state)
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [seenHash, setSeenHash] = useState(hash)
  if (hash !== seenHash) {
    setSeenHash(hash)
    setOpen(false)
    setMenu(false)
  }
  const pending = user ? pendingItems(state, user).length : 0
  const unread = state.notifications.filter((item) => item.userId === user?.id && !item.read).length
  const openComments = user ? menuComments(state, user).filter((comment) => !comment.resolved).length : 0
  const flagged = user ? flaggedNavCount(state, user) : 0
  const inbox = unread + openComments + flagged
  const paymentRequests = user ? pendingPaymentRequestCount(state) : 0
  const path = hash.split('?')[0]
  const home = homeHash(user)
  useEffect(() => {
    if (state.flash?.focus && window.location.hash !== state.flash.focus) {
      window.location.hash = state.flash.focus
    }
  }, [state.flash])

  return (
    <div className="app">
      <div className={`scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <a className="brand" href={home}>
          <img src={logo} alt="" />
          <span className="brand-copy">
            <strong>Hydroferric</strong>
            <span>Requisitions</span>
          </span>
        </a>
        <nav>
          {navFor(user).map((item) => {
            const active = navActive(path, item.href)
            const count = item.badge === 'pending' ? pending : item.badge === 'notes' ? inbox : item.badge === 'paymentRequests' ? paymentRequests : 0
            return (
              <div key={item.href}>
                {item.section ? <p className="nav-section">{item.section}</p> : null}
                <a className={`nav-link ${active ? 'active' : ''}`} href={item.href}>
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                  {count > 0 ? <em className="nav-badge">{count}</em> : null}
                </a>
              </div>
            )
          })}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">
          <a className="phone-brand" href={home}>
            <img src={logo} alt="" />
            <span>
              <strong>Hydroferric</strong>
              <span>Requisitions</span>
            </span>
          </a>
          <button className="icon-btn menu-toggle" type="button" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((value) => !value)}>
            <Icon name="menu" />
          </button>
          <a className="icon-btn phone-bell" href="#/notifications" aria-label="Notifications">
            <Icon name="bell" />
            {inbox ? <i className="dot" /> : null}
          </a>
          <button className="user-btn" type="button" onClick={() => setMenu((value) => !value)}>
            <span className="phone-initials">{initials(user.name)}</span>
            <span className="user-name">{user.name}</span>
            <Badge tone={ROLE_TONE[user.role]}>{roleLabel(user.role)}</Badge>
          </button>
          {menu ? (
            <div className="menu">
              <p className="hint">{user.title} · {user.department}</p>
              <button type="button" className="menu-item" onClick={logout}>Sign out</button>
            </div>
          ) : null}
        </header>
        <div className="page">{children}</div>
        <PhoneTabs hash={path} user={user} onMore={() => setOpen(true)} />
      </div>
      {state.flash ? <div className={`toast tone-${state.flash.tone === 'bad' ? 'bad' : 'good'}`} role="status">{state.flash.text}</div> : null}
    </div>
  )
}

function initials(name) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function navActive(path, href) {
  if (href === '#/desk') return path === '#/desk' || path.startsWith('#/desk/') || path === '#/pending' || path === '#/done'
  if (href === '#/notifications') return path === '#/notifications' || path.startsWith('#/notifications/') || path === '#/comments' || path === '#/flagged'
  return path === href || path.startsWith(`${href}/`)
}

function PhoneTabs({ hash, user, onMore }) {
  const nav = navFor(user)
  const shown = nav.length > 5 ? nav.slice(0, 4) : nav
  return (
    <nav className="tabbar" aria-label="Menu">
      {shown.map((item) => {
        const active = navActive(hash, item.href)
        return (
          <a key={item.href} className={active ? 'on' : ''} href={item.href}>
            <Icon name={item.icon} size={18} />
            {item.label}
          </a>
        )
      })}
      {nav.length > 5 ? <button type="button" onClick={onMore}><Icon name="menu" size={18} />More</button> : null}
    </nav>
  )
}

