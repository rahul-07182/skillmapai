const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const { createHash } = require('node:crypto')
const { createCareerRecommendationsRouter } = require('../routes/careerRecommendations')
const skillRoles = require('../config/skillRoles')
const {
  buildAdviceContext,
  buildCareerAdviceEvidence,
  composeCareerAdvice,
  generateOllamaCareerAdvice,
  getDeterministicCareerFocus,
  getOllamaUrl,
} = require('../services/ollamaCareerAdvice')

const ownerToken = '2f22cda0-894c-46ad-a510-d8f211bc3710'
const sessionToken = 'a'.repeat(40)
const ownerHash = createHash('sha256').update(ownerToken).digest('hex')
const sessionHash = createHash('sha256').update(sessionToken).digest('hex')
const profile = {
  _id: 'student-private',
  targetRole: 'Frontend Developer',
  skills: ['JavaScript'],
}
const recommendations = {
  targetRole: 'Frontend Developer',
  activeRole: {
    selfReportedSkills: ['JavaScript'],
    assessedSkills: [],
    matchedSkills: ['JavaScript', 'HTML'],
    missingSkills: ['CSS'],
    assessmentOutcomes: [{ skill: 'React', passed: false, percentage: 60 }],
    completedSkills: ['HTML'],
    prioritizedLearningTasks: [{
      name: 'CSS',
      roadmapStatus: 'in_progress',
      priority: 'high',
      explanation: 'Your latest assessment was 60%, below the 80% pass mark. Review this skill before moving on.',
      blockedBy: [],
      savedRoadmapInstruction: null,
      beginnerTask: 'Add a centered content area, readable spacing, and a two-column card layout to your profile page. Add a media query at 600px that stacks the cards, then check the page at 390px and 1280px without horizontal scrolling.',
    }],
  },
  readiness: {
    coveragePercentage: 29,
    matchedSkillCount: 2,
    requiredSkillCount: 7,
  },
}

function ollamaResponse(content, extras = {}) {
  return new Response(JSON.stringify({
    message: { content: JSON.stringify({ focusSkill: content }), ...extras },
  }), { status: 200 })
}

function createStudentModel() {
  return {
    findOne(filter) {
      assert.deepEqual(filter, {
        sessionTokenHash: sessionHash,
        sessionExpiresAt: { $gt: filter.sessionExpiresAt.$gt },
      })
      return {
        select(fields) {
          assert.equal(fields, 'name email college degree graduationYear targetRole skills')
          return Promise.resolve(profile)
        },
      }
    },
  }
}

async function startApi(t, options = {}) {
  const app = express()
  app.use(express.json())
  app.use('/api/career-recommendations', createCareerRecommendationsRouter({
    StudentModel: createStudentModel(),
    databaseConnected: () => options.databaseConnected !== false,
    recommendationsService: options.recommendationsService || (async (...args) => {
      assert.equal(args[0], ownerHash)
      assert.equal(args[2].studentId, profile._id)
      assert.equal(args[2].profile, profile)
      return recommendations
    }),
    adviceService: options.adviceService || (async () => 'CSS'),
    AnalysisModel: {},
    AttemptModel: {},
    RoadmapModel: {},
  }))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  }))
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  return `http://127.0.0.1:${server.address().port}/api/career-recommendations/advice`
}

function authHeaders({ owner = ownerToken, session = sessionToken } = {}) {
  return {
    ...(owner ? { 'X-SkillMap-Owner': owner } : {}),
    ...(session ? { Cookie: `skillmap_session=${session}` } : {}),
  }
}

test('builds an evidence-only prompt context and deterministic fallback', () => {
  const context = buildAdviceContext(recommendations)
  assert.deepEqual(context, {
    targetRole: 'Frontend Developer',
    selfReportedSkills: ['JavaScript'],
    demonstratedSkills: {
      passingAssessments: [],
      completedWithEvidence: ['HTML'],
    },
    failedAssessments: ['React'],
    allowedFocusSkills: ['CSS'],
    focusCandidates: [{
      skill: 'CSS',
      priority: 'high',
      savedRoadmapStatus: 'in_progress',
      explanation: 'Your latest assessment was 60%, below the 80% pass mark. Review this skill before moving on.',
      blockedBy: [],
    }],
  })
  assert.equal(getDeterministicCareerFocus(recommendations), 'CSS')
  const advice = composeCareerAdvice(recommendations, 'CSS')
  assert.match(advice, /29% coverage/)
  assert.match(advice, /latest assessment was 60%/)
  assert.match(advice, /Practice suggestion \(not from a saved roadmap\): Add a centered content area/)
  assert.equal(buildCareerAdviceEvidence(recommendations).assessmentOutcomes[0].passed, false)
  assert.equal(getOllamaUrl(), 'http://localhost:11434/api/chat')
  assert.throws(() => getOllamaUrl('https://remote.example'), /unavailable or invalid/)
})

