const test = require('node:test')
const assert = require('node:assert/strict')
const { analyzeSkills, normalizeSkillName } = require('../services/skillAnalysis')
const {
  AnalysisIdentityError,
  resolveAnalysisStudentId,
  validateAnalysisInput,
} = require('../services/skillAnalysisValidation')
const skillRoles = require('../config/skillRoles')

test('returns zero matched skills and all required skills when input is empty', () => {
  const result = analyzeSkills('Frontend Developer', [])

  assert.equal(result.completionPercentage, 0)
  assert.deepEqual(result.matchedSkills, [])
  assert.equal(result.missingSkills.length, skillRoles['Frontend Developer'].length)
})

test('matches skills regardless of case and repeated whitespace', () => {
  const result = analyzeSkills('  FRONTEND   DEVELOPER ', ['  jAvAsCrIpT ', '   responsive   design'])

  assert.deepEqual(result.matchedSkills, ['JavaScript', 'Responsive Design'])
  assert.equal(result.completionPercentage, Math.round((2 / skillRoles['Frontend Developer'].length) * 100))
  assert.equal(normalizeSkillName('  Responsive   Design '), 'responsive design')
})

test('recognizes common role-specific skill aliases without double counting', () => {
  const frontend = analyzeSkills('Frontend Developer', ['HTML5', 'CSS3', 'JS', 'ReactJS', 'a11y', 'JS'])
  assert.deepEqual(frontend.matchedSkills, ['HTML', 'CSS', 'JavaScript', 'React', 'Accessibility'])
  assert.equal(frontend.matchedSkillCount, 5)
  assert.deepEqual(frontend.unrecognizedSkills, [])

  const backend = analyzeSkills('Backend Developer', ['NodeJS', 'Express', 'RESTful API'])
  assert.deepEqual(backend.matchedSkills, ['Node.js', 'Express.js', 'REST APIs'])

  const dataAnalyst = analyzeSkills('Data Analyst', ['Excel', 'Tableau'])
  assert.deepEqual(dataAnalyst.matchedSkills, ['Spreadsheets', 'Data Visualization'])
})

test('provides prerequisite and resource guidance for each supported career path', () => {
  for (const role of Object.keys(skillRoles)) {
    const result = analyzeSkills(role, [])
    assert.equal(result.requiredSkillCount, 7)
    assert.equal(result.missingSkills.length, 7)
    for (const skill of result.missingSkills) {
      assert.ok(Array.isArray(skill.prerequisites))
      assert.ok(Array.isArray(skill.resources))
      assert.ok(skill.resources.every((resource) => (
        typeof resource.title === 'string' &&
        /^https:\/\//.test(resource.url)
      )))
    }
  }

  assert.deepEqual(
    analyzeSkills('Frontend Developer', []).missingSkills.find((skill) => skill.name === 'React').prerequisites,
    ['JavaScript'],
  )
  assert.deepEqual(
    analyzeSkills('Backend Developer', []).missingSkills.find((skill) => skill.name === 'Testing').prerequisites,
    ['JavaScript', 'Express.js'],
  )
  assert.deepEqual(
    analyzeSkills('Data Analyst', []).missingSkills.find((skill) => skill.name === 'Dashboards').prerequisites,
    ['SQL', 'Data Visualization'],
  )
})

test('does not count unknown skills and reports them separately', () => {
  const result = analyzeSkills('Data Analyst', ['Quantum Gardening', 'SQL', 'SQL'])

  assert.deepEqual(result.matchedSkills, ['SQL'])
  assert.deepEqual(result.unrecognizedSkills, ['Quantum Gardening'])
  assert.equal(result.completionPercentage, Math.round((1 / skillRoles['Data Analyst'].length) * 100))
})

test('returns null for an unsupported role', () => {
  assert.equal(analyzeSkills('Product Manager', ['Communication']), null)
})

test('rejects malformed analysis request input', () => {
  assert.match(validateAnalysisInput([]).message, /JSON object/)
  assert.match(validateAnalysisInput({ role: '', skills: [] }).message, /role/)
  assert.match(validateAnalysisInput({ role: 'Frontend Developer', skills: ['  '] }).message, /non-empty/)
  assert.match(validateAnalysisInput({ role: 'Frontend Developer', skills: [], percentage: 100 }).message, /unsupported/)
  assert.equal(validateAnalysisInput({ role: 'Frontend Developer', skills: [], studentId: 123 }).message, 'studentId must be a valid student ID.')
  assert.equal(validateAnalysisInput({ role: 'Frontend Developer', skills: [] }), null)
})

test('uses the authenticated student identity and rejects a selected legacy student mismatch', () => {
  const authenticatedStudentId = '507f1f77bcf86cd799439011'
  const otherStudentId = '507f1f77bcf86cd799439012'

  assert.equal(resolveAnalysisStudentId(undefined, authenticatedStudentId), authenticatedStudentId)
  assert.equal(
    resolveAnalysisStudentId(authenticatedStudentId, authenticatedStudentId),
    authenticatedStudentId,
  )
  assert.throws(
    () => resolveAnalysisStudentId(otherStudentId, authenticatedStudentId),
    (error) => error instanceof AnalysisIdentityError && error.statusCode === 403,
  )
  assert.equal(resolveAnalysisStudentId(otherStudentId, null), otherStudentId)
  assert.equal(resolveAnalysisStudentId(undefined, null), null)
})
