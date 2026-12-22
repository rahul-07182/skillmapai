import { isValidDashboardCareerInsights } from './dashboardData.js'

export async function fetchCareerRecommendations({
  apiUrl,
  getOwnerHeaders,
  profileTargetRole,
  signal,
  fetcher = fetch,
}) {
  const response = await fetcher(apiUrl, {
    credentials: 'include',
    headers: getOwnerHeaders(),
    cache: 'no-store',
    signal,
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(body?.message || `Could not load career recommendations (HTTP ${response.status}).`)
  }
  if (profileTargetRole && !isValidDashboardCareerInsights(body?.data, profileTargetRole)) {
    throw new Error('The server returned recommendations for a different target role or incomplete skill data.')
  }
  return body?.data || null
}

export async function fetchCareerAdvice({
  apiUrl,
  getOwnerHeaders,
  profileTargetRole,
  signal,
  fetcher = fetch,
}) {
  const response = await fetcher(`${apiUrl.replace(/\/+$/, '')}/advice`, {
    credentials: 'include',
    headers: getOwnerHeaders(),
    cache: 'no-store',
    signal,
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(body?.message || `Could not load career advice (HTTP ${response.status}).`)
  }
  if (body?.status !== 'ok') {
    throw new Error(body?.message || 'Could not load personalized career advice.')
  }
  if (body.data === null) return null

  const { advice, source } = body?.data || {}
  const evidence = body?.data?.evidence
  if (
    typeof advice !== 'string' ||
    !advice.trim() ||
    advice.length > 1800 ||
    !['ollama', 'deterministic'].includes(source) ||
    typeof evidence?.targetRole !== 'string' ||
    (profileTargetRole && evidence.targetRole !== profileTargetRole) ||
    !Number.isFinite(evidence?.readiness?.coveragePercentage) ||
    !Number.isFinite(evidence?.readiness?.matchedSkillCount) ||
    !Number.isFinite(evidence?.readiness?.requiredSkillCount) ||
    !Array.isArray(evidence.selfReportedSkills) ||
    evidence.selfReportedSkills.some((skill) => typeof skill !== 'string') ||
    !Array.isArray(evidence.assessmentOutcomes) ||
    evidence.assessmentOutcomes.some((attempt) => (
      typeof attempt?.skill !== 'string' ||
      typeof attempt.passed !== 'boolean' ||
      !Number.isFinite(attempt.percentage)
    )) ||
    !Array.isArray(evidence.completedSkills) ||
    evidence.completedSkills.some((skill) => typeof skill !== 'string') ||
    (body.data.focusSkill !== null && typeof body.data.focusSkill !== 'string')
  ) {
    throw new Error('The server returned invalid career advice.')
  }
  return { advice: advice.trim(), source, focusSkill: body.data.focusSkill, evidence }
}

export function getCareerAdviceErrorMessage(error) {
  if (error instanceof TypeError) {
    return 'Could not reach the SkillMap backend. Check that it is running and try again.'
  }
  return error instanceof Error
    ? error.message
    : 'Could not load personalized career advice. Please try again.'
}

export function getCareerAdviceIntro(recommendations, careerAdvice) {
  const { targetRole } = recommendations || {}
  const { focusSkill, evidence } = careerAdvice || {}
  const approvedFocus = recommendations?.activeRole?.prioritizedLearningTasks?.some(
    (task) => task.name === focusSkill,
  )

  if (
    typeof targetRole === 'string' &&
    evidence?.targetRole === targetRole &&
    typeof focusSkill === 'string' &&
    approvedFocus
  ) {
    return `For ${targetRole}, your next priority is ${focusSkill}.`
  }

  return careerAdvice?.advice || ''
}

export function getCareerAdviceAction(recommendations, careerAdvice) {
  if (
    !recommendations ||
    !careerAdvice ||
    careerAdvice.evidence.targetRole !== recommendations.targetRole ||
    typeof careerAdvice.focusSkill !== 'string'
  ) {
    return null
  }

  const task = recommendations.activeRole?.prioritizedLearningTasks?.find(
    (candidate) => candidate.name === careerAdvice.focusSkill,
  )
  if (!task) return null

  const savedInstruction = typeof task.savedRoadmapInstruction === 'string' &&
    task.savedRoadmapInstruction.trim()
  const instruction = savedInstruction ? task.savedRoadmapInstruction.trim() : task.beginnerTask
  if (typeof instruction !== 'string' || !instruction.trim()) return null

  const resources = (Array.isArray(task.resources) ? task.resources : [])
    .filter((resource) => (
      typeof resource?.title === 'string' &&
      typeof resource.url === 'string' &&
      /^https:\/\//i.test(resource.url)
    ))

  return {
    skill: task.name,
    instruction: instruction.trim(),
    instructionLabel: savedInstruction
      ? 'Saved roadmap task'
      : 'Practice suggestion (not from a saved roadmap)',
    resources,
  }
}
