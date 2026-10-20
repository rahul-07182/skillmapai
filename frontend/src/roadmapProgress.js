export function calculateRoadmapProgress(tasks) {
  const roadmapTasks = Array.isArray(tasks) ? tasks : []
  const completedTasks = roadmapTasks.filter((task) => task.status === 'completed').length
  const totalTasks = roadmapTasks.length

  return {
    completedTasks,
    totalTasks,
    completionPercentage: totalTasks === 0
      ? 0
      : Math.round((completedTasks / totalTasks) * 100),
  }
}
