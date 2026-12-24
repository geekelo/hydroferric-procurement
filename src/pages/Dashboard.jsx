import {
  currentUser,
  requestById,
  decidedItems,
  pendingItems,
  personName,
} from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatWhen } from '../lib/format.js'
import { StepDocuments } from '../components/Documents.jsx'
import { approvalBlock, firstStageApprovalBlock, menuComments } from '../domain/documents.js'
import { VerificationCard } from '../components/Verification.jsx'
import { hasPrivilege } from '../domain/privileges.js'
import { flaggedNavCount } from '../domain/flags.js'
import { Comments } from './Comments.jsx'
import { Flagged } from './Flagged.jsx'
import { DecisionForm, Empty, PageHead } from '../components/ui.jsx'
import { useState } from 'react'

export function Desk({ tab = 'pending' }) {
  const { state } = useStore()
  const user = currentUser(state)
  const verifying = user.role === 'verifier'
  const showPending = hasPrivilege(user, 'see_pending')
  const showDone = hasPrivilege(user, 'see_done')
  const active = tab === 'done' && showDone ? 'done' : showPending ? 'pending' : 'done'
  return (
    <>
      <PageHead
        kicker={verifying ? 'Verifying' : 'Approving'}
        title="Tasks"
        lead={active === 'done'
          ? (verifying ? 'Delivery confirmations you have already recorded.' : 'Decisions and stage reviews you have already recorded.')
          : (verifying ? 'Delivery checklists waiting for your confirmation.' : 'Items waiting for your decision.')}
      />
      <div className="cm-tabs desk-tabs" role="tablist" aria-label="Tasks">
        {showPending ? <a className={`cm-tab ${active === 'pending' ? 'on' : ''}`} href="#/desk" role="tab" aria-selected={active === 'pending'}>PENDING</a> : null}
        {showDone ? <a className={`cm-tab ${active === 'done' ? 'on' : ''}`} href="#/desk/done" role="tab" aria-selected={active === 'done'}>DONE</a> : null}
      </div>
      {active === 'done' ? <DoneList /> : <PendingList />}
    </>
  )
}

export function Pending() {
  return <Desk tab="pending" />
}

function PendingList() {
  const { state } = useStore()
  const user = currentUser(state)
  const tasks = pendingItems(state, user)
  const verifying = user.role === 'verifier'
  return tasks.length ? (
    <div className="stack">
      {tasks.map((task) => <PendingCard key={task.id} task={task} />)}
    </div>
  ) : (
    <Empty
      title="Nothing Is Pending"
      text={verifying
        ? 'When accounts hold an invoice for delivery confirmation, the checklist will appear here.'
        : 'When a requisition, quotation, payment, delivery or assigned stage reaches you, it will appear here.'}
    />
  )
}

function taskRequest(state, task) {
  if (task.type === 'request' || task.type === 'quotation' || task.type === 'document') return requestById(state, task.recordId)
  if (task.type === 'increase') return requestById(state, state.orders.find((order) => order.id === task.recordId)?.requestId)
  return null
}

function taskBlock(state, task) {
  if (task.type === 'request') return firstStageApprovalBlock(state, taskRequest(state, task))
  if (task.type === 'quotation') return approvalBlock(state, taskRequest(state, task), 'quotation')
  if (task.type === 'increase') return approvalBlock(state, taskRequest(state, task), 'po_waybill')
  if (task.type === 'schedule') {
    const schedule = state.schedules.find((item) => item.id === task.recordId)
    for (const line of schedule?.lines || []) {
      const invoice = state.invoices.find((item) => item.id === line.invoiceId)
      const block = approvalBlock(state, requestById(state, invoice?.requestId), 'mobilization')
      if (block) return block
    }
  }
  return ''
}

