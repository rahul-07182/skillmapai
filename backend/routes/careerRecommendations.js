const express = require('express')
const SkillAnalysis = require('../models/SkillAnalysis')
const { requireBrowserOwner } = require('../middleware/browserOwner')
const { isDatabaseConnected } = require('../database')
const { getCareerRecommendations } = require('../services/careerRecommendations')

const router = express.Router()

router.get('/', requireBrowserOwner, async (req, res) => {
  if (!isDatabaseConnected()) {
    return res.status(503).json({
      status: 'unavailable',
      message: 'The database is not connected yet.',
    })
  }

  const recommendations = await getCareerRecommendations(
    req.roadmapOwnerHash,
    SkillAnalysis,
  )
  if (!recommendations) {
    return res.json({
      status: 'ok',
      data: null,
      message: 'Complete a skill analysis to get career recommendations.',
    })
  }
  return res.json({ status: 'ok', data: recommendations })
})

module.exports = router
