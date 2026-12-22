import assert from 'node:assert/strict'
import test from 'node:test'
import { getYouTubePlayerError } from '../src/youtubePlayerErrors.js'

test('describes videos that are unavailable or cannot be embedded', () => {
  assert.match(getYouTubePlayerError(100), /unavailable, private, or has been removed/)
  assert.match(getYouTubePlayerError(101), /does not allow.*embedded/)
  assert.match(getYouTubePlayerError(150), /does not allow.*embedded/)
})

test('explains referrer errors and handles other player errors', () => {
  assert.match(getYouTubePlayerError(153), /referrer settings/)
  assert.match(getYouTubePlayerError(2), /video ID/)
  assert.match(getYouTubePlayerError(5), /embedded player/)
  assert.match(getYouTubePlayerError(999), /could not load this video/)
})
