import type { ComarkPlugin, MarkdownExitPlugin } from 'comark'

/**
 * GFM autolink literals only accept email domains that contain a dot and end
 * with an ASCII letter, so version-like strings such as `package@1.0.3` stay
 * plain text.
 */
function isGfmEmailDomain(domain: string): boolean {
  return domain.includes('.') && /[a-z]$/i.test(domain)
}

/**
 * Tighten Comark's default linkify so `mailto:` matches follow the same email
 * rule as GitHub Flavored Markdown autolink literals.
 */
export function createGfmEmailLinkifyPlugin(): ComarkPlugin {
  const applyGfmEmailLinkify: MarkdownExitPlugin = (md) => {
    const linkify = md.linkify
    if (!linkify)
      return

    const match = linkify.match.bind(linkify)
    linkify.match = (text) => {
      const matches = match(text)
      if (!matches)
        return matches

      const filtered = matches.filter((item) => {
        if (item.schema !== 'mailto:')
          return true
        const at = item.raw.lastIndexOf('@')
        return at !== -1 && isGfmEmailDomain(item.raw.slice(at + 1))
      })
      return filtered.length > 0
        ? filtered
        : null
    }
  }

  return {
    name: 'gfm-email-linkify',
    markdownItPlugins: [applyGfmEmailLinkify],
  }
}
