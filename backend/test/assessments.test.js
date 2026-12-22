const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const assessmentQuestions = require('../config/assessmentQuestions')
const AssessmentAttempt = require('../models/AssessmentAttempt')
const skillRoles = require('../config/skillRoles')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const assessmentsRouter = require('../routes/assessments')
const {
  ASSESSMENT_HISTORY_LIMIT,
  ASSESSMENT_RECENT_ATTEMPTS_LIMIT,
  SKILL_ASSESSMENT_PASSING_PERCENTAGE,
  AssessmentError,
  getAssessmentQuestions,
  listAssessmentHistory,
  scoreAssessment,
  submitAssessment,
  validateAssessmentRequestBody,
} = require('../services/assessments')

function getQuestionSet(role, variant = 0) {
  return skillRoles[role].map(({ name: skill }) => {
    const skillQuestions = assessmentQuestions[role].filter((question) => question.skill === skill)
    return skillQuestions[variant % skillQuestions.length]
  })
}

function createAnswers(role, incorrectQuestionId, questions = getQuestionSet(role)) {
  return questions.map((question) => ({
    questionId: question.id,
    selectedOptionId: question.id === incorrectQuestionId
      ? question.options.find((option) => option.id !== question.correctOptionId).id
      : question.correctOptionId,
  }))
}

test('offers a larger multi-difficulty bank and returns seven role questions without answer keys', async () => {
  for (const [role, questions] of Object.entries(assessmentQuestions)) {
    const publicQuestions = await getAssessmentQuestions(role, { random: () => 0 })
    assert.equal(publicQuestions.length, 7)
    assert.equal(questions.length, 105)
    assert.deepEqual(
      getQuestionSet(role).map((question) => question.skill),
      skillRoles[role].map((skill) => skill.name),
    )
    assert.deepEqual(publicQuestions.map((question) => question.skill), skillRoles[role].map((skill) => skill.name))
    for (const { name: skill } of skillRoles[role]) {
      const skillQuestions = questions.filter((question) => question.skill === skill)
      assert.equal(skillQuestions.length, 15)
      assert.ok(new Set(skillQuestions.map((question) => question.id)).size === 15)
      assert.ok(skillQuestions.every((question) => question.options.length === 4))
    }

    for (const question of publicQuestions) {
      const authoredQuestion = questions.find((item) => item.id === question.id)
      assert.equal(Object.hasOwn(question, 'correctOptionId'), false)
      assert.equal(Object.hasOwn(question, 'explanation'), false)
      assert.equal(typeof authoredQuestion.explanation, 'string')
      assert.ok(authoredQuestion.explanation.length > 0)
      assert.equal(question.options.length, 4)
      assert.equal(new Set(question.options.map((option) => option.id)).size, 4)
      assert.equal(new Set(question.options.map((option) => option.text)).size, 4)
      assert.ok(question.options.some((option) => option.id === authoredQuestion.correctOptionId))
    }
  }
})

test('returns only the configured questions for each selected skill without answer keys', async () => {
  for (const [role, questions] of Object.entries(assessmentQuestions)) {
    for (const { name: skill } of skillRoles[role]) {
      const result = await getAssessmentQuestions(role, { skill, random: () => 0 })
      const expected = questions.filter((question) => question.skill === skill)
      assert.equal(result.length, 15)
      assert.ok(result.every((question) => question.skill === skill))
      assert.deepEqual(result.map((question) => question.id), expected.map((question) => question.id))
      assert.ok(result.every((question) => !Object.hasOwn(question, 'correctOptionId')))
    }
  }
})

test('scores skill assessment answers against the server-side key and applies the pass threshold', async () => {
  const role = 'Frontend Developer'
  const skill = 'HTML'
  const questions = assessmentQuestions[role].filter((question) => question.skill === skill)
  const answers = questions.map((question, index) => ({
    questionId: question.id,
    selectedOptionId: index < 11
      ? question.options.find((option) => option.id !== question.correctOptionId).id
      : question.correctOptionId,
  }))
  const failed = scoreAssessment(role, answers, skill)
  assert.equal(failed.totalQuestions, 15)
  assert.equal(failed.percentage, 27)
  assert.ok(failed.percentage < SKILL_ASSESSMENT_PASSING_PERCENTAGE)
  assert.throws(() => scoreAssessment(role, answers.slice(1), skill), /Answer every question/)
  assert.throws(() => scoreAssessment(role, answers, 'CSS'), /exactly once/)

  const passed = scoreAssessment(role, questions.map((question) => ({
    questionId: question.id,
    selectedOptionId: question.correctOptionId,
  })), skill)
  assert.equal(passed.percentage, 100)
})

