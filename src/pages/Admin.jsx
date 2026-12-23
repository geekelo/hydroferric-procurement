import { useMemo, useState } from 'react'
import { DEPARTMENTS, ROLES, roleLabel } from '../domain/constants.js'
import {
  effectivePrivileges,
  hasPrivilege,
  privilegesByGroup,
  privilegeOverrides,
  rolePrivilegeDefaults,
} from '../domain/privileges.js'
import { currentUser } from '../domain/selectors.js'
import { useStore } from '../domain/store.jsx'
import { paymentLevels, quotationLevels, requestLevels } from '../domain/workflow.js'
import { money } from '../lib/format.js'
import { downloadJson } from '../lib/export.js'
import { Badge, Empty, Field, InfoTip, Modal, PageHead } from '../components/ui.jsx'

export function Admin() {
  const { state } = useStore()
  const user = currentUser(state)
  const [tab, setTab] = useState('people')
  if (!hasPrivilege(user, 'act_manage_users')) {
    return <Empty title="Administration Is Limited to Administrators" />
  }
  return (
    <>
      <PageHead kicker="Administration" title="Users and Roles" info="Add an officer, choose their role, and set what they can see and which actions they may take." />
      <div className="tabs">
        {[['people', 'People'], ['policy', 'Approval Policy'], ['backup', 'Backup']].map(([id, label]) => (
          <button key={id} type="button" className={`tab ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'people' ? <People /> : null}
      {tab === 'policy' ? <Policy /> : null}
      {tab === 'backup' ? <Backup /> : null}
    </>
  )
}

function People() {
  const { state, saveUser } = useStore()
  const [editing, setEditing] = useState(null)
  return (
    <>
      <div className="head-actions" style={{ marginBottom: 12 }}>
        <button className="btn btn-primary" type="button" onClick={() => setEditing({ name: '', email: '', role: 'requester', department: 'Projects', title: '', active: true, privileges: {} })}>Add Person</button>
      </div>
      <div className="table-wrap card">
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Privileges</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {state.users.map((person) => {
              const custom = Object.keys(privilegeOverrides(person.role, effectivePrivileges(person))).length
              return (
                <tr key={person.id}>
                  <td data-label="Name"><strong>{person.name}</strong><span className="muted">{person.email}</span></td>
                  <td data-label="Role"><Badge tone="purple">{roleLabel(person.role)}</Badge></td>
                  <td data-label="Department">{person.department}</td>
                  <td data-label="Privileges">{custom ? <Badge tone="teal">{custom} custom</Badge> : <span className="muted">Role default</span>}</td>
                  <td data-label="Status">{person.active ? 'Active' : 'Inactive'}</td>
                  <td><button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(person)}>Edit</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {editing ? <PersonModal person={editing} onClose={() => setEditing(null)} onSave={(payload) => { saveUser(payload); setEditing(null) }} /> : null}
    </>
  )
}

function PersonModal({ person, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    ...person,
    password: '',
    privileges: effectivePrivileges(person),
  }))
  const groups = useMemo(() => privilegesByGroup(), [])
  const defaults = rolePrivilegeDefaults(form.role)
  const customCount = Object.keys(privilegeOverrides(form.role, form.privileges)).length
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })

  function setRole(role) {
    setForm({ ...form, role, privileges: rolePrivilegeDefaults(role) })
  }

  function togglePrivilege(id) {
    setForm({
      ...form,
      privileges: { ...form.privileges, [id]: !form.privileges[id] },
    })
  }

  function resetPrivileges() {
    setForm({ ...form, privileges: rolePrivilegeDefaults(form.role) })
  }

  return (
    <Modal title={person.id ? person.name : 'New Person'} onClose={onClose} wide>
      <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        onSave({ ...form, active: form.active !== false, privileges: form.privileges })
      }}>
        <div className="form-grid">
          {!person.id ? <Field label="Name"><input value={form.name} onChange={set('name')} required /></Field> : null}
          {!person.id ? <Field label="Email"><input type="email" value={form.email} onChange={set('email')} required /></Field> : null}
          <Field label={person.id ? 'New Password' : 'Password'} hint={person.id ? 'Leave blank to keep the current password.' : 'At least 8 characters.'}>
            <input type="password" value={form.password || ''} onChange={set('password')} required={!person.id} minLength={person.id && !form.password ? undefined : 8} autoComplete="new-password" />
          </Field>
          <Field label="Title"><input value={form.title || ''} onChange={set('title')} /></Field>
          <Field label="Role">
            <select value={form.role} onChange={(event) => setRole(event.target.value)}>
              {ROLES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}
            </select>
          </Field>
          <Field label="Department">
            <select value={form.department} onChange={set('department')}>{DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}</select>
          </Field>
        </div>
        {person.id ? <label className="check"><input type="checkbox" checked={form.active !== false} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Active</label> : null}

        <section className="priv-panel">
          <div className="card-head">
            <div>
              <h3>Privileges <InfoTip label="Privilege instructions">Role defaults for {roleLabel(form.role)}. Turn items off to limit this person, or on to grant more than the role usually allows.</InfoTip></h3>
            </div>
            <button className="btn btn-ghost btn-small" type="button" onClick={resetPrivileges} disabled={!customCount}>
              Reset to Role Default
            </button>
          </div>
          {customCount ? <p className="hint">{customCount} privilege{customCount === 1 ? '' : 's'} differ from the role default.</p> : null}
          <div className="priv-grid">
            <PrivilegeGroup
              title="What They Can See"
              items={groups.see}
              values={form.privileges}
              defaults={defaults}
              onToggle={togglePrivilege}
            />
            <PrivilegeGroup
              title="Actions They Can Take"
              items={groups.act}
              values={form.privileges}
              defaults={defaults}
              onToggle={togglePrivilege}
            />
          </div>
        </section>

        <div className="btn-row">
          <button className="btn btn-primary" type="submit">Save</button>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  )
}

function PrivilegeGroup({ title, items, values, defaults, onToggle }) {
  return (
    <div className="priv-group">
      <h4>{title}</h4>
      <ul className="priv-list">
        {items.map((item) => {
          const on = Boolean(values[item.id])
          const differs = on !== Boolean(defaults[item.id])
          return (
            <li key={item.id} className={differs ? 'custom' : ''}>
              <label className="priv-item">
                <input type="checkbox" checked={on} onChange={() => onToggle(item.id)} />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
                {differs ? <Badge tone={on ? 'good' : 'warn'}>{on ? 'Granted' : 'Blocked'}</Badge> : null}
              </label>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Policy() {
  const { state, savePolicy } = useStore()
  const [policy, setPolicy] = useState(state.policy)
  const [sample, setSample] = useState(2400000)
  const set = (key) => (event) => setPolicy({ ...policy, [key]: event.target.value })
  const levels = requestLevels(Number(sample) || 0, { ...policy, singleLevelBelow: Number(policy.singleLevelBelow), bandStandard: Number(policy.bandStandard), bandElevated: Number(policy.bandElevated) })
  const quotes = quotationLevels(Number(sample) || 0, { ...policy, quotationManagementAbove: Number(policy.quotationManagementAbove), quotationApproverId: policy.quotationApproverId })
  const pays = paymentLevels(Number(sample) || 0, { ...policy, paymentManagementAbove: Number(policy.paymentManagementAbove) })
  return (
    <form className="card card-pad stack" onSubmit={(event) => { event.preventDefault(); savePolicy(policy) }}>
      <p className="hint"><InfoTip label="Approval ceiling instructions">A request at or under the first ceiling can skip review. The next ceiling adds finance. Above that, management joins the chain. An officer who already approved an earlier level cannot approve the next one.</InfoTip></p>
      <div className="form-grid">
        <Field label="Single Approver Up To"><input type="number" min="0" value={policy.singleLevelBelow} onChange={set('singleLevelBelow')} /></Field>
        <Field label="Reviewer and Approver Up To"><input type="number" min="0" value={policy.bandStandard} onChange={set('bandStandard')} /></Field>
        <Field label="Finance Joins Up To"><input type="number" min="0" value={policy.bandElevated} onChange={set('bandElevated')} /></Field>
        <Field label="Quotation Needs Management Above"><input type="number" min="0" value={policy.quotationManagementAbove} onChange={set('quotationManagementAbove')} /></Field>
        <Field label="Payment Needs Management Above"><input type="number" min="0" value={policy.paymentManagementAbove} onChange={set('paymentManagementAbove')} /></Field>
        <Field label="Invoice Variance Allowed (NGN)"><input type="number" min="0" value={policy.varianceTolerance} onChange={set('varianceTolerance')} /></Field>
        <Field label="Designated Quotation Approver" className="span-2">
          <select value={policy.quotationApproverId} onChange={set('quotationApproverId')}>
            {state.users.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} · {roleLabel(item.role)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Preview an Amount">
        <input type="number" min="0" value={sample} onChange={(event) => setSample(event.target.value)} />
      </Field>
      <p>{money(sample)} request: {levels.map(roleLabel).join(' → ')}</p>
      <p>Quotation: {quotes.map((level) => roleLabel(level.role)).join(' → ')}</p>
      <p>Payment schedule: {pays.map((level) => roleLabel(level.role)).join(' → ')}</p>
      <button className="btn btn-primary" type="submit">Save Policy</button>
    </form>
  )
}

function Backup() {
  const { state, restore, resetDemo } = useStore()
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="card card-pad stack">
      <p>Download the workspace, or restore a file exported from this desk. Restoring replaces requests, payments and people.</p>
      <div className="btn-row">
        <button className="btn btn-primary" type="button" onClick={() => {
          const { flash, ...rest } = state
          void flash
          downloadJson(`hydroferric-backup-${new Date().toISOString().slice(0, 10)}.json`, rest)
        }}>Download Backup</button>
        <label className="btn btn-ghost">
          Restore Backup
          <input className="sr" type="file" accept="application/json" onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file) return
            const reader = new FileReader()
            reader.onload = () => {
              try { restore(JSON.parse(String(reader.result))) } catch { restore(null) }
            }
            reader.readAsText(file)
          }} />
        </label>
        <button className="btn btn-danger" type="button" onClick={() => setConfirm(true)}>Clear Workspace Data</button>
      </div>
      {confirm ? (
        <Modal title="Clear Workspace Data" onClose={() => setConfirm(false)}>
          <p>This removes projects, requests, comments, suppliers, quotations, orders, invoices and payments. Officer accounts stay in place.</p>
          <div className="btn-row">
            <button className="btn btn-danger" type="button" onClick={() => { resetDemo(); setConfirm(false) }}>Clear</button>
            <button className="btn btn-ghost" type="button" onClick={() => setConfirm(false)}>Keep Current Data</button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
