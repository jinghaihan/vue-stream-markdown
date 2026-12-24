// @vitest-environment happy-dom
import type { CodeExtension, CodeHighlightResult } from '@stream-markdown/core'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h, ref } from 'vue'
import { Markdown } from 'vue-stream-markdown'
import CodeContent from '../../packages/vue/src/components/renderers/code/content.vue'

function createTokens(htmlStyle?: Record<string, string>) {
  return {
    bg: '#fff',
    fg: '#000',
    themeName: 'test',
    tokens: [
      [
        {
          content: 'const value = 1',
          htmlStyle,
        },
      ],
    ],
  }
}

describe('code content', () => {
  it('starts line numbers at the requested line', () => {
    const wrapper = mount(CodeContent, {
      props: {
        code: 'first\nsecond',
        lang: 'typescript',
        languageClass: 'language-typescript',
        startLine: 10,
      },
    })

    const pre = wrapper.get('pre')
    expect(pre.attributes('data-start-line')).toBe('10')
    expect(pre.attributes('style')).toContain('counter-reset: line 9')
  })

  it('keeps the code DOM when highlighted tokens arrive', async () => {
    const wrapper = mount(CodeContent, {
      props: {
        code: 'const value = 1',
        lang: 'typescript',
        languageClass: 'language-typescript',
      },
    })
    const container = wrapper.element
    const pre = wrapper.get('pre').element
    const line = wrapper.get('[data-stream-markdown="code-line"]').element

    await wrapper.setProps({
      tokens: createTokens({ color: '#0f0' }),
    } as never)

    expect(wrapper.element).toBe(container)
    expect(wrapper.get('pre').element).toBe(pre)
    expect(wrapper.get('[data-stream-markdown="code-line"]').element).toBe(line)
    expect(wrapper.attributes('data-stream-markdown')).toBe('shiki')
  })

  it.each<[number, string, string]>([
    [98, '2ch', '3ch'],
    [998, '3ch', '4ch'],
    [9998, '4ch', '5ch'],
  ])('widens the line number gutter when code starting at %i crosses a digit boundary', async (startLine, before, after) => {
    const wrapper = mount(CodeContent, {
      props: {
        code: 'first\nsecond',
        lang: 'typescript',
        languageClass: 'language-typescript',
        startLine,
      },
    })
    const pre = wrapper.get('pre').element
    expect(pre.style.getPropertyValue('--stream-markdown-line-number-width')).toBe(before)
    await wrapper.setProps({ code: 'first\nsecond\nthird' } as never)
    expect(pre.style.getPropertyValue('--stream-markdown-line-number-width')).toBe(after)
    await wrapper.setProps({ showLineNumbers: false } as never)
    expect(pre.style.getPropertyValue('--stream-markdown-line-number-width')).toBe('')
    wrapper.unmount()
  })
})

function mountStreamingCode() {
  const pending: ((color: string) => void)[] = []
  const extension: CodeExtension = {
    preload: () => {},
    dispose: () => {},
    highlight: ({ code }) => new Promise<CodeHighlightResult>((resolve) => {
      pending.push(color => resolve({
        tokens: code.split('\n').map(content => [
          {
            content,
            htmlStyle: { color },
          },
        ]),
      }))
    }),
  }
  const content = ref('')
  const wrapper = mount(() => h(Markdown, {
    content: content.value,
    extensions: { code: extension },
    mode: 'streaming',
    controls: false,
  }))
  const update = async (code: string, language = 'ts') => {
    content.value = `~~~${language}\n${code}`
    await vi.dynamicImportSettled()
    await flushPromises()
  }
  const lines = () => wrapper.findAll('[data-stream-markdown="code-line"]').map(line => line.element.textContent)
  return { wrapper, update, pending, lines }
}

describe('streaming code highlighting', () => {
  it('shows appended text immediately and keeps existing colors while highlights arrive out of order', async () => {
    const { wrapper, update, pending, lines } = mountStreamingCode()
    await update('const a')
    expect(lines()).toEqual(['const a'])
    pending[0]!('red')
    await flushPromises()
    const first = wrapper.get('pre code span').element as HTMLElement

    await update('const a = 1')
    expect(lines()).toEqual(['const a = 1'])
    await update('const a = 1\n\n  const b = 2')
    const expected = ['const a = 1', '', '  const b = 2']
    expect(lines()).toEqual(expected)
    expect(wrapper.get('pre code span').element).toBe(first)
    expect(first.style.color).toBe('red')
    expect(wrapper.findAll('pre code span').at(-1)?.attributes('style') ?? '').not.toContain('red')

    pending[2]!('green')
    await flushPromises()
    pending[1]!('blue')
    await flushPromises()
    expect(lines()).toEqual(expected)
    expect(first.style.color).toBe('green')
    wrapper.unmount()
  })

  it.each<[string, string, string]>([
    ['replacement', 'return 1', 'ts'],
    ['truncation', 'const', 'ts'],
    ['language change', 'const a = 1', 'js'],
  ])('shows plain code on %s until its own highlight is ready', async (_, code, language) => {
    const { wrapper, update, pending, lines } = mountStreamingCode()
    await update('const a')
    pending[0]!('red')
    await flushPromises()
    await update(code, language)
    expect(lines()).toEqual([code])
    expect(wrapper.find('[data-stream-markdown="shiki"]').exists()).toBe(false)
    pending[1]!('green')
    await flushPromises()
    expect(wrapper.find('[data-stream-markdown="shiki"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
