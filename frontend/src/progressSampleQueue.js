export const PROGRESS_SAMPLE_INTERVAL_MS = 8000

export function createProgressSampleQueue(onSave, onError) {
  let isSaving = false
  let pendingSample
  let sampleSequence = 0

  function dispatch(sample) {
    isSaving = true
    const dispatchedSample = { ...sample, sampleSequence: ++sampleSequence }

    async function save() {
      try {
        await onSave(dispatchedSample)
      } catch (error) {
        onError(error.message)
      } finally {
        isSaving = false
        if (pendingSample) {
          const latestSample = pendingSample
          pendingSample = undefined
          dispatch(latestSample)
        }
      }
    }

    save()
  }

  return function enqueue(sample) {
    if (isSaving) pendingSample = sample
    else dispatch(sample)
  }
}
