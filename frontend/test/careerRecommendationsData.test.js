import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fetchCareerAdvice,
  getCareerAdviceAction,
  getCareerAdviceIntro,
  fetchCareerRecommendations,
  getCareerAdviceErrorMessage,
} from '../src/careerRecommendationsData.js'

function recommendationsFor(role) {
  return {
    targetRole: role,
    activeRole: {
      role,
      matchPercentage: 0,
      matchedSkillCount: 0,
      requiredSkillCount: 1,
      matchedSkills: [],
      missingSkills: ['skill'],
    },
    readiness: {
      role,
      completedSkillCount: 0,
      remainingLearningTaskCount: 1,
    },
  }
}

test('fetches fresh recommendations on each open and validates the current role', async () => {
  const requests = []
  const responses = [
    recommendationsFor('Backend Developer'),
    recommendationsFor('Frontend Developer'),
  ]
  const fetcher = async (url, options) => {
    requests.push({ url, options })
    const data = responses.shift()
    return {
      ok: true,
      async json() { return { data } },
    }
  }
  const load = (profileTargetRole) => fetchCareerRecommendations({
    apiUrl: '/api/career-recommendations',
    getOwnerHeaders: () => ({ 'X-SkillMap-Owner': 'browser-key' }),
    profileTargetRole,
    fetcher,
  })

  assert.equal((await load('Backend Developer')).targetRole, 'Backend Developer')
  assert.equal((await load('Frontend Developer')).targetRole, 'Frontend Developer')
  assert.equal(requests.length, 2)
  assert.ok(requests.every(({ options }) => (
    options.cache === 'no-store' &&
    options.credentials === 'include' &&
    options.headers['X-SkillMap-Owner'] === 'browser-key'
  )))
  await assert.rejects(load('Backend Developer'), /different target role/)
})

test('fetches authenticated career advice and validates provider and fallback responses', async () => {
  const requests = []
  const evidence = {
    targetRole: 'Frontend Developer',
    readiness: { coveragePercentage: 29, matchedSkillCount: 2, requiredSkillCount: 7 },
    selfReportedSkills: ['JavaScript'],
    assessmentOutcomes: [{ skill: 'React', passed: false, percentage: 60 }],
    completedSkills: ['HTML'],
  }
  const responses = [
    {
      status: 'ok',
      data: {
        advice: 'For Frontend Developer, saved profile skills and evidence represent 2 of 7 required skills (29% coverage). Next focus (high): CSS. Your latest assessment was 60%, below the 80% pass mark. Try: Style a responsive profile page.',
        source: 'ollama',
        focusSkill: 'CSS',
        evidence,
      },
    },
    {
      status: 'ok',
      data: {
        advice: 'For Frontend Developer, saved profile skills and evidence represent 2 of 7 required skills (29% coverage). Next focus (high): CSS. Your latest assessment was 60%, below the 80% pass mark. Try: Style a responsive profile page.',
        source: 'deterministic',
        focusSkill: 'CSS',
        evidence,
      },
    },
  ]
  const fetcher = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, async json() { return responses.shift() } }
  }
  const loadAdvice = () => fetchCareerAdvice({
    apiUrl: '/api/career-recommendations/',
    getOwnerHeaders: () => ({ 'X-SkillMap-Owner': 'browser-key' }),
    profileTargetRole: 'Frontend Developer',
    fetcher,
  })

  const ollamaAdvice = await loadAdvice()
  const deterministicAdvice = await loadAdvice()
  assert.deepEqual(ollamaAdvice, {
    advice: 'For Frontend Developer, saved profile skills and evidence represent 2 of 7 required skills (29% coverage). Next focus (high): CSS. Your latest assessment was 60%, below the 80% pass mark. Try: Style a responsive profile page.',
    source: 'ollama',
    focusSkill: 'CSS',
    evidence,
  })
  assert.deepEqual(deterministicAdvice, {
    advice: 'For Frontend Developer, saved profile skills and evidence represent 2 of 7 required skills (29% coverage). Next focus (high): CSS. Your latest assessment was 60%, below the 80% pass mark. Try: Style a responsive profile page.',
    source: 'deterministic',
    focusSkill: 'CSS',
    evidence,
  })
  assert.ok(requests.every(({ url, options }) => (
    url === '/api/career-recommendations/advice' &&
    options.credentials === 'include' &&
    options.cache === 'no-store' &&
    options.headers['X-SkillMap-Owner'] === 'browser-key'
  )))

  const invalidFetcher = async () => ({
    ok: true,
    async json() {
      return { status: 'ok', data: { advice: 'Invalid', source: 'ollama' } }
    },
  })
  await assert.rejects(fetchCareerAdvice({
    apiUrl: '/api/career-recommendations',
    getOwnerHeaders: () => ({}),
    fetcher: invalidFetcher,
  }), /invalid career advice/)
})

