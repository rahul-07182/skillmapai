const test = require('node:test')
const assert = require('node:assert/strict')
const {
  DEFAULT_HISTORY_LIMIT,
  MAX_HISTORY_LIMIT,
  listAnalysisHistory,
  saveAnalysis,
} = require('../services/analysisHistory')

test('saves an analysis and returns its id and timestamp', async () => {
  const createdAt = new Date('2026-10-14T12:00:00.000Z')
  const record = { role: 'Frontend Developer', matchPercentage: 50 }
  const saved = await saveAnalysis(record, {
    async create(input) {
      assert.equal(input, record)
      return { _id: { toString: () => 'analysis-id' }, createdAt }
    },
  })

  assert.deepEqual(saved, { id: 'analysis-id', createdAt })
})

test('lists newest-first history with a clamped limit and student details', async () => {
  const calls = []
  const expectedHistory = [{ role: 'Data Analyst' }]
  const query = {
    sort(value) {
      calls.push(['sort', value])
      return this
    },
    limit(value) {
      calls.push(['limit', value])
      return this
    },
    populate(...value) {
      calls.push(['populate', ...value])
      return this
    },
    async lean() {
      return expectedHistory
    },
  }
  const ownerKeyHash = 'browser-owner-hash'
  const history = await listAnalysisHistory(
    { find: (filter) => {
      assert.deepEqual(filter, { ownerKeyHash })
      return query
    } },
    MAX_HISTORY_LIMIT + 50,
    ownerKeyHash,
  )

  assert.equal(history, expectedHistory)
  assert.deepEqual(calls, [
    ['sort', { createdAt: -1 }],
    ['limit', MAX_HISTORY_LIMIT],
    ['populate', 'student', 'name email'],
  ])
})

test('uses the default limit for invalid history limits', async () => {
  let appliedLimit
  const query = {
    sort() { return this },
    limit(value) { appliedLimit = value; return this },
    populate() { return this },
    async lean() { return [] },
  }

  await listAnalysisHistory({ find: () => query }, -1, 'browser-owner-hash')
  assert.equal(appliedLimit, DEFAULT_HISTORY_LIMIT)
})

test('scopes analysis history to the signed-in student when available', async () => {
  const filter = { ownerKeyHash: 'shared-browser-owner', student: 'signed-in-student' }
  const query = {
    sort() { return this },
    limit() { return this },
    populate() { return this },
    async lean() { return [] },
  }

  await listAnalysisHistory({
    find(receivedFilter) {
      assert.deepEqual(receivedFilter, filter)
      return query
    },
  }, undefined, filter.ownerKeyHash, filter.student)
})

test('propagates database errors from saving and history queries', async () => {
  const databaseError = new Error('database unavailable')
  await assert.rejects(saveAnalysis({}, {
    async create() { throw databaseError },
  }), databaseError)

  const query = {
    sort() { return this },
    limit() { return this },
    populate() { return this },
    async lean() { throw databaseError },
  }
  await assert.rejects(
    listAnalysisHistory({ find: () => query }, undefined, 'browser-owner-hash'),
    databaseError,
  )
})
