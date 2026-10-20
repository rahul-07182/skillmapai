const mongoose = require('mongoose')

const NOTIFICATION_LIST_LIMIT = 50
const EVENT_TYPES = new Set([
  'assessment_completed',
  'skill_analysis_completed',
  'roadmap_saved',
])

function assertValidNotificationId(id) {
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error('notificationId must be a valid MongoDB ID.')
    error.statusCode = 400
    throw error
  }
}

async function createNotificationOnce(notification, NotificationModel) {
  if (!EVENT_TYPES.has(notification.eventType)) {
    throw new TypeError('Unsupported notification event type.')
  }
  try {
    return await NotificationModel.findOneAndUpdate(
      {
        owner: notification.owner,
        eventType: notification.eventType,
        sourceId: notification.sourceId,
      },
      { $setOnInsert: notification },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    )
  } catch (error) {
    if (error.code !== 11000) throw error
    const existing = await NotificationModel.findOne({
      owner: notification.owner,
      eventType: notification.eventType,
      sourceId: notification.sourceId,
    })
    if (!existing) throw error
    return existing
  }
}

async function listNotifications(ownerId, NotificationModel) {
  const filter = { owner: ownerId }
  const [notifications, unreadCount] = await Promise.all([
    NotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(NOTIFICATION_LIST_LIMIT)
      .select('eventType title message targetPage isRead createdAt')
      .lean(),
    NotificationModel.countDocuments({ ...filter, isRead: false }),
  ])
  return { data: notifications, unreadCount }
}

async function markNotificationRead(notificationId, ownerId, NotificationModel) {
  assertValidNotificationId(notificationId)
  return NotificationModel.findOneAndUpdate(
    { _id: notificationId, owner: ownerId },
    { $set: { isRead: true } },
    { new: true },
  )
}

async function markAllNotificationsRead(ownerId, NotificationModel) {
  const result = await NotificationModel.updateMany(
    { owner: ownerId, isRead: false },
    { $set: { isRead: true } },
  )
  return result.modifiedCount
}

async function notifySuccessfulEvent(profile, notification, NotificationModel) {
  if (!profile) return
  try {
    await createNotificationOnce({
      ...notification,
      owner: profile._id,
    }, NotificationModel)
  } catch (error) {
    console.error(`Could not save ${notification.eventType} notification: ${error.message}`)
  }
}

module.exports = {
  NOTIFICATION_LIST_LIMIT,
  assertValidNotificationId,
  createNotificationOnce,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifySuccessfulEvent,
}
