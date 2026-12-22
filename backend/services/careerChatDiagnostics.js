const fileSystem = require('node:fs/promises')
const path = require('node:path')

const DEFAULT_MAX_BYTES = 1024 * 1024
const MIN_MAX_BYTES = 512
const LOG_FILE_NAME = 'career-chat.log'

function safeLabel(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(value)
    ? value
    : 'unknown'
}

function safeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function createCareerChatDiagnostics({
  directory = path.join(__dirname, '..', 'logs'),
  maxBytes = DEFAULT_MAX_BYTES,
  fs = fileSystem,
  now = () => new Date(),
} = {}) {
  const boundedMaxBytes = Number.isSafeInteger(maxBytes) && maxBytes >= MIN_MAX_BYTES
    ? maxBytes
    : DEFAULT_MAX_BYTES
  const currentFile = path.join(directory, LOG_FILE_NAME)
  const backupFile = `${currentFile}.1`
  let writes = Promise.resolve()

  async function appendRotatingLine(line) {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 })
    const lineBytes = Buffer.byteLength(line, 'utf8')
    try {
      const current = await fs.stat(currentFile)
      if (current.size + lineBytes > boundedMaxBytes) {
        await fs.rm(backupFile, { force: true })
        await fs.rename(currentFile, backupFile)
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    await fs.appendFile(currentFile, line, { encoding: 'utf8', mode: 0o600 })
  }

  function write(event, fields) {
    try {
      const line = `${JSON.stringify({ timestamp: now().toISOString(), event, ...fields })}\n`
      writes = writes.then(() => appendRotatingLine(line)).catch(() => {})
      return writes
    } catch {
      return Promise.resolve()
    }
  }

  return {
    logAttempt({ stage, reason, attempt, elapsedMs, outputEmpty } = {}) {
      return write('attempt', {
        stage: safeLabel(stage),
        reason: safeLabel(reason),
        attempt: safeInteger(attempt),
        elapsedMs: safeInteger(elapsedMs),
        outputEmpty: typeof outputEmpty === 'boolean' || outputEmpty === 'unknown'
          ? outputEmpty
          : 'unknown',
      })
    },
    logFallback({ stage, reason, attempts, elapsedMs, httpStatus } = {}) {
      return write('fallback', {
        stage: safeLabel(stage),
        reason: safeLabel(reason),
        attempts: safeInteger(attempts),
        elapsedMs: safeInteger(elapsedMs),
        httpStatus: Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599
          ? httpStatus
          : 'none',
      })
    },
    flush() {
      return writes
    },
  }
}

module.exports = { createCareerChatDiagnostics }