test('uses the configured local model, disables reasoning, and returns only an allowed focus skill', async () => {
  let capturedUrl
  let capturedOptions
  const focusSkill = await generateOllamaCareerAdvice(recommendations, {
    fetcher: async (url, options) => {
      capturedUrl = url
      capturedOptions = options
      return ollamaResponse('CSS', {
        thinking: 'private model reasoning that must not be returned',
      })
    },
  })

  assert.equal(focusSkill, 'CSS')
  assert.equal(capturedUrl, 'http://localhost:11434/api/chat')
  const request = JSON.parse(capturedOptions.body)
  assert.equal(request.model, 'qwen3:4b')
  assert.equal(request.think, false)
  assert.equal(request.stream, false)
  assert.equal(request.messages[1].content.includes('private'), false)
  assert.deepEqual(request.format.properties.focusSkill.enum, ['CSS'])
  assert.match(request.messages[0].content, /Do not generate advice/)
})

test('rejects malformed responses, invented skills, and model-generated claims', async () => {
  const invalidResponses = [
    new Response('{not-json', { status: 200 }),
    new Response(JSON.stringify({ message: { content: 'not JSON' } }), { status: 200 }),
    ollamaResponse('Node.js'),
    new Response(JSON.stringify({
      message: { content: JSON.stringify({ focusSkill: 'CSS', advice: 'Readiness is 99%.' }) },
    }), { status: 200 }),
    new Response(JSON.stringify({
      message: { content: JSON.stringify({ focusSkill: 'CSS; Your assessment was passed.' }) },
    }), { status: 200 }),
    new Response('x'.repeat(16 * 1024 + 1), { status: 200 }),
    new Response('provider detail', { status: 503 }),
  ]
  for (const response of invalidResponses) {
    await assert.rejects(
      generateOllamaCareerAdvice(recommendations, { fetcher: async () => response }),
      /unavailable or invalid/,
    )
  }
})

test('limits focus candidates to the target role and backend priorities', async () => {
  const dataRecommendations = {
    targetRole: 'Data Analyst',
    activeRole: {
      ...recommendations.activeRole,
      selfReportedSkills: ['SQL'],
      assessedSkills: ['SQL'],
      completedSkills: [],
      assessmentOutcomes: [{ skill: 'SQL', passed: true, percentage: 87 }],
      prioritizedLearningTasks: [
        { name: 'Statistics', priority: 'high', roadmapStatus: null },
        { name: 'Data Cleaning', priority: 'next', roadmapStatus: 'in_progress' },
        { name: 'Dashboards', priority: 'up_next', roadmapStatus: null },
        { name: 'JavaScript', priority: 'up_next', roadmapStatus: null },
      ],
    },
  }
  let requestBody
  const focusSkill = await generateOllamaCareerAdvice(dataRecommendations, {
    fetcher: async (_url, options) => {
      requestBody = JSON.parse(options.body)
      return ollamaResponse('Data Cleaning')
    },
  })

  assert.equal(focusSkill, 'Data Cleaning')
  assert.deepEqual(
    JSON.parse(requestBody.messages[1].content).allowedFocusSkills,
    ['Statistics', 'Data Cleaning', 'Dashboards'],
  )
  assert.equal(requestBody.messages[1].content.includes('JavaScript'), false)
})

test('composes advice exclusively from trusted role, readiness, assessment, and task data', () => {
  const modelSelectedFocus = 'CSS'
  const advice = composeCareerAdvice(recommendations, modelSelectedFocus)
  assert.match(advice, /Frontend Developer/)
  assert.match(advice, /2 of 7 required skills \(29% coverage\)/)
  assert.match(advice, /Your latest assessment was 60%, below the 80% pass mark/)
  assert.match(advice, /Practice suggestion \(not from a saved roadmap\): Add a centered content area/)
  assert.doesNotMatch(advice, /90%|passed every assessment|start Node\.js/)
  assert.equal(
    composeCareerAdvice(recommendations, 'Node.js'),
    composeCareerAdvice(recommendations, null),
  )
})