test('scores submitted answers against the server-side answer key', () => {
  const role = 'Frontend Developer'
  const scored = scoreAssessment(role, createAnswers(role, 'frontend-css-box-sizing'))

  assert.equal(scored.correctAnswers, 6)
  assert.equal(scored.totalQuestions, 7)
  assert.equal(scored.percentage, 86)
  assert.equal(scored.answers.find((answer) => answer.questionId === 'frontend-css-box-sizing').isCorrect, false)
  assert.equal(Object.hasOwn(scored.answers[0], 'correctOptionId'), false)
})

test('scores and persists the exact randomized question selection for attempt feedback', async () => {
  const role = 'Frontend Developer'
  const selectedQuestions = getQuestionSet(role, 2)
  let persisted
  const result = await submitAssessment({
    role,
    answers: createAnswers(role, selectedQuestions[3].id, selectedQuestions),
    ownerKeyHash: 'owner-hash',
    AttemptModel: {
      async create(record) {
        persisted = record
        return { ...record, _id: { toString: () => 'random-attempt' }, completedAt: new Date() }
      },
    },
  })

  assert.equal(result.correctAnswers, 6)
  assert.equal(result.totalQuestions, 7)
  assert.equal(result.percentage, 86)
  assert.deepEqual(
    persisted.questionSnapshots.map((question) => question.questionId),
    selectedQuestions.map((question) => question.id),
  )
  assert.deepEqual(
    result.feedback.map((feedback) => feedback.questionId),
    selectedQuestions.map((question) => question.id),
  )
  assert.equal(result.feedback[3].isCorrect, false)
  assert.equal(result.feedback[3].prompt, selectedQuestions[3].prompt)
  assert.equal(result.feedback[3].correctAnswer, selectedQuestions[3].options.find(
    (option) => option.id === selectedQuestions[3].correctOptionId,
  ).text)
})

test('associates a signed-in general assessment with the authenticated student', async () => {
  const studentId = '507f1f77bcf86cd799439011'
  let savedAttempt
  await submitAssessment({
    role: 'Data Analyst',
    answers: createAnswers('Data Analyst'),
    ownerKeyHash: 'owner-hash',
    studentId,
    AttemptModel: {
      async create(record) {
        savedAttempt = record
        return { ...record, _id: { toString: () => 'attempt-student' }, completedAt: new Date() }
      },
    },
  })

  assert.equal(savedAttempt.student, studentId)
})

test('selects a different unseen question per skill across recent attempts without duplicates', async () => {
  const role = 'Backend Developer'
  const attempts = []
  let attemptNumber = 0
  const AttemptModel = {
    find(filter) {
      const matchingAttempts = attempts.filter((attempt) => (
        attempt.ownerKeyHash === filter.ownerKeyHash && attempt.role === filter.role
      ))
      const query = {
        sort() { return this },
        limit(value) {
          query.limitValue = value
          return this
        },
        select() { return this },
        async lean() { return matchingAttempts.slice(-query.limitValue).reverse() },
      }
      return query
    },
    async create(record) {
      const attempt = {
        ...record,
        _id: { toString: () => `attempt-${++attemptNumber}` },
        completedAt: new Date(),
      }
      attempts.push(attempt)
      return attempt
    },
  }

  const firstSet = await getAssessmentQuestions(role, {
    ownerKeyHash: 'same-owner',
    AttemptModel,
    random: () => 0,
  })
  const firstIds = new Set(firstSet.map((question) => question.id))
  assert.equal(firstIds.size, 7)
  await submitAssessment({
    role,
    answers: firstSet.map((question) => ({
      questionId: question.id,
      selectedOptionId: assessmentQuestions[role].find((item) => item.id === question.id).correctOptionId,
    })),
    ownerKeyHash: 'same-owner',
    AttemptModel,
  })

  const secondSet = await getAssessmentQuestions(role, {
    ownerKeyHash: 'same-owner',
    AttemptModel,
    random: () => 0,
  })
  const secondIds = new Set(secondSet.map((question) => question.id))
  assert.equal(secondIds.size, 7)
  assert.equal([...secondIds].some((questionId) => firstIds.has(questionId)), false)

  await submitAssessment({
    role,
    answers: secondSet.map((question) => ({
      questionId: question.id,
      selectedOptionId: assessmentQuestions[role].find((item) => item.id === question.id).correctOptionId,
    })),
    ownerKeyHash: 'same-owner',
    AttemptModel,
  })
  const thirdSet = await getAssessmentQuestions(role, {
    ownerKeyHash: 'same-owner',
    AttemptModel,
    random: () => 0,
  })
  assert.equal(new Set(thirdSet.map((question) => question.id)).size, 7)
  assert.equal(thirdSet.some((question) => firstIds.has(question.id) || secondIds.has(question.id)), false)

  const fourthSet = await getAssessmentQuestions(role, {
    ownerKeyHash: 'same-owner',
    AttemptModel,
    random: () => 0,
  })
  assert.equal(new Set(fourthSet.map((question) => question.id)).size, 7)
})

