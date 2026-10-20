import assert from 'node:assert/strict'
import test from 'node:test'
import { getYoutubeRecommendations, getYoutubeSearchUrl } from '../src/youtubeRecommendations.js'

test('returns only verified beginner videos for the exact missing skill', () => {
  assert.deepEqual(
    getYoutubeRecommendations('React').map(({ id, channel, level }) => ({ id, channel, level })),
    [
      { id: 'bMknfKXIFA8', channel: 'freeCodeCamp.org', level: 'Beginner' },
      { id: 'w7ejDZ8SWv8', channel: 'Traversy Media', level: 'Beginner' },
    ],
  )
})

test('returns no guessed videos for skills without a verified match', () => {
  assert.deepEqual(getYoutubeRecommendations('Express.js'), [])
})

test('provides a skill-specific beginner search fallback', () => {
  assert.equal(
    getYoutubeSearchUrl('Express.js'),
    'https://www.youtube.com/results?search_query=Express.js%20beginner%20tutorial',
  )
})
