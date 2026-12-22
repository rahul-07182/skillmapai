import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getVideoProgressDisplay,
  isValidVideoProgressRecord,
  mapVideoProgressById,
} from '../src/videoProgressDisplay.js'

test('shows watched percentage and saved playback position for valid progress', () => {
  assert.deepEqual(getVideoProgressDisplay({
    positionSeconds: 35,
    durationSeconds: 100,
    watchedSeconds: 30,
    watchedPercentage: 30,
    isWatched: false,
    durationValidated: true,
  }, 'ready'), {
    label: '30.0% watched',
    percentage: 30,
    playbackPosition: 35,
    duration: 100,
    isWatched: false,
  })
})

test('shows not started only after progress was successfully loaded with no record', () => {
  assert.deepEqual(getVideoProgressDisplay(null, 'ready'), {
    label: 'Not started',
    percentage: 0,
    playbackPosition: '',
    duration: '',
    isWatched: false,
  })
})

test('does not display coverage until the video duration is validated', () => {
  assert.deepEqual(
    getVideoProgressDisplay({
      positionSeconds: 0,
      durationSeconds: 0,
      watchedSeconds: 0,
      durationValidated: false,
      watchedPercentage: 0,
      isWatched: false,
    }, 'ready'),
    {
      label: 'Checking video duration',
      percentage: null,
      playbackPosition: '',
      duration: '',
      isWatched: false,
    },
  )
})

test('accepts the GET response immediately after playback-session initialization', () => {
  const initializedProgress = {
    videoId: 'BsDoLVMnmZs',
    positionSeconds: 0,
    durationSeconds: 0,
    watchedSeconds: 0,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: false,
  }

  assert.equal(
    isValidVideoProgressRecord(initializedProgress, ['BsDoLVMnmZs']),
    true,
  )
  assert.equal(
    getVideoProgressDisplay(initializedProgress, 'ready').label,
    'Checking video duration',
  )
})

test('rejects zero duration when validated or when the progress fields are inconsistent', () => {
  const unvalidatedProgress = {
    videoId: 'BsDoLVMnmZs',
    positionSeconds: 0,
    durationSeconds: 0,
    watchedSeconds: 0,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: false,
  }

  assert.equal(
    isValidVideoProgressRecord({ ...unvalidatedProgress, durationValidated: true }, ['BsDoLVMnmZs']),
    false,
  )
  assert.equal(
    isValidVideoProgressRecord({ ...unvalidatedProgress, positionSeconds: 1 }, ['BsDoLVMnmZs']),
    false,
  )
  assert.equal(
    isValidVideoProgressRecord({ ...unvalidatedProgress, watchedPercentage: 1 }, ['BsDoLVMnmZs']),
    false,
  )
  assert.equal(
    isValidVideoProgressRecord({ ...unvalidatedProgress, isWatched: true }, ['BsDoLVMnmZs']),
    false,
  )
  assert.equal(
    isValidVideoProgressRecord({ ...unvalidatedProgress, durationSeconds: -1 }, ['BsDoLVMnmZs']),
    false,
  )
  assert.equal(
    isValidVideoProgressRecord({
      ...unvalidatedProgress,
      durationSeconds: 1,
      positionSeconds: 0,
    }, ['BsDoLVMnmZs']),
    false,
  )
})

test('does not report zero progress while loading or after a failed request', () => {
  assert.equal(getVideoProgressDisplay(null, 'loading').percentage, null)
  assert.equal(getVideoProgressDisplay(null, 'error').percentage, null)
  assert.equal(getVideoProgressDisplay(null, 'error').label, 'Progress unavailable')
})

test('shows an explicit unavailable state after bounded duration checks expire', () => {
  assert.deepEqual(getVideoProgressDisplay(null, 'durationUnavailable'), {
    label: 'Video duration unavailable',
    percentage: null,
    playbackPosition: '',
    duration: '',
    isWatched: false,
  })
})

test('shows zero credited seconds as 0 percent', () => {
  const display = getVideoProgressDisplay({
    positionSeconds: 35,
    durationSeconds: 8770,
    watchedSeconds: 0,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: true,
  }, 'ready')

  assert.equal(display.label, '0% watched')
  assert.equal(display.percentage, 0)
})

test('shows fractional progress from credited seconds when backend percentage is floored', () => {
  const display = getVideoProgressDisplay({
    positionSeconds: 6169.48,
    durationSeconds: 8770,
    watchedSeconds: 35,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: true,
  }, 'ready')

  assert.equal(display.label, '0.4% watched')
  assert.equal(display.percentage, 0.4)
  assert.equal(display.isWatched, false)
})

test('only reports fully watched when saved seconds support 100 percent', () => {
  assert.equal(getVideoProgressDisplay({
    positionSeconds: 99.9,
    durationSeconds: 100,
    watchedSeconds: 79,
    watchedPercentage: 79,
    isWatched: false,
    durationValidated: true,
  }, 'ready').label, '79.0% watched')
  assert.equal(getVideoProgressDisplay({
    positionSeconds: 100,
    durationSeconds: 100,
    watchedSeconds: 80,
    watchedPercentage: 80,
    isWatched: true,
    durationValidated: true,
  }, 'ready').label, 'Watched · 80.0%')
})

test('does not treat a saved playback position as watched coverage', () => {
  const display = getVideoProgressDisplay({
    positionSeconds: 100,
    durationSeconds: 100,
    watchedSeconds: 0,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: true,
  }, 'ready')
  assert.equal(display.percentage, 0)
  assert.equal(display.isWatched, false)
  assert.equal(display.playbackPosition, 100)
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
    watchedSeconds: 0,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: true,
  }, 'ready').percentage, null)
})

test('accepts complete saved records and rejects malformed response data', () => {
  const record = {
    videoId: 'BsDoLVMnmZs',
    positionSeconds: 35,
    durationSeconds: 100,
    watchedSeconds: 10,
    watchedPercentage: 10,
    isWatched: false,
    durationValidated: true,
  }

  assert.equal(isValidVideoProgressRecord(record, [record.videoId]), true)
  assert.equal(isValidVideoProgressRecord({ ...record, watchedSeconds: NaN }, [record.videoId]), false)
  assert.equal(isValidVideoProgressRecord({ ...record, watchedPercentage: 20 }, [record.videoId]), false)
  assert.equal(isValidVideoProgressRecord({ ...record, isWatched: true }, [record.videoId]), false)
  assert.equal(isValidVideoProgressRecord({ ...record, durationSeconds: Infinity }, [record.videoId]), false)
  assert.equal(isValidVideoProgressRecord({ ...record, videoId: 'differentId' }, [record.videoId]), false)
})

test('restores the same saved progress after a simulated page reload', () => {
  const savedRecord = {
    videoId: 'BsDoLVMnmZs',
    positionSeconds: 6169,
    durationSeconds: 8770,
    watchedSeconds: 35,
    watchedPercentage: 0,
    isWatched: false,
    durationValidated: true,
  }
  const fetchedResponseAfterReload = structuredClone([savedRecord])
  const restoredProgress = mapVideoProgressById(fetchedResponseAfterReload)

  assert.deepEqual(getVideoProgressDisplay(restoredProgress[savedRecord.videoId], 'ready'), {
    label: '0.4% watched',
    percentage: 0.4,
    playbackPosition: 6169,
    duration: 8770,
    isWatched: false,
  })
})

test('rejects duplicate progress records instead of selecting an arbitrary record', () => {
  const duplicate = { videoId: 'BsDoLVMnmZs' }
  assert.throws(() => mapVideoProgressById([duplicate, duplicate]), /duplicate/)
})