function PendingCard({ task }) {
  const store = useStore()
  const [comment, setComment] = useState('')
  const block = taskBlock(store.state, task)
  const request = taskRequest(store.state, task)
  if (task.type === 'verify') {
    const verification = store.state.verifications.find((item) => item.id === task.recordId)
    if (!verification) return null
    return (
      <VerificationCard
        verification={verification}
        user={currentUser(store.state)}
        assignee={personName(store.state, verification.assigneeId)}
        saveVerification={store.saveVerification}
      />
    )
  }
  return (
    <article className="card card-pad stack">
      <div className="card-head">
        <h2>{task.title}</h2>
        <a href={task.href}>Open</a>
      </div>
      {request ? <StepDocuments request={request} through={task.type === 'quotation' ? 'quotation' : task.type === 'increase' ? 'po_waybill' : task.type === 'schedule' ? 'mobilization' : 'request'} /> : null}
      <p>{task.detail}</p>
      {task.type === 'request' ? (
        <DecisionForm comment={comment} setComment={setComment} approveLabel="Approve" note={block} approveDisabled={Boolean(block)} onApprove={() => store.decideRequest(task.recordId, 'approve', comment)} onReturn={() => store.decideRequest(task.recordId, 'return', comment)} onReject={() => store.decideRequest(task.recordId, 'reject', comment)} />
      ) : null}
      {task.type === 'quotation' ? (
        <DecisionForm comment={comment} setComment={setComment} approveLabel="Approve and issue order" note={block || 'Approval issues the numbered purchase order.'} approveDisabled={Boolean(block)} onApprove={() => store.decideQuotation(task.recordId, 'approve', comment)} onReject={() => store.decideQuotation(task.recordId, 'reject', comment)} />
      ) : null}
      {task.type === 'schedule' ? (
        <DecisionForm comment={comment} setComment={setComment} approveLabel="Authorise" note={block || 'This records the payment. It does not send a bank transfer.'} approveDisabled={Boolean(block)} onApprove={() => store.decideSchedule(task.recordId, 'approve', comment)} onReject={() => store.decideSchedule(task.recordId, 'reject', comment)} />
      ) : null}
      {task.type === 'increase' ? (
        <DecisionForm comment={comment} setComment={setComment} approveLabel="Approve increase" note={block} approveDisabled={Boolean(block)} onApprove={() => store.decideIncrease(task.recordId, 'approve', comment)} onReject={() => store.decideIncrease(task.recordId, 'reject', comment)} />
      ) : null}
    </article>
  )
}

export function Done() {
  return <Desk tab="done" />
}

function DoneList() {
  const { state } = useStore()
  const user = currentUser(state)
  const rows = decidedItems(state, user)
  return rows.length ? (
    <section className="card card-pad">
      {rows.map((row) => (
        <a key={row.id} className="task" href={row.href}>
          <strong>{row.title}</strong>
          <span>{row.detail} · {formatWhen(row.at)}</span>
        </a>
      ))}
    </section>
  ) : <Empty title="No Decisions Yet" />
}

export function Notifications({ tab = '' }) {
  const { state, readNotifications, readNotification } = useStore()
  const user = currentUser(state)
  const notes = state.notifications.filter((item) => item.userId === user.id)
  const unread = notes.filter((item) => !item.read).length
  const openComments = menuComments(state, user).filter((comment) => !comment.resolved).length
  const flagged = flaggedNavCount(state, user)
  const active = tab === 'comments' || tab === 'flagged' ? tab : 'inbox'
  const tabs = [
    { id: 'inbox', href: '#/notifications', label: 'Notifications', count: unread },
    { id: 'comments', href: '#/notifications?tab=comments', label: 'Comments', count: openComments },
    { id: 'flagged', href: '#/notifications?tab=flagged', label: 'Flagged', count: flagged },
  ]
  return (
    <>
      <PageHead kicker="Inbox" title="Notifications" lead="Updates on requisitions, approvals and payments that involve you. Comments and flagged requests sit on their own tabs.">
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
      {active === 'comments' ? <Comments embedded /> : null}
      {active === 'flagged' ? <Flagged embedded /> : null}
      {active === 'inbox' ? (
        notes.length ? (
          <section className="card card-pad">
            {notes.map((item) => (
              <a key={item.id} className={`task ${item.read ? '' : 'unread-row'}`} href={item.href} onClick={() => readNotification(item.id)}>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </a>
            ))}
          </section>
        ) : <Empty title="No Notifications" />
      ) : null}
    </>
  )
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
