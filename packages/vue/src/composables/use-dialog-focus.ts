import type { Ref } from 'vue'
import { useFocusTrap } from '@vueuse/integrations/useFocusTrap'
import { nextTick, watch } from 'vue'

export function useDialogFocus(
  target: Ref<HTMLElement | undefined>,
  open: Ref<boolean>,
  close: () => void,
): void {
  const { activate, deactivate } = useFocusTrap(target, {
    fallbackFocus: () => target.value!,
    preventScroll: true,
    allowOutsideClick: true,
    setReturnFocus: previous => previous?.isConnected ? previous : false,
    escapeDeactivates(event) {
      if (!event.defaultPrevented && !event.isComposing) {
        event.preventDefault()
        event.stopPropagation()
        close()
      }
      // Closing the component controls deactivation and resumes the parent trap.
      return false
    },
  })

  watch([open, target], async ([isOpen, element], _, onCleanup) => {
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })

    if (!isOpen || !element) {
      deactivate()
      return
    }

    // Teleported, conditionally rendered dialogs must exist before activation.
    await nextTick()
    if (!cancelled)
      activate()
  }, { immediate: true, flush: 'post' })
}
