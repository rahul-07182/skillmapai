const test = require('node:test')
const assert = require('node:assert/strict')
const LearningRoadmap = require('../models/LearningRoadmap')
const { formatMongooseValidationError } = require('../services/validationErrors')

test('returns field paths and validation rules only when development details are enabled', async () => {
  const roadmap = new LearningRoadmap({
    role: 'Frontend Developer',
    ownerKeyHash: 'owner-hash',
    tasks: [{ skillName: 'HTML', title: 'Practice HTML', whyItMatters: 'Structure pages.', taskOrder: 0 }],
  })
  let error
  try {
    await roadmap.validate()
  } catch (validationError) {
    error = validationError
  }

  assert.equal(error.name, 'ValidationError')
  const developmentResponse = formatMongooseValidationError(error, {
    includeDetails: true,
    resource: 'Roadmap data',
  })
  assert.equal(developmentResponse.body.message, 'Roadmap data failed validation.')
  assert.ok(developmentResponse.body.details.some((detail) => (
    detail.field === 'tasks.0.description' && detail.rule === 'required'
  )))

  const productionResponse = formatMongooseValidationError(error, {
    resource: 'Roadmap data',
  })
  assert.equal(Object.hasOwn(productionResponse.body, 'details'), false)
  assert.equal(Object.hasOwn(productionResponse.body, 'fields'), false)
})
