const test = require('node:test')
const assert = require('node:assert/strict')
const assessmentQuestions = require('../config/assessmentQuestions')
const skillRoles = require('../config/skillRoles')
const { createRoadmap } = require('../services/learningRoadmaps')
const {
  AssessmentError,
  createSkillAssessmentAttempt,
  SKILL_ASSESSMENT_PASSING_PERCENTAGE,
  SKILL_ASSESSMENT_QUESTION_COUNT,
  selectRandomQuestions,
  submitIssuedSkillAssessment,
} = require('../services/assessments')

function makeRoadmap(role, skill, taskId, studentId = 'student-1') {
  return {
    _id: 'roadmap-1',
    role,
    student: studentId,
    tasks: [{ _id: taskId, skillName: skill, status: 'in_progress' }],
  }
}

function makeIssuedAttempt(role, skill, snapshots = assessmentQuestions[role]
  .filter((question) => question.skill === skill)
  .slice(0, SKILL_ASSESSMENT_QUESTION_COUNT)) {
  return {
    _id: '507f1f77bcf86cd799439011',
    ownerKeyHash: 'owner-hash',
    student: 'student-1',
    role,
    skill,
    roadmap: 'roadmap-1',
    roadmapTaskId: 'task-1',
    state: 'issued',
    totalQuestions: SKILL_ASSESSMENT_QUESTION_COUNT,
    questionSnapshots: snapshots.map((question) => ({
      questionId: question.id || question.questionId,
      skill: question.skill,
      difficulty: question.difficulty || 'Beginner',
      category: question.category || 'fundamentals',
      prompt: question.prompt,
      options: question.options,
      correctOptionId: question.correctOptionId,
      explanation: question.explanation,
    })),
    answers: [],
  }
}

function answersFor(attempt, correctCount) {
  return attempt.questionSnapshots.map((question, index) => ({
    questionId: question.questionId,
    selectedOptionId: index < correctCount
      ? question.correctOptionId
      : question.options.find((option) => option.id !== question.correctOptionId).id,
  }))
}

test('every supported roadmap skill has fifteen unique, valid, skill-specific questions', () => {
  for (const [role, skills] of Object.entries(skillRoles)) {
    for (const { name: skill } of skills) {
      const bank = assessmentQuestions[role].filter((question) => question.skill === skill)
      assert.equal(bank.length, 15, `${role}/${skill}`)
      assert.equal(new Set(bank.map((question) => question.id)).size, 15, `${role}/${skill} IDs`)
      assert.equal(new Set(bank.map((question) => question.prompt)).size, 15, `${role}/${skill} prompts`)
      for (const question of bank) {
        assert.equal(question.options.length, 4, question.id)
        assert.equal(new Set(question.options.map((option) => option.id)).size, 4, question.id)
        assert.equal(new Set(question.options.map((option) => option.text)).size, 4, question.id)
        assert.equal(question.options.filter((option) => option.id === question.correctOptionId).length, 1, question.id)
        assert.ok(question.category)
        assert.ok(question.explanation)
      }
    }
  }
})

test('random selection returns fifteen unique questions and fixes the chosen set for an attempt', () => {
  const bank = assessmentQuestions['Frontend Developer'].filter((question) => question.skill === 'HTML')
  const firstSelection = selectRandomQuestions(bank, 15, () => 0.2)
  const repeatedSelection = [...firstSelection]
  const nextSelection = selectRandomQuestions(bank, 15, () => 0.8)
  assert.equal(firstSelection.length, 15)
  assert.equal(new Set(firstSelection.map((question) => question.id)).size, 15)
  assert.deepEqual(repeatedSelection.map((question) => question.id), firstSelection.map((question) => question.id))
  assert.notDeepEqual(nextSelection.map((question) => question.id), firstSelection.map((question) => question.id))
})

test('issues exactly fifteen randomized questions and stores keys privately against the roadmap task', async () => {
  const role = 'Frontend Developer'
  const skill = 'HTML'
  const taskId = 'task-1'
  let persisted
  const issued = await createSkillAssessmentAttempt({
    role,
    skill,
    taskId,
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    RoadmapModel: {
      async findOne(query) {
        assert.deepEqual(query, { ownerKeyHash: 'owner-hash', role, 'tasks._id': taskId })
        return makeRoadmap(role, skill, taskId)
      },
    },
    AttemptModel: {
      async create(record) {
        persisted = record
        return { ...record, _id: 'attempt-1' }
      },
    },
    random: () => 0.63,
  })

  assert.equal(issued.questions.length, 15)
  assert.equal(new Set(issued.questions.map((question) => question.id)).size, 15)
  assert.ok(issued.questions.every((question) => question.skill === skill))
  assert.ok(issued.questions.every((question) => question.options.length === 4))
  assert.ok(issued.questions.every((question) => !Object.hasOwn(question, 'correctOptionId')))
  assert.ok(issued.questions.every((question) => !Object.hasOwn(question, 'explanation')))
  assert.equal(issued.id, 'attempt-1')
  assert.equal(persisted.state, 'issued')
  assert.equal(persisted.student, 'student-1')
  assert.equal(persisted.roadmapTaskId, taskId)
  assert.equal(persisted.questionSnapshots.length, 15)
  assert.equal(persisted.answers.length, 0)
  assert.ok(persisted.questionSnapshots.every((question) => question.correctOptionId))
})

