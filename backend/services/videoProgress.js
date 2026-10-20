const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/
const MAX_VIDEO_DURATION_SECONDS = 48 * 60 * 60
const VIDEO_PROGRESS_FIELDS = 'videoId positionSeconds durationSeconds lastWatchedAt'

class VideoProgressError extends Error {
  constructor(message, statusCode = 400) {
    super(message)
    this.name = 'VideoProgressError'
    this.statusCode = statusCode
  }
}

function validateVideoProgressInput(body) {
  const fields = ['videoId', 'positionSeconds', 'durationSeconds']
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== fields.length ||
    Object.keys(body).some((field) => !fields.includes(field))
  ) {
    throw new VideoProgressError('Request body must contain only videoId, positionSeconds, and durationSeconds.')
  }
  if (typeof body.videoId !== 'string' || !VIDEO_ID_PATTERN.test(body.videoId)) {
    throw new VideoProgressError('videoId must be a valid YouTube video ID.')
  }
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
    body.durationSeconds <= 0 ||
    body.durationSeconds > MAX_VIDEO_DURATION_SECONDS
  ) {
    throw new VideoProgressError('durationSeconds must be a positive duration no longer than 48 hours.')
  }
  if (body.positionSeconds > body.durationSeconds) {
    throw new VideoProgressError('positionSeconds cannot exceed durationSeconds.')
  }

  return {
    videoId: body.videoId,
    positionSeconds: Math.round(body.positionSeconds),
    durationSeconds: Math.round(body.durationSeconds),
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

async function listVideoProgress(studentId, videoIds, ProgressModel) {
  return ProgressModel.find({
    student: studentId,
    videoId: { $in: videoIds },
  })
    .select(VIDEO_PROGRESS_FIELDS)
    .lean()
}

async function saveVideoProgress(studentId, input, ProgressModel) {
  const progress = validateVideoProgressInput(input)
  return ProgressModel.findOneAndUpdate(
    { student: studentId, videoId: progress.videoId },
    {
      $set: {
        positionSeconds: progress.positionSeconds,
        durationSeconds: progress.durationSeconds,
        lastWatchedAt: new Date(),
      },
      $setOnInsert: {
        student: studentId,
        videoId: progress.videoId,
      },
    },
    { new: true, upsert: true, runValidators: true },
  )
    .select(VIDEO_PROGRESS_FIELDS)
    .lean()
}

module.exports = {
  MAX_VIDEO_DURATION_SECONDS,
  VideoProgressError,
  listVideoProgress,
  parseVideoIds,
  saveVideoProgress,
  validateVideoProgressInput,
}