test('question variation history is scoped to the current browser owner', async () => {
  const role = 'Data Analyst'
  const questions = getQuestionSet(role)
  const calls = []
  const AttemptModel = {
    find(filter) {
      calls.push(filter)
      return {
        sort() { return this },
        limit(value) {
          calls.push(value)
          return this
        },
        select(value) {
          calls.push(value)
          return this
        },
        async lean() {
          return [{
            questionSnapshots: questions.map((question) => ({ questionId: question.id })),
            answers: [],
          }]
        },
      }
    },
  }

  const ownerQuestions = await getAssessmentQuestions(role, {
    ownerKeyHash: 'owner-a',
    AttemptModel,
    random: () => 0,
  })
  const otherOwnerQuestions = await getAssessmentQuestions(role, {
    ownerKeyHash: 'owner-b',
    AttemptModel: {
      find(filter) {
        calls.push(filter)
        return {
          sort() { return this },
          limit() { return this },
          select() { return this },
          async lean() { return [] },
        }
      },
    },
    random: () => 0,
  })

  assert.deepEqual(calls[0], { ownerKeyHash: 'owner-a', role })
  assert.equal(calls[1], ASSESSMENT_RECENT_ATTEMPTS_LIMIT)
  assert.equal(calls[2], 'questionSnapshots.questionId answers.questionId')
  assert.equal(calls[3].ownerKeyHash, 'owner-b')
  assert.equal(ownerQuestions[0].id, getQuestionSet(role, 1)[0].id)
  assert.equal(otherOwnerQuestions[0].id, questions[0].id)
})

test('rejects unsupported roles, incomplete, duplicate, tampered, and extra answers', async () => {
  const role = 'Data Analyst'
  const answers = createAnswers(role)

  await assert.rejects(getAssessmentQuestions('Unknown Role'), AssessmentError)
  assert.throws(() => scoreAssessment('Unknown Role', answers), AssessmentError)
  assert.throws(() => scoreAssessment(role, null), /array/)
  assert.throws(() => scoreAssessment(role, answers.slice(1)), /Answer every question/)
  assert.throws(() => scoreAssessment(role, [...answers.slice(0, -1), answers[0]]), /exactly once/)
  assert.throws(() => scoreAssessment(role, answers.map((answer, index) => (
    index === 0 ? { ...answer, selectedOptionId: 'not-an-option' } : answer
  ))), /does not belong/)
  assert.throws(() => scoreAssessment(role, answers.map((answer, index) => (
    index === 0 ? { ...answer, isCorrect: true } : answer
  ))), /questionId and selectedOptionId/)
  assert.throws(() => validateAssessmentRequestBody({ role, answers, percentage: 100 }), /only a role/)
  assert.throws(() => validateAssessmentRequestBody([]), /only a role/)
})

