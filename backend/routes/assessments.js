const express = require('express')
const AssessmentAttempt = require('../models/AssessmentAttempt')
const Notification = require('../models/Notification')
const Student = require('../models/Student')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const { loadOptionalProfileSession } = require('../middleware/profileSession')
const { isDatabaseConnected } = require('../database')
const { notifySuccessfulEvent } = require('../services/notifications')
const {
  AssessmentError,
  getAssessmentQuestions,
  listAssessmentHistory,
  submitAssessment,
  validateAssessmentRequestBody,
} = require('../services/assessments')

const router = express.Router()

router.get('/questions', requireBrowserOwner, async (req, res, next) => {
  try {
    res.json({
      status: 'ok',
      data: await getAssessmentQuestions(req.query.role, {
        ownerKeyHash: req.roadmapOwnerHash,
        AttemptModel: isDatabaseConnected() ? AssessmentAttempt : null,
      }),
    })
  } catch (error) {
    next(error)
  }
})

router.post('/', requireBrowserOwner, loadOptionalProfileSession(Student, isDatabaseConnected), async (req, res, next) => {
  try {
    validateAssessmentRequestBody(req.body)
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const data = await submitAssessment({
      role: req.body.role,
      answers: req.body.answers,
      ownerKeyHash: req.roadmapOwnerHash,
      AttemptModel: AssessmentAttempt,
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

router.get('/history', requireBrowserOwner, async (req, res, next) => {
  try {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const history = await listAssessmentHistory(req.roadmapOwnerHash, AssessmentAttempt)
    res.json({ status: 'ok', ...history })
  } catch (error) {
    next(error)
  }
})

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

module.exports = router
