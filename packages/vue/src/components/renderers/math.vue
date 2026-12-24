<script setup lang="ts">
import type { MathRenderProps } from '../../types'
import { computed, toRefs } from 'vue'
import { useContext, useMathRenderer } from '../../composables'

const props = withDefaults(defineProps<MathRenderProps & {
  throttle?: number
}>(), {
  throttle: 300,
})

const {
  extensions,
  uiComponents: UI,
} = useContext()

const { node, throttle } = toRefs(props)
const { html, error, errorMessage } = useMathRenderer({
  node,
  extension: computed(() => extensions.value?.math),
  throttle,
})

const ErrorComponent = computed(() => extensions.value?.math?.errorComponent ?? UI.value.ErrorComponent)
</script>

<template>
  <component
    :is="ErrorComponent"
    v-if="error"
    variant="katex"
    :message="errorMessage"
  />
  <div
    v-else data-stream-markdown="math"
    :data-math-source="node.value"
    class="my-4 text-center"
    v-html="html"
  />
</template>
