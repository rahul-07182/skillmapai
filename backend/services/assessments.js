const assessmentQuestions = require('../config/assessmentQuestions')
const skillRoles = require('../config/skillRoles')

const ASSESSMENT_HISTORY_LIMIT = 100
const ASSESSMENT_RECENT_ATTEMPTS_LIMIT = 20
const SKILL_ASSESSMENT_QUESTION_COUNT = 15
const SKILL_ASSESSMENT_PASSING_PERCENTAGE = 80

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

function selectRandomQuestions(questions, count, random) {
  if (questions.length < count) {
    throw new AssessmentError(`At least ${count} questions are required for this skill.`, 503)
  }
  const shuffled = [...questions]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))))
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]]
  }
  return shuffled.slice(0, count)
}

function toPublicSkillQuestion(question) {
  return {
    id: question.id || question.questionId,
    skill: question.skill,
    difficulty: question.difficulty,
    category: question.category || 'fundamentals',
    prompt: question.prompt,
    options: question.options.map(({ id, text }) => ({ id, text })),
  }
}

function buildQuestionSnapshot(question) {
  return {
    questionId: question.id || question.questionId,
    skill: question.skill,
    difficulty: question.difficulty || 'Beginner',
    category: question.category || 'fundamentals',
    prompt: question.prompt,
    options: question.options.map(({ id, text }) => ({ id, text })),
    correctOptionId: question.correctOptionId,
    explanation: question.explanation,
  }
}

async function createSkillAssessmentAttempt({
  role,
  skill,
  taskId,
  ownerKeyHash,
  studentId,
  RoadmapModel,
  AttemptModel,
  random = Math.random,
}) {
  const roleQuestions = getRoleQuestionBank(role)
  const requiredSkills = skillRoles[role].map(({ name }) => name)
  if (!requiredSkills.includes(skill)) {
    throw new AssessmentError('Choose a skill included in the selected role.')
  }
  if (!RoadmapModel || !AttemptModel || !studentId || typeof taskId !== 'string') {
    throw new AssessmentError('A signed-in student and roadmap task are required to start this assessment.', 401)
  }

  const roadmap = await RoadmapModel.findOne({
    ownerKeyHash,
    role,
    'tasks._id': taskId,
  })
  if (!roadmap) {
    throw new AssessmentError('Roadmap task not found for this browser profile.', 404)
  }
  const task = roadmap.tasks.find((item) => String(item._id) === taskId)
  if (!task || task.skillName !== skill) {
    throw new AssessmentError('The selected skill does not match this roadmap task.', 400)
  }
  if (!roadmap.student) {
    throw new AssessmentError('This roadmap is not linked to the signed-in student.', 403)
  }
  if (String(roadmap.student) !== String(studentId)) {
    throw new AssessmentError('This roadmap belongs to a different student.', 403)
  }

  const questions = selectRandomQuestions(
    roleQuestions.filter((question) => question.skill === skill),
    SKILL_ASSESSMENT_QUESTION_COUNT,
    random,
  )
  const snapshots = questions.map(buildQuestionSnapshot)
  const attempt = await AttemptModel.create({
    ownerKeyHash,
    role,
    skill,
    student: studentId,
    roadmap: roadmap._id,
    roadmapTaskId: taskId,
    state: 'issued',
    answers: [],
    questionSnapshots: snapshots,
    correctAnswers: 0,
    totalQuestions: SKILL_ASSESSMENT_QUESTION_COUNT,
    percentage: 0,
    completedAt: null,
  })

  return {
    id: String(attempt._id),
    role,
    skill,
    questions: questions.map(toPublicSkillQuestion),
  }
}

function validateIssuedAnswers(answers, questionSnapshots) {
  if (!Array.isArray(answers) || answers.length !== questionSnapshots.length) {
    throw new AssessmentError('Answer every question exactly once before submitting.')
  }
  const questionsById = new Map(questionSnapshots.map((question) => [question.questionId, question]))
  const seenQuestionIds = new Set()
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
    const question = questionsById.get(answer.questionId)
    if (!question || seenQuestionIds.has(answer.questionId)) {
      throw new AssessmentError('Answers must contain each issued question exactly once.')
    }
    if (!question.options.some((option) => option.id === answer.selectedOptionId)) {
      throw new AssessmentError('An answer contains an option that does not belong to its issued question.')
    }
    seenQuestionIds.add(answer.questionId)
    return {
      questionId: question.questionId,
      skill: question.skill,
      selectedOptionId: answer.selectedOptionId,
      isCorrect: answer.selectedOptionId === question.correctOptionId,
    }
  })
  if (seenQuestionIds.size !== questionSnapshots.length) {
    throw new AssessmentError('Answers must contain each issued question exactly once.')
  }
  return scoredAnswers
}

