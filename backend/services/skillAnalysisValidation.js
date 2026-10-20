function validateAnalysisInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { message: 'Request body must be a JSON object.' }
  }

  const unknownFields = Object.keys(body).filter(
    (field) => !['role', 'skills', 'studentId'].includes(field),
  )
  if (unknownFields.length > 0) {
    return {
      message: 'Request contains unsupported fields.',
      fields: unknownFields,
    }
  }

  if (typeof body.role !== 'string' || !body.role.trim()) {
    return { message: 'role must be a supported role name.' }
  }

  if (
    !Array.isArray(body.skills) ||
    body.skills.length > 100 ||
    body.skills.some((skill) => typeof skill !== 'string' || skill.length > 100 || !skill.trim())
  ) {
    return {
      message: 'skills must be an array of up to 100 non-empty strings, each no longer than 100 characters.',
    }
  }

  if (
    body.studentId !== undefined &&
    body.studentId !== null &&
    body.studentId !== '' &&
    typeof body.studentId !== 'string'
  ) {
    return { message: 'studentId must be a valid student ID.' }
  }

  return null
}

module.exports = { validateAnalysisInput }
