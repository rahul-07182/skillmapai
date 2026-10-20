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
