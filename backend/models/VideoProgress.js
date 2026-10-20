const mongoose = require('mongoose')

const videoProgressSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    videoId: {
      type: String,
      required: true,
      match: /^[a-zA-Z0-9_-]{11}$/,
    },
    positionSeconds: {
      type: Number,
      required: true,
      min: 0,
      max: 172800,
    },
    durationSeconds: {
      type: Number,
      required: true,
      min: 1,
      max: 172800,
    },
    lastWatchedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { timestamps: true },
)

videoProgressSchema.index({ student: 1, videoId: 1 }, { unique: true })

module.exports = mongoose.model('VideoProgress', videoProgressSchema)
