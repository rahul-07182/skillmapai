const cors = require('cors')

const DEFAULT_FRONTEND_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
  'http://127.0.0.1:5176',
]

function getAllowedFrontendOrigins(configuredOrigins = process.env.FRONTEND_ORIGINS) {
  if (!configuredOrigins || !configuredOrigins.trim()) {
    return DEFAULT_FRONTEND_ORIGINS
  }

  const entries = configuredOrigins
    .split(',')
    .map((value, index) => ({ origin: value.trim(), position: index + 1 }))
    .filter(({ origin }) => origin)
  if (entries.length === 0) {
    return DEFAULT_FRONTEND_ORIGINS
  }

  return entries.map(({ origin, position }) => {
    let parsedOrigin
    try {
      parsedOrigin = new URL(origin)
    } catch {
      throw new Error(
        `Invalid FRONTEND_ORIGINS entry at position ${position}: expected an HTTP or HTTPS origin.`,
      )
    }

    if (
      !/^https?:\/\//i.test(origin) ||
      !['http:', 'https:'].includes(parsedOrigin.protocol) ||
      !parsedOrigin.hostname ||
      parsedOrigin.username ||
      parsedOrigin.password ||
      parsedOrigin.pathname !== '/' ||
      parsedOrigin.search ||
      parsedOrigin.hash ||
      origin.includes('?') ||
      origin.includes('#')
    ) {
      throw new Error(
        `Invalid FRONTEND_ORIGINS entry at position ${position}: expected an HTTP or HTTPS origin without credentials, path, query, or fragment.`,
      )
    }

    return parsedOrigin.origin
  })
}

function isTrustedFrontendOrigin(origin, allowedOrigins = getAllowedFrontendOrigins()) {
  if (typeof origin !== 'string') {
    return false
  }
  return allowedOrigins.includes(origin)
}

getAllowedFrontendOrigins()

const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin) {
      return callback(null, false)
    }
    return callback(null, isTrustedFrontendOrigin(origin) ? origin : false)
  },
  methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-SkillMap-Owner', 'Cookie'],
  credentials: true,
  optionsSuccessStatus: 204,
})

corsMiddleware.isTrustedFrontendOrigin = isTrustedFrontendOrigin
corsMiddleware.getAllowedFrontendOrigins = getAllowedFrontendOrigins

module.exports = corsMiddleware
