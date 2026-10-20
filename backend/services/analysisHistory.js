const DEFAULT_HISTORY_LIMIT = 20
const MAX_HISTORY_LIMIT = 100

async function saveAnalysis(record, AnalysisModel) {
  const savedAnalysis = await AnalysisModel.create(record)
  return {
    id: savedAnalysis._id.toString(),
    createdAt: savedAnalysis.createdAt,
  }
}

async function listAnalysisHistory(AnalysisModel, limit = DEFAULT_HISTORY_LIMIT, ownerKeyHash) {
  const safeLimit = Number.isInteger(limit) && limit > 0
    ? Math.min(limit, MAX_HISTORY_LIMIT)
    : DEFAULT_HISTORY_LIMIT

  return AnalysisModel.find({ ownerKeyHash })
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .populate('student', 'name email')
    .lean()
}

module.exports = {
  DEFAULT_HISTORY_LIMIT,
  MAX_HISTORY_LIMIT,
  listAnalysisHistory,
  saveAnalysis,
}
