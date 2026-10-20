import { useEffect, useRef } from 'react'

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
  onProgressSave,
  onProgressError,
}) {
  const hostRef = useRef(null)
  const initialSecondsRef = useRef(initialSeconds)
  const callbacksRef = useRef({ onProgressSave, onProgressError })

  useEffect(() => {
    callbacksRef.current = { onProgressSave, onProgressError }
  }, [onProgressSave, onProgressError])

  useEffect(() => {
    let player
    let saveTimer
    let saving = false
    let pendingProgress
    let disposed = false

    async function persistProgress(progress) {
      saving = true
      try {
        await callbacksRef.current.onProgressSave(progress)
      } catch (error) {
        callbacksRef.current.onProgressError(error.message)
      } finally {
        saving = false
        if (pendingProgress) {
          const latestProgress = pendingProgress
          pendingProgress = undefined
          persistProgress(latestProgress)
        }
      }
    }

    function savePosition() {
      if (!authenticated || !player) return
      const durationSeconds = player.getDuration()
      const currentTime = player.getCurrentTime()
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(currentTime)) return

      const progress = {
        videoId,
        positionSeconds: Math.min(currentTime, durationSeconds),
        durationSeconds,
      }
      if (saving) pendingProgress = progress
      else persistProgress(progress)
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
        player = new youtube.Player(hostRef.current, {
          videoId,
          playerVars: {
            autoplay: 1,
            origin: window.location.origin,
            playsinline: 1,
            start: Math.floor(resumeAt),
          },
          events: {
            onReady(event) {
              if (resumeAt > 0) event.target.seekTo(resumeAt, true)
              event.target.playVideo()
            },
            onStateChange(event) {
              if (event.data === youtube.PlayerState.PLAYING) {
                clearSaveTimer()
                saveTimer = window.setInterval(savePosition, 10000)
              } else {
                clearSaveTimer()
                if (
                  event.data === youtube.PlayerState.PAUSED ||
                  event.data === youtube.PlayerState.ENDED
                ) {
                  savePosition()
                }
              }
            },
            onError() {
              callbacksRef.current.onProgressError(`YouTube could not play "${title}".`)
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
      savePosition()
      player?.destroy()
    }
  }, [authenticated, title, videoId])

  return <div className="roadmap-video-player" ref={hostRef} />
}

export default YouTubeProgressPlayer
