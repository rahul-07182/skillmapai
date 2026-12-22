const DEFAULT_OLLAMA_URL = 'http://localhost:11434'
const DEFAULT_OLLAMA_MODEL = 'qwen3:4b'
const DEFAULT_TIMEOUT_MS = 10000
const MAX_RESPONSE_BYTES = 16 * 1024
const skillRoles = require('../config/skillRoles')

class OllamaAdviceError extends Error {
  constructor() {
    super('Local AI advice is unavailable or invalid.')
    this.name = 'OllamaAdviceError'
  }
}

function getOllamaUrl(value = process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_URL) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new OllamaAdviceError()
  }

  if (
    url.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new OllamaAdviceError()
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/api/chat`
}

function validateFocusSkill(value, candidates) {
  if (typeof value !== 'string' || !candidates.includes(value)) {
    throw new OllamaAdviceError()
  }
  return value
}

function buildAdviceContext(recommendations) {
  const { activeRole, targetRole } = recommendations
  const candidates = activeRole.prioritizedLearningTasks.slice(0, 3)
  return {
    targetRole,
    selfReportedSkills: activeRole.selfReportedSkills,
    demonstratedSkills: {
      passingAssessments: activeRole.assessedSkills,
      completedWithEvidence: activeRole.completedSkills,
    },
    failedAssessments: activeRole.assessmentOutcomes
      .filter(({ passed }) => !passed)
      .map(({ skill }) => skill),
    allowedFocusSkills: candidates.map(({ name }) => name),
    focusCandidates: candidates.map(({ name, priority, roadmapStatus, explanation, blockedBy }) => ({
      skill: name,
      priority,
      savedRoadmapStatus: roadmapStatus,
      explanation,
      blockedBy,
    })),
  }
}

async function readBoundedResponse(response) {
  let text
  if (response.body?.getReader) {
    const reader = response.body.getReader()
    const chunks = []
    let responseBytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      responseBytes += value.byteLength
      if (responseBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel()
        throw new OllamaAdviceError()
      }
      chunks.push(Buffer.from(value))
    }
    text = Buffer.concat(chunks).toString('utf8')
  } else {
    text = await response.text()
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw new OllamaAdviceError()
    }
  }

  try {
    return JSON.parse(text)
  } catch {
    throw new OllamaAdviceError()
  }
}

async function generateOllamaCareerAdvice(
  recommendations,
  {
    baseUrl = process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_URL,
    model = process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL,
    timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
    fetcher = fetch,
  } = {},
) {
  const allowedFocusSkills = recommendations.activeRole.prioritizedLearningTasks
    .slice(0, 3)
    .map((task) => task.name)
  if (allowedFocusSkills.length === 0) return null

  const boundedTimeoutMs = Number.isFinite(timeoutMs)
    ? Math.max(1, Math.min(timeoutMs, 30000))
    : DEFAULT_TIMEOUT_MS
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), boundedTimeoutMs)

  try {
    const response = await fetcher(getOllamaUrl(baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: {
          type: 'object',
          properties: { focusSkill: { type: 'string', enum: allowedFocusSkills } },
          required: ['focusSkill'],
          additionalProperties: false,
        },
        options: { temperature: 0, num_predict: 40 },
        messages: [
          {
            role: 'system',
            content: 'Select exactly one focusSkill from allowedFocusSkills. Return only the required JSON object. Do not generate advice, claims, reasoning, scores, thresholds, assessment outcomes, progress, or other fields.',
          },
          {
            role: 'user',
            content: JSON.stringify(buildAdviceContext(recommendations)),
          },
        ],
      }),
    })
    if (!response.ok) throw new OllamaAdviceError()

    const body = await readBoundedResponse(response)
    const content = body?.message?.content
    let parsedContent
    try {
      parsedContent = JSON.parse(content)
    } catch {
      throw new OllamaAdviceError()
    }
    if (
      !parsedContent ||
      typeof parsedContent !== 'object' ||
      Array.isArray(parsedContent) ||
      Object.keys(parsedContent).length !== 1 ||
      !Object.hasOwn(parsedContent, 'focusSkill')
    ) {
      throw new OllamaAdviceError()
    }
    return validateFocusSkill(parsedContent.focusSkill, allowedFocusSkills)
  } catch {
    throw new OllamaAdviceError()
  } finally {
    clearTimeout(timeout)
  }
}

function getDeterministicCareerFocus(recommendations) {
  const { activeRole } = recommendations
  const nextStep = activeRole.prioritizedLearningTasks[0]
  return nextStep?.name || null
}

function composeCareerAdvice(recommendations, focusSkill) {
  const { activeRole, readiness, targetRole } = recommendations
  const task = activeRole.prioritizedLearningTasks.find(({ name }) => name === focusSkill)
  const summary = `For ${targetRole}, saved profile skills and evidence represent ${readiness.matchedSkillCount} of ${readiness.requiredSkillCount} required skills (${readiness.coveragePercentage}% coverage).`
  if (!task) {
    return `${summary} No prioritized skill remains in the current learning plan. Continue building experience through projects and review your saved evidence as you progress.`
  }
  const savedInstruction = typeof task.savedRoadmapInstruction === 'string' &&
    task.savedRoadmapInstruction.trim()
  const instructionLabel = savedInstruction
    ? 'Saved roadmap task'
    : 'Practice suggestion (not from a saved roadmap)'
  const practiceSuggestion = skillRoles[targetRole]?.find(
    ({ name }) => name === task.name,
  )?.beginnerTask
  const trustedInstruction = savedInstruction
    ? task.savedRoadmapInstruction.trim()
    : practiceSuggestion
  if (!trustedInstruction) {
    return `${summary} Next focus (${task.priority}): ${task.name}. ${task.explanation || 'Work on this prioritized skill.'}`
  }
  return `${summary} Next focus (${task.priority}): ${task.name}. ${task.explanation || 'Work on this prioritized skill.'} ${instructionLabel}: ${trustedInstruction}`
}

function buildCareerAdviceEvidence(recommendations) {
  const { activeRole, readiness, targetRole } = recommendations
  return {
    targetRole,
    readiness: {
      coveragePercentage: readiness.coveragePercentage,
      matchedSkillCount: readiness.matchedSkillCount,
      requiredSkillCount: readiness.requiredSkillCount,
    },
    selfReportedSkills: activeRole.selfReportedSkills,
    assessmentOutcomes: activeRole.assessmentOutcomes,
    completedSkills: activeRole.completedSkills,
  }
}

module.exports = {
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_URL,
  OllamaAdviceError,
  buildCareerAdviceEvidence,
  buildAdviceContext,
  composeCareerAdvice,
  generateOllamaCareerAdvice,
  getDeterministicCareerFocus,
  getOllamaUrl,
  validateFocusSkill,
}
