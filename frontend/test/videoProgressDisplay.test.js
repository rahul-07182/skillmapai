import assert from 'node:assert/strict'
import test from 'node:test'
import { getVideoProgressDisplay, mapVideoProgressById } from '../src/videoProgressDisplay.js'

test('shows watched percentage and saved playback position for valid progress', () => {
  assert.deepEqual(getVideoProgressDisplay({
    positionSeconds: 35,
    durationSeconds: 100,
  }, 'ready'), {
    label: '35% watched',
    percentage: 35,
    playbackPosition: 35,
    duration: 100,
  })
})

test('shows not started only after progress was successfully loaded with no record', () => {
  assert.deepEqual(getVideoProgressDisplay(null, 'ready'), {
    label: 'Not started',
    percentage: 0,
    playbackPosition: '',
    duration: '',
  })
})

test('does not report zero progress while loading or after a failed request', () => {
  assert.equal(getVideoProgressDisplay(null, 'loading').percentage, null)
  assert.equal(getVideoProgressDisplay(null, 'error').percentage, null)
  assert.equal(getVideoProgressDisplay(null, 'error').label, 'Progress unavailable')
})

test('only reports fully watched when saved seconds support 100 percent', () => {
  assert.equal(getVideoProgressDisplay({
    positionSeconds: 99.9,
    durationSeconds: 100,
  }, 'ready').label, '99% watched')
  assert.equal(getVideoProgressDisplay({
    positionSeconds: 100,
    durationSeconds: 100,
  }, 'ready').label, '100% watched')
})

test('maps saved progress to each returned YouTube video ID', () => {
  const htmlProgress = { videoId: 'BsDoLVMnmZs', positionSeconds: 10, durationSeconds: 100 }
  const pythonProgress = { videoId: 'gfDE2a7MKjA', positionSeconds: 20, durationSeconds: 200 }
  const mapped = mapVideoProgressById([htmlProgress, pythonProgress])
  assert.equal(mapped[htmlProgress.videoId], htmlProgress)
  assert.equal(mapped[pythonProgress.videoId], pythonProgress)
  assert.equal(mapped['missing-video'], undefined)
})

test('does not render a percentage from invalid progress data', () => {
  assert.equal(getVideoProgressDisplay({
    positionSeconds: 120,
    durationSeconds: 100,
  }, 'ready').percentage, null)
})
