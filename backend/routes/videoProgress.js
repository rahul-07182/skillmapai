const express = require('express')
const mongoose = require('mongoose')
const VideoProgress = require('../models/VideoProgress')
const Student = require('../models/Student')
const { isDatabaseConnected } = require('../database')
const { requireProfileSession } = require('../middleware/profileSession')
const {
  VideoProgressError,
  listVideoProgress,
  parseVideoIds,
  saveVideoProgress,
  startVideoProgressSession,
} = require('../services/videoProgress')

function createVideoProgressRouter({
  ProgressModel = VideoProgress,
  StudentModel = Student,
  databaseConnected = isDatabaseConnected,
} = {}) {
  const router = express.Router()
  const requireSession = requireProfileSession(StudentModel)
  const requireDatabase = (req, res, next) => {
    if (!databaseConnected()) {
      return res.status(503).json({ status: 'unavailable', message: 'The database is not connected yet.' })
    }
    return next()
  }

  router.get('/', requireDatabase, requireSession, async (req, res, next) => {
    try {
      const videoIds = parseVideoIds(req.query.videoIds)
      const data = await listVideoProgress(req.profileUser._id, videoIds, ProgressModel)
      return res.json({ status: 'ok', data })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/session', requireDatabase, requireSession, async (req, res, next) => {
    try {
      const data = await startVideoProgressSession(req.profileUser._id, req.body, ProgressModel)
      return res.json({ status: 'ok', data })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/', requireDatabase, requireSession, async (req, res, next) => {
    try {
      const data = await saveVideoProgress(req.profileUser._id, req.body, ProgressModel)
      return res.json({ status: 'ok', data })
    } catch (error) {
      return next(error)
    }
  })

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (
      error instanceof VideoProgressError ||
      error.name === 'CastError' ||
      error instanceof mongoose.Error.ValidationError
    ) {
      return res.status(error.statusCode || 400).json({ status: 'error', message: error.message })
    }
    if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
      console.error(`Video progress database request failed: ${error.message}`)
      return res.status(503).json({ status: 'unavailable', message: 'Could not access video progress right now.' })
    }
    console.error(`Video progress request failed: ${error.message}`)
    return res.status(500).json({ status: 'error', message: 'An unexpected video progress error occurred.' })
  })

  return router
}

module.exports = { createVideoProgressRouter }
