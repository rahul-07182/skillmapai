export const PROFILE_PAGE_LABEL = 'Profile'

export function navigateToProfile(onNavigate) {
  onNavigate(PROFILE_PAGE_LABEL)
}

export function getProfileIdentity(profile, sessionStatus) {
  const isAuthenticated = sessionStatus === 'signedIn' &&
    typeof profile?._id === 'string' &&
    typeof profile?.name === 'string' &&
    Boolean(profile.name.trim())
  const name = isAuthenticated ? profile.name.trim() : ''
  const nameParts = name.split(/\s+/).filter(Boolean)
  const initials = nameParts.length > 1
    ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`.toUpperCase()
    : nameParts[0]?.slice(0, 2).toUpperCase() || ''

  return {
    isAuthenticated,
    name: name || (sessionStatus === 'loading'
      ? 'Loading account…'
      : sessionStatus === 'error'
        ? 'Account unavailable'
        : 'Sign in'),
    initials: initials || '?',
    accountLabel: isAuthenticated ? 'Your account' : 'Sign in to your account',
  }
}

export function getAccountMenuActions(sessionStatus) {
  if (sessionStatus === 'signedIn') {
    return ['View Profile', 'Sign out']
  }
  if (sessionStatus === 'signedOut') {
    return ['Sign in']
  }
  return ['View Profile']
}
