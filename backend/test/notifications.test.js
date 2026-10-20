const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const mongoose = require('mongoose')
const { hashSessionToken } = require('../services/profiles')
const { createNotificationsRouter } = require('../routes/notifications')
const { loadOptionalProfileSession } = require('../middleware/profileSession')
const {
  createNotificationOnce,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifySuccessfulEvent,
} = require('../services/notifications')

function createMemoryNotificationModel() {
  const records = []

  function matches(record, filter) {
    return Object.entries(filter).every(([key, value]) => String(record[key]) === String(value))
  }

  return {
    records,
    find(filter) {
      let limit = Infinity
      const query = {
        sort() { return this },
        limit(value) {
          limit = value
          return this
        },
        select() { return this },
        async lean() {
          return records
            .filter((record) => matches(record, filter))
            .sort((left, right) => right.createdAt - left.createdAt)
            .slice(0, limit)
            .map((record) => structuredClone(record))
        },
      }
      return query
    },
    async countDocuments(filter) {
      return records.filter((record) => matches(record, filter)).length
    },
    async findOneAndUpdate(filter, update, options = {}) {
      let record = records.find((item) => matches(item, filter))
      if (!record && options.upsert) {
        record = {
          ...structuredClone(update.$setOnInsert),
          owner: String(update.$setOnInsert.owner),
          _id: new mongoose.Types.ObjectId().toString(),
          isRead: false,
          createdAt: new Date(),
        }
        records.push(record)
      } else if (record && update.$set) {
        Object.assign(record, update.$set)
      }
      return record ? structuredClone(record) : null
    },
    async findOne(filter) {
      const record = records.find((item) => matches(item, filter))
      return record ? structuredClone(record) : null
    },
    async updateMany(filter, update) {
      let modifiedCount = 0
      for (const record of records.filter((item) => matches(item, filter))) {
        Object.assign(record, update.$set)
        modifiedCount += 1
      }
      return { modifiedCount }
    },
  }
}

function createMemoryStudentModel(sessionToken, profile) {
  return {
    findOne(filter) {
      let result = null
      if (
        filter.sessionTokenHash === hashSessionToken(sessionToken) &&
        filter.sessionExpiresAt?.$gt
      ) {
        result = profile
      }
      return {
        select() { return this },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject)
        },
      }
    },
  }
}

const sessionToken = 'a'.repeat(48)
const ownerId = new mongoose.Types.ObjectId()
const otherOwnerId = new mongoose.Types.ObjectId()
const profile = { _id: ownerId, name: 'Taylor Morgan' }
const trustedNotification = {
  owner: ownerId,
  eventType: 'assessment_completed',
  sourceId: 'attempt-123',
  title: 'Assessment completed',
  message: 'Your Frontend Developer assessment result is ready.',
  targetPage: 'Assessments',
}

test('creates notifications idempotently for a persisted event', async () => {
  const NotificationModel = createMemoryNotificationModel()
  const first = await createNotificationOnce(trustedNotification, NotificationModel)
  const repeated = await createNotificationOnce(trustedNotification, NotificationModel)

  assert.equal(NotificationModel.records.length, 1)
  assert.equal(String(first._id), String(repeated._id))
  assert.equal(first.isRead, false)
})

test('creates events only for a verified session profile and stores that profile as owner', async () => {
  let captured
  const notification = {
    eventType: 'skill_analysis_completed',
    sourceId: 'analysis-123',
    title: 'Skill analysis saved',
    message: 'Your analysis is ready.',
    targetPage: 'Skill Analysis',
  }
  const NotificationModel = {
    async findOneAndUpdate(filter, update, options) {
      captured = { filter, update, options }
      return { ...update.$setOnInsert }
    },
  }

  await notifySuccessfulEvent(null, notification, NotificationModel)
  assert.equal(captured, undefined)
  await notifySuccessfulEvent(profile, notification, NotificationModel)
  assert.equal(String(captured.filter.owner), String(ownerId))
  assert.equal(captured.filter.eventType, notification.eventType)
  assert.equal(captured.filter.sourceId, notification.sourceId)
  assert.deepEqual(captured.update.$setOnInsert.owner, ownerId)
})

