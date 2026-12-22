const MAX_GRADUATION_YEAR = new Date().getFullYear() + 15

export function validateProfileDraft(draft, supportedRoles) {
  for (const field of ['name', 'email', 'college', 'degree', 'targetRole']) {
    if (typeof draft[field] !== 'string' || !draft[field].trim()) {
      return `${field === 'targetRole' ? 'Target role' : field[0].toUpperCase() + field.slice(1)} is required.`
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
    return 'Enter a valid email address.'
  }

  const graduationYear = Number(draft.graduationYear)
  if (
    !Number.isInteger(graduationYear) ||
    graduationYear < 1950 ||
    graduationYear > MAX_GRADUATION_YEAR
  ) {
    return `Enter a whole graduation year between 1950 and ${MAX_GRADUATION_YEAR}.`
  }

  if (!supportedRoles.includes(draft.targetRole)) {
    return 'Choose a supported target career role.'
  }
  if (typeof draft.skills !== 'string') {
    return 'Skills must be entered as a comma-separated list.'
  }

  return ''
}

export function getProfilePayload(draft) {
  return {
    name: draft.name.trim(),
    email: draft.email.trim().toLowerCase(),
    college: draft.college.trim(),
    degree: draft.degree.trim(),
    graduationYear: Number(draft.graduationYear),
    targetRole: draft.targetRole,
    skills: [...new Set(draft.skills.split(',').map((skill) => skill.trim()).filter(Boolean))],
  }
}

export function getTargetRoleProfilePayload(profile, targetRole) {
  return {
    name: profile.name,
    email: profile.email,
    college: profile.college,
    degree: profile.degree,
    graduationYear: profile.graduationYear,
    targetRole,
    skills: profile.skills || [],
  }
}

export function getProfileDraft(profile) {
  return {
    name: profile.name,
    email: profile.email,
    college: profile.college,
    degree: profile.degree,
    graduationYear: String(profile.graduationYear),
    targetRole: profile.targetRole,
    skills: (profile.skills || []).join(', '),
  }
}

export const MAX_PROFILE_GRADUATION_YEAR = MAX_GRADUATION_YEAR
