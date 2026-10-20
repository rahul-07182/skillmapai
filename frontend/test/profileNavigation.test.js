import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getAccountMenuActions,
  getProfileIdentity,
  navigateToProfile,
  PROFILE_PAGE_LABEL,
} from '../src/profileNavigation.js'

test('uses verified profile data for the shared account identity', () => {
  const identity = getProfileIdentity({
    _id: 'profile-id',
    name: '  Taylor Morgan  ',
  }, 'signedIn')

  assert.deepEqual(identity, {
    isAuthenticated: true,
    name: 'Taylor Morgan',
    initials: 'TM',
    accountLabel: 'Your account',
  })
})

test('does not treat an owner key or unverified profile data as authentication', () => {
  assert.equal(getProfileIdentity(null, 'signedOut').isAuthenticated, false)
  assert.equal(getProfileIdentity({ name: 'Taylor Morgan' }, 'signedIn').isAuthenticated, false)
  assert.equal(getProfileIdentity(null, 'signedOut').name, 'Sign in')
})

test('provides clear loading, unavailable, and signed-out menu actions', () => {
  assert.deepEqual(getAccountMenuActions('signedIn'), ['View Profile', 'Sign out'])
  assert.deepEqual(getAccountMenuActions('signedOut'), ['Sign in'])
  assert.deepEqual(getAccountMenuActions('loading'), ['View Profile'])
  assert.deepEqual(getAccountMenuActions('error'), ['View Profile'])
  assert.equal(getProfileIdentity(null, 'error').name, 'Account unavailable')
})

test('both account shortcuts share the existing Profile destination', () => {
  const destinations = []
  const onNavigate = (destination) => destinations.push(destination)
  navigateToProfile(onNavigate)
  navigateToProfile(onNavigate)
  assert.deepEqual(destinations, ['Profile', 'Profile'])
  assert.equal(PROFILE_PAGE_LABEL, 'Profile')
})
