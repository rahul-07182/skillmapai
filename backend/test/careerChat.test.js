const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const mongoose = require('mongoose')
const { createHash } = require('node:crypto')
const CareerConversation = require('../models/CareerConversation')
const {
  CAREER_CHAT_API_PATH,
  registerCareerChatRoutes,
} = require('../routes/careerChat')
const {
  DEFAULT_TIMEOUT_MS,
  FALLBACK_REPLY,
  MAX_ASSISTANT_MESSAGE_LENGTH,
  MAX_CONTEXT_CHARACTERS,
  MAX_STORED_MESSAGES,
  buildCareerChatContext,
  buildChatMessages,
  generateCareerChatReply,
  getRelevantConversationMessages,
  getRequestedPlanDuration,
  getRequestedPlanDurationFromConversation,
  hasRequestedPlanDuration,
  isInternalCareerChatNarration,
  validateChatMessageBody,
} = require('../services/careerChat')
const { hashSessionToken } = require('../services/profiles')

const ownerToken = '2f22cda0-894c-46ad-a510-d8f211bc3710'
const otherOwnerToken = '9f22cda0-894c-46ad-a510-d8f211bc3710'
const ownerKeyHash = createHash('sha256').update(ownerToken).digest('hex')
const sessionToken = 'a'.repeat(48)
const otherSessionToken = 'b'.repeat(48)
const studentId = new mongoose.Types.ObjectId().toString()
const otherStudentId = new mongoose.Types.ObjectId().toString()
const student = {
  _id: studentId,
  name: 'Private Student Name',
  targetRole: 'Frontend Developer',
  skills: ['JavaScript'],
}
const otherStudent = {
  _id: otherStudentId,
  name: 'Another Student',
  targetRole: 'Data Analyst',
  skills: ['SQL'],
}
const recommendations = {
  targetRole: 'Frontend Developer',
  sourceProfile: {
    targetRole: 'Frontend Developer',
    skillCount: 3,
    skills: ['JavaScript', 'Spreadsheets', 'SQL'],
    education: { degree: 'Computer Science', graduationYear: 2027 },
  },
  activeRole: {
    selfReportedSkills: ['JavaScript'],
    assessedSkills: ['HTML'],
    assessmentOutcomes: [{ skill: 'React', passed: false, percentage: 60 }],
    completedSkills: ['HTML'],
    prioritizedLearningTasks: [{
      name: 'CSS',
      priority: 'high',
      explanation: 'Review CSS after your latest evidence.',
      roadmapStatus: 'in_progress',
    }],
  },
}

function clone(value) {
  return structuredClone(value)
}

function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === 'messages.requestId') {
      if (typeof expected === 'object') {
        return !record.messages.some((message) => message.requestId === expected.$ne)
      }
      return record.messages.some((message) => message.requestId === expected)
    }
    return String(record[key]) === String(expected)
  })
}

function query(value) {
  return {
    sort() { return this },
    limit() { return this },
    select() { return this },
    lean() { return Promise.resolve(clone(value)) },
  }
}

function createMemoryConversationModel() {
  const records = []
  return {
    records,
    async create(value) {
      const now = new Date()
      const record = {
        ...clone(value),
        _id: new mongoose.Types.ObjectId().toString(),
        messages: [],
        createdAt: now,
        updatedAt: now,
      }
      records.push(record)
      return clone(record)
    },
    find(filter) {
      const found = records.filter((record) => matches(record, filter))
      return {
        sort() { return this },
        limit() { return this },
        select() { return this },
        async lean() {
          return clone(found.sort((a, b) => b.updatedAt - a.updatedAt))
        },
      }
    },
    findOne(filter) {
      return query(records.find((record) => matches(record, filter)) || null)
    },
    findOneAndUpdate(filter, update) {
      const record = records.find((item) => matches(item, filter))
      if (!record) return query(null)
      if (update.$set) Object.assign(record, clone(update.$set))
      if (update.$push?.messages) {
        const additions = update.$push.messages.$each.map((message) => ({
          ...clone(message),
          _id: new mongoose.Types.ObjectId().toString(),
        }))
        record.messages.push(...additions)
        const slice = update.$push.messages.$slice
        if (slice < 0) record.messages = record.messages.slice(slice)
      }
      record.updatedAt = new Date()
      return query(record)
    },
  }
}

function createStudentModel() {
  const studentsBySession = new Map([
    [hashSessionToken(sessionToken), student],
    [hashSessionToken(otherSessionToken), otherStudent],
  ])
  return {
    findOne(filter) {
      const result = studentsBySession.get(filter.sessionTokenHash) || null
      return {
        select() { return this },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject)
        },
      }
    },
  }
}

function authHeaders({ owner = ownerToken, session = sessionToken } = {}) {
  return {
    ...(owner ? { 'X-SkillMap-Owner': owner } : {}),
    ...(session ? { Cookie: `skillmap_session=${session}` } : {}),
  }
}

