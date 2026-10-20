const test = require('node:test')
const assert = require('node:assert/strict')
const {
  RoadmapError,
  assertValidRoadmapId,
  calculateRoadmapProgress,
  createRoadmap,
  findOwnedAnalysis,
  getRoadmapForAnalysis,
  roadmapWithProgress,
  updateRoadmapTask,
} = require('../services/learningRoadmaps')

const analysis = {
  _id: 'analysis-id',
  student: null,
  role: 'Frontend Developer',
  missingSkills: [
    {
      name: 'HTML',
      whyItMatters: 'Adds page structure.',
      beginnerTask: 'Build a profile page.',
    },
    {
      name: 'CSS',
      whyItMatters: 'Styles interfaces.',
      beginnerTask: 'Style the profile page.',
    },
  ],
}

test('creates roadmap tasks only from the saved analysis missing skills', async () => {
  let createdInput
  const result = await createRoadmap({
    analysis,
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {
      async findOne() { return null },
      async create(input) {
        createdInput = input
        return { ...input, _id: 'roadmap-id', tasks: input.tasks }
      },
    },
  })

  assert.equal(result.created, true)
  assert.equal(createdInput.analysis, analysis._id)
  assert.equal(createdInput.role, analysis.role)
  assert.equal(createdInput.tasks.length, 2)
  assert.equal(createdInput.tasks[0].skillName, 'HTML')
  assert.equal(createdInput.tasks[0].description, 'Build a profile page.')
  assert.equal(createdInput.tasks[0].status, 'not_started')
  assert.equal(createdInput.tasks[1].taskOrder, 1)
})

test('returns an existing roadmap instead of duplicating it', async () => {
  const existing = { _id: 'existing-roadmap', tasks: [] }
  const result = await createRoadmap({
    analysis,
    ownerKeyHash: 'owner-hash',
    RoadmapModel: { async findOne() { return existing } },
  })

  assert.equal(result.created, false)
  assert.equal(result.roadmap, existing)
})

test('loads the saved roadmap for an analysis owned by the current browser profile', async () => {
  const savedRoadmap = { _id: 'roadmap-id', tasks: [{ status: 'completed' }] }
  const ownerKeyHash = 'owner-hash'
  const result = await getRoadmapForAnalysis({
    analysisId: 'analysis-id',
    ownerKeyHash,
    AnalysisModel: {
      async findOne(query) {
        assert.deepEqual(query, { _id: 'analysis-id', ownerKeyHash })
        return analysis
      },
    },
    RoadmapModel: {
      async findOne(query) {
        assert.deepEqual(query, { analysis: 'analysis-id', ownerKeyHash })
        return savedRoadmap
      },
    },
  })

  assert.equal(result, savedRoadmap)
})

test('returns no roadmap when none is saved for the owned analysis', async () => {
  const result = await getRoadmapForAnalysis({
    analysisId: 'analysis-id',
    ownerKeyHash: 'owner-hash',
    AnalysisModel: { async findOne() { return analysis } },
    RoadmapModel: {
      async findOne(query) {
        assert.deepEqual(query, { analysis: 'analysis-id', ownerKeyHash: 'owner-hash' })
        return null
      },
    },
  })

  assert.equal(result, null)
  assert.equal(roadmapWithProgress(result), null)
})

test('calculates zero progress safely for a saved roadmap with no tasks', () => {
  assert.deepEqual(calculateRoadmapProgress({ tasks: [] }), {
    completedTasks: 0,
    totalTasks: 0,
    completionPercentage: 0,
  })
})

test('preserves database errors for the API error handler', async () => {
  const databaseError = new Error('database unavailable')
  await assert.rejects(createRoadmap({
    analysis,
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {
      async findOne() { throw databaseError },
    },
  }), databaseError)
})

test('updates task status within the owner scope and calculates progress', async () => {
  let query
  let update
  let options
  const updatedRoadmap = {
    tasks: [
      { status: 'completed' },
      { status: 'in_progress' },
      { status: 'not_started' },
    ],
  }
  const result = await updateRoadmapTask({
    taskId: 'task-id',
    status: 'completed',
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {
      async findOneAndUpdate(search, changes, settings) {
        query = search
        update = changes
        options = settings
        return updatedRoadmap
      },
    },
  })

  assert.equal(result, updatedRoadmap)
  assert.equal(query.ownerKeyHash, 'owner-hash')
  assert.equal(query['tasks._id'], 'task-id')
  assert.equal(update.$set['tasks.$.status'], 'completed')
  assert.equal(options.runValidators, true)
  assert.deepEqual(calculateRoadmapProgress(updatedRoadmap), {
    completedTasks: 1,
    totalTasks: 3,
    completionPercentage: 33,
  })
  assert.deepEqual(roadmapWithProgress(updatedRoadmap).progress, calculateRoadmapProgress(updatedRoadmap))
})

test('rejects invalid IDs and task statuses', async () => {
  assert.throws(() => assertValidRoadmapId('not-an-object-id', 'analysisId'), {
    name: 'RoadmapError',
    statusCode: 400,
  })

  await assert.rejects(updateRoadmapTask({
    taskId: 'task-id',
    status: 'skipped',
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {},
  }), {
    name: 'RoadmapError',
    statusCode: 400,
  })
})

test('returns not found for analyses or tasks outside the owner scope', async () => {
  await assert.rejects(findOwnedAnalysis('analysis-id', 'owner-hash', {
    async findOne(query) {
      assert.deepEqual(query, { _id: 'analysis-id', ownerKeyHash: 'owner-hash' })
      return null
    },
  }), (error) => error instanceof RoadmapError && error.statusCode === 404)

  await assert.rejects(updateRoadmapTask({
    taskId: 'task-id',
    status: 'in_progress',
    ownerKeyHash: 'owner-hash',
    RoadmapModel: { async findOneAndUpdate() { return null } },
  }), (error) => error instanceof RoadmapError && error.statusCode === 404)
})
