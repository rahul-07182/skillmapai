require('dotenv').config()

const express = require('express')
const mongoose = require('mongoose')
const corsMiddleware = require('./config/cors')
const { getOwnerKeyHash, requireBrowserOwner } = require('./middleware/browserOwner')
const { connectToDatabase, isDatabaseConnected } = require('./database')
const careerRecommendationsRouter = require('./routes/careerRecommendations')
const assessmentsRouter = require('./routes/assessments')
const { createProfileRouter } = require('./routes/profile')
const { createVideoProgressRouter } = require('./routes/videoProgress')
const Student = require('./models/Student')
const SkillAnalysis = require('./models/SkillAnalysis')
const LearningRoadmap = require('./models/LearningRoadmap')
const AssessmentAttempt = require('./models/AssessmentAttempt')
const Notification = require('./models/Notification')
const skillRoles = require('./config/skillRoles')
const { loadOptionalProfileSession, requireProfileSession } = require('./middleware/profileSession')
const notificationsRouter = require('./routes/notifications')
const { registerCareerChatRoutes } = require('./routes/careerChat')
const { notifySuccessfulEvent } = require('./services/notifications')
const { formatMongooseValidationError } = require('./services/validationErrors')
const { analyzeSkills } = require('./services/skillAnalysis')
const { listAnalysisHistory, saveAnalysis } = require('./services/analysisHistory')
const {
  AnalysisIdentityError,
  resolveAnalysisStudentId,
  validateAnalysisInput,
} = require('./services/skillAnalysisValidation')
const {
  RoadmapError,
  assertValidRoadmapId,
  createRoadmap,
  findOwnedAnalysis,
  getRoadmapForAnalysis,
  listOwnedAnalyses,
  roadmapWithProgress,
  updateRoadmapTask,
} = require('./services/learningRoadmaps')

const app = express()
const port = Number(process.env.PORT) || 5000
const studentFields = new Set([
  'name',
  'email',
  'college',
  'degree',
  'graduationYear',
  'targetRole',
  'skills',
])
const studentStringFields = ['name', 'email', 'college', 'degree', 'targetRole']

function requireStudentForRoadmapCompletion(req, res, next) {
  if (req.body?.status !== 'completed') return next()
  return requireProfileSession(Student)(req, res, next)
}

app.use(corsMiddleware)
app.use(express.json())
app.use('/api/career-recommendations', careerRecommendationsRouter)
app.use('/api/assessments', assessmentsRouter)
app.use('/api', createProfileRouter())
app.use('/api/notifications', notificationsRouter.createNotificationsRouter())
registerCareerChatRoutes(app)
app.use('/api/video-progress', createVideoProgressRouter())

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'SkillMap AI backend is running',
    database: {
      status: isDatabaseConnected() ? 'connected' : 'disconnected',
    },
  })
})

app.get('/api/skill-analysis/roles', (req, res) => {
  res.json({
    status: 'ok',
    data: Object.entries(skillRoles).map(([name, skills]) => ({ name, skills })),
  })
})

app.get(
  '/api/skill-analysis/history',
  requireBrowserOwner,
  loadOptionalProfileSession(Student, isDatabaseConnected),
  async (req, res) => {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const history = await listAnalysisHistory(
      SkillAnalysis,
      Number(req.query.limit),
      req.roadmapOwnerHash,
      req.profileUser?._id,
    )
    res.json({ status: 'ok', count: history.length, data: history })
  },
)

app.get(
  '/api/roadmaps/analyses',
  requireBrowserOwner,
  loadOptionalProfileSession(Student, isDatabaseConnected),
  async (req, res) => {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const analyses = await listOwnedAnalyses(
      req.roadmapOwnerHash,
      SkillAnalysis,
      req.profileUser?._id,
    )
    res.json({ status: 'ok', count: analyses.length, data: analyses })
  },
)

app.get(
  '/api/roadmaps',
  requireBrowserOwner,
  loadOptionalProfileSession(Student, isDatabaseConnected),
  async (req, res) => {
    if (!isDatabaseConnected()) {
      return res.status(503).json({
        status: 'unavailable',
        message: 'The database is not connected yet.',
      })
    }

    const { analysisId } = req.query
    try {
      assertValidRoadmapId(analysisId, 'analysisId')
    } catch (error) {
      return res.status(error.statusCode).json({ status: 'error', message: error.message })
    }

    const roadmap = await getRoadmapForAnalysis({
      analysisId,
      ownerKeyHash: req.roadmapOwnerHash,
      studentId: req.profileUser?._id,
      AnalysisModel: SkillAnalysis,
      RoadmapModel: LearningRoadmap,
    })
    res.json({ status: 'ok', data: roadmapWithProgress(roadmap) })
  },
)

