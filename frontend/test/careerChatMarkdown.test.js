import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderCareerChatMarkdown } from '../src/careerChatMarkdown.js'

function render(markdown) {
  return renderToStaticMarkup(createElement('div', null, renderCareerChatMarkdown(markdown)))
}

test('renders headings, bold and inline code, fenced code blocks, and separate lists', () => {
  const markup = render([
    '## Day 1: JavaScript Basics',
    '',
    'Use **`alert()`** to show a message.',
    '',
    '```javascript',
    "alert('Hello, Frontend!');",
    '```',
    '',
    'Steps:',
    '1. Open the browser developer tools.',
    '2. Select the Console tab.',
    '',
    '- Type the example.',
    '- Press Enter to run it.',
  ].join('\n'))

  assert.match(markup, /<h2>Day 1: JavaScript Basics<\/h2>/)
  assert.match(markup, /<strong><code>alert\(\)<\/code><\/strong>/)
  assert.match(markup, /<pre class="career-chat-code-block"><code class="language-javascript">alert\(&#x27;Hello, Frontend!&#x27;\);<\/code><\/pre>/)
  assert.match(markup, /<ol><li>Open the browser developer tools\.<\/li><li>Select the Console tab\.<\/li><\/ol>/)
  assert.match(markup, /<ul><li>Type the example\.<\/li><li>Press Enter to run it\.<\/li><\/ul>/)
})

test('renders model HTML-like content as text rather than executable markup', () => {
  const markup = render('<script>alert("x")</script>\n\n<img src=x onerror=alert(1)>')

  assert.doesNotMatch(markup, /<script>|<img\b/)
  assert.match(markup, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/)
  assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

test('preserves line breaks and leaves user-authored Markdown fence text untouched', () => {
  const markup = render('First line\nsecond line')
  assert.match(markup, /First line<br\/>second line/)

  const userMarkup = renderToStaticMarkup(
    createElement('p', { style: { whiteSpace: 'pre-wrap' } }, '```js\nalert(1)\n```'),
  )
  assert.match(userMarkup, /```js\nalert\(1\)\n```/)
})