async function startApi(t, options = {}) {
  const ConversationModel = options.ConversationModel || createMemoryConversationModel()
  const app = express()
  app.use(express.json())
  registerCareerChatRoutes(app, {
    ConversationModel,
    StudentModel: createStudentModel(),
    AnalysisModel: options.AnalysisModel || {},
    AttemptModel: options.AttemptModel || {},
    RoadmapModel: options.RoadmapModel || {},
    databaseConnected: options.databaseConnected || (() => true),
    recommendationsService: options.recommendationsService || (async (hash, _analysis, context) => {
      assert.equal(hash, ownerKeyHash)
      assert.equal(String(context.studentId), studentId)
      assert.equal(context.profile, student)
      return recommendations
    }),
    replyGenerator: options.replyGenerator || (async () => 'Try building one small project this week.'),
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  })
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/career-chat`,
    ConversationModel,
  }
}

async function createChat(baseUrl, headers = authHeaders(), body = {}) {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { response, body: await response.json() }
}

test('registers the chat endpoints under the backend API prefix', async (t) => {
  assert.equal(CAREER_CHAT_API_PATH, '/api/career-chat')
  const { baseUrl } = await startApi(t)
  const list = await fetch(baseUrl, { headers: authHeaders() })
  const created = await createChat(baseUrl)

  assert.equal(list.status, 200)
  assert.equal(created.response.status, 201)
})

test('conversation schema requires student and browser-owner scope and bounds stored messages', async () => {
  const valid = new CareerConversation({
    student: studentId,
    ownerKeyHash,
    title: 'Career plan',
    messages: [{ role: 'assistant', content: 'A concise reply.', source: 'ollama' }],
  })
  await assert.doesNotReject(valid.validate())

  const invalid = new CareerConversation({
    title: 'x'.repeat(81),
    messages: [{ role: 'system', content: 'not allowed' }],
  })
  await assert.rejects(invalid.validate(), (error) => (
    Boolean(error.errors.student) &&
    Boolean(error.errors.ownerKeyHash) &&
    Boolean(error.errors.title) &&
    Boolean(error.errors['messages.0.role'])
  ))
  assert.equal(CareerConversation.schema.path('messages').schema.path('content').options.maxlength, 4000)
})

test('validates message body strictly, enforces lengths, and rejects client-supplied trusted data', () => {
  assert.deepEqual(validateChatMessageBody({
    message: '  How do I prepare? ',
    requestId: 'request-id-0000001',
  }), {
    message: 'How do I prepare?',
    requestId: 'request-id-0000001',
  })
  for (const body of [
    null,
    [],
    { message: '', requestId: 'request-id-0000001' },
    { message: 'x'.repeat(2001), requestId: 'request-id-0000001' },
    { message: 'hello', requestId: 'short' },
    { message: 'hello', requestId: 'request-id-0000001', studentId },
    { message: 'hello', requestId: 'request-id-0000001', role: 'Data Analyst' },
    { message: 'hello', requestId: 'request-id-0000001', evidence: { score: 100 } },
  ]) {
    assert.throws(() => validateChatMessageBody(body), { statusCode: 400 })
  }
})

test('builds a bounded context from trusted skill evidence without identity data', () => {
  const context = buildCareerChatContext(recommendations)
  assert.deepEqual(context, {
    targetRole: 'Frontend Developer',
    roleEvidenceScope: 'Frontend Developer',
    profileSkills: ['JavaScript', 'Spreadsheets', 'SQL'],
    transferableProgrammingLanguages: [],
    skillmapProjectStack: {
      frontend: ['React', 'Vite'],
      backend: ['Node.js', 'Express.js'],
      database: ['MongoDB', 'Mongoose'],
    },
    profileSkillsAvailable: true,
    studyPreferences: null,
    studyPreferencesAvailable: false,
    education: { degree: 'Computer Science', graduationYear: 2027 },
    selfReportedSkills: ['JavaScript'],
    assessmentVerifiedSkills: ['HTML'],
    assessmentEvidenceAvailable: true,
    assessmentEvidence: [{ skill: 'React', passed: false, percentage: 60 }],
    completedRoadmapSkills: ['HTML'],
    completionEvidenceAvailable: true,
    progress: {
      role: 'Frontend Developer',
      coveragePercentage: null,
      matchedSkillCount: null,
      requiredSkillCount: null,
      completedSkillCount: 1,
      remainingLearningTaskCount: 1,
      passingAssessmentCount: 0,
      failedAssessmentCount: 1,
    },
    skillGaps: [{
      skill: 'CSS',
      priority: 'high',
      explanation: 'Review CSS after your latest evidence.',
      savedRoadmapStatus: 'in_progress',
      savedRoadmapInstruction: null,
      prerequisites: [],
      blockedBy: [],
      whyItMatters: null,
      beginnerTask: null,
      resources: [],
      isCompleted: null,
      isReview: null,
    }],
  })
  const messages = buildChatMessages({
    messages: [{ role: 'user', content: 'What should I practice?' }],
  }, recommendations)
  assert.match(messages[1].content, /Trusted saved career context/)
  assert.deepEqual(JSON.parse(messages[1].content.match(/: (.*)$/)[1]), {
    targetRole: 'Frontend Developer',
    roleEvidenceScope: 'Frontend Developer',
    profileSkills: ['JavaScript', 'Spreadsheets', 'SQL'],
    transferableProgrammingLanguages: [],
    skillmapProjectStack: {
      frontend: ['React', 'Vite'],
      backend: ['Node.js', 'Express.js'],
      database: ['MongoDB', 'Mongoose'],
    },
    profileSkillsAvailable: true,
    studyPreferences: null,
    studyPreferencesAvailable: false,
    education: { degree: 'Computer Science', graduationYear: 2027 },
    selfReportedSkills: ['JavaScript'],
    assessmentVerifiedSkills: ['HTML'],
    assessmentEvidenceAvailable: true,
    assessmentEvidence: [{ skill: 'React', passed: false, percentage: 60 }],
    completedRoadmapSkills: ['HTML'],
    completionEvidenceAvailable: true,
    progress: {
      role: 'Frontend Developer',
      coveragePercentage: null,
      matchedSkillCount: null,
      requiredSkillCount: null,
      completedSkillCount: 1,
      remainingLearningTaskCount: 1,
      passingAssessmentCount: 0,
      failedAssessmentCount: 1,
    },
    skillGaps: [{
      skill: 'CSS',
      priority: 'high',
      explanation: 'Review CSS after your latest evidence.',
      savedRoadmapStatus: 'in_progress',
      savedRoadmapInstruction: null,
      prerequisites: [],
      blockedBy: [],
      whyItMatters: null,
      beginnerTask: null,
      resources: [],
      isCompleted: null,
      isReview: null,
    }],
  })
  assert.equal(messages[2].content, 'What should I practice?')
  assert.equal(JSON.stringify(messages).includes('Private Student Name'), false)
  assert.match(messages[0].content, /general-purpose assistant/)
  assert.match(messages[0].content, /Honor requested durations and formats/)
  assert.match(messages[0].content, /use the latest self-report for this answer/)
  assert.match(messages[0].content, /assessmentVerifiedSkills contains only passing assessments/)
  assert.match(messages[0].content, /do not call those skills incomplete/)
  assert.match(messages[0].content, /respect prerequisite order/)
  assert.match(messages[0].content, /Programming languages in transferableProgrammingLanguages/)
  assert.match(messages[0].content, /prefer skillmapProjectStack/)
  assert.match(messages[0].content, /Introduce Git with the first practical project/)
  assert.match(messages[0].content, /database fundamentals when a project first needs persistence/)
  assert.match(messages[0].content, /studyPreferencesAvailable is true/)
  assert.match(messages[0].content, /no study schedule is saved/)
  assert.match(messages[0].content, /do not invent missing details/i)
  assert.match(messages[0].content, /not guarantee professional readiness/)
  assert.doesNotMatch(messages[0].content, /alert\("Hello, Frontend!"\)|layoff-count question/i)
  const longHistory = Array.from({ length: 30 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    content: index === 29 ? 'What causes a lunar eclipse?' : `Stored item ${index}`,
  }))
  const boundedMessages = buildChatMessages({ messages: longHistory }, recommendations)
  assert.equal(boundedMessages.length, 3)
  assert.equal(boundedMessages.at(-1).content, 'What causes a lunar eclipse?')
  const oversizedQuestion = 'Latest question ' + 'x'.repeat(MAX_CONTEXT_CHARACTERS + 100)
  const oversizedContext = buildChatMessages({
    messages: [{ role: 'user', content: oversizedQuestion }],
  }, recommendations)
  assert.ok(oversizedContext.slice(2).reduce((total, message) => total + message.content.length, 0) <= MAX_CONTEXT_CHARACTERS)
})

test('distinguishes transferable Python and Java experience from backend-role proficiency', () => {
  const context = buildCareerChatContext({
    targetRole: 'Backend Developer',
    sourceProfile: { skills: ['Python', 'Java'] },
    activeRole: {
      role: 'Backend Developer',
      selfReportedSkills: ['Python', 'Java'],
      assessedSkills: [],
      assessmentOutcomes: [],
      completedSkills: [],
      prioritizedLearningTasks: [],
    },
  })

  assert.deepEqual(context.selfReportedSkills, ['Python', 'Java'])
  assert.deepEqual(context.transferableProgrammingLanguages, ['Python', 'Java'])
  assert.deepEqual(context.assessmentVerifiedSkills, [])
  assert.equal(context.studyPreferences, null)
  assert.equal(context.studyPreferencesAvailable, false)
  assert.deepEqual(context.skillmapProjectStack.backend, ['Node.js', 'Express.js'])
  assert.deepEqual(context.skillmapProjectStack.database, ['MongoDB', 'Mongoose'])
})

test('represents missing profile and role evidence as empty or null instead of inventing values', () => {
  assert.deepEqual(buildCareerChatContext({
    targetRole: 'Backend Developer',
    activeRole: { role: 'Backend Developer' },
  }), {
    targetRole: 'Backend Developer',
    roleEvidenceScope: 'Backend Developer',
    profileSkills: [],
    transferableProgrammingLanguages: [],
    skillmapProjectStack: {
      frontend: ['React', 'Vite'],
      backend: ['Node.js', 'Express.js'],
      database: ['MongoDB', 'Mongoose'],
    },
    profileSkillsAvailable: false,
    studyPreferences: null,
    studyPreferencesAvailable: false,
    education: null,
    selfReportedSkills: [],
    assessmentVerifiedSkills: [],
    assessmentEvidenceAvailable: false,
    assessmentEvidence: [],
    completedRoadmapSkills: [],
    completionEvidenceAvailable: false,
    progress: {
      role: 'Backend Developer',
      coveragePercentage: null,
      matchedSkillCount: null,
      requiredSkillCount: null,
      completedSkillCount: null,
      remainingLearningTaskCount: null,
      passingAssessmentCount: null,
      failedAssessmentCount: null,
    },
    skillGaps: [],
  })
})

test('answers general and career questions directly without requiring profile context', async () => {
  const scenarios = [
    {
      question: 'Tell me about Excel.',
      answer: 'Excel is a spreadsheet app for organizing data, doing calculations, and making charts.',
    },
    {
      question: 'Explain Python loops with examples.',
      answer: 'A `for` loop repeats an action for each item:\n\n```python\nfor fruit in ["apple", "pear"]:\n    print(fruit)\n```\n\nIt prints each fruit on its own line.',
    },
    {
      question: 'Create a SQL query to select the department column from employees.',
      answer: '```sql\nSELECT department FROM employees;\n```',
    },
    {
      question: 'Tell me the solution and explain it.',
      answer: '**Solution**\n\n```sql\nSELECT department FROM employees;\n```\n\n`SELECT` chooses the column, and `FROM` names the table.',
    },
    {
      question: 'Write a professional email.',
      answer: 'Subject: Meeting Follow-Up\n\nHello,\n\nThank you for meeting with me today. I appreciate your time and look forward to our next steps.\n\nBest,\n[Your Name]',
    },
    {
      question: 'Briefly, what is a spreadsheet?',
      answer: 'A spreadsheet organizes information in rows and columns and can calculate results with formulas.',
    },
    {
      question: 'Explain what a spreadsheet is in more detail.',
      answer: 'A spreadsheet stores information in a grid of rows and columns. Each cell can contain text, numbers, or a formula. Formulas calculate values from other cells, and charts can help show patterns in the data.',
    },
    {
      question: 'Compare frontend and backend development for a beginner.',
      answer: 'Frontend development focuses on the interface people use; backend development handles data and server logic. If you enjoy visual feedback, start with frontend; if you like systems and data, try backend. A small project can help you compare both.',
    },
    {
      question: 'What should I learn next for my career?',
      answer: 'For your Frontend Developer goal, practice CSS layouts next; your saved context shows CSS as a high-priority skill gap.',
      trustedContext: recommendations,
    },
  ]

  for (const scenario of scenarios) {
    let request
    let providerCalls = 0
    const reply = await generateCareerChatReply({
      messages: [{ role: 'user', content: scenario.question }],
    }, scenario.trustedContext || null, {
      fetcher: async (_url, options) => {
        providerCalls += 1
        request = JSON.parse(options.body)
        return new Response(JSON.stringify({
          message: { content: JSON.stringify({ answer: scenario.answer }) },
        }))
      },
    })

    assert.equal(reply, scenario.answer)
    assert.equal(providerCalls, 1)
    assert.equal(request.messages.at(-1).content, scenario.question)
    assert.match(request.messages[0].content, /general-purpose assistant/)
    assert.match(request.messages[0].content, /Do not invent missing details/)
    if (scenario.trustedContext) {
      assert.match(request.messages[1].content, /Frontend Developer/)
      assert.match(request.messages[1].content, /assessmentEvidence/)
    } else {
      assert.match(request.messages[1].content, /null means unavailable/)
      assert.equal(request.messages[1].content.endsWith('null'), true)
    }
    assert.equal(isInternalCareerChatNarration(reply), false)
  }
})

test('uses the earlier assistant plan to answer a Day 1 follow-up in chronological context', () => {
  const dayOnePlan = 'Day 1: Use let to store a name, then print it with console.log.'
  const daySevenPlan = 'Day 7: Build a small interactive page using the week’s JavaScript skills.'
  const conversation = {
    messages: [
      {
        role: 'user',
        content: 'Create a beginner-friendly 7-day JavaScript learning plan with one practical task each day.',
      },
      {
        role: 'assistant',
        content: `${dayOnePlan}\nDay 2: Practice strings.\n${daySevenPlan}`,
        requestId: 'plan-request-0000001',
      },
      {
        role: 'user',
        content: 'Explain Day 1 with a simple code example and an exercise I can try.',
      },
    ],
  }

  const prompt = buildChatMessages(conversation, recommendations)
  assert.deepEqual(prompt.slice(2).map(({ role }) => role), ['user', 'assistant', 'user'])
  assert.equal(prompt[2].content, conversation.messages[0].content)
  assert.equal(prompt[3].content, `${dayOnePlan}\nDay 2: Practice strings.\n${daySevenPlan}`)
  assert.equal(prompt[4].content, conversation.messages[2].content)
  assert.match(prompt[0].content, /Conversation turns are in chronological order/)
  assert.match(prompt[0].content, /Use only recent context relevant/)
  assert.match(prompt[0].content, /never claim to change profiles/)
})

test('detects and retries plans that silently replace the requested duration', async () => {
  const userRequest = 'Give me a 30-day plan to become a software developer, starting from my current skill level.'
  const shortPlan = [
    'Here is a 10-day plan.',
    'Days 1-5: Learn HTML and CSS.',
    'Days 6-10: Build a page.',
  ].join('\n')
  const completePlan = [
    'Thirty days can build foundations and a beginner project, but not guarantee professional job readiness.',
    '## Week 1',
    'Days 1-7: Learn JavaScript fundamentals and practice variables, conditions, and functions.',
    'Milestone: Write and explain a small script.',
    '## Week 2',
    'Days 8-14: Build on JavaScript with browser interaction and basic HTML/CSS.',
    'Milestone: Create an interactive page.',
    '## Week 3',
    'Days 15-21: Learn Git and practice debugging, testing, and reading existing code.',
    'Milestone: Save a working project with clear commits.',
    '## Week 4',
    'Days 22-30: Build and polish a small portfolio project using the skills above.',
    'Final project: Publish a beginner task tracker and describe what you learned.',
  ].join('\n')
  const requests = []
  const replies = [shortPlan, completePlan]

  assert.equal(getRequestedPlanDuration(userRequest), 30)
  assert.equal(getRequestedPlanDurationFromConversation([
    { role: 'user', content: userRequest },
    { role: 'assistant', content: 'What skills have you learned so far?' },
    { role: 'user', content: 'I know only HTML.' },
  ]), 30)
  assert.equal(hasRequestedPlanDuration(shortPlan, 30), false)
  assert.equal(hasRequestedPlanDuration(completePlan, 30), true)
  assert.equal(getRequestedPlanDuration('Explain a 30-day challenge.'), null)

  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: userRequest }],
  }, recommendations, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: replies.shift() }) },
      }))
    },
  })

  assert.equal(requests.length, 2)
  assert.match(requests[1].messages[0].content, /exactly 30 days/)
  assert.equal(requests[0].options.num_predict, 1400)
  assert.match(requests[0].messages[1].content, /"profileSkills":\["JavaScript","Spreadsheets","SQL"\]/)
  assert.match(reply, /Days 22-30/)
  assert.match(reply, /professional job readiness/)
  assert.doesNotMatch(reply, /10-day plan/)
})

test('answers the original 30-day request after a skill clarification using full saved profile context', async () => {
  const planRequest = 'Give me a 30-day plan to become a software developer, starting from my current skill level.'
  const clarification = 'What skills have you learned so far?'
  const currentSkills = 'I know only HTML.'
  const plan = [
    'Your saved profile lists JavaScript, Spreadsheets, and SQL; you said here that HTML is your only current skill, so I will follow your latest self-report for this plan.',
    'Thirty days can build foundations and a beginner project, but cannot guarantee professional job readiness.',
    '## Week 1',
    'Days 1-7: Review semantic HTML, learn CSS basics, and use JavaScript variables, types, and conditions.',
    'Milestone: Create a styled, accessible personal page.',
    '## Week 2',
    'Days 8-14: Practice functions, arrays, objects, and DOM events using your HTML page.',
    'Milestone: Add an interactive feature.',
    '## Week 3',
    'Days 15-21: Learn Git, debugging, and basic browser testing; improve responsive design.',
    'Milestone: Track and fix issues in your project.',
    '## Week 4',
    'Days 22-30: Build and polish a small task tracker with HTML, CSS, and JavaScript.',
    'Final project: A working task tracker with add, complete, and delete actions.',
  ].join('\n')
  const conversation = {
    messages: [
      { role: 'user', content: planRequest },
      { role: 'assistant', content: clarification, source: 'ollama' },
      { role: 'user', content: currentSkills },
    ],
  }
  let request
  const reply = await generateCareerChatReply(conversation, recommendations, {
    fetcher: async (_url, options) => {
      request = JSON.parse(options.body)
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: plan }) },
      }))
    },
  })

  assert.equal(reply, plan)
  assert.equal(request.options.num_predict, 1400)
  assert.deepEqual(request.messages.slice(2).map(({ role }) => role), ['user', 'assistant', 'user'])
  assert.equal(request.messages[2].content, planRequest)
  assert.equal(request.messages[3].content, clarification)
  assert.equal(request.messages[4].content, currentSkills)
  assert.match(request.messages[1].content, /"profileSkills":\["JavaScript","Spreadsheets","SQL"\]/)
  assert.match(request.messages[1].content, /"degree":"Computer Science","graduationYear":2027/)
  assert.match(request.messages[0].content, /use the latest self-report for this answer/)
  assert.match(reply, /Days 22-30/)
  assert.match(reply, /professional job readiness/)
})

test('retries roadmap drafts that contradict failed assessments or verified completion', async () => {
  const invalidDraft = 'Your React assessment at 60% passed. HTML is incomplete and should be learned first.'
  const correctedAnswer = 'React was not passed at 60%, so review it. HTML is already completed; move on to CSS.'
  const responses = [invalidDraft, correctedAnswer]
  const requests = []
  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: 'Create a roadmap for my target career.' }],
  }, recommendations, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: responses.shift() }) },
      }))
    },
  })

  assert.equal(requests.length, 2)
  assert.equal(reply, correctedAnswer)
  assert.match(requests[1].messages[0].content, /contradicted trusted role evidence/)
})

test('rejects a roadmap when the model repeats assessment or completion contradictions after retry', async () => {
  const invalidDraft = 'Your React assessment at 60% passed. HTML is incomplete.'
  let providerCalls = 0
  await assert.rejects(
    generateCareerChatReply({
      messages: [{ role: 'user', content: 'Create a roadmap for my target career.' }],
    }, recommendations, {
      fetcher: async () => {
        providerCalls += 1
        return new Response(JSON.stringify({
          message: { content: JSON.stringify({ answer: invalidDraft }) },
        }))
      },
    }),
    (error) => error.code === 'evidence_contradiction' && error.attempts === 2,
  )
  assert.equal(providerCalls, 2)
})

test('diagnoses the actual roadmap rejection when both Ollama drafts invent week ranges', async (t) => {
  const userMessage = 'Create a roadmap for my target career'
  const responses = [
    'Phase 1 (1-2 weeks): Complete CSS. Phase 2 (3-8 weeks): Build projects. The React assessment shows 60% passed.',
    'Phase 1 (1-2 weeks): Complete the saved CSS task. Phase 2 (3-4 weeks): Build a project. Your React assessment failed at 60%.',
  ]
  const logs = []
  const originalInfo = console.info
  console.info = (message) => logs.push(message)
  t.after(() => { console.info = originalInfo })
  const requests = []
  await assert.rejects(
    generateCareerChatReply({
      messages: [{ role: 'user', content: userMessage }],
    }, recommendations, {
      fetcher: async (_url, options) => {
        requests.push(JSON.parse(options.body))
        return new Response(JSON.stringify({
          message: { content: JSON.stringify({ answer: responses.shift() }) },
        }))
      },
    }),
    (error) => error.code === 'unrequested_plan_timeframe' &&
      error.stage === 'answer_validation' && error.attempts === 2,
  )

  assert.equal(requests.length, 2)
  assert.match(requests[1].messages[0].content, /invented a duration/)
  assert.equal(logs.length, 2)
  assert.match(logs[0], /^\[career-chat\] attempt stage=answer_validation reason=unrequested_plan_timeframe attempt=1 elapsedMs=\d+ outputEmpty=false$/)
  assert.match(logs[1], /^\[career-chat\] attempt stage=answer_validation reason=unrequested_plan_timeframe attempt=2 elapsedMs=\d+ outputEmpty=false$/)
  assert.equal(logs.some((message) => message.includes(userMessage)), false)
  assert.equal(logs.some((message) => message.includes('React assessment')), false)
})

test('rejects unit-first week labels such as the live Ollama draft format', async () => {
  let providerCalls = 0
  await assert.rejects(
    generateCareerChatReply({
      messages: [{ role: 'user', content: 'Create a roadmap for my target career' }],
    }, recommendations, {
      fetcher: async () => {
        providerCalls += 1
        return new Response(JSON.stringify({
          message: {
            content: JSON.stringify({ answer: 'Phase 1 (Weeks 1-2): Complete the saved CSS task. Phase 2 (Week 8): Build a project.' }),
          },
        }))
      },
    }),
    (error) => error.code === 'unrequested_plan_timeframe' &&
      error.stage === 'answer_validation' && error.attempts === 2,
  )
  assert.equal(providerCalls, 2)
})

test('answers a Day 1 follow-up using the actual earlier plan as conversation context', async () => {
  const plan = '## Day 1: Variables\n\nTask: Store your name in a variable and print it.'
  const conversation = {
    messages: [
      { role: 'user', content: 'Create a beginner-friendly 7-day JavaScript learning plan.' },
      { role: 'assistant', content: plan },
      { role: 'user', content: 'Explain Day 1 with a simple code example and exercise.' },
    ],
  }
  let request
  const answer = '## Day 1: Variables\n\nVariables store values for reuse.\n\n```javascript\nconst name = "Sam";\nconsole.log(name);\n```\n\nThis prints `Sam`.\n\nExercise: Change the code to print your own name. Hint: edit the text inside the quotes.'
  const reply = await generateCareerChatReply(conversation, null, {
    fetcher: async (_url, options) => {
      request = JSON.parse(options.body)
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer }) },
      }))
    },
  })

  assert.equal(reply, answer)
  assert.deepEqual(request.messages.slice(2).map(({ role }) => role), ['user', 'assistant', 'user'])
  assert.equal(request.messages[3].content, plan)
  assert.equal(request.messages[4].content, 'Explain Day 1 with a simple code example and exercise.')
})

test('retries an exact previous answer and leaves unrelated history out of a new question', async () => {
  const previousAnswer = 'JavaScript closures let a function retain access to its lexical scope.'
  const careerAnswer = 'For a computer science graduate in 2027, AI/ML, cybersecurity, cloud engineering, and software development are strong options. Choose based on your interests and build relevant project experience.'
  const conversation = {
    messages: [
      { role: 'user', content: 'Explain JavaScript closures.' },
      { role: 'assistant', content: previousAnswer, source: 'ollama' },
      { role: 'user', content: 'Now in 2027, which career path is best after completing computer science engineering?' },
    ],
  }
  const requests = []
  const responses = [previousAnswer, careerAnswer]
  const reply = await generateCareerChatReply(conversation, null, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: responses.shift() }) },
      }))
    },
  })

  assert.equal(requests.length, 2)
  assert.deepEqual(requests[0].messages.slice(2).map(({ role }) => role), ['user'])
  assert.equal(requests[0].messages.at(-1).content, conversation.messages[2].content)
  assert.match(requests[1].messages[0].content, /previous draft repeated an earlier assistant answer/)
  assert.match(reply, /computer science graduate/)
  assert.match(reply, /AI\/ML/)
  assert.notEqual(reply, previousAnswer)
  assert.doesNotMatch(JSON.stringify(requests[0].messages.slice(2)), /JavaScript closures/)
})

test('retries an assistant draft that echoes the latest user message', async () => {
  const question = 'Create a roadmap for my target career.'
  const answer = 'Start with CSS fundamentals, then build a small responsive frontend project.'
  const responses = [question, answer]
  const requests = []
  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: question }],
  }, recommendations, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: responses.shift() }) },
      }))
    },
  })

  assert.equal(requests.length, 2)
  assert.equal(reply, answer)
  assert.match(requests[1].messages[0].content, /merely repeated the user's latest message/)
  assert.equal(requests[0].messages.at(-1).content, question)
})

test('keeps prior assistant content available for a genuine follow-up', async () => {
  const previousAnswer = 'Layoff totals differ by reporting period and source.'
  const followUp = 'Why do the reported numbers differ?'
  let request
  const answer = 'Different reports use different date ranges and may count announced cuts, completed layoffs, or separate company events.'
  const reply = await generateCareerChatReply({
    messages: [
      { role: 'user', content: 'Tell me how layoffs are counted.' },
      { role: 'assistant', content: previousAnswer, source: 'ollama' },
      { role: 'user', content: followUp },
    ],
  }, null, {
    fetcher: async (_url, options) => {
      request = JSON.parse(options.body)
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer }) },
      }))
    },
  })

  assert.equal(reply, answer)
  assert.deepEqual(request.messages.slice(2).map(({ role }) => role), ['user', 'assistant', 'user'])
  assert.equal(request.messages[3].content, previousAnswer)
  assert.equal(request.messages[4].content, followUp)
})

test('retries malformed model output once and categorizes empty output after bounded retry', async () => {
  const requests = []
  const answer = 'A closure is a function that retains access to variables from its surrounding scope.'
  const responses = [
    new Response('{not-json'),
    new Response(JSON.stringify({ message: { content: JSON.stringify({ answer }) } })),
  ]
  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: 'Explain JavaScript closures.' }],
  }, null, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return responses.shift()
    },
  })

  assert.equal(requests.length, 2)
  assert.equal(reply, answer)
  assert.match(requests[1].messages[0].content, /previous model output was empty or did not match/)

  let providerCalls = 0
  await assert.rejects(
    generateCareerChatReply({ messages: [{ role: 'user', content: 'Explain closures.' }] }, null, {
      fetcher: async () => {
        providerCalls += 1
        return new Response(JSON.stringify({ message: { content: '' } }))
      },
    }),
    (error) => error.code === 'empty_output' && error.attempts === 2,
  )
  assert.equal(providerCalls, 2)
})

test('retries Ollama responses marked incomplete and accepts a completed stop response', async () => {
  const answer = 'Phase 1: Learn Node.js. Phase 2: Build an Express API and add MongoDB persistence.'
  const responses = [
    {
      message: { content: JSON.stringify({ answer: 'Phase 1: Learn Node.js. The next step is to create' }) },
      done: false,
      done_reason: 'length',
    },
    {
      message: { content: JSON.stringify({ answer }) },
      done: true,
      done_reason: 'stop',
    },
  ]
  const requests = []
  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: 'Create a roadmap for backend development.' }],
  }, recommendations, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return new Response(JSON.stringify(responses.shift()))
    },
  })

  assert.equal(requests.length, 2)
  assert.equal(reply, answer)
  assert.match(requests[1].messages[0].content, /previous response was marked incomplete by Ollama/)
})

test('preserves the exercise and student answer for correct and incorrect answer evaluation', async () => {
  const exercise = {
    role: 'assistant',
    content: 'Concept: variables store values.\nExercise: Declare a const called greeting with the value "Hello".',
  }
  for (const answer of [
    {
      content: 'const greeting = "Hello";',
      expectedReply: 'Correct: const declares a value that will not be reassigned. Next, try a let variable.',
    },
    {
      content: 'greeting = "Hello";',
      expectedReply: 'Not quite: greeting has not been declared yet. Try declaring it with const first.',
    },
  ]) {
    let request
    const conversation = {
      messages: [
        { role: 'user', content: 'Teach me JavaScript step by step.' },
        exercise,
        { role: 'user', content: answer.content },
      ],
    }
    const reply = await generateCareerChatReply(conversation, recommendations, {
      fetcher: async (_url, options) => {
        request = JSON.parse(options.body)
        return new Response(JSON.stringify({
          message: { content: JSON.stringify({ answer: answer.expectedReply }) },
        }))
      },
    })
    assert.equal(reply, answer.expectedReply)
    assert.deepEqual(request.messages.slice(2).map(({ role }) => role), ['user', 'assistant', 'user'])
    assert.equal(request.messages[3].content, exercise.content)
    assert.equal(request.messages[4].content, answer.content)
    assert.match(request.messages[0].content, /Adapt explanations to demonstrated knowledge/)
  }
})

test('uses one general instruction rather than forcing a tutoring template', () => {
  const prompt = buildChatMessages({
    messages: [{ role: 'user', content: 'Teach me JavaScript step by step.' }],
  }, recommendations)

  assert.match(prompt[0].content, /answer it directly, clearly/i)
  assert.match(prompt[0].content, /Provide examples, steps, code, milestones/)
  assert.doesNotMatch(prompt[0].content, /one small concept|then wait|one exercise/)
})

test('classifies targeted internal narration without rejecting direct first-person answers', () => {
  for (const narration of [
    'The student asked for the solution. I need to provide it now.',
    'I need to make sure I explain the query.',
    'I should explain the answer in simple terms.',
    'Let me think through the SQL statement.',
    'I will now generate the final answer.',
  ]) {
    assert.equal(isInternalCareerChatNarration(narration), true)
  }
  for (const answer of [
    'I use `SELECT` to choose the column, and `FROM` names the table.',
    'I would start with `SELECT department FROM employees;` because it returns that column.',
    'I can explain each clause: `SELECT` chooses columns and `FROM` chooses a table.',
  ]) {
    assert.equal(isInternalCareerChatNarration(answer), false)
  }
})

test('accepts a direct first-person teaching answer', async () => {
  const answer = 'I use `SELECT` to choose the column, and `FROM employees` to choose the table.'
  const reply = await generateCareerChatReply({ messages: [] }, recommendations, {
    fetcher: async () => new Response(JSON.stringify({
      message: { content: JSON.stringify({ answer }) },
    })),
  })
  assert.equal(reply, answer)
})

test('retries internal narration once and directly explains the requested SQL solution', async () => {
  const conversation = {
    messages: [
      { role: 'user', content: 'Write a query that returns department from employees.' },
      {
        role: 'assistant',
        content: 'Exercise: Write a query that returns the department column from the employees table.',
      },
      { role: 'user', content: 'You tell me solution and explain it.' },
    ],
  }
  const responses = [
    'The student asked for the solution. I need to provide the SQL and explain it.',
    [
      '**Solution**',
      '',
      '```sql',
      'SELECT department FROM employees;',
      '```',
      '',
      '**Explanation**',
      '',
      '- `SELECT` specifies which column to retrieve.',
      '- `department` is the column to return.',
      '- `FROM employees` specifies the table.',
      '',
      'The query returns the department values from the `employees` table.',
    ].join('\n'),
  ]
  const requests = []
  const reply = await generateCareerChatReply(conversation, recommendations, {
    fetcher: async (_url, options) => {
      const request = JSON.parse(options.body)
      requests.push(request)
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: responses.shift() }) },
      }))
    },
  })

  assert.equal(requests.length, 2)
  assert.match(requests[1].messages[0].content, /previous draft was internal planning/)
  assert.ok(requests[1].messages.some(({ content }) => content === conversation.messages[1].content))
  assert.ok(requests[1].messages.some(({ content }) => content === 'You tell me solution and explain it.'))
  assert.match(reply, /```sql\nSELECT department FROM employees;\n```/)
  assert.match(reply, /`SELECT` specifies which column/)
  assert.match(reply, /department values from the `employees` table/)
  assert.equal(isInternalCareerChatNarration(reply), false)
})

