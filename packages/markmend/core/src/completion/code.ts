import type { CompletionParagraphAnalysis } from './context'
import { getCompletionAnalysis } from './context'
import {
  trailingBackticksPattern,
  trailingWhitespacePattern,
} from './pattern'
import {
  isEscapedCharacter,
  isPositionInRanges,
} from './utils'

/**
 * Complete incomplete inline and fenced code syntax.
 *
 * @param content - Markdown content, potentially incomplete during streaming.
 * @returns The content with the applicable completion applied.
 *
 * @example
 * completeCode('`code')
 * // Returns: '`code`'
 */
export function completeCode(content: string): string {
  if (!content.includes('`') && !content.includes('~~~'))
    return content

  const analysis = getCompletionAnalysis(content)
  const { ranges, unclosedFence } = analysis.codeFences
  if (unclosedFence) {
    const { start, marker, prefix } = unclosedFence
    if (marker.startsWith('`') && start + marker.length === content.length)
      return content.slice(0, start).trimEnd()

    // Keep paired ticks in code such as a JavaScript template literal.
    if (marker === '```' && content.endsWith('`'))
      content = hidePartialCloser(content)

    return `${content}${content.endsWith('\n')
      ? ''
      : '\n'}${prefix}${marker}`
  }

  const last = ranges.at(-1)
  if (last && !content.slice(last.end).trim())
    return content

  return completeInlineCode(content, analysis.getLastParagraph())
}

function hidePartialCloser(content: string): string {
  const line = content.slice(content.lastIndexOf('\n') + 1)
  const ticks = line.match(/`+$/)?.[0] ?? ''
  if (ticks.length > 2 || line.slice(0, -ticks.length).includes(ticks)
    || isEscapedCharacter(line, line.length - ticks.length)) {
    return content
  }
  return content.slice(0, -ticks.length)
}

function completeInlineCode(content: string, paragraph: CompletionParagraphAnalysis): string {
  if (paragraph.inlineCodeRanges.at(-1)?.end === paragraph.content.trimEnd().length)
    return content

  const span = completePartialInlineTripleBacktickSpan(content)
  if (span !== undefined)
    return span

  const cleaned = removeTrailingIncompleteBackticks(content)
  if (cleaned !== content)
    return cleaned

  for (const run of paragraph.content.matchAll(/`+/g)) {
    if (run[0].length === 1 && !isEscapedCharacter(paragraph.content, run.index)
      && !isPositionInRanges(run.index, paragraph.codeBlockRanges)
      && !isPositionInRanges(run.index, paragraph.inlineCodeRanges)
      && paragraph.content.slice(run.index + 1).trim()) {
      return `${content}\``
    }
  }

  return content
}

/**
 * Complete a same-line triple-backtick code span whose closing run currently
 * contains only one or two backticks. A multiline opener remains a fenced code
 * block and is handled by the existing block completion path.
 */
function completePartialInlineTripleBacktickSpan(content: string): string | undefined {
  const contentWithoutTrailingWhitespace = content.trimEnd()
  let closerStart = contentWithoutTrailingWhitespace.length
  while (closerStart > 0 && contentWithoutTrailingWhitespace[closerStart - 1] === '`')
    closerStart -= 1

  const closerLength = contentWithoutTrailingWhitespace.length - closerStart
  if (closerLength < 1 || closerLength > 2 || isEscapedCharacter(contentWithoutTrailingWhitespace, closerStart))
    return undefined

  const lineStart = contentWithoutTrailingWhitespace.lastIndexOf('\n', closerStart - 1) + 1
  const openerStart = contentWithoutTrailingWhitespace.lastIndexOf('```', closerStart - 1)
  if (openerStart < lineStart
    || isEscapedCharacter(contentWithoutTrailingWhitespace, openerStart)
    || contentWithoutTrailingWhitespace[openerStart - 1] === '`'
    || contentWithoutTrailingWhitespace[openerStart + 3] === '`'
    || openerStart + 3 === closerStart) {
    return undefined
  }

  const trailingWhitespace = content.slice(contentWithoutTrailingWhitespace.length)
  return `${contentWithoutTrailingWhitespace}${'`'.repeat(3 - closerLength)}${trailingWhitespace}`
}

/**
 * Remove trailing incomplete backtick sequences
 * If content ends with `, ``, or ``` (without content after), remove them
 * This prevents showing intermediate states during streaming
 */
function removeTrailingIncompleteBackticks(content: string): string {
  // Check if content ends with backticks (possibly preceded/followed by whitespace)
  const match = content.match(trailingBackticksPattern)

  if (!match || !match[1])
    return content

  const backtickSequence = match[1]
  const backtickPos = match.index ?? 0
  if (isEscapedCharacter(content, backtickPos))
    return content

  const beforeBackticks = content.substring(0, backtickPos)
  const afterBackticks = content.substring(backtickPos + backtickSequence.length)

  return beforeBackticks.replace(trailingWhitespacePattern, '') + afterBackticks
}
