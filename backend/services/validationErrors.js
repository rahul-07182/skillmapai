function formatMongooseValidationError(error, { includeDetails = false, resource = 'Request data' } = {}) {
  const validationDetails = error.name === 'ValidationError'
    ? Object.entries(error.errors || {}).map(([field, detail]) => ({
      field,
      rule: typeof detail.kind === 'string' ? detail.kind : 'validation',
    }))
    : [{
      field: typeof error.path === 'string' ? error.path : 'unknown',
      rule: 'cast',
    }]

  return {
    status: 400,
    body: {
      status: 'error',
      message: `${resource} failed validation.`,
      ...(includeDetails ? { details: validationDetails } : {}),
    },
  }
}

module.exports = { formatMongooseValidationError }