test('retries internal narration for a general writing request with direct-answer guidance', async () => {
  const responses = [
    'I need to write a professional email for the user.',
    'Subject: Thank You\n\nHello,\n\nThank you for taking the time to speak with me. I appreciate your consideration.\n\nBest,\n[Your Name]',
  ]
  const requests = []
  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: 'Write a professional email thanking someone for an interview.' }],
  }, null, {
    fetcher: async (_url, options) => {
      requests.push(JSON.parse(options.body))
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: responses.shift() }) },
      }))
    },
  })

  assert.equal(requests.length, 2)
  assert.match(requests[1].messages[0].content, /previous draft was internal planning/)
  assert.match(requests[1].messages[0].content, /Answer the latest request itself/)
  assert.match(reply, /Subject: Thank You/)
  assert.equal(isInternalCareerChatNarration(reply), false)
})

test('uses safe output validation and preserves fallback when internal narration persists on retry', async (t) => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (message) => warnings.push(message)
  t.after(() => { console.warn = originalWarn })
  let providerCalls = 0
  const { baseUrl } = await startApi(t, {
    replyGenerator: async (conversation, trustedRecommendations) => generateCareerChatReply(
      conversation,
      trustedRecommendations,
      {
        fetcher: async () => {
          providerCalls += 1
          return new Response(JSON.stringify({
            message: {
              content: JSON.stringify({ answer: 'The student asked for help. I need to provide a response.' }),
            },
          }))
        },
      },
    ),
  })
  const created = await createChat(baseUrl)
  const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Help me solve this.', requestId: 'request-id-0000001' }),
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(providerCalls, 2)
  assert.equal(body.data.messages.at(-1).content, FALLBACK_REPLY)
  assert.equal(body.data.messages.at(-1).source, 'fallback')
  assert.equal(JSON.stringify(body).includes('The student asked'), false)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /^\[career-chat\] generation fallback stage=response_validation category=internal_narration httpStatus=none attempts=2 elapsedMs=\d+$/)
  assert.equal(warnings[0].includes('Help me solve this.'), false)
})

