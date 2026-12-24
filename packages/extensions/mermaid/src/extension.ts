import type { MermaidExtension } from '@stream-markdown/core'
import type { MermaidRuntimeOptions } from './types'
import { createMermaidRuntime } from './runtime'

export interface MermaidExtensionOptions<TErrorComponent = never>
  extends Omit<MermaidRuntimeOptions, 'isDark'> {
  errorComponent?: TErrorComponent
}

export function mermaid<TErrorComponent = never>(
  options: MermaidExtensionOptions<TErrorComponent> = {},
): MermaidExtension<TErrorComponent> {
  const runtime = createMermaidRuntime(options)

  return {
    errorComponent: options.errorComponent,
    preload: runtime.preload,
    dispose: runtime.dispose,
    supports: () => true,
    render(input) {
      return runtime.render(input.code, input.isDark)
    },
  }
}