test('prefers a saved roadmap instruction and otherwise gives a skill-specific practice suggestion', () => {
  const javascriptAdvice = {
    ...recommendations,
    targetRole: 'Frontend Developer',
    activeRole: {
      ...recommendations.activeRole,
      prioritizedLearningTasks: [{
        name: 'JavaScript',
        priority: 'next',
        explanation: 'JavaScript is not yet represented by saved assessment or completion evidence.',
        savedRoadmapInstruction: null,
        beginnerTask: 'Add a submit event listener to a small form, validate its required fields, and display a helpful inline result.',
      }],
    },
  }
  const practiceSuggestion = composeCareerAdvice(javascriptAdvice, 'JavaScript')
  assert.match(practiceSuggestion, /JavaScript/)
  assert.match(practiceSuggestion, /Practice suggestion \(not from a saved roadmap\)/)
  assert.match(practiceSuggestion, /submit event listener/)
  assert.doesNotMatch(practiceSuggestion, /saved roadmap task/i)

  javascriptAdvice.activeRole.prioritizedLearningTasks[0].savedRoadmapInstruction =
    'Add validation for email and required fields to the saved contact-form task.'
  const savedTaskAdvice = composeCareerAdvice(javascriptAdvice, 'JavaScript')
  assert.match(savedTaskAdvice, /Saved roadmap task: Add validation for email/)
  assert.doesNotMatch(savedTaskAdvice, /Practice suggestion/)
})

test('never returns the stale generic sentence as an unsaved JavaScript practice suggestion', () => {
  const staleSentence = 'Add a button that validates a small form and displays a helpful result.'
  const javascriptRecommendations = {
    ...recommendations,
    activeRole: {
      ...recommendations.activeRole,
      prioritizedLearningTasks: [{
        name: 'JavaScript',
        priority: 'next',
        explanation: 'Build this skill with a focused exercise.',
        savedRoadmapInstruction: null,
        beginnerTask: staleSentence,
      }],
    },
  }

  const advice = composeCareerAdvice(javascriptRecommendations, 'JavaScript')
  const configuredTask = skillRoles['Frontend Developer'].find(
    ({ name }) => name === 'JavaScript',
  ).beginnerTask

  assert.ok(advice.includes(`Practice suggestion (not from a saved roadmap): ${configuredTask}`))
  assert.ok(!advice.includes(staleSentence))
})

