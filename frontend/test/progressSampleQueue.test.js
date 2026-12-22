import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createProgressSampleQueue,
  PROGRESS_SAMPLE_INTERVAL_MS,
} from '../src/progressSampleQueue.js'

function deferred() {
  let resolve
  const promise = new Promise((complete) => { resolve = complete })
  return { promise, resolve }
}

test('uses an interval above the backend minimum and below its maximum', () => {
  assert.ok(PROGRESS_SAMPLE_INTERVAL_MS > 5000)
  assert.ok(PROGRESS_SAMPLE_INTERVAL_MS < 15000)
})

test('assigns continuous sequences only to dispatched samples and serializes saves', async () => {
  const firstSave = deferred()
  const savedSamples = []
  let activeSaves = 0
  let maximumActiveSaves = 0
  const enqueue = createProgressSampleQueue(async (sample) => {
    activeSaves += 1
    maximumActiveSaves = Math.max(maximumActiveSaves, activeSaves)
    savedSamples.push(sample)
    if (sample.positionSeconds === 1) await firstSave.promise
    activeSaves -= 1
  }, (message) => {
    throw new Error(message)
  })

  enqueue({ positionSeconds: 1, playbackState: 'playing' })
  enqueue({ positionSeconds: 2, playbackState: 'playing' })
  enqueue({ positionSeconds: 3, playbackState: 'paused' })

  assert.deepEqual(savedSamples, [{
    positionSeconds: 1,
    playbackState: 'playing',
    sampleSequence: 1,
  }])

  firstSave.resolve()
  await new Promise((resolve) => setImmediate(resolve))

  assert.deepEqual(savedSamples, [
    { positionSeconds: 1, playbackState: 'playing', sampleSequence: 1 },
    { positionSeconds: 3, playbackState: 'paused', sampleSequence: 2 },
  ])
  assert.equal(maximumActiveSaves, 1)
})