test('preserves advice API errors and detects target-role mismatches', async () => {
  const fetcher = async () => ({
    ok: false,
    async json() { return { message: 'Sign in to view advice.' } },
  })
  await assert.rejects(fetchCareerAdvice({
    apiUrl: '/api/career-recommendations',
    getOwnerHeaders: () => ({}),
    fetcher,
  }), /Sign in to view advice/)

  const roleMismatchFetcher = async () => ({
    ok: true,
    async json() {
      return {
        status: 'ok',
        data: {
          advice: 'Focus on a trusted task.',
          source: 'deterministic',
          focusSkill: 'SQL',
          evidence: {
            targetRole: 'Data Analyst',
            readiness: { coveragePercentage: 10, matchedSkillCount: 1, requiredSkillCount: 7 },
            selfReportedSkills: ['SQL'],
            assessmentOutcomes: [],
            completedSkills: [],
          },
        },
      }
    },
  })
  await assert.rejects(fetchCareerAdvice({
    apiUrl: '/api/career-recommendations',
    getOwnerHeaders: () => ({}),
    profileTargetRole: 'Frontend Developer',
    fetcher: roleMismatchFetcher,
  }), /invalid career advice/)

  assert.equal(
    getCareerAdviceErrorMessage(new Error('Ollama-backed advice request failed.')),
    'Ollama-backed advice request failed.',
  )
  assert.match(
    getCareerAdviceErrorMessage(new TypeError('fetch failed')),
    /Could not reach the SkillMap backend/,
  )
})

test('supports retrying an advice request after an error', async () => {
  let calls = 0
  const fetcher = async () => {
    calls += 1
    if (calls === 1) {
      return { ok: false, async json() { return { message: 'Temporarily unavailable.' } } }
    }
    return {
      ok: true,
      async json() {
        return {
          status: 'ok',
          data: {
            advice: 'Focus on CSS next.',
            source: 'deterministic',
            focusSkill: 'CSS',
            evidence: {
              targetRole: 'Frontend Developer',
              readiness: { coveragePercentage: 29, matchedSkillCount: 2, requiredSkillCount: 7 },
              selfReportedSkills: ['JavaScript'],
              assessmentOutcomes: [],
              completedSkills: [],
            },
          },
        }
      },
    }
  }
  const request = () => fetchCareerAdvice({
    apiUrl: '/api/career-recommendations',
    getOwnerHeaders: () => ({}),
    profileTargetRole: 'Frontend Developer',
    fetcher,
  })

  await assert.rejects(request(), /Temporarily unavailable/)
  assert.equal((await request()).advice, 'Focus on CSS next.')
  assert.equal(calls, 2)
})

test('selects saved roadmap instructions and curated resources for the approved focus skill', () => {
  const recommendations = {
    targetRole: 'Frontend Developer',
    activeRole: {
      prioritizedLearningTasks: [{
        name: 'JavaScript',
        beginnerTask: 'Add a submit event listener and validate the form.',
        savedRoadmapInstruction: 'Complete the saved contact-form validation task.',
        resources: [{ title: 'MDN: JavaScript', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript' }],
      }],
    },
  }
  const advice = {
    focusSkill: 'JavaScript',
    evidence: { targetRole: 'Frontend Developer' },
  }

  assert.deepEqual(getCareerAdviceAction(recommendations, advice), {
    skill: 'JavaScript',
    instruction: 'Complete the saved contact-form validation task.',
    instructionLabel: 'Saved roadmap task',
    resources: [{ title: 'MDN: JavaScript', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript' }],
  })
  assert.equal(getCareerAdviceAction(recommendations, {
    ...advice,
    focusSkill: 'SQL',
  }), null)
})

test('clearly labels the skill-specific practice suggestion when no saved roadmap instruction exists', () => {
  const recommendations = {
    targetRole: 'Frontend Developer',
    activeRole: {
      prioritizedLearningTasks: [{
        name: 'JavaScript',
        beginnerTask: 'Add a submit event listener to a form, validate required fields, and show an inline result.',
        savedRoadmapInstruction: null,
        resources: [],
      }],
    },
  }
  const action = getCareerAdviceAction(recommendations, {
    focusSkill: 'JavaScript',
    evidence: { targetRole: 'Frontend Developer' },
  })

  assert.deepEqual(action, {
    skill: 'JavaScript',
    instruction: 'Add a submit event listener to a form, validate required fields, and show an inline result.',
    instructionLabel: 'Practice suggestion (not from a saved roadmap)',
    resources: [],
  })
})

test('keeps the advice introduction concise while retaining the full next action', () => {
  const taskInstruction = 'Build a small form with name and email inputs. In a submit event listener, trim both values and check that neither is empty. Show an inline error beside the form for missing values and a success message when both are filled; verify the empty, one-field, and both-fields cases.'
  const recommendations = {
    targetRole: 'Frontend Developer',
    activeRole: {
      prioritizedLearningTasks: [{
        name: 'JavaScript',
        beginnerTask: taskInstruction,
        savedRoadmapInstruction: null,
        resources: [],
      }],
    },
  }
  const careerAdvice = {
    advice: `For Frontend Developer, readiness summary. Next focus: JavaScript. Practice suggestion: ${taskInstruction}`,
    focusSkill: 'JavaScript',
    evidence: { targetRole: 'Frontend Developer' },
  }

  const intro = getCareerAdviceIntro(recommendations, careerAdvice)
  const action = getCareerAdviceAction(recommendations, careerAdvice)

  assert.equal(intro, 'For Frontend Developer, your next priority is JavaScript.')
  assert.ok(!intro.includes(taskInstruction))
  assert.equal(action.instruction, taskInstruction)
  assert.equal(action.instructionLabel, 'Practice suggestion (not from a saved roadmap)')
})
