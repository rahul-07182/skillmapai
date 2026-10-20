const { findProfileForSession } = require('../services/profiles')

const PROFILE_SESSION_COOKIE = 'skillmap_session'

function getCookieValue(cookieHeader, name) {
  if (typeof cookieHeader !== 'string') return ''
  const cookie = cookieHeader.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
  return cookie ? cookie.slice(name.length + 1) : ''
}

function requireProfileSession(StudentModel) {
  return async (req, res, next) => {
    try {
      const token = getCookieValue(req.get('cookie'), PROFILE_SESSION_COOKIE)
      const profile = await findProfileForSession(token, StudentModel)
      if (!profile) {
        return res.status(401).json({
          status: 'error',
          message: 'Sign in to view or update your profile.',
        })
      }
      req.profileUser = profile
      req.profileSessionToken = token
      return next()
    } catch (error) {
      return next(error)
    }
  }
}

function loadOptionalProfileSession(StudentModel, databaseConnected = () => true) {
  return async (req, res, next) => {
    try {
      if (!databaseConnected()) return next()
      const token = getCookieValue(req.get('cookie'), PROFILE_SESSION_COOKIE)
      if (token) req.profileUser = await findProfileForSession(token, StudentModel)
      return next()
    } catch (error) {
      return next(error)
    }
  }
}

module.exports = {
  PROFILE_SESSION_COOKIE,
  getCookieValue,
  loadOptionalProfileSession,
  requireProfileSession,
}
