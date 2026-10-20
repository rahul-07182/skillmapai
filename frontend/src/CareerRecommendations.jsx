import { useEffect, useState } from 'react'
import './CareerRecommendations.css'

function CareerRecommendations({ apiUrl, getOwnerHeaders, onNavigate }) {
  const [recommendations, setRecommendations] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadRecommendations() {
      setLoading(true)
      setError('')
      try {
        const response = await fetch(apiUrl, {
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load career recommendations (HTTP ${response.status}).`)
        }
        setRecommendations(body?.data || null)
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
  }, [apiUrl, getOwnerHeaders, refreshKey])

  return (
    <section className="career-recommendations">
      <div className="career-recommendations-heading">
        <div>
          <span className="section-overline">BASED ON YOUR LATEST SKILL ANALYSIS</span>
          <h2>Career recommendations</h2>
          <p className="panel-description">
            Explore supported roles ranked by how your self-reported skills align with their requirements.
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
          <p>Career suggestions use the skills from your latest saved analysis in this browser profile.</p>
          <button type="button" className="primary-button" onClick={() => onNavigate('Skill Analysis')}>
            Analyze my skills
          </button>
        </div>
      )}

      {!loading && !error && recommendations && (
        <>
          <p className="career-recommendations-source">
            Compared against {recommendations.sourceAnalysis.role} analysis from{' '}
            {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
              new Date(recommendations.sourceAnalysis.createdAt),
            )}.
          </p>
          <div className="career-recommendation-list">
            {recommendations.recommendations.map((recommendation, index) => (
              <article className="panel career-recommendation-card" key={recommendation.role}>
                <div className="career-recommendation-title">
                  <span className="career-recommendation-rank">{index + 1}</span>
                  <div>
                    <span className="section-overline">{index === 0 ? 'CLOSEST SKILL MATCH' : 'ALTERNATIVE ROLE'}</span>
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
              </article>
            ))}
          </div>
          <p className="career-recommendations-disclaimer">
            These are preliminary suggestions based only on self-reported skills, not proof of competence or a guarantee of job suitability.
          </p>
        </>
      )}
    </section>
  )
}

export default CareerRecommendations
