const skillRoles = require('../config/skillRoles')

function normalizeSkillName(value) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

function analyzeSkills(role, declaredSkills) {
  const normalizedRole = normalizeSkillName(role)
  const roleName = Object.keys(skillRoles).find(
    (supportedRole) => normalizeSkillName(supportedRole) === normalizedRole,
  )

  if (!roleName) {
    return null
  }

  const requirements = skillRoles[roleName]
  const declaredByNormalizedName = new Map()
  for (const skill of declaredSkills) {
    const normalizedName = normalizeSkillName(skill)
    if (normalizedName && !declaredByNormalizedName.has(normalizedName)) {
      declaredByNormalizedName.set(normalizedName, skill.trim().replace(/\s+/g, ' '))
    }
  }

  const requiredNames = new Set(requirements.map((skill) => normalizeSkillName(skill.name)))
  const matchedSkills = requirements
    .filter((skill) => declaredByNormalizedName.has(normalizeSkillName(skill.name)))
    .map((skill) => skill.name)
  const missingSkills = requirements.filter(
    (skill) => !declaredByNormalizedName.has(normalizeSkillName(skill.name)),
  )
  const unrecognizedSkills = [...declaredByNormalizedName.entries()]
    .filter(([normalizedName]) => !requiredNames.has(normalizedName))
    .map(([, displayName]) => displayName)

  return {
    role: roleName,
    matchedSkills,
    missingSkills,
    unrecognizedSkills,
    requiredSkillCount: requirements.length,
    matchedSkillCount: matchedSkills.length,
    completionPercentage: Math.round((matchedSkills.length / requirements.length) * 100),
    formula: 'matched required skills / total required skills * 100, rounded to the nearest whole percent',
    disclaimer: 'Preliminary self-reported skill-gap analysis; this is not proof of competence.',
  }
}

module.exports = { analyzeSkills, normalizeSkillName }