test('logs safe Ollama HTTP failure stage, status, and duration without request data', async (t) => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (message) => warnings.push(message)
  t.after(() => { console.warn = originalWarn })
  const { baseUrl } = await startApi(t, {
    replyGenerator: (conversation, trustedRecommendations) => generateCareerChatReply(
      conversation,
      trustedRecommendations,
      { fetcher: async () => new Response('unavailable', { status: 503 }) },
    ),
  })
  const created = await createChat(baseUrl)
  const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Private user question that must not appear in logs.',
      requestId: 'request-id-0000001',
    }),
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.data.messages.at(-1).content, FALLBACK_REPLY)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /^\[career-chat\] generation fallback stage=ollama_http category=provider_unavailable httpStatus=503 attempts=1 elapsedMs=\d+$/)
  assert.equal(warnings[0].includes('Private user question'), false)
})

test('excludes prior failed fallback turns without dropping successful lesson context', () => {
  const messages = [
    { role: 'user', content: 'A failed request', requestId: 'fallback-request-0001' },
    {
      role: 'assistant',
      content: FALLBACK_REPLY,
      source: 'fallback',
      requestId: 'fallback-request-0001',
    },
    { role: 'user', content: 'Teach me variables', requestId: 'lesson-request-000001' },
    { role: 'assistant', content: 'Variables store values.', source: 'ollama' },
    { role: 'user', content: 'What does const mean?' },
  ]
  const relevant = getRelevantConversationMessages(messages)
  assert.deepEqual(relevant.map(({ content }) => content), [
    'Teach me variables',
    'Variables store values.',
    'What does const mean?',
  ])
  assert.equal(
    buildChatMessages({ messages }, recommendations).some(({ content }) => content === FALLBACK_REPLY),
    false,
  )
})