test('persists completed results with the supplied browser owner and server score', async () => {
  const ownerKeyHash = 'private-owner-hash'
  const role = 'Backend Developer'
  const completedAt = new Date('2026-10-15T12:00:00.000Z')
  let persisted
  const result = await submitAssessment({
    role,
    answers: createAnswers(role),
    ownerKeyHash,
    AttemptModel: {
      async create(record) {
        persisted = record
        return { ...record, _id: { toString: () => 'attempt-id' }, completedAt }
      },
    },
  })

  assert.equal(persisted.ownerKeyHash, ownerKeyHash)
  assert.equal(persisted.correctAnswers, 7)
  assert.equal(persisted.totalQuestions, 7)
  assert.equal(persisted.percentage, 100)
  assert.equal(result.id, 'attempt-id')
  assert.equal(result.completedAt, completedAt)
  assert.equal(Object.hasOwn(result, 'answers'), false)
  assert.equal(result.feedback.length, 7)
  assert.equal(result.feedback[0].isCorrect, true)
  assert.equal(result.feedback[0].selectedAnswer, result.feedback[0].correctAnswer)
  assert.ok(result.feedback[0].explanation)
  assert.equal(Object.hasOwn(persisted.answers[0], 'correctOptionId'), false)
})

test('returns incorrect-answer feedback with both answers and explanation', async () => {
  const role = 'Frontend Developer'
  const incorrectQuestionId = 'frontend-css-box-sizing'
  const result = await submitAssessment({
    role,
    answers: createAnswers(role, incorrectQuestionId),
    ownerKeyHash: 'owner-hash',
    AttemptModel: {
      async create(record) {
        return { ...record, _id: { toString: () => 'attempt-id' }, completedAt: new Date() }
      },
    },
  })
  const feedback = result.feedback.find((answer) => answer.questionId === incorrectQuestionId)

  assert.equal(feedback.isCorrect, false)
  assert.equal(feedback.prompt, assessmentQuestions[role].find((question) => question.id === incorrectQuestionId).prompt)
  assert.notEqual(feedback.selectedAnswer, feedback.correctAnswer)
  assert.equal(
    feedback.correctAnswer,
    assessmentQuestions[role].find((question) => question.id === incorrectQuestionId)
      .options.find((option) => option.id === 'b').text,
  )
  assert.ok(feedback.explanation)
})

test('builds the complete submission response from a Mongoose attempt document', async () => {
  const role = 'Data Analyst'
  const result = await submitAssessment({
    role,
    answers: createAnswers(role, 'analyst-sql-group-by'),
    ownerKeyHash: 'owner-hash',
    AttemptModel: {
      async create(record) {
        return new AssessmentAttempt({
          ...record,
          _id: '507f1f77bcf86cd799439011',
          completedAt: new Date('2026-10-15T12:00:00.000Z'),
        })
      },
    },
  })

  assert.equal(result.correctAnswers, 6)
  assert.equal(result.totalQuestions, 7)
  assert.equal(result.percentage, 86)
  assert.equal(result.feedback.length, 7)
  for (const feedback of result.feedback) {
    assert.equal(typeof feedback.questionId, 'string')
    assert.equal(typeof feedback.prompt, 'string')
    assert.equal(typeof feedback.selectedAnswer, 'string')
    assert.equal(typeof feedback.correctAnswer, 'string')
    assert.equal(typeof feedback.isCorrect, 'boolean')
    assert.equal(typeof feedback.explanation, 'string')
  }
})

test('does not persist invalid submissions and propagates database errors', async () => {
  let createCalled = false
  const AttemptModel = {
    async create() {
      createCalled = true
      throw new Error('database unavailable')
    },
  }
  await assert.rejects(submitAssessment({
    role: 'Frontend Developer',
    answers: [],
    ownerKeyHash: 'owner-hash',
    AttemptModel,
  }), AssessmentError)
  assert.equal(createCalled, false)

  const databaseError = new Error('database unavailable')
  await assert.rejects(submitAssessment({
    role: 'Frontend Developer',
    answers: createAnswers('Frontend Developer'),
    ownerKeyHash: 'owner-hash',
    AttemptModel: { async create() { throw databaseError } },
  }), databaseError)
})