function getLearningRecommendations(skill, feedback) {
  const lessonTitles = {
    semantics: 'Semantic HTML practice',
    layout: 'Flexbox and Grid layout',
    'responsive-layout': 'Responsive CSS layout',
    async: 'Promises and async/await',
    promises: 'JavaScript Promises',
    state: 'React state and hooks',
    hooks: 'React state and hooks',
    forms: 'Accessible form controls',
    accessibility: 'Accessible interface fundamentals',
    'data-cleaning': 'Data cleaning and validation',
  }
  const objectives = [...new Set(
    feedback.filter((item) => !item.isCorrect).map((item) => item.category),
  )]
  return objectives.map((objective) => ({
    objective,
    title: lessonTitles[objective] || `${skill} ${objective.replace(/-/g, ' ')}`,
    skill,
  }))
}

async function submitIssuedSkillAssessment({
  attemptId,
  answers,
  ownerKeyHash,
  studentId,
  AttemptModel,
}) {
  if (!Array.isArray(answers)) {
    throw new AssessmentError('Answers must be submitted as an array.')
  }
  const issuedAttempt = await AttemptModel.findOne({
    _id: attemptId,
    ownerKeyHash,
    student: studentId,
    state: 'issued',
  }).select('+questionSnapshots')
  if (!issuedAttempt) {
    throw new AssessmentError('Assessment attempt not found, already submitted, or owned by another student.', 404)
  }
  const questionSnapshots = issuedAttempt.questionSnapshots || []
  if (
    issuedAttempt.totalQuestions !== SKILL_ASSESSMENT_QUESTION_COUNT ||
    questionSnapshots.length !== SKILL_ASSESSMENT_QUESTION_COUNT ||
    questionSnapshots.some((question) => question.skill !== issuedAttempt.skill)
  ) {
    throw new AssessmentError('The issued assessment attempt is invalid and cannot be graded.', 409)
  }

  const scoredAnswers = validateIssuedAnswers(answers, questionSnapshots)
  const correctAnswers = scoredAnswers.filter((answer) => answer.isCorrect).length
  const totalQuestions = scoredAnswers.length
  const percentage = Math.round((correctAnswers / totalQuestions) * 100)
  const passed = correctAnswers >= 12
  const completedAt = new Date()
  const gradedAttempt = await AttemptModel.findOneAndUpdate(
    {
      _id: attemptId,
      ownerKeyHash,
      student: studentId,
      state: 'issued',
    },
    {
      $set: {
        state: 'graded',
        answers: scoredAnswers,
        correctAnswers,
        totalQuestions,
        percentage,
        passed,
        completedAt,
      },
    },
    { new: true, runValidators: true },
  ).select('+questionSnapshots')
  if (!gradedAttempt) {
    throw new AssessmentError('This assessment attempt has already been submitted.', 409)
  }

  const feedback = buildAnswerFeedback(questionSnapshots, scoredAnswers)
  return {
    ...toPublicAttempt(gradedAttempt),
    skill: gradedAttempt.skill,
    passed,
    passingPercentage: SKILL_ASSESSMENT_PASSING_PERCENTAGE,
    feedback: feedback.map((item) => {
      if (item.isCorrect) {
        const { correctOptionId, correctAnswer, explanation, ...answeredCorrectly } = item
        return answeredCorrectly
      }
      return item
    }),
    recommendations: getLearningRecommendations(gradedAttempt.skill, feedback),
  }
}

async function getAssessmentQuestions(role, {
  ownerKeyHash,
  AttemptModel,
  random = Math.random,
  skill,
} = {}) {
  const questions = getRoleQuestionBank(role)
  const roleSkills = skillRoles[role].map(({ name }) => name)
  if (skill !== undefined && !roleSkills.includes(skill)) {
    throw new AssessmentError('Choose a skill included in the selected role.')
  }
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

  if (skill) {
    const skillQuestions = questions.filter((question) => question.skill === skill)
    if (skillQuestions.length === 0) {
      throw new AssessmentError(`No assessment questions are available for ${skill}.`, 404)
    }
    return skillQuestions.map(({ id, skill: questionSkill, difficulty, prompt, options }) => ({
      id,
      skill: questionSkill,
      difficulty,
      prompt,
      options: options.map(({ id: optionId, text }) => ({ id: optionId, text })),
    }))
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
    Object.keys(body).some((field) => !['role', 'skill', 'answers'].includes(field)) ||
    typeof body.role !== 'string' ||
    (body.skill !== undefined && typeof body.skill !== 'string') ||
    !Array.isArray(body.answers)
  ) {
    throw new AssessmentError('Request body must contain only a role, optional skill, and an answers array.')
  }
}

