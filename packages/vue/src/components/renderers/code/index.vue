<script setup lang="ts">
import type { CodeHighlightResult } from '@stream-markdown/core'
import type { CodeRendererProps } from '../../../types'
import { createCodeRendererModel } from '@stream-markdown/core'
import { computed, shallowRef, watch } from 'vue'
import { useCodeOptions, useContext } from '../../../composables'
import CodeBlock from '../../code-block/index.vue'
import CodeContent from './content.vue'

const props = withDefaults(defineProps<CodeRendererProps>(), {
  showWrapper: false,
})

const { codeOptions, extensions, isDark } = useContext()

const model = computed(() => createCodeRendererModel(props.node))
const code = computed(() => model.value.code)
const lang = computed(() => model.value.lang)
const languageClass = computed(() => model.value.languageClass)
const startLine = computed(() => model.value.startLine)

const { languageCodeOptions, showLineNumbers: showConfiguredLineNumbers } = useCodeOptions({
  codeOptions,
  language: lang,
})
const showLineNumbers = computed(() => showConfiguredLineNumbers.value && !model.value.noLineNumbers)
const virtualScroll = computed(() => languageCodeOptions.value?.virtualScroll ?? codeOptions.value?.virtualScroll ?? false)

const highlighted = shallowRef<{ code: string, result: CodeHighlightResult }>()
let highlightRequest = 0

const tokens = computed<CodeHighlightResult | undefined>(() => {
  const previous = highlighted.value
  if (!previous)
    return

  const { code: prefix, result } = previous
  if (code.value === prefix)
    return result

  // Keep the highlighted prefix and render the pending suffix as plain text.
  const lastLine = result.tokens.at(-1)
  if (!lastLine || !code.value.startsWith(prefix))
    return

  const [tail, ...lines] = code.value.slice(prefix.length).split('\n')
  const rows = result.tokens.slice()
  if (tail) {
    rows[rows.length - 1] = [
      ...lastLine,
      { content: tail },
    ]
  }
  for (const content of lines) {
    rows.push([
      { content },
    ])
  }

  return { ...result, tokens: rows }
})

watch(
  [
    code,
    lang,
    () => extensions.value?.code,
    isDark,
  ],
  async ([currentCode, currentLanguage, extension, currentIsDark], [, oldLanguage, oldExtension, oldIsDark]) => {
    const request = ++highlightRequest
    if (extension !== oldExtension || currentLanguage !== oldLanguage || currentIsDark !== oldIsDark)
      highlighted.value = undefined
    if (!extension)
      return

    const result = await extension.highlight({
      code: currentCode,
      isDark: currentIsDark,
      language: currentLanguage,
    })
    if (request === highlightRequest)
      highlighted.value = { code: currentCode, result }
  },
  { immediate: true },
)
</script>

<template>
  <CodeBlock
    v-if="showWrapper"
    v-bind="props"
  >
    <CodeContent
      :code="code"
      :lang="lang"
      :language-class="languageClass"
      :tokens="tokens"
      :show-line-numbers="showLineNumbers"
      :start-line="startLine"
      :virtual-scroll="virtualScroll"
    />
  </CodeBlock>

  <CodeContent
    v-else
    :code="code"
    :lang="lang"
    :language-class="languageClass"
    :tokens="tokens"
    :show-line-numbers="showLineNumbers"
    :start-line="startLine"
    :virtual-scroll="virtualScroll"
  />
</template>
