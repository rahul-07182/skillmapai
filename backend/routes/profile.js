const express = require('express')
const Student = require('../models/Student')
const { isDatabaseConnected } = require('../database')
const { isTrustedFrontendOrigin } = require('../config/cors')
const {
  ProfileError,
  loginProfile,
  registerProfile,
  revokeSession,
  serializeProfile,
  updateProfile,
} = require('../services/profiles')
const {
  PROFILE_SESSION_COOKIE,
  getCookieValue,
  requireProfileSession,
} = require('../middleware/profileSession')

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
}

function requireTrustedOrigin(req, res, next) {
  if (!isTrustedFrontendOrigin(req.get('origin'))) {
    return res.status(403).json({
      status: 'error',
      message: 'This profile request must come from the SkillMap application.',
    })
  }
  return next()
}

function createProfileRouter({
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

  router.post('/auth/register', requireTrustedOrigin, requireDatabase, async (req, res, next) => {
    try {
      const result = await registerProfile(req.body, StudentModel)
      res.cookie(PROFILE_SESSION_COOKIE, result.token, {
        ...COOKIE_OPTIONS,
        maxAge: result.expiresAt.getTime() - Date.now(),
      })
      return res.status(201).json({ status: 'ok', data: result.profile })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/auth/login', requireTrustedOrigin, requireDatabase, async (req, res, next) => {
    try {
      const result = await loginProfile(req.body, StudentModel)
      res.cookie(PROFILE_SESSION_COOKIE, result.token, {
        ...COOKIE_OPTIONS,
        maxAge: result.expiresAt.getTime() - Date.now(),
      })
      return res.json({ status: 'ok', data: result.profile })
    } catch (error) {
      return next(error)
    }
  })

  router.get('/profile', requireDatabase, requireSession, (req, res) => {
    res.json({ status: 'ok', data: serializeProfile(req.profileUser) })
  })

  router.patch('/profile', requireTrustedOrigin, requireDatabase, requireSession, async (req, res, next) => {
    try {
      const profile = await updateProfile(req.profileUser._id, req.body, StudentModel)
      return res.json({ status: 'ok', data: profile })
    } catch (error) {
      return next(error)
    }
  })

  router.delete('/auth/session', requireTrustedOrigin, requireDatabase, async (req, res, next) => {
    try {
      const token = getCookieValue(req.get('cookie'), PROFILE_SESSION_COOKIE)
      await revokeSession(token, StudentModel)
      res.clearCookie(PROFILE_SESSION_COOKIE, COOKIE_OPTIONS)
      return res.json({ status: 'ok' })
    } catch (error) {
      return next(error)
    }
  })

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof ProfileError) {
      return res.status(error.statusCode).json({ status: 'error', message: error.message })
    }
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({
        status: 'error',
        message: 'Profile details failed validation.',
        fields: error.name === 'ValidationError' ? Object.keys(error.errors) : [error.path],
      })
    }
    if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
      console.error(`Profile database request failed: ${error.message}`)
      return res.status(503).json({ status: 'unavailable', message: 'Could not access your profile right now.' })
    }
    console.error(`Profile request failed: ${error.message}`)
    return res.status(500).json({ status: 'error', message: 'An unexpected profile error occurred.' })
  })

  return router
}

module.exports = { COOKIE_OPTIONS, createProfileRouter, requireTrustedOrigin }