function scoreAssessment(role, answers, skill) {
  const questions = getRoleQuestionBank(role)
  const requiredSkills = skillRoles[role].map(({ name }) => name)
  if (skill !== undefined && !requiredSkills.includes(skill)) {
    throw new AssessmentError('Choose a skill included in the selected role.')
  }
  const selectedQuestions = skill
    ? questions.filter((question) => question.skill === skill)
    : questions
  if (skill && selectedQuestions.length === 0) {
    throw new AssessmentError(`No assessment questions are available for ${skill}.`, 404)
  }
  if (!Array.isArray(answers)) {
    throw new AssessmentError('Answers must be submitted as an array.')
  }
  const expectedAnswerCount = skill ? selectedQuestions.length : requiredSkills.length
  if (answers.length !== expectedAnswerCount) {
    throw new AssessmentError('Answer every question exactly once before submitting.')
  }

  const questionById = new Map(selectedQuestions.map((question) => [question.id, question]))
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
    if (
      !requiredSkills.includes(question.skill) ||
      (skill ? question.skill !== skill : seenSkills.has(question.skill))
    ) {
      throw new AssessmentError(skill
        ? 'The assessment must contain only questions for the selected skill.'
        : 'The assessment must contain one question for each required skill.')
    }
    if (!question.options.some((option) => option.id === answer.selectedOptionId)) {
      throw new AssessmentError('An answer contains an option that does not belong to its question.')
    }

    seenQuestionIds.add(answer.questionId)
    seenSkills.add(question.skill)
    questionSnapshots.push(buildQuestionSnapshot(question))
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

  if (!skill && seenSkills.size !== requiredSkills.length) {
    throw new AssessmentError('The assessment must contain one question for each required skill.')
  }

  return {
    answers: scoredAnswers,
    questionSnapshots,
    correctAnswers,
    totalQuestions: scoredAnswers.length,
    percentage: Math.round((correctAnswers / scoredAnswers.length) * 100),
  }
}

function toPublicAttempt(attempt) {
  const result = {
    id: attempt._id.toString(),
    role: attempt.role,
    correctAnswers: attempt.correctAnswers,
    totalQuestions: attempt.totalQuestions,
    percentage: attempt.percentage,
    completedAt: attempt.completedAt,
  }
  if (typeof attempt.skill === 'string') result.skill = attempt.skill
  if (typeof attempt.passed === 'boolean') result.passed = attempt.passed
  return result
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
      category: question.category || 'fundamentals',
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

async function submitAssessment({
  role,
  skill,
  answers,
  ownerKeyHash,
  studentId,
  AttemptModel,
}) {
  const scored = scoreAssessment(role, answers, skill)
  const attempt = await AttemptModel.create({
    ownerKeyHash,
    ...(studentId ? { student: studentId } : {}),
    role,
    state: 'graded',
    ...(skill ? { skill } : {}),
    ...(skill ? { passed: scored.percentage >= SKILL_ASSESSMENT_PASSING_PERCENTAGE } : {}),
    ...scored,
    completedAt: new Date(),
  })
  return {
    ...toPublicAttempt(attempt),
    ...(skill ? {
      skill,
      passed: attempt.percentage >= SKILL_ASSESSMENT_PASSING_PERCENTAGE,
      passingPercentage: SKILL_ASSESSMENT_PASSING_PERCENTAGE,
    } : {}),
    feedback: buildAnswerFeedback(attempt.questionSnapshots, attempt.answers),
  }
}

async function listAssessmentHistory(ownerKeyHash, AttemptModel, studentId) {
  const filter = {
    ownerKeyHash,
    $or: [{ state: 'graded' }, { state: { $exists: false } }],
  }
  if (studentId) filter.student = studentId
  const [count, attempts] = await Promise.all([
    AttemptModel.countDocuments(filter),
    AttemptModel.find(filter)
      .sort({ completedAt: -1 })
      .limit(ASSESSMENT_HISTORY_LIMIT)
      .select('role skill passed correctAnswers totalQuestions percentage completedAt')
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
  SKILL_ASSESSMENT_QUESTION_COUNT,
  SKILL_ASSESSMENT_PASSING_PERCENTAGE,
  AssessmentError,
  buildAnswerFeedback,
  createSkillAssessmentAttempt,
  getLearningRecommendations,
  getAssessmentQuestions,
  listAssessmentHistory,
  scoreAssessment,
  selectRandomQuestions,
  submitIssuedSkillAssessment,
  submitAssessment,
  validateAssessmentRequestBody,
}