test('does not query the optional account session while the database is disconnected', async () => {
  let queried = false
  let continued = false
  const middleware = loadOptionalProfileSession({
    findOne() {
      queried = true
      throw new Error('should not query')
    },
  }, () => false)

  await middleware(
    { get: () => `skillmap_session=${sessionToken}` },
    {},
    () => { continued = true },
  )
  assert.equal(queried, false)
  assert.equal(continued, true)
})

test('lists only an owner’s notifications and reports unread count', async () => {
  const NotificationModel = createMemoryNotificationModel()
  await createNotificationOnce(trustedNotification, NotificationModel)
  await createNotificationOnce({
    ...trustedNotification,
    eventType: 'skill_analysis_completed',
    sourceId: 'analysis-123',
    title: 'Skill analysis saved',
    targetPage: 'Skill Analysis',
  }, NotificationModel)
  await createNotificationOnce({
    ...trustedNotification,
    owner: otherOwnerId,
    sourceId: 'another-users-attempt',
  }, NotificationModel)
  NotificationModel.records[1].isRead = true

  const result = await listNotifications(ownerId, NotificationModel)
  assert.equal(result.data.length, 2)
  assert.equal(result.unreadCount, 1)
  assert.ok(result.data.every((item) => String(item.owner) === String(ownerId)))
})

test('marks one owned notification and all remaining owned notifications as read', async () => {
  const NotificationModel = createMemoryNotificationModel()
  const first = await createNotificationOnce(trustedNotification, NotificationModel)
  await createNotificationOnce({
    ...trustedNotification,
    eventType: 'roadmap_saved',
    sourceId: 'roadmap-123',
    title: 'Learning roadmap ready',
    targetPage: 'Learning Roadmap',
  }, NotificationModel)
  const foreign = await createNotificationOnce({
    ...trustedNotification,
    owner: otherOwnerId,
    sourceId: 'foreign-attempt',
  }, NotificationModel)

  const marked = await markNotificationRead(String(first._id), ownerId, NotificationModel)
  assert.equal(marked.isRead, true)
  assert.equal(await markAllNotificationsRead(ownerId, NotificationModel), 1)
  assert.equal(NotificationModel.records.find((item) => String(item._id) === String(foreign._id)).isRead, false)
  assert.equal((await listNotifications(ownerId, NotificationModel)).unreadCount, 0)
  await assert.rejects(markNotificationRead('invalid-id', ownerId, NotificationModel), { statusCode: 400 })
})

test('requires a verified session for listing and read operations and hides foreign records', async (context) => {
  const NotificationModel = createMemoryNotificationModel()
  const own = await createNotificationOnce(trustedNotification, NotificationModel)
  const foreign = await createNotificationOnce({
    ...trustedNotification,
    owner: otherOwnerId,
    sourceId: 'foreign-attempt',
  }, NotificationModel)
  const app = express()
  app.use(express.json())
  app.use('/api/notifications', createNotificationsRouter({
    NotificationModel,
    StudentModel: createMemoryStudentModel(sessionToken, profile),
    databaseConnected: () => true,
  }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  context.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/notifications`

  const unauthenticatedResponses = await Promise.all([
    fetch(baseUrl),
    fetch(`${baseUrl}/read-all`, { method: 'PATCH' }),
    fetch(`${baseUrl}/${own._id}/read`, { method: 'PATCH' }),
  ])
  assert.deepEqual(unauthenticatedResponses.map((response) => response.status), [401, 401, 401])

  const cookieHeaders = { Cookie: `skillmap_session=${sessionToken}` }
  const listedResponse = await fetch(baseUrl, { headers: cookieHeaders })
  const listed = await listedResponse.json()
  assert.equal(listedResponse.status, 200)
  assert.equal(listed.unreadCount, 1)
  assert.deepEqual(listed.data.map((item) => item.title), ['Assessment completed'])

  const foreignResponse = await fetch(`${baseUrl}/${foreign._id}/read`, {
    method: 'PATCH',
    headers: cookieHeaders,
  })
  assert.equal(foreignResponse.status, 404)

  const markAllResponse = await fetch(`${baseUrl}/read-all`, {
    method: 'PATCH',
    headers: cookieHeaders,
  })
  assert.equal(markAllResponse.status, 200)
  const afterMarkAll = await (await fetch(baseUrl, { headers: cookieHeaders })).json()
  assert.equal(afterMarkAll.unreadCount, 0)
  assert.equal(NotificationModel.records.find((item) => String(item._id) === String(foreign._id)).isRead, false)
})
