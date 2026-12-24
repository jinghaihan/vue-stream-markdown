import type { SharedCdnOptions } from '@stream-markdown/core'
import type { MaybeGetter } from './types'
import {
  dynamicImport,
  getModuleStrategy,
  isModuleEnabled,
  isSupportESM,
  removeTrailingSlash,
  resolveGetter,
} from '@stream-markdown/core'
import { MERMAID_VERSION } from './constants'

export interface MermaidCdnLoaderOptions {
  cdnOptions?: MaybeGetter<SharedCdnOptions | undefined>
}

export function createMermaidCdnLoader(options?: MermaidCdnLoaderOptions) {
  function getCdnUrl(): string | undefined {
    const cdnOptions = resolveGetter(options?.cdnOptions)
    const enabled = isModuleEnabled(cdnOptions?.mermaid)
    const strategy = getModuleStrategy(cdnOptions?.mermaid)
    const baseUrl = cdnOptions?.baseUrl
      ? removeTrailingSlash(cdnOptions.baseUrl)
      : ''
    const customGetter = !!cdnOptions?.getUrl

    if (!enabled)
      return undefined
    if (!baseUrl && !customGetter)
      return undefined

    if (customGetter) {
      const url = cdnOptions?.getUrl?.('mermaid', MERMAID_VERSION)
      if (url)
        return url
    }

    const umd = `${baseUrl}/mermaid@${MERMAID_VERSION}/dist/mermaid.min.js`
    if (strategy === 'umd')
      return umd

    return isSupportESM()
      ? `${baseUrl}/mermaid@${MERMAID_VERSION}/+esm`
      : umd
  }

  async function loadCdn(): Promise<typeof import('mermaid') | undefined> {
    const url = getCdnUrl()
    if (!url)
      return undefined

    const module = await dynamicImport<typeof import('mermaid')>(url)
    if (Object.keys(module).length === 0 && typeof window !== 'undefined')
      return window.mermaid ?? module
    return module
  }

  return {
    getCdnUrl,
    loadCdn,
  }
}
