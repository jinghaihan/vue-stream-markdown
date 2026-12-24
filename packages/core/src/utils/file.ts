const fileExtensionPattern = /\.[^/.]+$/
const UTF8_BYTE_ORDER_MARK = '\uFEFF'

export function removeTrailingSlash(url: string): string {
  return url?.endsWith('/')
    ? url.slice(0, -1)
    : `${url}`
}

export function save(filename: string, content: string | Blob, mimeType: string) {
  const prefix = typeof content === 'string' && mimeType.startsWith('text/csv')
    ? UTF8_BYTE_ORDER_MARK
    : ''
  const blob = typeof content === 'string'
    ? new Blob([prefix, content], { type: mimeType })
    : content
  const url = URL.createObjectURL(blob)
  try {
    downloadUrl(filename, url)
  }
  finally {
    URL.revokeObjectURL(url)
  }
}

function downloadUrl(filename: string, url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  try {
    a.click()
  }
  finally {
    a.remove()
  }
}

export async function saveImage(url: string, alt?: string) {
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`Image download failed (HTTP ${response.status})`)

  const type = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (type && !type.startsWith('image/') && type !== 'application/octet-stream')
    throw new Error('Expected an image response')

  const blob = await response.blob()
  if (!blob.size)
    throw new Error('Empty image response')

  const objectUrl = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = objectUrl
    await image.decode()
    downloadUrl(getImageFilename(url, blob, alt), objectUrl)
  }
  finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function getImageFilename(url: string, blob: Blob, alt?: string) {
  const urlPath = new URL(url, window.location.origin).pathname
  const originalFilename = urlPath.split('/').pop() || ''
  const extension = originalFilename.split('.').pop()
  const hasExtension
    = originalFilename.includes('.')
      && extension !== undefined
      && extension.length <= 4

  let filename = ''

  if (hasExtension) {
    filename = originalFilename
  }
  else {
    const mimeType = blob.type
    let fileExtension = 'png'

    if (mimeType.includes('jpeg') || mimeType.includes('jpg'))
      fileExtension = 'jpg'
    else if (mimeType.includes('png'))
      fileExtension = 'png'
    else if (mimeType.includes('svg'))
      fileExtension = 'svg'
    else if (mimeType.includes('gif'))
      fileExtension = 'gif'
    else if (mimeType.includes('webp'))
      fileExtension = 'webp'

    const baseName = alt || originalFilename || 'image'
    filename = `${baseName.replace(fileExtensionPattern, '')}.${fileExtension}`
  }

  return filename
}

/**
 * Mermaid output may be HTML-serialized. Serialize the SVG node as XML before
 * downloading so embedded HTML-style elements such as <br> use valid markup.
 */
export function serializeSvgForDownload(svgString: string): string {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined')
    return svgString

  const document = new DOMParser().parseFromString(svgString, 'text/html')
  const svg = document.querySelector('svg')
  if (!svg)
    return svgString

  return new XMLSerializer().serializeToString(svg)
}

export function svgToPngBlob(svgString: string, options?: { scale?: number }): Promise<Blob> | null {
  const scale = options?.scale ?? 5

  return new Promise((resolve, reject) => {
    const encoded = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgString)))}`

    const img = new Image()
    img.crossOrigin = 'anonymous'

    img.onload = () => {
      const canvas = document.createElement('canvas')
      const w = img.width * scale
      const h = img.height * scale

      canvas.width = w
      canvas.height = h

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Failed to create 2D canvas context for PNG export'))
        return
      }

      ctx.drawImage(img, 0, 0, w, h)
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to create PNG blob'))
          return
        }

        resolve(blob)
      }, 'image/png')
    }

    img.onerror = () => reject(new Error('Failed to load SVG image'))
    img.src = encoded
  })
}
