import { useState } from 'react'
import logo from '../assets/logo.png'
import { homeHash } from '../domain/desk.js'
import { useStore } from '../domain/store.jsx'
import { Icon } from '../components/Icons.jsx'
import { Field } from '../components/ui.jsx'

export function Login() {
  const { state, login, ready, busy, mode } = useStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  async function onSubmit(event) {
    event.preventDefault()
    const workspace = await login(email, password)
    if (!workspace) return
    const signedIn = workspace.users?.find((item) => item.id === workspace.sessionUserId)
    if (signedIn) window.location.hash = homeHash(signedIn)
  }

  return (
    <div className="login">
      <section className="login-hero">
        <img src={logo} alt="Hydroferric Limited" />
        <h1>Requisition Processing</h1>
        <p>Raise a request, send it for approval, and follow it through to a recorded payment. Sign in with your work email and password.</p>
        {mode === 'api' ? <p className="hint" style={{ color: '#c5d7e8' }}>Connected to the Rails API.</p> : null}
      </section>
      <section className="login-panel">
        <p className="kicker">Sign In</p>
        <h2>Officer Sign In</h2>
        <p className="lead">Use the email address on your Hydroferric account.</p>
        {!ready ? <p className="hint">Checking the session…</p> : null}
        {ready && state.flash?.tone === 'bad' ? <p className="hint login-error">{state.flash.text}</p> : null}
        <form className="login-form" onSubmit={onSubmit}>
          <Field label="Email">
            <input
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={!ready || busy}
            />
          </Field>
          <Field label="Password">
            <div className="password-field">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={!ready || busy}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                onMouseDown={(event) => event.preventDefault()}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                aria-controls="login-password"
                disabled={!ready || busy}
              >
                <Icon name={showPassword ? 'eyeoff' : 'eye'} size={18} />
              </button>
            </div>
          </Field>
          <button className="btn btn-primary" type="submit" disabled={!ready || busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </div>
  )
}
