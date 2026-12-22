import { useEffect, useState } from 'react'
import {
  fetchCareerAdvice,
  getCareerAdviceAction,
  getCareerAdviceIntro,
  fetchCareerRecommendations,
  getCareerAdviceErrorMessage,
} from './careerRecommendationsData'
import './CareerRecommendations.css'

function CareerRecommendations({
  apiUrl,
  getOwnerHeaders,
  onNavigate,
  studentId,
  profileTargetRole,
}) {
  const [recommendations, setRecommendations] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [careerAdviceRetryKey, setCareerAdviceRetryKey] = useState(0)
  const [careerAdviceResult, setCareerAdviceResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadRecommendations() {
      setLoading(true)
      setError('')
      setRecommendations(null)
      try {
        setRecommendations(await fetchCareerRecommendations({
          apiUrl,
          getOwnerHeaders,
          profileTargetRole: studentId ? profileTargetRole : undefined,
          signal: controller.signal,
        }))
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError instanceof TypeError
            ? 'Could not reach the SkillMap backend. Check that it is running and try again.'
            : requestError.message)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadRecommendations()
    return () => controller.abort()
  }, [apiUrl, getOwnerHeaders, profileTargetRole, refreshKey, studentId])

  useEffect(() => {
    const controller = new AbortController()
    const requestKey = [
      studentId || '',
      profileTargetRole || '',
      refreshKey,
      careerAdviceRetryKey,
    ].join(':')

    fetchCareerAdvice({
      apiUrl,
      getOwnerHeaders,
      profileTargetRole: studentId ? profileTargetRole : undefined,
      signal: controller.signal,
    }).then((advice) => {
      if (!controller.signal.aborted) {
        setCareerAdviceResult({ requestKey, status: 'success', data: advice })
      }
    }).catch((requestError) => {
      if (!controller.signal.aborted) {
        setCareerAdviceResult({
          requestKey,
          status: 'error',
          error: getCareerAdviceErrorMessage(requestError),
        })
      }
    })

    return () => controller.abort()
  }, [
    apiUrl,
    careerAdviceRetryKey,
    getOwnerHeaders,
    profileTargetRole,
    refreshKey,
    studentId,
  ])
  const activeAdviceRequestKey = [
    studentId || '',
    profileTargetRole || '',
    refreshKey,
    careerAdviceRetryKey,
  ].join(':')
  const currentCareerAdvice = careerAdviceResult?.requestKey === activeAdviceRequestKey
    ? careerAdviceResult.data
    : null
  const careerAdviceLoading = careerAdviceResult?.requestKey !== activeAdviceRequestKey
  const careerAdviceError = careerAdviceResult?.requestKey === activeAdviceRequestKey &&
    careerAdviceResult.status === 'error'
    ? careerAdviceResult.error
    : ''
  const careerAdviceAction = getCareerAdviceAction(recommendations, currentCareerAdvice)

  return (
    <section className="career-recommendations">
      <div className="career-recommendations-heading">
        <div>
          <span className="section-overline">PERSONALIZED FROM YOUR SAVED DATA</span>
          <h2>Career recommendations</h2>
          <p className="panel-description">
            Recommendations use your current saved target role, profile skills, assessment results, and roadmap evidence.
          </p>
        </div>
      </div>

      {loading && <div className="panel career-recommendations-state" role="status">Finding roles that fit your skills…</div>}

      {!loading && error && (
        <div className="panel career-recommendations-state career-recommendations-error" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      {!loading && !error && !recommendations && (
        <div className="panel career-recommendations-state career-recommendations-empty">
          <h3>Start with a skill analysis</h3>
          <p>Career suggestions use your current saved target role and student evidence for this browser profile.</p>
          <button type="button" className="primary-button" onClick={() => onNavigate('Skill Analysis')}>
            Analyze my skills
          </button>
        </div>
      )}

      {!loading && !error && recommendations && (
        <>
          <section className="panel career-ai-advice" aria-live="polite">
            <h3>Personalized career advice</h3>
            {careerAdviceLoading
              ? <p>Preparing advice from your saved progress…</p>
              : careerAdviceError
                ? (
                  <div className="career-ai-advice-error" role="alert">
                    <p>{careerAdviceError}</p>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setCareerAdviceRetryKey((key) => key + 1)}
                    >
                      Try advice again
                    </button>
                  </div>
                )
                : currentCareerAdvice
                ? (
                  <>
                    <p>{getCareerAdviceIntro(recommendations, currentCareerAdvice)}</p>
                    <span>{currentCareerAdvice.source === 'ollama' ? 'Generated locally with Ollama' : 'Deterministic advice'}</span>
                    {careerAdviceAction && (
                      <div className="career-ai-advice-action">
                        <span className="section-overline">NEXT ACTION · {careerAdviceAction.skill}</span>
                        <p>{careerAdviceAction.instructionLabel}: {careerAdviceAction.instruction}</p>
                        {careerAdviceAction.resources.length > 0 && (
                          <div className="career-ai-advice-resources">
                            <strong>Curated learning resources</strong>
                            <ul>
                              {careerAdviceAction.resources.map((resource) => (
                                <li key={resource.url}>
                                  <a href={resource.url} target="_blank" rel="noreferrer">{resource.title}</a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="career-ai-advice-evidence">
                      <p>
                        <strong>Self-reported (not assessment-verified):</strong>{' '}
                        {currentCareerAdvice.evidence.selfReportedSkills.length
                          ? currentCareerAdvice.evidence.selfReportedSkills.join(', ')
                          : 'None saved'}
                      </p>
                      <p>
                        <strong>Assessment evidence:</strong>{' '}
                        {currentCareerAdvice.evidence.assessmentOutcomes.length
                          ? currentCareerAdvice.evidence.assessmentOutcomes.map(({ skill, passed, percentage }) => (
                            `${skill}: ${passed ? 'passed' : 'not passed'} (${percentage}%)`
                          )).join('; ')
                          : 'No skill assessments saved'}
                      </p>
                      <p>
                        <strong>Roadmap skills completed with saved evidence:</strong>{' '}
                        {currentCareerAdvice.evidence.completedSkills.length
                          ? currentCareerAdvice.evidence.completedSkills.join(', ')
                          : 'None'}
                      </p>
                    </div>
                  </>
                )
                : <p>Complete a skill analysis to get personalized career advice.</p>}
          </section>

          <section className="panel career-readiness">
            <div className="career-readiness-heading">
              <div>
                <span className="section-overline">YOUR SAVED DATA SNAPSHOT</span>
                <h3>{recommendations.targetRole} readiness insights</h3>
              </div>
              <strong>{recommendations.readiness.coveragePercentage}%</strong>
            </div>
            <p>
              {recommendations.readiness.matchedSkillCount} of {recommendations.readiness.requiredSkillCount} role skills are represented by your saved profile, passing assessments, or completion evidence.
            </p>
            <div className="career-readiness-stats">
              <span><strong>{recommendations.readiness.completedSkillCount}</strong> completed with saved evidence</span>
              <span><strong>{recommendations.readiness.remainingLearningTaskCount}</strong> prioritized learning tasks</span>
              <span><strong>{recommendations.readiness.passingAssessmentCount}</strong> passing skill assessments</span>
            </div>
            <p className="career-recommendations-source">
              {recommendations.sourceProfile
                ? `Using ${recommendations.sourceProfile.skillCount} skill${recommendations.sourceProfile.skillCount === 1 ? '' : 's'} in your current saved profile.`
                : recommendations.sourceAnalysis
                  ? `Using your ${recommendations.sourceAnalysis.role} analysis from ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
                    new Date(recommendations.sourceAnalysis.createdAt),
                  )}.`
                  : 'Using the saved profile available for this browser.'}
            </p>
            <p className="career-readiness-basis">{recommendations.readiness.basis}</p>
          </section>

          {recommendations.activeRole.prioritizedLearningTasks.length > 0 && (
            <section className="career-learning-plan">
              <div className="career-learning-plan-heading">
                <div>
                  <span className="section-overline">PERSONALIZED NEXT STEPS</span>
                  <h3>Learning priorities for {recommendations.targetRole}</h3>
                </div>
                <button type="button" className="text-link" onClick={() => onNavigate('Learning Roadmap')}>
                  Open roadmap
                </button>
              </div>
              <div className="career-learning-task-list">
                {recommendations.activeRole.prioritizedLearningTasks.map((task, index) => (
                  <article className="panel career-learning-task" key={task.name}>
                    <div className="career-learning-task-title">
                      <span className={`career-learning-priority ${task.priority}`}>{task.priority === 'high' ? 'Review' : `Step ${index + 1}`}</span>
                      <div>
                        <h4>{task.name}</h4>
                        <p>{task.explanation}</p>
                      </div>
                    </div>
                    <p className="career-learning-task-instruction">{task.beginnerTask}</p>
                    {task.resources.length > 0 && (
                      <ul className="career-learning-resources">
                        {task.resources.map((resource) => (
                          <li key={resource.url}>
                            <a href={resource.url} target="_blank" rel="noreferrer">{resource.title}</a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          <div className="career-recommendation-list">
            {recommendations.recommendations.map((recommendation, index) => (
              <article className="panel career-recommendation-card" key={recommendation.role}>
                <div className="career-recommendation-title">
                  <span className="career-recommendation-rank">{index + 1}</span>
                  <div>
                    <span className="section-overline">{index === 0 ? 'YOUR TARGET ROLE' : 'ALTERNATIVE ROLE'}</span>
                    <h3>{recommendation.role}</h3>
                  </div>
                  <strong className="career-recommendation-score">{recommendation.matchPercentage}%</strong>
                </div>
                <div
                  className="career-recommendation-progress"
                  role="progressbar"
                  aria-label={`${recommendation.role} skill match`}
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-valuenow={recommendation.matchPercentage}
                >
                  <span style={{ width: `${recommendation.matchPercentage}%` }} />
                </div>
                <p className="career-recommendation-count">
                  {recommendation.matchedSkillCount} of {recommendation.requiredSkillCount} required skills matched
                </p>
                <p className="career-recommendation-reason">{recommendation.recommendationReason}</p>
                <div className="career-recommendation-skills">
                  <div>
                    <strong>Matched</strong>
                    {recommendation.matchedSkills.length
                      ? <p>{recommendation.matchedSkills.join(', ')}</p>
                      : <p>No required skills matched yet.</p>}
                  </div>
                  <div>
                    <strong>Skills to explore</strong>
                    {recommendation.missingSkills.length
                      ? <p>{recommendation.missingSkills.join(', ')}</p>
                      : <p>All listed role skills are represented.</p>}
                  </div>
                </div>
                {recommendation.assessedSkills.length > 0 && (
                  <p className="career-recommendation-evidence">
                    Passing assessment evidence: {recommendation.assessedSkills.join(', ')}
                  </p>
                )}
                {recommendation.completedSkills.length > 0 && (
                  <p className="career-recommendation-evidence">
                    Roadmap tasks completed with saved evidence: {recommendation.completedSkills.join(', ')}
                  </p>
                )}
              </article>
            ))}
          </div>
          <p className="career-recommendations-disclaimer">
            {recommendations.readiness.disclaimer} {recommendations.recommendationMethod}
          </p>
        </>
      )}
    </section>
  )
}

export default CareerRecommendations
