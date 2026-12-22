const MAX_CONVERSATION_MESSAGES = 40
const MAX_MESSAGE_LENGTH = 4000

export const CAREER_CHAT_API_PATH = '/api/career-chat'

function getApiError(body, fallback) {
  return typeof body?.message === 'string' && body.message.trim()
    ? body.message
    : fallback
}

async function requestCareerChat(url, options, fetcher) {
  const response = await fetcher(url, options)
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(getApiError(body, `Career chat request failed (HTTP ${response.status}).`))
  }
  if (body?.status !== 'ok') {
    throw new Error(getApiError(body, 'The server returned an unexpected career chat response.'))
  }
  return body
}

export function shouldSubmitCareerChatOnEnter(key, shiftKey) {
  return key === 'Enter' && !shiftKey
}

function validateConversationSummary(conversation) {
  return Boolean(
    conversation &&
    typeof conversation.id === 'string' &&
    typeof conversation.title === 'string' &&
    conversation.title.length <= 80 &&
    typeof conversation.updatedAt === 'string' &&
    Number.isInteger(conversation.messageCount) &&
    conversation.messageCount >= 0 &&
    conversation.messageCount <= MAX_CONVERSATION_MESSAGES &&
    typeof conversation.preview === 'string' &&
    conversation.preview.length <= 140,
  )
}

function validateConversation(conversation) {
  return validateConversationSummary(conversation) &&
    Array.isArray(conversation.messages) &&
    conversation.messages.every((message) => (
      typeof message.id === 'string' &&
      ['user', 'assistant'].includes(message.role) &&
      typeof message.content === 'string' &&
      message.content.length <= MAX_MESSAGE_LENGTH &&
      typeof message.createdAt === 'string' &&
      (!message.source || ['ollama', 'fallback'].includes(message.source))
    ))
}

function assertValidConversation(conversation) {
  if (!validateConversation(conversation)) {
    throw new Error('The server returned an invalid conversation.')
  }
  return conversation
}

export async function listCareerConversations({
  apiUrl,
  getOwnerHeaders,
  signal,
  fetcher = fetch,
}) {
  const body = await requestCareerChat(apiUrl, {
    credentials: 'include',
    headers: getOwnerHeaders(),
    cache: 'no-store',
    signal,
  }, fetcher)
  if (!Array.isArray(body.data) || body.data.some((item) => !validateConversationSummary(item))) {
    throw new Error('The server returned an invalid conversation list.')
  }
  return body.data
}

export async function createCareerConversation({
  apiUrl,
  getOwnerHeaders,
  signal,
  fetcher = fetch,
}) {
  const body = await requestCareerChat(apiUrl, {
    method: 'POST',
    credentials: 'include',
    headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
    signal,
  }, fetcher)
  return assertValidConversation(body.data)
}

export async function getCareerConversation({
  apiUrl,
  conversationId,
  getOwnerHeaders,
  signal,
  fetcher = fetch,
}) {
  const body = await requestCareerChat(`${apiUrl}/${encodeURIComponent(conversationId)}`, {
    credentials: 'include',
    headers: getOwnerHeaders(),
    cache: 'no-store',
    signal,
  }, fetcher)
  return assertValidConversation(body.data)
}

export async function sendCareerConversationMessage({
  apiUrl,
  conversationId,
  message,
  requestId,
  getOwnerHeaders,
  signal,
  fetcher = fetch,
}) {
  const body = await requestCareerChat(
    `${apiUrl}/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      credentials: 'include',
      headers: getOwnerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ message, requestId }),
      signal,
    },
    fetcher,
  )
  return {
    conversation: assertValidConversation(body.data),
    replayed: body.replayed === true,
  }
}
