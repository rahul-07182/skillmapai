const test = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const skillRoles = require('../config/skillRoles')
const LearningRoadmap = require('../models/LearningRoadmap')
const {
  RoadmapError,
  assertValidRoadmapId,
  calculateRoadmapProgress,
  createRoadmap,
  findOwnedAnalysis,
  getRoadmapForAnalysis,
  listOwnedAnalyses,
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

  test('orders roadmap skills by prerequisites and raises the most recent failed assessment', async () => {
    const analysisWithDependencies = {
      ...analysis,
      matchedSkills: [],
      missingSkills: [
        { name: 'React', whyItMatters: 'Build interfaces.', beginnerTask: 'Build a component.' },
        { name: 'JavaScript', whyItMatters: 'Add behavior.', beginnerTask: 'Write a function.' },
        { name: 'HTML', whyItMatters: 'Structure content.', beginnerTask: 'Build a page.' },
        { name: 'CSS', whyItMatters: 'Style content.', beginnerTask: 'Style a page.' },
      ],
    }
    let createdInput
    const result = await createRoadmap({
      analysis: analysisWithDependencies,
      ownerKeyHash: 'owner-hash',
      RoadmapModel: {
        async findOne() { return null },
        async create(input) {
          createdInput = input
          return { ...input, _id: 'roadmap-id' }
        },
      },
      AttemptModel: {
        find(filter) {
          assert.deepEqual(filter, {
            ownerKeyHash: 'owner-hash',
            role: 'Frontend Developer',
            state: 'graded',
            skill: { $exists: true },
          })
          return {
            sort() { return this },
            limit() { return this },
            select() { return this },
            async lean() {
              return [{ skill: 'CSS', passed: false, percentage: 60 }]
            },
          }
        },
      },
    })

    test('adds a previously self-reported skill to a new roadmap after a failed assessment', async () => {
      let createdTasks
      await createRoadmap({
        analysis: {
          ...analysis,
          matchedSkills: ['HTML', 'CSS'],
          missingSkills: [],
        },
        ownerKeyHash: 'owner-hash',
        RoadmapModel: {
          async findOne() { return null },
          async create(input) {
            createdTasks = input.tasks
            return input
          },
        },
        AttemptModel: {
          find() {
            return {
              sort() { return this },
              limit() { return this },
              select() { return this },
              async lean() {
                return [{ skill: 'CSS', passed: false, percentage: 67 }]
              },
            }
          },
        },
      })

      assert.equal(createdTasks.length, 1)
      assert.equal(createdTasks[0].skillName, 'CSS')
    })

    assert.equal(result.created, true)
    assert.deepEqual(createdInput.tasks.map(({ skillName }) => skillName), [
      'HTML',
      'CSS',
      'JavaScript',
      'React',
    ])
    assert.deepEqual(createdInput.tasks.map(({ taskOrder }) => taskOrder), [0, 1, 2, 3])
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

test('repairs legacy saved analysis tasks missing roadmap-required description fields', async () => {
  const legacyAnalysis = {
    ...analysis,
    _id: new mongoose.Types.ObjectId(),
    student: new mongoose.Types.ObjectId(),
    missingSkills: [
      { name: 'HTML', whyItMatters: 'Adds page structure.' },
      { name: 'CSS', beginnerTask: 'Style a page.' },
    ],
  }
  const invalidLegacyRoadmap = new LearningRoadmap({
    student: legacyAnalysis.student,
    analysis: legacyAnalysis._id,
    ownerKeyHash: 'owner-hash',
    role: legacyAnalysis.role,
    tasks: legacyAnalysis.missingSkills.map((skill, taskOrder) => ({
      skillName: skill.name,
      title: `Practice ${skill.name}`,
      description: skill.beginnerTask,
      whyItMatters: skill.whyItMatters,
      status: 'not_started',
      taskOrder,
    })),
  })
  await assert.rejects(invalidLegacyRoadmap.validate(), (error) => (
    Boolean(error.errors['tasks.0.description']) &&
    Boolean(error.errors['tasks.1.whyItMatters'])
  ))

  let savedDocument
  const result = await createRoadmap({
    analysis: legacyAnalysis,
    ownerKeyHash: 'owner-hash',
    studentId: legacyAnalysis.student,
    RoadmapModel: {
      async findOne() { return null },
      async create(input) {
        savedDocument = new LearningRoadmap(input)
        await savedDocument.validate()
        return savedDocument
      },
    },
  })

  assert.equal(result.created, true)
  assert.equal(String(savedDocument.student), String(legacyAnalysis.student))
  assert.equal(savedDocument.tasks[0].description, skillRoles['Frontend Developer'][0].beginnerTask)
  assert.equal(savedDocument.tasks[1].whyItMatters, 'CSS is used to create readable, responsive layouts and polished user interfaces.')
})

test('validates generated roadmap documents with the Mongoose schema', async () => {
  const analysisId = new mongoose.Types.ObjectId()
  const studentId = new mongoose.Types.ObjectId()
  const result = await createRoadmap({
    analysis: {
      ...analysis,
      _id: analysisId,
      student: studentId,
    },
    ownerKeyHash: 'owner-hash',
    studentId,
    RoadmapModel: {
      async findOne() { return null },
      async create(input) {
        const roadmap = new LearningRoadmap(input)
        await roadmap.validate()
        return roadmap
      },
    },
  })

  assert.equal(result.created, true)
  assert.equal(String(result.roadmap.student), String(studentId))
})

test('rejects a saved analysis skill unsupported for its role', async () => {
  await assert.rejects(createRoadmap({
    analysis: {
      ...analysis,
      missingSkills: [{ name: 'Unrelated skill' }],
    },
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {
      async findOne() { return null },
      async create() { assert.fail('Must reject invalid saved analysis data before persistence.') },
    },
  }), (error) => (
    error instanceof RoadmapError &&
    error.statusCode === 422 &&
    error.message.includes('missingSkills.0.name')
  ))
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

test('binds new anonymous analyses to the authenticated student without changing saved analyses', async () => {
  const authenticatedStudentId = 'student-current'
  let createdInput
  const result = await createRoadmap({
    analysis,
    ownerKeyHash: 'owner-hash',
    studentId: authenticatedStudentId,
    RoadmapModel: {
      async findOne() { return null },
      async create(input) {
        createdInput = input
        return { ...input, _id: 'roadmap-id' }
      },
    },
  })

  assert.equal(result.created, true)
  assert.equal(createdInput.student, authenticatedStudentId)
  assert.equal(analysis.student, null)
})

test('rejects a saved analysis or roadmap belonging to a different signed-in student', async () => {
  const foreignAnalysis = { ...analysis, student: 'student-legacy' }
  await assert.rejects(createRoadmap({
    analysis: foreignAnalysis,
    ownerKeyHash: 'owner-hash',
    studentId: 'student-current',
    RoadmapModel: {
      async findOne() { assert.fail('Must reject before loading a roadmap.') },
    },
  }), (error) => error instanceof RoadmapError && error.statusCode === 403)

  await assert.rejects(createRoadmap({
    analysis,
    ownerKeyHash: 'owner-hash',
    studentId: 'student-current',
    RoadmapModel: {
      async findOne() {
        return { _id: 'roadmap-id', student: 'student-legacy', tasks: [] }
      },
    },
  }), (error) => error instanceof RoadmapError && error.statusCode === 403)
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

test('lists only analyses assigned to the signed-in student for a shared browser owner', async () => {
  const ownerKeyHash = 'shared-browser-owner'
  const studentId = 'signed-in-student'
  const expectedAnalyses = [{ _id: 'current-analysis', student: studentId }]
  let queryFilter
  const query = {
    sort() { return this },
    limit() { return this },
    select() { return this },
    populate() { return this },
    async lean() { return expectedAnalyses },
  }
  const result = await listOwnedAnalyses(ownerKeyHash, {
    find(filter) {
      queryFilter = filter
      return query
    },
  }, studentId)

  assert.deepEqual(queryFilter, { ownerKeyHash, student: studentId })
  assert.equal(result, expectedAnalyses)
})

test('blocks loading a saved analysis or roadmap owned by another signed-in student', async () => {
  const currentStudentId = 'signed-in-student'
  const analysisModel = {
    async findOne() {
      return { ...analysis, student: currentStudentId }
    },
  }

  await assert.rejects(getRoadmapForAnalysis({
    analysisId: 'analysis-id',
    ownerKeyHash: 'owner-hash',
    studentId: currentStudentId,
    AnalysisModel: {
      async findOne() { return { ...analysis, student: 'legacy-student' } },
    },
    RoadmapModel: {
      async findOne() { assert.fail('A foreign analysis must be rejected before roadmap lookup.') },
    },
  }), (error) => error instanceof RoadmapError && error.statusCode === 403)

  await assert.rejects(getRoadmapForAnalysis({
    analysisId: 'analysis-id',
    ownerKeyHash: 'owner-hash',
    studentId: currentStudentId,
    AnalysisModel: analysisModel,
    RoadmapModel: {
      async findOne() {
        return { _id: 'roadmap-id', student: 'legacy-student', tasks: [] }
      },
    },
  }), (error) => error instanceof RoadmapError && error.statusCode === 403)

  const ownedRoadmap = { _id: 'roadmap-id', student: currentStudentId, tasks: [] }
  assert.equal(await getRoadmapForAnalysis({
    analysisId: 'analysis-id',
    ownerKeyHash: 'owner-hash',
    studentId: currentStudentId,
    AnalysisModel: analysisModel,
    RoadmapModel: {
      async findOne() { return ownedRoadmap },
    },
  }), ownedRoadmap)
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

test('counts only completed tasks with separate assessment or practical evidence', () => {
  assert.deepEqual(calculateRoadmapProgress({ tasks: [
    { status: 'completed' },
    {
      status: 'completed',
      completionEvidence: { type: 'assessment', referenceId: 'attempt-1' },
    },
    {
      status: 'completed',
      completionEvidence: { type: 'practical', referenceId: 'submission-1' },
    },
    {
      status: 'completed',
      completionEvidence: { type: 'assessment', referenceId: '' },
    },
  ] }), {
    completedTasks: 2,
    totalTasks: 4,
    completionPercentage: 50,
  })

  const legacyRoadmap = roadmapWithProgress({
    tasks: [{ status: 'completed' }],
  })
  assert.equal(legacyRoadmap.tasks[0].status, 'in_progress')
  assert.equal(legacyRoadmap.progress.completedTasks, 0)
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
      {
        status: 'completed',
        completionEvidence: { type: 'assessment', referenceId: 'attempt-1' },
      },
      { status: 'in_progress' },
      { status: 'not_started' },
    ],
  }
  const result = await updateRoadmapTask({
    taskId: 'task-id',
    status: 'in_progress',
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
  assert.equal(update.$set['tasks.$.status'], 'in_progress')
  assert.equal(update.$unset['tasks.$.completionEvidence'], 1)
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

test('rejects direct task completion without consulting the roadmap model', async () => {
  await assert.rejects(updateRoadmapTask({
    taskId: 'task-id',
    status: 'completed',
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {
      async findOneAndUpdate() {
        assert.fail('A completion attempt must not update the roadmap.')
      },
    },
  }), (error) => (
    error instanceof RoadmapError &&
    error.statusCode === 400 &&
    /assessment or practical evidence/.test(error.message)
  ))
})

test('completes a task only with a passing assessment for its role and skill', async () => {
  const taskId = '507f1f77bcf86cd799439011'
  const assessmentAttemptId = '507f1f77bcf86cd799439012'
  const completedAt = new Date('2026-10-15T12:00:00.000Z')
  const roadmap = {
    _id: 'roadmap-id',
    role: 'Frontend Developer',
    tasks: [{ _id: taskId, skillName: 'HTML', status: 'in_progress' }],
  }
  let persistedRoadmap = null
  let attemptQuery
  let update
  const result = await updateRoadmapTask({
    taskId,
    status: 'completed',
    assessmentAttemptId,
    ownerKeyHash: 'owner-hash',
    studentId: 'student-id',
    RoadmapModel: {
      async findOne(query) {
        assert.deepEqual(query, { ownerKeyHash: 'owner-hash', 'tasks._id': taskId })
        return persistedRoadmap || roadmap
      },
      async findOneAndUpdate(query, changes, options) {
        update = { query, changes, options }
        persistedRoadmap = {
          ...roadmap,
          tasks: [{
            ...roadmap.tasks[0],
            status: changes.$set['tasks.$.status'],
            completionEvidence: changes.$set['tasks.$.completionEvidence'],
          }],
        }
        return persistedRoadmap
      },
    },
    AttemptModel: {
      async findOne(query) {
        attemptQuery = query
        return {
          _id: { toString: () => assessmentAttemptId },
          completedAt,
        }
      },
    },
  })

  assert.deepEqual(attemptQuery, {
    _id: assessmentAttemptId,
    ownerKeyHash: 'owner-hash',
    role: 'Frontend Developer',
    skill: 'HTML',
    student: 'student-id',
    roadmap: 'roadmap-id',
    roadmapTaskId: taskId,
    state: 'graded',
    passed: true,
    percentage: { $gte: 80 },
    completedAt: { $ne: null },
  })
  assert.equal(update.changes.$set['tasks.$.status'], 'completed')
  assert.deepEqual(update.changes.$set['tasks.$.completionEvidence'], {
    type: 'assessment',
    referenceId: assessmentAttemptId,
    completedAt,
  })
  assert.equal(update.options.runValidators, true)
  assert.equal(result.tasks[0].status, 'completed')
  assert.equal(roadmapWithProgress(result).progress.completedTasks, 1)

  const refreshedRoadmap = await getRoadmapForAnalysis({
    analysisId: 'analysis-id',
    ownerKeyHash: 'owner-hash',
    AnalysisModel: { async findOne() { return analysis } },
    RoadmapModel: {
      async findOne() {
        return persistedRoadmap
      },
    },
  })
  assert.equal(refreshedRoadmap.tasks[0].status, 'completed')
  assert.equal(roadmapWithProgress(refreshedRoadmap).progress.completedTasks, 1)
})

test('does not complete a task when the assessment is missing, failed, or for another skill', async () => {
  let updateCalled = false
  const options = {
    taskId: '507f1f77bcf86cd799439011',
    status: 'completed',
    assessmentAttemptId: '507f1f77bcf86cd799439012',
    ownerKeyHash: 'owner-hash',
    RoadmapModel: {
      async findOne() {
        return {
          role: 'Frontend Developer',
          tasks: [{ _id: '507f1f77bcf86cd799439011', skillName: 'HTML', status: 'in_progress' }],
        }
      },
      async findOneAndUpdate() {
        updateCalled = true
      },
    },
    AttemptModel: { async findOne() { return null } },
  }

  await assert.rejects(updateRoadmapTask(options), (error) => (
    error instanceof RoadmapError && error.statusCode === 400
  ))
  assert.equal(updateCalled, false)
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
