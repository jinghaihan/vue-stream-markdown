// @vitest-environment happy-dom
import { saveImage, serializeSvgForDownload } from '@stream-markdown/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

const rawBrTagPattern = /<br(?:\s[^/>]*)?>/

describe('serializeSvgForDownload', () => {
  it('serializes HTML-style elements in SVG markup as XML', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>Line 1<br>Line 2</div></foreignObject></svg>'

    const serialized = serializeSvgForDownload(svg)

    expect(serialized).toContain('<svg')
    expect(serialized).toContain('Line 1')
    expect(serialized).toContain('Line 2')
    expect(serialized).not.toMatch(rawBrTagPattern)
  })

  it('returns the original string when it does not contain an SVG element', () => {
    const html = '<div>Not an SVG</div>'

    expect(serializeSvgForDownload(html)).toBe(html)
  })
})

describe('saveImage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mockDownload(response: Response) {
    const fetch = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', fetch)
    const decode = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('Image', class {
      decode = decode
    })
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:download')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    return { fetch, decode, create, revoke, click }
  }

  it.each([
    [403, 'image/png', 'Forbidden'],
    [404, 'text/html', 'Not found'],
    [200, 'text/html', '<html>Login</html>'],
    [200, 'image/png', ''],
  ] as const)('rejects an invalid response (%i, %s) before decoding', async (status, type, body) => {
    const { create, click } = mockDownload(new Response(body, {
      status,
      headers: { 'Content-Type': type },
    }))
    await expect(saveImage('/cat.png')).rejects.toThrow()
    expect(create).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
  })

  it('does not download a response with a misleading image type', async () => {
    const { decode, revoke, click } = mockDownload(new Response('Not a PNG', {
      headers: { 'Content-Type': 'image/png' },
    }))
    decode.mockRejectedValue(new Error('Invalid image'))
    await expect(saveImage('/cat.png')).rejects.toThrow('Invalid image')
    expect(click).not.toHaveBeenCalled()
    expect(revoke).toHaveBeenCalledWith('blob:download')
  })

  it.each(['image/png', 'application/octet-stream', ''])('downloads the original bytes after decoding (%s)', async (type) => {
    const bytes = new Uint8Array([1, 2, 3])
    const { fetch, decode, create, revoke, click } = mockDownload(new Response(bytes, {
      headers: { 'Content-Type': type },
    }))
    await saveImage('/cat.png?size=2')
    expect(fetch).toHaveBeenCalledOnce()
    expect(decode).toHaveBeenCalledBefore(click)
    expect(create).toHaveBeenCalledOnce()
    const blob = create.mock.calls[0]?.[0] as Blob
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    expect(click.mock.instances[0]).toMatchObject({ download: 'cat.png' })
    expect(revoke).toHaveBeenCalledWith('blob:download')
  })
})
