import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getSkillAssessmentQuestionError,
  getUnansweredSkillQuestionCount,
  hasAnsweredEverySkillQuestion,
  skillAssessmentDialogReducer,
} from '../src/skillAssessmentDialog.js'

const task = { _id: 'task-id', skillName: 'HTML', status: 'in_progress' }
const questions = Array.from({ length: 15 }, (_, index) => ({
  id: `html-${index + 1}`,
  skill: 'HTML',
  difficulty: 'Intermediate',
  category: 'semantics',
  prompt: `HTML scenario ${index + 1}`,
  options: ['one', 'two', 'three', 'four'].map((text, optionIndex) => ({
    id: String.fromCharCode(97 + optionIndex),
    text,
  })),
}))

test('opens and cancels a skill assessment without changing the previous task status', () => {
  let dialog = skillAssessmentDialogReducer(null, { type: 'open', task })
  assert.equal(dialog.task, task)
  assert.equal(dialog.loading, true)
  assert.equal(task.status, 'in_progress')

  dialog = skillAssessmentDialogReducer(dialog, { type: 'cancel' })
  assert.equal(dialog, null)
  assert.equal(task.status, 'in_progress')
})

test('requires fifteen skill-specific questions with four unique options and hidden answer keys', () => {
  assert.match(getSkillAssessmentQuestionError([], 'HTML'), /No valid HTML assessment/)
  assert.match(getSkillAssessmentQuestionError(questions.slice(0, 14), 'HTML'), /No valid HTML assessment/)
  assert.match(getSkillAssessmentQuestionError([{ ...questions[0], skill: 'CSS' }, ...questions.slice(1)], 'HTML'), /No valid HTML assessment/)
  assert.match(getSkillAssessmentQuestionError([questions[0], ...questions.slice(1, 14), questions[0]], 'HTML'), /No valid HTML assessment/)
  assert.match(getSkillAssessmentQuestionError([
    { ...questions[0], correctOptionId: 'a' },
    ...questions.slice(1),
  ], 'HTML'), /No valid HTML assessment/)
  assert.match(getSkillAssessmentQuestionError([
    { ...questions[0], options: questions[0].options.slice(0, 3) },
    ...questions.slice(1),
  ], 'HTML'), /No valid HTML assessment/)
  assert.match(getSkillAssessmentQuestionError([
    { ...questions[0], options: questions[0].options.map((option) => ({ ...option, text: 'duplicate' })) },
    ...questions.slice(1),
  ], 'HTML'), /No valid HTML assessment/)
  assert.equal(getSkillAssessmentQuestionError(questions, 'HTML'), '')
})

test('tracks all fifteen answers, prevents unanswered submission, and leaves the task incomplete', () => {
  let dialog = skillAssessmentDialogReducer(null, { type: 'open', task })
  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'questions-loaded',
    taskId: task._id,
    attemptId: 'issued-attempt',
    questions,
  })
  assert.equal(dialog.attemptId, 'issued-attempt')
  assert.equal(getUnansweredSkillQuestionCount(dialog), 15)
  assert.equal(hasAnsweredEverySkillQuestion(dialog), false)

  for (const question of questions.slice(0, 14)) {
    dialog = skillAssessmentDialogReducer(dialog, {
      type: 'answer',
      questionId: question.id,
      optionId: 'a',
    })
  }
  assert.equal(getUnansweredSkillQuestionCount(dialog), 1)
  assert.equal(hasAnsweredEverySkillQuestion(dialog), false)

  dialog = skillAssessmentDialogReducer(dialog, { type: 'unanswered' })
  assert.match(dialog.error, /Answer every question/)
  assert.equal(dialog.result, null)
  assert.equal(task.status, 'in_progress')
})

test('shows fail, resets for a fresh attempt on retry, and saves completion only after pass', () => {
  let dialog = skillAssessmentDialogReducer(null, { type: 'open', task })
  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'questions-loaded',
    taskId: task._id,
    attemptId: 'first-attempt',
    questions,
  })
  for (const question of questions) {
    dialog = skillAssessmentDialogReducer(dialog, {
      type: 'answer',
      questionId: question.id,
      optionId: 'a',
    })
  }
  assert.equal(hasAnsweredEverySkillQuestion(dialog), true)
  assert.equal(getUnansweredSkillQuestionCount(dialog), 0)

  dialog = skillAssessmentDialogReducer(dialog, { type: 'submit-started' })
  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'assessment-result',
    result: { id: 'failed-attempt', correctAnswers: 11, totalQuestions: 15, percentage: 73, passed: false },
    answers: dialog.answers,
  })
  assert.equal(dialog.submitting, false)
  assert.equal(dialog.result.passed, false)
  assert.equal(task.status, 'in_progress')

  dialog = skillAssessmentDialogReducer(dialog, { type: 'retry', task })
  assert.equal(dialog.loading, true)
  assert.deepEqual(dialog.answers, {})
  assert.equal(dialog.result, null)
  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'questions-loaded',
    taskId: task._id,
    attemptId: 'new-attempt',
    questions,
  })
  assert.equal(dialog.attemptId, 'new-attempt')
  for (const question of questions) {
    dialog = skillAssessmentDialogReducer(dialog, {
      type: 'answer',
      questionId: question.id,
      optionId: 'a',
    })
  }
  dialog = skillAssessmentDialogReducer(dialog, { type: 'submit-started' })
  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'assessment-result',
    result: { id: 'passed-attempt', correctAnswers: 12, totalQuestions: 15, percentage: 80, passed: true },
    answers: dialog.answers,
  })
  assert.equal(dialog.submitting, true)

  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'completion-failed',
    message: 'Could not save completion.',
  })
  assert.equal(dialog.submitting, false)
  assert.match(dialog.completionError, /Could not save completion/)
  dialog = skillAssessmentDialogReducer(dialog, { type: 'completed' })
  assert.equal(dialog, null)
})

test('offers an assessment-load retry without updating the task status', () => {
  let dialog = skillAssessmentDialogReducer(null, { type: 'open', task })
  dialog = skillAssessmentDialogReducer(dialog, {
    type: 'load-failed',
    taskId: task._id,
    message: 'Unable to load questions.',
  })
  assert.equal(dialog.loading, false)
  assert.match(dialog.error, /Unable to load/)
  assert.equal(task.status, 'in_progress')
  dialog = skillAssessmentDialogReducer(dialog, { type: 'retry', task })
  assert.equal(dialog.loading, true)
  assert.equal(dialog.error, '')
})
