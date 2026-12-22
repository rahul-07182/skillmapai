const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const corsMiddleware = require('../config/cors')
const { PROFILE_SESSION_COOKIE } = require('../middleware/profileSession')
const { createProfileRouter } = require('../routes/profile')
const { ProfileError, validateProfileInput } = require('../services/profiles')

const profileInput = (overrides = {}) => ({
  name: 'Taylor Morgan',
  email: 'TAYLOR@example.com',
  college: 'North College',
  degree: 'Computer Science',
  graduationYear: 2027,
  targetRole: 'Frontend Developer',
  skills: ['JavaScript', 'React'],
  ...overrides,
})

function createMemoryStudentModel() {
  const students = new Map()
  let nextId = 1

  function publicProfile(student) {
    if (!student) return null
    const { passwordHash, sessionTokenHash, sessionExpiresAt, ...profile } = student
    return structuredClone(profile)
  }

  function query(getValue, includePassword = false) {
    let projection = ''
    return {
      select(value) {
        projection = value
        return this
      },
      then(resolve, reject) {
        return Promise.resolve().then(() => {
          const value = getValue()
          if (!value) return null
          if (projection.startsWith('+passwordHash') || includePassword) {
            return structuredClone(value)
          }
          return publicProfile(value)
        }).then(resolve, reject)
      },
    }
  }

  return {
    students,
    async create(input) {
      if ([...students.values()].some((student) => student.email === input.email.toLowerCase())) {
        throw Object.assign(new Error('duplicate email'), { code: 11000 })
      }
      const student = { ...structuredClone(input), email: input.email.toLowerCase(), _id: `profile-${nextId++}` }
      students.set(student._id, student)
      return structuredClone(student)
    },
    async updateOne(filter, update) {
      const student = [...students.values()].find((record) =>
        (filter._id && record._id === filter._id) ||
        (filter.sessionTokenHash && record.sessionTokenHash === filter.sessionTokenHash))
      if (!student) return { matchedCount: 0 }
      Object.assign(student, update.$set || {})
      for (const field of Object.keys(update.$unset || {})) delete student[field]
      return { matchedCount: 1 }
    },
    findOne(filter) {
      return query(() => [...students.values()].find((student) => {
        if (filter.email) return student.email === filter.email
        if (filter.sessionTokenHash) {
          return student.sessionTokenHash === filter.sessionTokenHash &&
            student.sessionExpiresAt > filter.sessionExpiresAt.$gt
        }
        return false
      }))
    },
    findOneAndUpdate(filter, update) {
      return query(() => {
        const student = students.get(filter._id)
        if (!student || !student.passwordHash) return null
        Object.assign(student, update.$set)
        if ([...students.values()].some((other) => other._id !== student._id && other.email === student.email)) {
          throw Object.assign(new Error('duplicate email'), { code: 11000 })
        }
        return student
      })
    },
  }
}

async function startProfileApi(t, StudentModel = createMemoryStudentModel()) {
  const app = express()
  app.use(corsMiddleware)
  app.use(express.json())
  app.use('/api', createProfileRouter({
    StudentModel,
    databaseConnected: () => true,
  }))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  }))
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, StudentModel }
}

const trustedHeaders = {
  Origin: 'http://localhost:5173',
  'Content-Type': 'application/json',
}

test('validates required fields, email, graduation year, and supported roles', () => {
  const valid = profileInput()
  assert.equal(validateProfileInput(valid).email, 'taylor@example.com')
  assert.throws(() => validateProfileInput({ ...valid, college: undefined }), (error) => (
    error instanceof ProfileError && /required profile fields/.test(error.message)
  ))
  for (const invalid of [
    { ...valid, name: '' },
    { ...valid, email: 'not-an-email' },
    { ...valid, graduationYear: 2030.5 },
    { ...valid, graduationYear: new Date().getFullYear() + 16 },
    { ...valid, targetRole: 'Unsupported' },
    { ...valid, skills: [''] },
  ]) {
    assert.throws(() => validateProfileInput(invalid), ProfileError)
  }
})

test('mounts GET /api/profile with credentialed CORS for the Vite origin', async (t) => {
  const { baseUrl } = await startProfileApi(t)
  const response = await fetch(`${baseUrl}/api/profile`, {
    headers: { Origin: 'http://localhost:5173' },
  })
  assert.equal(response.status, 401)
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true')

  const preflight = await fetch(`${baseUrl}/api/profile`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'GET',
    },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
  assert.match(preflight.headers.get('access-control-allow-methods'), /GET/)
})

test('registration persists a Student profile and keeps its password out of responses', async (t) => {
  const { baseUrl, StudentModel } = await startProfileApi(t)
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: trustedHeaders,
    body: JSON.stringify({ ...profileInput(), password: 'a-long-secure-password' }),
  })
  const body = await response.json()
  const setCookie = response.headers.get('set-cookie')

  assert.equal(response.status, 201)
  assert.equal(body.data.email, 'taylor@example.com')
  assert.equal(Object.hasOwn(body.data, 'passwordHash'), false)
  assert.equal(Object.hasOwn(body.data, 'password'), false)
  assert.match(setCookie, new RegExp(`^${PROFILE_SESSION_COOKIE}=`))
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Lax/i)
  assert.equal(StudentModel.students.size, 1)
  assert.notEqual([...StudentModel.students.values()][0].passwordHash, 'a-long-secure-password')
  assert.ok([...StudentModel.students.values()][0].sessionTokenHash)
})

