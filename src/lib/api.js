const TOKEN_KEY = 'hydroferric.api.token'
let memoryToken = ''

export function apiBase() {
  const value = import.meta.env.VITE_API_URL
  return typeof value === 'string' ? value.replace(/\/$/, '') : ''
}

export function apiEnabled() {
  return Boolean(apiBase())
}

export function getToken() {
  if (memoryToken) return memoryToken
  try {
    memoryToken = localStorage.getItem(TOKEN_KEY) || ''
    return memoryToken
  } catch {
    return memoryToken
  }
}

export function setToken(token) {
  memoryToken = token || ''
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* Browser storage may be blocked. */
  }
}

async function request(path, { method = 'GET', body, token = getToken(), timeoutMs = 45000 } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (error) {
    const base = apiBase() || '(no VITE_API_URL)'
    if (error?.name === 'AbortError') {
      throw new Error(`The API timed out (${base}). The Fly machine may be stopped or unhealthy.`)
    }
    throw new Error(`The Rails API is not reachable at ${base}.`)
  } finally {
    window.clearTimeout(timer)
  }

  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!response.ok) {
    if (response.status === 401) setToken('')
    const error = new Error(data?.error || `API request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return data
}

export const api = {
  desks: () => request('/api/v1/desks', { token: '' }),
  login: (email, password) => request('/api/v1/session', { method: 'POST', body: { email, password }, token: '' }),
  logout: () => request('/api/v1/session', { method: 'DELETE' }),
  workspace: () => request('/api/v1/workspace'),
  command: (command) => request('/api/v1/commands', { method: 'POST', body: { command } }),
  restore: (workspace) => request('/api/v1/workspace', { method: 'PUT', body: { workspace } }),
  resetDemo: () => request('/api/v1/workspace/reset', { method: 'POST' }),
}
