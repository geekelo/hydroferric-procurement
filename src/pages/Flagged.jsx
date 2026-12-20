import { useState } from 'react'
import { REQUEST_STATUS, statusMeta } from '../domain/constants.js'
import { canArchiveFlagged, displayStatus, flaggedRequests, requestHasFlag } from '../domain/flags.js'
import { currentUser, personName, projectById } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { formatWhen } from '../lib/format.js'
import { Icon } from '../components/Icons.jsx'
import { Empty, PageHead, StatusBadge } from '../components/ui.jsx'

export function Flagged() {
  const store = useStore()
  const { state } = store
  const user = currentUser(state)
  const [tab, setTab] = useState('flagged')
  const rows = flaggedRequests(state, user, { archived: tab === 'archive' })
  return (
    <>
      <PageHead kicker="Oversight" title="Flagged" lead="The MD and the site admin can flag a request, a stage or a document. Actions stay locked until the flag is cleared. A flagged request moves to archive after 30 days, or sooner if the creator, the MD or the site admin archives it." />
      <div className="cm-tabs" role="tablist" aria-label="Flagged requests">
        <button className={`cm-tab ${tab === 'flagged' ? 'on' : ''}`} type="button" onClick={() => setTab('flagged')}>Flagged</button>
        <button className={`cm-tab ${tab === 'archive' ? 'on' : ''}`} type="button" onClick={() => setTab('archive')}>Archive</button>
      </div>
      {rows.length ? (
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
                    {tab === 'flagged' && requestHasFlag(state, request) && canArchiveFlagged(user, request) ? (
                      <button className="btn btn-small btn-ghost" type="button" onClick={() => store.archiveFlaggedRequest(request.id)}>Move to archive</button>
                    ) : request.archived ? <span className="muted">{statusMeta(REQUEST_STATUS, 'archived').label}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title={tab === 'archive' ? 'No archived flags' : 'Nothing flagged'} text={tab === 'archive' ? 'Archived flagged requests appear here.' : 'Flagged requests, stages and documents appear here for the creator and the reviewer.'} />}
    </>
  )
}
