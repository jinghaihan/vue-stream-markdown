<script setup lang="ts">
import type { UIModalProps } from '../types'
import {
  getDocumentBody,
  getOverlayContainer,
} from '@stream-markdown/core'
import { createReusableTemplate } from '@vueuse/core'
import { computed, onMounted, ref, useSlots } from 'vue'
import { useContext } from '../composables'
import { useDialogFocus } from '../composables/use-dialog-focus'

const props = withDefaults(defineProps<UIModalProps>(), {
  zIndex: 9999,
  transition: 'stream-markdown-modal',
})

const slots = useSlots()
const { isDark, rootStyle } = useContext()

const open = defineModel<boolean>('open', { required: false, default: false })

const container = ref<HTMLElement>()
const dialog = ref<HTMLElement>()

const [DefineTemplate, ReuseTemplate] = createReusableTemplate()

const modalStyle = computed(() => ({
  ...rootStyle.value,
  ...props.modalStyle,
  zIndex: props.zIndex,
}))
const showHeader = computed(() => !!props.title || !!slots.title || !!slots.extra)
const accessibleLabel = computed(() => props.ariaLabel || (!props.titleId
  ? props.title
  : undefined))
useDialogFocus(dialog, open, () => {
  if (props.close)
    props.close()
  else
    open.value = false
})

onMounted(() => {
  container.value = getOverlayContainer() || getDocumentBody() || undefined
})
</script>

<template>
  <DefineTemplate>
    <div
      v-if="open"
      ref="dialog"
      data-stream-markdown="modal"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      :aria-label="accessibleLabel"
      :aria-labelledby="titleId"
      class="stream-markdown bg-background flex flex-col inset-0 fixed"
      :class="[isDark ? 'dark' : 'light']"
      :style="modalStyle"
    >
      <header
        v-if="showHeader"
        data-stream-markdown="modal-header"
        class="px-4 py-2 flex shrink-0 items-center justify-between relative [&>*:last-child]:flex [&>*:first-child]:flex-1 [&>*:last-child]:flex-1 [&>*:nth-child(2)]:left-1/2 [&>*:last-child]:justify-end [&>*:nth-child(2)]:absolute [&>*:nth-child(2)]:-translate-x-1/2"
        :style="headerStyle"
      >
        <div :id="titleId">
          <slot name="title">
            {{ title }}
          </slot>
        </div>
        <slot name="header-center">
          <div />
        </slot>
        <slot name="actions" />
      </header>
      <main
        data-stream-markdown="modal-body"
        class="flex-1 basis-0 overflow-auto"
      >
        <slot />
      </main>
    </div>
  </DefineTemplate>

  <teleport v-if="container" :to="container">
    <Transition v-if="transition" :name="transition" appear>
      <ReuseTemplate />
    </Transition>
    <ReuseTemplate v-else />
  </teleport>
</template>
