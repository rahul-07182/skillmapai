const cors = require('cors')

const frontendOrigins = new Set([
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
])

function isTrustedFrontendOrigin(origin) {
  return typeof origin === 'string' && frontendOrigins.has(origin)
}

const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin) {
      return callback(null, false)
    }
    return callback(null, isTrustedFrontendOrigin(origin) ? origin : false)
  },
  methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-SkillMap-Owner'],
  credentials: true,
  optionsSuccessStatus: 204,
})

corsMiddleware.isTrustedFrontendOrigin = isTrustedFrontendOrigin

module.exports = corsMiddleware
