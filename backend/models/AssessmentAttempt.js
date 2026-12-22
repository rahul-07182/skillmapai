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
    category: { type: String, required: true, trim: true, default: 'fundamentals' },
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
    skill: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
      index: true,
    },
    roadmap: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LearningRoadmap',
      default: null,
      index: true,
    },
    roadmapTaskId: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    state: {
      type: String,
      enum: ['issued', 'graded'],
      default: 'graded',
      required: true,
      index: true,
    },
    passed: {
      type: Boolean,
    },
    answers: {
      type: [assessmentAnswerSchema],
      default: [],
    },
    questionSnapshots: {
      type: [assessmentQuestionSnapshotSchema],
      default: [],
      select: false,
      validate: {
        validator: (questions) => questions.length > 0,
        message: 'An assessment attempt must include its selected questions.',
      },
    },
    correctAnswers: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Correct answer count must be a whole number.',
      },
    },
    totalQuestions: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Question count must be a whole number.',
      },
    },
    percentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
      validate: {
        validator: Number.isInteger,
        message: 'Assessment percentage must be a whole number.',
      },
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
)

assessmentAttemptSchema.index({ ownerKeyHash: 1, completedAt: -1 })
assessmentAttemptSchema.index({ ownerKeyHash: 1, roadmap: 1, roadmapTaskId: 1, state: 1 })

assessmentAttemptSchema.pre('validate', function validateAttempt() {
  if (this.state === 'issued') {
    if (!this.skill || !this.student || !this.roadmap || !this.roadmapTaskId) {
      this.invalidate('state', 'An issued skill attempt must belong to a student and roadmap task.')
    }
    if ((this.questionSnapshots || []).length !== 15 || (this.answers || []).length !== 0) {
      this.invalidate('questionSnapshots', 'An issued skill attempt must contain 15 unanswered questions.')
    }
    return
  }

  const answers = this.answers || []
  const snapshots = this.questionSnapshots || []
  if (answers.length !== this.totalQuestions) {
    this.invalidate('answers', 'A graded attempt must include one answer for every question.')
  }
  if (snapshots.length !== this.totalQuestions) {
    this.invalidate('questionSnapshots', 'A graded attempt must include one snapshot for every question.')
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
  if (this.skill && typeof this.passed !== 'boolean') {
    this.invalidate('passed', 'A skill assessment must include its server-scored pass result.')
  }
  if (!this.skill && this.passed !== undefined) {
    this.invalidate('passed', 'Only a skill assessment can include a pass result.')
  }
  if (!this.completedAt) {
    this.invalidate('completedAt', 'A graded assessment must include its completion time.')
  }
})

module.exports = mongoose.model('AssessmentAttempt', assessmentAttemptSchema)
