import logo from '../assets/logo.png'
import { ROLE_TONE, roleLabel } from '../domain/constants.js'
import { deskOf, homeHash } from '../domain/desk.js'
import { useStore } from '../domain/store.jsx'
import { Badge } from '../components/ui.jsx'

const GROUPS = [
  ['approving', 'Approving'],
  ['department', 'Departments'],
  ['accounts', 'Accounts'],
  ['executive', 'Managing director'],
  ['admin', 'Administration'],
]

export function Login() {
  const { state, login, ready, busy, mode } = useStore()
  const groups = GROUPS.map(([desk, label]) => ({
    desk,
    label,
    users: state.users.filter((user) => user.active && deskOf(user) === desk),
  })).filter((group) => group.users.length)

  return (
    <div className="login">
      <section className="login-hero">
        <img src={logo} alt="Hydroferric Limited" />
        <h1>Requisition Processing</h1>
        <p>Raise a request, send it for approval, and follow it through to a recorded payment. Sign in to the desk for your role.</p>
        {mode === 'api' ? <p className="hint" style={{ color: '#c5d7e8' }}>Connected to the Rails API.</p> : null}
      </section>
      <section className="login-panel">
        <p className="kicker">Sign in</p>
        <h2>Choose Your Desk</h2>
        {!ready ? <p className="hint">Loading desks…</p> : null}
        {ready && state.flash?.tone === 'bad' ? <p className="hint">{state.flash.text}</p> : null}
        {groups.map((group) => (
          <div key={group.desk} className="login-group">
            <h3>{group.label}</h3>
            <div className="person-list">
              {group.users.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="person"
                  disabled={busy}
                  onClick={async () => {
                    const workspace = await login(user.id)
                    if (workspace === null) return
                    const signedIn = workspace?.users?.find((item) => item.id === user.id) || user
                    window.location.hash = homeHash(signedIn)
                  }}
                >
                  <span>
                    <strong>{user.name}</strong>
                    <small>{user.department}</small>
                  </span>
                  <Badge tone={ROLE_TONE[user.role]}>{roleLabel(user.role)}</Badge>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}
