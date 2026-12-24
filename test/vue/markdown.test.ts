// @vitest-environment happy-dom
import type { MarkdownElement } from 'vue-stream-markdown'
import { extractTableDataFromElement, tableDataToCSV, tableDataToMarkdown, tableDataToTSV } from '@stream-markdown/core'
import { math } from '@stream-markdown/math'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, markRaw, onMounted, onUnmounted } from 'vue'
import { useContext } from 'vue-stream-markdown'
import Button from '../../packages/vue/src/components/button.vue'
import MinimalVariant from '../../packages/vue/src/components/code-block/variants/minimal.vue'
import Markdown from '../../packages/vue/src/index.vue'
import footnoteContent from '../../playground/nuxt/app/markdown/footnote.md?raw'

// These tests exercise Markdown processing, not background UI component loading.
vi.mock('../../packages/vue/src/utils', async () => ({
  ...await vi.importActual<typeof import('../../packages/vue/src/utils')>('../../packages/vue/src/utils'),
  preloadAsyncComponents: async () => {},
}))

interface MarkdownTestVm {
  getDocument: () => { nodes: unknown[] }
}

interface MarkdownTestWrapper {
  setProps: (props: { content?: string, enableAnimate?: boolean, mode?: 'static' | 'streaming', caret?: 'block' | 'circle' }) => Promise<void>
}

