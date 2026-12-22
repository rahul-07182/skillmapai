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
      min: 0,
      max: 172800,
    },
    durationCandidateSeconds: {
      type: Number,
      min: 0,
      max: 172800,
      default: 0,
    },
    durationSampleCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    durationValidationStartedAt: {
      type: Date,
    },
    durationValidated: {
      type: Boolean,
      default: false,
    },
    watchedSecondBuckets: {
      type: [Number],
      default: [],
      validate: {
        validator: (buckets) => buckets.every((second) => (
          Number.isInteger(second) && second >= 0 && second < 172800
        )),
        message: 'Watched playback buckets must be whole seconds within the video duration.',
      },
    },
    lastSamplePositionSeconds: {
      type: Number,
      min: 0,
      max: 172800,
    },
    lastSampleAt: {
      type: Date,
    },
    lastSamplePlaybackState: {
      type: String,
      enum: ['playing', 'paused'],
    },
    lastSampleSequence: {
      type: Number,
      min: 0,
      default: 0,
    },
    playbackSessionVersion: {
      type: Number,
      min: 0,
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
