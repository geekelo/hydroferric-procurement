import { useState } from 'react'
import { DEPARTMENTS } from '../domain/constants.js'
import { navFor } from '../domain/desk.js'
import { hasPrivilege } from '../domain/privileges.js'
import { Icon } from '../components/Icons.jsx'
import { currentUser, personName, projectFigures, visibleProjects } from '../domain/selectors.js'
import { canSeeProject } from '../domain/visibility.js'
import { useStore } from '../domain/store.jsx'
import { RequestList } from '../components/Documents.jsx'
import { VerificationCard } from '../components/Verification.jsx'
import { Empty, Field, PageHead } from '../components/ui.jsx'

export function Projects() {
  const { state } = useStore()
  const user = currentUser(state)
  const projects = visibleProjects(state, user)
  return (
    <>
      <PageHead kicker={user.role === 'finance' ? 'Accounts' : user.department} title="Projects" lead={['admin', 'finance', 'management'].includes(user.role) ? 'Each project lists the requisitions raised against it.' : 'Projects you created, and projects where you raised a request.'}>
        {user.role === 'admin' ? <a className="btn btn-ghost" href="#/projects/new">New project</a> : null}
      </PageHead>
      <div className="stack">
        {projects.length ? projects.map((project) => {
          const figures = projectFigures(state, project.id)
          const committed = figures.budget ? Math.min(100, (figures.committed / figures.budget) * 100) : 0
          const actual = figures.budget ? Math.min(100, (figures.actual / figures.budget) * 100) : 0
          return (
            <a key={project.id} className="card card-pad budget-row" href={`#/projects/${project.id}`}>
              <div>
                <strong>{project.code} · {project.name}</strong>
                <span>{personName(state, project.ownerId)} · {project.site} · {project.paymentHold ? 'Payment hold on' : 'No payment hold'}</span>
              </div>
              <div className="bar" aria-hidden="true"><b style={{ width: `${committed}%` }} /><i style={{ width: `${actual}%` }} /></div>
            </a>
          )
        }) : <Empty title="No projects yet" text="Create a project before raising a request." />}
      </div>
    </>
  )
}

export function ProjectForm({ id }) {
  const { state, saveProject } = useStore()
  const user = currentUser(state)
  const existing = state.projects.find((project) => project.id === id)
  const [form, setForm] = useState(() => existing || {
    name: '', code: '', department: 'Projects', ownerId: user.id, budget: '', site: '', paymentHold: true, status: 'active', description: '', startDate: '', endDate: '', milestones: [{ name: '', dueDate: '', status: 'pending', verificationRequired: true }],
  })
  if (user.role !== 'admin') return <Empty title="Projects are maintained by an administrator" />
  if (id && !existing) return <Empty title="Project not found" />
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })
  return (
    <>
      <PageHead kicker="04 / Delivery" title={existing ? existing.name : 'New Project'} />
      <form className="card card-pad stack" onSubmit={(event) => { event.preventDefault(); saveProject({ ...form, id: existing?.id, budget: Number(form.budget) }) }}>
        <div className="form-grid">
          <Field label="Name" className="span-2"><input value={form.name} onChange={set('name')} required /></Field>
          <Field label="Code"><input value={form.code} onChange={set('code')} required /></Field>
          <Field label="Approved cost"><input type="number" min="1" value={form.budget} onChange={set('budget')} required /></Field>
          <Field label="Department">
            <select value={form.department} onChange={set('department')}>{DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}</select>
          </Field>
          <Field label="Owner">
            <select value={form.ownerId} onChange={set('ownerId')}>{state.users.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          </Field>
          <Field label="Site" className="span-2"><input value={form.site} onChange={set('site')} /></Field>
          <Field label="Description" className="span-2"><textarea rows={2} value={form.description} onChange={set('description')} /></Field>
          <label className="check span-2"><input type="checkbox" checked={Boolean(form.paymentHold)} onChange={set('paymentHold')} /> Hold payment until delivery or milestone verification is approved</label>
        </div>
        <h2>Milestones</h2>
        {form.milestones.map((milestone, index) => (
          <div className="line-edit" key={milestone.id || index}>
            <input aria-label="Milestone" placeholder="Milestone" value={milestone.name} onChange={(event) => {
              const milestones = form.milestones.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item)
              setForm({ ...form, milestones })
            }} />
            <input aria-label="Due" type="date" value={milestone.dueDate} onChange={(event) => {
              const milestones = form.milestones.map((item, itemIndex) => itemIndex === index ? { ...item, dueDate: event.target.value } : item)
              setForm({ ...form, milestones })
            }} />
            <label className="check"><input type="checkbox" checked={Boolean(milestone.verificationRequired)} onChange={(event) => {
              const milestones = form.milestones.map((item, itemIndex) => itemIndex === index ? { ...item, verificationRequired: event.target.checked } : item)
              setForm({ ...form, milestones })
            }} /> Verify</label>
          </div>
        ))}
        <button className="btn btn-ghost btn-small" type="button" onClick={() => setForm({ ...form, milestones: [...form.milestones, { name: '', dueDate: '', status: 'pending', verificationRequired: true }] })}>Add milestone</button>
        <button className="btn btn-primary" type="submit">Save project</button>
      </form>
    </>
  )
}

export function ProjectDetail({ id, verificationId, requestId = '' }) {
  const { state, saveVerification } = useStore()
  const user = currentUser(state)
  const project = state.projects.find((item) => item.id === id)
  if (!project) return <Empty title="Project not found" />
  if (!canSeeProject(state, user, project)) return <Empty title="This project is not on your desk" />
  const verifications = state.verifications.filter((item) => item.projectId === id)
  const namedVerification = verifications.find((item) => item.id === verificationId)
  const focus = namedVerification || verifications.find((item) => item.status === 'assigned')
  return (
    <>
      <PageHead kicker={project.department} title={project.name} lead={project.description}>
        {user.role === 'admin' ? <a className="btn btn-ghost" href={`#/projects/${project.id}/edit`}>Edit</a> : null}
      </PageHead>
      <nav className="phone-tabs" aria-label="Project sections">
        <span className="on"><Icon name="file" size={16} /> Requests</span>
        {navFor(user).filter((item) => item.href === '#/reports').map((item) => (
          <a key={item.href} href={item.href}><Icon name={item.icon} size={16} /> {item.label}</a>
        ))}
      </nav>
      <RequestList key={requestId || namedVerification?.requestId || 'list'} project={project} openRequestId={requestId || namedVerification?.requestId || ''} />
      {hasPrivilege(user, 'act_create_request') ? <a className="fab" href={`#/requests/new?project=${project.id}`} aria-label="New request"><Icon name="plus" size={22} /></a> : null}
      {focus?.status === 'assigned' ? <VerificationCard verification={focus} user={user} assignee={personName(state, focus.assigneeId)} saveVerification={saveVerification} /> : null}
    </>
  )
}
