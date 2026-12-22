const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const corsMiddleware = require('../config/cors')

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
  'http://127.0.0.1:5176',
]

test('allows local Vite origins and supports credentialed profile and owner-key requests', async (t) => {
  const app = express()
  app.use(corsMiddleware)
  app.get('/api/profile', (req, res) => res.json({ status: 'ok' }))
  app.get('/api/roadmaps/analyses', (req, res) => res.json({ status: 'ok' }))
  app.patch('/api/roadmaps/tasks/:taskId', (req, res) => res.json({ status: 'ok' }))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  }))

  await new Promise((resolve) => server.once('listening', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

  const profileResponse = await fetch(`${baseUrl}/api/profile`, {
    headers: {
      Origin: 'http://localhost:5173',
      Cookie: 'skillmap_session=test-session',
    },
  })
  assert.equal(profileResponse.status, 200)
  assert.equal(profileResponse.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.equal(profileResponse.headers.get('access-control-allow-credentials'), 'true')

  for (const origin of allowedOrigins) {
    const response = await fetch(`${baseUrl}/api/profile`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'content-type,cookie',
      },
    })

    assert.equal(response.status, 204, `${origin} should pass preflight`)
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.match(response.headers.get('access-control-allow-methods'), /GET/)
    assert.match(response.headers.get('access-control-allow-headers'), /Content-Type/i)
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true')
  }

  const profileWritePreflight = await fetch(`${baseUrl}/api/profile`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'PATCH',
      'Access-Control-Request-Headers': 'content-type',
    },
  })
  assert.equal(profileWritePreflight.status, 204)
  assert.equal(profileWritePreflight.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.equal(profileWritePreflight.headers.get('access-control-allow-credentials'), 'true')
  assert.match(profileWritePreflight.headers.get('access-control-allow-methods'), /PATCH/)

  const logoutPreflight = await fetch(`${baseUrl}/api/auth/session`, {
    method: 'OPTIONS',
    headers: {
      Origin: allowedOrigins[0],
      'Access-Control-Request-Method': 'DELETE',
    },
  })
  assert.equal(logoutPreflight.status, 204)
  assert.match(logoutPreflight.headers.get('access-control-allow-methods'), /DELETE/)
})

test('uses configured frontend origins instead of localhost defaults', () => {
  const configuredOrigins = corsMiddleware.getAllowedFrontendOrigins(
    ' https://skillmap.example.com ,, https://admin.skillmap.example.com:443/ , ',
  )
  assert.equal(
    corsMiddleware.isTrustedFrontendOrigin('https://skillmap.example.com', configuredOrigins),
    true,
  )
  assert.equal(
    corsMiddleware.isTrustedFrontendOrigin('https://admin.skillmap.example.com', configuredOrigins),
    true,
  )
  assert.equal(
    corsMiddleware.isTrustedFrontendOrigin('https://sub.skillmap.example.com', configuredOrigins),
    false,
  )
  assert.equal(
    corsMiddleware.isTrustedFrontendOrigin('http://localhost:5173', configuredOrigins),
    false,
  )
  assert.deepEqual(configuredOrigins, [
    'https://skillmap.example.com',
    'https://admin.skillmap.example.com',
  ])
})

test('uses localhost defaults when configured origins are unset or blank', () => {
  assert.deepEqual(corsMiddleware.getAllowedFrontendOrigins(null), allowedOrigins)
  assert.deepEqual(corsMiddleware.getAllowedFrontendOrigins(''), allowedOrigins)
  assert.deepEqual(corsMiddleware.getAllowedFrontendOrigins(' ,  , '), allowedOrigins)
})

test('rejects invalid configured frontend origins with a clear error', () => {
  const invalidEntries = [
    'null',
    'https://not an origin.example',
    'https://skillmap.example.com/path',
    'ftp://skillmap.example.com',
    'https://user@example.com',
    'https://private-user:private-secret@skillmap.example.com',
  ]

  for (const entry of invalidEntries) {
    assert.throws(
      () => corsMiddleware.getAllowedFrontendOrigins(entry),
      /Invalid FRONTEND_ORIGINS entry at position 1/,
    )
  }
})

test('does not grant CORS access to non-local origins', async (t) => {
  const app = express()
  app.use(corsMiddleware)
  app.get('/api/students', (req, res) => res.json({ status: 'ok' }))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  }))

  await new Promise((resolve) => server.once('listening', resolve))
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/students`, {
    headers: { Origin: 'https://example.com' },
  })

  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), null)
  assert.equal(response.headers.get('access-control-allow-credentials'), null)
  assert.notEqual(response.headers.get('access-control-allow-origin'), '*')
})
