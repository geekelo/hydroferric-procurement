import { useState } from 'react'
import { DEPARTMENTS, URGENCIES } from '../domain/constants.js'
import { canManageRequest, requestOfficerId } from '../domain/desk.js'
import { canDirectlyEditRequest, canRequestEdit } from '../domain/edits.js'
import { requestIsClosed } from '../domain/flags.js'
import { currentUser, requestById } from '../domain/selectors.js'
import { requestableProjects } from '../domain/visibility.js'
import { uncategorizedProject } from '../domain/projects.js'
import { useStore } from '../domain/store.jsx'
import { Empty, Field, FilesField, Notice, PageHead } from '../components/ui.jsx'

export function RequestForm({ id, projectId: preferredProject = '', mode = 'edit' }) {
  const store = useStore()
  const { state, saveRequest, submitRequest, requestEdit } = store
  const user = currentUser(state)
  const existing = id ? requestById(state, id) : null
  const editingRequest = mode === 'edit-request'
  const [title, setTitle] = useState(existing?.title || '')
  const [department, setDepartment] = useState(existing?.department || user.department)
  const projects = requestableProjects(state, user)
  const fallbackProject = uncategorizedProject(state)?.id || projects[0]?.id || ''
  const [projectId, setProjectId] = useState(existing?.projectId || preferredProject || fallbackProject)
  const [urgency, setUrgency] = useState(existing?.urgency || 'normal')
  const [vessel, setVessel] = useState(existing?.vessel || '')
  const [justification, setJustification] = useState(existing?.justification || '')
  const [oicId, setOicId] = useState(existing ? requestOfficerId(existing) : user.id)
  const [attachments, setAttachments] = useState(existing?.attachments || [])
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const officers = [...(state.users || [])]
    .filter((person) => person.active !== false)
    .sort((a, b) => a.name.localeCompare(b.name))

  if (id && !existing) return <Empty title="Request Not Found" text="It may have been removed with a backup restore." />
  if (existing && requestIsClosed(existing)) {
    return <Empty title="Edit Status Is Closed" text="This request is closed and cannot be reopened or edited." action={<a className="btn btn-primary" href={`#/requests/${id}`}>Open request</a>} />
  }
  if (existing && editingRequest && !canRequestEdit(state, user, existing)) {
    return <Empty title="This Request Can Still Be Edited Directly" action={<a className="btn btn-primary" href={`#/requests/${id}/edit`}>Edit request</a>} />
  }
  if (existing && !editingRequest && !canDirectlyEditRequest(state, user, existing)) {
    return <Empty title="This Request Can No Longer Be Edited" text="Send an Edit Request. The MD and the site admin can approve it, and the new details then replace the current ones." action={<a className="btn btn-primary" href={`#/requests/${id}/edit-request`}>Edit Request</a>} />
  }
  if (existing && !canManageRequest(user, existing)) {
    return <Empty title="Only the OIC Can Edit This Request" text="You can open the request and follow its progress." action={<a className="btn btn-primary" href={`#/requests/${id}`}>Open request</a>} />
  }
  if (!existing && !projects.length) {
    return <Empty title="No Project Is Available" text="Create a project, or wait for Uncategorized Requests to be ready." action={<a className="btn btn-primary" href="#/projects/new">New project</a>} />
  }

  function payload() {
    return {
      id: existing?.id,
      title,
      department,
      projectId,
      urgency,
      vessel,
      justification,
      oicId,
      items: existing?.items || [],
      attachments,
    }
  }

  function problem(body) {
    if (body.title.trim().length < 3) return 'Give the request a title of at least 3 characters.'
    if (!body.projectId) return 'Allocate the request to a project.'
    if (!body.oicId) return 'Choose the OIC for this request.'
    if (body.justification.trim().length < 8) return 'Add a justification of at least 8 characters.'
    if (editingRequest && reason.trim().length < 3) return 'Give a reason for this Edit Request.'
    return ''
  }

  function save(andSubmit) {
    const body = payload()
    const message = problem(body)
    setError(message)
    if (message) return
    if (editingRequest) {
      requestEdit({ requestId: existing.id, request: body, reason: reason.trim() })
      return
    }
    saveRequest(body)
    if (andSubmit && existing) submitRequest(existing.id)
  }

  const lead = editingRequest
    ? 'Propose the new details. The MD and the site admin see this Edit Request. If they approve it, the new details replace the current ones.'
    : existing?.status === 'returned'
      ? 'Update the request from the comments, then resubmit. The approval chain starts again.'
      : 'Save the request, then add the initiating documents and submit it for approval.'

  return (
    <>
      <PageHead
        kicker="02 / Procurement"
        title={editingRequest ? `Edit Request · ${existing.number}` : existing ? `Edit ${existing.number}` : 'New Request'}
        lead={lead}
      />
      <form className="card card-pad stack" onSubmit={(event) => { event.preventDefault(); save(false) }}>
        <div className="form-grid">
          <Field label="Title" className="span-2">
            <input value={title} onChange={(event) => setTitle(event.target.value)} required />
          </Field>
          <Field label="Department">
            <select value={department} onChange={(event) => setDepartment(event.target.value)}>
              {DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Project">
            <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}
            </select>
          </Field>
          <Field label="Urgency">
            <select value={urgency} onChange={(event) => setUrgency(event.target.value)}>
              {URGENCIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </Field>
          <Field label="OIC" hint="The officer in charge. You can choose yourself. Only the OIC can edit this request and assign a reviewer.">
            <select value={oicId} onChange={(event) => setOicId(event.target.value)} required>
              {officers.map((person) => (
                <option key={person.id} value={person.id}>{person.name}{person.id === user.id ? ' (you)' : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Vessel where used" hint="Optional. The name of the vessel or unit the items are for."><input value={vessel} onChange={(event) => setVessel(event.target.value)} placeholder="e.g. Kaduna clarifier 2" /></Field>
          <Field label="Justification" className="span-2">
            <textarea rows={3} value={justification} onChange={(event) => setJustification(event.target.value)} required />
          </Field>
          <div className="span-2">
            <FilesField label="Description Documents" files={attachments} onChange={setAttachments} />
            <small className="hint">Optional. These files sit with the description and give insight on the request. They do not need acceptance or approval.</small>
          </div>
          {editingRequest ? (
            <Field label="Reason for this Edit Request" className="span-2">
              <textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} required minLength={3} placeholder="Why these details need to change" />
            </Field>
          ) : null}
        </div>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <div className="btn-row">
          <button className="btn btn-primary" type="submit">{editingRequest ? 'Send Edit Request' : 'Save'}</button>
          {existing && !editingRequest ? <button className="btn btn-ghost" type="button" onClick={() => save(true)}>Save and submit</button> : null}
        </div>
      </form>
    </>
  )
}
