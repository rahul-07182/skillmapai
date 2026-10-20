const test = require('node:test')
const assert = require('node:assert/strict')
const SkillAnalysis = require('../models/SkillAnalysis')

test('allows anonymous saved analyses and enables timestamps', async () => {
  const analysis = new SkillAnalysis({
    role: 'Frontend Developer',
    selectedSkills: ['JavaScript'],
    matchedSkills: ['JavaScript'],
    missingSkills: [{
      name: 'HTML',
      whyItMatters: 'Page structure.',
      beginnerTask: 'Build a profile page.',
    }],
    matchPercentage: 14,
  })

  assert.equal(analysis.student, null)
  assert.ok(SkillAnalysis.schema.path('createdAt'))
  assert.ok(SkillAnalysis.schema.path('updatedAt'))
  await assert.doesNotReject(analysis.validate())
})

test('rejects an out-of-range match percentage', async () => {
  const analysis = new SkillAnalysis({
    role: 'Frontend Developer',
    selectedSkills: [],
    matchedSkills: [],
    missingSkills: [],
    matchPercentage: 101,
  })

  await assert.rejects(analysis.validate(), (error) => {
    assert.equal(error.name, 'ValidationError')
    assert.ok(error.errors.matchPercentage)
    return true
  })
})
