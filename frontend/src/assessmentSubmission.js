export function getAssessmentSubmissionResultError(data, questions) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return 'The server confirmed submission but did not return an assessment result. Check your assessment history before submitting again.'
  }

  if (
    !Number.isInteger(data.correctAnswers) ||
    !Number.isInteger(data.totalQuestions) ||
    !Number.isInteger(data.percentage)
  ) {
    return 'The server confirmed submission but returned an incomplete score. Check your assessment history before submitting again.'
  }

  if (!Array.isArray(data.feedback)) {
    return 'The assessment was submitted, but this backend did not return answer feedback. Restart the backend with the latest code, then check your assessment history before submitting again.'
  }

  if (data.feedback.length !== questions.length) {
    return `The assessment was submitted, but answer feedback is incomplete (${data.feedback.length} of ${questions.length} questions). Check your assessment history before submitting again.`
  }

  const questionIds = new Set(questions.map((question) => question.id))
  const feedbackQuestionIds = new Set()
  for (const feedback of data.feedback) {
    if (
      !feedback ||
      typeof feedback.questionId !== 'string' ||
      !questionIds.has(feedback.questionId) ||
      feedbackQuestionIds.has(feedback.questionId) ||
      typeof feedback.prompt !== 'string' ||
      typeof feedback.selectedAnswer !== 'string' ||
      typeof feedback.correctAnswer !== 'string' ||
      typeof feedback.isCorrect !== 'boolean' ||
      typeof feedback.explanation !== 'string'
    ) {
      return 'The assessment was submitted, but the server returned malformed answer feedback. Check your assessment history before submitting again.'
    }
    feedbackQuestionIds.add(feedback.questionId)
  }

  if (feedbackQuestionIds.size !== questionIds.size) {
    return 'The assessment was submitted, but answer feedback does not match the questions. Check your assessment history before submitting again.'
  }

  return ''
}
