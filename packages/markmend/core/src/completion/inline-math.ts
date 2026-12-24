import type { CompletionContext } from '../types'
import type { CompletionParagraphAnalysis } from './context'
import { getCompletionAnalysis } from './context'
import { isEscapedCharacter, isPositionInRanges } from './utils'

/**
 * Complete incomplete inline math syntax.
 *
 * @param content - Markdown content, potentially incomplete during streaming.
 * @param context - Optional completion context.
 * @returns The content with the applicable completion applied.
 *
 * @example
 * completeInlineMath('$$x')
 * // Returns: '$$x$$'
 */
export function completeInlineMath(content: string, context?: CompletionContext): string {
  // Handle bare single $ first
  if (content === '$') {
    return ''
  }

  if (!content.includes('$'))
    return content

  // Don't process if we're inside a code block (unclosed)
  const analysis = getCompletionAnalysis(content, context)
  if (analysis.hasUnclosedCodeBlock)
    return content

  // Find the last paragraph (after the last blank line)
  const paragraph = analysis.getLastParagraph()
  const lastParagraph = paragraph.content

  let count = 0
  let lastDollarPos = -1
  for (const match of lastParagraph.matchAll(/`+|\$\$/g)) {
    if (isPositionInRanges(match.index, paragraph.codeBlockRanges)
      || isPositionInRanges(match.index, paragraph.inlineCodeRanges)) {
      continue
    }

    // An unmatched inline delimiter protects the rest of the paragraph.
    if (match[0] !== '$$') {
      if (!isEscapedCharacter(lastParagraph, match.index))
        break
      continue
    }

    count++
    lastDollarPos = match.index
  }

  if (count % 2 === 1)
    return completeInlineMathContent(content, paragraph, lastParagraph, lastDollarPos)

  return content
}

function completeInlineMathContent(
  content: string,
  paragraph: CompletionParagraphAnalysis,
  lastParagraph: string,
  lastDollarPos: number,
): string {
  let afterLast = lastParagraph.substring(lastDollarPos + 2)

  // Inline math cannot contain newlines.
  if (afterLast.includes('\n'))
    return content

  // A single trailing dollar is not content for an inline math expression.
  if (afterLast.trim() === '$')
    return content

  // Remove a single trailing dollar before adding the closing delimiter.
  const shouldRemoveTrailingDollar = afterLast.endsWith('$') && !afterLast.endsWith('$$')
  if (shouldRemoveTrailingDollar)
    afterLast = afterLast.slice(0, -1)

  if (afterLast.trim().length === 0) {
    const actualLastDollarPos = paragraph.startOffset + lastDollarPos
    return content.slice(0, actualLastDollarPos).trimEnd()
  }

  if (!shouldRemoveTrailingDollar)
    return `${content}$$`

  const actualLastDollarPos = paragraph.startOffset + lastDollarPos
  const contentBeforeMath = content.substring(0, actualLastDollarPos + 2)
  const contentAfterMath = lastParagraph.substring(lastDollarPos + 2, lastParagraph.length - 1)
  return `${contentBeforeMath}${contentAfterMath}$$`
}
