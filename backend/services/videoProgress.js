const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/
const MIN_VIDEO_DURATION_SECONDS = 30
const MAX_VIDEO_DURATION_SECONDS = 48 * 60 * 60
const DURATION_TOLERANCE_SECONDS = 2
const MIN_SAMPLE_INTERVAL_SECONDS = 5
const MAX_SAMPLE_INTERVAL_SECONDS = 15
const REQUIRED_DURATION_SAMPLES = 3
const REQUIRED_DURATION_VALIDATION_SECONDS = 10
const WATCHED_PERCENTAGE_THRESHOLD = 80
const ENABLE_PLAYBACK_DIAGNOSTICS = process.env.NODE_ENV === 'development'
// Stable IFrame duration reports catch inconsistencies but cannot prove YouTube's true duration.
const VIDEO_PROGRESS_FIELDS = [
  'videoId',
  'positionSeconds',
  'durationSeconds',
  'watchedSecondBuckets',
  'durationValidated',
  'lastWatchedAt',
  'playbackSessionVersion',
  'lastSampleSequence',
]

class VideoProgressError extends Error {
  constructor(message, statusCode = 400) {
    super(message)
    this.name = 'VideoProgressError'
    this.statusCode = statusCode
  }
}

function logPlaybackDiagnostic(details) {
  if (ENABLE_PLAYBACK_DIAGNOSTICS) {
    console.info('[video-progress diagnostic]', details)
  }
}

function validateVideoId(videoId) {
  if (typeof videoId !== 'string' || !VIDEO_ID_PATTERN.test(videoId)) {
    throw new VideoProgressError('videoId must be a valid YouTube video ID.')
  }
  return videoId
}

function validateVideoProgressInput(body) {
  const fields = [
    'videoId',
    'positionSeconds',
    'durationSeconds',
    'playbackState',
    'playbackSessionVersion',
    'sampleSequence',
  ]
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== fields.length ||
    Object.keys(body).some((field) => !fields.includes(field))
  ) {
    throw new VideoProgressError(
      'Request body must contain only videoId, positionSeconds, durationSeconds, playbackState, playbackSessionVersion, and sampleSequence.',
    )
  }
  validateVideoId(body.videoId)
  if (
    typeof body.positionSeconds !== 'number' ||
    !Number.isFinite(body.positionSeconds) ||
    body.positionSeconds < 0
  ) {
    throw new VideoProgressError('positionSeconds must be a non-negative number.')
  }
  if (
    typeof body.durationSeconds !== 'number' ||
    !Number.isFinite(body.durationSeconds) ||
    body.durationSeconds < MIN_VIDEO_DURATION_SECONDS ||
    body.durationSeconds > MAX_VIDEO_DURATION_SECONDS
  ) {
    throw new VideoProgressError(
      `durationSeconds must be between ${MIN_VIDEO_DURATION_SECONDS} seconds and 48 hours.`,
    )
  }
  if (body.positionSeconds > body.durationSeconds) {
    throw new VideoProgressError('positionSeconds cannot exceed durationSeconds.')
  }
  if (!['playing', 'paused'].includes(body.playbackState)) {
    throw new VideoProgressError('playbackState must be playing or paused.')
  }
  if (!Number.isSafeInteger(body.playbackSessionVersion) || body.playbackSessionVersion < 1) {
    throw new VideoProgressError('playbackSessionVersion must be a valid playback session.')
  }
  if (!Number.isSafeInteger(body.sampleSequence) || body.sampleSequence < 1) {
    throw new VideoProgressError('sampleSequence must be a positive integer.')
  }

  return {
    videoId: body.videoId,
    positionSeconds: body.positionSeconds,
    durationSeconds: body.durationSeconds,
    playbackState: body.playbackState,
    playbackSessionVersion: body.playbackSessionVersion,
    sampleSequence: body.sampleSequence,
  }
}

function parseVideoIds(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new VideoProgressError('videoIds must contain at least one YouTube video ID.')
  }
  const videoIds = [...new Set(value.split(','))]
  if (
    videoIds.length > 100 ||
    videoIds.some((videoId) => !VIDEO_ID_PATTERN.test(videoId))
  ) {
    throw new VideoProgressError('videoIds must contain up to 100 valid YouTube video IDs.')
  }
  return videoIds
}

