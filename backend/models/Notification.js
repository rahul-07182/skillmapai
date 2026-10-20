const mongoose = require('mongoose')

const notificationSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: ['assessment_completed', 'skill_analysis_completed', 'roadmap_saved'],
      required: true,
    },
    sourceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    targetPage: {
      type: String,
      enum: ['Assessments', 'Skill Analysis', 'Learning Roadmap'],
      required: true,
    },
    isRead: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  { timestamps: true },
)

notificationSchema.index(
  { owner: 1, eventType: 1, sourceId: 1 },
  { unique: true },
)

module.exports = mongoose.model('Notification', notificationSchema)
