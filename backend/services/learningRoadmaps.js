const mongoose = require('mongoose')
const skillRoles = require('../config/skillRoles')
const { getSkillLearningPath } = require('../config/skillLearningPaths')
const { SKILL_ASSESSMENT_PASSING_PERCENTAGE } = require('./assessments')

const ROADMAP_ANALYSIS_LIMIT = 20
const ROADMAP_ASSESSMENT_LIMIT = 100
const TASK_STATUSES = new Set(['not_started', 'in_progress', 'completed'])
const EDITABLE_TASK_STATUSES = new Set(['not_started', 'in_progress'])

class RoadmapError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'RoadmapError'
    this.statusCode = statusCode
  }
}

function calculateRoadmapProgress(roadmap) {
  const tasks = roadmap.tasks || []
  const completedTasks = tasks.filter((task) => (
    task.status === 'completed' &&
    ['assessment', 'practical'].includes(task.completionEvidence?.type) &&
    typeof task.completionEvidence.referenceId === 'string' &&
    task.completionEvidence.referenceId.trim().length > 0
  )).length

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
  data.tasks = (data.tasks || []).map((task) => {
    if (
      task.status === 'completed' &&
      !(
        ['assessment', 'practical'].includes(task.completionEvidence?.type) &&
        typeof task.completionEvidence.referenceId === 'string' &&
        task.completionEvidence.referenceId.trim().length > 0
      )
    ) {
      return { ...task, status: 'in_progress' }
    }
    return task
  })
  return { ...data, progress: calculateRoadmapProgress(data) }
}

function assertValidRoadmapId(id, fieldName = 'id') {
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    throw new RoadmapError(`${fieldName} must be a valid MongoDB ID.`, 400)
  }
}

function assertRoadmapStudentMatches(roadmap, studentId) {
  if (studentId && !roadmap.student) {
    throw new RoadmapError(
      'This roadmap is not linked to the signed-in student. Create a new analysis while signed in to generate the correct roadmap.',
      403,
    )
  }
  if (studentId && String(roadmap.student) !== String(studentId)) {
    throw new RoadmapError(
      'This roadmap belongs to a different student. Create a new analysis while signed in to generate the correct roadmap.',
      403,
    )
  }
}

function isValidRoadmapText(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength
}

function getRoadmapAnalysisSkills(analysis) {
  const roleSkills = skillRoles[analysis.role] || []
  return (analysis.missingSkills || []).map((skill, taskOrder) => {
    const normalizedName = typeof skill?.name === 'string'
      ? skill.name.trim().replace(/\s+/g, ' ').toLowerCase()
      : ''
    const canonicalSkill = roleSkills.find((candidate) => (
      candidate.name.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedName
    ))
    if (!canonicalSkill) {
      throw new RoadmapError(
        `Saved analysis contains a skill that is not supported for its role (missingSkills.${taskOrder}.name).`,
        422,
      )
    }

    return {
      ...skill,
      name: canonicalSkill.name,
      whyItMatters: isValidRoadmapText(skill.whyItMatters, 500)
        ? skill.whyItMatters
        : canonicalSkill.whyItMatters,
      beginnerTask: isValidRoadmapText(skill.beginnerTask, 500)
        ? skill.beginnerTask
        : canonicalSkill.beginnerTask,
      taskOrder,
    }
  })
}