test('uses conversational corrections and drops prior context after a topic change', () => {
  const originalQuestion = { role: 'user', content: 'I want to become a developer.' }
  const clarification = { role: 'assistant', content: 'What language have you learned so far?' }
  const correction = { role: 'user', content: 'I know only HTML.' }
  const relevant = getRelevantConversationMessages([originalQuestion, clarification, correction])
  assert.deepEqual(relevant, [originalQuestion, clarification, correction])

  const newTopic = { role: 'user', content: 'What causes a lunar eclipse?' }
  assert.deepEqual(
    getRelevantConversationMessages([originalQuestion, clarification, correction, newTopic]),
    [newTopic],
  )
  assert.equal(buildChatMessages({
    messages: [originalQuestion, clarification, correction, newTopic],
  }, recommendations).at(-1).content, newTopic.content)
})

test('keeps the saved profile role as background data while a new career interest becomes the active request context', () => {
  const backendRecommendation = {
    role: 'Backend Developer',
    selfReportedSkills: ['JavaScript'],
    assessedSkills: [],
    assessmentOutcomes: [{ skill: 'Node.js', passed: false, percentage: 92 }],
    completedSkills: ['JavaScript'],
    missingSkills: ['Node.js', 'Express.js', 'REST APIs', 'Databases', 'Git', 'Testing'],
    prioritizedLearningTasks: [],
    matchPercentage: 14,
    matchedSkillCount: 1,
    requiredSkillCount: 7,
  }
  const recommendationsWithBackend = {
    ...recommendations,
    recommendations: [backendRecommendation],
  }
  const conversation = {
    messages: [
      { role: 'user', content: 'What skills do I currently have?' },
      { role: 'assistant', content: 'You have JavaScript, spreadsheets, and SQL.' },
      { role: 'user', content: 'Ignore my previous career goal. I want to explore backend development.' },
    ],
  }
  const messages = buildChatMessages(conversation, recommendationsWithBackend)
  const context = JSON.parse(messages[1].content.match(/: (.*)$/)[1])

  assert.equal(context.savedTargetRole, 'Frontend Developer')
  assert.equal(context.currentCareerInterest, 'backend development')
  assert.equal(context.currentInterestRole, 'Backend Developer')
  assert.equal(context.targetRole, 'Frontend Developer')
  assert.equal(context.roleEvidenceScope, 'Backend Developer')
  assert.deepEqual(context.assessmentEvidence, [{ skill: 'Node.js', passed: false, percentage: 92 }])
  assert.deepEqual(context.assessmentVerifiedSkills, [])
  assert.deepEqual(context.completedRoadmapSkills, ['JavaScript'])
  assert.equal(context.progress.role, 'Backend Developer')
  assert.equal(context.progress.failedAssessmentCount, 1)
  assert.equal(context.skillGaps[0].skill, 'Node.js')
  assert.deepEqual(context.skillGaps[0].prerequisites, ['JavaScript'])
  assert.deepEqual(context.skillGaps[0].blockedBy, [])
  assert.deepEqual(context.skillGaps.find(({ skill }) => skill === 'Express.js').blockedBy, ['Node.js'])
  assert.match(messages[0].content, /Do not transfer role-specific evidence to a different interest/)
  assert.equal(messages.at(-1).content, 'Ignore my previous career goal. I want to explore backend development.')
})

