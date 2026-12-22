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

test('personalizes role coverage and learning priority from current profile and saved evidence', async () => {
  const ownerKeyHash = 'browser-owner-hash'
  const studentId = 'student-current'
  const profile = {
    _id: studentId,
    college: 'Private College Name',
    degree: 'Computer Science',
    graduationYear: 2027,
    targetRole: 'Frontend Developer',
    skills: ['JavaScript', 'Spreadsheets', 'SQL'],
  }
  const assessmentCalls = []
  const roadmapCalls = []
  const newestAttempt = {
    role: 'Frontend Developer',
    skill: 'CSS',
    passed: false,
    percentage: 60,
    completedAt: new Date('2026-10-21T12:00:00.000Z'),
  }
  const completedHtmlTask = {
    skillName: 'HTML',
    status: 'completed',
    completionEvidence: { type: 'assessment', referenceId: 'attempt-html' },
  }
  const query = (records) => ({
    sort() { return this },
    limit() { return this },
    select() { return this },
    async lean() { return records },
  })
  const result = await getCareerRecommendations(
    ownerKeyHash,
    createAnalysisModel({
      role: 'Frontend Developer',
      selectedSkills: ['Stale profile skill'],
      createdAt: new Date('2026-10-14T12:00:00.000Z'),
    }, (...args) => {
      if (args[0] === 'filter') {
        assert.deepEqual(args[1], {
          ownerKeyHash,
          student: studentId,
          role: profile.targetRole,
        })
      }
    }),
    {
      profile,
      studentId,
      AttemptModel: {
        find(filter) {
          assessmentCalls.push(filter)
          return query([
            newestAttempt,
            {
              role: 'Frontend Developer',
              skill: 'React',
              passed: true,
              percentage: 93,
              completedAt: new Date('2026-10-20T12:00:00.000Z'),
            },
          ])
        },
      },
      RoadmapModel: {
        find(filter) {
          roadmapCalls.push(filter)
          return query([
            {
              role: 'Backend Developer',
              tasks: [{
                skillName: 'CSS',
                status: 'in_progress',
                description: 'This instruction belongs to a different target role.',
              }],
            },
            {
              role: 'Frontend Developer',
              tasks: [
                completedHtmlTask,
                {
                  skillName: 'CSS',
                  status: 'in_progress',
                  description: 'Use the saved roadmap task to style the profile page responsively.',
                },
                { skillName: 'Git', status: 'completed' },
              ],
            },
          ])
        },
      },
    },
  )

  assert.deepEqual(assessmentCalls, [{
    ownerKeyHash,
    state: 'graded',
    skill: { $exists: true },
    student: studentId,
  }])
  assert.deepEqual(roadmapCalls, [{ ownerKeyHash, student: studentId }])
  assert.equal(result.targetRole, profile.targetRole)
  assert.deepEqual(result.sourceProfile.skills, profile.skills)
  assert.deepEqual(result.sourceProfile.education, {
    degree: 'Computer Science',
    graduationYear: 2027,
  })
  assert.equal(JSON.stringify(result.sourceProfile).includes('Private College Name'), false)
  assert.deepEqual(result.activeRole.matchedSkills, ['HTML', 'JavaScript', 'React'])
  assert.deepEqual(result.activeRole.missingSkills, ['CSS', 'Git', 'Responsive Design', 'Accessibility'])
  assert.equal(result.activeRole.matchPercentage, 43)
  assert.deepEqual(result.activeRole.completedSkills, ['HTML'])
  assert.deepEqual(result.activeRole.assessedSkills, ['React'])
  assert.equal(result.activeRole.prioritizedLearningTasks[0].name, 'CSS')
  assert.equal(result.activeRole.prioritizedLearningTasks[0].priority, 'high')
  assert.equal(
    result.activeRole.prioritizedLearningTasks[0].savedRoadmapInstruction,
    'Use the saved roadmap task to style the profile page responsively.',
  )
  assert.equal(result.activeRole.prioritizedLearningTasks[0].explanation.includes('60%'), true)
  assert.deepEqual(
    result.activeRole.prioritizedLearningTasks.find((task) => task.name === 'Responsive Design').blockedBy,
    ['CSS'],
  )
  assert.equal(result.readiness.remainingLearningTaskCount, 4)
  assert.equal(result.readiness.completedSkillCount, 1)
  assert.match(result.recommendationMethod, /local Ollama/)
})

