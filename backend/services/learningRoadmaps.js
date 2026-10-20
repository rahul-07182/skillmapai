const mongoose = require('mongoose')

const ROADMAP_ANALYSIS_LIMIT = 20
const TASK_STATUSES = new Set(['not_started', 'in_progress', 'completed'])

class RoadmapError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'RoadmapError'
    this.statusCode = statusCode
  }
}

function calculateRoadmapProgress(roadmap) {
  const tasks = roadmap.tasks || []
  const completedTasks = tasks.filter((task) => task.status === 'completed').length

  return {
    completedTasks,
    totalTasks: tasks.length,
    completionPercentage: tasks.length === 0
      ? 0
      : Math.round((completedTasks / tasks.length) * 100),
  }
}

function roadmapWithProgress(roadmap) {
  if (!roadmap) return null

  const data = typeof roadmap.toObject === 'function' ? roadmap.toObject() : { ...roadmap }
  return { ...data, progress: calculateRoadmapProgress(data) }
}

function assertValidRoadmapId(id, fieldName = 'id') {
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    throw new RoadmapError(`${fieldName} must be a valid MongoDB ID.`, 400)
  }
}

async function createRoadmap({ analysis, ownerKeyHash, RoadmapModel }) {
  const existingRoadmap = await RoadmapModel.findOne({
    analysis: analysis._id,
    ownerKeyHash,
  })
  if (existingRoadmap) {
    return { roadmap: existingRoadmap, created: false }
  }

  const tasks = (analysis.missingSkills || []).map((skill, taskOrder) => ({
    skillName: skill.name,
    title: `Practice ${skill.name}`,
    description: skill.beginnerTask,
    whyItMatters: skill.whyItMatters,
    status: 'not_started',
    taskOrder,
  }))

  try {
    const roadmap = await RoadmapModel.create({
      student: analysis.student || null,
      analysis: analysis._id,
      ownerKeyHash,
      role: analysis.role,
      tasks,
    })
    return { roadmap, created: true }
  } catch (error) {
    if (error.code !== 11000) throw error

    const roadmap = await RoadmapModel.findOne({
      analysis: analysis._id,
      ownerKeyHash,
    })
    if (!roadmap) throw error
    return { roadmap, created: false }
  }
}

async function listOwnedAnalyses(ownerKeyHash, AnalysisModel) {
  return AnalysisModel.find({ ownerKeyHash })
    .sort({ createdAt: -1 })
    .limit(ROADMAP_ANALYSIS_LIMIT)
    .select('role matchPercentage missingSkills createdAt student')
    .populate('student', 'name')
    .lean()
}

async function findOwnedAnalysis(analysisId, ownerKeyHash, AnalysisModel) {
  const analysis = await AnalysisModel.findOne({ _id: analysisId, ownerKeyHash })
  if (!analysis) {
    throw new RoadmapError('Analysis not found for this browser profile.', 404)
  }
  return analysis
}

async function getRoadmapForAnalysis({ analysisId, ownerKeyHash, AnalysisModel, RoadmapModel }) {
  await findOwnedAnalysis(analysisId, ownerKeyHash, AnalysisModel)
  return RoadmapModel.findOne({ analysis: analysisId, ownerKeyHash })
}

async function updateRoadmapTask({ taskId, status, ownerKeyHash, RoadmapModel }) {
  if (!TASK_STATUSES.has(status)) {
    throw new RoadmapError('status must be not_started, in_progress, or completed.', 400)
  }

  const roadmap = await RoadmapModel.findOneAndUpdate(
    { ownerKeyHash, 'tasks._id': taskId },
    { $set: { 'tasks.$.status': status } },
    { new: true, runValidators: true },
  )
  if (!roadmap) {
    throw new RoadmapError('Roadmap task not found for this browser profile.', 404)
  }
  return roadmap
}

module.exports = {
  ROADMAP_ANALYSIS_LIMIT,
  RoadmapError,
  TASK_STATUSES,
  assertValidRoadmapId,
  calculateRoadmapProgress,
  createRoadmap,
  findOwnedAnalysis,
  getRoadmapForAnalysis,
  listOwnedAnalyses,
  roadmapWithProgress,
  updateRoadmapTask,
}
