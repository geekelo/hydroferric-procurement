import logo from '../assets/logo.png'

export function LoadingScreen({ label = 'Loading', overlay = false }) {
  return (
    <div className={`loading-page ${overlay ? 'overlay' : ''}`} role="status" aria-live="polite" aria-busy="true">
      <div className="loading-logo">
        <img src={logo} alt="Hydroferric Limited" width="216" height="37" />
        <span className="loading-sheen" aria-hidden="true" />
      </div>
      <div className="loading-bar" aria-hidden="true">
        <span />
      </div>
      <p className="loading-label">{label}</p>
      <span className="loading-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  )
}
