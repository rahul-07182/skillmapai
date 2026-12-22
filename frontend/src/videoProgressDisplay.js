export function getVideoProgressDisplay(progress, state) {
  if (state !== 'ready') {
    const messages = {
      loading: 'Loading progress…',
      error: 'Progress unavailable',
      durationUnavailable: 'Video duration unavailable',
      signedOut: 'Sign in to view progress',
      sessionError: 'Could not verify sign-in',
      sessionLoading: 'Checking sign-in…',
    }
    return {
      label: messages[state] || 'Progress unavailable',
      percentage: null,
      playbackPosition: '',
      duration: '',
      isWatched: false,
    }
  }

  if (!progress) {
    return {
      label: 'Not started',
      percentage: 0,
      playbackPosition: '',
      duration: '',
      isWatched: false,
    }
  }

  if (progress.durationValidated === false) {
    return {
      label: 'Checking video duration',
      percentage: null,
      playbackPosition: '',
      duration: '',
      isWatched: false,
    }
  }

  const watchedPercentage = Number.isFinite(progress.watchedSeconds) &&
      Number.isFinite(progress.durationSeconds) &&
      progress.durationSeconds > 0
    ? (progress.watchedSeconds / progress.durationSeconds) * 100
    : NaN
  if (
    progress.durationValidated !== true ||
    !Number.isFinite(progress.positionSeconds) ||
    !Number.isFinite(progress.durationSeconds) ||
    progress.positionSeconds < 0 ||
    progress.durationSeconds < 30 ||
    progress.durationSeconds > 172800 ||
    progress.positionSeconds > progress.durationSeconds ||
    !Number.isSafeInteger(progress.watchedSeconds) ||
    progress.watchedSeconds < 0 ||
    progress.watchedSeconds > progress.durationSeconds ||
    !Number.isFinite(watchedPercentage) ||
    watchedPercentage < 0 ||
    watchedPercentage > 100
  ) {
    return {
      label: 'Progress unavailable',
      percentage: null,
      playbackPosition: '',
      duration: '',
      isWatched: false,
    }
  }

  if (
    progress.watchedPercentage !== Math.floor(watchedPercentage) ||
    progress.isWatched !== (progress.watchedPercentage >= 80)
  ) {
    return {
      label: 'Progress unavailable',
      percentage: null,
      playbackPosition: '',
      duration: '',
      isWatched: false,
    }
  }

  const percentage = watchedPercentage === 0
    ? 0
    : Math.round(watchedPercentage * 10) / 10
  const percentageLabel = percentage === 0 ? '0' : percentage.toFixed(1)
  const isWatched = progress.isWatched === true
  return {
    label: isWatched ? `Watched · ${percentageLabel}%` : `${percentageLabel}% watched`,
    percentage,
    playbackPosition: progress.positionSeconds,
    duration: progress.durationSeconds,
    isWatched,
  }
}

export function isValidVideoProgressRecord(item, requestedVideoIds) {
  if (
    typeof item?.videoId !== 'string' ||
    !requestedVideoIds.includes(item.videoId) ||
    !Number.isFinite(item.positionSeconds) ||
    item.positionSeconds < 0 ||
    !Number.isFinite(item.durationSeconds) ||
    item.durationSeconds < 0 ||
    (item.durationSeconds > 0 &&
      (item.durationSeconds < 30 || item.durationSeconds > 172800)) ||
    typeof item.durationValidated !== 'boolean' ||
    item.positionSeconds > item.durationSeconds ||
    !Number.isSafeInteger(item.watchedSeconds) ||
    item.watchedSeconds < 0 ||
    item.watchedSeconds > item.durationSeconds ||
    !Number.isFinite(item.watchedPercentage) ||
    item.watchedPercentage < 0 ||
    item.watchedPercentage > 100 ||
    typeof item.isWatched !== 'boolean'
  ) {
    return false
  }

  if (item.durationSeconds === 0) {
    return item.durationValidated === false &&
      item.positionSeconds === 0 &&
      item.watchedSeconds === 0 &&
      item.watchedPercentage === 0 &&
      item.isWatched === false
  }

  if (item.durationValidated) {
    return item.durationSeconds >= 30 &&
      item.durationSeconds <= 172800 &&
      item.watchedPercentage === Math.floor((item.watchedSeconds / item.durationSeconds) * 100) &&
      item.isWatched === (item.watchedPercentage >= 80)
  }
  return (
    item.watchedSeconds === 0 &&
    item.watchedPercentage === 0 &&
    item.isWatched === false
  )
}

export function mapVideoProgressById(records) {
  const seenVideoIds = new Set()
  for (const record of records) {
    if (seenVideoIds.has(record.videoId)) {
      throw new Error('The server returned duplicate saved video progress.')
    }
    seenVideoIds.add(record.videoId)
  }
  return Object.fromEntries(records.map((record) => [record.videoId, record]))
}