function serializeVideoProgress(record) {
  const storedWatchedSecondBuckets = Array.isArray(record.watchedSecondBuckets)
    ? record.watchedSecondBuckets
    : []
  const durationSeconds = record.durationSeconds || record.durationCandidateSeconds || 0
  const watchedSecondBuckets = record.durationValidated
    ? storedWatchedSecondBuckets.filter((second) => (
      Number.isInteger(second) && second >= 0 && second < durationSeconds
    ))
    : []
  const watchedSeconds = record.durationValidated ? watchedSecondBuckets.length : 0
  const watchedPercentage = record.durationValidated && durationSeconds > 0
    ? Math.floor((watchedSeconds / durationSeconds) * 100)
    : 0
  return {
    videoId: record.videoId,
    positionSeconds: Math.min(record.positionSeconds || 0, durationSeconds || Infinity),
    durationSeconds,
    watchedSeconds,
    watchedPercentage,
    isWatched: record.durationValidated &&
      watchedPercentage >= WATCHED_PERCENTAGE_THRESHOLD,
    durationValidated: record.durationValidated === true,
    lastWatchedAt: record.lastWatchedAt,
    playbackSessionVersion: record.playbackSessionVersion || 0,
    lastSampleSequence: record.lastSampleSequence || 0,
  }
}

async function listVideoProgress(studentId, videoIds, ProgressModel) {
  const records = await ProgressModel.find({
    student: studentId,
    videoId: { $in: videoIds },
  })
    .select(VIDEO_PROGRESS_FIELDS.join(' '))
    .lean()
  return records.map(serializeVideoProgress)
}

function getDurationState(record, sample, receivedAt, canCountSample) {
  const previousCandidate = record.durationCandidateSeconds
  const isConsistent = Number.isFinite(previousCandidate) &&
    Math.abs(sample.durationSeconds - previousCandidate) <= DURATION_TOLERANCE_SECONDS
  if (!isConsistent) {
    return {
      durationCandidateSeconds: sample.durationSeconds,
      durationSampleCount: sample.playbackState === 'playing' ? 1 : 0,
      durationValidationStartedAt: sample.playbackState === 'playing' ? receivedAt : null,
      durationValidated: record.durationValidated === true,
      durationSeconds: record.durationValidated === true
        ? record.durationSeconds
        : sample.durationSeconds,
      reset: true,
    }
  }

  const isRevalidating = record.durationValidated === true &&
    Math.abs(previousCandidate - record.durationSeconds) > DURATION_TOLERANCE_SECONDS
  let durationSampleCount = record.durationSampleCount || 0
  let durationValidationStartedAt = record.durationValidationStartedAt || null
  if (sample.playbackState === 'playing' && canCountSample) {
    if (durationSampleCount === 0) {
      durationSampleCount = 1
      durationValidationStartedAt = receivedAt
    } else {
      durationSampleCount += 1
    }
  }
  const candidateValidated = durationSampleCount >= REQUIRED_DURATION_SAMPLES &&
    durationValidationStartedAt &&
    (receivedAt - new Date(durationValidationStartedAt)) / 1000 >=
      REQUIRED_DURATION_VALIDATION_SECONDS
  const previouslyValidated = record.durationValidated === true && !isRevalidating
  const validated = previouslyValidated || candidateValidated
  const revalidationCompleted = !previouslyValidated && candidateValidated
  return {
    durationCandidateSeconds: previousCandidate,
    durationSampleCount,
    durationValidationStartedAt,
    durationValidated: validated,
    durationSeconds: revalidationCompleted
      ? previousCandidate
      : record.durationValidated === true
        ? record.durationSeconds
        : previousCandidate,
    reset: isRevalidating || revalidationCompleted,
  }
}

