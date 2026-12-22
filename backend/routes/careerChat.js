const express = require('express')
const mongoose = require('mongoose')
const CareerConversation = require('../models/CareerConversation')
const Student = require('../models/Student')
const SkillAnalysis = require('../models/SkillAnalysis')
const AssessmentAttempt = require('../models/AssessmentAttempt')
const LearningRoadmap = require('../models/LearningRoadmap')
const { isDatabaseConnected } = require('../database')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const { requireProfileSession } = require('../middleware/profileSession')
const { getCareerRecommendations } = require('../services/careerRecommendations')
const {
  CareerChatError,
  createConversation,
  generateCareerChatReply,
  getConversation,
  listConversations,
  sendCareerChatMessage,
  validateChatMessageBody,
  validateNewConversationBody,
} = require('../services/careerChat')

const CAREER_CHAT_API_PATH = '/api/career-chat'

function createCareerChatRouter({
  ConversationModel = CareerConversation,
  StudentModel = Student,
  AnalysisModel = SkillAnalysis,
  AttemptModel = AssessmentAttempt,
  RoadmapModel = LearningRoadmap,
  databaseConnected = isDatabaseConnected,
  recommendationsService = getCareerRecommendations,
  replyGenerator = generateCareerChatReply,
} = {}) {
  const router = express.Router()
  const requireSession = requireProfileSession(StudentModel)
  const requireDatabase = (req, res, next) => {
    if (!databaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }
    return next()
  }
  const requireChatAccess = [requireBrowserOwner, requireDatabase, requireSession]

  router.get('/', ...requireChatAccess, async (req, res, next) => {
    try {
      const data = await listConversations(
        req.profileUser._id,
        req.roadmapOwnerHash,
        ConversationModel,
      )
      return res.json({ status: 'ok', data })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/', ...requireChatAccess, async (req, res, next) => {
    try {
      validateNewConversationBody(req.body)
      const data = await createConversation(
        req.profileUser._id,
        req.roadmapOwnerHash,
        ConversationModel,
      )
      return res.status(201).json({ status: 'ok', data })
    } catch (error) {
      return next(error)
    }
  })

  router.get('/:conversationId', ...requireChatAccess, async (req, res, next) => {
    try {
      const data = await getConversation(
        req.params.conversationId,
        req.profileUser._id,
        req.roadmapOwnerHash,
        ConversationModel,
      )
      if (!data) {
        return res.status(404).json({ status: 'error', message: 'Conversation not found.' })
      }
      return res.json({ status: 'ok', data })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/:conversationId/messages', ...requireChatAccess, async (req, res, next) => {
    try {
      const { message, requestId } = validateChatMessageBody(req.body)
      const result = await sendCareerChatMessage({
        conversationId: req.params.conversationId,
        message,
        requestId,
        studentId: req.profileUser._id,
        ownerKeyHash: req.roadmapOwnerHash,
        ConversationModel,
        recommendationsService,
        AnalysisModel,
        AttemptModel,
        RoadmapModel,
        profile: req.profileUser,
        generateReply: replyGenerator,
      })
      if (!result) {
        return res.status(404).json({ status: 'error', message: 'Conversation not found.' })
      }
      return res.json({
        status: 'ok',
        data: result.conversation,
        replayed: result.replayed,
      })
    } catch (error) {
      return next(error)
    }
  })

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (
      error instanceof CareerChatError ||
      error instanceof mongoose.Error.ValidationError ||
      error.name === 'CastError'
    ) {
      return res.status(error.statusCode || 400).json({
        status: 'error',
        message: error.message,
      })
    }
    if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'Could not access your career conversations right now.',
      })
    }
    console.error('Career chat request failed.')
    return res.status(500).json({
      status: 'error',
      message: 'An unexpected career chat error occurred.',
    })
  })

  return router
}

function registerCareerChatRoutes(app, options) {
  app.use(CAREER_CHAT_API_PATH, createCareerChatRouter(options))
}

module.exports = {
  CAREER_CHAT_API_PATH,
  createCareerChatRouter,
  registerCareerChatRoutes,
}
