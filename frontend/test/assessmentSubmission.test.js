import assert from 'node:assert/strict'
import test from 'node:test'
import { getAssessmentSubmissionResultError } from '../src/assessmentSubmission.js'

const questions = [{ id: 'q1' }, { id: 'q2' }]
const validResult = {
  id: 'attempt-id',
  correctAnswers: 1,
  totalQuestions: 2,
  percentage: 50,
  feedback: [
    {
      questionId: 'q1',
      prompt: 'Question one?',
      selectedAnswer: 'Answer one',
      correctAnswer: 'Answer one',
      isCorrect: true,
      explanation: 'Answer one is correct.',
    },
    {
      questionId: 'q2',
      prompt: 'Question two?',
      selectedAnswer: 'Wrong answer',
      correctAnswer: 'Right answer',
      isCorrect: false,
      explanation: 'Right answer is correct.',
    },
  ],
}

test('accepts a complete successful assessment response', () => {
  assert.equal(getAssessmentSubmissionResultError(validResult, questions), '')
})

test('reports a missing feedback array as a stale or incomplete backend response', () => {
  const resultWithoutFeedback = { ...validResult }
  delete resultWithoutFeedback.feedback
  assert.match(
    getAssessmentSubmissionResultError(resultWithoutFeedback, questions),
    /backend did not return answer feedback/,
  )
})

test('reports incomplete, malformed, duplicated, and mismatched feedback precisely', () => {
  assert.match(
    getAssessmentSubmissionResultError({ ...validResult, feedback: validResult.feedback.slice(0, 1) }, questions),
    /incomplete \(1 of 2 questions\)/,
  )

  assert.match(
    getAssessmentSubmissionResultError({
      ...validResult,
      feedback: validResult.feedback.map((feedback) => ({ ...feedback, explanation: undefined })),
    }, questions),
    /malformed answer feedback/,
  )

  assert.match(
    getAssessmentSubmissionResultError({
      ...validResult,
      feedback: [validResult.feedback[0], { ...validResult.feedback[0] }],
    }, questions),
    /malformed answer feedback/,
  )
})

test('reports malformed score and missing result without exposing a generic error', () => {
  assert.match(
    getAssessmentSubmissionResultError({ ...validResult, percentage: '50' }, questions),
    /incomplete score/,
  )
  assert.match(
    getAssessmentSubmissionResultError(null, questions),
    /did not return an assessment result/,
  )
})
