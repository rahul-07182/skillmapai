const skillRoles = require('../config/skillRoles')
const { analyzeSkills } = require('./skillAnalysis')

async function getCareerRecommendations(ownerKeyHash, AnalysisModel) {
  const analysis = await AnalysisModel.findOne({ ownerKeyHash })
    .sort({ createdAt: -1 })
    .select('role selectedSkills createdAt')
    .lean()

  if (!analysis) return null

  const recommendations = Object.keys(skillRoles)
    .map((role) => {
      const result = analyzeSkills(role, analysis.selectedSkills)
      return {
        role: result.role,
        matchPercentage: result.completionPercentage,
        matchedSkills: result.matchedSkills,
        missingSkills: result.missingSkills.map((skill) => skill.name),
        matchedSkillCount: result.matchedSkillCount,
        requiredSkillCount: result.requiredSkillCount,
      }
    })
    .sort((first, second) => second.matchPercentage - first.matchPercentage)

  return {
    sourceAnalysis: {
      role: analysis.role,
      createdAt: analysis.createdAt,
    },
    recommendations,
  }
}

module.exports = { getCareerRecommendations }
