import type { Ref } from 'vue'
import { refAutoReset } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from './use-i18n'

export function useImageDownload(src: Ref<string | undefined>, save: (url: string) => Promise<void> | undefined) {
  const { t } = useI18n()
  const failedUrl = refAutoReset('', 2000)
  const feedback = computed(() => {
    if (!failedUrl.value || failedUrl.value !== src.value)
      return undefined

    const name = t('error.imageDownload', 'error.vanilla')
    return { icon: 'error', name, announcement: name }
  })

  async function download() {
    const url = src.value
    if (!url)
      return
    failedUrl.value = ''
    try {
      await save(url)
    }
    catch {
      failedUrl.value = url
    }
  }

  return { download, feedback }
}
