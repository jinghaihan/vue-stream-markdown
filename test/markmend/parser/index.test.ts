import { createMarkmendParser } from '@markmend/parser'
import { math } from '@stream-markdown/math'
import { describe, expect, it, vi } from 'vitest'
import footnoteContent from '../../../playground/nuxt/app/markdown/footnote.md?raw'

describe('markmend parser', () => {
  it.each(['> ', '> > '])('keeps quoted prose stable while a list streams in (%j)', async (prefix) => {
    const engine = createMarkmendParser()
    const start = `${prefix}Steps\n${prefix}-`
    for (const suffix of ['', ' ']) {
      const { document } = await engine.parse(start + suffix, 'streaming')
      const nodes = JSON.stringify(document.nodes)
      expect(nodes).toContain('Steps')
      expect(nodes).not.toContain('"h2"')
    }

    const list = await engine.parse(`${start} First`, 'streaming')
    expect(JSON.stringify(list.document.nodes)).toContain('["li",{},"First"]')
    const heading = await engine.parse(start, 'static')
    expect(JSON.stringify(heading.document.nodes)).toContain('"h2"')
  })

  it.each([
    ['> ', '> '],
    ['> > ', '> > '],
    ['- ', '  '],
    ['12. ', '    '],
    ['1. item\n\n    ', '    '],
    ['- item\n\n  ', '  '],
    ['- item\n\n  > ', '  > '],
    ['> - ', '>   '],
  ])('updates nested code without stale or extra blocks (%j)', async (opening, continuation) => {
    for (const fence of ['```', '~~~']) {
      const engine = createMarkmendParser()
      let stableHeading
      for (const body of ['abc', 'abcdef', `abcdef\n${continuation}\n${continuation}ghijkl`]) {
        const source = `# Stable\n\n${opening}${fence}js\n${continuation}${body}`
        const streamed = await engine.parse(source, 'streaming')
        const settled = await createMarkmendParser().parse(source, 'static')

        const withoutSourcePositions = (key: string, value: unknown) => key === '$'
          ? undefined
          : value
        expect(JSON.stringify(streamed.document.nodes, withoutSourcePositions))
          .toBe(JSON.stringify(settled.document.nodes, withoutSourcePositions))
        expect(JSON.stringify(streamed.document.nodes).match(/"pre",/g)).toHaveLength(1)
        if (stableHeading)
          expect(streamed.document.nodes[0]).toBe(stableHeading)
        stableHeading = streamed.document.nodes[0]
      }

      const closed = `# Stable\n\n${opening}${fence}js\n${continuation}abcdef\n${continuation}${fence}\n\nDone`
      const streamed = await engine.parse(closed, 'streaming')
      const settled = await engine.parse(closed, 'static')
      expect(JSON.stringify(streamed.document.nodes, (key, value) => key === '$'
        ? undefined
        : value))
        .toBe(JSON.stringify(settled.document.nodes))
    }
  })

  it.each([
    ['```', 'const fence = "```"\nconst x = "**bold";'],
    ['````', '```js\nexample\n```'],
  ])('preserves literal backticks while streaming a %s block and subsequent prose', async (marker, body) => {
    const engine = createMarkmendParser()
    const source = `${marker}md\n${body}`
    const closed = `${source}\n${marker}\n\n**Done**`
    const partial = await engine.parse(source, 'streaming')
    expect(partial.document.nodes[0]?.[2]).toEqual([
      'code',
      { class: 'language-md' },
      body,
    ])

    const streamed = await engine.parse(closed, 'streaming')
    const settled = await engine.parse(closed, 'static')
    expect(streamed.document.nodes).toMatchObject(settled.document.nodes)
  })

  it('keeps tilde-fenced code literal throughout streaming updates and static parsing', async () => {
    const engine = createMarkmendParser()
    const body = '{"type":"card","text":"~~literal **bold `code \\\\(math\\\\)"}'
    const source = `~~~json\n${body}`
    const expectedCode = [
      'code',
      { class: 'language-json' },
      body,
    ]

    await engine.parse('~~~json\n{"type":"card"', 'streaming')

    for (const input of [source, `${source}\n`, `${source}\n~~~`]) {
      const { document } = await engine.parse(input, 'streaming')

      expect(document.nodes).toHaveLength(1)
      expect(document.nodes[0]?.[2]).toEqual(expectedCode)
    }

    const { document } = await engine.parse(source, 'static')
    expect(document.nodes).toEqual([
      [
        'pre',
        { language: 'json' },
        expectedCode,
      ],
    ])
  })

  it('hides pending references only during streaming and resolves them when definitions arrive', async () => {
    const engine = createMarkmendParser()
    const pending = await engine.parse('Text[^note]', 'streaming')
    expect(pending.document.nodes).toEqual([
      [
        'p',
        {},
        'Text',
        [
          'span',
          { hidden: true },
          '^note',
        ],
      ],
    ])
    const resolved = await engine.parse('Text[^note]\n\n[^note]: Growing', 'streaming')
    expect(JSON.stringify(resolved.document.nodes)).toContain('fnref-note')
    expect(JSON.stringify(resolved.document.nodes)).not.toContain('"hidden":true')
    const unresolvedStatic = await engine.parse('Text[^note]', 'static')
    expect(JSON.stringify(unresolvedStatic.document.nodes)).not.toContain('"hidden":true')
  })

  it('does not hide literal caret text, code or references when footnotes are disabled', async () => {
    const engine = createMarkmendParser()
    const result = await engine.parse('Plain ^1 and `[^1]` and <span>^1</span> and [^pending]', 'streaming')
    const serialized = JSON.stringify(result.document.nodes)
    expect(serialized.match(/"hidden":true/g)).toHaveLength(1)
    expect(serialized).toContain('["code",{},"[^1]"]')
    const disabled = await createMarkmendParser({
      syntax: { footnotes: false },
    }).parse('Text[^note]', 'streaming')
    expect(JSON.stringify(disabled.document.nodes)).not.toContain('"hidden":true')
  })

  it('resolves every streamed footnote definition without losing earlier references', async () => {
    const source = footnoteContent
    const engine = createMarkmendParser()
    let previousNodes
    for (let index = 1; index <= source.length; index++) {
      const input = source.slice(0, index)
      const { document } = await engine.parse(input, 'streaming')
      for (const match of input.matchAll(/^\[\^([1-4])\]:/gm))
        expect(JSON.stringify(document.nodes), `definition ${match[1]} at character ${index}`).toContain(`"fn-${match[1]}"`)
      // Once all references have resolved, later definition text must not
      // invalidate any of the four body blocks.
      if (index > source.indexOf('[^4]:') + 7 && previousNodes) {
        for (let block = 0; block < 4; block++)
          expect(document.nodes[block]).toBe(previousNodes[block])
      }
      previousNodes = document.nodes
    }
    const streamed = engine.getDocument().nodes
    const final = await engine.parse(source, 'static')
    expect(final.document.nodes).toEqual(streamed)
  })

  it('updates and removes footnote definitions after edits without retaining stale references', async () => {
    const engine = createMarkmendParser()
    const body = 'First[^a]\n\nSecond[^b]\n\n'
    await engine.parse(`${body}[^a]: Alpha\n\n[^b]: Beta`, 'streaming')
    const edited = await engine.parse(`${body}[^a]: Changed`, 'streaming')
    expect(JSON.stringify(edited.document.nodes)).toContain('Changed')
    expect(JSON.stringify(edited.document.nodes)).not.toContain('fn-b')
    const restored = await engine.parse(`${body}[^a]: Changed\n\n[^b]: Again`, 'streaming')
    expect(JSON.stringify(restored.document.nodes)).toContain('fn-b')
    expect(JSON.stringify(restored.document.nodes)).toContain('Again')
  })

  it('can disable completion while keeping streaming mode', async () => {
    const engine = createMarkmendParser({ completion: false })

    await expect(engine.parse('[label](', 'streaming')).resolves.toMatchObject({
      completion: undefined,
    })
  })

  it('completes only streaming input', async () => {
    const completion = vi.fn(markdown => `${markdown} completed`)
    const engine = createMarkmendParser({ completion })

    const streaming = await engine.parse('streaming', 'streaming')
    const staticDocument = await engine.parse('static', 'static')

    expect(completion).toHaveBeenCalledOnce()
    expect(streaming.document.nodes[0]?.[2]).toBe('streaming completed')
    expect(staticDocument.document.nodes[0]?.[2]).toBe('static')
  })

  it('completes the unstable tail before parser pre plugins', async () => {
    const events: Array<[stage: string, markdown: string]> = []
    const engine = createMarkmendParser({
      completion(markdown) {
        events.push(['completion', markdown])
        return `${markdown}\n<!-- completed -->`
      },
      parserOptions: {
        plugins: [
          {
            name: 'observe-pre',
            pre(state) {
              events.push(['pre', state.markdown])
            },
          },
        ],
      },
    })

    await engine.parse('# Stable\n\nFirst paragraph', 'streaming')
    events.length = 0
    await engine.parse('# Stable\n\nFirst paragraph extended', 'streaming')

    expect(events).toEqual([
      ['completion', '\nFirst paragraph extended'],
      ['pre', '\nFirst paragraph extended\n<!-- completed -->'],
    ])
  })

  it('publishes queued parses in request order', async () => {
    const observed: string[] = []
    const engine = createMarkmendParser({
      parserOptions: {
        plugins: [
          {
            name: 'observe-order',
            async pre(state) {
              if (state.markdown.includes('first'))
                await new Promise(resolve => setTimeout(resolve, 10))
              observed.push(state.markdown)
            },
          },
        ],
      },
    })

    const first = engine.parse('first', 'static')
    const second = engine.parse('second', 'static')
    const [firstResult, secondResult] = await Promise.all([first, second])

    expect(observed).toEqual(['first', 'second'])
    expect(firstResult.document.nodes).toEqual([
      ['p', {}, 'first'],
    ])
    expect(secondResult.document.nodes).toEqual([
      ['p', {}, 'second'],
    ])
    expect(engine.getDocument()).toBe(secondResult.document)
  })

  it('keeps the last successful document when parsing fails', async () => {
    const engine = createMarkmendParser({
      parserOptions: {
        plugins: [
          {
            name: 'reject-invalid',
            pre(state) {
              if (state.markdown === 'invalid')
                throw new Error('invalid markdown')
            },
          },
        ],
      },
    })

    const validResult = await engine.parse('valid', 'static')
    const failedResult = await engine.parse('invalid', 'static')

    expect(failedResult).toBe(validResult)
    expect(engine.getDocument()).toBe(validResult.document)
    await expect(engine.parse('recovered', 'static')).resolves.toMatchObject({
      document: {
        nodes: [
          ['p', {}, 'recovered'],
        ],
      },
    })
  })

  it('enables CJK-friendly emphasis by default', async () => {
    const engine = createMarkmendParser()
    const { document } = await engine.parse('**中文加粗。**后文', 'static')

    expect(document.nodes).toEqual([
      [
        'p',
        {},
        ['strong', {}, '中文加粗。'],
        '后文',
      ],
    ])
  })

  it.each(['static', 'streaming'] as const)('preserves the security opt-out without disabling HTML or other syntax in %s mode', async (mode) => {
    const source = '<span onclick="alert(1)">**bold**</span>'
    const safe = await createMarkmendParser().parse(source, mode)
    expect(JSON.stringify(safe.document.nodes)).not.toContain('onclick')
    const trusted = await createMarkmendParser({
      syntax: { security: false },
    }).parse(source, mode)
    expect(JSON.stringify(trusted.document.nodes)).toContain('onclick')
    expect(JSON.stringify(trusted.document.nodes)).toContain('["strong",{},"bold"]')
  })

  it('keeps automatic links disabled while explicit links and HTML still work', async () => {
    const { document } = await createMarkmendParser({
      parserOptions: { linkify: false },
    }).parse('www.example.com [explicit](https://example.com) <kbd>Enter</kbd>', 'static')
    const nodes = JSON.stringify(document.nodes)
    expect(nodes).not.toContain('http://www.example.com')
    expect(nodes).toContain('www.example.com')
    expect(nodes).toContain('["a",{"href":"https://example.com"},"explicit"]')
    expect(nodes).toContain('"kbd"')
  })

  it('sanitizes nodes produced by user post hooks', async () => {
    const { document } = await createMarkmendParser({
      parserOptions: {
        plugins: [
          {
            name: 'post-content',
            post(state) {
              state.tree.nodes.push([
                'a',
                { href: 'javascript:alert(1)', onclick: 'alert(1)' },
                'Injected',
              ])
            },
          },
        ],
      },
    }).parse('Content', 'static')
    expect(JSON.stringify(document.nodes)).toContain('Injected')
    expect(JSON.stringify(document.nodes)).not.toContain('javascript:')
    expect(JSON.stringify(document.nodes)).not.toContain('onclick')
  })

  it('preserves configured security rules instead of replacing them with Comark defaults', async () => {
    const { document } = await createMarkmendParser({
      syntax: {
        security: {
          blockedTags: ['iframe'],
        },
      },
    }).parse('<iframe src="https://example.com"></iframe>\n\nVisible', 'static')
    expect(JSON.stringify(document.nodes)).not.toContain('iframe')
    expect(JSON.stringify(document.nodes)).toContain('Visible')
  })

  it.each(['[Show](', '![Show]('])('keeps a single node while streaming a parenthesized destination (%s)', async (prefix) => {
    const engine = createMarkmendParser()
    const url = 'https://en.wikipedia.org/wiki/List_of_The_Office_(American_TV_series)_episodes'
    const tag = prefix.startsWith('!')
      ? 'img'
      : 'a'
    for (let length = 0; length <= url.length; length++) {
      const source = prefix + url.slice(0, length)
      const { document, completion } = await engine.parse(source, 'streaming')
      expect(completion, source).toEqual({ type: 'link', phase: 'destination' })
      const children = document.nodes[0]?.slice(2)
      expect(children, source).toHaveLength(1)
      expect(children?.[0]?.[0], source).toBe(tag)
    }

    const source = `${prefix}${url})`
    const streamed = await engine.parse(source, 'streaming')
    const settled = await engine.parse(source, 'static')
    expect(streamed.completion).toBeUndefined()
    expect(streamed.document.nodes[0]?.slice(2)).toEqual(settled.document.nodes[0]?.slice(2))
  })

  it.each(['，继续阅读', ' more'])('preserves text streaming after a bold URL (%s)', async (tail) => {
    const engine = createMarkmendParser()
    const url = 'https://example.com/'
    for (let length = 0; length <= tail.length; length++) {
      const source = `**${url}**${tail.slice(0, length)}`.trimEnd()
      const streamed = await engine.parse(source, 'streaming')
      const settled = await createMarkmendParser().parse(source, 'static')
      expect(streamed.completion).toBeUndefined()
      expect(streamed.document.nodes[0]?.slice(2)).toEqual(settled.document.nodes[0]?.slice(2))
    }
  })

  it.each(['static', 'streaming'] as const)('uses Comark default link detection with CJK punctuation in %s mode', async (mode) => {
    const { document } = await createMarkmendParser().parse(
      '访问 www.example.com/path。然后打开 https://example.com/path，再看 [链接](https://example.com/a。b)',
      mode,
    )

    expect(document.nodes[0]?.slice(2)).toEqual([
      '访问 www.example.com/path。然后打开 ',
      [
        'a',
        { href: 'https://example.com/path' },
        'https://example.com/path',
      ],
      '，再看 ',
      [
        'a',
        { href: 'https://example.com/a%E3%80%82b' },
        '链接',
      ],
    ])
  })

  it.each(['static', 'streaming'] as const)('links emails without treating package version strings as addresses in %s mode', async (mode) => {
    const { document } = await createMarkmendParser().parse(
      '联系 jhh19980114@gmail.com，然后下载 vue-stream-markdown@1.0.3 重试',
      mode,
    )

    expect(document.nodes[0]?.slice(2)).toEqual([
      '联系 ',
      [
        'a',
        { href: 'mailto:jhh19980114@gmail.com' },
        'jhh19980114@gmail.com',
      ],
      '，然后下载 vue-stream-markdown@1.0.3 重试',
    ])
  })

  it('preserves configured literal tag content as text', async () => {
    const engine = createMarkmendParser({
      literalTagContent: ['mention'],
    })
    const { document } = await engine.parse(
      '<mention user_id="123">@_some_username_</mention> and <other>_italic_</other>',
      'static',
    )

    expect(document.nodes).toEqual([
      [
        'p',
        {},
        [
          'mention',
          {
            $: { html: 1, block: 0 },
            user_id: '123',
          },
          '@_some_username_',
        ],
        ' and ',
        [
          'other',
          {
            $: { html: 1, block: 0 },
          },
          ['em', {}, 'italic'],
        ],
      ],
    ])
  })

  it('flattens nested markup and preserves paragraph breaks in literal tags', async () => {
    const engine = createMarkmendParser({
      literalTagContent: ['artifact'],
    })
    const { document } = await engine.parse(
      '<artifact>First **line**\n\nSecond <strong>line</strong></artifact>',
      'static',
    )

    expect(document.nodes).toEqual([
      [
        'artifact',
        {
          $: { html: 1, block: 1 },
        },
        'First **line**\n\nSecond line',
      ],
    ])
  })

  it('protects closed literal tag content while streaming', async () => {
    const engine = createMarkmendParser({
      literalTagContent: ['mention'],
    })
    const { document } = await engine.parse('<mention>@_some_username_</mention>', 'streaming')

    expect(document.nodes).toEqual([
      [
        'mention',
        {
          $: { html: 1, block: 1, line: 1 },
        },
        '@_some_username_',
      ],
    ])
  })

  it('enables math only when the extension contributes its parser plugin', async () => {
    const input = 'Inline $x^2$'
    const { document: plainDocument } = await createMarkmendParser().parse(input, 'static')
    const mathExtension = math()
    const { document: mathDocument } = await createMarkmendParser({
      parserOptions: {
        plugins: [mathExtension.parserPlugin],
      },
    }).parse(input, 'static')

    expect(plainDocument.nodes).toEqual([
      ['p', {}, input],
    ])
    expect(mathDocument.nodes).toEqual([
      [
        'p',
        {},
        'Inline ',
        [
          'math',
          { class: 'math inline', content: 'x^2' },
          'x^2',
        ],
      ],
    ])
  })

  it('returns completion information with the parsed document', async () => {
    const engine = createMarkmendParser()

    await expect(engine.parse('[label](', 'streaming')).resolves.toMatchObject({
      completion: {
        type: 'link',
        phase: 'destination',
      },
    })
    await expect(engine.parse('[label](https://example.com)', 'streaming')).resolves.toMatchObject({
      completion: undefined,
    })
  })

  it('accepts completion information from a custom completion function', async () => {
    const engine = createMarkmendParser({
      completion(markdown) {
        return {
          markdown: `${markdown} completed`,
          completion: {
            type: 'custom',
          },
        }
      },
    })

    await expect(engine.parse('streaming', 'streaming')).resolves.toMatchObject({
      completion: {
        type: 'custom',
      },
      document: {
        nodes: [
          [
            'p',
            {
              $: { line: 1 },
            },
            'streaming completed',
          ],
        ],
      },
    })
  })
})
