const { createHash } = require('node:crypto')

function getOwnerKeyHash(token) {
  if (typeof token !== 'string' || !/^[a-zA-Z0-9-]{32,128}$/.test(token)) {
    return null
  }
  return createHash('sha256').update(token).digest('hex')
}

function requireBrowserOwner(req, res, next) {
  const ownerHash = getOwnerKeyHash(req.get('x-skillmap-owner'))
  if (!ownerHash) {
    return res.status(401).json({
      status: 'error',
      message: 'A valid browser profile key is required to access private skill analysis data.',
    })
  }
  req.roadmapOwnerHash = ownerHash
  next()
}

module.exports = { getOwnerKeyHash, requireBrowserOwner }