test('issues an assessment for the student who owns a newly bound roadmap', async () => {
  const role = 'Frontend Developer'
  const skill = 'CSS'
  const studentId = 'student-current'
  const savedAnalysis = {
    _id: 'analysis-1',
    student: null,
    role,
    missingSkills: [{
      name: skill,
      whyItMatters: 'Styles user interfaces.',
      beginnerTask: 'Style a profile page.',
    }],
  }
  let roadmapRecord
  const { roadmap } = await createRoadmap({
    analysis: savedAnalysis,
    ownerKeyHash: 'owner-hash',
    studentId,
    RoadmapModel: {
      async findOne() { return null },
      async create(record) {
        roadmapRecord = {
          ...record,
          _id: 'roadmap-1',
          tasks: record.tasks.map((task) => ({ ...task, _id: 'task-1' })),
        }
        return roadmapRecord
      },
    },
  })
  let issuedAttempt
  const result = await createSkillAssessmentAttempt({
    role,
    skill,
    taskId: 'task-1',
    ownerKeyHash: 'owner-hash',
    studentId,
    RoadmapModel: {
      async findOne(query) {
        assert.deepEqual(query, { ownerKeyHash: 'owner-hash', role, 'tasks._id': 'task-1' })
        return roadmap
      },
    },
    AttemptModel: {
      async create(record) {
        issuedAttempt = record
        return { ...record, _id: 'attempt-1' }
      },
    },
    random: () => 0.5,
  })

  assert.equal(roadmapRecord.student, studentId)
  assert.equal(issuedAttempt.student, studentId)
  assert.equal(result.skill, skill)
  assert.equal(result.questions.length, SKILL_ASSESSMENT_QUESTION_COUNT)
})

test('requires the selected roadmap task and authenticated student to match the request', async () => {
  await assert.rejects(createSkillAssessmentAttempt({
    role: 'Frontend Developer',
    skill: 'CSS',
    taskId: 'task-1',
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    RoadmapModel: {
      async findOne() { return makeRoadmap('Frontend Developer', 'HTML', 'task-1') },
    },
    AttemptModel: { async create() { assert.fail('Must not issue a mismatched assessment.') } },
  }), (error) => error instanceof AssessmentError && error.statusCode === 400)

  await assert.rejects(createSkillAssessmentAttempt({
    role: 'Frontend Developer',
    skill: 'HTML',
    taskId: 'task-1',
    ownerKeyHash: 'owner-hash',
    studentId: 'student-2',
    RoadmapModel: {
      async findOne() { return makeRoadmap('Frontend Developer', 'HTML', 'task-1', 'student-1') },
    },
    AttemptModel: { async create() { assert.fail('Must not issue an assessment to a different student.') } },
  }), (error) => (
    error instanceof AssessmentError &&
    error.statusCode === 403 &&
    error.message === 'This roadmap belongs to a different student.'
  ))

  await assert.rejects(createSkillAssessmentAttempt({
    role: 'Frontend Developer',
    skill: 'HTML',
    taskId: 'task-1',
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    RoadmapModel: {
      async findOne() {
        return { ...makeRoadmap('Frontend Developer', 'HTML', 'task-1'), student: null }
      },
    },
    AttemptModel: { async create() { assert.fail('Must not issue an assessment for an unassigned roadmap.') } },
  }), (error) => error instanceof AssessmentError && error.statusCode === 403)
})

test('grades only the fixed issued question set and passes at twelve of fifteen', async () => {
  const attempt = makeIssuedAttempt('Frontend Developer', 'HTML')
  let updateQuery
  let update
  const result = await submitIssuedSkillAssessment({
    attemptId: attempt._id,
    answers: answersFor(attempt, 12),
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    AttemptModel: {
      findOne(query) {
        assert.deepEqual(query, {
          _id: attempt._id,
          ownerKeyHash: 'owner-hash',
          student: 'student-1',
          state: 'issued',
        })
        return { select: () => Promise.resolve(attempt) }
      },
      findOneAndUpdate(query, changes) {
        updateQuery = query
        update = changes.$set
        return {
          select: () => Promise.resolve({
            ...attempt,
            ...update,
            _id: attempt._id,
          }),
        }
      },
    },
  })

  assert.equal(result.correctAnswers, 12)
  assert.equal(result.totalQuestions, 15)
  assert.equal(result.percentage, 80)
  assert.equal(result.passed, true)
  assert.equal(result.passingPercentage, SKILL_ASSESSMENT_PASSING_PERCENTAGE)
  assert.equal(update.state, 'graded')
  assert.equal(update.passed, true)
  assert.equal(updateQuery.state, 'issued')
  assert.equal(result.feedback.length, 15)
  assert.ok(result.feedback.filter((item) => !item.isCorrect).every((item) => item.correctAnswer && item.explanation))
  assert.ok(result.feedback.filter((item) => item.isCorrect).every((item) => !Object.hasOwn(item, 'correctAnswer')))
})

