const skillRoles = require('../config/skillRoles')
const { getSkillLearningPath } = require('../config/skillLearningPaths')
const { analyzeSkills, normalizeSkillName } = require('./skillAnalysis')

const RECENT_SKILL_ASSESSMENT_LIMIT = 100
const RECENT_ROADMAP_LIMIT = 100
const PASSING_PERCENTAGE = 80

function isPassingAssessment(assessment) {
  return assessment?.passed === true && assessment.percentage >= PASSING_PERCENTAGE
}

function isFailedAssessment(assessment) {
  return Boolean(assessment) && !isPassingAssessment(assessment)
}

function hasCompletionEvidence(task) {
  return (
    task?.status === 'completed' &&
    ['assessment', 'practical'].includes(task.completionEvidence?.type) &&
    typeof task.completionEvidence.referenceId === 'string' &&
    task.completionEvidence.referenceId.trim().length > 0
  )
}

async function loadRecentSkillAssessments(ownerKeyHash, studentId, AttemptModel) {
  if (!AttemptModel) return []
  const filter = {
    ownerKeyHash,
    state: 'graded',
    skill: { $exists: true },
  }
  if (studentId) filter.student = studentId
  return AttemptModel.find(filter)
    .sort({ completedAt: -1 })
    .limit(RECENT_SKILL_ASSESSMENT_LIMIT)
    .select('role skill passed percentage completedAt')
    .lean()
}

async function loadSavedRoadmaps(ownerKeyHash, studentId, RoadmapModel) {
  if (!RoadmapModel) return []
  const filter = { ownerKeyHash }
  if (studentId) filter.student = studentId
  return RoadmapModel.find(filter)
    .sort({ updatedAt: -1 })
    .limit(RECENT_ROADMAP_LIMIT)
    .select('role tasks')
    .lean()
}

function getLatestAssessmentsByRoleAndSkill(attempts) {
  const latest = new Map()
  for (const attempt of attempts) {
    if (
      typeof attempt.role !== 'string' ||
      typeof attempt.skill !== 'string' ||
      typeof attempt.passed !== 'boolean' ||
      !Number.isFinite(attempt.percentage)
    ) {
      continue
    }
    const key = `${normalizeSkillName(attempt.role)}:${normalizeSkillName(attempt.skill)}`
    if (!latest.has(key)) latest.set(key, attempt)
  }
  return latest
}

function getCompletedSkillsByRole(roadmaps) {
  const completed = new Map()
  for (const roadmap of roadmaps) {
    if (typeof roadmap.role !== 'string') continue
    const roleKey = normalizeSkillName(roadmap.role)
    if (!completed.has(roleKey)) completed.set(roleKey, new Set())
    for (const task of roadmap.tasks || []) {
      if (hasCompletionEvidence(task) && typeof task.skillName === 'string') {
        completed.get(roleKey).add(normalizeSkillName(task.skillName))
      }
    }
  }
  return completed
}

function getRemainingTaskSkills(role, assessmentBySkill, completedSkills, claimedSkills, roadmapTasks) {
  const requirements = skillRoles[role]
  const taskBySkill = new Map()
  for (const roadmap of roadmapTasks) {
    if (normalizeSkillName(roadmap.role) !== normalizeSkillName(role)) continue
    for (const task of roadmap.tasks || []) {
      if (typeof task.skillName !== 'string' || taskBySkill.has(normalizeSkillName(task.skillName))) continue
      taskBySkill.set(normalizeSkillName(task.skillName), task)
    }
  }

  return requirements
    .map((requirement, order) => {
      const key = normalizeSkillName(requirement.name)
      const assessment = assessmentBySkill.get(key)
      const savedTask = taskBySkill.get(key)
      const isCompleted = completedSkills.has(key)
      const assessmentFailed = isFailedAssessment(assessment)
      const isClaimed = claimedSkills.has(key)
      const assessmentPassed = isPassingAssessment(assessment)
      if (
        (isCompleted && !assessmentFailed) ||
        (!assessmentFailed && !savedTask && (isClaimed || assessmentPassed))
      ) {
        return null
      }
      const learningPath = getSkillLearningPath(role, requirement.name)
      return {
        ...requirement,
        ...learningPath,
        taskOrder: learningPath.roadmapOrder ?? order,
        assessment: assessment
          ? {
              passed: assessment.passed,
              percentage: assessment.percentage,
              completedAt: assessment.completedAt,
            }
          : null,
        roadmapStatus: savedTask
          ? hasCompletionEvidence(savedTask)
            ? 'completed'
            : savedTask.status === 'completed'
              ? 'in_progress'
              : savedTask.status
          : null,
        savedRoadmapInstruction: typeof savedTask?.description === 'string' &&
          savedTask.description.trim()
          ? savedTask.description.trim()
          : null,
        isCompleted,
        isReview: isCompleted && assessmentFailed,
      }
    })
    .filter(Boolean)
}

