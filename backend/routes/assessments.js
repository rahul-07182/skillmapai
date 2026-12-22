const express = require('express')
const AssessmentAttempt = require('../models/AssessmentAttempt')
const LearningRoadmap = require('../models/LearningRoadmap')
const mongoose = require('mongoose')
const Notification = require('../models/Notification')
const Student = require('../models/Student')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const { loadOptionalProfileSession, requireProfileSession } = require('../middleware/profileSession')
const { isDatabaseConnected } = require('../database')
const { notifySuccessfulEvent } = require('../services/notifications')
const {
  AssessmentError,
  createSkillAssessmentAttempt,
  getAssessmentQuestions,
  listAssessmentHistory,
  submitIssuedSkillAssessment,
  submitAssessment,
  validateAssessmentRequestBody,
} = require('../services/assessments')

function createAssessmentsRouter({
  AttemptModel = AssessmentAttempt,
  RoadmapModel = LearningRoadmap,
  StudentModel = Student,
  databaseConnected = isDatabaseConnected,
} = {}) {
  const router = express.Router()
  const requireAssessmentDatabase = (req, res, next) => {
    if (!databaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }
    return next()
  }

router.post(
  '/attempts',
  requireBrowserOwner,
  requireAssessmentDatabase,
  requireProfileSession(StudentModel),
  async (req, res, next) => {
    try {
      if (
        !req.body ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body) ||
        Object.keys(req.body).some((field) => !['role', 'skill', 'taskId'].includes(field)) ||
        typeof req.body.role !== 'string' ||
        typeof req.body.skill !== 'string' ||
        typeof req.body.taskId !== 'string'
      ) {
        throw new AssessmentError('Request body must contain a role, skill, and roadmap taskId.')
      }
      const data = await createSkillAssessmentAttempt({
        role: req.body.role,
        skill: req.body.skill,
        taskId: req.body.taskId,
        ownerKeyHash: req.roadmapOwnerHash,
        studentId: req.profileUser._id,
        RoadmapModel,
        AttemptModel,
      })
      res.status(201).json({ status: 'ok', data })
    } catch (error) {
      next(error)
    }
  },
)

router.post(
  '/attempts/:attemptId/submit',
  requireBrowserOwner,
  requireAssessmentDatabase,
  requireProfileSession(StudentModel),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.attemptId)) {
        throw new AssessmentError('A valid assessment attempt ID is required.')
      }
      if (
        !req.body ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body) ||
        Object.keys(req.body).some((field) => field !== 'answers') ||
        !Array.isArray(req.body.answers)
      ) {
        throw new AssessmentError('Request body must contain only an answers array.')
      }
      const data = await submitIssuedSkillAssessment({
        attemptId: req.params.attemptId,
        answers: req.body.answers,
        ownerKeyHash: req.roadmapOwnerHash,
        studentId: req.profileUser._id,
        AttemptModel,
      })
      await notifySuccessfulEvent(req.profileUser, {
        eventType: 'assessment_completed',
        sourceId: data.id,
        title: data.passed ? 'Assessment passed' : 'Assessment completed',
        message: `Your ${data.skill} assessment result is ready.`,
        targetPage: 'Learning Roadmap',
      }, Notification)
      res.json({ status: 'ok', data })
    } catch (error) {
      next(error)
    }
  },
)

router.get('/questions', requireBrowserOwner, async (req, res, next) => {
  try {
    res.json({
      status: 'ok',
      data: await getAssessmentQuestions(req.query.role, {
        ownerKeyHash: req.roadmapOwnerHash,
        AttemptModel: databaseConnected() ? AttemptModel : null,
        skill: req.query.skill,
      }),
    })
  } catch (error) {
    next(error)
  }
})

router.post('/', requireBrowserOwner, loadOptionalProfileSession(StudentModel, databaseConnected), async (req, res, next) => {
  try {
    validateAssessmentRequestBody(req.body)
    if (req.body.skill) {
      throw new AssessmentError('Skill assessments must be submitted against their issued attempt.')
    }
    if (!databaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const data = await submitAssessment({
      role: req.body.role,
      skill: req.body.skill,
      answers: req.body.answers,
      ownerKeyHash: req.roadmapOwnerHash,
      studentId: req.profileUser?._id,
      AttemptModel,
    })
    await notifySuccessfulEvent(req.profileUser, {
      eventType: 'assessment_completed',
      sourceId: data.id,
      title: 'Assessment completed',
      message: `Your ${data.role} assessment result is ready.`,
      targetPage: 'Assessments',
    }, Notification)
    res.status(201).json({ status: 'ok', data })
  } catch (error) {
    next(error)
  }
})

router.get(
  '/history',
  requireBrowserOwner,
  loadOptionalProfileSession(StudentModel, databaseConnected),
  async (req, res, next) => {
  try {
    if (!databaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const history = await listAssessmentHistory(
      req.roadmapOwnerHash,
      AttemptModel,
      req.profileUser?._id,
    )
    res.json({ status: 'ok', ...history })
  } catch (error) {
    next(error)
  }
  },
)

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error instanceof AssessmentError) {
    return res.status(error.statusCode).json({
      status: 'error',
      message: error.message,
    })
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({
      status: 'error',
      message: 'Assessment data failed validation.',
      fields: error.name === 'ValidationError' ? Object.keys(error.errors) : [error.path],
    })
  }
  if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
    console.error(`Assessment database request failed: ${error.message}`)
    return res.status(503).json({
      status: 'unavailable',
      message: 'Could not access assessment data right now. Please try again.',
    })
  }

  console.error(`Assessment request failed: ${error.message}`)
  return res.status(500).json({
    status: 'error',
    message: 'An unexpected assessment error occurred.',
  })
})

  return router
}

const router = createAssessmentsRouter()

module.exports = router
module.exports.createAssessmentsRouter = createAssessmentsRouter
