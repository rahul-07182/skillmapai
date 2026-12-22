export const MIN_TRACKABLE_VIDEO_DURATION_SECONDS = 30
export const MAX_TRACKABLE_VIDEO_DURATION_SECONDS = 48 * 60 * 60
export const YOUTUBE_DURATION_POLL_INTERVAL_MS = 1000
export const YOUTUBE_DURATION_POLL_ATTEMPTS = 20

export function isValidYouTubeDuration(durationSeconds) {
  return Number.isFinite(durationSeconds) &&
    durationSeconds >= MIN_TRACKABLE_VIDEO_DURATION_SECONDS &&
    durationSeconds <= MAX_TRACKABLE_VIDEO_DURATION_SECONDS
}

export function pollForYouTubeDuration(
  getDuration,
  onDuration,
  onTimeout,
  {
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
    intervalMs = YOUTUBE_DURATION_POLL_INTERVAL_MS,
    maxAttempts = YOUTUBE_DURATION_POLL_ATTEMPTS,
  } = {},
) {
  let attempts = 0
  let timeoutId
  let cancelled = false

  function poll() {
    if (cancelled) return
    attempts += 1
    const durationSeconds = getDuration()
    if (isValidYouTubeDuration(durationSeconds)) {
      onDuration(durationSeconds)
      return
    }
    if (attempts >= maxAttempts) {
      onTimeout()
      return
    }
    timeoutId = setTimeoutFn(poll, intervalMs)
  }

  timeoutId = setTimeoutFn(poll, 0)
  return () => {
    cancelled = true
    if (timeoutId !== undefined) clearTimeoutFn(timeoutId)
  }
}
