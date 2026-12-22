const test = require('node:test')
const assert = require('node:assert/strict')
const fileSystem = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { createCareerChatDiagnostics } = require('../services/careerChatDiagnostics')

async function makeTemporaryDirectory(t) {
  const directory = await fileSystem.mkdtemp(path.join(os.tmpdir(), 'skillmap-career-chat-'))
  t.after(() => fileSystem.rm(directory, { recursive: true, force: true }))
  return directory
}

test('writes timestamped allowlisted attempt and fallback metadata', async (t) => {
  const directory = await makeTemporaryDirectory(t)
  const diagnostics = createCareerChatDiagnostics({
    directory,
    now: () => new Date('2026-10-26T12:34:56.000Z'),
  })

  diagnostics.logAttempt({
    stage: 'answer_validation',
    reason: 'unrequested_plan_timeframe',
    attempt: 2,
    elapsedMs: 3100,
    outputEmpty: false,
  })
  diagnostics.logFallback({
    stage: 'answer_validation',
    reason: 'unrequested_plan_timeframe',
    attempts: 2,
    elapsedMs: 6200,
    httpStatus: null,
  })
  await diagnostics.flush()

  const lines = (await fileSystem.readFile(path.join(directory, 'career-chat.log'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.deepEqual(lines, [
    {
      timestamp: '2026-10-26T12:34:56.000Z',
      event: 'attempt',
      stage: 'answer_validation',
      reason: 'unrequested_plan_timeframe',
      attempt: 2,
      elapsedMs: 3100,
      outputEmpty: false,
    },
    {
      timestamp: '2026-10-26T12:34:56.000Z',
      event: 'fallback',
      stage: 'answer_validation',
      reason: 'unrequested_plan_timeframe',
      attempts: 2,
      elapsedMs: 6200,
      httpStatus: 'none',
    },
  ])
})

test('discards prompts, generated text, credentials, and student identifiers', async (t) => {
  const directory = await makeTemporaryDirectory(t)
  const diagnostics = createCareerChatDiagnostics({ directory })
  const privateValues = [
    'private prompt canary',
    'private generated answer canary',
    'secret token canary',
    'student id canary',
    'private profile canary',
  ]

  diagnostics.logAttempt({
    stage: 'answer_validation',
    reason: 'accepted',
    attempt: 1,
    elapsedMs: 10,
    outputEmpty: false,
    prompt: privateValues[0],
    response: privateValues[1],
    token: privateValues[2],
    studentId: privateValues[3],
    profile: privateValues[4],
  })
  await diagnostics.flush()

  const contents = await fileSystem.readFile(path.join(directory, 'career-chat.log'), 'utf8')
  for (const value of privateValues) assert.equal(contents.includes(value), false)
})

test('rotates the bounded diagnostic file once at the configured size', async (t) => {
  const directory = await makeTemporaryDirectory(t)
  const diagnostics = createCareerChatDiagnostics({
    directory,
    maxBytes: 512,
    now: () => new Date('2026-10-26T12:34:56.000Z'),
  })

  for (let attempt = 1; attempt <= 8; attempt += 1) {
    diagnostics.logAttempt({
      stage: 'answer_validation',
      reason: 'accepted',
      attempt,
      elapsedMs: 10,
      outputEmpty: false,
    })
  }
  await diagnostics.flush()

  const currentFile = path.join(directory, 'career-chat.log')
  const backupFile = `${currentFile}.1`
  const currentStats = await fileSystem.stat(currentFile)
  const backupStats = await fileSystem.stat(backupFile)
  assert.ok(currentStats.size <= 512)
  assert.ok(backupStats.size <= 512)
  assert.ok(currentStats.size > 0)
  assert.ok(backupStats.size > 0)
})

test('swallows diagnostic directory and file write failures', async () => {
  const diagnostics = createCareerChatDiagnostics({
    directory: path.join(os.tmpdir(), 'skillmap-career-chat-write-failure'),
    fs: {
      async mkdir() { throw new Error('disk failure') },
    },
  })

  assert.doesNotThrow(() => diagnostics.logAttempt({
    stage: 'answer_validation',
    reason: 'accepted',
    attempt: 1,
    elapsedMs: 5,
    outputEmpty: false,
  }))
  await assert.doesNotReject(diagnostics.flush())
})
