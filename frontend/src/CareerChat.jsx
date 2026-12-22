import { useEffect, useRef, useState } from 'react'
import {
  createCareerConversation,
  getCareerConversation,
  listCareerConversations,
  sendCareerConversationMessage,
  shouldSubmitCareerChatOnEnter,
} from './careerChatData.js'
import { renderCareerChatMarkdown } from './careerChatMarkdown.js'
import './CareerChat.css'

function createRequestId() {
  return globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function ChatIcon({ name }) {
  return name === 'sparkle'
    ? (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
        <path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z" />
      </svg>
    )
    : (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5 8 8 0 0 1-3.5-.8L4 20l1.8-4A7.5 7.5 0 1 1 20 11.5Z" />
        <path d="M8 11h.01M12 11h.01M16 11h.01" />
      </svg>
    )
}

function CareerChat({
  apiUrl,
  getOwnerHeaders,
  sessionStatus,
  studentId,
  onNavigate,
}) {
  const [conversations, setConversations] = useState([])
  const [activeConversationId, setActiveConversationId] = useState(null)
  const [conversation, setConversation] = useState(null)
  const [draft, setDraft] = useState('')
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [conversationLoading, setConversationLoading] = useState(false)
  const [conversationError, setConversationError] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [pendingSubmission, setPendingSubmission] = useState(null)
  const [listRefreshKey, setListRefreshKey] = useState(0)
  const [conversationRefreshKey, setConversationRefreshKey] = useState(0)
  const messageEndRef = useRef(null)
  const sendingRef = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    if (sessionStatus !== 'signedIn') {
      return () => controller.abort()
    }

    async function loadConversations() {
      setListLoading(true)
      setListError('')
      try {
        const data = await listCareerConversations({
          apiUrl,
          getOwnerHeaders,
          signal: controller.signal,
        })
        if (!controller.signal.aborted) setConversations(data)
      } catch (error) {
        if (!controller.signal.aborted) setListError(error.message)
      } finally {
        if (!controller.signal.aborted) setListLoading(false)
      }
    }

    loadConversations()
    return () => controller.abort()
  }, [apiUrl, getOwnerHeaders, listRefreshKey, sessionStatus])

  useEffect(() => {
    const controller = new AbortController()
    if (sessionStatus !== 'signedIn' || !activeConversationId) {
      return () => controller.abort()
    }
    if (conversation?.id === activeConversationId) return () => controller.abort()

    async function loadConversation() {
      setConversationLoading(true)
      setConversationError('')
      try {
        const data = await getCareerConversation({
          apiUrl,
          conversationId: activeConversationId,
          getOwnerHeaders,
          signal: controller.signal,
        })
        if (!controller.signal.aborted) setConversation(data)
      } catch (error) {
        if (!controller.signal.aborted) setConversationError(error.message)
      } finally {
        if (!controller.signal.aborted) setConversationLoading(false)
      }
    }

    loadConversation()
    return () => controller.abort()
  }, [
    activeConversationId,
    apiUrl,
    conversation?.id,
    conversationRefreshKey,
    getOwnerHeaders,
    sessionStatus,
    studentId,
  ])

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [conversation?.messages])

  async function startConversation() {
    setSendError('')
    setConversationError('')
    setConversationLoading(true)
    try {
      const created = await createCareerConversation({ apiUrl, getOwnerHeaders })
      setConversations((items) => [created, ...items])
      setConversation(created)
      setActiveConversationId(created.id)
      setDraft('')
      setPendingSubmission(null)
    } catch (error) {
      setSendError(error.message)
    } finally {
      setConversationLoading(false)
    }
  }

  async function submitMessage(text, retryRequestId) {
    const message = text.trim()
    if (!message || sendingRef.current) return

    sendingRef.current = true
    setSending(true)
    setSendError('')
    const requestId = retryRequestId || (
      pendingSubmission?.message === message
        ? pendingSubmission.requestId
        : createRequestId()
    )
    setPendingSubmission({ message, requestId })

    try {
      let selectedConversation = conversation
      if (!selectedConversation) {
        selectedConversation = await createCareerConversation({ apiUrl, getOwnerHeaders })
        setConversation(selectedConversation)
        setConversations((items) => [selectedConversation, ...items])
        setActiveConversationId(selectedConversation.id)
      }
      const result = await sendCareerConversationMessage({
        apiUrl,
        conversationId: selectedConversation.id,
        message,
        requestId,
        getOwnerHeaders,
      })
      setConversation(result.conversation)
      setConversations((items) => [
        result.conversation,
        ...items.filter((item) => item.id !== result.conversation.id),
      ])
      setDraft('')
      setPendingSubmission(null)
      setListRefreshKey((key) => key + 1)
    } catch (error) {
      setSendError(error.message)
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    submitMessage(draft)
  }

  function handleInputKeyDown(event) {
    if (shouldSubmitCareerChatOnEnter(event.key, event.shiftKey)) {
      event.preventDefault()
      submitMessage(draft)
    }
  }

  if (sessionStatus !== 'signedIn') {
    return (
      <section className="career-chat-locked panel">
        <span className="career-chat-icon"><ChatIcon name="sparkle" /></span>
        <h2>Sign in to chat with your career assistant</h2>
        <p>Your conversations are private and saved to your signed-in student profile.</p>
        <button className="primary-button" type="button" onClick={() => onNavigate('Profile')}>
          Open profile
        </button>
      </section>
    )
  }

  const messages = conversation?.messages || []

  return (
    <section className="career-chat-layout" aria-label="AI Career Assistant">
      <aside className="career-chat-sidebar panel">
        <div className="career-chat-sidebar-heading">
          <div>
            <span className="section-overline">YOUR PRIVATE CHATS</span>
            <h2>Conversations</h2>
          </div>
          <button
            type="button"
            className="career-chat-new-button"
            onClick={startConversation}
            disabled={conversationLoading || sending}
          >
            <span aria-hidden="true">+</span> New chat
          </button>
        </div>
        {listLoading ? <p className="career-chat-muted" role="status">Loading conversations…</p> : null}
        {listError && (
          <div className="career-chat-inline-error" role="alert">
            <p>{listError}</p>
            <button type="button" onClick={() => setListRefreshKey((key) => key + 1)}>Retry</button>
          </div>
        )}
        {!listLoading && !listError && conversations.length === 0 && (
          <p className="career-chat-muted">Your saved conversations will appear here.</p>
        )}
        <nav className="career-chat-conversation-list" aria-label="Previous conversations">
          {conversations.map((item) => (
            <button
              type="button"
              className={`career-chat-conversation ${activeConversationId === item.id ? 'active' : ''}`}
              key={item.id}
              aria-current={activeConversationId === item.id ? 'page' : undefined}
              disabled={sending}
              onClick={() => {
                setConversation(null)
                setConversationError('')
                setActiveConversationId(item.id)
              }}
            >
              <strong>{item.title}</strong>
              <span>{item.preview || 'No messages yet'}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="career-chat-main panel">
        <header className="career-chat-heading">
          <span className="career-chat-icon"><ChatIcon name="sparkle" /></span>
          <div>
            <span className="section-overline">LOCAL AI · QWEN3:4B</span>
            <h2>AI Career Assistant</h2>
            <p>Ask about career paths, skill practice, or planning your next step.</p>
          </div>
        </header>

        <div className="career-chat-messages" aria-live="polite" aria-relevant="additions text">
          {conversationLoading ? (
            <p className="career-chat-muted" role="status">Opening your conversation…</p>
          ) : conversationError ? (
            <div className="career-chat-empty career-chat-inline-error" role="alert">
              <p>{conversationError}</p>
              <button type="button" onClick={() => setConversationRefreshKey((key) => key + 1)}>Retry opening</button>
            </div>
          ) : messages.length === 0 ? (
            <div className="career-chat-empty">
              <span className="career-chat-empty-icon"><ChatIcon name="chat" /></span>
              <h3>What would you like help with?</h3>
              <p>Ask for a beginner-friendly next step based on your saved career progress.</p>
            </div>
          ) : messages.map((message) => (
            <article className={`career-chat-message ${message.role}`} key={message.id}>
              <span className="career-chat-message-label">
                {message.role === 'user' ? 'You' : 'Career assistant'}
                {message.source === 'fallback' ? ' · Safe fallback' : ''}
              </span>
              {message.role === 'assistant' ? (
                <div className="career-chat-markdown">
                  {renderCareerChatMarkdown(message.content)}
                </div>
              ) : (
                <p className="career-chat-user-text">{message.content}</p>
              )}
            </article>
          ))}
          {sending && (
            <div className="career-chat-typing" role="status">
              <span /><span /><span /> Assistant is thinking…
            </div>
          )}
          <div ref={messageEndRef} />
        </div>

        {sendError && (
          <div className="career-chat-send-error" role="alert">
            <p>{sendError}</p>
            {pendingSubmission && (
              <button
                type="button"
                className="secondary-button"
                disabled={sending}
                onClick={() => submitMessage(pendingSubmission.message, pendingSubmission.requestId)}
              >
                Retry message
              </button>
            )}
          </div>
        )}
        <form className="career-chat-composer" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="career-chat-input">Your message</label>
          <textarea
            id="career-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Ask your career question…"
            rows={3}
            maxLength={2000}
            disabled={sending}
            aria-describedby="career-chat-input-hint"
          />
          <div className="career-chat-composer-footer">
            <span id="career-chat-input-hint">Enter to send · Shift+Enter for a new line</span>
            <button
              type="submit"
              className="primary-button"
              disabled={sending || !draft.trim() || draft.trim().length > 2000}
            >
              {sending ? 'Sending…' : 'Send'} <span aria-hidden="true">↗</span>
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}

export default CareerChat