function getNewBuckets(record, sample, receivedAt, durationState, sequenceGap) {
  if (
    durationState.reset ||
    sequenceGap ||
    sample.playbackState !== 'playing' ||
    record.lastSamplePlaybackState !== 'playing' ||
    !record.lastSampleAt ||
    !Number.isFinite(record.lastSamplePositionSeconds)
  ) {
    return { buckets: [], resetBaseline: true }
  }

  const elapsedSeconds = (receivedAt - new Date(record.lastSampleAt)) / 1000
  if (
    !record.durationValidated ||
    !durationState.durationValidated ||
    !Number.isFinite(record.lastSamplePositionSeconds)
  ) {
    return {
      buckets: [],
      resetBaseline: durationState.durationValidated || elapsedSeconds > MAX_SAMPLE_INTERVAL_SECONDS,
    }
  }
  const advancedSeconds = sample.positionSeconds - record.lastSamplePositionSeconds
  if (elapsedSeconds < MIN_SAMPLE_INTERVAL_SECONDS) {
    return { buckets: [], resetBaseline: false }
  }
  if (
    elapsedSeconds > MAX_SAMPLE_INTERVAL_SECONDS ||
    advancedSeconds <= 0 ||
    advancedSeconds > elapsedSeconds
  ) {
    return { buckets: [], resetBaseline: true }
  }

  const firstFullyPlayedSecond = Math.ceil(record.lastSamplePositionSeconds)
  const endOfFullyPlayedSeconds = Math.floor(sample.positionSeconds)
  const buckets = []
  for (
    let second = firstFullyPlayedSecond;
    second < endOfFullyPlayedSeconds;
    second += 1
  ) {
    if (second < durationState.durationSeconds) buckets.push(second)
  }
  return { buckets, resetBaseline: true }
}

function getCreditEligibilityOutcome(record, sample, durationState, sequenceGap, elapsedSeconds, credit) {
  if (durationState.reset) return 'duration_changed_or_reset'
  if (sequenceGap) return 'sample_sequence_gap'
  if (sample.playbackState !== 'playing') return 'sample_not_playing'
  if (record.lastSamplePlaybackState !== 'playing') return 'previous_sample_not_playing'
  if (!record.lastSampleAt || !Number.isFinite(record.lastSamplePositionSeconds)) {
    return 'missing_playback_baseline'
  }
  if (!record.durationValidated || !durationState.durationValidated) {
    return 'duration_not_validated'
  }
  if (elapsedSeconds < MIN_SAMPLE_INTERVAL_SECONDS) return 'server_interval_too_short'
  const positionAdvance = sample.positionSeconds - record.lastSamplePositionSeconds
  if (elapsedSeconds > MAX_SAMPLE_INTERVAL_SECONDS) return 'server_interval_too_long'
  if (positionAdvance <= 0) return 'no_forward_position_advance'
  if (positionAdvance > elapsedSeconds) return 'position_advanced_faster_than_server_time'
  if (credit.buckets.length === 0) return 'no_new_full_second_bucket'
  return 'eligible_for_credit'
}

async function startVideoProgressSession(studentId, input, ProgressModel, now = () => new Date()) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== 1 ||
    !Object.hasOwn(input, 'videoId')
  ) {
    throw new VideoProgressError('Request body must contain only videoId.')
  }
  const videoId = validateVideoId(input.videoId)
  const startedAt = now()
  const filter = { student: studentId, videoId }
  const update = {
    $inc: { playbackSessionVersion: 1 },
    $set: { lastSampleSequence: 0 },
    $unset: { lastSampleAt: 1, lastSamplePositionSeconds: 1, lastSamplePlaybackState: 1 },
    $setOnInsert: {
      student: studentId,
      videoId,
      positionSeconds: 0,
      durationSeconds: 0,
      durationCandidateSeconds: 0,
      durationSampleCount: 0,
      durationValidated: false,
      watchedSecondBuckets: [],
      lastWatchedAt: startedAt,
    },
  }
  let query = ProgressModel.findOneAndUpdate(
    filter,
    update,
    { new: true, upsert: true, runValidators: true },
  )
  let record
  try {
    record = await query.select('videoId playbackSessionVersion').lean()
  } catch (error) {
    if (error.code !== 11000) throw error
    query = ProgressModel.findOneAndUpdate(
      filter,
      update,
      { new: true, runValidators: true },
    )
    record = await query.select('videoId playbackSessionVersion').lean()
  }
  if (!record) throw new VideoProgressError('Could not start the playback session.', 409)
  return { videoId: record.videoId, playbackSessionVersion: record.playbackSessionVersion }
}