test('keeps roadmap completion while a later failed assessment marks the skill for review', async () => {
  const query = (records) => ({
    sort() { return this },
    limit() { return this },
    select() { return this },
    async lean() { return records },
  })
  const result = await getCareerRecommendations(
    'browser-owner-hash',
    createAnalysisModel(null),
    {
      profile: {
        targetRole: 'Frontend Developer',
        skills: ['HTML', 'JavaScript'],
      },
      AttemptModel: {
        find: () => query([{
          role: 'Frontend Developer',
          skill: 'React',
          passed: false,
          percentage: 95,
          completedAt: new Date('2026-10-21T12:00:00.000Z'),
        }]),
      },
      RoadmapModel: {
        find: () => query([{
          role: 'Frontend Developer',
          tasks: [{
            skillName: 'React',
            status: 'completed',
            completionEvidence: { type: 'practical', referenceId: 'project-react' },
          }],
        }]),
      },
    },
  )

  const reactReview = result.activeRole.prioritizedLearningTasks.find(({ name }) => name === 'React')
  assert.deepEqual(result.activeRole.completedSkills, ['React'])
  assert.deepEqual(result.activeRole.assessmentOutcomes, [{
    skill: 'React',
    passed: false,
    percentage: 95,
    completedAt: new Date('2026-10-21T12:00:00.000Z'),
  }])
  assert.equal(reactReview.isCompleted, true)
  assert.equal(reactReview.isReview, true)
  assert.equal(reactReview.assessment.passed, false)
  assert.equal(reactReview.priority, 'high')
})

test('introduces Git and database basics early while preserving backend API prerequisites', async () => {
  const query = (records) => ({
    sort() { return this },
    limit() { return this },
    select() { return this },
    async lean() { return records },
  })
  const result = await getCareerRecommendations(
    'browser-owner-hash',
    createAnalysisModel(null),
    {
      profile: { targetRole: 'Backend Developer', skills: [] },
      AttemptModel: { find: () => query([]) },
      RoadmapModel: { find: () => query([]) },
    },
  )
  const taskNames = result.activeRole.prioritizedLearningTasks.map(({ name }) => name)

  assert.deepEqual(taskNames.slice(0, 3), ['JavaScript', 'Git', 'Node.js'])
  assert.ok(taskNames.indexOf('Databases') < taskNames.indexOf('REST APIs'))
  assert.ok(taskNames.indexOf('Node.js') < taskNames.indexOf('Express.js'))
  assert.ok(taskNames.indexOf('Express.js') < taskNames.indexOf('REST APIs'))
})

test('uses current saved profile skills even when no analysis history exists', async () => {
  const result = await getCareerRecommendations(
    'browser-owner-hash',
    createAnalysisModel(null),
    {
      profile: {
        targetRole: 'Data Analyst',
        skills: ['SQL', 'Spreadsheets', 'Statistics'],
      },
    },
  )

  assert.equal(result.sourceAnalysis, null)
  assert.deepEqual(result.sourceProfile.skills, ['SQL', 'Spreadsheets', 'Statistics'])
  assert.equal(result.sourceProfile.education, null)
  assert.equal(result.activeRole.role, 'Data Analyst')
  assert.equal(result.activeRole.matchedSkillCount, 3)
  assert.equal(result.recommendations[0].role, 'Data Analyst')
  assert.equal(result.readiness.basis.startsWith('Saved profile skills'), true)
})

