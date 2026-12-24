function delimiterAt(text: string, index: number, start: number): string {
  const char = text[index]
  if (char === '<' && index === start)
    return '>'
  if ((char === '"' || char === '\'') && text[index - 1]?.trim() === '')
    return char
  return ''
}

/** Stop at the outer ')' and report the delimiters still missing at EOF. */
export function scanDestination(text: string, start: number) {
  let depth = 1
  let closer = ''
  let index = start
  for (; index < text.length; index++) {
    const char = text[index]
    if (char === '\n')
      break
    if (char === '\\') {
      index++
    }
    else if (closer) {
      closer = char === closer
        ? ''
        : closer
    }
    else if (char === '(') {
      depth++
    }
    else if (char === ')') {
      depth--
    }
    else {
      closer = delimiterAt(text, index, start)
    }

    if (!depth)
      return { end: index, suffix: '' }
  }

  // An unfinished escape must not consume the first temporary closer.
  const escape = index > text.length
    ? '\\'
    : ''
  return {
    end: Math.min(index, text.length),
    suffix: escape + closer + ')'.repeat(depth),
  }
}

/** Links and images use the same destination syntax, including nested labels. */
export function* linkDestinations(text: string) {
  if (!text.includes(']('))
    return

  let brackets = 0
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') {
      index++
      continue
    }
    if (char === '[')
      brackets++
    if (char !== ']' || !brackets)
      continue
    brackets--
    if (text[index + 1] !== '(')
      continue

    const start = index + 2
    const { end, suffix } = scanDestination(text, start)
    yield { start, end, suffix }
    index = end
  }
}
