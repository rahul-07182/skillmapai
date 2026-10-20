const test = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const { getCareerRecommendations } = require('../services/careerRecommendations')

function createAnalysisModel(record, captureQuery = () => {}) {
  const query = {
    sort(value) {
      captureQuery('sort', value)
      return this
    },
    select(value) {
      captureQuery('select', value)
      return this
    },
    async lean() {
      return record
    },
  }
  return {
    findOne(filter) {
      captureQuery('filter', filter)
      return query
    },
  }
}

test('ranks supported careers using skills from the latest owned analysis', async () => {
  const ownerKeyHash = 'browser-owner-hash'
  const createdAt = new Date('2026-10-14T12:00:00.000Z')
  const calls = []
  const result = await getCareerRecommendations(ownerKeyHash, createAnalysisModel({
    role: 'Frontend Developer',
    selectedSkills: [' html ', 'CSS', 'JavaScript', 'React', 'Git'],
    createdAt,
  }, (...args) => calls.push(args)))

  assert.deepEqual(calls, [
    ['filter', { ownerKeyHash }],
    ['sort', { createdAt: -1 }],
    ['select', 'role selectedSkills createdAt'],
  ])
  assert.equal(result.sourceAnalysis.role, 'Frontend Developer')
  assert.equal(result.sourceAnalysis.createdAt, createdAt)
  assert.deepEqual(result.recommendations.map(({ role }) => role), [
    'Frontend Developer',
    'Backend Developer',
    'Data Analyst',
  ])
  assert.equal(result.recommendations[0].matchPercentage, 71)
  assert.equal(result.recommendations[0].matchedSkillCount, 5)
  assert.deepEqual(result.recommendations[0].matchedSkills, ['HTML', 'CSS', 'JavaScript', 'React', 'Git'])
})

test('returns no recommendations when the browser profile has no saved analysis', async () => {
  assert.equal(
    await getCareerRecommendations('browser-owner-hash', createAnalysisModel(null)),
    null,
  )
})

test('propagates analysis database errors', async () => {
  const databaseError = new Error('database unavailable')
  const query = {
    sort() { return this },
    select() { return this },
    async lean() { throw databaseError },
  }
  await assert.rejects(
    getCareerRecommendations('browser-owner-hash', { findOne: () => query }),
    databaseError,
  )
})

test('requires the existing browser-owner key and scopes requests by its hash', () => {
  let statusCode
  let responseBody
  let nextCalled = false
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    json(body) {
      responseBody = body
      return this
    },
  }

  requireBrowserOwner({ get: () => undefined }, response, () => {
    nextCalled = true
  })
  assert.equal(statusCode, 401)
  assert.equal(responseBody.status, 'error')
  assert.equal(nextCalled, false)

  const token = '2f22cda0-894c-46ad-a510-d8f211bc3710'
  const validRequest = { get: () => token }
  requireBrowserOwner(validRequest, response, () => {
    nextCalled = true
  })
  assert.equal(nextCalled, true)
  assert.equal(
    validRequest.roadmapOwnerHash,
    createHash('sha256').update(token).digest('hex'),
  )
})
