export function getVideoProgressDisplay(progress, state) {
  if (state !== 'ready') {
    const messages = {
      loading: 'Loading progress…',
      error: 'Progress unavailable',
      signedOut: 'Sign in to view progress',
      sessionError: 'Could not verify sign-in',
      sessionLoading: 'Checking sign-in…',
    }
    return {
      label: messages[state] || 'Progress unavailable',
      percentage: null,
      playbackPosition: '',
      duration: '',
    }
  }

  if (!progress) {
    return {
      label: 'Not started',
      percentage: 0,
      playbackPosition: '',
      duration: '',
    }
  }

  if (
    !Number.isFinite(progress.positionSeconds) ||
    !Number.isFinite(progress.durationSeconds) ||
    progress.positionSeconds < 0 ||
    progress.durationSeconds <= 0 ||
    progress.positionSeconds > progress.durationSeconds
  ) {
    return {
      label: 'Progress unavailable',
      percentage: null,
      playbackPosition: '',
      duration: '',
    }
  }

  const percentage = Math.min(100, Math.floor((progress.positionSeconds / progress.durationSeconds) * 100))
  return {
    label: `${percentage}% watched`,
    percentage,
    playbackPosition: progress.positionSeconds,
    duration: progress.durationSeconds,
  }
}

export function mapVideoProgressById(records) {
  return Object.fromEntries(records.map((record) => [record.videoId, record]))
}
