const { createHash, randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto')
const { promisify } = require('node:util')
const skillRoles = require('../config/skillRoles')

const scrypt = promisify(scryptCallback)
const PROFILE_FIELDS = ['name', 'email', 'college', 'degree', 'graduationYear', 'targetRole', 'skills']
const PASSWORD_MIN_LENGTH = 12
const PASSWORD_MAX_LENGTH = 128
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000

class ProfileError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'ProfileError'
    this.statusCode = statusCode
  }
}

function validateProfileInput(input, { includePassword = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ProfileError('Profile details must be a JSON object.', 400)
  }

  const allowedFields = new Set([...PROFILE_FIELDS, ...(includePassword ? ['password'] : [])])
  if (Object.keys(input).some((field) => !allowedFields.has(field))) {
    throw new ProfileError('Profile details contain unsupported fields.', 400)
  }

  const missingFields = PROFILE_FIELDS.filter((field) => input[field] === undefined)
  if (missingFields.length > 0) {
    throw new ProfileError('Complete all required profile fields.', 400)
  }

  for (const field of ['name', 'email', 'college', 'degree', 'targetRole']) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      throw new ProfileError(`${field} is required.`, 400)
    }
  }

  const profile = {
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    college: input.college.trim(),
    degree: input.degree.trim(),
    graduationYear: input.graduationYear,
    targetRole: input.targetRole.trim(),
    skills: input.skills,
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
    throw new ProfileError('Enter a valid email address.', 400)
  }
  if (
    !Number.isInteger(profile.graduationYear) ||
    profile.graduationYear < 1950 ||
    profile.graduationYear > new Date().getFullYear() + 15
  ) {
    throw new ProfileError('Enter a valid whole graduation year.', 400)
  }
  if (!Object.hasOwn(skillRoles, profile.targetRole)) {
    throw new ProfileError('Choose a supported target career role.', 400)
  }
  if (
    !Array.isArray(profile.skills) ||
    profile.skills.some((skill) => typeof skill !== 'string' || !skill.trim())
  ) {
    throw new ProfileError('Skills must be a list of non-empty strings.', 400)
  }

  profile.skills = [...new Set(profile.skills.map((skill) => skill.trim()).filter(Boolean))]
  if (includePassword) {
    if (
      typeof input.password !== 'string' ||
      input.password.length < PASSWORD_MIN_LENGTH ||
      input.password.length > PASSWORD_MAX_LENGTH
    ) {
      throw new ProfileError(`Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`, 400)
    }
    profile.password = input.password
  }

  return profile
}

async function hashPassword(password) {
  const salt = randomBytes(16)
  const derivedKey = await scrypt(password, salt, 64)
  return `scrypt$${salt.toString('base64')}$${derivedKey.toString('base64')}`
}

async function verifyPassword(password, encodedHash) {
  if (typeof encodedHash !== 'string') return false
  const [algorithm, saltValue, keyValue] = encodedHash.split('$')
  if (algorithm !== 'scrypt' || !saltValue || !keyValue) return false

  const salt = Buffer.from(saltValue, 'base64')
  const expectedKey = Buffer.from(keyValue, 'base64')
  if (salt.length !== 16 || expectedKey.length !== 64) return false
  const actualKey = await scrypt(password, salt, expectedKey.length)
  return timingSafeEqual(actualKey, expectedKey)
}

function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function serializeProfile(profile) {
  return {
    _id: profile._id.toString(),
    name: profile.name,
    email: profile.email,
    college: profile.college,
    degree: profile.degree,
    graduationYear: profile.graduationYear,
    targetRole: profile.targetRole,
    skills: profile.skills || [],
  }
}

async function issueSession(profileId, StudentModel) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS)
  const updated = await StudentModel.updateOne(
    { _id: profileId },
    { $set: { sessionTokenHash: hashSessionToken(token), sessionExpiresAt: expiresAt } },
  )
  if (updated.matchedCount === 0) {
    throw new Error('Could not create a sign-in session for the saved profile.')
  }
  return { token, expiresAt }
}

async function registerProfile(input, StudentModel) {
  const { password, ...profile } = validateProfileInput(input, { includePassword: true })
  const passwordHash = await hashPassword(password)
  let savedProfile
  try {
    savedProfile = await StudentModel.create({ ...profile, passwordHash })
  } catch (error) {
    if (error.code === 11000) {
      throw new ProfileError('A profile with this email already exists. Sign in if you already have an account; existing student directory profiles cannot be claimed without email verification.', 409)
    }
    throw error
  }

  const session = await issueSession(savedProfile._id, StudentModel)
  return { profile: serializeProfile(savedProfile), ...session }
}

async function loginProfile(input, StudentModel) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((field) => !['email', 'password'].includes(field)) ||
      typeof input.email !== 'string' || typeof input.password !== 'string') {
    throw new ProfileError('Enter your email address and password.', 400)
  }

  const email = input.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ProfileError('Enter a valid email address.', 400)
  }
  const profile = await StudentModel.findOne({ email }).select('+passwordHash')
  if (!profile || !(await verifyPassword(input.password, profile.passwordHash))) {
    throw new ProfileError('Email or password is incorrect.', 401)
  }

  const session = await issueSession(profile._id, StudentModel)
  return { profile: serializeProfile(profile), ...session }
}

async function findProfileForSession(token, StudentModel) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null
  return StudentModel.findOne({
    sessionTokenHash: hashSessionToken(token),
    sessionExpiresAt: { $gt: new Date() },
  }).select('name email college degree graduationYear targetRole skills')
}

async function updateProfile(profileId, input, StudentModel) {
  const profileFields = validateProfileInput(input)
  try {
    const updated = await StudentModel.findOneAndUpdate(
      { _id: profileId, passwordHash: { $exists: true } },
      { $set: profileFields },
      { new: true, runValidators: true },
    ).select('name email college degree graduationYear targetRole skills')
    if (!updated) throw new ProfileError('Profile not found for this account.', 404)
    return serializeProfile(updated)
  } catch (error) {
    if (error.code === 11000) {
      throw new ProfileError('An account with this email already exists.', 409)
    }
    throw error
  }
}

async function revokeSession(token, StudentModel) {
  if (!token) return
  await StudentModel.updateOne(
    { sessionTokenHash: hashSessionToken(token) },
    { $unset: { sessionTokenHash: 1, sessionExpiresAt: 1 } },
  )
}

module.exports = {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PROFILE_FIELDS,
  ProfileError,
  SESSION_DURATION_MS,
  findProfileForSession,
  hashPassword,
  hashSessionToken,
  issueSession,
  loginProfile,
  registerProfile,
  revokeSession,
  serializeProfile,
  updateProfile,
  validateProfileInput,
  verifyPassword,
}
