import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateDashboardSkillCounts,
  isValidDashboardCareerInsights,
  isValidDashboardAssessmentHistory,
} from '../src/dashboardData.js'

test('counts required skills, evidence-backed completions, and remaining skills', () => {
  assert.deepEqual(calculateDashboardSkillCounts({
    matchedSkills: ['JavaScript'],
    missingSkills: [{ name: 'CSS' }, { name: 'HTML' }],
  }, {
    tasks: [
      {
        skillName: 'css',
        status: 'completed',
        completionEvidence: { type: 'assessment', referenceId: 'attempt-1' },
      },
      {
        skillName: 'HTML',
        status: 'completed',
        completionEvidence: { type: 'practical', referenceId: 'work-1' },
      },
      {
        skillName: 'JavaScript',
        status: 'completed',
        completionEvidence: { type: 'assessment', referenceId: 'attempt-2' },
      },
      {
        skillName: 'CSS',
        status: 'completed',
        completionEvidence: { type: 'assessment', referenceId: '' },
      },
      { skillName: 'CSS', status: 'in_progress' },
    ],
  }), {
    totalSkills: 3,
    completedSkills: 2,
    remainingSkills: 1,
  })
})

test('counts no skills complete until saved roadmap evidence is available', () => {
  const analysis = {
    matchedSkills: ['JavaScript'],
    missingSkills: [{ name: 'CSS' }],
  }
  assert.deepEqual(calculateDashboardSkillCounts(analysis, null), {
    totalSkills: 2,
    completedSkills: 0,
    remainingSkills: 2,
  })
  assert.deepEqual(calculateDashboardSkillCounts(null, null), {
    totalSkills: 0,
    completedSkills: 0,
    remainingSkills: 0,
  })
})

test('counts evidence-backed assessment review tasks omitted from the original analysis gap list', () => {
  assert.deepEqual(calculateDashboardSkillCounts({
    matchedSkills: ['HTML', 'CSS'],
    missingSkills: [{ name: 'JavaScript' }],
  }, {
    tasks: [{
      skillName: 'CSS',
      status: 'completed',
      completionEvidence: { type: 'assessment', referenceId: 'attempt-css' },
    }],
  }, {
    missingSkills: [{ name: 'JavaScript' }],
  }, ['CSS']), {
    totalSkills: 3,
    completedSkills: 1,
    remainingSkills: 2,
  })
})

test('accepts saved assessment results and rejects unsupported fields', () => {
  const validHistory = {
    count: 1,
    data: [{
      id: 'attempt-1',
      role: 'Frontend Developer',
      skill: 'CSS',
      correctAnswers: 12,
      totalQuestions: 15,
      percentage: 80,
      passed: true,
      completedAt: '2026-10-21T12:00:00.000Z',
    }],
  }
  assert.equal(isValidDashboardAssessmentHistory(validHistory), true)
  assert.equal(isValidDashboardAssessmentHistory({ count: 1, data: [{ ...validHistory.data[0], percentage: 120 }] }), false)
  assert.equal(isValidDashboardAssessmentHistory({ count: 1, data: [{ ...validHistory.data[0], passed: 'yes' }] }), false)
})

test('accepts only career insights for the current saved target role', () => {
  const insights = {
    targetRole: 'Frontend Developer',
    activeRole: {
      role: 'Frontend Developer',
      matchPercentage: 50,
      matchedSkillCount: 2,
      requiredSkillCount: 4,
      matchedSkills: ['HTML', 'CSS'],
      missingSkills: ['JavaScript', 'React'],
    },
    readiness: {
      role: 'Frontend Developer',
      completedSkillCount: 1,
      remainingLearningTaskCount: 2,
    },
  }
  assert.equal(isValidDashboardCareerInsights(insights, 'Frontend Developer'), true)
  assert.equal(isValidDashboardCareerInsights(insights, 'Data Analyst'), false)
  assert.equal(isValidDashboardCareerInsights({
    ...insights,
    activeRole: { ...insights.activeRole, matchPercentage: 110 },
  }, 'Frontend Developer'), false)
})
