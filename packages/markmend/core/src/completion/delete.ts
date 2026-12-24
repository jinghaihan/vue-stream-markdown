import type { CompletionContext } from '../types'
import type { TextRange } from './utils'
import { getCompletionAnalysis } from './context'
import { doubleTildePattern } from './pattern'
import {
  hideBareFormattingMarker,
  isEscapedCharacter,
  isPositionInRanges,
  isWithinHtmlTag,
  isWithinLinkOrImageUrl,
  isWithinMathBlock,
  maskEscapedMarkdownMarkers,
  maskInlineCodeMarkdownMarkers,
  maskStandaloneUrls,
  removeCodeBlocks,
  removeUrlsFromText,
} from './utils'

interface TildeMarkerAnalysis {
  countingContent: string
  maskedEscapedContent: string
  pairCount: number
}

/**
 * Complete incomplete strikethrough syntax.
 *
 * @param content - Markdown content, potentially incomplete during streaming.
 * @param options - Optional completion context.
 * @returns The content with the applicable completion applied.
 *
 * @example
 * completeDelete('~~text')
 * // Returns: '~~text~~'
 */
export function completeDelete(
  content: string,
  options?: CompletionContext,
): string {
  if (!content.includes('~'))
    return content

  const analysis = getCompletionAnalysis(content, options)
  // Don't process if we're inside a code block (unclosed)
  if (analysis.hasUnclosedCodeBlock)
    return content

  const hiddenBareMarker = hideBareFormattingMarker(
    content,
    ['~', '~~'],
    analysis.getLastParagraph().content,
  )
  if (hiddenBareMarker !== undefined) {
    return options?.hideBareFormattingMarkers === false
      ? content
      : hiddenBareMarker
  }

  // Find the last paragraph (after the last blank line)
  // A blank line is defined as a line with only whitespace
  const paragraph = analysis.getLastParagraph()
  const {
    content: lastParagraph,
    inlineCodeRanges,
  } = paragraph
  if (paragraph.isFullyCodeBlock)
    return content

  const markerAnalysis = analyzeTildeMarkers(lastParagraph, inlineCodeRanges, paragraph.codeBlockRanges)

  // Count ~~ in the last paragraph only (excluding code blocks and URLs)
  const count = markerAnalysis.pairCount

  // If ends with single ~, we need to check if it should be completed to ~~
  const trailingSingleTildeResult = completeTrailingSingleTilde(content, markerAnalysis)
  if (trailingSingleTildeResult !== undefined)
    return trailingSingleTildeResult

  // Only complete if:
  // 1. Odd number of ~~ (unclosed)
  // 2. There's actual content after the last ~~ (not just `~~` alone)
  if (count % 2 === 1) {
    // Find the last ~~ in original lastParagraph, skipping code blocks
    const actualLastTildePos = findLastTildePosition(
      lastParagraph,
      inlineCodeRanges,
      markerAnalysis.maskedEscapedContent,
      paragraph.codeBlockRanges,
    )
    if (actualLastTildePos === -1) {
      return content
    }
    const absoluteLastTildePos = paragraph.startOffset + actualLastTildePos

    // Check if the tilde is in math block, link/image URL, or HTML tag
    if (isWithinMathBlock(content, absoluteLastTildePos) || isWithinLinkOrImageUrl(content, absoluteLastTildePos) || isWithinHtmlTag(content, absoluteLastTildePos)) {
      // Don't process if inside math block, link/image URL, or HTML tag
      return content
    }

    return completeDeleteContent(content, markerAnalysis.countingContent)
  }

  return content
}

function completeTrailingSingleTilde(content: string, markerAnalysis: TildeMarkerAnalysis): string | undefined {
  if (!content.endsWith('~') || content.endsWith('~~') || isEscapedCharacter(content, content.length - 1))
    return undefined

  const withoutUrls = markerAnalysis.countingContent.slice(0, -1)
  const count = markerAnalysis.pairCount

  const lastTildePos = withoutUrls.lastIndexOf('~~')
  if (count % 2 === 1
    && lastTildePos >= 0
    && withoutUrls.substring(lastTildePos + 2).length > 0) {
    return `${content}~`
  }

  return content
}

function analyzeTildeMarkers(
  content: string,
  inlineCodeRanges: TextRange[],
  codeBlockRanges: TextRange[],
): TildeMarkerAnalysis {
  const withoutInlineCode = maskInlineCodeMarkdownMarkers(content, inlineCodeRanges)
  const maskedEscapedContent = maskEscapedMarkdownMarkers(withoutInlineCode, '~')
  const withoutCodeBlocks = removeCodeBlocks(maskedEscapedContent, codeBlockRanges)
  const countingContent = maskStandaloneUrls(removeUrlsFromText(withoutCodeBlocks))

  return {
    countingContent,
    maskedEscapedContent,
    pairCount: countingContent.match(doubleTildePattern)?.length ?? 0,
  }
}

function findLastTildePosition(
  paragraph: string,
  inlineCodeRanges: TextRange[],
  maskedEscapedTildes: string,
  codeBlockRanges: TextRange[],
): number {
  let lastTildePos = -1

  for (let index = 0; index < paragraph.length - 1; index += 1) {
    if (!paragraph.startsWith('~~', index))
      continue

    if (isPositionInRanges(index, codeBlockRanges)
      || isPositionInRanges(index, inlineCodeRanges)
      || maskedEscapedTildes.substring(index, index + 2) !== '~~') {
      index += 1
      continue
    }

    lastTildePos = index
    index += 1
  }

  return lastTildePos
}

function completeDeleteContent(content: string, maskedContent: string): string {
  const afterLast = maskedContent.substring(maskedContent.lastIndexOf('~~') + 2)
  if (afterLast.trim().length > 0)
    return `${content}~~`

  return content.substring(0, content.length - afterLast.length - 2).trimEnd()
}