test('recalculates each role switch from that student’s unchanged saved profile and role-specific history', async () => {
  const ownerKeyHash = 'browser-owner-hash'
  const studentId = 'student-current'
  const historicalAnalyses = [
    {
      ownerKeyHash,
      student: studentId,
      role: 'Backend Developer',
      selectedSkills: ['JavaScript'],
      createdAt: new Date('2026-10-10T12:00:00.000Z'),
    },
    {
      ownerKeyHash,
      student: studentId,
      role: 'Frontend Developer',
      selectedSkills: ['HTML'],
      createdAt: new Date('2026-10-12T12:00:00.000Z'),
    },
    {
      ownerKeyHash,
      student: 'another-student',
      role: 'Frontend Developer',
      selectedSkills: ['HTML', 'CSS', 'React', 'Git', 'JavaScript'],
      createdAt: new Date('2026-10-14T12:00:00.000Z'),
    },
  ]
  const historicalAttempts = [
    { ownerKeyHash, student: studentId, role: 'Frontend Developer', skill: 'CSS', passed: false, percentage: 60 },
    { ownerKeyHash, student: studentId, role: 'Backend Developer', skill: 'Node.js', passed: false, percentage: 55 },
    { ownerKeyHash, student: 'another-student', role: 'Frontend Developer', skill: 'React', passed: true, percentage: 100 },
  ]
  const historicalRoadmaps = [
    {
      ownerKeyHash,
      student: studentId,
      role: 'Frontend Developer',
      tasks: [{
        skillName: 'HTML',
        status: 'completed',
        completionEvidence: { type: 'practical', referenceId: 'frontend-evidence' },
      }],
    },
    {
      ownerKeyHash,
      student: studentId,
      role: 'Backend Developer',
      tasks: [{
        skillName: 'Git',
        status: 'completed',
        completionEvidence: { type: 'assessment', referenceId: 'backend-evidence' },
      }],
    },
    {
      ownerKeyHash,
      student: 'another-student',
      role: 'Frontend Developer',
      tasks: [{
        skillName: 'React',
        status: 'completed',
        completionEvidence: { type: 'assessment', referenceId: 'foreign-evidence' },
      }],
    },
  ]
  const originalRecords = structuredClone({
    historicalAnalyses,
    historicalAttempts,
    historicalRoadmaps,
  })
  const query = (records) => ({
    sort() { return this },
    limit() { return this },
    select() { return this },
    async lean() { return records },
  })
  const analysisModel = {
    findOne(filter) {
      assert.deepEqual(filter, {
        ownerKeyHash,
        student: studentId,
        role: profile.targetRole,
      })
      return {
        sort() { return this },
        select() { return this },
        async lean() {
          return historicalAnalyses
            .filter((analysis) => analysis.ownerKeyHash === filter.ownerKeyHash &&
              analysis.student === filter.student &&
              analysis.role === filter.role)
            .sort((first, second) => second.createdAt - first.createdAt)[0] || null
        },
      }
    },
  }
  const attemptModel = {
    find(filter) {
      assert.deepEqual(filter, {
        ownerKeyHash,
        state: 'graded',
        skill: { $exists: true },
        student: studentId,
      })
      return query(historicalAttempts.filter((attempt) => (
        attempt.ownerKeyHash === filter.ownerKeyHash && attempt.student === filter.student
      )))
    },
  }
  const roadmapModel = {
    find(filter) {
      assert.deepEqual(filter, { ownerKeyHash, student: studentId })
      return query(historicalRoadmaps.filter((roadmap) => (
        roadmap.ownerKeyHash === filter.ownerKeyHash && roadmap.student === filter.student
      )))
    },
  }
  const profile = {
    _id: studentId,
    skills: ['JavaScript', 'HTML'],
    targetRole: 'Frontend Developer',
  }
  const getRecommendations = () => getCareerRecommendations(
    ownerKeyHash,
    analysisModel,
    { profile, studentId, AttemptModel: attemptModel, RoadmapModel: roadmapModel },
  )

  const frontendFirst = await getRecommendations()
  assert.equal(frontendFirst.targetRole, 'Frontend Developer')
  assert.equal(frontendFirst.activeRole.matchPercentage, 29)
  assert.deepEqual(frontendFirst.activeRole.completedSkills, ['HTML'])
  assert.equal(frontendFirst.activeRole.prioritizedLearningTasks[0].name, 'CSS')
  assert.equal(frontendFirst.activeRole.prioritizedLearningTasks[0].priority, 'high')
  assert.equal(frontendFirst.activeRole.assessmentOutcomes.some(({ skill }) => skill === 'Node.js'), false)

  profile.targetRole = 'Backend Developer'
  const backend = await getRecommendations()
  assert.equal(backend.targetRole, 'Backend Developer')
  assert.deepEqual(backend.activeRole.completedSkills, ['Git'])
  assert.equal(backend.activeRole.prioritizedLearningTasks[0].name, 'Node.js')
  assert.equal(backend.activeRole.prioritizedLearningTasks[0].priority, 'high')
  assert.equal(backend.activeRole.assessmentOutcomes.some(({ skill }) => skill === 'CSS'), false)

  profile.targetRole = 'Frontend Developer'
  const frontendAgain = await getRecommendations()
  assert.equal(frontendAgain.targetRole, 'Frontend Developer')
  assert.equal(frontendAgain.activeRole.matchPercentage, frontendFirst.activeRole.matchPercentage)
  assert.deepEqual(
    frontendAgain.activeRole.prioritizedLearningTasks.map(({ name }) => name),
    frontendFirst.activeRole.prioritizedLearningTasks.map(({ name }) => name),
  )
  assert.deepEqual({
    historicalAnalyses,
    historicalAttempts,
    historicalRoadmaps,
  }, originalRecords)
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
