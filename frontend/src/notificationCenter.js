const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000'

export const NOTIFICATIONS_API_URL = `${API_BASE_URL}/api/notifications`
export const NOTIFICATION_REFRESH_EVENT = 'skillmap:notifications-refresh'

const NOTIFICATION_DESTINATIONS = new Set([
  'Assessments',
  'Skill Analysis',
  'Learning Roadmap',
])

export function dispatchNotificationRefresh() {
  window.dispatchEvent(new Event(NOTIFICATION_REFRESH_EVENT))
}

export function getNotificationUnreadCount(value) {
  return Number.isInteger(value) && value > 0 ? value : 0
}

export function getNotificationBadgeLabel(value) {
  const unreadCount = getNotificationUnreadCount(value)
  if (unreadCount === 0) return null
  return unreadCount > 99 ? '99+' : String(unreadCount)
}

export function getNotificationPanelState(sessionStatus, loadStatus, notifications) {
  if (sessionStatus === 'loading') return 'session-loading'
  if (sessionStatus === 'error') return 'session-error'
  if (sessionStatus !== 'signedIn') return 'signed-out'
  if (loadStatus === 'loading') return 'loading'
  if (loadStatus === 'error') return 'error'
  return notifications.length === 0 ? 'empty' : 'ready'
}

export function getNotificationDestination(targetPage) {
  return NOTIFICATION_DESTINATIONS.has(targetPage) ? targetPage : null
}

export function markNotificationRead(notifications, notificationId) {
  return notifications.map((notification) => (
    notification._id === notificationId ? { ...notification, isRead: true } : notification
  ))
}

export function markAllNotificationsRead(notifications) {
  return notifications.map((notification) => ({ ...notification, isRead: true }))
}