test('profile reads and edits require a session and stay scoped to that session', async (t) => {
  const { baseUrl, StudentModel } = await startProfileApi(t)
  const register = async (profile) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: trustedHeaders,
      body: JSON.stringify({ ...profile, password: 'a-long-secure-password' }),
    })
    return { response, body: await response.json() }
  }
  const first = await register(profileInput())
  const second = await register(profileInput({
    name: 'Casey Lee',
    email: 'casey@example.com',
    targetRole: 'Data Analyst',
  }))
  const firstCookie = first.response.headers.get('set-cookie').split(';')[0]
  const secondCookie = second.response.headers.get('set-cookie').split(';')[0]

  const unauthenticated = await fetch(`${baseUrl}/api/profile`, {
    headers: { 'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710' },
  })
  assert.equal(unauthenticated.status, 401)

  const unauthenticatedUpdate = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH',
    headers: { ...trustedHeaders, 'X-SkillMap-Owner': '2f22cda0-894c-46ad-a510-d8f211bc3710' },
    body: JSON.stringify(profileInput({ name: 'Unauthorized Update' })),
  })
  assert.equal(unauthenticatedUpdate.status, 401)

  const ownProfile = await fetch(`${baseUrl}/api/profile`, {
    headers: { Cookie: firstCookie },
  })
  const ownBody = await ownProfile.json()
  assert.equal(ownBody.data.email, 'taylor@example.com')
  assert.equal(ownBody.data.name, 'Taylor Morgan')

  const updatedProfile = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH',
    headers: { ...trustedHeaders, Cookie: firstCookie },
    body: JSON.stringify(profileInput({
      name: 'Taylor Updated',
      targetRole: 'Backend Developer',
      skills: ['React', 'Node.js'],
    })),
  })
  assert.equal(updatedProfile.status, 200)
  const updatedProfileBody = await updatedProfile.json()
  assert.equal(updatedProfileBody.data.name, 'Taylor Updated')
  assert.equal(updatedProfileBody.data.targetRole, 'Backend Developer')

  const reloadedProfile = await fetch(`${baseUrl}/api/profile`, {
    headers: { Cookie: firstCookie },
  })
  const reloadedProfileBody = await reloadedProfile.json()
  assert.equal(reloadedProfileBody.data.name, 'Taylor Updated')
  assert.equal(reloadedProfileBody.data.targetRole, 'Backend Developer')

  const otherProfile = await fetch(`${baseUrl}/api/profile`, {
    headers: { Cookie: secondCookie },
  })
  const otherProfileBody = await otherProfile.json()
  assert.equal(otherProfileBody.data.email, 'casey@example.com')
  assert.equal(otherProfileBody.data.targetRole, 'Data Analyst')

  const persisted = [...StudentModel.students.values()].find((student) => student.email === 'taylor@example.com')
  assert.equal(persisted.name, 'Taylor Updated')
  assert.equal(persisted.targetRole, 'Backend Developer')
  assert.deepEqual(persisted.skills, ['React', 'Node.js'])
  assert.equal(persisted.passwordHash.startsWith('scrypt$'), true)
})

test('rejects duplicate accounts, invalid update data, and untrusted write origins', async (t) => {
  const { baseUrl } = await startProfileApi(t)
  const register = () => fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: trustedHeaders,
    body: JSON.stringify({ ...profileInput(), password: 'a-long-secure-password' }),
  })
  const created = await register()
  const cookie = created.headers.get('set-cookie').split(';')[0]
  const duplicate = await register()
  assert.equal(duplicate.status, 409)
  assert.match((await duplicate.json()).message, /already exists/)

  const badOrigin = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH',
    headers: { Cookie: cookie, 'Content-Type': 'application/json', Origin: 'https://attacker.example' },
    body: JSON.stringify(profileInput()),
  })
  assert.equal(badOrigin.status, 403)

  const invalidUpdate = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH',
    headers: { ...trustedHeaders, Cookie: cookie },
    body: JSON.stringify(profileInput({ targetRole: 'Unsupported role' })),
  })
  assert.equal(invalidUpdate.status, 400)
})

test('allows sign-in with the password hash and clears the server-side session on sign-out', async (t) => {
  const { baseUrl, StudentModel } = await startProfileApi(t)
  await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: trustedHeaders,
    body: JSON.stringify({ ...profileInput(), password: 'a-long-secure-password' }),
  })
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: trustedHeaders,
    body: JSON.stringify({ email: 'TAYLOR@example.com', password: 'incorrect-password' }),
  })
  assert.equal(login.status, 401)
  const successfulLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: trustedHeaders,
    body: JSON.stringify({ email: 'TAYLOR@example.com', password: 'a-long-secure-password' }),
  })
  assert.equal(successfulLogin.status, 200)
  const cookie = successfulLogin.headers.get('set-cookie').split(';')[0]

  const logout = await fetch(`${baseUrl}/api/auth/session`, {
    method: 'DELETE',
    headers: { Origin: trustedHeaders.Origin, Cookie: cookie },
  })
  assert.equal(logout.status, 200)
  const profile = await fetch(`${baseUrl}/api/profile`, { headers: { Cookie: cookie } })
  assert.equal(profile.status, 401)
  const storedProfile = [...StudentModel.students.values()][0]
  assert.equal(storedProfile.sessionTokenHash, undefined)
  assert.equal(storedProfile.sessionExpiresAt, undefined)
})
