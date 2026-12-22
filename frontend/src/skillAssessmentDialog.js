export function createSkillAssessmentDialog(task) {
  return {
    task,
    attemptId: '',
    questions: [],
    answers: {},
    loading: true,
    submitting: false,
    error: '',
    completionError: '',
    result: null,
  }
}

export function getSkillAssessmentQuestionError(questions, skill) {
  if (!Array.isArray(questions) || questions.length !== 15) {
    return `No valid ${skill} assessment is available. The skill was not completed.`
  }

  const questionIds = new Set()
  for (const question of questions) {
    if (
      typeof question?.id !== 'string' ||
      question.id.trim().length === 0 ||
      questionIds.has(question.id) ||
      question.skill !== skill ||
      typeof question.prompt !== 'string' ||
      question.prompt.trim().length === 0 ||
      typeof question.difficulty !== 'string' ||
      typeof question.category !== 'string' ||
      Object.hasOwn(question, 'correctOptionId') ||
      !Array.isArray(question.options) ||
      question.options.length !== 4 ||
      question.options.some((option) => (
        typeof option?.id !== 'string' ||
        option.id.trim().length === 0 ||
        typeof option?.text !== 'string' ||
        option.text.trim().length === 0
      )) ||
      new Set(question.options.map((option) => option.id)).size !== question.options.length ||
      new Set(question.options.map((option) => option.text)).size !== question.options.length
    ) {
      return `No valid ${skill} assessment is available. The skill was not completed.`
    }
    questionIds.add(question.id)
  }

  return ''
}

export function hasAnsweredEverySkillQuestion(dialog) {
  return Boolean(
    dialog?.questions.length > 0 &&
    dialog.questions.every((question) => typeof dialog.answers[question.id] === 'string'),
  )
}

export function getUnansweredSkillQuestionCount(dialog) {
  if (!dialog?.questions?.length) return 0
  return dialog.questions.filter((question) => typeof dialog.answers[question.id] !== 'string').length
}

export function skillAssessmentDialogReducer(state, action) {
  switch (action.type) {
    case 'open':
    case 'retry':
      return createSkillAssessmentDialog(action.task)
    case 'questions-loaded':
      return state?.task._id === action.taskId
        ? { ...state, attemptId: action.attemptId, questions: action.questions, loading: false, error: '' }
        : state
    case 'load-failed':
      return state?.task._id === action.taskId
        ? { ...state, loading: false, error: action.message }
        : state
    case 'answer':
      return state && !state.loading && !state.submitting && !state.result
        ? { ...state, answers: { ...state.answers, [action.questionId]: action.optionId }, error: '' }
        : state
    case 'unanswered':
      return state
        ? { ...state, error: 'Answer every question before submitting the assessment.' }
        : state
    case 'submit-started':
      return state ? { ...state, submitting: true, error: '', completionError: '' } : state
    case 'submit-failed':
      return state ? { ...state, submitting: false, error: action.message } : state
    case 'assessment-result':
      return state
        ? { ...state, submitting: action.result.passed, result: action.result, answers: action.answers }
        : state
    case 'completion-started':
      return state ? { ...state, submitting: true, completionError: '' } : state
    case 'completion-failed':
      return state
        ? { ...state, submitting: false, completionError: action.message }
        : state
    case 'cancel':
    case 'completed':
      return null
    default:
      return state
  }
}