app.post('/api/roadmaps', requireBrowserOwner, loadOptionalProfileSession(Student, isDatabaseConnected), async (req, res) => {
  if (!isDatabaseConnected()) {
    return res.status(503).json({
      status: 'unavailable',
      message: 'The database is not connected yet.',
    })
  }

  if (
    !req.body ||
    typeof req.body !== 'object' ||
    Array.isArray(req.body) ||
    Object.keys(req.body).some((field) => field !== 'analysisId')
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'Request body must contain only a valid analysisId.',
    })
  }
  try {
    assertValidRoadmapId(req.body.analysisId, 'analysisId')
  } catch (error) {
    return res.status(error.statusCode).json({ status: 'error', message: error.message })
  }

  const analysis = await findOwnedAnalysis(
    req.body.analysisId,
    req.roadmapOwnerHash,
    SkillAnalysis,
  )
  const result = await createRoadmap({
    analysis,
    ownerKeyHash: req.roadmapOwnerHash,
    studentId: req.profileUser?._id,
    RoadmapModel: LearningRoadmap,
    AttemptModel: AssessmentAttempt,
  })
  if (result.created) {
    await notifySuccessfulEvent(req.profileUser, {
      eventType: 'roadmap_saved',
      sourceId: result.roadmap._id.toString(),
      title: 'Learning roadmap ready',
      message: `Your learning roadmap for ${result.roadmap.role} is saved.`,
      targetPage: 'Learning Roadmap',
    }, Notification)
  }
  res.status(result.created ? 201 : 200).json({
    status: 'ok',
    data: roadmapWithProgress(result.roadmap),
  })
})

app.patch('/api/roadmaps/tasks/:taskId', requireBrowserOwner, requireStudentForRoadmapCompletion, async (req, res) => {
  if (!isDatabaseConnected()) {
    return res.status(503).json({
      status: 'unavailable',
      message: 'The database is not connected yet.',
    })
  }
  try {
    assertValidRoadmapId(req.params.taskId, 'taskId')
  } catch (error) {
    return res.status(error.statusCode).json({ status: 'error', message: error.message })
  }
  if (
    !req.body ||
    typeof req.body !== 'object' ||
    Array.isArray(req.body) ||
    Object.keys(req.body).some((field) => !['status', 'assessmentAttemptId'].includes(field)) ||
    typeof req.body.status !== 'string' ||
    (req.body.assessmentAttemptId !== undefined && typeof req.body.assessmentAttemptId !== 'string')
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'Request body must contain a valid task status and optional assessment evidence.',
    })
  }

  try {
    const roadmap = await updateRoadmapTask({
      taskId: req.params.taskId,
      status: req.body.status,
      assessmentAttemptId: req.body.assessmentAttemptId,
      ownerKeyHash: req.roadmapOwnerHash,
      studentId: req.profileUser?._id,
      RoadmapModel: LearningRoadmap,
      AttemptModel: AssessmentAttempt,
    })
    res.json({ status: 'ok', data: roadmapWithProgress(roadmap) })
  } catch (error) {
    if (error instanceof RoadmapError) {
      return res.status(error.statusCode).json({ status: 'error', message: error.message })
    }
    throw error
  }
})