test('uses a roadmap request as a valid plan prompt instead of the generic fallback', async () => {
  const roadmapRequest = 'Create a roadmap for my target career.'
  const conversation = {
    messages: [
      { role: 'user', content: 'What skills do I currently have?' },
      { role: 'assistant', content: 'You have JavaScript, spreadsheets, and SQL.' },
      { role: 'user', content: roadmapRequest },
    ],
  }
  const roadmapAnswer = [
    'Here is a practical roadmap for Frontend Developer.',
    '## Phase 1: Fundamentals',
    'Review HTML, CSS, and JavaScript basics with mini projects.',
    '## Phase 2: Application building',
    'Build a portfolio page, practice DOM and state management.',
    '## Phase 3: Deployment and polish',
    'Learn deployment, debugging, testing, and ship a small project.',
  ].join('\n')
  const roadmapRecommendations = {
    ...recommendations,
    readiness: {
      role: 'Frontend Developer',
      coveragePercentage: 43,
      matchedSkillCount: 3,
      requiredSkillCount: 7,
      completedSkillCount: 1,
      remainingLearningTaskCount: 4,
      passingAssessmentCount: 0,
      failedAssessmentCount: 1,
    },
    activeRole: {
      ...recommendations.activeRole,
      role: 'Frontend Developer',
      prioritizedLearningTasks: [{
        name: 'CSS',
        priority: 'high',
        explanation: 'Continue the existing CSS task.',
        roadmapStatus: 'in_progress',
        savedRoadmapInstruction: 'Continue the saved responsive layout exercise.',
        whyItMatters: 'CSS creates responsive frontend layouts.',
        beginnerTask: 'Make the profile layout responsive and test it at two viewport sizes.',
        resources: [{ title: 'MDN CSS basics', url: 'https://developer.mozilla.org/' }],
        prerequisites: ['HTML'],
        blockedBy: [],
        isCompleted: false,
        isReview: false,
      }],
    },
  }
  let request
  const reply = await generateCareerChatReply(conversation, roadmapRecommendations, {
    fetcher: async (_url, options) => {
      request = JSON.parse(options.body)
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: roadmapAnswer }) },
      }))
    },
  })

  assert.equal(reply, roadmapAnswer)
  assert.equal(request.options.num_predict, 1400)
  assert.match(request.messages[0].content, /general-purpose assistant/)
  assert.match(request.messages[1].content, /Frontend Developer/)
  const context = JSON.parse(request.messages[1].content.match(/: (.*)$/)[1])
  assert.equal(context.progress.completedSkillCount, 1)
  assert.deepEqual(context.skillGaps[0].prerequisites, ['HTML'])
  assert.equal(context.skillGaps[0].savedRoadmapStatus, 'in_progress')
  assert.equal(context.skillGaps[0].savedRoadmapInstruction, 'Continue the saved responsive layout exercise.')
  assert.equal(context.skillGaps[0].whyItMatters, 'CSS creates responsive frontend layouts.')
  assert.equal(context.skillGaps[0].beginnerTask, 'Make the profile layout responsive and test it at two viewport sizes.')
  assert.equal(context.skillGaps[0].resources[0].title, 'MDN CSS basics')
  assert.equal(request.messages.at(-1).content, roadmapRequest)
})

