function hasCompletionEvidence(task) {
  return (
    task?.status === 'completed' &&
    ['assessment', 'practical'].includes(task.completionEvidence?.type) &&
    typeof task.completionEvidence.referenceId === 'string' &&
    task.completionEvidence.referenceId.trim().length > 0
  )
}

function normalizeSkillName(skillName) {
  return skillName.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function calculateDashboardSkillCounts(
  analysis,
  roadmap,
  completionAnalysis = analysis,
  additionalRoadmapSkills = [],
) {
  if (!analysis) {
    return { totalSkills: 0, completedSkills: 0, remainingSkills: 0 }
  }

  const requiredSkills = new Set([
    ...(analysis.matchedSkills || []),
    ...(analysis.missingSkills || []).map((skill) => skill.name),
  ].filter((skillName) => typeof skillName === 'string' && skillName.trim())
    .map(normalizeSkillName))
  const roadmapSkills = new Set(
    [
      ...(completionAnalysis?.missingSkills || []).map((skill) => skill.name),
      ...additionalRoadmapSkills,
    ]
      .filter((skillName) => typeof skillName === 'string' && skillName.trim())
      .map(normalizeSkillName),
  )

  const completedSkills = new Set(
    (roadmap?.tasks || [])
      .filter((task) => hasCompletionEvidence(task) && typeof task.skillName === 'string')
      .map((task) => normalizeSkillName(task.skillName))
      .filter((skillName) => requiredSkills.has(skillName) && roadmapSkills.has(skillName)),
  )

  return {
    totalSkills: requiredSkills.size,
    completedSkills: completedSkills.size,
    remainingSkills: requiredSkills.size - completedSkills.size,
  }
}

export function isValidDashboardCareerInsights(data, targetRole) {
  const activeRole = data?.activeRole
  const readiness = data?.readiness
  return (
    data?.targetRole === targetRole &&
    activeRole?.role === targetRole &&
    Number.isInteger(activeRole.matchPercentage) &&
    activeRole.matchPercentage >= 0 &&
    activeRole.matchPercentage <= 100 &&
    Number.isInteger(activeRole.requiredSkillCount) &&
    activeRole.requiredSkillCount > 0 &&
    Number.isInteger(activeRole.matchedSkillCount) &&
    Array.isArray(activeRole.matchedSkills) &&
    activeRole.matchedSkills.every((skill) => typeof skill === 'string') &&
    Array.isArray(activeRole.missingSkills) &&
    activeRole.missingSkills.every((skill) => typeof skill === 'string') &&
    readiness?.role === targetRole &&
    Number.isInteger(readiness.completedSkillCount) &&
    readiness.completedSkillCount >= 0 &&
    readiness.completedSkillCount <= activeRole.requiredSkillCount &&
    Number.isInteger(readiness.remainingLearningTaskCount) &&
    readiness.remainingLearningTaskCount >= 0 &&
    activeRole.matchedSkillCount === activeRole.matchedSkills.length &&
    activeRole.matchedSkills.length + activeRole.missingSkills.length === activeRole.requiredSkillCount &&
    Math.round((activeRole.matchedSkillCount / activeRole.requiredSkillCount) * 100) === activeRole.matchPercentage
  )
}

export function isValidDashboardAssessmentHistory(data) {
  return (
    data &&
    Number.isInteger(data.count) &&
    data.count >= 0 &&
    Array.isArray(data.data) &&
    data.data.every((attempt) => (
      typeof attempt?.id === 'string' &&
      typeof attempt.role === 'string' &&
      Number.isInteger(attempt.correctAnswers) &&
      Number.isInteger(attempt.totalQuestions) &&
      Number.isInteger(attempt.percentage) &&
      attempt.percentage >= 0 &&
      attempt.percentage <= 100 &&
      typeof attempt.completedAt === 'string' &&
      (attempt.skill === undefined || typeof attempt.skill === 'string') &&
      (attempt.passed === undefined || typeof attempt.passed === 'boolean')
    ))
  )
}
