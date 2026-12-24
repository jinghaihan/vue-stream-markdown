import type { MaybeRefOrGetter } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { onScopeDispose, ref, toValue, watch } from 'vue'

interface ScrollMetrics {
  clientHeight: number
  scrollHeight: number
  scrollTop: number
}

interface UsePinnedScrollOptions {
  target: MaybeRefOrGetter<HTMLElement | undefined>
  active: MaybeRefOrGetter<boolean>
  enabled: MaybeRefOrGetter<boolean>
  contentKey?: MaybeRefOrGetter<unknown>
}

const BOTTOM_THRESHOLD_PX = 8

export function isScrollAtBottom(
  metrics: ScrollMetrics,
  threshold = BOTTOM_THRESHOLD_PX,
): boolean {
  return metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight < threshold
}

export function usePinnedScroll(options: UsePinnedScrollOptions) {
  const pinned = ref(true)
  let programmaticScrollTop: number | undefined
  let scrollFrame: number | undefined
  let pendingContentTarget: HTMLElement | undefined

  function scrollTarget() {
    const element = toValue(options.target)
    if (element && pinned.value && toValue(options.enabled)
      && (toValue(options.active) || element === pendingContentTarget)) {
      return element
    }
  }

  function followBottom() {
    if (typeof window === 'undefined' || scrollFrame !== undefined || !scrollTarget())
      return

    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = undefined
      const element = scrollTarget()
      pendingContentTarget = undefined
      if (!element)
        return

      // The reader can move up before the browser delivers the scroll event.
      if (!toValue(options.active) && programmaticScrollTop !== undefined
        && programmaticScrollTop - element.scrollTop >= BOTTOM_THRESHOLD_PX) {
        return
      }

      element.scrollTop = element.scrollHeight
      programmaticScrollTop = element.scrollTop
    })
  }

  onScopeDispose(() => {
    if (scrollFrame !== undefined)
      window.cancelAnimationFrame(scrollFrame)
  })

  useEventListener(
    () => toValue(options.target),
    'scroll',
    () => {
      const element = toValue(options.target)
      if (!element)
        return
      // A queued programmatic scroll may arrive after new content increased the height.
      // Only a changed scroll position should be able to pause following.
      if (element.scrollTop === programmaticScrollTop)
        return
      programmaticScrollTop = undefined
      pinned.value = isScrollAtBottom(element)
    },
    { passive: true },
  )

  watch(
    [
      () => toValue(options.target),
      () => toValue(options.active),
      () => toValue(options.enabled),
      () => toValue(options.contentKey),
    ],
    ([target, active, enabled, key], [previousTarget, wasActive, wasEnabled, previousKey]) => {
      if (target !== previousTarget)
        programmaticScrollTop = undefined
      if (active && !wasActive)
        pinned.value = true

      // Final rows can arrive with the end signal or one tick before it.
      // Only a pending content change may finish scrolling after the stream.
      if (target !== previousTarget || !enabled || !pinned.value)
        pendingContentTarget = undefined
      else if (wasActive && wasEnabled && key !== previousKey)
        pendingContentTarget = target

      followBottom()
    },
    { flush: 'post', immediate: true },
  )

  // Highlighting and other asynchronous rendering can change the height after contentKey.
  useResizeObserver(
    () => Array.from(toValue(options.target)?.children ?? []).filter(
      (element): element is HTMLElement | SVGElement => element instanceof HTMLElement || element instanceof SVGElement,
    ),
    followBottom,
  )

  return { pinned }
}