async function createRoadmap({ analysis, ownerKeyHash, studentId, RoadmapModel, AttemptModel }) {
  if (
    studentId &&
    analysis.student &&
    String(analysis.student) !== String(studentId)
  ) {
    throw new RoadmapError(
      'This saved analysis belongs to a different student. Create a new analysis while signed in to generate the correct roadmap.',
      403,
    )
  }

  const existingRoadmap = await RoadmapModel.findOne({
    analysis: analysis._id,
    ownerKeyHash,
  })
  if (existingRoadmap) {
    assertRoadmapStudentMatches(existingRoadmap, studentId)
    return { roadmap: existingRoadmap, created: false }
  }

  let recentAttempts = []
  if (AttemptModel) {
    recentAttempts = await AttemptModel.find({
      ownerKeyHash,
      ...(studentId ? { student: studentId } : {}),
      role: analysis.role,
      state: 'graded',
      skill: { $exists: true },
    })
      .sort({ completedAt: -1 })
      .limit(ROADMAP_ASSESSMENT_LIMIT)
      .select('skill passed percentage')
      .lean()
  }
  const latestAttemptBySkill = new Map()
  for (const attempt of recentAttempts) {
    if (typeof attempt.skill === 'string' && !latestAttemptBySkill.has(attempt.skill)) {
      latestAttemptBySkill.set(attempt.skill, attempt)
    }
  }
  const roleSkills = skillRoles[analysis.role] || []
  const failedSkills = new Set(
    [...latestAttemptBySkill.entries()]
      .filter(([, attempt]) => attempt.passed === false || attempt.percentage < SKILL_ASSESSMENT_PASSING_PERCENTAGE)
      .map(([skillName]) => skillName.trim().replace(/\s+/g, ' ').toLowerCase()),
  )
  const roadmapSkills = new Map(
    getRoadmapAnalysisSkills(analysis).map((skill) => [skill.name, skill]),
  )
  for (const [taskOrder, skill] of roleSkills.entries()) {
    if (
      failedSkills.has(skill.name.trim().replace(/\s+/g, ' ').toLowerCase()) &&
      !roadmapSkills.has(skill.name)
    ) {
      roadmapSkills.set(skill.name, { ...skill, taskOrder })
    }
  }
  const pendingSkills = new Map([...roadmapSkills.entries()].map(([name, skill]) => {
    const learningPath = getSkillLearningPath(analysis.role, name)
    return [name, { ...skill, ...learningPath }]
  }))
  const availableSkills = new Set(analysis.matchedSkills || [])
  for (const [skillName, attempt] of latestAttemptBySkill) {
    if (attempt.passed === false) availableSkills.delete(skillName)
    if (attempt.passed === true && attempt.percentage >= SKILL_ASSESSMENT_PASSING_PERCENTAGE) {
      availableSkills.add(skillName)
    }
  }
  const orderedSkills = []
  while (pendingSkills.size > 0) {
    let eligibleSkills = [...pendingSkills.entries()].filter(([, skill]) => (
      skill.prerequisites.every((prerequisite) => (
        availableSkills.has(prerequisite) || !pendingSkills.has(prerequisite)
      ))
    ))
    if (eligibleSkills.length === 0) eligibleSkills = [...pendingSkills.entries()]
    eligibleSkills.sort(([, first], [, second]) => {
      const firstFailed = latestAttemptBySkill.get(first.name)?.passed === false
      const secondFailed = latestAttemptBySkill.get(second.name)?.passed === false
      if (firstFailed !== secondFailed) return firstFailed ? -1 : 1
      const firstPassed = latestAttemptBySkill.get(first.name)?.passed === true
      const secondPassed = latestAttemptBySkill.get(second.name)?.passed === true
      if (firstPassed !== secondPassed) return firstPassed ? 1 : -1
      return first.taskOrder - second.taskOrder
    })
    const [skillName, skill] = eligibleSkills[0]
    pendingSkills.delete(skillName)
    orderedSkills.push(skill)
    availableSkills.add(skillName)
  }

  const tasks = orderedSkills.map((skill, taskOrder) => ({
    skillName: skill.name,
    title: `Practice ${skill.name}`,
    description: skill.beginnerTask,
    whyItMatters: skill.whyItMatters,
    status: 'not_started',
    taskOrder,
  }))

  try {
    const roadmap = await RoadmapModel.create({
      student: studentId || analysis.student || null,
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
    assertRoadmapStudentMatches(roadmap, studentId)
    return { roadmap, created: false }
  }
}

async function listOwnedAnalyses(ownerKeyHash, AnalysisModel, studentId) {
  const filter = { ownerKeyHash }
  if (studentId) filter.student = studentId
  return AnalysisModel.find(filter)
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

async function getRoadmapForAnalysis({
  analysisId,
  ownerKeyHash,
  studentId,
  AnalysisModel,
  RoadmapModel,
  AttemptModel,
}) {
  const analysis = await findOwnedAnalysis(analysisId, ownerKeyHash, AnalysisModel)
  if (studentId && String(analysis.student || '') !== String(studentId)) {
    throw new RoadmapError(
      'This saved analysis is not linked to the signed-in student. Select or create an analysis for your profile.',
      403,
    )
  }

  const roadmap = await RoadmapModel.findOne({ analysis: analysisId, ownerKeyHash })
  if (roadmap && studentId) assertRoadmapStudentMatches(roadmap, studentId)
  return roadmap
}

async function updateRoadmapTask({
  taskId,
  status,
  assessmentAttemptId,
  ownerKeyHash,
  studentId,
  RoadmapModel,
  AttemptModel,
}) {
  if (!TASK_STATUSES.has(status)) {
    throw new RoadmapError(
      'status must be not_started, in_progress, or completed.',
      400,
    )
  }

  if (status === 'completed') {
    if (
      typeof assessmentAttemptId !== 'string' ||
      !mongoose.Types.ObjectId.isValid(assessmentAttemptId) ||
      !AttemptModel ||
      !studentId
    ) {
      throw new RoadmapError(
        'Completing a task requires assessment or practical evidence, including a valid passing assessment for that skill.',
        400,
      )
    }

    const roadmap = await RoadmapModel.findOne({ ownerKeyHash, 'tasks._id': taskId })
    if (!roadmap) {
      throw new RoadmapError('Roadmap task not found for this browser profile.', 404)
    }
    const task = roadmap.tasks.find((item) => String(item._id) === taskId)
    if (!task) {
      throw new RoadmapError('Roadmap task not found for this browser profile.', 404)
    }

    const attempt = await AttemptModel.findOne({
      _id: assessmentAttemptId,
      ownerKeyHash,
      role: roadmap.role,
      skill: task.skillName,
      student: studentId,
      roadmap: roadmap._id,
      roadmapTaskId: String(taskId),
      state: 'graded',
      passed: true,
      percentage: { $gte: SKILL_ASSESSMENT_PASSING_PERCENTAGE },
      completedAt: { $ne: null },
    })
    if (!attempt) {
      throw new RoadmapError('A passing assessment for this skill is required to complete the task.', 400)
    }

    const completedRoadmap = await RoadmapModel.findOneAndUpdate(
      { ownerKeyHash, 'tasks._id': taskId },
      {
        $set: {
          'tasks.$.status': 'completed',
          'tasks.$.completionEvidence': {
            type: 'assessment',
            referenceId: String(attempt._id),
            completedAt: attempt.completedAt,
          },
        },
      },
      { new: true, runValidators: true },
    )
    if (!completedRoadmap) {
      throw new RoadmapError('Roadmap task not found for this browser profile.', 404)
    }
    return completedRoadmap
  }

  if (!EDITABLE_TASK_STATUSES.has(status)) {
    throw new RoadmapError(
      'Completing a task requires assessment or practical evidence.',
      400,
    )
  }

  const roadmap = await RoadmapModel.findOneAndUpdate(
    { ownerKeyHash, 'tasks._id': taskId },
    {
      $set: { 'tasks.$.status': status },
      $unset: { 'tasks.$.completionEvidence': 1 },
    },
    { new: true, runValidators: true },
  )
  if (!roadmap) {
    throw new RoadmapError('Roadmap task not found for this browser profile.', 404)
  }
  return roadmap
}

module.exports = {
  ROADMAP_ANALYSIS_LIMIT,
  EDITABLE_TASK_STATUSES,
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
