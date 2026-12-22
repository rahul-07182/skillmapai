import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isValidYouTubeDuration,
  pollForYouTubeDuration,
} from '../src/youtubeDuration.js'

function createFakeTimers() {
  let nextId = 0
  const timers = new Map()
  return {
    setTimeoutFn(callback) {
      const id = ++nextId
      timers.set(id, callback)
      return id
    },
    clearTimeoutFn(id) {
      timers.delete(id)
    },
    runNext() {
      const [id, callback] = timers.entries().next().value || []
      if (id === undefined) return false
      timers.delete(id)
      callback()
      return true
    },
    get pendingCount() {
      return timers.size
    },
  }
}

test('accepts a finite, positive, trackable YouTube duration', () => {
  assert.equal(isValidYouTubeDuration(5111), true)
  for (const duration of [0, -1, NaN, Infinity, -Infinity, 29, 172801, undefined]) {
    assert.equal(isValidYouTubeDuration(duration), false)
  }
})

test('retries delayed duration availability and completes once a valid value arrives', () => {
  const timers = createFakeTimers()
  const reportedDurations = []
  let duration = 0
  let timeouts = 0
  pollForYouTubeDuration(
    () => duration,
    (validDuration) => reportedDurations.push(validDuration),
    () => { timeouts += 1 },
    { ...timers, maxAttempts: 5 },
  )

  timers.runNext()
  assert.equal(timers.pendingCount, 1)
  timers.runNext()
  duration = 5111
  timers.runNext()

  assert.deepEqual(reportedDurations, [5111])
  assert.equal(timeouts, 0)
  assert.equal(timers.pendingCount, 0)
})

test('stops after bounded retries for missing and invalid durations', () => {
  for (const duration of [undefined, NaN, 0, 172801]) {
    const timers = createFakeTimers()
    let timeouts = 0
    pollForYouTubeDuration(
      () => duration,
      () => assert.fail('invalid duration must not be accepted'),
      () => { timeouts += 1 },
      { ...timers, maxAttempts: 3 },
    )
    while (timers.runNext()) {}
    assert.equal(timeouts, 1)
    assert.equal(timers.pendingCount, 0)
  }
})

test('cancels outstanding polls when a player is closed or replaced', () => {
  const timers = createFakeTimers()
  let durationChecks = 0
  let oldPlayerDuration = 0
  let newPlayerDuration = 0
  let oldDurationReported = false
  let newDurationReported = false

  const stopOldPlayer = pollForYouTubeDuration(
    () => { durationChecks += 1; return oldPlayerDuration },
    () => { oldDurationReported = true },
    () => assert.fail('cancelled player must not time out'),
    timers,
  )
  timers.runNext()
  stopOldPlayer()

  pollForYouTubeDuration(
    () => newPlayerDuration,
    () => { newDurationReported = true },
    () => assert.fail('new player should report its duration'),
    timers,
  )
  newPlayerDuration = 120
  timers.runNext()

  assert.equal(durationChecks, 1)
  assert.equal(oldDurationReported, false)
  assert.equal(newDurationReported, true)
  assert.equal(timers.pendingCount, 0)
})
