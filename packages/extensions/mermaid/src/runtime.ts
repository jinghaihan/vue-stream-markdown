import type { Mermaid, MermaidConfig } from 'mermaid'
import type {
  MermaidParseResult,
  MermaidRenderResult,
  MermaidRuntime,
  MermaidRuntimeOptions,
} from './types'
import { randomStr } from '@antfu/utils'
import { isClient, resolveGetter } from '@stream-markdown/core'
import { DEFAULT_MERMAID_THEME } from './constants'
import { createMermaidCdnLoader } from './mermaid-cdn'

async function hasBundledMermaidModule() {
  try {
    await import('mermaid')
    return true
  }
  catch {
    return false
  }
}

function toError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error)
}

function assertMermaidModule(
  module: unknown,
  source: string,
): asserts module is Mermaid {
  const candidate = module as Partial<Mermaid> | null
  const missing = [
    typeof candidate?.initialize === 'function'
      ? undefined
      : 'initialize',
    typeof candidate?.parse === 'function'
      ? undefined
      : 'parse',
    typeof candidate?.prepare === 'function'
      ? undefined
      : 'prepare',
    typeof candidate?.render === 'function'
      ? undefined
      : 'render',
  ].filter((name): name is string => !!name)

  if (missing.length > 0) {
    const exports = candidate && typeof candidate === 'object'
      ? Object.keys(candidate).sort().join(', ') || '(none)'
      : typeof candidate
    throw new Error(
      `[vue-stream-markdown] Invalid Mermaid module from ${source}. `
      + `Missing: ${missing.join(', ')}. `
      + `Received exports: ${exports}. Expected the Mermaid runtime API.`,
    )
  }
}

export function createMermaidRuntime(options: MermaidRuntimeOptions = {}): MermaidRuntime {
  const cdnLoader = createMermaidCdnLoader({ cdnOptions: options.cdnOptions })
  let renderer: ReturnType<typeof loadRenderer> | undefined

  function wrapThemeCode(code: string, isDark?: boolean): string {
    if (code.startsWith('%%{'))
      return code

    const [light, dark] = resolveGetter(options.theme) ?? DEFAULT_MERMAID_THEME
    const theme = (isDark ?? resolveGetter(options.isDark))
      ? dark
      : light
    return `%%{init: {"theme": "${theme}"}}%%\n${code}`
  }

  async function isEnabled(): Promise<boolean> {
    try {
      if (await hasBundledMermaidModule())
        return true

      return !!cdnLoader.getCdnUrl()
    }
    catch {
      return false
    }
  }

  async function loadRenderer() {
    const module = await cdnLoader.loadCdn() ?? await import('mermaid')
    const instance = module.createMermaid?.()
    const api = instance ?? module.default ?? module
    assertMermaidModule(api, cdnLoader.getCdnUrl() ?? 'the local "mermaid" package')

    const config: MermaidConfig = {
      startOnLoad: false,
      securityLevel: 'loose',
      ...resolveGetter(options.config),
    }
    if (instance) {
      instance.initialize(config)
      return instance
    }

    // The Mermaid 13 UMD build exposes only the shared API. Keep its defaults intact.
    return {
      parse: (code: string) => api.prepare(code, { config }),
      render: (id: string, code: string) => api.render(id, code, { config }),
    }
  }

  function getRenderer() {
    if (!renderer) {
      const pending = loadRenderer().catch((error) => {
        if (renderer === pending)
          renderer = undefined
        throw error
      })
      renderer = pending
    }
    return renderer
  }

  async function parseSource(code: string, isDark?: boolean) {
    const source = wrapThemeCode(code, isDark)
    const api = await getRenderer()
    await api.parse(source)
    return { api, source }
  }

  async function parse(code: string): Promise<MermaidParseResult> {
    try {
      await parseSource(code)
      return { valid: true }
    }
    catch (error) {
      return {
        valid: false,
        error: toError(error),
      }
    }
  }

  async function render(code: string, isDark?: boolean): Promise<MermaidRenderResult> {
    let id: string | undefined
    try {
      const { api, source } = await parseSource(code, isDark)
      if (!isClient())
        return { valid: false }

      id = `mermaid-${randomStr()}`
      const result = await api.render(id, source)
      return { svg: result.svg, valid: true }
    }
    catch (error) {
      if (id)
        document.getElementById(`d${id}`)?.remove()
      return {
        valid: false,
        error: toError(error),
      }
    }
  }

  return {
    installed: isEnabled(),
    async preload() {
      if (await isEnabled())
        await getRenderer()
    },
    async load() {
      await getRenderer()
    },
    dispose() {
      renderer = undefined
    },
    parse,
    render,
  }
}
