import { createElement, Fragment } from 'react'

function renderInline(text, keyPrefix) {
  const tokenPattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_)/g
  const nodes = []
  let lastIndex = 0
  let tokenIndex = 0

  for (const match of text.matchAll(tokenPattern)) {
    const index = match.index
    if (index > lastIndex) {
      nodes.push(text.slice(lastIndex, index))
    }
    const token = match[0]
    const key = `${keyPrefix}-${tokenIndex}`
    if (token.startsWith('`')) {
      nodes.push(createElement('code', { key }, token.slice(1, -1)))
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(createElement('strong', { key }, renderInline(token.slice(2, -2), key)))
    } else {
      nodes.push(createElement('em', { key }, renderInline(token.slice(1, -1), key)))
    }
    lastIndex = index + token.length
    tokenIndex += 1
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex))
  return nodes.flatMap((node, index) => {
    if (typeof node !== 'string' || !node.includes('\n')) return [node]
    const lines = node.split('\n')
    return lines.flatMap((line, lineIndex) => (
      lineIndex < lines.length - 1
        ? [line, createElement('br', { key: `${keyPrefix}-br-${index}-${lineIndex}` })]
        : [line]
    ))
  })
}

function isListItem(line) {
  return /^\s*(?:[-*+]|\d+[.)])\s+/.test(line)
}

function renderList(lines, startIndex, ordered) {
  const items = []
  let index = startIndex
  const pattern = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/

  while (index < lines.length && isListItem(lines[index])) {
    const lineIsOrdered = /^\s*\d+[.)]\s+/.test(lines[index])
    if (lineIsOrdered !== ordered) break
    items.push(createElement('li', { key: `item-${index}` }, renderInline(
      lines[index].replace(pattern, ''),
      `list-${index}`,
    )))
    index += 1
  }

  return {
    element: createElement(ordered ? 'ol' : 'ul', { key: `list-${startIndex}` }, items),
    nextIndex: index,
  }
}

export function renderCareerChatMarkdown(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }

    const fence = line.match(/^\s*```([\w+-]*)\s*$/)
    if (fence) {
      const codeLines = []
      index += 1
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        codeLines.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      const language = fence[1] ? `language-${fence[1]}` : undefined
      blocks.push(createElement(
        'pre',
        { key: `code-${blocks.length}`, className: 'career-chat-code-block' },
        createElement('code', { className: language }, codeLines.join('\n')),
      ))
      continue
    }

    const heading = line.match(/^ {0,3}(#{1,3})\s+(.+?)\s*#*\s*$/)
    if (heading) {
      const tagName = `h${heading[1].length}`
      blocks.push(createElement(
        tagName,
        { key: `heading-${blocks.length}` },
        renderInline(heading[2], `heading-${blocks.length}`),
      ))
      index += 1
      continue
    }

    if (isListItem(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const list = renderList(lines, index, ordered)
      blocks.push(list.element)
      index = list.nextIndex
      continue
    }

    const paragraphLines = []
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^\s*```/.test(lines[index]) &&
      !/^ {0,3}#{1,3}\s+/.test(lines[index]) &&
      !isListItem(lines[index])
    ) {
      paragraphLines.push(lines[index])
      index += 1
    }
    blocks.push(createElement(
      'p',
      { key: `paragraph-${blocks.length}` },
      renderInline(paragraphLines.join('\n'), `paragraph-${blocks.length}`),
    ))
  }

  return createElement(Fragment, null, blocks)
}
