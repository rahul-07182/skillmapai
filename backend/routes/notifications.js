const express = require('express')
const mongoose = require('mongoose')
const Notification = require('../models/Notification')
const Student = require('../models/Student')
const { isDatabaseConnected } = require('../database')
const { requireProfileSession } = require('../middleware/profileSession')
const {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} = require('../services/notifications')

function createNotificationsRouter({
  NotificationModel = Notification,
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
      const notifications = await listNotifications(req.profileUser._id, NotificationModel)
      return res.json({ status: 'ok', ...notifications })
    } catch (error) {
      return next(error)
    }
  })

  router.patch('/read-all', requireDatabase, requireSession, async (req, res, next) => {
    try {
      const modifiedCount = await markAllNotificationsRead(req.profileUser._id, NotificationModel)
      return res.json({ status: 'ok', data: { modifiedCount, unreadCount: 0 } })
    } catch (error) {
      return next(error)
    }
  })

  router.patch('/:notificationId/read', requireDatabase, requireSession, async (req, res, next) => {
    try {
      const notification = await markNotificationRead(
        req.params.notificationId,
        req.profileUser._id,
        NotificationModel,
      )
      if (!notification) {
        return res.status(404).json({ status: 'error', message: 'Notification not found.' })
      }
      return res.json({ status: 'ok', data: notification })
    } catch (error) {
      return next(error)
    }
  })

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error.statusCode === 400 || error.name === 'CastError' || error instanceof mongoose.Error.ValidationError) {
      return res.status(400).json({ status: 'error', message: error.message })
    }
    if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
      console.error(`Notification database request failed: ${error.message}`)
      return res.status(503).json({ status: 'unavailable', message: 'Could not access notifications right now.' })
    }
    console.error(`Notification request failed: ${error.message}`)
    return res.status(500).json({ status: 'error', message: 'An unexpected notification error occurred.' })
  })

  return router
}

module.exports = { createNotificationsRouter }
