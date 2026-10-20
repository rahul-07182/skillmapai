const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const mongoose = require('mongoose')
const VideoProgress = require('../models/VideoProgress')
const { hashSessionToken } = require('../services/profiles')
const { createVideoProgressRouter } = require('../routes/videoProgress')
const {
  VideoProgressError,
  listVideoProgress,
  parseVideoIds,
  saveVideoProgress,
  validateVideoProgressInput,
} = require('../services/videoProgress')

const sessionToken = 'b'.repeat(48)
const studentId = new mongoose.Types.ObjectId()
const otherStudentId = new mongoose.Types.ObjectId()
const profile = { _id: studentId, name: 'Taylor Morgan' }
const videoId = 'BsDoLVMnmZs'

function createMemoryProgressModel() {
  const records = []
  const matches = (record, filter) => (
    String(record.student) === String(filter.student) &&
    filter.videoId.$in.includes(record.videoId)
  )

  return {
    records,
    find(filter) {
      return {
        select() { return this },
        async lean() {
          return structuredClone(records.filter((record) => matches(record, filter)))
        },
      }
    },
    findOneAndUpdate(filter, update, options) {
      let record = records.find((item) =>
        String(item.student) === String(filter.student) && item.videoId === filter.videoId)
      if (!record && options.upsert) {
        record = {
          student: String(update.$setOnInsert.student),
          videoId: update.$setOnInsert.videoId,
        }
        records.push(record)
      }
      Object.assign(record, structuredClone(update.$set))
      return {
        select() { return this },
        async lean() { return structuredClone(record) },
      }
    },
  }
}

function createMemoryStudentModel() {
  return {
    findOne(filter) {
      const result = filter.sessionTokenHash === hashSessionToken(sessionToken) &&
        filter.sessionExpiresAt?.$gt
        ? profile
        : null
      return {
        select() { return this },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject)
        },
      }
    },
  }
}

async function startVideoProgressApi(context, options = {}) {
  const app = express()
  app.use(express.json())
  app.use('/api/video-progress', createVideoProgressRouter({
    ProgressModel: options.ProgressModel || createMemoryProgressModel(),
    StudentModel: createMemoryStudentModel(),
    databaseConnected: options.databaseConnected || (() => true),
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
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/video-progress`,
    ProgressModel: options.ProgressModel,
  }
}

test('validates progress values and supported YouTube ID shapes', () => {
  assert.deepEqual(validateVideoProgressInput({
    videoId,
    positionSeconds: 45.6,
    durationSeconds: 120,
  }), {
    videoId,
    positionSeconds: 46,
    durationSeconds: 120,
  })
  assert.deepEqual(parseVideoIds(`${videoId},${videoId}`), [videoId])
  assert.throws(() => validateVideoProgressInput({ videoId, positionSeconds: -1, durationSeconds: 120 }), VideoProgressError)
  assert.throws(() => validateVideoProgressInput({ videoId, positionSeconds: 121, durationSeconds: 120 }), VideoProgressError)
  assert.throws(() => validateVideoProgressInput({ videoId: 'invalid', positionSeconds: 1, durationSeconds: 120 }), VideoProgressError)
  assert.throws(() => validateVideoProgressInput({ videoId, positionSeconds: 1, durationSeconds: 120, studentId }), VideoProgressError)
  assert.throws(() => parseVideoIds('invalid'), VideoProgressError)
})

test('stores video positions against the authenticated Student with a unique video record', () => {
  assert.equal(VideoProgress.schema.path('student').options.ref, 'Student')
  assert.ok(VideoProgress.schema.indexes().some(([fields, options]) => (
    fields.student === 1 && fields.videoId === 1 && options.unique === true
  )))
})

test('lists and saves progress only within the requested authenticated student scope', async () => {
  const ProgressModel = createMemoryProgressModel()
  await saveVideoProgress(studentId, {
    videoId,
    positionSeconds: 90,
    durationSeconds: 300,
  }, ProgressModel)
  const ownProgress = await listVideoProgress(studentId, [videoId], ProgressModel)
  assert.equal(ownProgress.length, 1)
  assert.equal(ownProgress[0].positionSeconds, 90)
  assert.deepEqual(await listVideoProgress(otherStudentId, [videoId], ProgressModel), [])
})

test('requires an authenticated student for listing and saving and validates requests', async (context) => {
  const ProgressModel = createMemoryProgressModel()
  const { baseUrl } = await startVideoProgressApi(context, { ProgressModel })
  const unauthenticated = await fetch(baseUrl)
  assert.equal(unauthenticated.status, 401)
  const ownerKeyOnly = await fetch(baseUrl, {
    headers: { 'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710' },
  })
  assert.equal(ownerKeyOnly.status, 401)
  const unauthenticatedSave = await fetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId, positionSeconds: 90, durationSeconds: 300 }),
  })
  assert.equal(unauthenticatedSave.status, 401)

  const headers = {
    Cookie: `skillmap_session=${sessionToken}`,
    'Content-Type': 'application/json',
  }
  const invalidSave = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ videoId, positionSeconds: 400, durationSeconds: 300 }),
  })
  assert.equal(invalidSave.status, 400)

  const saveResponse = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ videoId, positionSeconds: 90, durationSeconds: 300 }),
  })
  const saved = await saveResponse.json()
  assert.equal(saveResponse.status, 200)
  assert.equal(String(ProgressModel.records[0].student), String(studentId))
  assert.equal(saved.data.positionSeconds, 90)
  await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ videoId, positionSeconds: 120, durationSeconds: 300 }),
  })
  assert.equal(ProgressModel.records.length, 1)

  ProgressModel.records.push({
    student: String(otherStudentId),
    videoId,
    positionSeconds: 250,
    durationSeconds: 300,
  })
  const listed = await fetch(`${baseUrl}?videoIds=${videoId}`, { headers })
  const body = await listed.json()
  assert.equal(listed.status, 200)
  assert.equal(body.data.length, 1)
  assert.equal(body.data[0].positionSeconds, 120)

  const invalidList = await fetch(`${baseUrl}?videoIds=bad`, { headers })
  assert.equal(invalidList.status, 400)
})

test('reports database unavailability without requiring or creating progress', async (context) => {
  const { baseUrl } = await startVideoProgressApi(context, {
    databaseConnected: () => false,
  })
  const response = await fetch(baseUrl)
  assert.equal(response.status, 503)
})
