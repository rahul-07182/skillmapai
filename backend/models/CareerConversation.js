const mongoose = require('mongoose')

const careerChatMessageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    requestId: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    source: {
      type: String,
      enum: ['ollama', 'fallback'],
    },
  },
  { timestamps: true },
)

const careerConversationSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    ownerKeyHash: {
      type: String,
      required: true,
      select: false,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    messages: {
      type: [careerChatMessageSchema],
      default: [],
    },
  },
  { timestamps: true },
)

careerConversationSchema.index({ student: 1, ownerKeyHash: 1, updatedAt: -1 })

module.exports = mongoose.model('CareerConversation', careerConversationSchema)
