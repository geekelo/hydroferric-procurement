export const DISMISS_KINDS = ['notification', 'assigned', 'comment', 'flagged']

export function dismissalsOf(state, user) {
  if (!user) return []
  return (state?.dismissals || []).filter((item) => item.userId === user.id)
}

export function isDismissed(state, user, kind, targetId) {
  if (!user || !kind || !targetId) return false
  return dismissalsOf(state, user).some((item) => item.kind === kind && item.targetId === String(targetId))
}

export function inboxDay(value) {
  const text = String(value || '')
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function inboxDateInRange(value, from, to) {
  const day = inboxDay(value)
  if (!from && !to) return true
  if (!day) return false
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}

export function visibleNotifications(state, user) {
  if (!user) return []
  return (state?.notifications || [])
    .filter((item) => item.userId === user.id && !item.dismissed && !isDismissed(state, user, 'notification', item.id))
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
}

export function unreadNotificationCount(state, user) {
  return visibleNotifications(state, user).filter((item) => !item.read).length
}
