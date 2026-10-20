const mongoose = require('mongoose')

const currentYear = new Date().getFullYear()

const studentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      maxlength: 254,
    },
    college: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    degree: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    graduationYear: {
      type: Number,
      required: true,
      min: 1950,
      max: currentYear + 15,
      validate: {
        validator: Number.isInteger,
        message: 'Graduation year must be a whole number.',
      },
    },
    targetRole: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    skills: {
      type: [
        {
          type: String,
          trim: true,
          minlength: 1,
          maxlength: 50,
        },
      ],
      default: [],
    },
    passwordHash: {
      type: String,
      select: false,
    },
    sessionTokenHash: {
      type: String,
      select: false,
      index: true,
    },
    sessionExpiresAt: {
      type: Date,
      select: false,
    },
  },
  { timestamps: true },
)

module.exports = mongoose.model('Student', studentSchema)
