import { useState } from 'react'
import { DEPARTMENTS, UNITS, URGENCIES } from '../domain/constants.js'
import { canManageRequest, requestOfficerId } from '../domain/desk.js'
import { canDirectlyEditRequest, canRequestEdit } from '../domain/edits.js'
import { requestIsClosed } from '../domain/flags.js'
import { currentUser, requestById } from '../domain/selectors.js'
import { requestableProjects } from '../domain/visibility.js'
import { uncategorizedProject } from '../domain/projects.js'
import { useStore } from '../domain/store.jsx'
import { requestTotal } from '../domain/workflow.js'
import { money } from '../lib/format.js'
import { Empty, Field, FilesField, Notice, PageHead } from '../components/ui.jsx'

const emptyLine = (id) => ({ id, description: '', qty: 1, unit: 'pcs', unitCost: '' })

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
  const [items, setItems] = useState(existing?.items?.map((item) => ({ ...item, unitCost: item.unitCost })) || [emptyLine('line-1')])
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

  const preview = {
    items: items.map((item) => ({ ...item, qty: Number(item.qty) || 0, unitCost: Number(item.unitCost) || 0 })),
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
      items: items.map((item) => ({ ...item, qty: Number(item.qty), unitCost: Number(item.unitCost) })),
      attachments,
    }
  }

  function problem(body) {
    if (body.title.trim().length < 3) return 'Give the request a title of at least 3 characters.'
    if (!body.projectId) return 'Allocate the request to a project.'
    if (!body.oicId) return 'Choose the OIC for this request.'
    if (body.justification.trim().length < 8) return 'Add a justification of at least 8 characters.'
    if (!body.items.length) return 'Add at least one line.'
    if (body.items.some((item) => String(item.description || '').trim().length < 2 || !(item.qty > 0) || Number.isNaN(item.unitCost) || item.unitCost < 0)) {
      return 'Each line needs a description, a quantity and a cost.'
    }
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

  function updateItem(itemId, patch) {
    setItems((current) => current.map((item) => (item.id === itemId ? { ...item, ...patch } : item)))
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
        <div className="card-head"><h2>Lines</h2><span className="num">{money(requestTotal(preview))}</span></div>
        {items.map((item) => (
          <div className="line-edit" key={item.id}>
            <input aria-label="Description" placeholder="Description" value={item.description} onChange={(event) => updateItem(item.id, { description: event.target.value })} />
            <input aria-label="Quantity" type="number" min="0" step="1" value={item.qty} onChange={(event) => updateItem(item.id, { qty: event.target.value })} />
            <select aria-label="Unit" value={item.unit} onChange={(event) => updateItem(item.id, { unit: event.target.value })}>
              {UNITS.map((unit) => <option key={unit}>{unit}</option>)}
            </select>
            <input aria-label="Estimated unit cost" type="number" min="0" step="1" placeholder="Unit cost" value={item.unitCost} onChange={(event) => updateItem(item.id, { unitCost: event.target.value })} />
            <button className="btn btn-ghost btn-small" type="button" onClick={() => setItems((current) => current.filter((line) => line.id !== item.id))} disabled={items.length === 1}>Remove</button>
          </div>
        ))}
        <button className="btn btn-ghost btn-small" type="button" onClick={() => setItems((current) => [...current, emptyLine(`line-${current.length + 1}-${Date.now()}`)])}>Add line</button>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <div className="btn-row">
          <button className="btn btn-primary" type="submit">{editingRequest ? 'Send Edit Request' : 'Save'}</button>
          {existing && !editingRequest ? <button className="btn btn-ghost" type="button" onClick={() => save(true)}>Save and submit</button> : null}
        </div>
      </form>
    </>
  )
}
