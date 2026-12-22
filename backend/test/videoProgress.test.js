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
  startVideoProgressSession,
  validateVideoProgressInput,
} = require('../services/videoProgress')

const sessionToken = 'b'.repeat(48)
const otherSessionToken = 'c'.repeat(48)
const studentId = new mongoose.Types.ObjectId()
const otherStudentId = new mongoose.Types.ObjectId()
const profile = { _id: studentId, name: 'Taylor Morgan' }
const otherProfile = { _id: otherStudentId, name: 'Other Student' }
const videoId = 'BsDoLVMnmZs'
const durationSeconds = 300

function createMemoryProgressModel() {
  const records = []
  const matches = (record, filter) => (
    String(record.student) === String(filter.student) &&
    filter.videoId.$in.includes(record.videoId)
  )
  const query = (record) => ({
    select() { return this },
    async lean() { return record ? structuredClone(record) : null },
  })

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
    findOne(filter) {
      return query(records.find((record) => (
        String(record.student) === String(filter.student) &&
        record.videoId === filter.videoId
      )))
    },
    findOneAndUpdate(filter, update, options = {}) {
      let record = records.find((item) => (
        String(item.student) === String(filter.student) &&
        item.videoId === filter.videoId
      ))
      const created = !record
      if (created && options.upsert) {
        record = {
          ...structuredClone(update.$setOnInsert || {}),
          student: String(update.$setOnInsert.student),
          videoId: update.$setOnInsert.videoId,
          watchedSecondBuckets: [],
        }
        records.push(record)
      }
      if (!record || Object.entries(filter).some(([key, value]) => (
        key !== 'student' && key !== 'videoId' && record[key] !== value
      ))) {
        return query(null)
      }
      if (created) {
        Object.assign(record, structuredClone(update.$setOnInsert || {}))
        record.student = String(update.$setOnInsert.student)
      }
      for (const [key, value] of Object.entries(update.$inc || {})) {
        record[key] = (record[key] || 0) + value
      }
      Object.assign(record, structuredClone(update.$set || {}))
      for (const field of Object.keys(update.$unset || {})) delete record[field]
      for (const second of update.$addToSet?.watchedSecondBuckets?.$each || []) {
        if (!record.watchedSecondBuckets.includes(second)) record.watchedSecondBuckets.push(second)
      }
      return query(record)
    },
  }
}