test('composes the configured beginner task for every role-specific focus skill', () => {
  for (const [targetRole, skills] of Object.entries(skillRoles)) {
    for (const skill of skills) {
      const task = {
        name: skill.name,
        priority: 'next',
        explanation: 'Build this skill with the practice task below.',
        savedRoadmapInstruction: null,
        beginnerTask: 'Stale generic suggestion from cached analysis.',
      }
      const roleRecommendations = {
        ...recommendations,
        targetRole,
        activeRole: {
          ...recommendations.activeRole,
          prioritizedLearningTasks: [task],
        },
      }
      const advice = composeCareerAdvice(roleRecommendations, skill.name)

      assert.match(advice, new RegExp(`Next focus \\(next\\): ${skill.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
      assert.ok(advice.includes(`Practice suggestion (not from a saved roadmap): ${skill.beginnerTask}`))
      assert.ok(!advice.includes('Stale generic suggestion from cached analysis.'))
      assert.ok(skill.beginnerTask.length >= 80, `${targetRole} / ${skill.name} should have concrete steps and an outcome`)
    }
  }

  for (const targetRole of ['Frontend Developer', 'Backend Developer']) {
    const javascriptTask = skillRoles[targetRole].find(({ name }) => name === 'JavaScript').beginnerTask
    assert.match(javascriptTask, /submit event listener/i)
    assert.match(javascriptTask, /trim both values/i)
    assert.match(javascriptTask, /inline error/i)
    assert.match(javascriptTask, /success message/i)
    assert.match(javascriptTask, /empty, one-field, and both-fields cases/i)
  }
})

test('times out a stalled Ollama request without exposing provider details', async () => {
  let sawAbort = false
  const fetcher = (_url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => {
      sawAbort = true
      reject(new Error('private transport detail'))
    }, { once: true })
  })

  await assert.rejects(
    generateOllamaCareerAdvice(recommendations, { fetcher, timeoutMs: 10 }),
    (error) => error.message === 'Local AI advice is unavailable or invalid.',
  )
  assert.equal(sawAbort, true)
})

test('requires both owner key and authenticated profile, then scopes advice to that student', async (t) => {
  const url = await startApi(t)
  const missingOwner = await fetch(url, { headers: authHeaders({ owner: '' }) })
  assert.equal(missingOwner.status, 401)

  const missingSession = await fetch(url, { headers: authHeaders({ session: '' }) })
  assert.equal(missingSession.status, 401)

  const response = await fetch(`${url}?studentId=another-student`, { headers: authHeaders() })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    status: 'ok',
    data: {
      advice: 'For Frontend Developer, saved profile skills and evidence represent 2 of 7 required skills (29% coverage). Next focus (high): CSS. Your latest assessment was 60%, below the 80% pass mark. Review this skill before moving on. Practice suggestion (not from a saved roadmap): Add a centered content area, readable spacing, and a two-column card layout to your profile page. Add a media query at 600px that stacks the cards, then check the page at 390px and 1280px without horizontal scrolling.',
      source: 'ollama',
      focusSkill: 'CSS',
      evidence: {
        targetRole: 'Frontend Developer',
        readiness: {
          coveragePercentage: 29,
          matchedSkillCount: 2,
          requiredSkillCount: 7,
        },
        selfReportedSkills: ['JavaScript'],
        assessmentOutcomes: [{ skill: 'React', passed: false, percentage: 60 }],
        completedSkills: ['HTML'],
      },
    },
  })
})

test('uses deterministic fallback for provider failure while leaving student records read-only', async (t) => {
  let providerCalls = 0
  let serviceCalls = 0
  const url = await startApi(t, {
    recommendationsService: async (requestOwnerHash, AnalysisModel, options) => {
      serviceCalls += 1
      assert.equal(requestOwnerHash, ownerHash)
      assert.equal(options.studentId, profile._id)
      assert.equal(options.profile, profile)
      assert.equal(options.AttemptModel.create, undefined)
      assert.equal(options.RoadmapModel.updateOne, undefined)
      assert.equal(AnalysisModel.create, undefined)
      return recommendations
    },
    adviceService: async () => {
      providerCalls += 1
      throw new Error('private Ollama response detail')
    },
  })

  const response = await fetch(url, { headers: authHeaders() })
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.data.source, 'deterministic')
  assert.equal(body.data.focusSkill, 'CSS')
  assert.deepEqual(body, {
    status: 'ok',
    data: {
      advice: 'For Frontend Developer, saved profile skills and evidence represent 2 of 7 required skills (29% coverage). Next focus (high): CSS. Your latest assessment was 60%, below the 80% pass mark. Review this skill before moving on. Practice suggestion (not from a saved roadmap): Add a centered content area, readable spacing, and a two-column card layout to your profile page. Add a media query at 600px that stacks the cards, then check the page at 390px and 1280px without horizontal scrolling.',
      source: 'deterministic',
      focusSkill: 'CSS',
      evidence: {
        targetRole: 'Frontend Developer',
        readiness: {
          coveragePercentage: 29,
          matchedSkillCount: 2,
          requiredSkillCount: 7,
        },
        selfReportedSkills: ['JavaScript'],
        assessmentOutcomes: [{ skill: 'React', passed: false, percentage: 60 }],
        completedSkills: ['HTML'],
      },
    },
  })
  assert.equal(JSON.stringify(body).includes('private'), false)
  assert.equal(providerCalls, 1)
  assert.equal(serviceCalls, 1)
})

test('rejects an invalid service focus and returns deterministic backend advice', async (t) => {
  const url = await startApi(t, {
    adviceService: async () => 'Node.js; readiness is 100%',
  })
  const response = await fetch(url, { headers: authHeaders() })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.data.source, 'deterministic')
  assert.equal(body.data.focusSkill, 'CSS')
  assert.doesNotMatch(body.data.advice, /Node\.js|100%/)
})

test('returns database errors rather than disguising them as advice fallback', async (t) => {
  let adviceCalls = 0
  const url = await startApi(t, {
    recommendationsService: async () => {
      throw Object.assign(new Error('private database detail'), { name: 'MongoServerError' })
    },
    adviceService: async () => {
      adviceCalls += 1
      return 'This must not be returned.'
    },
  })

  const response = await fetch(url, { headers: authHeaders() })
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), {
    status: 'unavailable',
    message: 'Could not access your saved career data right now.',
  })
  assert.equal(adviceCalls, 0)
})

test('returns database unavailability before querying or calling Ollama', async (t) => {
  let serviceCalls = 0
  let adviceCalls = 0
  const url = await startApi(t, {
    databaseConnected: false,
    recommendationsService: async () => {
      serviceCalls += 1
      return recommendations
    },
    adviceService: async () => {
      adviceCalls += 1
      return 'Advice'
    },
  })
  const response = await fetch(url, { headers: authHeaders() })
  assert.equal(response.status, 503)
  assert.equal(serviceCalls, 0)
  assert.equal(adviceCalls, 0)
})
