import { useEffect, useReducer, useRef, useState } from 'react'
import CareerRecommendations from './CareerRecommendations'
import CareerChat from './CareerChat'
import { CAREER_CHAT_API_PATH } from './careerChatData.js'
import { getAssessmentSubmissionResultError } from './assessmentSubmission'
import {
  calculateDashboardSkillCounts,
  isValidDashboardCareerInsights,
  isValidDashboardAssessmentHistory,
} from './dashboardData'
import { calculateRoadmapProgress } from './roadmapProgress'
import {
  getSkillAssessmentQuestionError,
  getUnansweredSkillQuestionCount,
  hasAnsweredEverySkillQuestion,
  skillAssessmentDialogReducer,
} from './skillAssessmentDialog'
import { getYoutubeRecommendations, getYoutubeSearchUrl } from './youtubeRecommendations'
import {
  isValidVideoProgressRecord,
  mapVideoProgressById,
} from './videoProgressDisplay'
import YouTubeProgressPlayer from './YouTubeProgressPlayer'
import {
  getProfileDraft,
  getProfilePayload,
  getTargetRoleProfilePayload,
  MAX_PROFILE_GRADUATION_YEAR,
  validateProfileDraft,
} from './profile'
import {
  getAccountMenuActions,
  getProfileIdentity,
  navigateToProfile,
  PROFILE_PAGE_LABEL,
} from './profileNavigation'
import {
  dispatchNotificationRefresh,
  getNotificationDestination,
  getNotificationBadgeLabel,
  getNotificationPanelState,
  getNotificationUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_API_URL,
  NOTIFICATION_REFRESH_EVENT,
} from './notificationCenter'
import './App.css'

const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000'
const STUDENTS_API_URL = `${API_BASE_URL}/api/students`
const PROFILE_API_URL = `${API_BASE_URL}/api/profile`
const AUTH_API_URL = `${API_BASE_URL}/api/auth`
const SKILL_ANALYSIS_API_URL = `${API_BASE_URL}/api/skill-analysis`
const ANALYSIS_HISTORY_API_URL = `${SKILL_ANALYSIS_API_URL}/history`
const ROADMAPS_API_URL = `${API_BASE_URL}/api/roadmaps`
const VIDEO_PROGRESS_API_URL = `${API_BASE_URL}/api/video-progress`
const ASSESSMENTS_API_URL = `${API_BASE_URL}/api/assessments`
const CAREER_RECOMMENDATIONS_API_URL = `${API_BASE_URL}/api/career-recommendations`
const CAREER_CHAT_API_URL = `${API_BASE_URL}${CAREER_CHAT_API_PATH}`
const OWNER_KEY_STORAGE_KEY = 'skillmap-browser-owner-key'
const MAX_GRADUATION_YEAR = new Date().getFullYear() + 15

const navigation = [
  { label: 'Dashboard', icon: 'grid' },
  { label: 'Students', icon: 'users' },
  { label: 'Skill Analysis', icon: 'sparkles' },
  { label: 'Career Recommendations', icon: 'target' },
  { label: 'AI Career Assistant', icon: 'chat' },
  { label: 'Assessments', icon: 'check' },
  { label: 'Learning Roadmap', icon: 'roadmap' },
  { label: 'Profile', icon: 'user' },
]

function Icon({ name, size = 20 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    sparkles: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z" /><path d="m19 14 1.1 2.8L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.2L19 14Z" /></>,
    check: <><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 3v3m8-3v3M4 9h16m-11 5 2 2 4-4" /></>,
    roadmap: <><path d="M4 19c3-8 5-8 8-3s5 3 8-5" /><circle cx="4" cy="19" r="2" /><circle cx="12" cy="16" r="2" /><circle cx="20" cy="11" r="2" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5 8 8 0 0 1-3.5-.8L4 20l1.8-4A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" /></>,
    trending: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
    clipboard: <><rect x="5" y="5" width="14" height="16" rx="2" /><path d="M9 5.5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M9 12h6m-6 4h6" /></>,
    progress: <><path d="M4 19a8 8 0 1 1 16 0" /><path d="m12 13 4-4m-4 4-2 2" /><circle cx="12" cy="13" r="1" /></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
    code: <><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14" /></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5m-18 5 9 5 9-5" /></>,
    branch: <><circle cx="6" cy="6" r="3" /><circle cx="18" cy="18" r="3" /><circle cx="18" cy="6" r="3" /><path d="M6 9v3a6 6 0 0 0 6 6h3m-3-12h3" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark"><Icon name="sparkles" size={21} /></div>
      <span>SkillMap <strong>AI</strong></span>
    </div>
  )
}

function Sidebar({ activePage, onNavigate, profileIdentity }) {
  return (
    <aside className="sidebar">
      <Brand />
      <div className="nav-caption">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {navigation.map((item) => (
          <button
            className={`nav-item ${activePage === item.label ? 'active' : ''}`}
            key={item.label}
            onClick={() => onNavigate(item.label)}
            type="button"
          >
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
            {item.label === 'Skill Analysis' && <span className="nav-new">NEW</span>}
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card">
          <div className="help-icon"><Icon name="sparkles" size={18} /></div>
          <strong>Your next step</strong>
          <p>Small steps today, big opportunities tomorrow.</p>
          <button type="button" onClick={() => onNavigate('Learning Roadmap')}>View roadmap <Icon name="arrow" size={15} /></button>
        </div>
        <button
          className="sidebar-user"
          type="button"
          aria-label={`Open Profile for ${profileIdentity.name}`}
          onClick={() => navigateToProfile(onNavigate)}
        >
          <span className="avatar avatar-small">{profileIdentity.initials}</span>
          <span className="sidebar-user-copy">
            <strong>{profileIdentity.name}</strong>
            <span>{profileIdentity.accountLabel}</span>
          </span>
          <Icon name="chevron" size={15} />
        </button>
      </div>
    </aside>
  )
}

function AccountMenu({ identity, sessionStatus, onNavigate, onSignOut, signingOut, signOutError }) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const actions = getAccountMenuActions(sessionStatus)

  useEffect(() => {
    if (!isOpen) return undefined

    function closeOnOutsidePointer(event) {
      if (!containerRef.current?.contains(event.target)) setIsOpen(false)
    }

    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    menuRef.current?.querySelector('[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  function handleMenuKeyDown(event) {
    const items = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])]
    const currentIndex = items.indexOf(document.activeElement)
    if (!items.length) return

    let nextIndex
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length
    if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = items.length - 1
    if (nextIndex !== undefined) {
      event.preventDefault()
      items[nextIndex].focus()
    }
  }

  async function selectAction(action) {
    if (action === 'Sign out') {
      setIsOpen(false)
      const succeeded = await onSignOut()
      if (!succeeded) setIsOpen(true)
      return
    }
    setIsOpen(false)
    navigateToProfile(onNavigate)
  }

  return (
    <div className="account-menu-container" ref={containerRef}>
      <button
        type="button"
        className="profile-button"
        ref={triggerRef}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={identity.isAuthenticated ? `Account menu for ${identity.name}` : 'Account menu'}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className="avatar">{identity.initials}</span>
        <span className="profile-name">{identity.name}</span>
        <Icon name="chevron" size={16} />
      </button>
      {isOpen && (
        <div
          className="account-menu"
          ref={menuRef}
          role="menu"
          aria-label="Account options"
          onKeyDown={handleMenuKeyDown}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false)
          }}
        >
          {actions.map((action) => (
            <button
              className={`account-menu-item ${action === 'Sign out' ? 'account-menu-signout' : ''}`}
              key={action}
              type="button"
              role="menuitem"
              disabled={action === 'Sign out' && signingOut}
              onClick={() => selectAction(action)}
            >
              {action === 'Sign out' && signingOut ? 'Signing out…' : action}
            </button>
          ))}
          {signOutError && <p className="account-menu-error" role="alert">{signOutError}</p>}
        </div>
      )}
    </div>
  )
}