function createMemoryStudentModel() {
  return {
    findOne(filter) {
      const matchingProfile = (
        filter.sessionTokenHash === hashSessionToken(sessionToken) ? profile :
          filter.sessionTokenHash === hashSessionToken(otherSessionToken) ? otherProfile :
            null
      )
      const result = matchingProfile && filter.sessionExpiresAt?.$gt
        ? matchingProfile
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
  return { baseUrl: `http://127.0.0.1:${server.address().port}/api/video-progress` }
}

function createClock() {
  let milliseconds = 0
  return {
    now: () => new Date(milliseconds),
    advance: (seconds) => { milliseconds += seconds * 1000 },
  }
}

async function createTracker(student, ProgressModel, clock, id = videoId) {
  const session = await startVideoProgressSession(student, { videoId: id }, ProgressModel, clock.now)
  let sampleSequence = 0
  return {
    sample(positionSeconds, playbackState = 'playing', sampleDuration = durationSeconds) {
      return {
        videoId: id,
        positionSeconds,
        durationSeconds: sampleDuration,
        playbackState,
        playbackSessionVersion: session.playbackSessionVersion,
        sampleSequence: ++sampleSequence,
      }
    },
    session,
    model: ProgressModel,
    student,
  }
}

async function establishDuration(tracker, clock, duration = durationSeconds) {
  await saveVideoProgress(
    tracker.student,
    tracker.sample(0, 'playing', duration),
    tracker.model,
    clock.now,
  )
  clock.advance(5)
  await saveVideoProgress(
    tracker.student,
    tracker.sample(5, 'playing', duration),
    tracker.model,
    clock.now,
  )
  clock.advance(5)
  return saveVideoProgress(
    tracker.student,
    tracker.sample(10, 'playing', duration),
    tracker.model,
    clock.now,
  )
}

test('validates samples, rejecting invalid duration and client completion claims', () => {
  const validSample = {
    videoId,
    positionSeconds: 45.6,
    durationSeconds,
    playbackState: 'playing',
    playbackSessionVersion: 1,
    sampleSequence: 1,
  }
  assert.deepEqual(validateVideoProgressInput(validSample), validSample)
  assert.deepEqual(parseVideoIds(`${videoId},${videoId}`), [videoId])
  for (const invalid of [
    { ...validSample, positionSeconds: -1 },
    { ...validSample, durationSeconds: 1 },
    { ...validSample, durationSeconds: 172801 },
    { ...validSample, positionSeconds: durationSeconds + 1 },
    { ...validSample, videoId: 'invalid' },
    { ...validSample, watchedPercentage: 100 },
    { ...validSample, playbackState: 'ended' },
    { ...validSample, playbackState: 'buffering' },
    { ...validSample, studentId },
    { ...validSample, sampleSequence: 0 },
  ]) {
    assert.throws(() => validateVideoProgressInput(invalid), VideoProgressError)
  }
  assert.throws(() => parseVideoIds('invalid'), VideoProgressError)
})

test('stores unique student-scoped playback records and duration validation state', () => {
  assert.equal(VideoProgress.schema.path('student').options.ref, 'Student')
  assert.equal(VideoProgress.schema.path('watchedSecondBuckets').instance, 'Array')
  assert.equal(VideoProgress.schema.path('durationValidated').instance, 'Boolean')
  assert.ok(VideoProgress.schema.indexes().some(([fields, options]) => (
    fields.student === 1 && fields.videoId === 1 && options.unique === true
  )))
})

test('does not credit a false initial duration until consistent samples validate it', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  assert.ok(Number.isSafeInteger(tracker.session.playbackSessionVersion))
  const first = await saveVideoProgress(
    studentId,
    tracker.sample(0, 'playing', 60),
    ProgressModel,
    clock.now,
  )
  assert.equal(first.durationValidated, false)
  clock.advance(5)
  const changedDuration = await saveVideoProgress(
    studentId,
    tracker.sample(5, 'playing', durationSeconds),
    ProgressModel,
    clock.now,
  )
  assert.equal(changedDuration.durationValidated, false)
  assert.equal(changedDuration.watchedSeconds, 0)
  clock.advance(5)
  const stableAgain = await saveVideoProgress(
    studentId,
    tracker.sample(10, 'playing', durationSeconds),
    ProgressModel,
    clock.now,
  )
  assert.equal(stableAgain.durationValidated, false)
  assert.equal(stableAgain.isWatched, false)
})

test('preserves prior unique credited seconds through duration revalidation and returns them on GET', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  await establishDuration(tracker, clock)

  for (let position = 15; position <= 20; position += 5) {
    clock.advance(5)
    await saveVideoProgress(
      studentId,
      tracker.sample(position),
      ProgressModel,
      clock.now,
    )
  }
  assert.equal(ProgressModel.records[0].watchedSecondBuckets.length, 10)

  clock.advance(5)
  const changedDuration = await saveVideoProgress(
    studentId,
    tracker.sample(25, 'playing', durationSeconds + 10),
    ProgressModel,
    clock.now,
  )
  assert.equal(changedDuration.durationValidated, true)
  assert.equal(changedDuration.durationSeconds, durationSeconds)
  assert.equal(changedDuration.watchedSeconds, 10)
  assert.equal(ProgressModel.records[0].watchedSecondBuckets.length, 10)
  const duringRevalidation = await listVideoProgress(studentId, [videoId], ProgressModel)
  assert.equal(duringRevalidation[0].durationSeconds, durationSeconds)
  assert.equal(duringRevalidation[0].watchedSeconds, 10)

  for (let sample = 1; sample <= 3; sample += 1) {
    clock.advance(5)
    const revalidated = await saveVideoProgress(
      studentId,
      tracker.sample(25 + sample * 5, 'playing', durationSeconds + 10),
      ProgressModel,
      clock.now,
    )
    if (sample === 3) {
      assert.equal(revalidated.durationValidated, true)
      assert.equal(revalidated.watchedSeconds, 15)
      assert.equal(revalidated.durationSeconds, durationSeconds + 10)
    }
  }

  const listedProgress = await listVideoProgress(studentId, [videoId], ProgressModel)
  assert.equal(listedProgress.length, 1)
  assert.equal(listedProgress[0].durationValidated, true)
  assert.equal(listedProgress[0].watchedSeconds, 15)
  assert.equal(listedProgress[0].durationSeconds, durationSeconds + 10)
})

