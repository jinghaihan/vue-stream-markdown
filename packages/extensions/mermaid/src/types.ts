import type { MaybeGetter, SharedCdnOptions } from '@stream-markdown/core'
import type { MermaidConfig } from 'mermaid'

export type { MaybeGetter }
export type { MermaidConfig } from 'mermaid'

export interface MermaidRenderResult {
  svg?: string
  error?: string
  valid: boolean
}

export interface MermaidParseResult {
  valid: boolean
  error?: string
}

export interface MermaidRuntimeOptions {
  theme?: MaybeGetter<[string, string] | undefined>
  config?: MaybeGetter<MermaidConfig | undefined>
  cdnOptions?: MaybeGetter<SharedCdnOptions | undefined>
  isDark?: MaybeGetter<boolean | undefined>
}

export interface MermaidRuntime {
  installed: Promise<boolean>
  preload: () => Promise<void>
  load: () => Promise<void>
  dispose: () => void
  parse: (code: string) => Promise<MermaidParseResult>
  render: (code: string, isDark?: boolean) => Promise<MermaidRenderResult>
}