function prioritizeLearningTasks(tasks, availableSkills) {
  const pending = new Map(tasks.map((task) => [normalizeSkillName(task.name), task]))
  const prioritized = []
  while (pending.size > 0) {
    let ready = [...pending.entries()].filter(([, task]) => (
      task.prerequisites.every((prerequisite) => {
        const key = normalizeSkillName(prerequisite)
        return availableSkills.has(key) || !pending.has(key)
      })
    ))
    if (ready.length === 0) ready = [...pending.entries()]

    ready.sort(([, first], [, second]) => {
      const firstFailed = isFailedAssessment(first.assessment)
      const secondFailed = isFailedAssessment(second.assessment)
      if (firstFailed !== secondFailed) return firstFailed ? -1 : 1
      return first.taskOrder - second.taskOrder
    })

    const [key, task] = ready[0]
    pending.delete(key)
    const blockedBy = task.prerequisites.filter(
      (prerequisite) => !availableSkills.has(normalizeSkillName(prerequisite)),
    )
    const assessmentFailed = isFailedAssessment(task.assessment)
    const explanation = assessmentFailed
      ? `Your latest assessment was ${task.assessment.percentage}%, below the ${PASSING_PERCENTAGE}% pass mark. Review this skill before moving on.`
      : blockedBy.length
        ? `Build ${blockedBy.join(' and ')} first; they unlock this skill.`
        : task.roadmapStatus === 'in_progress'
          ? 'Continue the learning task already in progress on your saved roadmap.'
          : 'This required skill is not yet represented by your saved profile or passing assessment.'

    prioritized.push({
      name: task.name,
      whyItMatters: task.whyItMatters,
      beginnerTask: task.beginnerTask,
      prerequisites: task.prerequisites,
      resources: task.resources,
      assessment: task.assessment,
      roadmapStatus: task.roadmapStatus,
      savedRoadmapInstruction: task.savedRoadmapInstruction,
      isCompleted: task.isCompleted,
      isReview: task.isReview,
      priority: assessmentFailed ? 'high' : prioritized.length === 0 ? 'next' : 'up_next',
      blockedBy,
      explanation,
    })
  }
  return prioritized
}

function buildRoleRecommendation(
  role,
  declaredSkills,
  assessmentBySkill,
  completedSkills,
  roadmapTasks,
  isTargetRole,
) {
  const baseline = analyzeSkills(role, declaredSkills)
  const claimedSkills = new Set(baseline.matchedSkills.map(normalizeSkillName))
  const roleAssessments = new Map()
  for (const [key, assessment] of assessmentBySkill) {
    if (normalizeSkillName(assessment.role) === normalizeSkillName(role)) {
      roleAssessments.set(normalizeSkillName(assessment.skill), assessment)
    }
  }
  const roleCompletedSkills = completedSkills.get(normalizeSkillName(role)) || new Set()
  const matchedSkills = skillRoles[role]
    .filter((skill) => {
      const key = normalizeSkillName(skill.name)
      const assessment = roleAssessments.get(key)
      return (
        claimedSkills.has(key) ||
        roleCompletedSkills.has(key) ||
        isPassingAssessment(assessment)
      )
    })
    .map((skill) => skill.name)
  const missingSkills = skillRoles[role]
    .filter((skill) => !matchedSkills.includes(skill.name))
    .map((skill) => skill.name)
  const remainingTasks = getRemainingTaskSkills(
    role,
    roleAssessments,
    roleCompletedSkills,
    claimedSkills,
    roadmapTasks.filter((roadmap) => normalizeSkillName(roadmap.role) === normalizeSkillName(role)),
  )
  const availableSkills = new Set([
    ...matchedSkills
      .filter((skillName) => !isFailedAssessment(roleAssessments.get(normalizeSkillName(skillName))))
      .map(normalizeSkillName),
    ...roleCompletedSkills,
  ])
  const prioritizedLearningTasks = prioritizeLearningTasks(remainingTasks, availableSkills)
  const requiredSkillCount = skillRoles[role].length
  const matchPercentage = Math.round((matchedSkills.length / requiredSkillCount) * 100)

  return {
    role,
    matchPercentage,
    coveragePercentage: matchPercentage,
    selfReportedSkills: baseline.matchedSkills,
    matchedSkills,
    missingSkills,
    matchedSkillCount: matchedSkills.length,
    requiredSkillCount,
    completedSkills: skillRoles[role]
      .filter((skill) => roleCompletedSkills.has(normalizeSkillName(skill.name)))
      .map((skill) => skill.name),
    assessedSkills: skillRoles[role]
      .filter((skill) => {
        const assessment = roleAssessments.get(normalizeSkillName(skill.name))
        return isPassingAssessment(assessment)
      })
      .map((skill) => skill.name),
    assessmentOutcomes: skillRoles[role]
      .flatMap((skill) => {
        const assessment = roleAssessments.get(normalizeSkillName(skill.name))
        return assessment
          ? [{
              skill: skill.name,
              passed: isPassingAssessment(assessment),
              percentage: assessment.percentage,
              completedAt: assessment.completedAt,
            }]
          : []
      }),
    prioritizedLearningTasks: isTargetRole ? prioritizedLearningTasks : [],
    recommendationReason: isTargetRole
      ? 'Prioritized for your saved target role using the skills, latest assessments, and completion evidence saved for this profile.'
      : `Matched ${matchedSkills.length} of ${requiredSkillCount} listed role skills using available saved profile and assessment data.`,
  }
}