test('credits conservative unique whole-second coverage without repeated sample allowance', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  await establishDuration(tracker, clock)
  assert.equal(ProgressModel.records[0].durationValidated, true)
  assert.equal(ProgressModel.records[0].watchedSecondBuckets.length, 0)

  for (let position = 11; position <= 14; position += 1) {
    clock.advance(1)
    const frequent = await saveVideoProgress(
      studentId,
      tracker.sample(position),
      ProgressModel,
      clock.now,
    )
    assert.equal(frequent.watchedSeconds, 0)
  }
  clock.advance(1)
  const afterFiveSeconds = await saveVideoProgress(
    studentId,
    tracker.sample(15),
    ProgressModel,
    clock.now,
  )
  assert.equal(afterFiveSeconds.watchedSeconds, 5)
  assert.deepEqual(ProgressModel.records[0].watchedSecondBuckets, [10, 11, 12, 13, 14])
})

test('rejects duplicate and out-of-order playback samples without overwriting newer state', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  await establishDuration(tracker, clock)
  clock.advance(5)
  const latest = tracker.sample(15)
  const saved = await saveVideoProgress(studentId, latest, ProgressModel, clock.now)
  const duplicate = await saveVideoProgress(studentId, latest, ProgressModel, clock.now)
  assert.equal(duplicate.positionSeconds, 15)
  assert.equal(duplicate.watchedSeconds, saved.watchedSeconds)

  const stale = { ...latest, positionSeconds: 100, sampleSequence: latest.sampleSequence - 1 }
  const afterStale = await saveVideoProgress(studentId, stale, ProgressModel, clock.now)
  assert.equal(afterStale.positionSeconds, 15)
  assert.equal(ProgressModel.records[0].lastSampleSequence, latest.sampleSequence)
})

test('concurrent requests use sequence-checked atomic updates and cannot duplicate credit', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  await establishDuration(tracker, clock)
  clock.advance(5)
  const first = tracker.sample(15)
  const second = tracker.sample(20)
  await Promise.all([
    saveVideoProgress(studentId, first, ProgressModel, clock.now),
    saveVideoProgress(studentId, second, ProgressModel, clock.now),
  ])
  const record = ProgressModel.records[0]
  assert.equal(record.lastSampleSequence, second.sampleSequence)
  assert.equal(new Set(record.watchedSecondBuckets).size, record.watchedSecondBuckets.length)
  assert.ok(record.watchedSecondBuckets.length <= 10)
})

test('seeking, replay, pauses, and refresh gaps do not inflate coverage or lose resume position', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  await establishDuration(tracker, clock)
  clock.advance(5)
  const seek = await saveVideoProgress(
    studentId,
    tracker.sample(100),
    ProgressModel,
    clock.now,
  )
  assert.equal(seek.watchedSeconds, 0)
  clock.advance(5)
  const afterSeek = await saveVideoProgress(
    studentId,
    tracker.sample(105),
    ProgressModel,
    clock.now,
  )
  assert.equal(afterSeek.watchedSeconds, 5)

  clock.advance(1)
  const paused = await saveVideoProgress(
    studentId,
    tracker.sample(105, 'paused'),
    ProgressModel,
    clock.now,
  )
  assert.equal(paused.positionSeconds, 105)
  assert.equal(paused.watchedSeconds, afterSeek.watchedSeconds)
  const refreshedTracker = await createTracker(studentId, ProgressModel, clock)
  await assert.rejects(
    saveVideoProgress(
      studentId,
      tracker.sample(200),
      ProgressModel,
      clock.now,
    ),
    VideoProgressError,
  )
  clock.advance(30)
  await saveVideoProgress(
    studentId,
    refreshedTracker.sample(105),
    ProgressModel,
    clock.now,
  )
  clock.advance(5)
  const resumed = await saveVideoProgress(
    studentId,
    refreshedTracker.sample(110),
    ProgressModel,
    clock.now,
  )
  assert.equal(resumed.positionSeconds, 110)
  assert.equal(resumed.watchedSeconds, 10)
})

