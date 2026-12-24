// @vitest-environment happy-dom
import { createMermaidRuntime, mermaid } from '@stream-markdown/mermaid'
import { describe, expect, it } from 'vitest'

const code = 'flowchart LR\n  A --> B'

describe('mermaid isolation', () => {
  it('keeps the theme of each concurrent render on a shared extension', async () => {
    const extension = mermaid()
    const render = (isDark: boolean) => extension.render({ code, isDark })

    const [light, dark] = await Promise.all([
      render(false),
      render(true),
    ])
    const [darkAgain, lightAgain] = await Promise.all([
      render(true),
      render(false),
    ])

    const palette = (svg?: string) => svg?.match(/#[\da-f]{6}\b/gi)
    expect(palette(light.svg)).toBeTruthy()
    expect(palette(dark.svg)).toBeTruthy()
    expect(palette(light.svg)).not.toEqual(palette(dark.svg))
    expect(palette(lightAgain.svg)).toEqual(palette(light.svg))
    expect(palette(darkAgain.svg)).toEqual(palette(dark.svg))
  })

  it('keeps layout settings when another extension loads', async () => {
    const compact = mermaid({
      config: {
        flowchart: { rankSpacing: 35 },
      },
    })
    const wide = mermaid({
      config: {
        flowchart: { rankSpacing: 175 },
      },
    })
    async function viewBox(extension: typeof compact) {
      const { svg } = await extension.render({ code, isDark: false })
      return svg?.match(/viewBox="([^"]+)"/)?.[1]
    }

    const first = await viewBox(compact)
    expect(first).toBeTruthy()
    const second = await viewBox(wide)
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
    expect(await viewBox(compact)).toBe(first)
  })

  it('reads the runtime theme once per render and respects inline directives', async () => {
    let reads = 0
    const runtime = createMermaidRuntime({
      isDark: () => ++reads > 1,
    })
    expect((await runtime.render(code)).valid).toBe(true)
    expect(reads).toBe(1)
    expect((await runtime.render(`%%{init: {"theme": "neutral"}}%%\n${code}`)).valid).toBe(true)
    expect(reads).toBe(1)
  })
})
