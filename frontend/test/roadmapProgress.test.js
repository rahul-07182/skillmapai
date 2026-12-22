import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateRoadmapProgress } from '../src/roadmapProgress.js'

test('calculates progress from completed tasks in a saved roadmap', () => {
  assert.deepEqual(calculateRoadmapProgress([
    {
      status: 'completed',
      completionEvidence: { type: 'assessment', referenceId: 'attempt-1' },
    },
    { status: 'in_progress' },
    { status: 'not_started' },
  ]), {
    completedTasks: 1,
    totalTasks: 3,
    completionPercentage: 33,
  })
})

test('returns zero progress safely for an empty or missing task list', () => {
  const emptyProgress = {
    completedTasks: 0,
    totalTasks: 0,
    completionPercentage: 0,
  }
  assert.deepEqual(calculateRoadmapProgress([]), emptyProgress)
  assert.deepEqual(calculateRoadmapProgress(undefined), emptyProgress)
})

test('reports full completion when every roadmap task is completed', () => {
  assert.deepEqual(calculateRoadmapProgress([
    {
      status: 'completed',
      completionEvidence: { type: 'practical', referenceId: 'work-1' },
    },
    {
      status: 'completed',
      completionEvidence: { type: 'assessment', referenceId: 'attempt-2' },
    },
  ]), {
    completedTasks: 2,
    totalTasks: 2,
    completionPercentage: 100,
  })
})

test('does not count legacy completion status without evidence', () => {
  assert.deepEqual(calculateRoadmapProgress([
    { status: 'completed' },
    { status: 'in_progress' },
  ]), {
    completedTasks: 0,
    totalTasks: 2,
    completionPercentage: 0,
  })
})
