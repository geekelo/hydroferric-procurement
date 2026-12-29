import { useState } from 'react'
import { REQUEST_STATUS, statusMeta } from '../domain/constants.js'
import { canArchiveFlagged, canFlag, canSeeFlagRequests, displayStatus, flaggedRequests, pendingFlagRequests, requestHasFlag } from '../domain/flags.js'
import { canSeeEditRequests, pendingEditRequests } from '../domain/edits.js'
import { currentUser, personName, projectById } from '../domain/selectors.js'
import { isDismissed } from '../domain/inbox.js'
import { useStore } from '../domain/store.jsx'
import { formatWhen } from '../lib/format.js'
import { FlagControl } from '../components/Documents.jsx'
import { Icon } from '../components/Icons.jsx'
import { Empty, InfoTip, PageHead, StatusBadge } from '../components/ui.jsx'

export function Flagged({ embedded = false }) {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const seeRequests = canSeeFlagRequests(user)
  const seeEdits = canSeeEditRequests(user)
  const [tab, setTab] = useState(seeRequests ? 'requests' : 'flagged')
  const flagged = flaggedRequests(state, user).filter((request) => !isDismissed(state, user, 'flagged', request.id))
  const archived = flaggedRequests(state, user, { archived: true }).filter((request) => !isDismissed(state, user, 'flagged', request.id))
  const rows = tab === 'archive' ? archived : flagged
  const requests = pendingFlagRequests(state, user).filter((item) => !isDismissed(state, user, 'flagged', `flagreq-${item.id}`))
  const edits = pendingEditRequests(state, user).filter((item) => !isDismissed(state, user, 'flagged', `editreq-${item.id}`))
  return (
    <>
      {embedded ? (
        <p className="hint"><InfoTip label="Flagged instructions">The creator or anyone assigned to a request can ask for a flag. After a request can no longer be edited, the creator sends an Edit Request. Only the MD and the site admin see those requests. A flag freezes approval, stages and new stages, and still allows uploads on a flagged stage. Request details stay locked. An approved Edit Request replaces the current details. The MD or the site admin can unflag. A flagged request moves to archive after 30 days, or sooner if the creator, the MD or the site admin archives it.</InfoTip></p>
      ) : (
        <PageHead kicker="Oversight" title="Flagged" info="The creator or anyone assigned to a request can ask for a flag. After a request can no longer be edited, the creator sends an Edit Request. Only the MD and the site admin see those requests. A flag freezes approval, stages and new stages, and still allows uploads on a flagged stage. Request details stay locked. An approved Edit Request replaces the current details. The MD or the site admin can unflag. A flagged request moves to archive after 30 days, or sooner if the creator, the MD or the site admin archives it." />
      )}
      <div className="cm-tabs" role="tablist" aria-label="Flagged requests">
        {seeRequests ? <button className={`cm-tab ${tab === 'requests' ? 'on' : ''}`} type="button" onClick={() => setTab('requests')}>Flag Requests ({requests.length})</button> : null}
        {seeEdits ? <button className={`cm-tab ${tab === 'edits' ? 'on' : ''}`} type="button" onClick={() => setTab('edits')}>Edit Requests ({edits.length})</button> : null}
        <button className={`cm-tab ${tab === 'flagged' ? 'on' : ''}`} type="button" onClick={() => setTab('flagged')}>Flagged ({flagged.length})</button>
        <button className={`cm-tab ${tab === 'archive' ? 'on' : ''}`} type="button" onClick={() => setTab('archive')}>Archive ({archived.length})</button>
      </div>
      {tab === 'edits' && seeEdits ? (
        edits.length ? (
          <div className="stack">
            {edits.map((item) => (
              <article key={item.id} className="card flag-request-row">
                <div>
                  <a className="link" href={`#/requests/${item.request.id}`}><Icon name="edit" size={14} /> {item.request.number}</a>
                  <strong>{personName(state, item.requestedBy)}</strong>
                  <span className="muted">{formatWhen(item.requestedAt)} · {item.proposed?.title || item.request.title}</span>
                  <p>{item.reason}</p>
                </div>
                <div className="btn-row">
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => store.dismissItem({
                    kind: 'flagged',
                    targetId: `editreq-${item.id}`,
                    title: `${item.request.number} edit request`,
                    detail: item.reason,
                    href: `#/requests/${item.request.id}`,
                    sourceAt: item.requestedAt,
                  })}>Dismiss</button>
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => store.ignoreEditRequest(item.request.id, item.id)}>Ignore</button>
                  <button className="btn btn-small btn-primary" type="button" onClick={() => store.approveEditRequest(item.request.id, item.id)}>Approve</button>
                </div>
              </article>
            ))}
          </div>
        ) : <Empty title="No Edit Requests" text="Edit Requests from creators appear here for the MD and the site admin." />
      ) : tab === 'requests' && seeRequests ? (
        requests.length ? (
          <div className="stack">
            {requests.map((item) => (
              <article key={item.id} className="card flag-request-row">
                <div>
                  <a className="link" href={`#/requests/${item.request.id}`}><Icon name="flag" size={14} /> {item.request.number}</a>
                  <strong>{personName(state, item.requestedBy)}</strong>
                  <span className="muted">{formatWhen(item.requestedAt)} · {item.request.title}</span>
                  <p>{item.reason}</p>
                </div>
                <div className="btn-row">
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => store.dismissItem({
                    kind: 'flagged',
                    targetId: `flagreq-${item.id}`,
                    title: `${item.request.number} flag request`,
                    detail: item.reason,
                    href: `#/requests/${item.request.id}`,
                    sourceAt: item.requestedAt,
                  })}>Dismiss</button>
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => store.ignoreFlagRequest(item.request.id, item.id)}>Ignore</button>
                  <FlagControl
                    flagged={false}
                    onFlag={(note) => store.flagRecord({
                      requestId: item.request.id,
                      target: item.target || 'request',
                      stepId: item.stepId,
                      documentId: item.documentId,
                      note,
                    })}
                  />
                </div>
              </article>
            ))}
          </div>
        ) : <Empty title="No Flag Requests" text="Flag requests from creators and assigned officers appear here for the MD and the site admin." />
      ) : rows.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Request</th>
                <th>Creator</th>
                <th>Project</th>
                <th>Status</th>
                <th>Flagged</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((request) => (
                <tr key={request.id}>
                  <td data-label="Request">
                    <a className="link" href={`#/requests/${request.id}`}>
                      <Icon name="flag" size={14} /> {request.number}
                    </a>
                    <span className="muted">{request.title}</span>
                  </td>
                  <td data-label="Creator">{personName(state, request.requesterId)}</td>
                  <td data-label="Project">{projectById(state, request.projectId)?.name}</td>
                  <td data-label="Status"><StatusBadge map={REQUEST_STATUS} status={displayStatus(state, request)} /></td>
                  <td data-label="Flagged">{formatWhen(request.flaggedAt || request.archivedAt)}</td>
                  <td data-label="Archive">
                    {tab === 'flagged' || tab === 'archive' ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => store.dismissItem({
                        kind: 'flagged',
                        targetId: request.id,
                        title: `${request.number} flagged`,
                        detail: request.title,
                        href: `#/requests/${request.id}`,
                        sourceAt: request.flaggedAt || request.archivedAt,
                      })}>Dismiss</button>
                    ) : null}
                    {tab === 'flagged' && canFlag(user) && request.flagged ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => store.unflagRecord({ requestId: request.id, target: 'request' })}>Unflag</button>
                    ) : null}
                    {tab === 'flagged' && requestHasFlag(state, request) && canArchiveFlagged(user, request) ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => store.archiveFlaggedRequest(request.id)}>Move to archive</button>
                    ) : request.archived ? <span className="muted">{statusMeta(REQUEST_STATUS, 'archived').label}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title={tab === 'archive' ? 'No Archived Flags' : 'Nothing Flagged'} text={tab === 'archive' ? 'Archived flagged requests appear here.' : 'Flagged requests, stages and documents appear here for the creator and the reviewer.'} />}
    </>
  )
}
