import { useEffect, useRef, useState } from 'react'
import { getYouTubePlayerError } from './youtubePlayerErrors'
import {
  createProgressSampleQueue,
  PROGRESS_SAMPLE_INTERVAL_MS,
} from './progressSampleQueue'
import {
  isValidYouTubeDuration,
  pollForYouTubeDuration,
} from './youtubeDuration'

let iframeApiPromise

function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (iframeApiPromise) return iframeApiPromise

  iframeApiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      try {
        previousCallback?.()
      } finally {
        if (window.YT?.Player) resolve(window.YT)
        else {
          iframeApiPromise = null
          reject(new Error('The YouTube player API did not initialize.'))
        }
      }
    }

    let script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]')
    if (!script) {
      script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.onerror = () => {
        iframeApiPromise = null
        script.remove()
        reject(new Error('Could not load the YouTube player API.'))
      }
      document.head.append(script)
    }
  })

  return iframeApiPromise
}

function YouTubeProgressPlayer({
  videoId,
  title,
  initialSeconds,
  authenticated,
  onProgressSessionStart,
  onProgressSave,
  onProgressError,
  onDurationStatusChange,
}) {
  const hostRef = useRef(null)
  const initialSecondsRef = useRef(initialSeconds)
  const callbacksRef = useRef({
    onProgressSessionStart,
    onProgressSave,
    onProgressError,
    onDurationStatusChange,
  })
  const [playerError, setPlayerError] = useState('')
  const [trackingError, setTrackingError] = useState('')
  const [durationError, setDurationError] = useState('')
  const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`

  useEffect(() => {
    callbacksRef.current = {
      onProgressSessionStart,
      onProgressSave,
      onProgressError,
      onDurationStatusChange,
    }
  }, [onProgressSessionStart, onProgressSave, onProgressError, onDurationStatusChange])

  useEffect(() => {
    let player
    let saveTimer
    let stopDurationPolling
    let disposed = false
    let playbackSessionVersion
    let durationTimedOut = false

    const enqueueProgress = createProgressSampleQueue(
      (progress) => callbacksRef.current.onProgressSave(progress),
      (message) => callbacksRef.current.onProgressError(message),
    )

    function savePosition(playbackState = 'playing') {
      if (!authenticated || !player || !playbackSessionVersion) return
      const durationSeconds = player.getDuration()
      const currentTime = player.getCurrentTime()
      if (
        !isValidYouTubeDuration(durationSeconds) ||
        !Number.isFinite(currentTime) ||
        currentTime < 0
      ) return
      if (durationTimedOut) {
        durationTimedOut = false
        setDurationError('')
        callbacksRef.current.onDurationStatusChange?.(false)
      }

      const progress = {
        videoId,
        positionSeconds: Math.min(currentTime, durationSeconds),
        durationSeconds,
        playbackState,
        playbackSessionVersion,
      }
      enqueueProgress(progress)
    }

    function clearSaveTimer() {
      if (saveTimer) {
        window.clearInterval(saveTimer)
        saveTimer = undefined
      }
    }

    loadYouTubeIframeApi()
      .then((youtube) => {
        if (disposed || !hostRef.current) return
        const resumeAt = initialSecondsRef.current
        const iframe = document.createElement('iframe')
        iframe.referrerPolicy = 'strict-origin-when-cross-origin'
        iframe.title = title
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
        iframe.allowFullscreen = true
        iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}&autoplay=${authenticated ? 0 : 1}&playsinline=1&start=${Math.floor(resumeAt)}`
        hostRef.current.replaceChildren(iframe)
        player = new youtube.Player(iframe, {
          playerVars: {
            autoplay: authenticated ? 0 : 1,
            origin: window.location.origin,
            playsinline: 1,
            start: Math.floor(resumeAt),
          },
          events: {
            async onReady(event) {
              if (authenticated) {
                try {
                  playbackSessionVersion = await callbacksRef.current.onProgressSessionStart(videoId)
                  if (!disposed) setTrackingError('')
                } catch (error) {
                  const message = `Playback can continue, but progress tracking could not start. No new watch progress will be recorded. ${error.message}`
                  if (!disposed) {
                    setTrackingError(message)
                    callbacksRef.current.onProgressError(message)
                  }
                }
              }
              if (disposed) return
              if (resumeAt > 0) event.target.seekTo(resumeAt, true)
              event.target.playVideo()
              stopDurationPolling = pollForYouTubeDuration(
                () => event.target.getDuration(),
                () => {
                  if (disposed) return
                  setDurationError('')
                  durationTimedOut = false
                  callbacksRef.current.onDurationStatusChange?.(false)
                },
                () => {
                  if (disposed) return
                  durationTimedOut = true
                  const message = 'YouTube has not provided a valid video duration yet. Progress will start once duration is available; close and reopen the video to retry if it remains stuck.'
                  setDurationError(message)
                  callbacksRef.current.onDurationStatusChange?.(true)
                },
              )
            },
            onStateChange(event) {
              if (event.data === youtube.PlayerState.PLAYING) {
                clearSaveTimer()
                savePosition('playing')
                saveTimer = window.setInterval(
                  () => savePosition('playing'),
                  PROGRESS_SAMPLE_INTERVAL_MS,
                )
              } else {
                clearSaveTimer()
                if (
                  event.data === youtube.PlayerState.PAUSED ||
                  event.data === youtube.PlayerState.ENDED ||
                  event.data === youtube.PlayerState.BUFFERING
                ) {
                  savePosition('paused')
                }
              }
            },
            onError(event) {
              if (disposed) return
              clearSaveTimer()
              const message = getYouTubePlayerError(event.data)
              setPlayerError(message)
              callbacksRef.current.onProgressError(`${message} Use “Open on YouTube” to watch this video.`)
            },
          },
        })
      })
      .catch((error) => {
        if (!disposed) callbacksRef.current.onProgressError(error.message)
      })

    return () => {
      disposed = true
      clearSaveTimer()
      stopDurationPolling?.()
      callbacksRef.current.onDurationStatusChange?.(false)
      savePosition('paused')
      player?.destroy()
    }
  }, [authenticated, title, videoId])

  return (
    <>
      <div className="roadmap-video-player" ref={hostRef} />
      {trackingError && <p className="roadmap-video-feedback roadmap-error" role="alert">{trackingError}</p>}
      {durationError && <p className="roadmap-video-feedback roadmap-error" role="alert">{durationError}</p>}
      {playerError && (
        <p className="roadmap-video-feedback roadmap-error" role="alert">
          {playerError}{' '}
          <a href={youtubeUrl} target="_blank" rel="noreferrer">Open on YouTube</a>
        </p>
      )}
    </>
  )
}

export default YouTubeProgressPlayer