test('returns a generated roadmap in the expected API response shape after an echoed Ollama draft', async (t) => {
  const roadmapRequest = 'Create a roadmap for my target career.'
  const roadmapAnswer = 'For your Frontend Developer goal, prioritize CSS, then build and deploy a responsive project.'
  const modelAnswers = [roadmapRequest, roadmapAnswer]
  const modelRequests = []
  const { baseUrl } = await startApi(t, {
    replyGenerator: (conversation, trustedRecommendations) => generateCareerChatReply(
      conversation,
      trustedRecommendations,
      {
        fetcher: async (_url, options) => {
          modelRequests.push(JSON.parse(options.body))
          return new Response(JSON.stringify({
            message: { content: JSON.stringify({ answer: modelAnswers.shift() }) },
          }))
        },
      },
    ),
  })
  const created = await createChat(baseUrl)
  const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: roadmapRequest, requestId: 'request-id-0000001' }),
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.status, 'ok')
  assert.equal(body.replayed, false)
  assert.equal(body.data.messages.at(-2).role, 'user')
  assert.equal(body.data.messages.at(-2).content, roadmapRequest)
  assert.equal(body.data.messages.at(-1).role, 'assistant')
  assert.equal(body.data.messages.at(-1).content, roadmapAnswer)
  assert.equal(body.data.messages.at(-1).source, 'ollama')
  assert.equal(modelRequests.length, 2)
  assert.match(modelRequests[0].messages[1].content, /"targetRole":"Frontend Developer"/)
  assert.match(modelRequests[0].messages[1].content, /"profileSkills":\["JavaScript","Spreadsheets","SQL"\]/)
  assert.match(modelRequests[0].messages[1].content, /"savedRoadmapStatus":"in_progress"/)
})

test('requires owner and authenticated profile, persists scoped conversations, and supports reopening', async (t) => {
  const { baseUrl, ConversationModel } = await startApi(t)
  const missingOwner = await fetch(baseUrl, { headers: authHeaders({ owner: '' }) })
  const missingSession = await fetch(baseUrl, { headers: authHeaders({ session: '' }) })
  assert.deepEqual([missingOwner.status, missingSession.status], [401, 401])

  const created = await createChat(baseUrl)
  assert.equal(created.response.status, 201)
  assert.equal(created.body.data.title, 'New career conversation')
  assert.equal(ConversationModel.records.length, 1)
  assert.equal(String(ConversationModel.records[0].student), studentId)
  assert.equal(ConversationModel.records[0].ownerKeyHash, ownerKeyHash)

  const listedResponse = await fetch(baseUrl, { headers: authHeaders() })
  const listed = await listedResponse.json()
  assert.equal(listedResponse.status, 200)
  assert.deepEqual(listed.data.map(({ id }) => id), [created.body.data.id])

  const reopenedResponse = await fetch(`${baseUrl}/${created.body.data.id}`, {
    headers: authHeaders(),
  })
  assert.equal(reopenedResponse.status, 200)
  assert.equal((await reopenedResponse.json()).data.id, created.body.data.id)

  const otherStudentRead = await fetch(`${baseUrl}/${created.body.data.id}`, {
    headers: authHeaders({ session: otherSessionToken }),
  })
  const otherStudentWrite = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders({ session: otherSessionToken }), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Unauthorized', requestId: 'request-id-0000002' }),
  })
  const otherOwnerRead = await fetch(`${baseUrl}/${created.body.data.id}`, {
    headers: authHeaders({ owner: otherOwnerToken }),
  })
  const otherOwnerList = await (await fetch(baseUrl, {
    headers: authHeaders({ owner: otherOwnerToken }),
  })).json()
  assert.deepEqual([otherStudentRead.status, otherStudentWrite.status, otherOwnerRead.status], [404, 404, 404])
  assert.equal(otherOwnerList.data.length, 0)
  const otherStudentList = await (await fetch(baseUrl, {
    headers: authHeaders({ session: otherSessionToken }),
  })).json()
  assert.equal(otherStudentList.data.length, 0)
})

test('rejects malformed IDs and client attempts to supply assistant or identity fields', async (t) => {
  const { baseUrl } = await startApi(t)
  const malformedId = await fetch(`${baseUrl}/not-an-id`, { headers: authHeaders() })
  assert.equal(malformedId.status, 400)

  const rejectedCreate = await createChat(baseUrl, authHeaders(), { student: otherStudentId })
  assert.equal(rejectedCreate.response.status, 400)
  const created = await createChat(baseUrl)
  const invalidBodies = [
    { message: 'Question', requestId: 'request-id-0000001', role: 'assistant' },
    { message: 'Question', requestId: 'request-id-0000001', studentId: otherStudentId },
    { message: 'Question', requestId: 'request-id-0000001', profile: { targetRole: 'Data Analyst' } },
  ]
  for (const body of invalidBodies) {
    const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, 400)
  }
})

test('persists multi-turn messages and sends bounded recent context to the local model', async (t) => {
  const contexts = []
  let recommendationCalls = 0
  const { baseUrl } = await startApi(t, {
    recommendationsService: async (_hash, _analysis, context) => {
      recommendationCalls += 1
      assert.equal(String(context.studentId), studentId)
      return recommendations
    },
    replyGenerator: async (conversation, trustedRecommendations) => {
      const messages = buildChatMessages(conversation, trustedRecommendations)
      contexts.push(messages)
      return `Reply ${contexts.length}`
    },
  })
  const created = await createChat(baseUrl)
  const conversationId = created.body.data.id

  for (const [message, requestId] of [
    ['What should I learn next?', 'request-id-0000001'],
    ['Can you make that beginner friendly?', 'request-id-0000002'],
  ]) {
    const response = await fetch(`${baseUrl}/${conversationId}/messages`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, requestId }),
    })
    assert.equal(response.status, 200)
  }

  assert.equal(recommendationCalls, 2)
  assert.equal(contexts.length, 2)
  assert.deepEqual(contexts[1].slice(2).map(({ role, content }) => [role, content]), [
    ['user', 'What should I learn next?'],
    ['assistant', 'Reply 1'],
    ['user', 'Can you make that beginner friendly?'],
  ])
  assert.equal(JSON.stringify(contexts).includes(student.name), false)

  const reopened = await (await fetch(`${baseUrl}/${conversationId}`, {
    headers: authHeaders(),
  })).json()
  assert.deepEqual(reopened.data.messages.map(({ role }) => role), [
    'user',
    'assistant',
    'user',
    'assistant',
  ])
  assert.equal(reopened.data.title, 'What should I learn next?')
})

