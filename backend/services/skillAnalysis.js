const skillRoles = require('../config/skillRoles')
const { getSkillLearningPath } = require('../config/skillLearningPaths')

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

  const normalizedRequirementNames = new Set()
  for (const skill of requirements) {
    normalizedRequirementNames.add(normalizeSkillName(skill.name))
    for (const alias of getSkillLearningPath(roleName, skill.name).aliases || []) {
      normalizedRequirementNames.add(normalizeSkillName(alias))
    }
  }
  const matchedSkills = requirements
    .filter((skill) => [
      normalizeSkillName(skill.name),
      ...(getSkillLearningPath(roleName, skill.name).aliases || []).map(normalizeSkillName),
    ].some((name) => declaredByNormalizedName.has(name)))
    .map((skill) => skill.name)
  const missingSkills = requirements.filter(
    (skill) => ![
      normalizeSkillName(skill.name),
      ...(getSkillLearningPath(roleName, skill.name).aliases || []).map(normalizeSkillName),
    ].some((name) => declaredByNormalizedName.has(name)),
  ).map((skill) => ({
    ...skill,
    ...getSkillLearningPath(roleName, skill.name),
  }))
  const unrecognizedSkills = [...declaredByNormalizedName.entries()]
    .filter(([normalizedName]) => !normalizedRequirementNames.has(normalizedName))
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