test('retrieves history and counts only records scoped to the supplied owner', async () => {
  const ownerKeyHash = 'owner-hash-for-profile'
  const calls = []
  const completedAt = new Date('2026-10-15T12:00:00.000Z')
  const record = {
    _id: { toString: () => 'attempt-1' },
    role: 'Data Analyst',
    correctAnswers: 5,
    totalQuestions: 7,
    percentage: 71,
    completedAt,
  }
  const query = {
    sort(value) {
      calls.push(['sort', value])
      return this
    },
    limit(value) {
      calls.push(['limit', value])
      return this
    },
    select(value) {
      calls.push(['select', value])
      return this
    },
    async lean() {
      return [record]
    },
  }
  const result = await listAssessmentHistory(ownerKeyHash, {
    async countDocuments(filter) {
      calls.push(['countDocuments', filter])
      return 1
    },
    find(filter) {
      calls.push(['find', filter])
      return query
    },
  })

  assert.equal(result.count, 1)
  assert.deepEqual(result.data, [{
    id: 'attempt-1',
    role: 'Data Analyst',
    correctAnswers: 5,
    totalQuestions: 7,
    percentage: 71,
    completedAt,
  }])
  assert.deepEqual(calls, [
    ['countDocuments', {
      ownerKeyHash,
      $or: [{ state: 'graded' }, { state: { $exists: false } }],
    }],
    ['find', {
      ownerKeyHash,
      $or: [{ state: 'graded' }, { state: { $exists: false } }],
    }],
    ['sort', { completedAt: -1 }],
    ['limit', ASSESSMENT_HISTORY_LIMIT],
    ['select', 'role skill passed correctAnswers totalQuestions percentage completedAt'],
  ])
})

test('filters assessment history to the authenticated student and returns saved skill results', async () => {
  const ownerKeyHash = 'shared-browser-owner'
  const studentId = 'student-current'
  const completedAt = new Date('2026-10-21T12:00:00.000Z')
  const calls = []
  const record = {
    _id: { toString: () => 'attempt-css' },
    role: 'Frontend Developer',
    skill: 'CSS',
    passed: true,
    correctAnswers: 12,
    totalQuestions: 15,
    percentage: 80,
    completedAt,
  }
  const query = {
    sort() { return this },
    limit() { return this },
    select(fields) {
      calls.push(['select', fields])
      return this
    },
    async lean() { return [record] },
  }
  const AttemptModel = {
    async countDocuments(filter) {
      calls.push(['count', filter])
      return 1
    },
    find(filter) {
      calls.push(['find', filter])
      return query
    },
  }

  const result = await listAssessmentHistory(ownerKeyHash, AttemptModel, studentId)

  assert.equal(result.count, 1)
  assert.deepEqual(result.data, [{
    id: 'attempt-css',
    role: 'Frontend Developer',
    correctAnswers: 12,
    totalQuestions: 15,
    percentage: 80,
    completedAt,
    skill: 'CSS',
    passed: true,
  }])
  assert.deepEqual(calls, [
    ['count', {
      ownerKeyHash,
      $or: [{ state: 'graded' }, { state: { $exists: false } }],
      student: studentId,
    }],
    ['find', {
      ownerKeyHash,
      $or: [{ state: 'graded' }, { state: { $exists: false } }],
      student: studentId,
    }],
    ['select', 'role skill passed correctAnswers totalQuestions percentage completedAt'],
  ])
})

