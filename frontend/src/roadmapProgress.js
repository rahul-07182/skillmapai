export function calculateRoadmapProgress(tasks) {
  const roadmapTasks = Array.isArray(tasks) ? tasks : []
  const completedTasks = roadmapTasks.filter((task) => (
    task.status === 'completed' &&
    ['assessment', 'practical'].includes(task.completionEvidence?.type) &&
    typeof task.completionEvidence.referenceId === 'string' &&
    task.completionEvidence.referenceId.trim().length > 0
  )).length
  const totalTasks = roadmapTasks.length

  return {
    completedTasks,
    totalTasks,
    completionPercentage: totalTasks === 0
      ? 0
      : Math.round((completedTasks / totalTasks) * 100),
  }
}