function NotificationCenter({ sessionStatus, onNavigate }) {
  const [isOpen, setIsOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loadStatus, setLoadStatus] = useState(sessionStatus === 'signedIn' ? 'loading' : 'signedOut')
  const [loadError, setLoadError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [actionId, setActionId] = useState('')
  const containerRef = useRef(null)
  const triggerRef = useRef(null)
  const panelRef = useRef(null)
  const unreadBadgeLabel = getNotificationBadgeLabel(unreadCount)
  const panelState = getNotificationPanelState(sessionStatus, loadStatus, notifications)

  useEffect(() => {
    if (sessionStatus !== 'signedIn') return undefined

    const controller = new AbortController()
    async function loadNotifications() {
      setLoadStatus('loading')
      setLoadError('')
      try {
        const response = await fetch(NOTIFICATIONS_API_URL, {
          credentials: 'include',
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load notifications (HTTP ${response.status}).`)
        }
        if (!Array.isArray(body?.data) || !Number.isInteger(body?.unreadCount)) {
          throw new Error('The server returned an unexpected notifications response.')
        }
        setNotifications(body.data)
        setUnreadCount(getNotificationUnreadCount(body.unreadCount))
        setLoadStatus('ready')
      } catch (error) {
        if (error.name !== 'AbortError') {
          setLoadError(getNetworkErrorMessage(error))
          setLoadStatus('error')
        }
      }
    }

    loadNotifications()
    window.addEventListener(NOTIFICATION_REFRESH_EVENT, loadNotifications)
    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATION_REFRESH_EVENT, loadNotifications)
    }
  }, [sessionStatus, retryKey])

  useEffect(() => {
    if (!isOpen) return undefined

    function closeOnOutsidePointer(event) {
      if (!containerRef.current?.contains(event.target)) setIsOpen(false)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    panelRef.current?.querySelector('button')?.focus()
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  async function markRead(notification) {
    if (notification.isRead) return true
    setActionId(notification._id)
    setLoadError('')
    try {
      const response = await fetch(`${NOTIFICATIONS_API_URL}/${encodeURIComponent(notification._id)}/read`, {
        method: 'PATCH',
        credentials: 'include',
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not mark notification as read (HTTP ${response.status}).`)
      }
      setNotifications((current) => markNotificationRead(current, notification._id))
      setUnreadCount((current) => Math.max(0, current - 1))
      return true
    } catch (error) {
      setLoadError(getNetworkErrorMessage(error))
      return false
    } finally {
      setActionId('')
    }
  }

  async function markAllRead() {
    setActionId('all')
    setLoadError('')
    try {
      const response = await fetch(`${NOTIFICATIONS_API_URL}/read-all`, {
        method: 'PATCH',
        credentials: 'include',
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not mark notifications as read (HTTP ${response.status}).`)
      }
      setNotifications((current) => markAllNotificationsRead(current))
      setUnreadCount(0)
    } catch (error) {
      setLoadError(getNetworkErrorMessage(error))
    } finally {
      setActionId('')
    }
  }

  async function openNotification(notification) {
    const marked = await markRead(notification)
    if (!marked) return
    const destination = getNotificationDestination(notification.targetPage)
    setIsOpen(false)
    if (destination) onNavigate(destination)
  }

  return (
    <div
      className="notification-center"
      ref={containerRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false)
      }}
    >
      <button
        type="button"
        className="icon-button notification-button"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls="notification-panel"
        ref={triggerRef}
        onClick={() => {
          setIsOpen((open) => !open)
          if (!isOpen && sessionStatus === 'signedIn') setRetryKey((key) => key + 1)
        }}
      >
        <Icon name="bell" size={20} />
        {unreadBadgeLabel && <span className="notification-badge">{unreadBadgeLabel}</span>}
      </button>
      {isOpen && (
        <section
          className="notification-panel"
          id="notification-panel"
          ref={panelRef}
          role="dialog"
          aria-label="Notifications"
        >
          <header className="notification-panel-header">
            <div>
              <h2>Notifications</h2>
              <span>{unreadCount === 0 ? 'You’re all caught up' : `${unreadCount} unread`}</span>
            </div>
            <div className="notification-panel-actions">
              {unreadCount > 0 && (
                <button type="button" className="notification-text-action" disabled={Boolean(actionId)} onClick={markAllRead}>
                  Mark all as read
                </button>
              )}
              <button type="button" className="notification-close" aria-label="Close notifications" onClick={() => setIsOpen(false)}>×</button>
            </div>
          </header>
          {loadError && panelState !== 'error' && <p className="notification-error" role="alert">{loadError}</p>}
          {panelState === 'session-loading' || panelState === 'loading' ? (
            <p className="notification-state" role="status">Loading notifications…</p>
          ) : panelState === 'signed-out' ? (
            <p className="notification-state">Sign in to view your notifications.</p>
          ) : panelState === 'session-error' ? (
            <p className="notification-state" role="alert">Your account session could not be confirmed. Check your connection and retry.</p>
          ) : panelState === 'error' ? (
            <div className="notification-state notification-state-error" role="alert">
              <p>{loadError}</p>
              <button type="button" className="secondary-button" onClick={() => setRetryKey((key) => key + 1)}>Try again</button>
            </div>
          ) : panelState === 'empty' ? (
            <p className="notification-state">No notifications yet. Activity updates will appear here.</p>
          ) : (
            <ul className="notification-list">
              {notifications.map((notification) => {
                const timestamp = new Date(notification.createdAt)
                const validTimestamp = !Number.isNaN(timestamp.getTime())
                return (
                  <li className={`notification-item ${notification.isRead ? 'is-read' : 'is-unread'}`} key={notification._id}>
                    <button
                      className="notification-content"
                      type="button"
                      disabled={actionId === notification._id}
                      onClick={() => openNotification(notification)}
                    >
                      <span className="notification-item-heading">
                        <strong>{notification.title}</strong>
                        <span className={`notification-unread-label ${notification.isRead ? 'is-read' : ''}`}>
                          {notification.isRead ? 'Read' : 'Unread'}
                        </span>
                      </span>
                      <span className="notification-message">{notification.message}</span>
                      <time dateTime={validTimestamp ? timestamp.toISOString() : undefined}>
                        {validTimestamp ? timestamp.toLocaleString() : 'Time unavailable'}
                      </time>
                    </button>
                    {!notification.isRead && (
                      <button
                        type="button"
                        className="notification-mark-read"
                        aria-label={`Mark ${notification.title} as read`}
                        disabled={Boolean(actionId)}
                        onClick={() => markRead(notification)}
                      >
                        Mark as read
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

function MetricCard({ metric }) {
  return (
    <article className="metric-card">
      <div className={`metric-icon ${metric.color}`}><Icon name={metric.icon} size={20} /></div>
      <div className="metric-label">{metric.label}</div>
      <div className="metric-value">{metric.value}</div>
      <div className="metric-detail">{metric.detail}</div>
    </article>
  )
}

function getApiErrorMessage(body, status) {
  if (status === 409) {
    return 'An account with this email already exists. Try a different email address.'
  }

  if (status === 503) {
    return 'The database is currently unavailable. Please try again shortly.'
  }

  return body?.message || `The request failed (HTTP ${status}). Please try again.`
}

function getNetworkErrorMessage(error) {
  if (error instanceof TypeError || error.message === 'Failed to fetch') {
    return 'Could not reach the SkillMap backend. Check that it is running and that this application is configured with the correct API URL.'
  }

  return error.message || 'The request failed. Please try again.'
}

function formatHistoryDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value))
}

function getOwnerHeaders(headers = {}) {
  let ownerKey = window.localStorage.getItem(OWNER_KEY_STORAGE_KEY)
  if (!ownerKey) {
    ownerKey = window.crypto.randomUUID()
    window.localStorage.setItem(OWNER_KEY_STORAGE_KEY, ownerKey)
  }
  return { ...headers, 'X-SkillMap-Owner': ownerKey }
}

function StudentsPage() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function fetchStudents() {
      setLoading(true)
      setLoadError('')

      try {
        const response = await fetch(STUDENTS_API_URL, { signal: controller.signal })
        const body = await response.json().catch(() => null)

        if (!response.ok) {
          throw new Error(getApiErrorMessage(body, response.status))
        }
        if (!Array.isArray(body?.data)) {
          throw new Error('The server returned an unexpected student list.')
        }

        setStudents(body.data)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setLoadError(getNetworkErrorMessage(error))
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    fetchStudents()
    return () => controller.abort()
  }, [refreshKey])

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')

    const form = event.currentTarget
    const formData = new FormData(form)
    const name = formData.get('name').trim()
    const email = formData.get('email').trim()
    const college = formData.get('college').trim()
    const degree = formData.get('degree').trim()
    const targetRole = formData.get('targetRole').trim()
    const graduationYear = Number(formData.get('graduationYear'))
    const skills = formData.get('skills')
      .split(',')
      .map((skill) => skill.trim())
      .filter(Boolean)

    if (!name || !email || !college || !degree || !targetRole || !formData.get('graduationYear')) {
      setFormError('Please complete all required fields.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Enter a valid email address.')
      return
    }
    if (!Number.isInteger(graduationYear) || graduationYear < 1950 || graduationYear > MAX_GRADUATION_YEAR) {
      setFormError(`Enter a whole graduation year between 1950 and ${MAX_GRADUATION_YEAR}.`)
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch(STUDENTS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, college, degree, graduationYear, targetRole, skills }),
      })
      const body = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(getApiErrorMessage(body, response.status))
      }

      form.reset()
      setShowForm(false)
      setRefreshKey((key) => key + 1)
    } catch (error) {
      setFormError(getNetworkErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="students-page">
      <div className="students-heading">
        <div>
          <span className="section-overline">STUDENT DIRECTORY</span>
          <h2>Students</h2>
          <p className="panel-description">Browse student profiles and add a new registration.</p>
        </div>
        <button className="primary-button students-add-button" type="button" onClick={() => {
          setShowForm((visible) => !visible)
          setFormError('')
        }}>
          {showForm ? 'Close form' : 'Add student'}
        </button>
      </div>

      {showForm && (
        <form className="panel student-form" onSubmit={handleSubmit}>
          <div className="student-form-heading">
            <div><span className="section-overline">NEW PROFILE</span><h3>Register a student</h3></div>
            <span className="form-required-note">* Required</span>
          </div>
          <div className="student-form-grid">
            <label className="form-field">Full name *<input name="name" autoComplete="name" maxLength="100" required /></label>
            <label className="form-field">Email address *<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
            <label className="form-field">College *<input name="college" maxLength="150" required /></label>
            <label className="form-field">Degree *<input name="degree" maxLength="100" placeholder="e.g. Computer Science" required /></label>
            <label className="form-field">Graduation year *<input name="graduationYear" type="number" min="1950" max={MAX_GRADUATION_YEAR} step="1" required /></label>
            <label className="form-field">Target role *<input name="targetRole" maxLength="100" placeholder="e.g. Frontend Developer" required /></label>
            <label className="form-field form-field-wide">Skills <input name="skills" placeholder="Separate skills with commas, e.g. JavaScript, React, Git" /></label>
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="student-form-actions">
            <button className="secondary-button" type="button" onClick={() => {
              setShowForm(false)
              setFormError('')
            }}>Cancel</button>
            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting ? 'Saving…' : 'Register student'}
            </button>
          </div>
        </form>
      )}

      {loading && <div className="panel students-state" role="status">Loading student profiles…</div>}
      {!loading && loadError && (
        <div className="panel students-state students-error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="text-link" onClick={() => setRefreshKey((key) => key + 1)}>Try again <Icon name="arrow" size={15} /></button>
        </div>
      )}
      {!loading && !loadError && students.length === 0 && (
        <div className="panel students-state">
          <div className="empty-state-icon"><Icon name="users" size={24} /></div>
          <h3>No students yet</h3>
          <p>Register the first student to see their profile here.</p>
          {!showForm && <button type="button" className="text-link" onClick={() => setShowForm(true)}>Add a student <Icon name="arrow" size={15} /></button>}
        </div>
      )}
      {!loading && !loadError && students.length > 0 && (
        <div className="students-list">
          {students.map((student) => (
            <article className="panel student-card" key={student._id || student.email}>
              <div className="student-card-heading">
                <div className="student-avatar">{student.name?.trim()?.charAt(0)?.toUpperCase() || '?'}</div>
                <div className="student-identity">
                  <h3>{student.name}</h3>
                  <a href={`mailto:${student.email}`}>{student.email}</a>
                </div>
                <span className="student-year">Class of {student.graduationYear}</span>
              </div>
              <div className="student-details">
                <div><span>COLLEGE</span><strong>{student.college}</strong></div>
                <div><span>DEGREE</span><strong>{student.degree}</strong></div>
                <div><span>TARGET ROLE</span><strong>{student.targetRole}</strong></div>
              </div>
              <div className="student-skills">
                <span className="student-skills-label">SKILLS</span>
                <div className="student-skill-tags">
                  {student.skills?.length
                    ? student.skills.map((skill) => <span key={skill}>{skill}</span>)
                    : <span className="no-skills">No skills added</span>}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function AnalysisPage({ sessionStatus, profile, onProfileChange }) {
  const [roles, setRoles] = useState([])
  const [students, setStudents] = useState([])
  const [studentId, setStudentId] = useState('')
  const [role, setRole] = useState('')
  const [selectedSkills, setSelectedSkills] = useState([])
  const [skillDraft, setSkillDraft] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [loadingRoles, setLoadingRoles] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [studentLoadError, setStudentLoadError] = useState('')
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function fetchRoles() {
      try {
        const response = await fetch(`${SKILL_ANALYSIS_API_URL}/roles`, { signal: controller.signal })
        const body = await response.json().catch(() => null)

        if (!response.ok) {
          throw new Error(body?.message || `Could not load supported roles (HTTP ${response.status}).`)
        }
        if (!Array.isArray(body?.data)) {
          throw new Error('The server returned an unexpected role list.')
        }

        setRoles(body.data)
        setRole(
          body.data.some((supportedRole) => supportedRole.name === profile?.targetRole)
            ? profile.targetRole
            : body.data[0]?.name || '',
        )
        setSelectedSkills(profile?.skills || [])
      } catch (fetchError) {
        if (fetchError.name !== 'AbortError') {
          setError(getNetworkErrorMessage(fetchError))
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingRoles(false)
        }
      }
    }

    fetchRoles()
    return () => controller.abort()
  }, [profile?._id, profile?.skills, profile?.targetRole])

  useEffect(() => {
    const controller = new AbortController()

    async function fetchStudents() {
      try {
        const response = await fetch(STUDENTS_API_URL, { signal: controller.signal })
        const body = await response.json().catch(() => null)

        if (!response.ok) {
          throw new Error(body?.message || `Could not load students (HTTP ${response.status}).`)
        }
        if (!Array.isArray(body?.data)) {
          throw new Error('The server returned an unexpected student list.')
        }

        setStudents(body.data)
      } catch (fetchError) {
        if (fetchError.name !== 'AbortError') {
          setStudentLoadError(getNetworkErrorMessage(fetchError))
        }
      }
    }

    fetchStudents()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function fetchHistory() {
      setHistoryLoading(true)
      setHistoryError('')

      try {
        const response = await fetch(ANALYSIS_HISTORY_API_URL, {
          credentials: 'include',
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)

        if (!response.ok) {
          throw new Error(body?.message || `Could not load analysis history (HTTP ${response.status}).`)
        }
        if (!Array.isArray(body?.data)) {
          throw new Error('The server returned an unexpected analysis history.')
        }

        setHistory(body.data)
      } catch (fetchError) {
        if (fetchError.name !== 'AbortError') {
          setHistoryError(getNetworkErrorMessage(fetchError))
        }
      } finally {
        if (!controller.signal.aborted) {
          setHistoryLoading(false)
        }
      }
    }

    fetchHistory()
    return () => controller.abort()
  }, [historyRefreshKey])

  const selectableSkills = [...new Map(
    roles.flatMap((supportedRole) => supportedRole.skills)
      .map((skill) => [skill.name.trim().replace(/\s+/g, ' ').toLowerCase(), skill.name]),
  ).values()]

  function toggleSkill(skill) {
    const normalizedSkill = skill.trim().replace(/\s+/g, ' ').toLowerCase()
    setSelectedSkills((currentSkills) => (
      currentSkills.some((current) => current.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedSkill)
        ? currentSkills.filter((current) => current.trim().replace(/\s+/g, ' ').toLowerCase() !== normalizedSkill)
        : [...currentSkills, skill]
    ))
    setAnalysis(null)
    setError('')
  }

  function addCustomSkills() {
    const newSkills = skillDraft.split(',').map((skill) => skill.trim().replace(/\s+/g, ' ')).filter(Boolean)
    if (!newSkills.length) return

    setSelectedSkills((currentSkills) => {
      const seen = new Set(currentSkills.map((skill) => skill.toLowerCase()))
      return [...currentSkills, ...newSkills.filter((skill) => {
        const normalizedSkill = skill.toLowerCase()
        if (seen.has(normalizedSkill)) return false
        seen.add(normalizedSkill)
        return true
      })]
    })
    setSkillDraft('')
    setAnalysis(null)
    setError('')
  }

  async function handleAnalyze(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setAnalysis(null)

    try {
      if (sessionStatus === 'signedIn' && profile?.targetRole !== role) {
        if (!profile?._id) {
          throw new Error('Could not confirm your signed-in profile before saving the target role.')
        }
        const profileResponse = await fetch(PROFILE_API_URL, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(getTargetRoleProfilePayload(profile, role)),
        })
        const profileBody = await profileResponse.json().catch(() => null)
        if (!profileResponse.ok) {
          throw new Error(profileBody?.message || `Could not save your target role (HTTP ${profileResponse.status}).`)
        }
        if (profileBody?.data?._id !== profile._id || profileBody.data.targetRole !== role) {
          throw new Error('The server did not confirm your saved target role.')
        }
        onProfileChange(profileBody.data)
      }

      const response = await fetch(SKILL_ANALYSIS_API_URL, {
        method: 'POST',
        credentials: 'include',
        headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          role,
          skills: selectedSkills,
          ...(sessionStatus === 'signedIn'
            ? { studentId: profile?._id }
            : studentId ? { studentId } : {}),
        }),
      })
      const body = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(body?.message || `Analysis failed (HTTP ${response.status}).`)
      }
      if (!body?.data || !Array.isArray(body.data.matchedSkills) || !Array.isArray(body.data.missingSkills)) {
        throw new Error('The server returned an unexpected analysis result.')
      }

      setAnalysis(body.data)
      setHistoryRefreshKey((key) => key + 1)
      dispatchNotificationRefresh()
    } catch (analysisError) {
      setError(getNetworkErrorMessage(analysisError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="analysis-page">
      <div className="analysis-heading">
        <div>
          <span className="section-overline">CAREER PREPARATION</span>
          <h2>Skill gap analysis</h2>
          <p className="panel-description">Compare your self-reported skills with the requirements for a target role.</p>
        </div>
      </div>

      <form className="panel analysis-form" onSubmit={handleAnalyze}>
        <div className="analysis-form-heading">
          <div><span className="section-overline">01 / SET YOUR DIRECTION</span><h3>Choose a target role</h3></div>
        </div>
        {loadingRoles ? (
          <p className="analysis-loading" role="status">Loading supported roles…</p>
        ) : roles.length === 0 ? (
          <p className="analysis-error" role="alert">{error || 'No supported roles are available.'}</p>
        ) : (
          <>
            <label className="form-field analysis-role-field">
              Target role
              <select value={role} onChange={(event) => {
                setRole(event.target.value)
                setAnalysis(null)
                setError('')
              }}>
                {roles.map((supportedRole) => <option key={supportedRole.name} value={supportedRole.name}>{supportedRole.name}</option>)}
              </select>
            </label>
            {sessionStatus === 'signedIn' ? (
              <p className="analysis-inline-note">Running the analysis saves this target role to your signed-in profile.</p>
            ) : (
              <>
                <label className="form-field analysis-role-field">
                  Student (optional)
                  <select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
                    <option value="">Anonymous analysis</option>
                    {students.map((student) => (
                      <option key={student._id} value={student._id}>
                        {student.name} · {student.email}
                      </option>
                    ))}
                  </select>
                </label>
                {studentLoadError && <p className="analysis-inline-note" role="status">{studentLoadError} You can still run an anonymous analysis.</p>}
              </>
            )}
            <div className="analysis-skills-heading">
              <div><span className="section-overline">02 / YOUR CURRENT SKILLS</span><h3>Select or add skills you have</h3></div>
              <span className="selected-count">{selectedSkills.length} selected</span>
            </div>
            <p className="panel-description">Select from the supported skill list, or add your own. Unrecognized skills won’t increase the role match.</p>
            <div className="skill-selector" aria-label="Select current skills">
              {selectableSkills.map((skill) => {
                const isSelected = selectedSkills.some(
                  (selected) => selected.trim().replace(/\s+/g, ' ').toLowerCase() === skill.toLowerCase(),
                )
                return (
                  <button
                    className={`skill-choice ${isSelected ? 'selected' : ''}`}
                    type="button"
                    aria-pressed={isSelected}
                    key={skill}
                    onClick={() => toggleSkill(skill)}
                  >
                    <span className="skill-choice-check">{isSelected ? '✓' : '+'}</span>{skill}
                  </button>
                )
              })}
            </div>
            <div className="custom-skills-entry">
              <label className="form-field" htmlFor="custom-skills">Add another skill (comma-separated)</label>
              <div className="custom-skills-controls">
                <input
                  id="custom-skills"
                  value={skillDraft}
                  onChange={(event) => setSkillDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addCustomSkills()
                    }
                  }}
                  placeholder="e.g. TypeScript, Figma"
                />
                <button type="button" className="secondary-button" onClick={addCustomSkills}>Add</button>
              </div>
            </div>
            {selectedSkills.filter((skill) => !selectableSkills.some(
              (known) => known.toLowerCase() === skill.trim().replace(/\s+/g, ' ').toLowerCase(),
            )).length > 0 && (
              <div className="custom-skill-tags" aria-label="Additional selected skills">
                {selectedSkills.filter((skill) => !selectableSkills.some(
                  (known) => known.toLowerCase() === skill.trim().replace(/\s+/g, ' ').toLowerCase(),
                )).map((skill) => (
                  <button className="custom-skill-tag" type="button" key={skill} onClick={() => toggleSkill(skill)}>
                    {skill}<span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
            {error && <p className="analysis-error" role="alert">{error}</p>}
            <div className="analysis-submit-row">
              <p>The initial score uses your reported skills. Saved career insights also consider passing assessments and roadmap evidence.</p>
              <button className="primary-button analysis-submit" type="submit" disabled={submitting || !role || sessionStatus === 'loading'}>
                {submitting ? 'Analyzing…' : 'Analyze my skills'} <Icon name="arrow" size={16} />
              </button>
            </div>
          </>
        )}
      </form>

      {analysis && (
        <section className="analysis-results" aria-live="polite">
          <div className="analysis-result-summary panel">
            <div className="result-score">
              <div
                className="progress-ring"
                role="progressbar"
                aria-label="Required skills matched"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={analysis.completionPercentage}
                style={{ '--progress-value': `${analysis.completionPercentage}%` }}
              >
                <div><strong>{analysis.completionPercentage}%</strong><span>matched</span></div>
              </div>
            </div>
            <div className="result-summary-copy">
              <span className="section-overline">YOUR PRELIMINARY RESULTS</span>
              <h3>{analysis.role}</h3>
              <p>{analysis.matchedSkillCount} of {analysis.requiredSkillCount} required skills matched.</p>
              <p className="formula-note">Score formula: {analysis.formula}.</p>
            </div>
            <div className="result-counts">
              <span><strong>{analysis.matchedSkills.length}</strong> matched</span>
              <span><strong>{analysis.missingSkills.length}</strong> to explore</span>
            </div>
          </div>

          <div className="analysis-result-columns">
            <section className="panel result-list-panel">
              <div className="result-panel-heading"><span className="result-indicator matched-indicator" /><h3>Matched skills</h3><span className="result-total">{analysis.matchedSkills.length}</span></div>
              {analysis.matchedSkills.length
                ? <ul className="matched-skill-list">{analysis.matchedSkills.map((skill) => <li key={skill}><span>✓</span>{skill}</li>)}</ul>
                : <p className="result-empty">No required skills matched yet. That’s a useful starting point.</p>}
            </section>
            <section className="panel result-list-panel missing-panel">
              <div className="result-panel-heading"><span className="result-indicator missing-indicator" /><h3>Skills to build</h3><span className="result-total">{analysis.missingSkills.length}</span></div>
              {analysis.missingSkills.length
                ? <div className="missing-skill-list">{analysis.missingSkills.map((skill) => (
                  <article className="missing-skill-card" key={skill.name}>
                    <h4>{skill.name}</h4>
                    <p><strong>Why it matters</strong>{skill.whyItMatters}</p>
                    <p><strong>Beginner task</strong>{skill.beginnerTask}</p>
                  </article>
                ))}</div>
                : <p className="result-empty">Every required skill is represented in your self-reported list.</p>}
            </section>
          </div>

          {analysis.unrecognizedSkills.length > 0 && (
            <div className="unrecognized-note">
              <strong>Not counted toward this role:</strong> {analysis.unrecognizedSkills.join(', ')}. These skills aren’t currently in this role’s required-skill list.
            </div>
          )}
          <div className="analysis-disclaimer"><Icon name="sparkles" size={17} /><p>{analysis.disclaimer} Results reflect only the skills you reported and are intended as a learning guide.</p></div>
        </section>
      )}

      <section className="analysis-history">
        <div className="history-heading">
          <div><span className="section-overline">PAST RESULTS</span><h3>Analysis history</h3></div>
          {!historyLoading && !historyError && history.length > 0 && <span className="history-count">{history.length} recent</span>}
        </div>
        {historyLoading && <div className="panel history-state" role="status">Loading analysis history…</div>}
        {!historyLoading && historyError && (
          <div className="panel history-state history-error" role="alert">
            <p>{historyError}</p>
            <button type="button" className="text-link" onClick={() => setHistoryRefreshKey((key) => key + 1)}>Try again <Icon name="arrow" size={15} /></button>
          </div>
        )}
        {!historyLoading && !historyError && history.length === 0 && (
          <div className="panel history-state">Completed analyses will appear here.</div>
        )}
        {!historyLoading && !historyError && history.length > 0 && (
          <div className="history-list">
            {history.map((entry) => (
              <article className="panel history-card" key={entry._id}>
                <div className="history-role">
                  <span className="history-role-icon"><Icon name="sparkles" size={16} /></span>
                  <div><strong>{entry.role}</strong><span>{entry.student?.name || 'Anonymous analysis'}</span></div>
                </div>
                <div className="history-score"><strong>{entry.matchPercentage}%</strong><span>match</span></div>
                <div className="history-counts">
                  <span><strong>{entry.matchedSkills.length}</strong> matched</span>
                  <span><strong>{entry.missingSkills.length}</strong> missing</span>
                </div>
                <time className="history-date" dateTime={entry.createdAt}>
                  {formatHistoryDate(entry.createdAt)}
                </time>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function RoadmapTaskCard({
  task,
  index,
  updating,
  watchingVideoId,
  videoProgress,
  videoProgressLoading,
  sessionStatus,
  onStatusChange,
  onToggleVideo,
  onProgressSessionStart,
  onProgressSave,
  onProgressError,
}) {
  const videos = getYoutubeRecommendations(task.skillName)

  return (
    <article className="panel roadmap-detail-card">
      <div className="roadmap-detail-top">
        <span className={`roadmap-step-number ${task.status === 'completed' ? 'step-complete' : ''}`}>
          {task.status === 'completed' ? '✓' : String(index + 1).padStart(2, '0')}
        </span>
        <div className="roadmap-detail-title">
          <span className="section-overline">SKILL {String(index + 1).padStart(2, '0')}</span>
          <h3>{task.skillName}</h3>
        </div>
        <label className="roadmap-status-control">
          <span className="sr-only">Status for {task.skillName}</span>
          <select
            value={task.status}
            disabled={updating}
            onChange={(event) => onStatusChange(event.target.value)}
          >
            <option value="not_started">Not started</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed — requires assessment or practical evidence</option>
          </select>
        </label>
      </div>
      <section className="roadmap-video-recommendations" aria-label={`YouTube recommendations for ${task.skillName}`}>
        <div className="roadmap-video-heading">
          <h4>Recommended videos</h4>
          <span>Beginner-friendly lessons</span>
        </div>
        {videos.length > 0 ? (
          <div className="roadmap-video-list">
            {videos.map((video) => {
              const savedVideoProgress = videoProgress?.[video.id]
              const savedPosition = savedVideoProgress?.positionSeconds ?? 0
              const videoFinished = savedVideoProgress?.isWatched === true

              return (
                <article className="roadmap-video-card" key={video.id}>
                  <a
                    className="roadmap-video-thumbnail"
                    href={`https://www.youtube.com/watch?v=${video.id}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${video.title} on YouTube`}
                  >
                    <img src={video.thumbnail} alt="" loading="lazy" />
                    <span className="roadmap-video-duration">{video.duration}</span>
                  </a>
                  <div className="roadmap-video-details">
                    <a
                      className="roadmap-video-title"
                      href={`https://www.youtube.com/watch?v=${video.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {video.title}
                    </a>
                    <span>{video.channel} · {video.level} · {video.duration}</span>
                    <button
                      className="roadmap-video-watch"
                      type="button"
                      disabled={sessionStatus === 'loading' || (sessionStatus === 'signedIn' && videoProgressLoading)}
                      aria-expanded={watchingVideoId === video.id}
                      onClick={() => onToggleVideo(video.id)}
                    >
                      {watchingVideoId === video.id
                        ? 'Close video'
                        : savedPosition > 0 && !videoFinished
                          ? 'Resume video'
                          : savedPosition > 0
                            ? 'Watch again'
                            : 'Watch here'}
                    </button>
                  </div>
                  {watchingVideoId === video.id && (
                    <YouTubeProgressPlayer
                      videoId={video.id}
                      title={video.title}
                      initialSeconds={videoFinished ? 0 : savedPosition}
                      authenticated={sessionStatus === 'signedIn'}
                      onProgressSessionStart={onProgressSessionStart}
                      onProgressSave={onProgressSave}
                      onProgressError={onProgressError}
                    />
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <div className="roadmap-video-empty">
            <p>No verified video is available for this skill yet.</p>
            <a href={getYoutubeSearchUrl(task.skillName)} target="_blank" rel="noreferrer">
              <svg
                className="roadmap-video-search-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" />
                <path d="m10 9 5 3-5 3z" fill="#fff" />
              </svg>
              <span>Search YouTube for beginner {task.skillName} tutorials</span>
            </a>
          </div>
        )}
      </section>
      <h4>{task.title}</h4>
      <p>{task.description}</p>
      <div className="roadmap-why"><strong>Why this matters</strong><span>{task.whyItMatters}</span></div>
    </article>
  )
}

function LearningRoadmapPage({ onNavigate, sessionStatus, studentId, profileTargetRole }) {
  const [analyses, setAnalyses] = useState([])
  const [selectedAnalysisId, setSelectedAnalysisId] = useState('')
  const [roadmapData, setRoadmapData] = useState(null)
  const [watchingVideoId, setWatchingVideoId] = useState('')
  const [videoProgressResult, setVideoProgressResult] = useState({ key: '', data: {}, error: '' })
  const [videoProgressRefreshKey, setVideoProgressRefreshKey] = useState(0)
  const [videoPlayerError, setVideoPlayerError] = useState('')
  const [analysesLoading, setAnalysesLoading] = useState(true)
  const [roadmapLoading, setRoadmapLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [updatingTaskId, setUpdatingTaskId] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadErrorSource, setLoadErrorSource] = useState('')
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [skillAssessmentDialog, dispatchSkillAssessment] = useReducer(skillAssessmentDialogReducer, null)
  const assessmentRequestId = useRef(0)
  const [analysesRefreshKey, setAnalysesRefreshKey] = useState(0)
  const [roadmapRefreshKey, setRoadmapRefreshKey] = useState(0)
  const tasks = roadmapData?.tasks || []
  const videoIdsQuery = [...new Set(tasks.flatMap((task) => (
    getYoutubeRecommendations(task.skillName).map((video) => video.id)
  )))].join(',')
  const videoProgressKey = sessionStatus === 'signedIn' && studentId && videoIdsQuery
    ? `${studentId}:${videoIdsQuery}:${videoProgressRefreshKey}`
    : ''
  const videoProgress = videoProgressResult.key === videoProgressKey ? videoProgressResult.data : {}
  const videoProgressLoading = Boolean(videoProgressKey && videoProgressResult.key !== videoProgressKey)
  const videoProgressError = videoProgressResult.key === videoProgressKey ? videoProgressResult.error : ''

  useEffect(() => {
    const controller = new AbortController()

    async function fetchAnalyses() {
      setAnalysesLoading(true)
      setLoadError('')
      setLoadErrorSource('')
      setRoadmapData(null)
      setRoadmapLoading(false)
      try {
        const response = await fetch(`${ROADMAPS_API_URL}/analyses`, {
          credentials: 'include',
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load your analyses (HTTP ${response.status}).`)
        }
        if (!Array.isArray(body?.data)) {
          throw new Error('The server returned an unexpected analysis list.')
        }

        setAnalyses(body.data)
        setSelectedAnalysisId((currentId) => (
          body.data.some((analysis) => analysis._id === currentId) &&
          (!profileTargetRole || body.data.find((analysis) => analysis._id === currentId)?.role === profileTargetRole)
            ? currentId
            : body.data.find((analysis) => analysis.role === profileTargetRole)?._id ||
              (profileTargetRole ? '' : body.data[0]?._id || '')
        ))
      } catch (error) {
        if (error.name !== 'AbortError') {
          setLoadError(getNetworkErrorMessage(error))
          setLoadErrorSource('analyses')
        }
      } finally {
        if (!controller.signal.aborted) setAnalysesLoading(false)
      }
    }

    fetchAnalyses()
    return () => controller.abort()
  }, [analysesRefreshKey, profileTargetRole, sessionStatus, studentId])

  useEffect(() => {
    if (!selectedAnalysisId) return undefined

    const controller = new AbortController()

    async function fetchRoadmap() {
      setRoadmapLoading(true)
      setLoadError('')
      setLoadErrorSource('')
      setActionError('')
      setSuccessMessage('')
      try {
        const response = await fetch(
          `${ROADMAPS_API_URL}?analysisId=${encodeURIComponent(selectedAnalysisId)}`,
          { credentials: 'include', headers: getOwnerHeaders(), signal: controller.signal },
        )
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load the roadmap (HTTP ${response.status}).`)
        }
        setRoadmapData(body?.data || null)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setLoadError(getNetworkErrorMessage(error))
          setLoadErrorSource('roadmap')
        }
      } finally {
        if (!controller.signal.aborted) setRoadmapLoading(false)
      }
    }

    fetchRoadmap()
    return () => controller.abort()
  }, [selectedAnalysisId, roadmapRefreshKey])

  useEffect(() => {
    if (!videoProgressKey) return undefined

    const controller = new AbortController()

    async function loadVideoProgress() {
      try {
        const response = await fetch(
          `${VIDEO_PROGRESS_API_URL}?videoIds=${encodeURIComponent(videoIdsQuery)}`,
          { credentials: 'include', signal: controller.signal },
        )
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load saved video progress (HTTP ${response.status}).`)
        }
        if (
          !Array.isArray(body?.data) ||
          body.data.some((item) => !isValidVideoProgressRecord(item, videoIdsQuery.split(',')))
        ) {
          throw new Error('The server returned unexpected saved video progress.')
        }
        setVideoProgressResult({
          key: videoProgressKey,
          data: mapVideoProgressById(body.data),
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setVideoProgressResult({
            key: videoProgressKey,
            data: {},
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    loadVideoProgress()
    return () => controller.abort()
  }, [videoProgressKey, videoIdsQuery])

  async function createRoadmap() {
    setCreating(true)
    setActionError('')
    setSuccessMessage('')
    try {
      const response = await fetch(ROADMAPS_API_URL, {
        method: 'POST',
        credentials: 'include',
        headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ analysisId: selectedAnalysisId }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        const validationDetails = Array.isArray(body?.details)
          ? body.details
            .filter((detail) => typeof detail?.field === 'string')
            .map((detail) => (
              typeof detail.rule === 'string'
                ? `${detail.field} (${detail.rule})`
                : detail.field
            ))
            .join(', ')
          : ''
        const message = body?.message || `Could not generate the roadmap (HTTP ${response.status}).`
        throw new Error(validationDetails ? `${message} Fields: ${validationDetails}.` : message)
      }
      if (!body?.data) throw new Error('The server did not return the generated roadmap.')

      setRoadmapData(body.data)
      setSuccessMessage('Your learning roadmap is ready and saved.')
      dispatchNotificationRefresh()
    } catch (error) {
      setActionError(getNetworkErrorMessage(error))
    } finally {
      setCreating(false)
    }
  }

  function closeSkillAssessment() {
    assessmentRequestId.current += 1
    dispatchSkillAssessment({ type: 'cancel' })
  }

  async function loadSkillAssessment(task, retry = false) {
    const requestId = assessmentRequestId.current + 1
    assessmentRequestId.current = requestId
    dispatchSkillAssessment({ type: retry ? 'retry' : 'open', task })

    try {
      const response = await fetch(`${ASSESSMENTS_API_URL}/attempts`, {
        method: 'POST',
        credentials: 'include',
        headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          role: roadmapData.role,
          skill: task.skillName,
          taskId: task._id,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not load the ${task.skillName} assessment (HTTP ${response.status}).`)
      }
      const attempt = body?.data
      const validationError = getSkillAssessmentQuestionError(attempt?.questions, task.skillName)
      if (validationError) {
        throw new Error(validationError)
      }
      if (typeof attempt.id !== 'string' || attempt.skill !== task.skillName) {
        throw new Error('The server returned an incomplete assessment attempt. The skill was not completed.')
      }
      if (assessmentRequestId.current === requestId) {
        dispatchSkillAssessment({
          type: 'questions-loaded',
          taskId: task._id,
          attemptId: attempt.id,
          questions: attempt.questions,
        })
      }
    } catch (error) {
      if (assessmentRequestId.current === requestId) {
        dispatchSkillAssessment({
          type: 'load-failed',
          taskId: task._id,
          message: getNetworkErrorMessage(error),
        })
      }
    }
  }

  async function saveSkillCompletion(task, attemptId) {
    dispatchSkillAssessment({ type: 'completion-started' })
    try {
      const response = await fetch(`${ROADMAPS_API_URL}/tasks/${encodeURIComponent(task._id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status: 'completed', assessmentAttemptId: attemptId }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not complete the ${task.skillName} skill (HTTP ${response.status}).`)
      }
      if (!body?.data) throw new Error('The server did not return the updated roadmap.')

      setRoadmapData(body.data)
      setSuccessMessage(`${task.skillName} completed with a passing assessment.`)
      setActionError('')
      dispatchSkillAssessment({ type: 'completed' })
      dispatchNotificationRefresh()
    } catch (error) {
      dispatchSkillAssessment({
        type: 'completion-failed',
        message: getNetworkErrorMessage(error),
      })
    }
  }

  async function submitSkillAssessment(event) {
    event.preventDefault()
    const dialog = skillAssessmentDialog
    if (!dialog) return
    if (!hasAnsweredEverySkillQuestion(dialog)) {
      dispatchSkillAssessment({ type: 'unanswered' })
      return
    }

    dispatchSkillAssessment({ type: 'submit-started' })
    try {
      const response = await fetch(
        `${ASSESSMENTS_API_URL}/attempts/${encodeURIComponent(dialog.attemptId)}/submit`,
        {
          method: 'POST',
          credentials: 'include',
          headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            answers: dialog.questions.map((question) => ({
              questionId: question.id,
              selectedOptionId: dialog.answers[question.id],
            })),
          }),
        },
      )
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not submit the ${dialog.task.skillName} assessment (HTTP ${response.status}).`)
      }
      const result = body?.data
      if (
        typeof result?.id !== 'string' ||
        result.skill !== dialog.task.skillName ||
        typeof result.passed !== 'boolean' ||
        !Number.isInteger(result.correctAnswers) ||
        result.totalQuestions !== 15 ||
        !Number.isInteger(result.percentage) ||
        !Array.isArray(result.feedback) ||
        result.feedback.length !== 15 ||
        !Array.isArray(result.recommendations)
      ) {
        throw new Error('The server returned an incomplete skill assessment result.')
      }
      if (!result.passed) {
        dispatchSkillAssessment({
          type: 'assessment-result',
          result,
          answers: dialog.answers,
        })
        return
      }
      dispatchSkillAssessment({
        type: 'assessment-result',
        result,
        answers: dialog.answers,
      })
      await saveSkillCompletion(dialog.task, result.id)
    } catch (error) {
      dispatchSkillAssessment({
        type: 'submit-failed',
        message: getNetworkErrorMessage(error),
      })
    }
  }

  async function updateTaskStatus(task, status) {
    if (status === 'completed') {
      setActionError('')
      setSuccessMessage('')
      await loadSkillAssessment(task)
      return
    }

    const taskId = task._id
    setUpdatingTaskId(taskId)
    setActionError('')
    setSuccessMessage('')
    try {
      const response = await fetch(`${ROADMAPS_API_URL}/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not update the task (HTTP ${response.status}).`)
      }
      if (!body?.data) throw new Error('The server did not return the updated roadmap.')

      setRoadmapData(body.data)
      setSuccessMessage('Task progress saved.')
    } catch (error) {
      setActionError(getNetworkErrorMessage(error))
    } finally {
      setUpdatingTaskId('')
    }
  }

  async function saveWatchedVideoProgress(progress) {
    const response = await fetch(VIDEO_PROGRESS_API_URL, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(progress),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(body?.message || `Could not save video progress (HTTP ${response.status}).`)
    }
    if (!isValidVideoProgressRecord(body?.data, [progress.videoId])) {
      throw new Error('The server returned unexpected saved video progress.')
    }
    setVideoProgressResult((current) => (
      current.key === videoProgressKey
        ? { ...current, data: { ...current.data, [body.data.videoId]: body.data }, error: '' }
        : current
    ))
  }

  async function onProgressSessionStart(videoId) {
    const response = await fetch(`${VIDEO_PROGRESS_API_URL}/session`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(body?.message || `Could not start video progress tracking (HTTP ${response.status}).`)
    }
    if (
      body?.data?.videoId !== videoId ||
      !Number.isSafeInteger(body.data.playbackSessionVersion) ||
      body.data.playbackSessionVersion < 1
    ) {
      throw new Error('The server returned an invalid video playback session.')
    }
    return body.data.playbackSessionVersion
  }

  const progress = calculateRoadmapProgress(tasks)

  return (
    <div className="roadmap-page">
      <div className="roadmap-page-heading">
        <div>
          <span className="section-overline">YOUR PERSONAL LEARNING PLAN</span>
          <h2>Learning roadmap</h2>
          <p className="panel-description">Turn saved skill gaps and recent assessment results into focused, practical steps.</p>
        </div>
      </div>

      <section className="panel roadmap-controls">
        <label className="form-field" htmlFor="roadmap-analysis">Choose a saved skill analysis</label>
        {analysesLoading ? (
          <p className="analysis-loading" role="status">Loading your saved analyses…</p>
        ) : loadError && loadErrorSource === 'analyses' ? (
          <div className="roadmap-state roadmap-error" role="alert">
            <p>{loadError}</p>
            <button type="button" className="secondary-button" onClick={() => setAnalysesRefreshKey((key) => key + 1)}>Try again</button>
          </div>
        ) : analyses.length === 0 ? (
          <div className="roadmap-state">
            <p>{sessionStatus === 'signedIn'
              ? 'No analyses are saved to your signed-in student profile yet. Run a new skill analysis while signed in to create a roadmap.'
              : 'No analyses are saved to this browser profile yet. Run a new skill analysis to create a private roadmap.'}</p>
            <p className="roadmap-privacy-note">Older analyses created before browser-profile saving was enabled cannot be safely claimed.</p>
            <button type="button" className="primary-button" onClick={() => onNavigate('Skill Analysis')}>
              Start a skill analysis <Icon name="arrow" size={16} />
            </button>
          </div>
        ) : (
          <>
            <select
              id="roadmap-analysis"
              value={selectedAnalysisId}
              onChange={(event) => {
                setRoadmapData(null)
                setWatchingVideoId('')
                setSelectedAnalysisId(event.target.value)
              }}
            >
              {!selectedAnalysisId && profileTargetRole && (
                <option value="" disabled>No saved analysis for {profileTargetRole}</option>
              )}
              {analyses.map((analysis) => (
                <option key={analysis._id} value={analysis._id}>
                  {analysis.role} · {analysis.matchPercentage}% match · {formatHistoryDate(analysis.createdAt)}
                </option>
              ))}
            </select>
            <p className="roadmap-privacy-note">{sessionStatus === 'signedIn'
              ? 'Only analyses linked to your signed-in student profile are available here.'
              : 'Only analyses saved from this browser profile are available here.'}</p>
          </>
        )}
      </section>

      {roadmapLoading && <div className="panel roadmap-state" role="status">Loading roadmap…</div>}

      {!analysesLoading && loadError && loadErrorSource === 'roadmap' && (
        <div className="panel roadmap-state roadmap-error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="secondary-button" onClick={() => setRoadmapRefreshKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      {!analysesLoading && !loadError && analyses.length > 0 && !selectedAnalysisId && (
        <section className="panel roadmap-empty">
          <span className="section-overline">TARGET ROLE CHANGED</span>
          <h3>No saved analysis for {profileTargetRole}</h3>
          <p className="panel-description">
            Your earlier analyses and roadmaps are still saved. Run a new analysis for this role to build a matching roadmap.
          </p>
          <button type="button" className="primary-button" onClick={() => onNavigate('Skill Analysis')}>
            Analyze my skills <Icon name="arrow" size={16} />
          </button>
        </section>
      )}

      {!analysesLoading && !loadError && analyses.length > 0 && selectedAnalysisId && !roadmapLoading && !roadmapData && (
        <section className="panel roadmap-empty">
          <span className="section-overline">READY WHEN YOU ARE</span>
          <h3>Build a roadmap from this analysis</h3>
          <p className="panel-description">
            Tasks use this analysis, recent assessment outcomes, prerequisite order, and the existing beginner learning guidance.
          </p>
          <button type="button" className="primary-button" onClick={createRoadmap} disabled={creating}>
            {creating ? 'Generating…' : 'Generate my roadmap'} <Icon name="arrow" size={16} />
          </button>
        </section>
      )}

      {!roadmapLoading && roadmapData && (
        <>
          <section className="panel roadmap-progress-panel">
            <div className="roadmap-progress-heading">
              <div>
                <span className="section-overline">TARGET ROLE</span>
                <h3>{roadmapData.role}</h3>
                <p>{progress.completedTasks} of {progress.totalTasks} tasks completed</p>
              </div>
              <strong className="roadmap-percentage">{progress.completionPercentage}%</strong>
            </div>
            <div
              className="roadmap-progress-track"
              role="progressbar"
              aria-label="Roadmap completion"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={progress.completionPercentage}
            >
              <span style={{ width: `${progress.completionPercentage}%` }} />
            </div>
          </section>

          {sessionStatus === 'signedOut' && (
            <p className="roadmap-video-feedback">
              Sign in to save video positions and resume lessons on this account.
              {' '}
              <button type="button" className="roadmap-video-sign-in" onClick={() => onNavigate('Profile')}>
                Sign in
              </button>
            </p>
          )}
          {sessionStatus === 'loading' && (
            <p className="roadmap-video-feedback" role="status">Checking sign-in status for saved video progress…</p>
          )}
          {sessionStatus === 'error' && (
            <p className="roadmap-video-feedback roadmap-error" role="alert">
              Could not verify your sign-in, so video progress cannot be saved.
              {' '}
              <button type="button" className="roadmap-video-sign-in" onClick={() => onNavigate('Profile')}>
                Check account
              </button>
            </p>
          )}
          {videoProgressLoading && (
            <p className="roadmap-video-feedback" role="status">Loading saved video positions…</p>
          )}
          {videoProgressError && (
            <p className="roadmap-video-feedback roadmap-error" role="alert">
              {videoProgressError}
              {' '}
              <button
                type="button"
                className="roadmap-video-sign-in"
                onClick={() => setVideoProgressRefreshKey((key) => key + 1)}
              >
                Retry
              </button>
            </p>
          )}
          {videoPlayerError && (
            <p className="roadmap-video-feedback roadmap-error" role="alert">{videoPlayerError}</p>
          )}

          {tasks.length > 0 ? (
            <section className="roadmap-task-list" aria-label="Roadmap tasks grouped by skill">
              {tasks.map((task, index) => (
                <RoadmapTaskCard
                  key={task._id}
                  task={task}
                  index={index}
                  updating={updatingTaskId === task._id}
                  watchingVideoId={watchingVideoId}
                  videoProgress={videoProgress}
                  videoProgressLoading={videoProgressLoading}
                  sessionStatus={sessionStatus}
                  onToggleVideo={(videoId) => {
                    setVideoPlayerError('')
                    setWatchingVideoId((currentId) => currentId === videoId ? '' : videoId)
                  }}
                  onProgressSave={saveWatchedVideoProgress}
                  onProgressSessionStart={onProgressSessionStart}
                  onProgressError={setVideoPlayerError}
                  onStatusChange={(status) => updateTaskStatus(task, status)}
                />
              ))}
            </section>
          ) : (
            <div className="panel roadmap-state">
              This analysis has no missing required skills, so there are no roadmap tasks to complete.
            </div>
          )}
        </>
      )}

      {(actionError || successMessage) && (
        <p className={`roadmap-feedback ${actionError ? 'roadmap-error' : 'roadmap-success'}`} role={actionError ? 'alert' : 'status'}>
          {actionError || successMessage}
        </p>
      )}
      {skillAssessmentDialog && (
        <div className="skill-assessment-backdrop">
          <section
            className="panel skill-assessment-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="skill-assessment-title"
          >
            <header className="skill-assessment-heading">
              <div>
                <span className="section-overline">SKILL COMPLETION CHECK</span>
                <h2 id="skill-assessment-title">{skillAssessmentDialog.task.skillName} assessment</h2>
                <p>Answer every question. Your result is scored and saved securely.</p>
              </div>
              <button
                className="secondary-button"
                type="button"
                disabled={skillAssessmentDialog.submitting}
                onClick={closeSkillAssessment}
              >
                Cancel
              </button>
            </header>
            {skillAssessmentDialog.loading ? (
              <p className="history-state" role="status">Loading {skillAssessmentDialog.task.skillName} assessment…</p>
            ) : skillAssessmentDialog.error && skillAssessmentDialog.questions.length === 0 ? (
              <div className="history-state history-error" role="alert">
                <p>{skillAssessmentDialog.error}</p>
                {sessionStatus === 'signedOut' && (
                  <button className="text-link" type="button" onClick={() => onNavigate('Profile')}>
                    Sign in to start an assessment
                  </button>
                )}
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => loadSkillAssessment(skillAssessmentDialog.task, true)}
                >
                  Retry loading assessment
                </button>
              </div>
            ) : (
              <form onSubmit={submitSkillAssessment}>
                {skillAssessmentDialog.error && (
                  <p className="history-state history-error" role="alert">{skillAssessmentDialog.error}</p>
                )}
                <p className="assessment-unanswered" role="status">
                  {15 - getUnansweredSkillQuestionCount(skillAssessmentDialog)} of 15 answered ·{' '}
                  {getUnansweredSkillQuestionCount(skillAssessmentDialog)} unanswered
                </p>
                {skillAssessmentDialog.questions.map((question, index) => (
                  <fieldset className="assessment-question" key={question.id}>
                    <legend>
                      <span className="section-overline">Question {index + 1} of 15 · {question.skill}</span>
                      {question.prompt}
                    </legend>
                    <div className="assessment-options">
                      {question.options.map((option) => (
                        <label
                          className={`assessment-option ${skillAssessmentDialog.answers[question.id] === option.id ? 'selected' : ''}`}
                          key={option.id}
                        >
                          <input
                            type="radio"
                            name={`skill-assessment-${question.id}`}
                            value={option.id}
                            checked={skillAssessmentDialog.answers[question.id] === option.id}
                            disabled={skillAssessmentDialog.submitting || Boolean(skillAssessmentDialog.result)}
                            onChange={() => dispatchSkillAssessment({
                              type: 'answer',
                              questionId: question.id,
                              optionId: option.id,
                            })}
                          />
                          <span>{option.text}</span>
                        </label>
                      ))}
                    </div>
                    {skillAssessmentDialog.result?.feedback?.find((item) => item.questionId === question.id && !item.isCorrect) && (
                      <p className="assessment-answer-feedback">
                        <strong>
                          Correct answer:{' '}
                          {skillAssessmentDialog.result.feedback.find((item) => item.questionId === question.id).correctAnswer}
                        </strong>
                        <span>{skillAssessmentDialog.result.feedback.find((item) => item.questionId === question.id).explanation}</span>
                      </p>
                    )}
                  </fieldset>
                ))}
                {skillAssessmentDialog.result && (
                  <p className={`assessment-result ${skillAssessmentDialog.result.passed ? '' : 'assessment-result-failed'}`} role="status">
                    <strong>
                      {skillAssessmentDialog.completionError
                        ? `Passed: ${skillAssessmentDialog.result.correctAnswers}/15 (${skillAssessmentDialog.result.percentage}%).`
                        : skillAssessmentDialog.result.passed
                          ? `PASS — ${skillAssessmentDialog.result.correctAnswers}/15 (${skillAssessmentDialog.result.percentage}%).`
                          : `FAIL — ${skillAssessmentDialog.result.correctAnswers}/15 (${skillAssessmentDialog.result.percentage}%).`}
                    </strong>
                    {skillAssessmentDialog.completionError && (
                      <span>{skillAssessmentDialog.completionError}</span>
                    )}
                    {!skillAssessmentDialog.result.passed && (
                      <span>A passing score is required. Retry when you’re ready.</span>
                    )}
                  </p>
                )}
                {skillAssessmentDialog.result?.recommendations?.length > 0 && (
                  <section className="assessment-recommendations" aria-label="Recommended lessons based on your results">
                    <strong>Recommended lessons for missed objectives</strong>
                    {skillAssessmentDialog.result.recommendations.map((recommendation) => (
                      <a
                        href={getYoutubeSearchUrl(recommendation.skill, recommendation.title)}
                        key={`${recommendation.skill}-${recommendation.objective}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {recommendation.title}
                      </a>
                    ))}
                  </section>
                )}
                <div className="skill-assessment-actions">
                  {skillAssessmentDialog.completionError ? (
                    <button
                      className="primary-button assessment-submit"
                      type="button"
                      disabled={skillAssessmentDialog.submitting}
                      onClick={() => saveSkillCompletion(
                        skillAssessmentDialog.task,
                        skillAssessmentDialog.result.id,
                      )}
                    >
                      {skillAssessmentDialog.submitting ? 'Saving…' : 'Save skill completion'}
                    </button>
                  ) : skillAssessmentDialog.result?.passed ? (
                    <span className="skill-assessment-saving" role="status">Saving completed skill…</span>
                  ) : skillAssessmentDialog.result ? (
                    <button
                      className="primary-button assessment-submit"
                      type="button"
                      onClick={() => loadSkillAssessment(skillAssessmentDialog.task, true)}
                    >
                      Retry assessment
                    </button>
                  ) : (
                    <button
                      className="primary-button assessment-submit"
                      type="submit"
                      disabled={skillAssessmentDialog.submitting || !hasAnsweredEverySkillQuestion(skillAssessmentDialog)}
                    >
                      {skillAssessmentDialog.submitting ? 'Submitting…' : 'Submit Assessment'}
                    </button>
                  )}
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function AssessmentsPage() {
  const [roles, setRoles] = useState([])
  const [role, setRole] = useState('')
  const [setupResult, setSetupResult] = useState(null)
  const [setupRefreshKey, setSetupRefreshKey] = useState(0)
  const [questionResult, setQuestionResult] = useState(null)
  const [questionRefreshKey, setQuestionRefreshKey] = useState(0)
  const [answers, setAnswers] = useState({})
  const [submissionResult, setSubmissionResult] = useState(null)
  const [submissionError, setSubmissionError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [historyResult, setHistoryResult] = useState(null)
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadSetup() {
      try {
        const [rolesResponse, analysesResponse] = await Promise.all([
          fetch(`${SKILL_ANALYSIS_API_URL}/roles`, { signal: controller.signal }),
          fetch(ANALYSIS_HISTORY_API_URL, {
            credentials: 'include',
            headers: getOwnerHeaders(),
            signal: controller.signal,
          }),
        ])
        const [rolesBody, analysesBody] = await Promise.all([
          rolesResponse.json().catch(() => null),
          analysesResponse.json().catch(() => null),
        ])
        if (!rolesResponse.ok) {
          throw new Error(rolesBody?.message || `Could not load supported roles (HTTP ${rolesResponse.status}).`)
        }
        if (!analysesResponse.ok) {
          throw new Error(analysesBody?.message || `Could not load your saved analyses (HTTP ${analysesResponse.status}).`)
        }
        if (!Array.isArray(rolesBody?.data) || !Array.isArray(analysesBody?.data)) {
          throw new Error('The server returned unexpected assessment setup data.')
        }

        const availableRoles = rolesBody.data.filter((supportedRole) => typeof supportedRole?.name === 'string')
        const latestRole = analysesBody.data[0]?.role
        setRoles(availableRoles)
        setRole((currentRole) => (
          availableRoles.some((supportedRole) => supportedRole.name === currentRole)
            ? currentRole
            : availableRoles.some((supportedRole) => supportedRole.name === latestRole)
              ? latestRole
              : availableRoles[0]?.name || ''
        ))
        setSetupResult({ refreshKey: setupRefreshKey, error: '' })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSetupResult({ refreshKey: setupRefreshKey, error: getNetworkErrorMessage(error) })
        }
      }
    }

    loadSetup()
    return () => controller.abort()
  }, [setupRefreshKey])

  const setupIsCurrent = setupResult?.refreshKey === setupRefreshKey
  const setupLoading = !setupIsCurrent
  const setupError = setupIsCurrent ? setupResult.error : ''

  useEffect(() => {
    if (!role || setupError) return undefined
    const controller = new AbortController()

    async function loadQuestions() {
      try {
        const response = await fetch(
          `${ASSESSMENTS_API_URL}/questions?role=${encodeURIComponent(role)}`,
          { headers: getOwnerHeaders(), signal: controller.signal },
        )
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load assessment questions (HTTP ${response.status}).`)
        }
        if (
          !Array.isArray(body?.data) ||
          body.data.some((question) =>
            typeof question?.id !== 'string' ||
            typeof question?.skill !== 'string' ||
            typeof question?.prompt !== 'string' ||
            Object.hasOwn(question, 'correctOptionId') ||
            !Array.isArray(question?.options) ||
            question.options.some((option) => typeof option?.id !== 'string' || typeof option?.text !== 'string'))
        ) {
          throw new Error('The server returned unexpected assessment questions.')
        }
        setQuestionResult({
          role,
          refreshKey: questionRefreshKey,
          data: body.data,
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setQuestionResult({
            role,
            refreshKey: questionRefreshKey,
            data: null,
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    loadQuestions()
    return () => controller.abort()
  }, [role, questionRefreshKey, setupError])

  useEffect(() => {
    const controller = new AbortController()

    async function loadHistory() {
      try {
        const response = await fetch(`${ASSESSMENTS_API_URL}/history`, {
          credentials: 'include',
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load assessment history (HTTP ${response.status}).`)
        }
        if (
          !Number.isInteger(body?.count) ||
          body.count < 0 ||
          !Array.isArray(body?.data) ||
          body.data.some((attempt) =>
            typeof attempt?.id !== 'string' ||
            typeof attempt?.role !== 'string' ||
            !Number.isInteger(attempt?.percentage) ||
            !Number.isInteger(attempt?.correctAnswers) ||
            !Number.isInteger(attempt?.totalQuestions) ||
            (attempt?.skill !== undefined && typeof attempt.skill !== 'string') ||
            (attempt?.passed !== undefined && typeof attempt.passed !== 'boolean') ||
            Number.isNaN(Date.parse(attempt?.completedAt)))
        ) {
          throw new Error('The server returned unexpected assessment history.')
        }
        setHistoryResult({
          refreshKey: historyRefreshKey,
          count: body.count,
          data: body.data,
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setHistoryResult({
            refreshKey: historyRefreshKey,
            count: null,
            data: [],
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    loadHistory()
    return () => controller.abort()
  }, [historyRefreshKey])

  const questionsAreCurrent = questionResult?.role === role &&
    questionResult.refreshKey === questionRefreshKey
  const questionsLoading = Boolean(role && !setupError && !questionsAreCurrent)
  const questions = questionsAreCurrent ? questionResult.data || [] : []
  const questionError = questionsAreCurrent ? questionResult.error : ''
  const historyIsCurrent = historyResult?.refreshKey === historyRefreshKey
  const historyLoading = !historyIsCurrent
  const historyError = historyIsCurrent ? historyResult.error : ''
  const history = historyIsCurrent ? historyResult.data : []
  const answeredAllQuestions = questions.length > 0 &&
    questions.every((question) => typeof answers[question.id] === 'string')

  async function submitAnswers(event) {
    event.preventDefault()
    setSubmissionError('')
    setSubmissionResult(null)
    if (!answeredAllQuestions) {
      setSubmissionError('Answer every question before submitting your assessment.')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch(ASSESSMENTS_API_URL, {
        method: 'POST',
        credentials: 'include',
        headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          role,
          answers: questions.map((question) => ({
            questionId: question.id,
            selectedOptionId: answers[question.id],
          })),
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not submit your assessment (HTTP ${response.status}).`)
      }
      setHistoryRefreshKey((key) => key + 1)
      const resultError = getAssessmentSubmissionResultError(body?.data, questions)
      if (resultError) throw new Error(resultError)
      setSubmissionResult(body.data)
      dispatchNotificationRefresh()
    } catch (error) {
      setSubmissionError(getNetworkErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="analysis-page">
      <div className="analysis-heading">
        <div>
          <span className="section-overline">SKILLS CHECK</span>
          <h2>Assessments</h2>
          <p className="panel-description">Answer role-specific questions. Your knowledge-check result is scored and saved to this browser profile; it is not a certification.</p>
        </div>
      </div>

      <section className="panel assessment-form">
        <label className="form-field" htmlFor="assessment-role">Target role</label>
        {setupLoading ? (
          <p className="history-state" role="status">Loading supported roles and your latest analysis…</p>
        ) : setupError ? (
          <div className="history-state history-error" role="alert">
            <p>{setupError}</p>
            <button type="button" className="secondary-button" onClick={() => setSetupRefreshKey((key) => key + 1)}>Try again</button>
          </div>
        ) : roles.length === 0 ? (
          <p className="history-state">No supported target roles are available.</p>
        ) : (
          <select
            id="assessment-role"
            className="assessment-role-select"
            value={role}
            disabled={submitting}
            onChange={(event) => {
              setRole(event.target.value)
              setAnswers({})
              setSubmissionResult(null)
              setSubmissionError('')
            }}
          >
            {roles.map((supportedRole) => (
              <option key={supportedRole.name} value={supportedRole.name}>{supportedRole.name}</option>
            ))}
          </select>
        )}

        {!setupLoading && !setupError && roles.length > 0 && (
          <>
            {questionsLoading && <p className="history-state" role="status">Loading assessment questions…</p>}
            {questionError && (
              <div className="history-state history-error" role="alert">
                <p>{questionError}</p>
                <button type="button" className="secondary-button" onClick={() => setQuestionRefreshKey((key) => key + 1)}>Try again</button>
              </div>
            )}
            {!questionsLoading && !questionError && questions.length === 0 && (
              <p className="history-state">No assessment questions are available for this role yet.</p>
            )}
            {questions.length > 0 && (
              <form onSubmit={submitAnswers}>
                <div className="assessment-question-list">
                  {questions.map((question, index) => {
                    const feedback = submissionResult?.feedback.find((answer) => answer.questionId === question.id)
                    return (
                      <fieldset
                        className={`assessment-question ${feedback ? (feedback.isCorrect ? 'assessment-question-correct' : 'assessment-question-incorrect') : ''}`}
                        key={question.id}
                      >
                        <legend><span className="section-overline">{question.skill} · QUESTION {index + 1}</span>{question.prompt}</legend>
                        {!feedback ? (
                          <div className="assessment-options">
                            {question.options.map((option) => (
                              <label
                                className={`assessment-option ${answers[question.id] === option.id ? 'selected' : ''}`}
                                key={option.id}
                              >
                                <input
                                  type="radio"
                                  name={`assessment-${question.id}`}
                                  value={option.id}
                                  checked={answers[question.id] === option.id}
                                  disabled={submitting}
                                  onChange={() => {
                                    setAnswers((current) => ({ ...current, [question.id]: option.id }))
                                    setSubmissionResult(null)
                                    setSubmissionError('')
                                  }}
                                />
                                <span>{option.text}</span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <div className="assessment-answer-feedback">
                            <p className={`assessment-answer-line ${feedback.isCorrect ? 'answer-correct' : 'answer-incorrect'}`}>
                              <strong>{feedback.isCorrect ? '✓ Correct — your answer' : '✗ Your answer'}</strong>
                              <span>{feedback.selectedAnswer}</span>
                            </p>
                            <p className="assessment-answer-line answer-correct">
                              <strong>✓ Correct answer</strong>
                              <span>{feedback.correctAnswer}</span>
                            </p>
                            <p className="assessment-explanation"><strong>Why:</strong> {feedback.explanation}</p>
                          </div>
                        )}
                      </fieldset>
                    )
                  })}
                </div>
                {submissionError && <p className="form-error" role="alert">{submissionError}</p>}
                {submissionResult && (
                  <div className="assessment-result" role="status">
                    <strong>Assessment completed</strong>
                    <span>{submissionResult.correctAnswers} of {submissionResult.totalQuestions} correct · {submissionResult.percentage}%</span>
                  </div>
                )}
                <div className="assessment-submit-row">
                  {submissionResult ? (
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => {
                        setAnswers({})
                        setSubmissionResult(null)
                        setSubmissionError('')
                        setQuestionRefreshKey((key) => key + 1)
                      }}
                    >
                      Retake assessment
                    </button>
                  ) : (
                    <>
                      <button className="primary-button assessment-submit" type="submit" disabled={submitting || !answeredAllQuestions}>
                        {submitting ? 'Submitting…' : 'Submit assessment'} <Icon name="arrow" size={16} />
                      </button>
                      {!answeredAllQuestions && <span>Answer every question to submit.</span>}
                    </>
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </section>

      <section className="analysis-page">
        <div className="history-heading">
          <div><span className="section-overline">SAVED RESULTS</span><h3>Assessment history</h3></div>
          {historyIsCurrent && !historyError && <span className="history-count">{historyResult.count} completed</span>}
        </div>
        {historyLoading ? (
          <div className="panel history-state" role="status">Loading your assessment history…</div>
        ) : historyError ? (
          <div className="panel history-state history-error" role="alert">
            <p>{historyError}</p>
            <button type="button" className="secondary-button" onClick={() => setHistoryRefreshKey((key) => key + 1)}>Try again</button>
          </div>
        ) : history.length === 0 ? (
          <div className="panel history-state">No completed assessments yet. Submit an assessment to save your first result.</div>
        ) : (
          <div className="history-list">
            {history.map((attempt) => (
              <article className="panel history-card" key={attempt.id}>
                <div className="history-role">
                  <span className="history-role-icon"><Icon name="clipboard" size={17} /></span>
                  <div><strong>{attempt.role}</strong><span>Completed assessment</span></div>
                </div>
                <div className="history-score"><strong>{attempt.percentage}%</strong><span>score</span></div>
                <span className="history-counts">{attempt.correctAnswers} of {attempt.totalQuestions} correct</span>
                <time className="history-date" dateTime={attempt.completedAt}>{formatHistoryDate(attempt.completedAt)}</time>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function ProfilePage({ profile, sessionStatus, sessionError, onProfileChange }) {
  const [draft, setDraft] = useState(null)
  const [roles, setRoles] = useState([])
  const [rolesLoading, setRolesLoading] = useState(true)
  const [rolesError, setRolesError] = useState('')
  const [editing, setEditing] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [authDraft, setAuthDraft] = useState({
    name: '',
    email: '',
    college: '',
    degree: '',
    graduationYear: '',
    targetRole: '',
    skills: '',
    password: '',
  })
  const [formError, setFormError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadRoles() {
      setRolesError('')
      try {
        const rolesResponse = await fetch(`${SKILL_ANALYSIS_API_URL}/roles`, { signal: controller.signal })
        const rolesBody = await rolesResponse.json().catch(() => null)
        if (!rolesResponse.ok || !Array.isArray(rolesBody?.data)) {
          setRolesError(rolesBody?.message || 'Could not load supported career roles.')
        } else {
          setRoles(rolesBody.data.filter((role) => typeof role?.name === 'string').map((role) => role.name))
        }
      } catch (error) {
        if (error.name !== 'AbortError') setRolesError(getNetworkErrorMessage(error))
      } finally {
        if (!controller.signal.aborted) setRolesLoading(false)
      }
    }

    loadRoles()
    return () => controller.abort()
  }, [])

  function updateDraft(setter, field, value) {
    setter((current) => ({ ...current, [field]: value }))
    setFormError('')
    setSuccessMessage('')
  }

  async function submitAuth(event) {
    event.preventDefault()
    setFormError('')
    setSuccessMessage('')

    if (authMode === 'register') {
      const validationError = validateProfileDraft(authDraft, roles)
      if (validationError) {
        setFormError(validationError)
        return
      }
      if (authDraft.password.length < 12 || authDraft.password.length > 128) {
        setFormError('Password must be between 12 and 128 characters.')
        return
      }
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authDraft.email.trim())) {
        setFormError('Enter a valid email address.')
        return
      }
      if (!authDraft.password) {
        setFormError('Enter your password.')
        return
      }
    }

    setSaving(true)
    try {
      const payload = authMode === 'register'
        ? { ...getProfilePayload(authDraft), password: authDraft.password }
        : { email: authDraft.email.trim().toLowerCase(), password: authDraft.password }
      const response = await fetch(`${AUTH_API_URL}/${authMode}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not ${authMode === 'register' ? 'create your account' : 'sign in'} (HTTP ${response.status}).`)
      }
      if (!body?.data || typeof body.data._id !== 'string') {
        throw new Error('The server did not return your saved profile.')
      }
      onProfileChange(body.data)
      setDraft(getProfileDraft(body.data))
      setAuthDraft((current) => ({ ...current, password: '' }))
      setFormError('')
    } catch (error) {
      setFormError(getNetworkErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    setFormError('')
    setSuccessMessage('')
    const validationError = validateProfileDraft(draft, roles)
    if (validationError) {
      setFormError(validationError)
      return
    }

    setSaving(true)
    try {
      const response = await fetch(PROFILE_API_URL, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(getProfilePayload(draft)),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not save your profile (HTTP ${response.status}).`)
      }
      if (!body?.data || body.data._id !== profile._id) {
        throw new Error('The server did not return your updated profile.')
      }
      onProfileChange(body.data)
      setDraft(getProfileDraft(body.data))
      setEditing(false)
      setSuccessMessage('Your profile changes have been saved.')
    } catch (error) {
      setFormError(getNetworkErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  function renderProfileFields(formDraft, setFormDraft) {
    return (
      <div className="profile-form-grid">
        <label className="form-field">Full name *
          <input autoComplete="name" maxLength="100" required value={formDraft.name} onChange={(event) => updateDraft(setFormDraft, 'name', event.target.value)} />
        </label>
        <label className="form-field">Email address *
          <input type="email" autoComplete="email" maxLength="254" required value={formDraft.email} onChange={(event) => updateDraft(setFormDraft, 'email', event.target.value)} />
        </label>
        <label className="form-field">College name *
          <input maxLength="150" required value={formDraft.college} onChange={(event) => updateDraft(setFormDraft, 'college', event.target.value)} />
        </label>
        <label className="form-field">Degree *
          <input maxLength="100" required value={formDraft.degree} onChange={(event) => updateDraft(setFormDraft, 'degree', event.target.value)} />
        </label>
        <label className="form-field">Graduation year *
          <input type="number" min="1950" max={MAX_PROFILE_GRADUATION_YEAR} step="1" required value={formDraft.graduationYear} onChange={(event) => updateDraft(setFormDraft, 'graduationYear', event.target.value)} />
        </label>
        <label className="form-field">Target career role *
          <select required value={formDraft.targetRole} onChange={(event) => updateDraft(setFormDraft, 'targetRole', event.target.value)}>
            <option value="" disabled>Select a supported role</option>
            {roles.map((role) => <option key={role} value={role}>{role}</option>)}
          </select>
        </label>
        <label className="form-field profile-field-wide">Skills
          <input value={formDraft.skills} placeholder="Separate skills with commas" onChange={(event) => updateDraft(setFormDraft, 'skills', event.target.value)} />
        </label>
      </div>
    )
  }

  if (sessionStatus === 'loading' || rolesLoading) {
    return <div className="panel profile-state" role="status">Loading your profile…</div>
  }
  if (sessionStatus === 'error') {
    return (
      <div className="panel profile-state profile-error" role="alert">
        <p>{sessionError || 'Could not confirm your account session.'}</p>
      </div>
    )
  }

  return (
    <div className="profile-page">
      {profile ? (
        <section className="panel profile-card">
          <div className="profile-page-heading">
            <div>
              <span className="section-overline">YOUR ACCOUNT</span>
              <h2>Personal profile</h2>
              <p className="panel-description">Your saved student and career information.</p>
            </div>
            <div className="profile-actions">
              {!editing && <button type="button" className="secondary-button" onClick={() => { setDraft(getProfileDraft(profile)); setEditing(true); setFormError(''); setSuccessMessage('') }}>Edit Profile</button>}
            </div>
          </div>
          {rolesError && <p className="profile-notice" role="status">{rolesError} Role editing will be unavailable until roles load.</p>}
          {editing ? (
            <form onSubmit={saveProfile}>
              {renderProfileFields(draft, setDraft)}
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="profile-actions profile-form-actions">
                <button className="secondary-button" type="button" disabled={saving} onClick={() => { setDraft(getProfileDraft(profile)); setEditing(false); setFormError('') }}>Cancel</button>
                <button className="primary-button" type="submit" disabled={saving || roles.length === 0}>{saving ? 'Saving…' : 'Save Changes'}</button>
              </div>
            </form>
          ) : (
            <>
              <dl className="profile-details">
                <div><dt>Full name</dt><dd>{profile.name}</dd></div>
                <div><dt>Email address</dt><dd>{profile.email}</dd></div>
                <div><dt>College name</dt><dd>{profile.college}</dd></div>
                <div><dt>Degree</dt><dd>{profile.degree}</dd></div>
                <div><dt>Graduation year</dt><dd>{profile.graduationYear}</dd></div>
                <div><dt>Target career role</dt><dd>{profile.targetRole}</dd></div>
                <div className="profile-detail-wide"><dt>Skills</dt><dd>{profile.skills.length ? profile.skills.join(', ') : 'No skills added yet'}</dd></div>
              </dl>
              {successMessage && <p className="profile-success" role="status">{successMessage}</p>}
            </>
          )}
        </section>
      ) : (
        <section className="panel profile-card profile-auth-card">
          <div className="profile-page-heading">
            <div>
              <span className="section-overline">{authMode === 'register' ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}</span>
              <h2>{authMode === 'register' ? 'Create your profile' : 'Sign in to your profile'}</h2>
              <p className="panel-description">{authMode === 'register' ? 'Your profile is saved securely and available after you sign in.' : 'Sign in to view and manage your saved profile.'}</p>
            </div>
          </div>
          {rolesError && authMode === 'register' && <p className="profile-notice" role="alert">{rolesError}</p>}
          <form onSubmit={submitAuth}>
            {authMode === 'register' && renderProfileFields(authDraft, setAuthDraft)}
            {authMode === 'login' && (
              <label className="form-field profile-login-email">Email address *
                <input type="email" autoComplete="email" required value={authDraft.email} onChange={(event) => updateDraft(setAuthDraft, 'email', event.target.value)} />
              </label>
            )}
            <label className="form-field profile-password-field">Password *
              <input type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} minLength={authMode === 'register' ? 12 : undefined} maxLength="128" required value={authDraft.password} onChange={(event) => updateDraft(setAuthDraft, 'password', event.target.value)} />
              {authMode === 'register' && <span className="profile-password-hint">Use 12–128 characters.</span>}
            </label>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <div className="profile-actions profile-form-actions">
              <button className="primary-button" type="submit" disabled={saving || (authMode === 'register' && roles.length === 0)}>
                {saving ? 'Please wait…' : authMode === 'register' ? 'Create Account' : 'Sign In'}
              </button>
            </div>
          </form>
          <p className="profile-auth-switch">
            {authMode === 'register' ? 'Already have an account?' : 'New to SkillMap AI?'}
            <button type="button" onClick={() => { setAuthMode(authMode === 'register' ? 'login' : 'register'); setFormError(''); setSuccessMessage('') }}>
              {authMode === 'register' ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </section>
      )}
    </div>
  )
}

function DashboardPage({ onNavigate, sessionStatus, profile, sessionError }) {
  const [analysisResult, setAnalysisResult] = useState(null)
  const [analysisRefreshKey, setAnalysisRefreshKey] = useState(0)
  const [careerInsightsResult, setCareerInsightsResult] = useState(null)
  const [careerInsightsRefreshKey, setCareerInsightsRefreshKey] = useState(0)
  const [roadmapResult, setRoadmapResult] = useState(null)
  const [roadmapRefreshKey, setRoadmapRefreshKey] = useState(0)
  const [assessmentHistory, setAssessmentHistory] = useState(null)
  const [assessmentRefreshKey, setAssessmentRefreshKey] = useState(0)
  const hasAuthenticatedProfile = sessionStatus === 'signedIn' && Boolean(profile?._id)
  const currentAnalysisResult = hasAuthenticatedProfile &&
    analysisResult?.studentId === profile._id &&
    analysisResult.refreshKey === analysisRefreshKey
    ? analysisResult
    : null
  const currentCareerInsightsResult = hasAuthenticatedProfile &&
    careerInsightsResult?.studentId === profile._id &&
    careerInsightsResult.targetRole === profile.targetRole &&
    careerInsightsResult.refreshKey === careerInsightsRefreshKey
    ? careerInsightsResult
    : null
  const analyses = currentAnalysisResult?.data || []
  const analysesLoading = sessionStatus === 'loading' || (
    hasAuthenticatedProfile &&
    (!currentAnalysisResult || !currentCareerInsightsResult)
  )
  const analysisError = currentAnalysisResult?.error || currentCareerInsightsResult?.error || ''

  useEffect(() => {
    const controller = new AbortController()
    if (!hasAuthenticatedProfile) return () => controller.abort()

    async function fetchAnalyses() {
      try {
        const response = await fetch(ANALYSIS_HISTORY_API_URL, {
          credentials: 'include',
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load your saved analyses (HTTP ${response.status}).`)
        }
        if (!Array.isArray(body?.data)) {
          throw new Error('The server returned an unexpected analysis history.')
        }

        if (body.data.some((analysis) => (
          typeof analysis?._id !== 'string' ||
          typeof analysis.role !== 'string' ||
          Number.isNaN(Date.parse(analysis.createdAt)) ||
          !Array.isArray(analysis.matchedSkills) ||
          analysis.matchedSkills.some((skill) => typeof skill !== 'string') ||
          !Array.isArray(analysis.missingSkills) ||
          analysis.missingSkills.some((skill) => typeof skill?.name !== 'string')
        ))) {
          throw new Error('The latest saved analysis is missing skill data.')
        }
        setAnalysisResult({
          studentId: profile._id,
          refreshKey: analysisRefreshKey,
          data: body.data,
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setAnalysisResult({
            studentId: profile._id,
            refreshKey: analysisRefreshKey,
            data: [],
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    fetchAnalyses()
    return () => controller.abort()
  }, [analysisRefreshKey, hasAuthenticatedProfile, profile?._id, sessionStatus])

  useEffect(() => {
    const controller = new AbortController()
    if (!hasAuthenticatedProfile) return () => controller.abort()

    async function fetchCareerInsights() {
      try {
        const response = await fetch(CAREER_RECOMMENDATIONS_API_URL, {
          credentials: 'include',
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load your career insights (HTTP ${response.status}).`)
        }
        if (!isValidDashboardCareerInsights(body?.data, profile.targetRole)) {
          throw new Error('The server returned career insights for a different role or with incomplete skill data.')
        }
        setCareerInsightsResult({
          studentId: profile._id,
          targetRole: profile.targetRole,
          refreshKey: careerInsightsRefreshKey,
          data: body.data,
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setCareerInsightsResult({
            studentId: profile._id,
            targetRole: profile.targetRole,
            refreshKey: careerInsightsRefreshKey,
            data: null,
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    fetchCareerInsights()
    return () => controller.abort()
  }, [
    careerInsightsRefreshKey,
    hasAuthenticatedProfile,
    profile?._id,
    profile?.targetRole,
  ])

  const latestAnalysis = analyses.find((analysis) => analysis.role === profile?.targetRole) || null
  const careerInsights = currentCareerInsightsResult?.data || null

  useEffect(() => {
    const controller = new AbortController()

    if (!hasAuthenticatedProfile || !latestAnalysis || analysisError) return () => controller.abort()

    async function fetchRoadmap() {
      try {
        const response = await fetch(
          `${ROADMAPS_API_URL}?analysisId=${encodeURIComponent(latestAnalysis._id)}`,
          { credentials: 'include', headers: getOwnerHeaders(), signal: controller.signal },
        )
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load your saved roadmap (HTTP ${response.status}).`)
        }
        const taskStatuses = new Set(['not_started', 'in_progress', 'completed'])
        if (
          !body ||
          !Object.hasOwn(body, 'data') ||
          (body.data !== null &&
            (!Array.isArray(body.data.tasks) ||
              body.data.tasks.some((task) =>
                typeof task?._id !== 'string' ||
                typeof task?.title !== 'string' ||
                typeof task?.skillName !== 'string' ||
                !taskStatuses.has(task?.status))))
        ) {
          throw new Error('The server returned an unexpected roadmap.')
        }
        setRoadmapResult({
          analysisId: latestAnalysis._id,
          studentId: profile._id,
          refreshKey: roadmapRefreshKey,
          data: body.data,
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setRoadmapResult({
            analysisId: latestAnalysis._id,
            studentId: profile._id,
            refreshKey: roadmapRefreshKey,
            data: null,
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    fetchRoadmap()
    return () => controller.abort()
  }, [analysisError, hasAuthenticatedProfile, latestAnalysis, profile?._id, roadmapRefreshKey])

  useEffect(() => {
    const controller = new AbortController()

    async function fetchAssessmentCount() {
      if (!hasAuthenticatedProfile) return
      try {
        const response = await fetch(`${ASSESSMENTS_API_URL}/history`, {
          credentials: 'include',
          headers: getOwnerHeaders(),
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.message || `Could not load assessment history (HTTP ${response.status}).`)
        }
        if (!isValidDashboardAssessmentHistory(body)) {
          throw new Error('The server returned unexpected assessment history.')
        }
        setAssessmentHistory({
          studentId: profile._id,
          refreshKey: assessmentRefreshKey,
          count: body.count,
          data: body.data,
          error: '',
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setAssessmentHistory({
            studentId: profile._id,
            refreshKey: assessmentRefreshKey,
            count: null,
            data: [],
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    fetchAssessmentCount()
    return () => controller.abort()
  }, [assessmentRefreshKey, hasAuthenticatedProfile, profile?._id])

  const currentRoadmapResult = latestAnalysis &&
    roadmapResult?.analysisId === latestAnalysis._id &&
    roadmapResult.studentId === profile?._id &&
    roadmapResult.refreshKey === roadmapRefreshKey
    ? roadmapResult
    : null
  const currentAssessmentHistory = hasAuthenticatedProfile &&
    assessmentHistory?.studentId === profile._id &&
    assessmentHistory.refreshKey === assessmentRefreshKey
    ? assessmentHistory
    : null
  const roadmap = currentRoadmapResult?.data || null
  const roadmapLoading = Boolean(latestAnalysis && !analysisError && !currentRoadmapResult)
  const roadmapError = currentRoadmapResult?.error || ''
  const matchedSkills = careerInsights?.activeRole.matchedSkills || latestAnalysis?.matchedSkills || []
  const missingSkills = careerInsights
    ? careerInsights.activeRole.missingSkills.map((name) => ({ name }))
    : latestAnalysis?.missingSkills || []
  const requiredSkillCount = careerInsights?.activeRole.requiredSkillCount ||
    matchedSkills.length + missingSkills.length
  const dashboardAnalysis = careerInsights
    ? {
        matchedSkills,
        missingSkills,
      }
    : latestAnalysis
  const snapshotSkills = [
    ...matchedSkills.map((name) => ({ name, label: 'Matched', tone: 'matched' })),
    ...missingSkills.map((skill) => ({ name: skill.name, label: 'To improve', tone: 'missing' })),
  ]
  const roadmapTasks = roadmap?.tasks?.slice(0, 3) || []
  const roadmapProgress = calculateRoadmapProgress(roadmap?.tasks)
  const { completedTasks: roadmapCompletedTasks, totalTasks: roadmapTotalTasks } = roadmapProgress
  const roadmapCompletionPercentage = roadmapProgress.completionPercentage
  const additionalRoadmapSkills = careerInsights
    ? [
        ...careerInsights.activeRole.prioritizedLearningTasks.map((task) => task.name),
        ...careerInsights.activeRole.completedSkills,
      ]
    : []
  const skillCounts = calculateDashboardSkillCounts(
    dashboardAnalysis,
    roadmap,
    latestAnalysis,
    additionalRoadmapSkills,
  )
  const accountLoading = sessionStatus === 'loading'
  const accountUnavailable = sessionStatus === 'error'
  const unavailableMessage = sessionError || 'Your signed-in profile could not be loaded.'
  const metrics = [
    {
      label: 'Total Skills',
      value: accountLoading || analysesLoading
        ? 'Loading…'
        : accountUnavailable || analysisError
          ? 'Unavailable'
          : !hasAuthenticatedProfile
            ? 'Sign in'
            : careerInsights
              ? String(skillCounts.totalSkills)
              : 'No data yet',
      detail: accountUnavailable
        ? unavailableMessage
        : !hasAuthenticatedProfile
          ? 'Sign in to view your student dashboard'
          : analysisError
            ? 'Could not load saved analysis'
        : careerInsights
          ? `Required skills for ${profile.targetRole}`
          : `No analysis saved for ${profile.targetRole}`,
      icon: 'target',
      color: 'blue',
    },
    {
      label: 'Skills Completed',
      value: accountLoading || analysesLoading || roadmapLoading
        ? 'Loading…'
        : accountUnavailable || analysisError || roadmapError
          ? 'Unavailable'
          : !hasAuthenticatedProfile
            ? 'Sign in'
            : careerInsights
              ? String(skillCounts.completedSkills)
              : 'No data yet',
      detail: accountUnavailable
        ? unavailableMessage
        : !hasAuthenticatedProfile
          ? 'Sign in to view your student dashboard'
          : analysisError || roadmapError
            ? 'Could not verify saved roadmap progress'
            : !careerInsights
              ? `No analysis saved for ${profile?.targetRole || 'your target role'}`
              : roadmap
                ? 'Completed with saved assessment or practical evidence'
                : 'No saved roadmap evidence yet',
      icon: 'trending',
      color: 'purple',
    },
    {
      label: 'Skills Remaining',
      value: accountLoading || analysesLoading || roadmapLoading
        ? 'Loading…'
        : accountUnavailable || analysisError || roadmapError
          ? 'Unavailable'
          : !hasAuthenticatedProfile
            ? 'Sign in'
            : careerInsights
              ? String(skillCounts.remainingSkills)
              : 'No data yet',
      detail: accountUnavailable
        ? unavailableMessage
        : !hasAuthenticatedProfile
          ? 'Sign in to view your student dashboard'
          : analysisError || roadmapError
            ? 'Could not verify saved roadmap progress'
            : careerInsights
              ? `Out of ${skillCounts.totalSkills} required skills`
              : `No analysis saved for ${profile?.targetRole || 'your target role'}`,
      icon: 'trending',
      color: 'purple',
    },
    {
      label: 'Assessments Completed',
      value: accountUnavailable
        ? 'Unavailable'
        : accountLoading || !currentAssessmentHistory
        ? 'Loading…'
        : currentAssessmentHistory.error
          ? 'Unavailable'
          : !hasAuthenticatedProfile
            ? 'Sign in'
          : String(currentAssessmentHistory.count),
      detail: accountUnavailable
        ? unavailableMessage
        : !hasAuthenticatedProfile
          ? 'Sign in to view your student dashboard'
        : !currentAssessmentHistory
        ? 'Loading saved assessment history'
        : currentAssessmentHistory.error
          ? 'Could not load assessment history'
          : currentAssessmentHistory.count === 0
            ? 'No assessments completed yet'
            : `${currentAssessmentHistory.count} completed assessment${currentAssessmentHistory.count === 1 ? '' : 's'}`,
      icon: 'clipboard',
      color: 'green',
    },
  ]

  return (
    <>
      <section className="metrics-grid" aria-label="Career preparation summary">
        {metrics.map((metric) => <MetricCard key={metric.label} metric={metric} />)}
      </section>

      {analysisError && (
        <div className="panel roadmap-state roadmap-error" role="alert">
          <p>{analysisError}</p>
          <button type="button" className="secondary-button" onClick={() => {
            setAnalysisRefreshKey((key) => key + 1)
            setCareerInsightsRefreshKey((key) => key + 1)
          }}>Try again</button>
        </div>
      )}
      {currentAssessmentHistory?.error && (
        <div className="panel roadmap-state roadmap-error" role="alert">
          <p>{currentAssessmentHistory.error}</p>
          <button type="button" className="secondary-button" onClick={() => setAssessmentRefreshKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      <section className="career-banner">
        <div className="banner-decoration decoration-one" />
        <div className="banner-decoration decoration-two" />
        <div className="banner-copy">
          <span className="banner-kicker"><span className="status-dot" /> YOUR TARGET ROLE</span>
          <h2>{accountLoading
            ? 'Loading your profile…'
            : accountUnavailable
              ? 'Profile unavailable'
              : profile?.targetRole || 'Sign in to view your target role'}</h2>
          <p>{accountUnavailable
            ? unavailableMessage
            : profile
            ? `${profile.name} · ${profile.email}`
              : sessionStatus === 'signedOut'
                ? 'Sign in to see your student profile and saved progress.'
                : analysesLoading
                  ? 'Loading your saved skill analysis…'
                  : analysisError
                    ? 'The saved analysis could not be loaded.'
                    : 'No signed-in student profile is available.'}</p>
          {profile && (
            <div className="banner-tags">
              <span>{profile.degree}</span>
              <span>{profile.college}</span>
              <span>Class of {profile.graduationYear}</span>
            </div>
          )}
          {careerInsights && (
            <div className="banner-tags">
              <span>{matchedSkills.length} of {requiredSkillCount} skills represented in saved data</span>
              {latestAnalysis && <span>Analysis from {formatHistoryDate(latestAnalysis.createdAt)}</span>}
            </div>
          )}
        </div>
        <div className="banner-action">
          <div className="banner-orbit"><div className="orbit-core"><Icon name="code" size={30} /></div></div>
          <button
            className="primary-button"
            type="button"
            onClick={() => onNavigate(profile ? 'Skill Analysis' : 'Profile')}
          >
            {profile ? 'Analyze My Skills' : 'View Profile'} <Icon name="arrow" size={17} />
          </button>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel skills-panel">
          <div className="panel-heading">
            <div><span className="section-overline">YOUR PROFILE</span><h2>Skill snapshot</h2></div>
            <button type="button" className="text-link" onClick={() => onNavigate('Skill Analysis')}>View all <Icon name="arrow" size={15} /></button>
          </div>
          <p className="panel-description">
            {profile
              ? `Your saved skills, assessment results, and roadmap evidence compared with ${profile.targetRole} requirements.`
              : 'Sign in to see your student-specific skill data.'}
          </p>
          {analysesLoading ? (
            <p className="panel-description" role="status">Loading your latest saved analysis…</p>
          ) : analysisError ? (
            <div className="dashboard-state dashboard-state-error" role="alert">
              <p>Skill data could not be loaded.</p>
              <button type="button" className="secondary-button" onClick={() => {
                setAnalysisRefreshKey((key) => key + 1)
                setCareerInsightsRefreshKey((key) => key + 1)
              }}>Try again</button>
            </div>
          ) : hasAuthenticatedProfile && snapshotSkills.length > 0 ? (
            <div className="skills-list">
              {snapshotSkills.map((skill, index) => (
                <div className="skill-row" key={`${skill.name}-${index}`}>
                  <div className="skill-row-top">
                    <span className="skill-name">{skill.name}</span>
                    <span className={`skill-level ${skill.tone}`}>
                      <span aria-hidden="true">{skill.tone === 'matched' ? '✓' : '!'}</span>
                      {skill.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : !hasAuthenticatedProfile ? (
            <p className="panel-description">Sign in to view your student-specific skill snapshot.</p>
          ) : (
            <p className="panel-description">{careerInsights ? 'No skill data is available for this saved profile.' : latestAnalysis ? 'No skill data is recorded for this analysis.' : 'No data yet. Run a skill analysis to see your skills here.'}</p>
          )}
          {!analysisError && (
            <div className="skills-footnote">
              <span className="footnote-dot" />
              {careerInsights
                ? 'Coverage includes self-reported skills and passing assessment or completion evidence. Roadmap completion remains evidence-backed.'
                : profile
                  ? `No saved skill analysis is available for ${profile.targetRole}.`
                  : 'Sign in to view your student-specific skill snapshot.'}
            </div>
          )}
        </section>

        <section className="panel roadmap-panel">
          <div className="panel-heading">
            <div><span className="section-overline">KEEP IT MOVING</span><h2>Learning roadmap</h2></div>
            <button type="button" className="more-button panel-more" aria-label="More roadmap options">···</button>
          </div>
          <p className="panel-description">Tasks and completion evidence saved for your target role.</p>
          {roadmapError ? (
            <div className="roadmap-state roadmap-error" role="alert">
              <p>{roadmapError}</p>
              <button type="button" className="secondary-button" onClick={() => setRoadmapRefreshKey((key) => key + 1)}>Try again</button>
            </div>
          ) : roadmapLoading || analysesLoading ? (
            <p className="panel-description" role="status">Loading your saved roadmap…</p>
          ) : analysisError ? (
            <div className="roadmap-state roadmap-error" role="alert">
              <p>Roadmap preview is unavailable because the saved analysis could not be loaded.</p>
              <button type="button" className="secondary-button" onClick={() => {
                setAnalysisRefreshKey((key) => key + 1)
                setCareerInsightsRefreshKey((key) => key + 1)
              }}>Try again</button>
            </div>
          ) : !latestAnalysis ? (
            <p className="panel-description">No data yet. Save a skill analysis to build a roadmap.</p>
          ) : !roadmap ? (
            <p className="panel-description">No roadmap saved for your latest analysis yet.</p>
          ) : (
            <>
              <div className="dashboard-roadmap-progress">
                <div className="dashboard-roadmap-progress-copy">
                  <strong>{roadmapCompletedTasks} of {roadmapTotalTasks} tasks complete</strong>
                  <span>{roadmapCompletionPercentage}%</span>
                </div>
                <div
                  className="dashboard-roadmap-progress-track"
                  role="progressbar"
                  aria-label="Learning roadmap completion"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={roadmapCompletionPercentage}
                >
                  <span style={{ width: `${roadmapCompletionPercentage}%` }} />
                </div>
              </div>
              {roadmapTotalTasks > 0 ? (
                <>
                  <div className="roadmap-list">
                    {roadmapTasks.map((task) => (
                      <div className="roadmap-item" key={task._id}>
                        <div className={`roadmap-icon ${task.status === 'completed' ? 'green' : task.status === 'in_progress' ? 'purple' : 'blue'}`}>
                          <Icon name={task.status === 'completed' ? 'check' : 'code'} size={18} />
                        </div>
                        <div className="roadmap-task">
                          <strong>{task.title}</strong>
                          <span>{task.skillName}</span>
                        </div>
                        <span className={`task-status task-status-${task.status}`} aria-label={`Task status: ${task.status.replace('_', ' ')}`}>
                          {task.status.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                  {roadmapTotalTasks > roadmapTasks.length && (
                    <p className="roadmap-preview-note">
                      Showing {roadmapTasks.length} of {roadmapTotalTasks} saved tasks.
                    </p>
                  )}
                </>
              ) : (
                <p className="panel-description">This saved roadmap has no tasks.</p>
              )}
            </>
          )}
          <button type="button" className="roadmap-link" onClick={() => onNavigate('Learning Roadmap')}>Open full roadmap <Icon name="arrow" size={15} /></button>
        </section>
      </div>

      <section className="panel dashboard-assessments">
        <div className="panel-heading">
          <div><span className="section-overline">SAVED RESULTS</span><h2>Recent assessment results</h2></div>
          <button type="button" className="text-link" onClick={() => onNavigate('Assessments')}>View assessments <Icon name="arrow" size={15} /></button>
        </div>
        {accountLoading || (hasAuthenticatedProfile && !currentAssessmentHistory) ? (
          <p className="panel-description" role="status">Loading your saved assessment results…</p>
        ) : accountUnavailable ? (
          <p className="panel-description" role="alert">{unavailableMessage}</p>
        ) : !hasAuthenticatedProfile ? (
          <p className="panel-description">Sign in to view assessment results saved to your student profile.</p>
        ) : currentAssessmentHistory?.error ? (
          <div className="dashboard-state dashboard-state-error" role="alert">
            <p>{currentAssessmentHistory.error}</p>
            <button type="button" className="secondary-button" onClick={() => setAssessmentRefreshKey((key) => key + 1)}>Try again</button>
          </div>
        ) : currentAssessmentHistory.data.length === 0 ? (
          <p className="panel-description">No saved assessment results are available for your profile yet.</p>
        ) : (
          <div className="dashboard-assessment-list">
            {currentAssessmentHistory.data.slice(0, 5).map((attempt) => (
              <div className="dashboard-assessment-result" key={attempt.id}>
                <div>
                  <strong>{attempt.skill || attempt.role}</strong>
                  <span>{attempt.skill ? attempt.role : 'Career assessment'} · {formatHistoryDate(attempt.completedAt)}</span>
                </div>
                <div className="dashboard-assessment-score">
                  <strong>{attempt.correctAnswers}/{attempt.totalQuestions} · {attempt.percentage}%</strong>
                  {typeof attempt.passed === 'boolean' && (
                    <span className={attempt.passed ? 'assessment-passed' : 'assessment-not-passed'}>
                      {attempt.passed ? 'Passed' : 'Not passed'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-assistant-card" aria-labelledby="dashboard-assistant-title">
        <div className="dashboard-assistant-icon"><Icon name="chat" size={24} /></div>
        <div className="dashboard-assistant-copy">
          <span className="section-overline">YOUR LOCAL CAREER MENTOR</span>
          <h2 id="dashboard-assistant-title">AI Career Assistant</h2>
          <p>Talk through career questions and get practical guidance grounded in your saved skills, assessments, and roadmap.</p>
        </div>
        <button className="primary-button" type="button" onClick={() => onNavigate('AI Career Assistant')}>
          Start a conversation <Icon name="arrow" size={16} />
        </button>
      </section>

      <footer className="dashboard-footer">
        <span><span className="footer-sparkle">✦</span> Your career journey, one skill at a time.</span>
        <span>Student progress comes from saved data for your signed-in profile.</span>
      </footer>
    </>
  )
}

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [sessionState, setSessionState] = useState({
    status: 'loading',
    profile: null,
    error: '',
  })
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const profileIdentity = getProfileIdentity(sessionState.profile, sessionState.status)

  useEffect(() => {
    const controller = new AbortController()

    async function loadSession() {
      try {
        const response = await fetch(PROFILE_API_URL, {
          credentials: 'include',
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (response.status === 401) {
          setSessionState({ status: 'signedOut', profile: null, error: '' })
          return
        }
        if (!response.ok) {
          throw new Error(body?.message || `Could not confirm your account session (HTTP ${response.status}).`)
        }
        if (!body?.data || typeof body.data._id !== 'string' || typeof body.data.name !== 'string') {
          throw new Error('The server returned an unexpected account profile.')
        }
        setSessionState({ status: 'signedIn', profile: body.data, error: '' })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSessionState({
            status: 'error',
            profile: null,
            error: getNetworkErrorMessage(error),
          })
        }
      }
    }

    loadSession()
    return () => controller.abort()
  }, [])

  function handleProfileChange(profile) {
    setSessionState({
      status: profile ? 'signedIn' : 'signedOut',
      profile,
      error: '',
    })
    setSignOutError('')
  }

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      const response = await fetch(`${AUTH_API_URL}/session`, {
        method: 'DELETE',
        credentials: 'include',
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.message || `Could not sign out (HTTP ${response.status}).`)
      }
      setSessionState({ status: 'signedOut', profile: null, error: '' })
      setActivePage(PROFILE_PAGE_LABEL)
      return true
    } catch (error) {
      setSignOutError(getNetworkErrorMessage(error))
      return false
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} profileIdentity={profileIdentity} />
      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><Brand /></div>
          <div className="welcome">
            <span className="eyebrow">{activePage === 'Students' ? 'STUDENT DIRECTORY' : activePage === 'Skill Analysis' ? 'CAREER PREPARATION' : activePage === 'Career Recommendations' ? 'CAREER EXPLORATION' : activePage === 'AI Career Assistant' ? 'LOCAL AI MENTOR' : activePage === 'Assessments' ? 'SKILLS CHECK' : activePage === 'Learning Roadmap' ? 'PERSONALIZED LEARNING' : activePage === 'Profile' ? 'YOUR ACCOUNT' : 'YOUR CAREER DASHBOARD'}</span>
            <h1>{activePage === 'Students' ? 'Student profiles' : activePage === 'Skill Analysis' ? 'Skill gap analysis' : activePage === 'Career Recommendations' ? 'Career recommendations' : activePage === 'AI Career Assistant' ? 'AI Career Assistant' : activePage === 'Assessments' ? 'Assessments' : activePage === 'Learning Roadmap' ? 'Your learning roadmap' : activePage === 'Profile' ? 'Your profile' : 'Your dashboard'}</h1>
            <p>{activePage === 'Students' ? 'View and register student profiles.' : activePage === 'Skill Analysis' ? 'Find a practical next step for your target role.' : activePage === 'Career Recommendations' ? 'Explore roles that align with the skills you reported.' : activePage === 'AI Career Assistant' ? 'A private, local AI mentor for your career questions.' : activePage === 'Assessments' ? 'Check your knowledge against skills for a target role.' : activePage === 'Learning Roadmap' ? 'Follow practical tasks tailored to your saved skill analysis.' : activePage === 'Profile' ? 'View and update your saved account details.' : 'Here’s your career prep at a glance.'}</p>
          </div>
          <div className="topbar-actions">
                <NotificationCenter
                  key={sessionState.status}
                  sessionStatus={sessionState.status}
                  onNavigate={setActivePage}
                />
            <div className="topbar-divider" />
            <AccountMenu
              identity={profileIdentity}
              sessionStatus={sessionState.status}
              onNavigate={setActivePage}
              onSignOut={handleSignOut}
              signingOut={signingOut}
              signOutError={signOutError}
            />
          </div>
        </header>

        <div className="dashboard-content">
          {activePage === 'Profile' ? (
            <ProfilePage
              profile={sessionState.profile}
              sessionStatus={sessionState.status}
              sessionError={sessionState.error}
              onProfileChange={handleProfileChange}
            />
          ) : activePage === 'Students' ? <StudentsPage /> : activePage === 'Skill Analysis' ? (
            <AnalysisPage
              sessionStatus={sessionState.status}
              profile={sessionState.profile}
              onProfileChange={handleProfileChange}
            />
          ) : activePage === 'Career Recommendations' ? (
            <CareerRecommendations
              apiUrl={CAREER_RECOMMENDATIONS_API_URL}
              getOwnerHeaders={getOwnerHeaders}
              onNavigate={setActivePage}
              studentId={sessionState.profile?._id}
              profileTargetRole={sessionState.profile?.targetRole}
            />
          ) : activePage === 'AI Career Assistant' ? (
            <CareerChat
              key={sessionState.profile?._id || sessionState.status}
              apiUrl={CAREER_CHAT_API_URL}
              getOwnerHeaders={getOwnerHeaders}
              sessionStatus={sessionState.status}
              studentId={sessionState.profile?._id}
              onNavigate={setActivePage}
            />
          ) : activePage === 'Assessments' ? <AssessmentsPage /> : activePage === 'Learning Roadmap' ? (
            <LearningRoadmapPage
              onNavigate={setActivePage}
              sessionStatus={sessionState.status}
              studentId={sessionState.profile?._id}
              profileTargetRole={sessionState.profile?.targetRole}
            />
          ) : (
            <DashboardPage
              onNavigate={setActivePage}
              sessionStatus={sessionState.status}
              profile={sessionState.profile}
              sessionError={sessionState.error}
            />
          )}
        </div>
      </main>
    </div>
  )
}

export default App
