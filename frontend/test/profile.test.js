import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getProfileDraft,
  getProfilePayload,
  getTargetRoleProfilePayload,
  MAX_PROFILE_GRADUATION_YEAR,
  validateProfileDraft,
} from '../src/profile.js'

const roles = ['Frontend Developer', 'Backend Developer', 'Data Analyst']
const validDraft = {
  name: '  Riley Chen ',
  email: ' RILEY@example.com ',
  college: 'North College',
  degree: 'Computer Science',
  graduationYear: '2027',
  targetRole: 'Frontend Developer',
  skills: ' JavaScript, React, JavaScript ',
}

test('validates profile fields and a supported target role', () => {
  assert.equal(validateProfileDraft(validDraft, roles), '')
  assert.match(validateProfileDraft({ ...validDraft, name: '  ' }, roles), /name is required/i)
  assert.match(validateProfileDraft({ ...validDraft, email: 'invalid' }, roles), /valid email/)
  assert.match(validateProfileDraft({ ...validDraft, graduationYear: '2027.5' }, roles), /whole graduation year/)
  assert.match(validateProfileDraft({ ...validDraft, graduationYear: String(MAX_PROFILE_GRADUATION_YEAR + 1) }, roles), /whole graduation year/)
  assert.match(validateProfileDraft({ ...validDraft, targetRole: 'Astronaut' }, roles), /supported target career role/)
})

test('normalizes profile fields for saving and restores saved values for editing', () => {
  const payload = getProfilePayload(validDraft)
  assert.deepEqual(payload, {
    name: 'Riley Chen',
    email: 'riley@example.com',
    college: 'North College',
    degree: 'Computer Science',
    graduationYear: 2027,
    targetRole: 'Frontend Developer',
    skills: ['JavaScript', 'React'],
  })

  test('creates a target-role-only profile update while preserving saved profile fields', () => {
    const profile = {
      _id: 'student-1',
      ...getProfilePayload(validDraft),
    }
    assert.deepEqual(getTargetRoleProfilePayload(profile, 'Backend Developer'), {
      name: 'Riley Chen',
      email: 'riley@example.com',
      college: 'North College',
      degree: 'Computer Science',
      graduationYear: 2027,
      targetRole: 'Backend Developer',
      skills: ['JavaScript', 'React'],
    })
  })
  assert.deepEqual(getProfileDraft(payload), {
    ...payload,
    graduationYear: '2027',
    skills: 'JavaScript, React',
  })
})
