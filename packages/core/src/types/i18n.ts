export interface LocaleConfig {
  button: {
    zoomIn: string
    zoomOut: string
    resetZoom: string
    fitToContainer?: string
    preview: string
    source: string
    collapse: string
    copy: string
    copied: string
    download: string
    minimize: string
    maximize: string
    flipY: string
    flipX: string
    rotateLeft: string
    rotateRight: string
    previous: string
    next: string
    back: string
    confirm: string
    cancel: string
  }
  error: {
    vanilla: string
    image: string
    imageDownload?: string
    mermaid: string
    katex: string
    harden: string
  }
  link: {
    title: string
    description: string
    copy: string
    open: string
  }
  dialog?: {
    fullscreen: string
    imagePreview: string
  }
}

export type SupportedLanguage = 'en-US' | 'zh-CN'
