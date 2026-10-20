const mongoose = require('mongoose')

const assessmentAnswerSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true, trim: true },
    skill: { type: String, required: true, trim: true },
    selectedOptionId: { type: String, required: true, trim: true },
    isCorrect: { type: Boolean, required: true },
  },
  { _id: false },
)

const assessmentOptionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true },
  },
  { _id: false },
)

const assessmentQuestionSnapshotSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true, trim: true },
    skill: { type: String, required: true, trim: true },
    difficulty: { type: String, required: true, trim: true },
    prompt: { type: String, required: true, trim: true },
    options: {
      type: [assessmentOptionSchema],
      required: true,
      validate: {
        validator: (options) => options.length === 4,
        message: 'An assessment question must include four options.',
      },
    },
    correctOptionId: { type: String, required: true, trim: true },
    explanation: { type: String, required: true, trim: true },
  },
  { _id: false },
)

const assessmentAttemptSchema = new mongoose.Schema(
  {
    ownerKeyHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    answers: {
      type: [assessmentAnswerSchema],
      required: true,
      validate: {
        validator: (answers) => answers.length > 0,
        message: 'A completed assessment must include answers.',
      },
    },
    questionSnapshots: {
      type: [assessmentQuestionSnapshotSchema],
      required: true,
      select: false,
      validate: {
        validator: (questions) => questions.length > 0,
        message: 'A completed attempt must include its selected questions.',
      },
    },
    correctAnswers: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Correct answer count must be a whole number.',
      },
    },
    totalQuestions: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Question count must be a whole number.',
      },
    },
    percentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      validate: {
        validator: Number.isInteger,
        message: 'Assessment percentage must be a whole number.',
      },
    },
    completedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { timestamps: true },
)

assessmentAttemptSchema.index({ ownerKeyHash: 1, completedAt: -1 })

assessmentAttemptSchema.pre('validate', function validateCompletedResult() {
  const answers = this.answers || []
  if (answers.length !== this.totalQuestions) {
    this.invalidate('answers', 'A completed attempt must include one answer for every question.')
  }
  const snapshots = this.questionSnapshots || []
  if (snapshots.length !== this.totalQuestions) {
    this.invalidate('questionSnapshots', 'A completed attempt must include one snapshot for every question.')
  }
  const snapshotIds = new Set(snapshots.map((question) => question.questionId))
  if (
    snapshotIds.size !== snapshots.length ||
    answers.some((answer) => !snapshotIds.has(answer.questionId))
  ) {
    this.invalidate('questionSnapshots', 'Question snapshots must match the submitted question IDs exactly.')
  }

  const correctAnswers = answers.filter((answer) => answer.isCorrect).length
  if (correctAnswers !== this.correctAnswers) {
    this.invalidate('correctAnswers', 'Correct answer count must match the submitted answers.')
  }

  if (
    Number.isInteger(this.totalQuestions) &&
    this.totalQuestions > 0 &&
    this.percentage !== Math.round((correctAnswers / this.totalQuestions) * 100)
  ) {
    this.invalidate('percentage', 'Assessment percentage must match the submitted answers.')
  }
})

module.exports = mongoose.model('AssessmentAttempt', assessmentAttemptSchema)
