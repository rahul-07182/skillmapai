const assessmentQuestions = require('../config/assessmentQuestions')
const skillRoles = require('../config/skillRoles')

const ASSESSMENT_HISTORY_LIMIT = 100
const ASSESSMENT_RECENT_ATTEMPTS_LIMIT = 20

class AssessmentError extends Error {
  constructor(message, statusCode = 400) {
    super(message)
    this.name = 'AssessmentError'
    this.statusCode = statusCode
  }
}

function getRoleQuestionBank(role) {
  const questions = Object.hasOwn(assessmentQuestions, role)
    ? assessmentQuestions[role]
    : null
  if (!questions) {
    throw new AssessmentError('Choose one of the supported target roles.')
  }
  return questions
}

function randomItem(items, random) {
  const index = Math.min(items.length - 1, Math.floor(random() * items.length))
  return items[index]
}

async function getAssessmentQuestions(role, {
  ownerKeyHash,
  AttemptModel,
  random = Math.random,
} = {}) {
  const questions = getRoleQuestionBank(role)
  const recentQuestionIds = new Set()

  if (ownerKeyHash && AttemptModel) {
    const recentAttempts = await AttemptModel.find({ ownerKeyHash, role })
      .sort({ completedAt: -1 })
      .limit(ASSESSMENT_RECENT_ATTEMPTS_LIMIT)
      .select('questionSnapshots.questionId answers.questionId')
      .lean()
    for (const attempt of recentAttempts) {
      for (const selectedQuestion of attempt.questionSnapshots || []) {
        if (typeof selectedQuestion.questionId === 'string') {
          recentQuestionIds.add(selectedQuestion.questionId)
        }
      }
      for (const answer of attempt.answers || []) {
        if (typeof answer.questionId === 'string') {
          recentQuestionIds.add(answer.questionId)
        }
      }
    }
  }

  const selectedQuestions = skillRoles[role].map(({ name: skill }) => {
    const skillQuestions = questions.filter((question) => question.skill === skill)
    const unseenQuestions = skillQuestions.filter((question) => !recentQuestionIds.has(question.id))
    const candidates = unseenQuestions.length > 0 ? unseenQuestions : skillQuestions
    if (candidates.length === 0) {
      throw new AssessmentError(`No assessment questions are available for ${skill}.`, 500)
    }
    return randomItem(candidates, random)
  })

  return selectedQuestions.map(({ id, skill, difficulty, prompt, options }) => ({
    id,
    skill,
    difficulty,
    prompt,
    options: options.map(({ id: optionId, text }) => ({ id: optionId, text })),
  }))
}

function validateAssessmentRequestBody(body) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((field) => !['role', 'answers'].includes(field)) ||
    typeof body.role !== 'string' ||
    !Array.isArray(body.answers)
  ) {
    throw new AssessmentError('Request body must contain only a role and an answers array.')
  }
}

function scoreAssessment(role, answers) {
  const questions = getRoleQuestionBank(role)
  const requiredSkills = skillRoles[role].map(({ name }) => name)
  if (!Array.isArray(answers)) {
    throw new AssessmentError('Answers must be submitted as an array.')
  }
  if (answers.length !== requiredSkills.length) {
    throw new AssessmentError('Answer every question exactly once before submitting.')
  }

  const questionById = new Map(questions.map((question) => [question.id, question]))
  const seenQuestionIds = new Set()
  const seenSkills = new Set()
  let correctAnswers = 0
  const questionSnapshots = []

  const scoredAnswers = answers.map((answer) => {
    if (
      !answer ||
      typeof answer !== 'object' ||
      Array.isArray(answer) ||
      Object.keys(answer).length !== 2 ||
      typeof answer.questionId !== 'string' ||
      typeof answer.selectedOptionId !== 'string'
    ) {
      throw new AssessmentError('Each answer must contain a questionId and selectedOptionId.')
    }

    const question = questionById.get(answer.questionId)
    if (!question || seenQuestionIds.has(answer.questionId)) {
      throw new AssessmentError('Answers must contain each assessment question exactly once.')
    }
    if (!requiredSkills.includes(question.skill) || seenSkills.has(question.skill)) {
      throw new AssessmentError('The assessment must contain one question for each required skill.')
    }
    if (!question.options.some((option) => option.id === answer.selectedOptionId)) {
      throw new AssessmentError('An answer contains an option that does not belong to its question.')
    }

    seenQuestionIds.add(answer.questionId)
    seenSkills.add(question.skill)
    questionSnapshots.push({
      questionId: question.id,
      skill: question.skill,
      difficulty: question.difficulty,
      prompt: question.prompt,
      options: question.options.map((option) => ({ id: option.id, text: option.text })),
      correctOptionId: question.correctOptionId,
      explanation: question.explanation,
    })
    const isCorrect = answer.selectedOptionId === question.correctOptionId
    if (isCorrect) correctAnswers += 1

    return {
      questionId: question.id,
      skill: question.skill,
      difficulty: question.difficulty,
      selectedOptionId: answer.selectedOptionId,
      isCorrect,
    }
  })

  return {
    answers: scoredAnswers,
    questionSnapshots,
    correctAnswers,
    totalQuestions: scoredAnswers.length,
    percentage: Math.round((correctAnswers / scoredAnswers.length) * 100),
  }
}

function toPublicAttempt(attempt) {
  return {
    id: attempt._id.toString(),
    role: attempt.role,
    correctAnswers: attempt.correctAnswers,
    totalQuestions: attempt.totalQuestions,
    percentage: attempt.percentage,
    completedAt: attempt.completedAt,
  }
}

function buildAnswerFeedback(questionSnapshots, answers) {
  const questionsById = new Map(questionSnapshots.map((question) => [question.questionId, question]))

  return answers.map((answer) => {
    const question = questionsById.get(answer.questionId)
    const selectedOption = question.options.find((option) => option.id === answer.selectedOptionId)
    const correctOption = question.options.find((option) => option.id === question.correctOptionId)

    return {
      questionId: question.questionId,
      skill: question.skill,
      difficulty: question.difficulty,
      prompt: question.prompt,
      selectedOptionId: selectedOption.id,
      selectedAnswer: selectedOption.text,
      correctOptionId: correctOption.id,
      correctAnswer: correctOption.text,
      isCorrect: answer.isCorrect,
      explanation: question.explanation,
    }
  })
}

async function submitAssessment({ role, answers, ownerKeyHash, AttemptModel }) {
  const scored = scoreAssessment(role, answers)
  const attempt = await AttemptModel.create({
    ownerKeyHash,
    role,
    ...scored,
  })
  return {
    ...toPublicAttempt(attempt),
    feedback: buildAnswerFeedback(attempt.questionSnapshots, attempt.answers),
  }
}

async function listAssessmentHistory(ownerKeyHash, AttemptModel) {
  const filter = { ownerKeyHash }
  const [count, attempts] = await Promise.all([
    AttemptModel.countDocuments(filter),
    AttemptModel.find(filter)
      .sort({ completedAt: -1 })
      .limit(ASSESSMENT_HISTORY_LIMIT)
      .select('role correctAnswers totalQuestions percentage completedAt')
      .lean(),
  ])

  return {
    count,
    data: attempts.map(toPublicAttempt),
  }
}

module.exports = {
  ASSESSMENT_HISTORY_LIMIT,
  ASSESSMENT_RECENT_ATTEMPTS_LIMIT,
  AssessmentError,
  buildAnswerFeedback,
  getAssessmentQuestions,
  listAssessmentHistory,
  scoreAssessment,
  submitAssessment,
  validateAssessmentRequestBody,
}
