const test = require('node:test')
const assert = require('node:assert/strict')
const { analyzeSkills, normalizeSkillName } = require('../services/skillAnalysis')
const { validateAnalysisInput } = require('../services/skillAnalysisValidation')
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
