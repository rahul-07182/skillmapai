const express = require('express')
const SkillAnalysis = require('../models/SkillAnalysis')
const AssessmentAttempt = require('../models/AssessmentAttempt')
const LearningRoadmap = require('../models/LearningRoadmap')
const Student = require('../models/Student')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const { loadOptionalProfileSession, requireProfileSession } = require('../middleware/profileSession')
const { isDatabaseConnected } = require('../database')
const { getCareerRecommendations } = require('../services/careerRecommendations')
const {
  buildCareerAdviceEvidence,
  composeCareerAdvice,
  generateOllamaCareerAdvice,
  getDeterministicCareerFocus,
} = require('../services/ollamaCareerAdvice')

function createCareerRecommendationsRouter({
  AnalysisModel = SkillAnalysis,
  AttemptModel = AssessmentAttempt,
  RoadmapModel = LearningRoadmap,
  StudentModel = Student,
  databaseConnected = isDatabaseConnected,
  recommendationsService = getCareerRecommendations,
  adviceService = generateOllamaCareerAdvice,
} = {}) {
  const router = express.Router()
  const requireSession = requireProfileSession(StudentModel)
  const requireAdviceDatabase = (req, res, next) => {
    if (!databaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }
    return next()
  }

  router.get(
    '/',
    requireBrowserOwner,
    loadOptionalProfileSession(StudentModel, databaseConnected),
    async (req, res, next) => {
      if (!databaseConnected()) {
        return res.status(503).json({
          status: 'unavailable',
          message: 'The database is not connected yet.',
        })
      }

      try {
        const recommendations = await recommendationsService(
          req.roadmapOwnerHash,
          AnalysisModel,
          {
            profile: req.profileUser,
            studentId: req.profileUser?._id,
            AttemptModel,
            RoadmapModel,
          },
        )
        if (!recommendations) {
          return res.json({
            status: 'ok',
            data: null,
            message: 'Complete a skill analysis to get career recommendations.',
          })
        }
        return res.json({ status: 'ok', data: recommendations })
      } catch (error) {
        return next(error)
      }
    },
  )

  router.get(
    '/advice',
    requireBrowserOwner,
    requireAdviceDatabase,
    requireSession,
    async (req, res) => {
      if (!databaseConnected()) {
        return res.status(503).json({
          status: 'unavailable',
          message: 'The database is not connected yet.',
        })
      }

      let recommendations
      try {
        recommendations = await recommendationsService(
          req.roadmapOwnerHash,
          AnalysisModel,
          {
            profile: req.profileUser,
            studentId: req.profileUser._id,
            AttemptModel,
            RoadmapModel,
          },
        )
      } catch (error) {
        if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
          return res.status(503).json({
            status: 'unavailable',
            message: 'Could not access your saved career data right now.',
          })
        }
        throw error
      }

      if (!recommendations) {
        return res.json({
          status: 'ok',
          data: null,
          message: 'Complete a skill analysis to get career advice.',
        })
      }

      let focusSkill
      let source = 'ollama'
      try {
        focusSkill = await adviceService(recommendations)
      } catch {
        source = 'deterministic'
      }
      const allowedFocusSkills = recommendations.activeRole.prioritizedLearningTasks
        .slice(0, 3)
        .map((task) => task.name)
      if (typeof focusSkill !== 'string' || !allowedFocusSkills.includes(focusSkill)) {
        source = 'deterministic'
      }
      if (source === 'deterministic') focusSkill = getDeterministicCareerFocus(recommendations)

      return res.json({
        status: 'ok',
        data: {
          advice: composeCareerAdvice(recommendations, focusSkill),
          source,
          focusSkill: focusSkill || null,
          evidence: buildCareerAdviceEvidence(recommendations),
        },
      })
    },
  )

  return router
}

const router = createCareerRecommendationsRouter()

module.exports = router
module.exports.createCareerRecommendationsRouter = createCareerRecommendationsRouter
