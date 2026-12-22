const test = require('node:test')
const assert = require('node:assert/strict')
const AssessmentAttempt = require('../models/AssessmentAttempt')

const validAttempt = {
  ownerKeyHash: 'hashed-browser-owner-key',
  role: 'Frontend Developer',
  questionSnapshots: [
    {
      questionId: 'frontend-html-semantic-controls',
      skill: 'HTML',
      difficulty: 'Beginner',
      prompt: 'Which element submits a form?',
      options: [
        { id: 'a', text: 'A link' },
        { id: 'b', text: 'A submit button' },
        { id: 'c', text: 'A paragraph' },
        { id: 'd', text: 'A span' },
      ],
      correctOptionId: 'b',
      explanation: 'A submit button provides native form submission.',
    },
  ],
  answers: [
    {
      questionId: 'frontend-html-semantic-controls',
      skill: 'HTML',
      selectedOptionId: 'b',
      isCorrect: true,
    },
  ],
  correctAnswers: 1,
  totalQuestions: 1,
  percentage: 100,
}

test('validates a completed attempt and supplies completion timestamps', async () => {
  const attempt = new AssessmentAttempt(validAttempt)
  await attempt.validate()
  assert.ok(attempt.completedAt instanceof Date)
  assert.equal(AssessmentAttempt.schema.path('ownerKeyHash').options.select, false)
  assert.equal(AssessmentAttempt.schema.path('questionSnapshots').options.select, false)
  assert.equal(attempt.questionSnapshots.length, 1)
})

test('rejects invalid score values and missing owner scope', async () => {
  const invalidAttempt = new AssessmentAttempt({
    ...validAttempt,
    ownerKeyHash: undefined,
    correctAnswers: 1.5,
    totalQuestions: 2,
    percentage: 101,
  })
  let error
  try {
    await invalidAttempt.validate()
  } catch (validationError) {
    error = validationError
  }

  assert.ok(error)
  assert.ok(error.errors.ownerKeyHash)
  assert.ok(error.errors.correctAnswers)
  assert.ok(error.errors.answers)
  assert.ok(error.errors.percentage)
})

test('rejects snapshots that do not match the submitted question IDs', async () => {
  const attempt = new AssessmentAttempt({
    ...validAttempt,
    questionSnapshots: [],
  })
  await assert.rejects(attempt.validate(), (error) => (
    Boolean(error.errors.questionSnapshots)
  ))
})

test('accepts a private issued attempt with fifteen unanswered snapshots', async () => {
  const questionSnapshots = Array.from({ length: 15 }, (_, index) => ({
    questionId: `html-${index}`,
    skill: 'HTML',
    difficulty: 'Beginner',
    prompt: `Question ${index}`,
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
      { id: 'c', text: 'C' },
      { id: 'd', text: 'D' },
    ],
    correctOptionId: 'a',
    explanation: 'Explanation.',
  }))
  const attempt = new AssessmentAttempt({
    ownerKeyHash: 'hashed-browser-owner-key',
    role: 'Frontend Developer',
    skill: 'HTML',
    student: '507f1f77bcf86cd799439011',
    roadmap: '507f1f77bcf86cd799439012',
    roadmapTaskId: '507f1f77bcf86cd799439013',
    state: 'issued',
    answers: [],
    questionSnapshots,
    totalQuestions: 15,
    correctAnswers: 0,
    percentage: 0,
    completedAt: null,
  })
  await attempt.validate()
  assert.equal(attempt.state, 'issued')
  assert.equal(attempt.answers.length, 0)
  assert.equal(attempt.questionSnapshots.length, 15)
  assert.ok(attempt.questionSnapshots.every((question) => question.correctOptionId === 'a'))
})

test('rejects issued attempts without fifteen fixed questions or roadmap ownership', async () => {
  const attempt = new AssessmentAttempt({
    ownerKeyHash: 'hashed-browser-owner-key',
    role: 'Frontend Developer',
    skill: 'HTML',
    state: 'issued',
    answers: [],
    questionSnapshots: [{
      ...validAttempt.questionSnapshots[0],
      category: 'semantics',
    }],
    totalQuestions: 1,
    correctAnswers: 0,
    percentage: 0,
    completedAt: null,
  })
  await assert.rejects(attempt.validate(), (error) => (
    Boolean(error.errors.state) &&
    Boolean(error.errors.questionSnapshots)
  ))
})
