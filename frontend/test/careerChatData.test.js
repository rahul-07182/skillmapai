import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CAREER_CHAT_API_PATH,
  createCareerConversation,
  getCareerConversation,
  listCareerConversations,
  sendCareerConversationMessage,
  shouldSubmitCareerChatOnEnter,
} from '../src/careerChatData.js'

const conversation = {
  id: '507f1f77bcf86cd799439011',
  title: 'Career question',
  updatedAt: '2026-10-24T12:00:00.000Z',
  messageCount: 2,
  preview: 'A practical reply.',
  messages: [
    {
      id: '507f1f77bcf86cd799439012',
      role: 'user',
      content: 'What next?',
      createdAt: '2026-10-24T11:59:00.000Z',
    },
    {
      id: '507f1f77bcf86cd799439013',
      role: 'assistant',
      content: 'Try a small project.',
      source: 'ollama',
      createdAt: '2026-10-24T12:00:00.000Z',
    },
  ],
}

test('uses authenticated, no-store requests for listing and reopening conversations', async () => {
  const requests = []
  const fetcher = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, async json() { return { status: 'ok', data: [conversation] } } }
  }
  const getOwnerHeaders = () => ({ 'X-SkillMap-Owner': 'browser-key' })

  assert.deepEqual(await listCareerConversations({
    apiUrl: '/api/career-chat',
    getOwnerHeaders,
    fetcher,
  }), [conversation])

  const readFetcher = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, async json() { return { status: 'ok', data: conversation } } }
  }
  assert.deepEqual(await getCareerConversation({
    apiUrl: '/api/career-chat',
    conversationId: conversation.id,
    getOwnerHeaders,
    fetcher: readFetcher,
  }), conversation)

  assert.equal(requests[0].options.credentials, 'include')
  assert.equal(CAREER_CHAT_API_PATH, '/api/career-chat')
  assert.equal(requests[0].url, CAREER_CHAT_API_PATH)
  assert.equal(requests[0].options.method, undefined)
  assert.equal(requests[0].options.cache, 'no-store')
  assert.equal(requests[0].options.headers['X-SkillMap-Owner'], 'browser-key')
  assert.equal(requests[1].url, `${CAREER_CHAT_API_PATH}/${conversation.id}`)
  assert.equal(requests[1].options.method, undefined)
})

test('creates and sends user messages without client-supplied assistant or evidence data', async () => {
  const requests = []
  const fetcher = async (url, options) => {
    requests.push({ url, options })
    return {
      ok: true,
      async json() {
        return {
          status: 'ok',
          data: url.endsWith('/messages') ? conversation : { ...conversation, messages: [] },
          replayed: false,
        }
      },
    }
  }
  const getOwnerHeaders = (headers = {}) => ({
    'X-SkillMap-Owner': 'browser-key',
    ...headers,
  })

  assert.deepEqual(await createCareerConversation({
    apiUrl: '/api/career-chat',
    getOwnerHeaders,
    fetcher,
  }), { ...conversation, messages: [] })
  assert.deepEqual(await sendCareerConversationMessage({
    apiUrl: '/api/career-chat',
    conversationId: conversation.id,
    message: 'What next?',
    requestId: 'request-id-0000001',
    getOwnerHeaders,
    fetcher,
  }), { conversation, replayed: false })

  assert.deepEqual(JSON.parse(requests[0].options.body), {})
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    message: 'What next?',
    requestId: 'request-id-0000001',
  })
  assert.equal(requests[0].url, CAREER_CHAT_API_PATH)
  assert.equal(requests[0].options.method, 'POST')
  assert.equal(requests[1].url, `${CAREER_CHAT_API_PATH}/${conversation.id}/messages`)
  assert.equal(requests[1].options.method, 'POST')
  assert.equal(requests[1].options.credentials, 'include')
  assert.equal(requests[1].options.headers['Content-Type'], 'application/json')
})

test('reports invalid server payloads and preserves safe API errors for retry UI', async () => {
  const invalidFetcher = async () => ({
    ok: true,
    async json() { return { status: 'ok', data: [{ ...conversation, id: null }] } },
  })

  test('sends on Enter but allows Shift+Enter for multiline chat input', () => {
    assert.equal(shouldSubmitCareerChatOnEnter('Enter', false), true)
    assert.equal(shouldSubmitCareerChatOnEnter('Enter', true), false)
    assert.equal(shouldSubmitCareerChatOnEnter('a', false), false)
  })
  await assert.rejects(listCareerConversations({
    apiUrl: '/api/career-chat',
    getOwnerHeaders: () => ({}),
    fetcher: invalidFetcher,
  }), /invalid conversation list/)

  const failureFetcher = async () => ({
    ok: false,
    async json() { return { status: 'error', message: 'Conversation not found.' } },
  })
  await assert.rejects(getCareerConversation({
    apiUrl: '/api/career-chat',
    conversationId: conversation.id,
    getOwnerHeaders: () => ({}),
    fetcher: failureFetcher,
  }), /Conversation not found/)
})
