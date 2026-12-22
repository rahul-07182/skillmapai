const mongoose = require('mongoose')

const completionEvidenceSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['assessment', 'practical'],
    required: true,
  },
  referenceId: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 200,
  },
  completedAt: {
    type: Date,
    required: true,
  },
}, { _id: false })

const roadmapTaskSchema = new mongoose.Schema({
  skillName: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 100,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 150,
  },
  description: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 500,
  },
  whyItMatters: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 500,
  },
  status: {
    type: String,
    enum: ['not_started', 'in_progress', 'completed'],
    default: 'not_started',
    required: true,
  },
  completionEvidence: {
    type: completionEvidenceSchema,
    default: undefined,
  },
  taskOrder: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: 'Task order must be a whole number.',
    },
  },
})

const learningRoadmapSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },
    analysis: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SkillAnalysis',
      required: true,
      unique: true,
      index: true,
    },
    ownerKeyHash: {
      type: String,
      required: true,
      select: false,
      index: true,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    tasks: {
      type: [roadmapTaskSchema],
      default: [],
    },
  },
  { timestamps: true },
)

module.exports = mongoose.model('LearningRoadmap', learningRoadmapSchema)