test('fails at eleven of fifteen and recommends lessons only for missed objectives', async () => {
  const attempt = makeIssuedAttempt('Frontend Developer', 'HTML')
  let result
  const first = await submitIssuedSkillAssessment({
    attemptId: attempt._id,
    answers: answersFor(attempt, 11),
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    AttemptModel: {
      findOne() { return { select: () => Promise.resolve(attempt) } },
      findOneAndUpdate(query, changes) {
        result = { ...attempt, ...changes.$set, _id: attempt._id }
        return { select: () => Promise.resolve(result) }
      },
    },
  })
  assert.equal(first.correctAnswers, 11)
  assert.equal(first.percentage, 73)
  assert.equal(first.passed, false)
  assert.equal(result.state, 'graded')
  assert.equal(result.answers.length, 15)
  assert.equal(result.completedAt instanceof Date, true)
  assert.ok(first.recommendations.length > 0)
  assert.deepEqual(
    first.recommendations.map((item) => item.objective),
    [...new Set(first.feedback.filter((item) => !item.isCorrect).map((item) => item.category))],
  )
})

test('rejects unanswered, duplicate, foreign, cross-skill, and tampered submissions', async () => {
  const attempt = makeIssuedAttempt('Frontend Developer', 'HTML')
  const model = {
    findOne() { return { select: () => Promise.resolve(attempt) } },
    findOneAndUpdate() { return { select: () => Promise.resolve(null) } },
  }
  const context = {
    attemptId: attempt._id,
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    AttemptModel: model,
  }

  await assert.rejects(submitIssuedSkillAssessment({
    ...context,
    answers: answersFor(attempt, 12).slice(1),
  }), /Answer every question/)
  const duplicated = answersFor(attempt, 12)
  duplicated[14] = { ...duplicated[0] }
  await assert.rejects(submitIssuedSkillAssessment({ ...context, answers: duplicated }), /each issued question exactly once/)
  const invalidOption = answersFor(attempt, 12)
  invalidOption[0].selectedOptionId = 'not-an-option'
  await assert.rejects(submitIssuedSkillAssessment({ ...context, answers: invalidOption }), /does not belong/)
  const injectedScore = answersFor(attempt, 12)
  injectedScore[0].score = 100
  await assert.rejects(submitIssuedSkillAssessment({ ...context, answers: injectedScore }), /questionId and selectedOptionId/)

  await assert.rejects(submitIssuedSkillAssessment({
    ...context,
    ownerKeyHash: 'another-owner',
    answers: answersFor(attempt, 15),
    AttemptModel: {
      findOne() { return { select: () => Promise.resolve(null) } },
    },
  }), /not found/)
  await assert.rejects(submitIssuedSkillAssessment({
    ...context,
    studentId: 'another-student',
    answers: answersFor(attempt, 15),
    AttemptModel: {
      findOne() { return { select: () => Promise.resolve(null) } },
    },
  }), /not found/)

  const crossSkillQuestion = assessmentQuestions['Frontend Developer']
    .find((question) => question.skill === 'CSS')
  const crossSkillAttempt = makeIssuedAttempt('Frontend Developer', 'HTML', [
    ...attempt.questionSnapshots.slice(0, 14),
    crossSkillQuestion,
  ])
  await assert.rejects(submitIssuedSkillAssessment({
    ...context,
    AttemptModel: {
      findOne() { return { select: () => Promise.resolve(crossSkillAttempt) } },
    },
    answers: answersFor(attempt, 15),
  }), /invalid and cannot be graded/)
})

test('rejects a repeated submission after the issued attempt is atomically graded', async () => {
  const attempt = makeIssuedAttempt('Frontend Developer', 'HTML')
  let submitted = false
  const AttemptModel = {
    findOne() {
      return { select: () => Promise.resolve(submitted ? null : attempt) }
    },
    findOneAndUpdate() {
      submitted = true
      return { select: () => Promise.resolve(null) }
    },
  }

  await assert.rejects(submitIssuedSkillAssessment({
    attemptId: attempt._id,
    answers: answersFor(attempt, 15),
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    AttemptModel,
  }), /already been submitted/)
  await assert.rejects(submitIssuedSkillAssessment({
    attemptId: attempt._id,
    answers: answersFor(attempt, 15),
    ownerKeyHash: 'owner-hash',
    studentId: 'student-1',
    AttemptModel,
  }), /not found/)
})