async function getCareerRecommendations(
  ownerKeyHash,
  AnalysisModel,
  {
    profile,
    studentId,
    AttemptModel,
    RoadmapModel,
  } = {},
) {
  const analysisFilter = { ownerKeyHash }
  if (studentId) analysisFilter.student = studentId
  const profileTargetRole = Object.hasOwn(skillRoles, profile?.targetRole)
    ? profile.targetRole
    : null
  if (profileTargetRole) analysisFilter.role = profileTargetRole
  const analysis = await AnalysisModel.findOne(analysisFilter)
    .sort({ createdAt: -1 })
    .select('role selectedSkills createdAt')
    .lean()

  if (!analysis && !profile) return null
  const sourceSkills = profile
    ? profile.skills || []
    : analysis.selectedSkills
  const profileEducation = profile
    ? {
        ...(typeof profile.degree === 'string' ? { degree: profile.degree } : {}),
        ...(Number.isInteger(profile.graduationYear)
          ? { graduationYear: profile.graduationYear }
          : {}),
      }
    : null
  const education = profileEducation && Object.keys(profileEducation).length > 0
    ? profileEducation
    : null
  const targetRole = profileTargetRole || analysis?.role
  if (!targetRole || !Object.hasOwn(skillRoles, targetRole)) return null
  const [attempts, roadmaps] = await Promise.all([
    loadRecentSkillAssessments(ownerKeyHash, studentId, AttemptModel),
    loadSavedRoadmaps(ownerKeyHash, studentId, RoadmapModel),
  ])
  const assessmentBySkill = getLatestAssessmentsByRoleAndSkill(attempts)
  const completedSkills = getCompletedSkillsByRole(roadmaps)
  const recommendations = Object.keys(skillRoles)
    .map((role) => buildRoleRecommendation(
      role,
      sourceSkills,
      assessmentBySkill,
      completedSkills,
      roadmaps,
      role === targetRole,
    ))
    .sort((first, second) => {
      if (first.role === targetRole) return -1
      if (second.role === targetRole) return 1
      return second.matchPercentage - first.matchPercentage
    })

  const activeRole = recommendations.find(({ role }) => role === targetRole)
  const activeRoleAssessments = [...assessmentBySkill.values()]
    .filter((assessment) => normalizeSkillName(assessment.role) === normalizeSkillName(targetRole))
  const passingAssessmentCount = activeRoleAssessments.filter(
    isPassingAssessment,
  ).length
  const failedAssessmentCount = activeRoleAssessments.filter(
    isFailedAssessment,
  ).length

  return {
    sourceAnalysis: analysis
      ? {
          role: analysis.role,
          createdAt: analysis.createdAt,
        }
      : null,
    sourceProfile: profile
      ? {
          targetRole,
          skillCount: sourceSkills.length,
          skills: sourceSkills,
          education,
        }
      : null,
    targetRole,
    activeRole,
    readiness: {
      role: targetRole,
      coveragePercentage: activeRole.matchPercentage,
      matchedSkillCount: activeRole.matchedSkillCount,
      requiredSkillCount: activeRole.requiredSkillCount,
      completedSkillCount: activeRole.completedSkills.length,
      remainingLearningTaskCount: activeRole.prioritizedLearningTasks.length,
      passingAssessmentCount,
      failedAssessmentCount,
      basis: profile
        ? 'Saved profile skills, latest saved skill assessments, and completion evidence from saved roadmaps.'
        : 'Skills from your latest saved analysis, latest saved skill assessments, and completion evidence from saved roadmaps.',
      disclaimer: 'Skill coverage is a preliminary indicator based on available saved data, not proof of job readiness or a guarantee of employment.',
    },
    recommendations,
    recommendationMethod: 'Career recommendations and skill priorities are calculated from saved profile, assessment, and roadmap evidence. Personalized advice uses local Ollama when available.',
  }
}

module.exports = {
  PASSING_PERCENTAGE,
  RECENT_ROADMAP_LIMIT,
  RECENT_SKILL_ASSESSMENT_LIMIT,
  getCareerRecommendations,
  hasCompletionEvidence,
  isFailedAssessment,
  isPassingAssessment,
  prioritizeLearningTasks,
}