describe('stream markdown', () => {
  it.each(['static', 'streaming'] as const)('exports complete table links without favicons in %s mode', async (mode) => {
    const content = '| [Docs](https://example.com/docs) |\n| --- |\n| [Guide](/guide) |'
    const wrapper = mount(Markdown, {
      props: {
        content,
        mode,
        controls: false,
        enableAnimate: false,
      },
    })
    try {
      await vi.dynamicImportSettled()
      await flushPromises()
      const table = wrapper.get('table')
      expect(table.find('th [data-stream-markdown="link-favicon-image"]').exists()).toBe(true)
      const data = extractTableDataFromElement(table.element)
      expect(tableDataToMarkdown(data)).toBe(content)
      expect(tableDataToCSV(data)).toBe('[Docs](https://example.com/docs)\n[Guide](/guide)')
      expect(tableDataToTSV(data)).toBe(tableDataToCSV(data))
    }
    finally {
      wrapper.unmount()
    }
  })

  it('copies rich table links without favicons or partial destinations and leaves the rendered table intact', async () => {
    const write = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue()
    const content = '| Resource |\n| --- |\n| [Docs](https://example.com/docs) and [Wait](https://example.com/partial'
    const wrapper = mount(Markdown, {
      props: {
        content,
        mode: 'streaming',
        enableAnimate: false,
        locale: 'en-US',
      },
    })
    try {
      await vi.dynamicImportSettled()
      await flushPromises()
      const copy = wrapper.get('[data-stream-markdown="table-controls"]').getComponent(Button)
      copy.vm.$emit('click', new MouseEvent('click'), { label: 'Markdown', value: 'markdown' })
      await flushPromises()
      expect(write).toHaveBeenCalledOnce()
      const item = write.mock.calls[0]![0][0]!
      expect(await (await item.getType('text/plain')).text()).toContain('| [Docs](https://example.com/docs) and Wait |')
      const html = await (await item.getType('text/html')).text()
      expect(html).toContain('href="https://example.com/docs"')
      expect(html).toContain('Wait')
      expect(html).not.toContain('/partial')
      expect(html).not.toContain('link-favicon')
      expect(wrapper.get('table').findAll('a')).toHaveLength(2)
      expect(wrapper.get('table').find('[data-stream-markdown="link-favicon"]').exists()).toBe(true)
    }
    finally {
      write.mockRestore()
      wrapper.unmount()
    }
  })

  it('exports only the label until a streaming link destination is complete', async () => {
    const content = '| Resource |\n| --- |\n| [Docs](https://example.com/docs'
    const wrapper = mount(Markdown, {
      props: {
        content,
        mode: 'streaming',
        controls: false,
        enableAnimate: false,
      },
    })
    try {
      await vi.dynamicImportSettled()
      await flushPromises()
      const read = () => extractTableDataFromElement(wrapper.get('table').element)
      expect(tableDataToCSV(read())).toBe('Resource\nDocs')
      expect(tableDataToMarkdown(read())).toContain('| Docs |')

      const testWrapper = wrapper as unknown as MarkdownTestWrapper
      await testWrapper.setProps({ content: `${content}) |` })
      await flushPromises()
      expect(tableDataToMarkdown(read())).toBe(`${content}) |`)
    }
    finally {
      wrapper.unmount()
    }
  })

  it.each(['static', 'streaming'] as const)('exports each rendered table formula once in %s mode', async (mode) => {
    const content = String.raw`| Power $x^2$ | Index |
| --- | --- |
| Ratio $\frac{a}{b}$ | $x_1$ and $a\|b$ |`
    const wrapper = mount(Markdown, {
      props: {
        content,
        extensions: {
          math: math(),
        },
        controls: false,
        enableAnimate: false,
        mode,
      },
    })
    try {
      await vi.dynamicImportSettled()
      await vi.waitFor(() => expect(wrapper.findAll('table .katex')).toHaveLength(4))
      const data = extractTableDataFromElement(wrapper.get('table').element)
      expect(tableDataToCSV(data)).toBe('Power x^2,Index\nRatio \\frac{a}{b},x_1 and a|b')
      expect(tableDataToTSV(data)).toBe('Power x^2\tIndex\nRatio \\frac{a}{b}\tx_1 and a|b')
      expect(tableDataToMarkdown(data)).toBe(content)
    }
    finally {
      wrapper.unmount()
    }
  })

  it.each(['static', 'streaming'] as const)('preserves literal table text when exporting and rendering Markdown in %s mode', async (mode) => {
    const original = document.createElement('table')
    original.innerHTML = `
      <thead><tr><th>Type &lt;T&gt;</th><th>Entities</th></tr></thead>
      <tbody>
        <tr><td><code>Array&lt;string&gt;</code></td><td>&amp;copy; and &amp;#124;</td></tr>
        <tr><td>a&lt;br&gt;b<br>Next line</td><td>x &lt; y &amp; z &gt; w</td></tr>
        <tr><td><code>**hello** _word_ ~~deleted~~ \`code\`</code></td><td>[link](url) ![image](url)</td></tr>
        <tr><td><span>https</span>://example.com and <span>www</span>.example.com</td><td>name@example.com</td></tr>
      </tbody>
    `
    const data = extractTableDataFromElement(original)
    const wrapper = mount(Markdown, {
      props: {
        content: tableDataToMarkdown(data),
        controls: false,
        enableAnimate: false,
        mode,
      },
    })
    try {
      await vi.dynamicImportSettled()
      await flushPromises()
      expect(extractTableDataFromElement(wrapper.get('table').element)).toEqual(data)
      expect(wrapper.get('table').findAll('a')).toHaveLength(0)
    }
    finally {
      wrapper.unmount()
    }
  })

  it.each(['static', 'streaming'] as const)('preserves images and literal image syntax when exporting and rendering tables in %s mode', async (mode) => {
    const original = document.createElement('table')
    original.innerHTML = '<tbody><tr><th scope="row">Logo</th><td>Before <img alt="A | [logo]" src="/my%20logo.png?a=1&amp;b=2"> after</td><td>![fake](/fake.png)</td></tr></tbody>'
    const data = extractTableDataFromElement(original)
    const wrapper = mount(Markdown, {
      props: {
        content: tableDataToMarkdown(data),
        controls: false,
        enableAnimate: false,
        mode,
      },
    })
    try {
      await vi.dynamicImportSettled()
      await flushPromises()
      const table = wrapper.get('table')
      const image = table.get('img')

      expect(image.attributes('src')).toBe('/my%20logo.png?a=1&b=2')
      expect(image.attributes('alt')).toBe('A | [logo]')
      expect(table.findAll('img')).toHaveLength(1)
      expect(extractTableDataFromElement(table.element).rows).toEqual(data.rows)
    }
    finally {
      wrapper.unmount()
    }
  })

  it.each(['static', 'streaming'] as const)('renders sanitized and empty HTML links as inert text in %s mode', async (mode) => {
    const wrapper = mount(Markdown, {
      props: {
        content: '<a href="javascript:alert(1)">Unsafe link</a>\n\n<a href="">Empty link</a>',
        enableAnimate: false,
        mode,
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.text()).toContain('Unsafe link')
    expect(wrapper.text()).toContain('Empty link')
    expect(wrapper.findAll('a').map(link => link.html())).toEqual([])
    expect(wrapper.find('[data-stream-markdown="link-favicon"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('runs extension lifecycle hooks', async () => {
    const preload = vi.fn(async () => {})
    const dispose = vi.fn(() => {})
    const wrapper = mount(Markdown, {
      props: {
        content: 'Paragraph',
        extensions: {
          mermaid: {
            preload,
            dispose,
            supports: () => true,
            render: async () => ({ valid: true }),
          },
        },
        mode: 'static',
      },
    })

    await flushPromises()
    expect(preload).toHaveBeenCalledOnce()
    expect(dispose).not.toHaveBeenCalled()

    wrapper.unmount()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('renders a Comark document asynchronously', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '# Heading\n\nParagraph',
        enableAnimate: false,
        mode: 'streaming',
      },
    })

    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('Heading')
    expect(wrapper.get('p').text()).toBe('Paragraph')
    expect((wrapper.vm as unknown as MarkdownTestVm).getDocument().nodes).toHaveLength(2)
    wrapper.unmount()
  })

  it('emits end after the final static document is flushed', async () => {
    const end = vi.fn()
    const wrapper = mount(Markdown, {
      props: {
        content: 'Content with a footnote.[^note]\n\n[^note]: Definition',
        mode: 'static',
        onEnd: end,
      },
    })

    await flushPromises()

    expect(end).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('applies code fence line number metadata', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '```ts startLine=10 noLineNumbers\nconst value = 1\n```',
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    const code = wrapper.get('[data-stream-markdown="code"]')
    expect(code.attributes('data-start-line')).toBe('10')
    expect(code.attributes('data-show-line-numbers')).toBe('false')
    expect(code.attributes('style')).toContain('counter-reset: line 9')
    wrapper.unmount()
  })

  it.each(['modern', 'classic', 'minimal'] as const)('renders the %s code block variant', async (variant) => {
    const wrapper = mount(Markdown, {
      props: {
        content: '```ts\nconst value = 1\n```',
        codeOptions: { variant },
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.get('[data-stream-markdown="code-block"]').attributes('data-variant')).toBe(variant)
    wrapper.unmount()
  })

  it('does not render a collapse control for minimal code blocks', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '```ts\nconst value = 1\n```',
        codeOptions: { variant: 'minimal' },
        controls: {
          code: { collapse: true },
        },
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.find('[aria-label="Collapse"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps minimal code block actions floating over the code', () => {
    const wrapper = mount(MinimalVariant, {
      props: {
        collapsed: false,
        loading: false,
        actionCount: 3,
        setScrollRef: () => {},
      },
      slots: {
        actions: () => h('button', 'Copy'),
      },
    })

    const actions = wrapper.get('[data-stream-markdown="actions"]')
    expect(actions.classes()).toContain('absolute')
    expect(actions.classes()).toContain('right-4')
    expect(actions.classes()).not.toContain('shrink-0')
    expect(wrapper.get('[data-stream-markdown="fade-overlay"]').attributes('style')).toContain('width: 163px')
    wrapper.unmount()
  })

  it('gives minimal Mermaid previews a definite minimum height', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '```mermaid\ngraph TD\n```',
        codeOptions: { variant: 'minimal' },
        extensions: {
          mermaid: {
            preload: async () => {},
            dispose: () => {},
            supports: () => true,
            render: async () => ({ valid: true, svg: '<svg width="100" height="50"></svg>' }),
          },
        },
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.get('[data-stream-markdown="mermaid-previewer"]').attributes('style'))
      .toContain('height: 128px')
    wrapper.unmount()
  })

  it('provides every document image to the image renderer', async () => {
    let sources: string[] | undefined
    const Image = markRaw(defineComponent({
      inheritAttrs: false,
      props: {
        sources: Array<string>,
        src: String,
      },
      setup(props) {
        sources = props.sources
        return () => h('img', { src: props.src })
      },
    }))
    const wrapper = mount(Markdown, {
      props: {
        content: [
          '![First](https://example.com/first.png)',
          '![Second](https://example.com/second.png)',
        ].join('\n\n'),
        mode: 'static',
        uiComponents: { Image },
      },
    })

    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(sources).toEqual([
      'https://example.com/first.png',
      'https://example.com/second.png',
    ])
    wrapper.unmount()
  })

  it('preserves stable block elements while the tail grows', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '# Stable\n\nTail',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    const heading = wrapper.get('h1').element

    await testWrapper.setProps({ content: '# Stable\n\nTail grows' })
    await flushPromises()

    expect(wrapper.get('h1').element).toBe(heading)
    expect(wrapper.get('p').text()).toBe('Tail grows')
    wrapper.unmount()
  })

  it.each(['-', '*', '+', '1.', '1)'])('preserves parent text while streaming a nested %s item', async (marker) => {
    const parent = '- Stable blocks are reused as the tail grows\n- Only unfinished content keeps changing'
    const wrapper = mount(Markdown, {
      props: {
        content: parent,
        enableAnimate: true,
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()

    const findOnlyText = () => wrapper.findAll('[data-stream-markdown="text"]')
      .find(node => node.text().includes('Only'))!
    const text = findOnlyText()
    expect(text.element.parentElement?.tagName).toBe('P')

    const partial = `${parent}\n  ${marker} `
    await testWrapper.setProps({ content: partial })
    await flushPromises()

    expect(findOnlyText().element).toBe(text.element)
    expect(wrapper.findAll('li').map(item => item.text())).toEqual([
      'Stable blocks are reused as the tail grows',
      'Only unfinished content keeps changing',
    ])

    await testWrapper.setProps({ content: `${partial}Child` })
    await flushPromises()

    expect(findOnlyText().element).toBe(text.element)
    expect(wrapper.get('li li [data-stream-markdown="text"]').text()).toBe('Child')
    wrapper.unmount()
  })

  it('does not rerender a stable top-level block while the tail grows', async () => {
    let renderCount = 0
    const Callout = markRaw(defineComponent({
      setup(_props, { slots }) {
        return () => {
          renderCount += 1
          return h('aside', slots.default?.())
        }
      },
    }))
    const wrapper = mount(Markdown, {
      props: {
        components: { callout: Callout },
        content: '::callout\nStable\n::\n\nTail',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    expect(renderCount).toBe(1)

    await testWrapper.setProps({ content: '::callout\nStable\n::\n\nTail grows' })
    await flushPromises()

    expect(renderCount).toBe(1)
    wrapper.unmount()
  })

  it('keeps generated footnotes stable when later blocks arrive', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: 'Reference[^note]\n\n[^note]: Definition',
        enableAnimate: false,
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    const footnotes = wrapper.get('section').element

    await testWrapper.setProps({
      content: 'Reference[^note]\n\n[^note]: Definition\n\n## Later',
    })
    await flushPromises()

    expect(wrapper.get('section').element).toBe(footnotes)
    wrapper.unmount()
  })

  it('renders animated footnote definitions', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: 'Reference[^note]\n\n[^note]: Definition',
        mode: 'streaming',
      },
    })
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.text()).toContain('Definition')
    expect(wrapper.find('[data-stream-markdown="footnote-definition-button"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('keeps unresolved footnote markers invisible until their definitions arrive', async () => {
    const wrapper = mount(Markdown, {
      props: { content: 'Text[^note]', mode: 'streaming' },
    })
    const update = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    expect(wrapper.get('span[hidden]').isVisible()).toBe(false)
    const text = wrapper.get('[data-stream-markdown="text-word"]').element
    await update.setProps({ content: 'Text[^note]\n\n[^note]: Definition' })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(wrapper.find('span[hidden]').exists()).toBe(false)
    expect(wrapper.get('.footnote-ref').isVisible()).toBe(true)
    expect(wrapper.get('#fn-note').text()).toContain('Definition')
    expect(wrapper.get('[data-stream-markdown="text-word"]').element).toBe(text)
    wrapper.unmount()
  })

  it('grows all four late footnotes without replacing settled text or waiting for static mode', async () => {
    const content = footnoteContent
    const start = content.indexOf('\n[^1]:')
    const wrapper = mount(Markdown, {
      props: {
        content: content.slice(0, start),
        mode: 'streaming',
      },
    })
    const update = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    const bodyWord = wrapper.get('[data-stream-markdown="text-word"]').element
    const footnoteElements = new Map<string, Element>()
    for (let index = start + 1; index <= content.length; index++) {
      const input = content.slice(0, index)
      await update.setProps({ content: input })
      await flushPromises()
      expect(wrapper.get('[data-stream-markdown="text-word"]').element).toBe(bodyWord)
      for (const match of input.matchAll(/^\[\^([1-4])\]:(.*)$/gm)) {
        const id = `fn-${match[1]}`
        const item = wrapper.get(`[id="${id}"]`)
        const definition = match[2]!.trim()
        // A lone opening link bracket is intentionally hidden by completion.
        if (definition !== '[')
          expect(item.text()).toContain(definition)
        if (footnoteElements.has(id))
          expect(item.element).toBe(footnoteElements.get(id))
        footnoteElements.set(id, item.element)
      }
    }
    expect(footnoteElements.size).toBe(4)
    const before = wrapper.text()
    await update.setProps({ mode: 'static' })
    await flushPromises()
    expect(wrapper.text()).toBe(before)
    for (const [id, element] of footnoteElements)
      expect(wrapper.get(`[id="${id}"]`).element).toBe(element)
    wrapper.unmount()
  })

  it('flushes footnote definitions when streaming switches to static mode', async () => {
    const content = 'Reference[^note]\n\n[^note]: Definition\n\n## Later\n\nMore'
    const wrapper = mount(Markdown, {
      props: {
        content,
        enableAnimate: false,
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()

    await testWrapper.setProps({ mode: 'static' })
    await flushPromises()

    expect(wrapper.text()).toContain('Definition')
    wrapper.unmount()
  })

  it.each([false, true])('uses the custom caret only in the active text tail with animation=%s', async (enableAnimate) => {
    const Caret = markRaw(defineComponent({
      setup() {
        const { caret } = useContext()
        return () => h('span', { 'data-custom-caret': '' }, `Custom ${caret.value?.trim()}`)
      },
    }))
    const wrapper = mount(Markdown, {
      props: {
        content: 'Stable paragraph\n\nTail **bold**',
        mode: 'streaming',
        caret: 'block',
        enableAnimate,
        uiComponents: { Caret },
      },
    })
    const update = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    expect(wrapper.findAll('[data-custom-caret]')).toHaveLength(1)
    expect(wrapper.get('p:last-child strong [data-custom-caret]').text()).toBe('Custom ▋')

    await update.setProps({ caret: 'circle' })
    await flushPromises()
    expect(wrapper.get('[data-custom-caret]').text()).toBe('Custom ●')

    await update.setProps({ mode: 'static' })
    await flushPromises()
    expect(wrapper.find('[data-custom-caret]').exists()).toBe(false)

    await update.setProps({ mode: 'streaming', caret: undefined })
    await flushPromises()
    expect(wrapper.find('[data-custom-caret]').exists()).toBe(false)

    await update.setProps({ caret: 'block', content: '| Name |\n| --- |\n| Alice |' })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(wrapper.find('[data-custom-caret]').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    '| Name | Age |\n| --- | --- |',
    '| Name | Age |\n| --- | --- |\n| Alice | 30 |',
  ])('hides the streaming caret inside tables without clearing table loading', async (content) => {
    const wrapper = mount(Markdown, {
      props: {
        caret: 'block',
        content,
        enableAnimate: false,
        mode: 'streaming',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.get('[data-stream-markdown="table"]')).toBeTruthy()
    expect(wrapper.find('[data-stream-markdown="caret"]').exists()).toBe(false)
    expect(wrapper.find('[data-stream-markdown="spin"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the streaming caret in text following a table', async () => {
    const wrapper = mount(Markdown, {
      props: {
        caret: 'circle',
        content: [
          '| Name | Age |',
          '| --- | --- |',
          '| Alice | 30 |',
          '',
          'Following text',
        ].join('\n'),
        enableAnimate: false,
        mode: 'streaming',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.get('p [data-stream-markdown="caret"]').text()).toBe('●')
    expect(wrapper.find('table [data-stream-markdown="caret"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('parses emphasis next to CJK text consistently', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '**中文加粗。**后文\n\n*日本語の強調。*後文\n\n~~한국어 삭제.~~다음',
        enableAnimate: false,
        mode: 'static',
      },
    })

    await flushPromises()

    expect(wrapper.get('strong').text()).toBe('中文加粗。')
    expect(wrapper.get('em').text()).toBe('日本語の強調。')
    expect(wrapper.get('del').text()).toBe('한국어 삭제.')
    expect(wrapper.text()).not.toContain('**')
    expect(wrapper.text()).not.toContain('~~')
    wrapper.unmount()
  })

  it('keeps the active paragraph on its first letter until the block or stream ends', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '你好',
        mode: 'streaming',
        dir: 'auto',
        enableAnimate: false,
      },
    })
    const update = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()
    const first = wrapper.get('p')
    expect(first.attributes('dir')).toBe('ltr')

    const mixed = '你好 مرحبا بالعالم'
    await update.setProps({ content: mixed })
    await flushPromises()
    expect(wrapper.get('p').element).toBe(first.element)
    expect(first.attributes('dir')).toBe('ltr')

    await update.setProps({ content: `${mixed}\n\n123 ! \`code\` **مرحبا** long English text` })
    await flushPromises()
    expect(wrapper.findAll('p').map(p => p.attributes('dir'))).toEqual(['rtl', 'rtl'])
    expect(wrapper.get('code').attributes('dir')).toBe('ltr')

    await update.setProps({ mode: 'static' })
    await flushPromises()
    expect(wrapper.findAll('p').map(p => p.attributes('dir'))).toEqual(['rtl', 'ltr'])
    wrapper.unmount()
  })

  it.each(['-', '1.'])('only uses the first letter for the unfinished %s list item', async (marker) => {
    const wrapper = mount(Markdown, {
      props: {
        content: `${marker} 你好 مرحبا بالعالم\n${marker} ١٢٣ 你好 مرحبا بالعالم`,
        dir: 'auto',
        mode: 'streaming',
      },
    })
    await flushPromises()
    expect(wrapper.findAll('li').map(li => li.attributes('dir'))).toEqual(['rtl', 'ltr'])
    wrapper.unmount()
  })

  it.each(['ltr', 'rtl', undefined] as const)('respects a fixed or omitted direction (%s) while streaming', async (dir) => {
    const wrapper = mount(Markdown, {
      props: { content: 'مرحبا long English text', mode: 'streaming', dir },
    })
    await flushPromises()
    expect(wrapper.get('p').attributes('dir')).toBe(dir)
    wrapper.unmount()
  })

  it('ignores code content when detecting text direction', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: [
          'مرحبا `const englishIdentifierContainsManyLetters = true`',
          'Hello `مرحبا بالعالم هذا نص عربي طويل`',
        ].join('\n\n'),
        dir: 'auto',
        enableAnimate: false,
        mode: 'static',
      },
    })

    await flushPromises()

    const paragraphs = wrapper.findAll('p')
    expect(paragraphs[0]?.attributes('dir')).toBe('rtl')
    expect(paragraphs[1]?.attributes('dir')).toBe('ltr')
    expect(wrapper.findAll('code').every(code => code.attributes('dir') === 'ltr')).toBe(true)
    wrapper.unmount()
  })

  it('does not expose transient math errors while streaming', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '$$\n\\frac{1}{',
        enableAnimate: false,
        mode: 'streaming',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.find('[data-stream-markdown="error-component"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('passes raw Comark nodes to custom components', async () => {
    let receivedNode: MarkdownElement | undefined
    const Callout = defineComponent({
      inheritAttrs: false,
      props: ['node', 'type'],
      setup(props, { slots }) {
        receivedNode = props.node as MarkdownElement
        return () => h('aside', { 'data-type': props.type }, slots.default?.())
      },
    })
    const wrapper = mount(Markdown, {
      props: {
        components: {
          callout: markRaw(Callout),
        },
        content: '::callout{type="info"}\nNotice\n::',
        mode: 'static',
      },
    })

    await flushPromises()

    expect(wrapper.get('aside').attributes('data-type')).toBe('info')
    expect(wrapper.get('aside').text()).toBe('Notice')
    expect(receivedNode?.[0]).toBe('callout')
    wrapper.unmount()
  })

  it('passes per-node streaming state and stable keys to custom code blocks', async () => {
    const CodeBlock = markRaw(defineComponent({
      inheritAttrs: false,
      props: ['node', 'loading', 'nodeKey'],
      setup(_props, { slots }) {
        return () => h('section', slots.default?.())
      },
    }))
    const prefix = '```js\nfirst\n```\n\n'
    const wrapper = mount(Markdown, {
      props: {
        components: { pre: CodeBlock },
        content: `${prefix}> \`\`\`js\n> abc`,
        mode: 'streaming',
      },
    })
    const update = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()

    const initial = wrapper.findAllComponents(CodeBlock)
    expect(initial.map(block => block.props('loading'))).toEqual([false, true])
    const keys = initial.map(block => block.props('nodeKey'))
    expect(keys.every(key => typeof key === 'string' && key.length > 0)).toBe(true)
    expect(new Set(keys).size).toBe(2)
    const elements = initial.map(block => block.element)

    await update.setProps({ content: `${prefix}> \`\`\`js\n> abcdef` })
    await flushPromises()
    const growing = wrapper.findAllComponents(CodeBlock)
    expect(growing.map(block => block.props('nodeKey'))).toEqual(keys)
    expect(growing.map(block => block.props('loading'))).toEqual([false, true])
    expect(growing.map(block => block.element)).toEqual(elements)
    expect(growing[1]?.text()).toBe('abcdef')

    await update.setProps({ content: `${prefix}> \`\`\`js\n> abcdef\n> \`\`\`\n\nTail` })
    await flushPromises()
    expect(wrapper.findAllComponents(CodeBlock).map(block => block.props('loading'))).toEqual([false, false])

    await update.setProps({ content: `${prefix}> \`\`\`js\n> abcdef`, mode: 'static' })
    await flushPromises()
    const settled = wrapper.findAllComponents(CodeBlock)
    expect(settled.map(block => block.props('loading'))).toEqual([false, false])
    expect(settled.map(block => block.props('nodeKey'))).toEqual(keys)
    expect(settled.map(block => block.element)).toEqual(elements)
    wrapper.unmount()
  })

  it('renders configured literal tag content without Markdown formatting', async () => {
    const Mention = markRaw(defineComponent({
      setup(_props, { slots }) {
        return () => h('span', { 'data-mention': '' }, slots.default?.())
      },
    }))
    const wrapper = mount(Markdown, {
      props: {
        components: { mention: Mention },
        content: '<mention>@_some_username_</mention>',
        literalTagContent: ['mention'],
        mode: 'static',
      },
    })

    await flushPromises()

    expect(wrapper.get('[data-mention]').text()).toBe('@_some_username_')
    expect(wrapper.find('em').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps custom components mounted when switching to static mode', async () => {
    let mountCount = 0
    let unmountCount = 0
    const Heading = markRaw(defineComponent({
      inheritAttrs: false,
      setup(_props, { slots }) {
        onMounted(() => mountCount += 1)
        onUnmounted(() => unmountCount += 1)
        return () => h('h1', slots.default?.())
      },
    }))
    const wrapper = mount(Markdown, {
      props: {
        components: { h1: Heading },
        content: '# Heading',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()

    expect(mountCount).toBe(1)
    expect(unmountCount).toBe(0)

    await testWrapper.setProps({ mode: 'static' })
    await flushPromises()

    expect(mountCount).toBe(1)
    expect(unmountCount).toBe(0)

    wrapper.unmount()
    expect(unmountCount).toBe(1)
  })

  it('removes streaming text animations when switching to static mode', async () => {
    const wrapper = mount(Markdown, {
      props: {
        animation: 'fade-in',
        enableAnimate: true,
        content: 'Animated text',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await flushPromises()

    expect(wrapper.find('.stream-markdown-text-fade-in').exists()).toBe(true)

    await testWrapper.setProps({ enableAnimate: false, mode: 'static' })
    await flushPromises()

    expect(wrapper.find('.stream-markdown-text-fade-in').exists()).toBe(false)
    wrapper.unmount()
  })

  it('disables only the loading link and restores it in static mode', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '[Link](https://example.com)',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await vi.dynamicImportSettled()
    await flushPromises()
    const link = wrapper.get('[data-stream-markdown="link"]')

    expect(link.attributes('data-stream-markdown-loading')).toBe('true')
    expect(link.classes()).toContain('data-[stream-markdown-loading=true]:no-underline')

    await testWrapper.setProps({ mode: 'static' })
    await flushPromises()

    expect(wrapper.get('[data-stream-markdown="link"]').element).toBe(link.element)
    expect(link.attributes('data-stream-markdown-loading')).toBeUndefined()
    expect(link.classes()).toContain('underline')
    wrapper.unmount()
  })

  it('shows favicons by default without shifting while they load', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '[Link](https://example.com/docs)',
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    const slot = wrapper.get('[data-stream-markdown="link-favicon"]')
    const placeholder = slot.get('[data-stream-markdown="link-favicon-placeholder"]')
    const image = slot.get('[data-stream-markdown="link-favicon-image"]')
    expect(image.attributes('src')).toBe('https://example.com/favicon.ico')
    expect(image.classes()).toContain('opacity-0')
    expect(placeholder.element).toBeTruthy()

    await image.trigger('load')
    expect(slot.find('[data-stream-markdown="link-favicon-placeholder"]').exists()).toBe(false)
    expect(image.classes()).toContain('opacity-100')
    wrapper.unmount()
  })

  it('supports disabling and customizing link favicons', async () => {
    const disabled = mount(Markdown, {
      props: {
        content: '[Link](https://example.com)',
        linkOptions: { favicon: false },
        mode: 'static',
      },
    })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(disabled.find('[data-stream-markdown="link-favicon"]').exists()).toBe(false)
    disabled.unmount()

    const resolver = vi.fn((url: string) => `https://icons.example.com/?url=${encodeURIComponent(url)}`)
    const customized = mount(Markdown, {
      props: {
        content: '[Link](https://example.com/docs)',
        linkOptions: { favicon: resolver },
        mode: 'static',
      },
    })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(customized.get('[data-stream-markdown="link-favicon-image"]').attributes('src'))
      .toBe('https://icons.example.com/?url=https%3A%2F%2Fexample.com%2Fdocs')
    expect(resolver).toHaveBeenCalledWith('https://example.com/docs')
    customized.unmount()
  })

  it('keeps the favicon placeholder while a destination is incomplete and falls back to a globe', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: '[Link](https://example.com',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await vi.dynamicImportSettled()
    await flushPromises()

    const slot = wrapper.get('[data-stream-markdown="link-favicon"]')
    expect(slot.find('[data-stream-markdown="link-favicon-placeholder"]').exists()).toBe(true)
    expect(slot.find('[data-stream-markdown="link-favicon-image"]').exists()).toBe(false)

    await testWrapper.setProps({
      content: '[Link](https://example.com)',
      mode: 'static',
    })
    await flushPromises()
    const image = slot.get('[data-stream-markdown="link-favicon-image"]')
    await image.trigger('error')
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(slot.find('[data-stream-markdown="link-favicon-placeholder"]').exists()).toBe(false)
    expect(slot.find('[data-stream-markdown="link-favicon-fallback"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('uses a mail icon for email links without a website favicon', async () => {
    const MailIcon = defineComponent({
      setup(_, { attrs }) {
        return () => h('svg', { ...attrs, 'data-icon': 'mail' })
      },
    })
    const wrapper = mount(Markdown, {
      props: {
        content: '[Email](mailto:hello@example.com)',
        icons: { mail: MailIcon },
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.get('[data-stream-markdown="link-favicon-fallback"] [data-icon="mail"]')).toBeTruthy()
    wrapper.unmount()
  })

  it('replaces the link caret with a spinner while waiting for its destination', async () => {
    const wrapper = mount(Markdown, {
      props: {
        caret: 'block',
        content: '[Link](',
        mode: 'streaming',
      },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.find('[data-stream-markdown="caret"]').exists()).toBe(false)
    expect(wrapper.find('[data-stream-markdown="spin"]').exists()).toBe(true)

    await testWrapper.setProps({ content: '[Link](https://example.com' })
    await flushPromises()

    expect(wrapper.find('[data-stream-markdown="caret"]').exists()).toBe(false)
    expect(wrapper.find('[data-stream-markdown="spin"]').exists()).toBe(true)

    await testWrapper.setProps({ content: '[Link](https://example.com)' })
    await flushPromises()

    expect(wrapper.find('[data-stream-markdown="spin"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps the same link and spinner until the outer parenthesis arrives', async () => {
    const start = '[Java](https://en.wikipedia.org/wiki/Java_'
    const wrapper = mount(Markdown, {
      props: { content: start, mode: 'streaming' },
    })
    const testWrapper = wrapper as unknown as MarkdownTestWrapper
    await vi.dynamicImportSettled()
    await flushPromises()

    const link = wrapper.get('[data-stream-markdown="link"]').element
    for (const tail of [
      '(',
      '(programming',
      '(programming_language)',
      '(programming_language))',
    ]) {
      await testWrapper.setProps({ content: start + tail })
      await flushPromises()
      expect(wrapper.text()).toBe('Java')
      expect(wrapper.get('[data-stream-markdown="link"]').element).toBe(link)
      expect(wrapper.find('[data-stream-markdown="spin"]').exists()).toBe(!tail.endsWith('))'))
    }
    wrapper.unmount()
  })

  it('keeps the caret while the link label is incomplete', async () => {
    const wrapper = mount(Markdown, {
      props: {
        caret: 'block',
        content: '[Link',
        mode: 'streaming',
      },
    })
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.find('[data-stream-markdown="caret"]').exists()).toBe(true)
    expect(wrapper.find('[data-stream-markdown="spin"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders footnote back references as icon buttons', async () => {
    const wrapper = mount(Markdown, {
      props: {
        content: 'Reference[^note]\n\n[^note]: Definition',
        enableAnimate: false,
        mode: 'static',
      },
    })

    await vi.dynamicImportSettled()
    await flushPromises()

    const control = wrapper.get('[data-stream-markdown="footnote-definition-button"]')
    const button = control.get('button')
    expect(button.attributes('aria-label')).toBe('Back')
    expect(button.find('svg').exists()).toBe(true)
    expect(wrapper.find('a.footnote-backref').exists()).toBe(false)
    wrapper.unmount()
  })
})