async function saveVideoProgress(studentId, input, ProgressModel, now = () => new Date()) {
  const sample = validateVideoProgressInput(input)
  const receivedAt = now()

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const record = await ProgressModel.findOne({ student: studentId, videoId: sample.videoId })
      .lean()
    if (!record || record.playbackSessionVersion !== sample.playbackSessionVersion) {
      logPlaybackDiagnostic({
        sampleSequence: sample.sampleSequence,
        sessionVersionMatches: Boolean(
          record && record.playbackSessionVersion === sample.playbackSessionVersion,
        ),
        requestPlaybackSessionVersion: sample.playbackSessionVersion,
        storedPlaybackSessionVersion: record?.playbackSessionVersion ?? null,
        requestPlaybackState: sample.playbackState,
        requestPositionSeconds: sample.positionSeconds,
        requestDurationSeconds: sample.durationSeconds,
        eligibilityOutcome: 'missing_record_or_stale_session',
      })
      throw new VideoProgressError('The playback session is no longer current.', 409)
    }
    const lastSequence = record.lastSampleSequence || 0
    const watchedSecondsBefore = record.durationValidated
      ? (record.watchedSecondBuckets || []).length
      : 0
    if (sample.sampleSequence <= lastSequence) {
      logPlaybackDiagnostic({
        sampleSequence: sample.sampleSequence,
        previousSampleSequence: lastSequence,
        requestPlaybackSessionVersion: sample.playbackSessionVersion,
        sessionVersionMatches: true,
        requestPlaybackState: sample.playbackState,
        previousPlaybackState: record.lastSamplePlaybackState || null,
        requestPositionSeconds: sample.positionSeconds,
        previousPositionSeconds: record.lastSamplePositionSeconds ?? null,
        requestDurationSeconds: sample.durationSeconds,
        previousDurationSeconds: record.durationSeconds,
        serverTimeIntervalSeconds: record.lastSampleAt
          ? (receivedAt - new Date(record.lastSampleAt)) / 1000
          : null,
        eligibilityOutcome: 'duplicate_or_out_of_order_sequence',
        watchedSecondsBefore,
        watchedSecondsAfter: watchedSecondsBefore,
      })
      return serializeVideoProgress(record)
    }
    if (record.lastWatchedAt && receivedAt < new Date(record.lastWatchedAt)) {
      logPlaybackDiagnostic({
        sampleSequence: sample.sampleSequence,
        previousSampleSequence: lastSequence,
        requestPlaybackSessionVersion: sample.playbackSessionVersion,
        sessionVersionMatches: true,
        requestPlaybackState: sample.playbackState,
        previousPlaybackState: record.lastSamplePlaybackState || null,
        requestPositionSeconds: sample.positionSeconds,
        previousPositionSeconds: record.lastSamplePositionSeconds ?? null,
        requestDurationSeconds: sample.durationSeconds,
        previousDurationSeconds: record.durationSeconds,
        serverTimeIntervalSeconds: record.lastSampleAt
          ? (receivedAt - new Date(record.lastSampleAt)) / 1000
          : null,
        eligibilityOutcome: 'server_timestamp_older_than_record',
        watchedSecondsBefore,
        watchedSecondsAfter: watchedSecondsBefore,
      })
      return serializeVideoProgress(record)
    }

    const sequenceGap = sample.sampleSequence !== lastSequence + 1
    const elapsedFromLastSample = record.lastSampleAt
      ? (receivedAt - new Date(record.lastSampleAt)) / 1000
      : 0
    const canCountDurationSample = !sequenceGap &&
      record.lastSamplePlaybackState === 'playing' &&
      elapsedFromLastSample >= MIN_SAMPLE_INTERVAL_SECONDS &&
      elapsedFromLastSample <= MAX_SAMPLE_INTERVAL_SECONDS &&
      Number.isFinite(record.lastSamplePositionSeconds) &&
      sample.positionSeconds > record.lastSamplePositionSeconds &&
      sample.positionSeconds - record.lastSamplePositionSeconds <= elapsedFromLastSample
    const durationState = getDurationState(
      record,
      sample,
      receivedAt,
      canCountDurationSample || !record.durationSampleCount,
    )
    const credit = getNewBuckets(record, sample, receivedAt, durationState, sequenceGap)
    const update = {
      $set: {
        positionSeconds: sample.positionSeconds,
        durationSeconds: durationState.durationSeconds,
        durationCandidateSeconds: durationState.durationCandidateSeconds,
        durationSampleCount: durationState.durationSampleCount,
        durationValidationStartedAt: durationState.durationValidationStartedAt,
        durationValidated: durationState.durationValidated,
        lastSampleSequence: sample.sampleSequence,
        lastSamplePlaybackState: sample.playbackState,
        lastWatchedAt: record.lastWatchedAt &&
          new Date(record.lastWatchedAt) > receivedAt
          ? record.lastWatchedAt
          : receivedAt,
      },
      $setOnInsert: { student: studentId, videoId: sample.videoId },
    }
    if (credit.resetBaseline || sample.playbackState !== 'playing' || sequenceGap) {
      update.$set.lastSampleAt = receivedAt
      update.$set.lastSamplePositionSeconds = sample.positionSeconds
    } else if (!record.lastSampleAt) {
      update.$set.lastSampleAt = receivedAt
      update.$set.lastSamplePositionSeconds = sample.positionSeconds
    } else {
      update.$set.lastSampleAt = record.lastSampleAt
      update.$set.lastSamplePositionSeconds = record.lastSamplePositionSeconds
    }
    if (credit.buckets.length && !durationState.reset) {
      update.$addToSet = { watchedSecondBuckets: { $each: credit.buckets } }
    }

    const updated = await ProgressModel.findOneAndUpdate(
      {
        student: studentId,
        videoId: sample.videoId,
        playbackSessionVersion: sample.playbackSessionVersion,
        lastSampleSequence: lastSequence,
      },
      update,
      { new: true, runValidators: true },
    )
      .select(VIDEO_PROGRESS_FIELDS.join(' '))
      .lean()
    if (updated) {
      const savedProgress = serializeVideoProgress(updated)
      const eligibilityOutcome = getCreditEligibilityOutcome(
        record,
        sample,
        durationState,
        sequenceGap,
        elapsedFromLastSample,
        credit,
      )
      logPlaybackDiagnostic({
        sampleSequence: sample.sampleSequence,
        previousSampleSequence: lastSequence,
        savedSampleSequence: savedProgress.lastSampleSequence,
        requestPlaybackSessionVersion: sample.playbackSessionVersion,
        savedPlaybackSessionVersion: savedProgress.playbackSessionVersion,
        sessionVersionMatches: updated.playbackSessionVersion === sample.playbackSessionVersion,
        requestPlaybackState: sample.playbackState,
        previousPlaybackState: record.lastSamplePlaybackState || null,
        requestPositionSeconds: sample.positionSeconds,
        previousPositionSeconds: record.lastSamplePositionSeconds ?? null,
        requestDurationSeconds: sample.durationSeconds,
        previousDurationSeconds: record.durationSeconds,
        serverTimeIntervalSeconds: record.lastSampleAt ? elapsedFromLastSample : null,
        positionAdvanceSeconds: Number.isFinite(record.lastSamplePositionSeconds)
          ? sample.positionSeconds - record.lastSamplePositionSeconds
          : null,
        durationValidatedBefore: record.durationValidated === true,
        durationValidatedAfter: updated.durationValidated === true,
        eligibilityOutcome: eligibilityOutcome === 'eligible_for_credit' &&
          savedProgress.watchedSeconds <= watchedSecondsBefore
          ? 'eligible_but_no_new_unique_seconds'
          : eligibilityOutcome,
        watchedSecondsBefore,
        watchedSecondsAfter: savedProgress.watchedSeconds,
      })
      return savedProgress
    }
  }
  throw new VideoProgressError('Playback progress changed concurrently; retry the sample.', 409)
}

module.exports = {
  DURATION_TOLERANCE_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  MIN_VIDEO_DURATION_SECONDS,
  WATCHED_PERCENTAGE_THRESHOLD,
  VideoProgressError,
  listVideoProgress,
  parseVideoIds,
  saveVideoProgress,
  startVideoProgressSession,
  validateVideoProgressInput,
}
