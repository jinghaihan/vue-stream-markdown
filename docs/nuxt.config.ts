import { fileURLToPath } from 'node:url'
import { version } from '../package.json'

export default defineNuxtConfig({
  extends: ['comark-docs'],

  components: [
    { path: '~/components/prose', pathPrefix: false, global: true },
    '~/components',
  ],

  app: {
    head: {
      link: [
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      ],
      meta: [
        { name: 'vue-stream-markdown-version', content: version },
      ],
    },
  },

  css: [
    'katex/dist/katex.min.css',
    'vue-stream-markdown/index.css',
    'vue-stream-markdown/theme.css',
    '~/assets/css/docs.css',
  ],

  site: {
    url: 'https://docs-vue-stream-markdown.netlify.app',
    name: 'Vue Stream Markdown',
    description: 'A Vue renderer for complete and streaming Markdown.',
  },

  runtimeConfig: {
    public: {
      staticDocs: true,
    },
    docs: {
      github: {
        owner: 'jinghaihan',
        repo: 'vue-stream-markdown',
        branch: 'main',
      },
    },
  },

  alias: {
    '@comark/plugin-beautiful-mermaid/vue': fileURLToPath(new URL('./mermaid.ts', import.meta.url)),
  },

  nitro: {
    routeRules: {
      '/api/content/**': {
        headers: {
          'content-type': 'application/json; charset=utf-8',
        },
      },
    },
    prerender: {
      concurrency: 2,
      crawlLinks: true,
      routes: [
        '/',
        '/guide',
        '/logos',
        '/api/content/navigation',
        '/api/content/manifest.json',
        '/api/content/snapshot/default.json',
      ],
    },
  },

  comarkDocs: {
    contentDir: 'docs/content',
    highlighter: './highlighter.ts',
    isr: false,
  },

  llms: {
    domain: 'https://docs-vue-stream-markdown.netlify.app',
    full: {
      title: 'Vue Stream Markdown documentation',
      description: 'Complete Vue Stream Markdown documentation in one file.',
    },
  },
})