test('marks watched only at 80% unique coverage after duration validation', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const tracker = await createTracker(studentId, ProgressModel, clock)
  await establishDuration(tracker, clock, 100)
  for (let position = 15; position <= 90; position += 5) {
    clock.advance(5)
    await saveVideoProgress(
      studentId,
      tracker.sample(position, 'playing', 100),
      ProgressModel,
      clock.now,
    )
  }
  const atThreshold = await saveVideoProgress(
    studentId,
    tracker.sample(90, 'paused', 100),
    ProgressModel,
    clock.now,
  )
  assert.equal(atThreshold.watchedPercentage, 80)
  assert.equal(atThreshold.isWatched, true)
})

test('lists and saves progress only within the authenticated student scope', async () => {
  const ProgressModel = createMemoryProgressModel()
  const clock = createClock()
  const ownerTracker = await createTracker(studentId, ProgressModel, clock)
  await saveVideoProgress(
    studentId,
    ownerTracker.sample(90, 'paused'),
    ProgressModel,
    clock.now,
  )
  const ownProgress = await listVideoProgress(studentId, [videoId], ProgressModel)
  assert.equal(ownProgress.length, 1)
  assert.equal(ownProgress[0].positionSeconds, 90)
  assert.deepEqual(await listVideoProgress(otherStudentId, [videoId], ProgressModel), [])
})

test('requires authenticated student sessions and isolates their playback sessions', async (context) => {
  const ProgressModel = createMemoryProgressModel()
  const { baseUrl } = await startVideoProgressApi(context, { ProgressModel })
  const unauthenticated = await fetch(baseUrl)
  assert.equal(unauthenticated.status, 401)
  const ownHeaders = {
    Cookie: `skillmap_session=${sessionToken}`,
    'Content-Type': 'application/json',
  }
  const sessionResponse = await fetch(`${baseUrl}/session`, {
    method: 'POST',
    headers: ownHeaders,
    body: JSON.stringify({ videoId }),
  })
  const sessionBody = await sessionResponse.json()
  assert.equal(sessionResponse.status, 200)
  const ownSave = await fetch(baseUrl, {
    method: 'POST',
    headers: ownHeaders,
    body: JSON.stringify({
      videoId,
      positionSeconds: 90,
      durationSeconds,
      playbackState: 'paused',
      playbackSessionVersion: sessionBody.data.playbackSessionVersion,
      sampleSequence: 1,
    }),
  })
  assert.equal(ownSave.status, 200)
  const savedBody = await ownSave.json()
  const ownRead = await fetch(`${baseUrl}?videoIds=${videoId}`, { headers: ownHeaders })
  const listedBody = await ownRead.json()
  assert.equal(ownRead.status, 200)
  assert.deepEqual(listedBody.data[0], savedBody.data)
  const otherHeaders = {
    Cookie: `skillmap_session=${otherSessionToken}`,
    'Content-Type': 'application/json',
  }
  const otherRead = await fetch(`${baseUrl}?videoIds=${videoId}`, { headers: otherHeaders })
  assert.equal((await otherRead.json()).data.length, 0)
  const otherSessionResponse = await fetch(`${baseUrl}/session`, {
    method: 'POST',
    headers: otherHeaders,
    body: JSON.stringify({ videoId }),
  })
  const otherSessionBody = await otherSessionResponse.json()
  assert.equal(otherSessionResponse.status, 200)
  const otherSave = await fetch(baseUrl, {
    method: 'POST',
    headers: otherHeaders,
    body: JSON.stringify({
      videoId,
      positionSeconds: 120,
      durationSeconds,
      playbackState: 'paused',
      playbackSessionVersion: otherSessionBody.data.playbackSessionVersion,
      sampleSequence: 1,
    }),
  })
  assert.equal(otherSave.status, 200)
  assert.equal(ProgressModel.records.length, 2)
})

test('returns database unavailability without requiring or creating progress', async (context) => {
  const { baseUrl } = await startVideoProgressApi(context, {
    databaseConnected: () => false,
  })
  const response = await fetch(baseUrl)
  assert.equal(response.status, 503)
})
