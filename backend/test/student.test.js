const test = require('node:test')
const assert = require('node:assert/strict')
const Student = require('../models/Student')

test('normalizes email and defaults skills with timestamps enabled', async () => {
  const student = new Student({
    name: 'Jordan Davis',
    email: '  JORDAN@EXAMPLE.COM ',
    college: 'North College',
    degree: 'Computer Science',
    graduationYear: 2027,
    targetRole: 'Frontend Developer',
  })

  assert.equal(student.email, 'jordan@example.com')
  assert.deepEqual(student.skills, [])
  assert.equal(studentSchemaHasTimestamps(), true)
  assert.equal(Student.schema.path('passwordHash').options.select, false)
  assert.equal(Student.schema.path('sessionTokenHash').options.select, false)
  assert.equal(Student.schema.path('sessionExpiresAt').options.select, false)
  await assert.doesNotReject(student.validate())
})

test('rejects invalid email, non-integer year, and empty skill names', async () => {
  const student = new Student({
    name: 'Jordan Davis',
    email: 'not-an-email',
    college: 'North College',
    degree: 'Computer Science',
    graduationYear: 2027.5,
    targetRole: 'Frontend Developer',
    skills: [''],
  })

  await assert.rejects(student.validate(), (error) => {
    assert.equal(error.name, 'ValidationError')
    assert.ok(error.errors.email)
    assert.ok(error.errors.graduationYear)
    assert.ok(Object.keys(error.errors).some((field) => field.startsWith('skills')))
    return true
  })
})

function studentSchemaHasTimestamps() {
  return Boolean(Student.schema.path('createdAt') && Student.schema.path('updatedAt'))
}
