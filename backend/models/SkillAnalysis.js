const mongoose = require('mongoose')

const missingSkillSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    whyItMatters: { type: String, required: true, trim: true, maxlength: 500 },
    beginnerTask: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { _id: false },
)

const skillAnalysisSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },
    ownerKeyHash: {
      type: String,
      select: false,
      index: true,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    selectedSkills: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 100 }],
      required: true,
      default: [],
    },
    matchedSkills: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 100 }],
      required: true,
      default: [],
    },
    missingSkills: {
      type: [missingSkillSchema],
      required: true,
      default: [],
    },
    matchPercentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      validate: {
        validator: Number.isInteger,
        message: 'Match percentage must be a whole number.',
      },
    },
  },
  { timestamps: true },
)

module.exports = mongoose.model('SkillAnalysis', skillAnalysisSchema)