test('assessment history API authenticates and restricts saved results to the current student', async (context) => {
  const ownerHeader = '2f22cda0-894c-46ad-a510-d8f211bc3710'
  const sessionToken = 'a'.repeat(43)
  const studentId = '507f1f77bcf86cd799439011'
  const completedAt = new Date('2026-10-21T12:00:00.000Z')
  let queriedFilter
  const profileQuery = {
    select(fields) {
      assert.equal(fields, 'name email college degree graduationYear targetRole skills')
      return Promise.resolve({ _id: studentId })
    },
  }
  const StudentModel = {
    findOne(filter) {
      assert.ok(filter.sessionTokenHash)
      assert.notEqual(filter.sessionTokenHash, sessionToken)
      return profileQuery
    },
  }
  const query = {
    sort() { return this },
    limit() { return this },
    select() { return this },
    async lean() {
      return [{
        _id: { toString: () => 'attempt-css' },
        role: 'Frontend Developer',
        skill: 'CSS',
        passed: true,
        correctAnswers: 12,
        totalQuestions: 15,
        percentage: 80,
        completedAt,
      }]
    },
  }
  const AttemptModel = {
    async countDocuments(filter) {
      queriedFilter = filter
      return 1
    },
    find(filter) {
      assert.deepEqual(filter, queriedFilter)
      return query
    },
  }
  const app = express()
  app.use('/api/assessments', assessmentsRouter.createAssessmentsRouter({
    AttemptModel,
    StudentModel,
    databaseConnected: () => true,
  }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  context.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  })

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/assessments/history`, {
    headers: {
      'X-SkillMap-Owner': ownerHeader,
      Cookie: `skillmap_session=${sessionToken}`,
    },
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(queriedFilter.ownerKeyHash.length, 64)
  assert.equal(queriedFilter.student, studentId)
  assert.deepEqual(body, {
    status: 'ok',
    count: 1,
    data: [{
      id: 'attempt-css',
      role: 'Frontend Developer',
      correctAnswers: 12,
      totalQuestions: 15,
      percentage: 80,
      completedAt: completedAt.toISOString(),
      skill: 'CSS',
      passed: true,
    }],
  })
})

test('browser-owner middleware rejects missing keys and hashes valid profile keys', () => {
  let statusCode
  let nextCalled = false
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    json() {
      return this
    },
  }

  requireBrowserOwner({ get: () => undefined }, response, () => {
    nextCalled = true
  })
  assert.equal(statusCode, 401)
  assert.equal(nextCalled, false)

  const validToken = '2f22cda0-894c-46ad-a510-d8f211bc3710'
  const request = { get: () => validToken }
  requireBrowserOwner(request, response, () => {
    nextCalled = true
  })
  assert.equal(nextCalled, true)
  assert.notEqual(request.roadmapOwnerHash, validToken)
})

test('all assessment API endpoints require a browser-owner key', async (context) => {
  const app = express()
  app.use(express.json())
  app.use('/api/assessments', assessmentsRouter)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  context.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  })

  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}/api/assessments`
  const requests = [
    fetch(`${baseUrl}/questions?role=Frontend%20Developer`),
    fetch(`${baseUrl}/history`),
    fetch(`${baseUrl}/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Frontend Developer', skill: 'HTML', taskId: 'task-1' }),
    }),
    fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Frontend Developer', answers: [] }),
    }),
  ]
  const responses = await Promise.all(requests)

  assert.deepEqual(responses.map((response) => response.status), [401, 401, 401, 401])

  const issuedAttemptWithoutSession = await fetch(`${baseUrl}/attempts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710',
    },
    body: JSON.stringify({
      role: 'Frontend Developer',
      skill: 'HTML',
      taskId: '507f1f77bcf86cd799439013',
    }),
  })
  assert.equal(issuedAttemptWithoutSession.status, 503)
  assert.match((await issuedAttemptWithoutSession.json()).message, /database/)

  const unissuedSkillSubmission = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710',
    },
    body: JSON.stringify({
      role: 'Frontend Developer',
      skill: 'HTML',
      answers: [],
    }),
  })
  assert.equal(unissuedSkillSubmission.status, 400)
  assert.match((await unissuedSkillSubmission.json()).message, /issued attempt/)

  const authenticatedResponse = await fetch(`${baseUrl}/questions?role=Frontend%20Developer`, {
    headers: { 'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710' },
  })
  const authenticatedBody = await authenticatedResponse.json()
  assert.equal(authenticatedResponse.status, 200)
  assert.equal(Object.hasOwn(authenticatedBody.data[0], 'correctOptionId'), false)
  assert.equal(Object.hasOwn(authenticatedBody.data[0], 'explanation'), false)

  const htmlQuestionsResponse = await fetch(
    `${baseUrl}/questions?role=Frontend%20Developer&skill=HTML`,
    { headers: { 'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710' } },
  )
  const htmlQuestionsBody = await htmlQuestionsResponse.json()
  assert.equal(htmlQuestionsResponse.status, 200)
  assert.equal(htmlQuestionsBody.status, 'ok')
  assert.ok(Array.isArray(htmlQuestionsBody.data))
  assert.equal(htmlQuestionsBody.data.length, 15)
  assert.ok(htmlQuestionsBody.data.every((question) => question.skill === 'HTML'))
  assert.ok(htmlQuestionsBody.data.every((question) => (
    typeof question.id === 'string' &&
    typeof question.prompt === 'string' &&
    Array.isArray(question.options) &&
    question.options.length === 4 &&
    !Object.hasOwn(question, 'correctOptionId') &&
    !Object.hasOwn(question, 'explanation')
  )))
})