app.post('/api/skill-analysis', loadOptionalProfileSession(Student, isDatabaseConnected), async (req, res) => {
  if (!isDatabaseConnected()) {
    return res.status(503).json({
      status: 'unavailable',
      message: 'The database is not connected yet.',
    })
  }

  const validationError = validateAnalysisInput(req.body)
  if (validationError) {
    return res.status(400).json({ status: 'error', ...validationError })
  }
  const { role, skills } = req.body
  const ownerToken = req.get('x-skillmap-owner')
  if (ownerToken && !getOwnerKeyHash(ownerToken)) {
    return res.status(400).json({
      status: 'error',
      message: 'The browser profile key is invalid.',
    })
  }

  if (
    req.body.studentId !== undefined &&
    req.body.studentId !== null &&
    req.body.studentId !== '' &&
    !mongoose.Types.ObjectId.isValid(req.body.studentId)
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'studentId must be a valid student ID.',
    })
  }

  let studentId
  try {
    studentId = resolveAnalysisStudentId(req.body.studentId, req.profileUser?._id)
  } catch (error) {
    if (error instanceof AnalysisIdentityError) {
      return res.status(error.statusCode).json({ status: 'error', message: error.message })
    }
    throw error
  }
  if (!req.profileUser && studentId) {
    const student = await Student.findById(studentId).select('_id')
    if (!student) {
      return res.status(404).json({
        status: 'error',
        message: 'The selected student could not be found.',
      })
    }
    studentId = student._id
  }

  const result = analyzeSkills(role, skills)
  if (!result) {
    return res.status(400).json({
      status: 'error',
      message: 'Choose Frontend Developer, Backend Developer, or Data Analyst.',
    })
  }

  const saved = await saveAnalysis({
    student: studentId,
    ownerKeyHash: ownerToken
      ? getOwnerKeyHash(ownerToken)
      : undefined,
    role: result.role,
    selectedSkills: skills.map((skill) => skill.trim().replace(/\s+/g, ' ')),
    matchedSkills: result.matchedSkills,
    missingSkills: result.missingSkills,
    matchPercentage: result.completionPercentage,
  }, SkillAnalysis)

  await notifySuccessfulEvent(req.profileUser, {
    eventType: 'skill_analysis_completed',
    sourceId: saved.id,
    title: 'Skill analysis saved',
    message: `Your ${result.role} skill analysis is ready.`,
    targetPage: 'Skill Analysis',
  }, Notification)

  res.json({ status: 'ok', data: { ...result, ...saved } })
})

app.use('/api', (req, res, next) => {
  if (!isDatabaseConnected()) {
    return res.status(503).json({
      status: 'unavailable',
      message: 'The database is not connected yet.',
    })
  }

  next()
})

app.post('/api/students', async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({
      status: 'error',
      message: 'Request body must be a JSON object.',
    })
  }

  const unknownFields = Object.keys(req.body).filter((field) => !studentFields.has(field))
  if (unknownFields.length > 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Request contains unsupported fields.',
      fields: unknownFields,
    })
  }

  const invalidStringField = studentStringFields.find(
    (field) => req.body[field] !== undefined && typeof req.body[field] !== 'string',
  )
  if (invalidStringField) {
    return res.status(400).json({
      status: 'error',
      message: 'Student text fields must be strings.',
      field: invalidStringField,
    })
  }

  if (
    req.body.graduationYear !== undefined &&
    (!Number.isInteger(req.body.graduationYear))
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'graduationYear must be a whole number.',
    })
  }

  if (
    req.body.skills !== undefined &&
    (!Array.isArray(req.body.skills) ||
      req.body.skills.some((skill) => typeof skill !== 'string'))
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'skills must be an array of strings.',
    })
  }

  const student = await Student.create(req.body)
  res.status(201).json({ status: 'ok', data: student })
})

app.get('/api/students', async (req, res) => {
  const students = await Student.find({ passwordHash: { $exists: false } }).sort({ createdAt: -1 })
  res.json({ status: 'ok', count: students.length, data: students })
})

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error)
  }

  if (error.code === 11000) {
    return res.status(409).json({
      status: 'error',
      message: 'A student with this email already exists.',
    })
  }

  if (error.name === 'ValidationError' || error.name === 'CastError') {
    const resource = req.path.startsWith('/api/roadmaps') ? 'Roadmap data' : 'Request data'
    const response = formatMongooseValidationError(error, {
      includeDetails: process.env.NODE_ENV !== 'production',
      resource,
    })
    return res.status(response.status).json(response.body)
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      status: 'error',
      message: 'Request body must contain valid JSON.',
    })
  }

  if (error.status === 413) {
    return res.status(413).json({
      status: 'error',
      message: 'Request body is too large.',
    })
  }

  if (error instanceof RoadmapError) {
    return res.status(error.statusCode).json({
      status: 'error',
      message: error.message,
    })
  }

  if (error.name?.startsWith('Mongo') || error.name?.startsWith('Mongoose')) {
    console.error(`Database request failed: ${error.message}`)
    return res.status(503).json({
      status: 'unavailable',
      message: 'Could not access analysis history right now. Please try again.',
    })
  }

  console.error(`API request failed: ${error.message}`)
  return res.status(500).json({
    status: 'error',
    message: 'An unexpected server error occurred.',
  })
})

const server = app.listen(port, () => {
  console.log(`SkillMap AI backend listening on http://localhost:${port}`)
})

server.on('error', (error) => {
  console.error(`Failed to start SkillMap AI backend: ${error.message}`)
  process.exitCode = 1
})

connectToDatabase()
  .then(() => {
    console.log('Connected to MongoDB.')
  })
  .catch((error) => {
    console.error(`MongoDB connection failed: ${error.message}`)
    console.error('The health endpoint remains available; other API requests will return 503.')
  })
