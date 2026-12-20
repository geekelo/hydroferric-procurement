import { api, apiBase, getToken } from './api.js'

const CHANNEL = JSON.stringify({ channel: 'WorkspaceChannel' })

function cableUrl(ticket) {
  const base = apiBase().replace(/^http/, 'ws')
  return `${base}/cable?ticket=${encodeURIComponent(ticket)}`
}

export function connectWorkspaceLive(onChange) {
  let closed = false
  let socket = null
  let retry = 0
  let timer = 0

  const schedule = () => {
    if (closed) return
    const wait = Math.min(8000, 600 * (2 ** retry))
    retry += 1
    timer = window.setTimeout(() => { void open() }, wait)
  }

  const open = async () => {
    if (closed || !getToken()) return
    try {
      const data = await api.cableTicket()
      if (closed || !data?.ticket) return
      socket = new WebSocket(cableUrl(data.ticket))
      socket.addEventListener('message', (event) => {
        let payload = null
        try {
          payload = JSON.parse(event.data)
        } catch {
          return
        }
        if (payload.type === 'welcome') {
          socket.send(JSON.stringify({ command: 'subscribe', identifier: CHANNEL }))
          return
        }
        if (payload.type === 'confirm_subscription') {
          retry = 0
          return
        }
        if (payload.message?.type === 'workspace') onChange()
      })
      socket.addEventListener('close', () => {
        socket = null
        schedule()
      })
      socket.addEventListener('error', () => {
        socket?.close()
      })
    } catch {
      schedule()
    }
  }

  void open()

  return () => {
    closed = true
    window.clearTimeout(timer)
    if (socket) {
      socket.close()
      socket = null
    }
  }
}