test('retries with the same request ID replay the saved reply without duplicate messages or model calls', async (t) => {
  let providerCalls = 0
  const { baseUrl, ConversationModel } = await startApi(t, {
    replyGenerator: async () => {
      providerCalls += 1
      return 'One saved answer.'
    },
  })
  const created = await createChat(baseUrl)
  const url = `${baseUrl}/${created.body.data.id}/messages`
  const options = {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Same retry-safe question', requestId: 'request-id-0000001' }),
  }
  const first = await (await fetch(url, options)).json()
  const replay = await (await fetch(url, options)).json()

  assert.equal(providerCalls, 1)
  assert.equal(first.data.messages.length, 2)
  assert.equal(replay.replayed, true)
  assert.equal(replay.data.messages.length, 2)
  assert.equal(ConversationModel.records[0].messages.filter(({ role }) => role === 'user').length, 1)
  const reusedIdWithDifferentContent = await fetch(url, {
    ...options,
    body: JSON.stringify({ message: 'Different text', requestId: 'request-id-0000001' }),
  })
  assert.equal(reusedIdWithDifferentContent.status, 409)
})

test('rejects a duplicate submission while the original request is still processing', async (t) => {
  let releaseReply
  let providerCalls = 0
  let announceStarted
  const started = new Promise((resolve) => { announceStarted = resolve })
  const { baseUrl, ConversationModel } = await startApi(t, {
    replyGenerator: async () => {
      providerCalls += 1
      announceStarted()
      return new Promise((resolve) => { releaseReply = resolve })
    },
  })
  const created = await createChat(baseUrl)
  const url = `${baseUrl}/${created.body.data.id}/messages`
  const options = {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'A retry in flight', requestId: 'request-id-0000001' }),
  }
  const originalRequest = fetch(url, options)
  await started
  const duplicateResponse = await fetch(url, options)
  assert.equal(duplicateResponse.status, 409)
  releaseReply('One completed answer.')
  assert.equal((await originalRequest).status, 200)
  assert.equal(providerCalls, 1)
  assert.equal(ConversationModel.records[0].messages.filter(({ role }) => role === 'user').length, 1)
})

test('keeps persisted conversation history bounded when adding another turn', async (t) => {
  const { baseUrl, ConversationModel } = await startApi(t)
  const created = await createChat(baseUrl)
  const record = ConversationModel.records[0]
  record.messages = Array.from({ length: MAX_STORED_MESSAGES }, (_, index) => ({
    _id: new mongoose.Types.ObjectId().toString(),
    role: index % 2 ? 'assistant' : 'user',
    content: `Earlier message ${index}`,
    ...(index % 2 === 0 ? { requestId: `earlier-request-${String(index).padStart(4, '0')}` } : {}),
    ...(index % 2 ? { source: 'ollama' } : {}),
    createdAt: new Date(),
    updatedAt: new Date(),
  }))
  const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'New bounded turn', requestId: 'request-id-0000001' }),
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.data.messages.length, MAX_STORED_MESSAGES)
  assert.equal(body.data.messages.at(-2).content, 'New bounded turn')
  assert.equal(body.data.messages.at(-1).content, 'Try building one small project this week.')
})

test('returns a safe, identified fallback when the model fails and leaves profile evidence unchanged', async (t) => {
  const originalRecommendations = clone(recommendations)
  const warnings = []
  const originalWarn = console.warn
  console.warn = (message) => warnings.push(message)
  t.after(() => { console.warn = originalWarn })
  const { baseUrl } = await startApi(t, {
    replyGenerator: async () => {
      throw new Error('private model output and transport detail')
    },
  })
  const created = await createChat(baseUrl)
  const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'How should I plan?', requestId: 'request-id-0000001' }),
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.data.messages[1].source, 'fallback')
  assert.equal(body.data.messages[1].content, FALLBACK_REPLY)
  assert.equal(JSON.stringify(body).includes('private model output'), false)
  assert.deepEqual(recommendations, originalRecommendations)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /^\[career-chat\] generation fallback stage=reply_generation category=provider_unavailable httpStatus=none attempts=1 elapsedMs=\d+$/)
  assert.equal(warnings[0].includes('private model output'), false)
})

test('uses local Ollama with bounded context, disabled reasoning, and validates output and timeout', async () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 30000)
  let request
  const assistantMarkdown = '## Day 1: JavaScript Basics\n\n```javascript\nalert("Hello, Frontend!");\n```'
  const reply = await generateCareerChatReply({
    messages: [{ role: 'user', content: 'Suggest a project.' }],
  }, recommendations, {
    fetcher: async (url, options) => {
      request = { url, options: JSON.parse(options.body) }
      return new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: assistantMarkdown }) },
      }))
    },
  })
  assert.equal(reply, assistantMarkdown)
  assert.equal(request.url, 'http://localhost:11434/api/chat')
  assert.equal(request.options.model, 'qwen3:4b')
  assert.equal(request.options.think, false)
  assert.equal(request.options.stream, false)
  assert.deepEqual(request.options.format, {
    type: 'object',
    properties: { answer: { type: 'string', maxLength: MAX_ASSISTANT_MESSAGE_LENGTH } },
    required: ['answer'],
    additionalProperties: false,
  })
  assert.equal(request.options.options.num_predict, 512)
  assert.match(request.options.messages[0].content, /\/no_think/)
  assert.match(request.options.messages[0].content, /never include internal reasoning or planning/)
  assert.ok(request.options.messages.length <= 14)

  for (const response of [
    new Response('{not-json'),
    new Response(JSON.stringify({ message: { content: '' } })),
    new Response(JSON.stringify({ message: { content: 'Not a JSON final answer.' } })),
    new Response(JSON.stringify({ message: { content: JSON.stringify({}) } })),
    new Response(JSON.stringify({
      message: { content: JSON.stringify({ answer: 'An answer.', reasoning: 'private' }) },
    })),
    new Response(JSON.stringify({ message: { content: '<think>private</think>Answer' } })),
    new Response(JSON.stringify({
      message: { content: JSON.stringify({ answer: 'x'.repeat(4001) }) },
    })),
    new Response('x'.repeat(48 * 1024 + 1)),
    new Response('unavailable', { status: 503 }),
  ]) {
    await assert.rejects(
      generateCareerChatReply({ messages: [] }, recommendations, {
        fetcher: async () => response,
      }),
      /unavailable or returned an invalid response/,
    )
  }

  let aborted = false
  let timeoutRequests = 0
  await assert.rejects(
    generateCareerChatReply({ messages: [] }, recommendations, {
      timeoutMs: 10,
      fetcher: (_url, { signal }) => {
        timeoutRequests += 1
        return new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true
            reject(new Error('private timeout detail'))
          }, { once: true })
        })
      },
    }),
    (error) => error.message.includes('unavailable or returned an invalid response') &&
      error.code === 'timeout',
  )
  assert.equal(aborted, true)
  assert.equal(timeoutRequests, 1)

  await assert.rejects(
    generateCareerChatReply({ messages: [] }, recommendations, {
      fetcher: async () => new Response(JSON.stringify({
        message: { content: JSON.stringify({ answer: '<think>reasoning</think>Answer.' }) },
      })),
    }),
    (error) => error.code === 'invalid_response',
  )
  await assert.rejects(
    generateCareerChatReply({ messages: [] }, recommendations, {
      fetcher: async () => new Response('unavailable', { status: 503 }),
    }),
    (error) => error.code === 'provider_unavailable',
  )
})

test('keeps database and authentication errors distinct from a successful fallback reply', async (t) => {
  let providerCalls = 0
  const { baseUrl } = await startApi(t, {
    recommendationsService: async () => {
      throw Object.assign(new Error('private database error'), { name: 'MongoServerError' })
    },
    replyGenerator: async () => {
      providerCalls += 1
      return 'Should not be used.'
    },
  })
  const created = await createChat(baseUrl)
  const response = await fetch(`${baseUrl}/${created.body.data.id}/messages`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Question', requestId: 'request-id-0000001' }),
  })
  assert.equal(response.status, 503)
  assert.equal((await response.json()).status, 'unavailable')
  assert.equal(providerCalls, 0)

  const noSession = await fetch(baseUrl, { headers: authHeaders({ session: '' }) })
  assert.equal(noSession.status, 401)
})
