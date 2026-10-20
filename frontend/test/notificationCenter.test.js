import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getNotificationBadgeLabel,
  getNotificationDestination,
  getNotificationPanelState,
  getNotificationUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_API_URL,
} from '../src/notificationCenter.js'

test('uses the local backend URL when no frontend API base is configured', () => {
  assert.equal(NOTIFICATIONS_API_URL, 'http://localhost:5000/api/notifications')
})

test('shows correct loading, signed-out, error, empty, and populated panel states', () => {
  assert.equal(getNotificationPanelState('loading', 'loading', []), 'session-loading')
  assert.equal(getNotificationPanelState('error', 'error', []), 'session-error')
  assert.equal(getNotificationPanelState('signedOut', 'signedOut', []), 'signed-out')
  assert.equal(getNotificationPanelState('signedIn', 'loading', []), 'loading')
  assert.equal(getNotificationPanelState('signedIn', 'error', []), 'error')
  assert.equal(getNotificationPanelState('signedIn', 'ready', []), 'empty')
  assert.equal(getNotificationPanelState('signedIn', 'ready', [{ _id: 'n1' }]), 'ready')
})

test('renders no unread badge for zero or invalid counts and preserves positive counts', () => {
  assert.equal(getNotificationUnreadCount(0), 0)
  assert.equal(getNotificationUnreadCount(-1), 0)
  assert.equal(getNotificationUnreadCount('3'), 0)
  assert.equal(getNotificationUnreadCount(3), 3)
  assert.equal(getNotificationBadgeLabel(0), null)
  assert.equal(getNotificationBadgeLabel(1), '1')
  assert.equal(getNotificationBadgeLabel(120), '99+')
})

test('read actions update only the intended notifications', () => {
  const notifications = [
    { _id: 'one', isRead: false },
    { _id: 'two', isRead: false },
  ]

  assert.deepEqual(markNotificationRead(notifications, 'one'), [
    { _id: 'one', isRead: true },
    { _id: 'two', isRead: false },
  ])
  assert.deepEqual(markAllNotificationsRead(notifications), [
    { _id: 'one', isRead: true },
    { _id: 'two', isRead: true },
  ])
})

test('allows navigation only to existing relevant pages', () => {
  assert.equal(getNotificationDestination('Assessments'), 'Assessments')
  assert.equal(getNotificationDestination('Skill Analysis'), 'Skill Analysis')
  assert.equal(getNotificationDestination('Learning Roadmap'), 'Learning Roadmap')
  assert.equal(getNotificationDestination('Profile'), null)
  assert.equal(getNotificationDestination(undefined), null)
})
