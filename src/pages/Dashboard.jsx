import {
  currentUser,
  assignedItems,
  personName,
} from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatWhen } from '../lib/format.js'
import { menuComments } from '../domain/documents.js'
import { flaggedRequests, pendingFlagRequests } from '../domain/flags.js'
import { canSeeEditRequests, pendingEditRequests } from '../domain/edits.js'
import { dismissalsOf, inboxDateInRange, isDismissed, unreadNotificationCount, visibleNotifications } from '../domain/inbox.js'
import { Comments } from './Comments.jsx'
import { Flagged } from './Flagged.jsx'
import { Empty, PageHead } from '../components/ui.jsx'
import { Icon } from '../components/Icons.jsx'
import { useState } from 'react'

function dismissAssigned(store, item) {
  store.dismissItem({
    kind: 'assigned',
    targetId: item.id,
    title: item.requestNumber && (item.stageLabel || item.title) ? `${item.requestNumber} · ${item.stageLabel || item.title}` : item.title,
    detail: item.detail,
    href: item.href,
    sourceAt: item.sourceAt,
  })
}

function DismissButton({ onClick }) {
  return <button className="btn btn-small btn-ghost" type="button" onClick={onClick}>Dismiss</button>
}

export function Notifications({ tab = '' }) {
  const store = useStore()
  const { state, readNotifications, readNotification } = store
  const user = currentUser(state)
  const notes = visibleNotifications(state, user)
  const unread = unreadNotificationCount(state, user)
  const assigned = assignedItems(state, user).filter((item) => !isDismissed(state, user, 'assigned', item.id))
  const openComments = menuComments(state, user).filter((comment) => !comment.resolved && !isDismissed(state, user, 'comment', comment.id)).length
  const flagged = flaggedInboxCount(state, user)
  const dismissed = dismissalsOf(state, user)
  const active = ['assigned', 'comments', 'flagged', 'dismissed'].includes(tab) ? tab : 'inbox'
  const tabs = [
    { id: 'inbox', href: '#/notifications', label: 'Notifications', count: unread },
    { id: 'assigned', href: '#/notifications?tab=assigned', label: 'Assigned', count: assigned.length },
    { id: 'comments', href: '#/notifications?tab=comments', label: 'Comments', count: openComments },
    { id: 'flagged', href: '#/notifications?tab=flagged', label: 'Flagged', count: flagged },
    { id: 'dismissed', href: '#/notifications?tab=dismissed', label: 'Dismissed', count: dismissed.length },
  ]
  return (
    <>
      <PageHead kicker="Inbox" title="Notifications" lead="Updates on requisitions, approvals and payments that involve you. Assigned requests and documents, comments, flagged items and dismissed items sit on their own tabs.">
        {active === 'inbox' && unread ? <button className="btn btn-ghost" type="button" onClick={readNotifications}>Mark all read</button> : null}
      </PageHead>
      <div className="cm-tabs" role="tablist" aria-label="Notification lists">
        {tabs.map((item) => (
          <a
            key={item.id}
            className={`cm-tab ${active === item.id ? 'on' : ''} ${item.count ? 'alert' : ''}`}
            href={item.href}
            role="tab"
            aria-selected={active === item.id}
          >
            {item.label} ({item.count})
          </a>
        ))}
      </div>
      {active === 'assigned' ? <AssignedList /> : null}
      {active === 'comments' ? <Comments embedded /> : null}
      {active === 'flagged' ? <Flagged embedded /> : null}
      {active === 'dismissed' ? <DismissedList /> : null}
      {active === 'inbox' ? (
        notes.length ? (
          <section className="card card-pad">
            {notes.map((item) => (
              <div key={item.id} className={`inbox-row ${item.read ? '' : 'unread-row'}`}>
                <a className="task" href={item.href} onClick={() => readNotification(item.id)}>
                  <strong>{item.title}</strong>
                  <span>{item.body}</span>
                  <span>{formatWhen(item.at)}</span>
                </a>
                <DismissButton onClick={() => store.dismissItem({
                  kind: 'notification',
                  targetId: item.id,
                  title: item.title,
                  detail: item.body,
                  href: item.href,
                  sourceAt: item.at,
                })} />
              </div>
            ))}
          </section>
        ) : <Empty title="No Notifications" />
      ) : null}
    </>
  )
}

function flaggedInboxCount(state, user) {
  const flagged = flaggedRequests(state, user).filter((request) => !isDismissed(state, user, 'flagged', request.id)).length
  const requests = pendingFlagRequests(state, user).filter((item) => !isDismissed(state, user, 'flagged', `flagreq-${item.id}`)).length
  const edits = canSeeEditRequests(user)
    ? pendingEditRequests(state, user).filter((item) => !isDismissed(state, user, 'flagged', `editreq-${item.id}`)).length
    : 0
  return flagged + requests + edits
}

function AssignedList() {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const rows = assignedItems(state, user).filter((item) => !isDismissed(state, user, 'assigned', item.id))
  if (!rows.length) {
    return <Empty title="Nothing Assigned" text="When a request or document is assigned to you, it will appear here." />
  }
  return (
    <div className="stack">
      {rows.map((item) => (
        <article key={item.id} className="card card-pad assigned-row">
          <div className="assigned-copy">
            <strong>{item.stageLabel || item.title}</strong>
            {item.requestNumber ? <span>{item.requestNumber}</span> : null}
          </div>
          <div className="assigned-actions">
            <a className="btn btn-small btn-primary" href={item.href}><Icon name="external" size={16} /> Open</a>
            <DismissButton onClick={() => dismissAssigned(store, item)} />
          </div>
        </article>
      ))}
    </div>
  )
}

function DismissedList() {
  const { state } = useStore()
  const user = currentUser(state)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const rows = dismissalsOf(state, user)
    .filter((item) => inboxDateInRange(item.sourceAt || item.at, from, to))
    .sort((a, b) => String(b.sourceAt || b.at || '').localeCompare(String(a.sourceAt || a.at || '')))
  return (
    <>
      <div className="filters dismissed-filters">
        <label className="filter-date">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Notification date from" /></label>
        <label className="filter-date">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Notification date to" /></label>
      </div>
      {rows.length ? (
        <section className="card card-pad">
          {rows.map((item) => (
            <a key={item.id} className="task" href={item.href || '#/notifications'}>
              <strong>{item.title}</strong>
              <span>{kindLabel(item.kind)}{item.detail ? ` · ${item.detail}` : ''}</span>
              <span>{formatWhen(item.sourceAt || item.at)}</span>
            </a>
          ))}
        </section>
      ) : <Empty title="No Dismissed Items" text="Dismissed assigned items, notifications, comments and flagged items appear here. Filter by the date of the notification." />}
    </>
  )
}

function kindLabel(kind) {
  if (kind === 'assigned') return 'Assigned'
  if (kind === 'comment') return 'Comment'
  if (kind === 'flagged') return 'Flagged'
  return 'Notification'
}

export function Activity() {
  const { state } = useStore()
  return (
    <>
      <PageHead kicker="All departments" title="Activity" lead="What has happened across requisitions, deliveries and payments." />
      <ul className="timeline card card-pad">
        {[...state.audit].sort((a, b) => String(b.at).localeCompare(String(a.at))).map((item) => (
          <li key={item.id}>
            <div>
              <strong>{item.action}</strong>
              <span>{personName(state, item.actorId)} · {formatWhen(item.at)}</span>
            </div>
            <p>{item.detail}</p>
          </li>
        ))}
      </ul>
    </>
  )
}
