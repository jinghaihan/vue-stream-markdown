// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import Alert from '../../packages/vue/src/components/alert.vue'
import Dropdown from '../../packages/vue/src/components/dropdown.vue'
import Modal from '../../packages/vue/src/components/modal.vue'
import Tooltip from '../../packages/vue/src/components/tooltip.vue'
import { useContext } from '../../packages/vue/src/composables'

const wrappers: VueWrapper[] = []
const Button = defineComponent({
  props: ['name'],
  setup(props, { slots }) {
    return () => h('button', { type: 'button' }, slots.default?.() ?? props.name)
  },
})
const Icon = defineComponent({
  setup: () => () => h('span'),
})

async function settle() {
  await nextTick()
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 5))
}

function key(key: string, shiftKey = false) {
  const event = new KeyboardEvent('keydown', {
    key,
    shiftKey,
    bubbles: true,
    cancelable: true,
  })
  document.activeElement!.dispatchEvent(event)
  return event
}

function element(selector: string): HTMLElement {
  return document.querySelector<HTMLElement>(selector)!
}

function fixture(options: { empty?: boolean, initialOpen?: boolean, customClose?: boolean } = {}) {
  const open = ref(options.initialOpen ?? false)
  const alert = ref(false)
  const cancelled = vi.fn()
  const close = vi.fn(() => {
    open.value = false
  })
  const wrapper = mount(defineComponent({
    setup() {
      useContext().provideContext({
        uiComponents: { Button, Icon, Tooltip } as never,
      })
      return () => h('div', [
        h('button', {
          id: 'launch',
          onClick: () => { open.value = true },
        }, 'Open'),
        h('button', { id: 'outside' }, 'Outside'),
        h(Modal, {
          'open': open.value,
          'onUpdate:open': (value: boolean) => { open.value = value },
          'title': 'Preview',
          'transition': '',
          'close': options.customClose ? close : undefined,
        }, options.empty
          ? {}
          : {
              default: () => [
                h('button', { id: 'first' }, 'First'),
                h('button', { disabled: true }, 'Disabled'),
                h(Dropdown, {
                  options: [
                    { label: 'CSV', value: 'csv' },
                  ],
                }, {
                  default: () => h('button', { id: 'formats' }, 'Formats'),
                }),
                h('button', {
                  id: 'open-alert',
                  onClick: () => { alert.value = true },
                }, 'Open link'),
                h('button', { id: 'last' }, 'Last'),
                h(Alert, {
                  'open': alert.value,
                  'onUpdate:open': (value: boolean) => { alert.value = value },
                  'title': 'Confirm link',
                  'onCancel': cancelled,
                }),
              ],
            }),
      ])
    },
  }), { attachTo: document.body })
  wrappers.push(wrapper)
  return {
    open,
    alert,
    wrapper,
    cancelled,
    close,
  }
}

async function launch() {
  element('#launch').focus()
  element('#launch').click()
  await settle()
}

beforeEach(() => {
  // Happy DOM has no layout; give the real tabbable algorithm visible boxes.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return this.isConnected
      ? [
          new DOMRect(0, 0, 10, 10),
        ] as unknown as DOMRectList
      : [] as unknown as DOMRectList
  })
})

afterEach(async () => {
  for (const wrapper of wrappers.splice(0))
    wrapper.unmount()
  await settle()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('dialog focus management', () => {
  it('moves focus inside and wraps Tab in both directions, skipping disabled controls', async () => {
    fixture()
    await launch()
    expect(document.activeElement).toBe(element('#first'))
    key('Tab', true)
    expect(document.activeElement).toBe(element('#last'))
    key('Tab')
    expect(document.activeElement).toBe(element('#first'))
  })

  it('recaptures focus moved to the background', async () => {
    fixture()
    await launch()
    element('#outside').focus()
    expect(element('[role="dialog"]').contains(document.activeElement)).toBe(true)
  })

  it('closes on Escape and restores focus, including after reopening', async () => {
    const { open } = fixture()
    for (let i = 0; i < 2; i++) {
      await launch()
      expect(key('Escape').defaultPrevented).toBe(true)
      await settle()
      expect(open.value).toBe(false)
      expect(document.activeElement).toBe(element('#launch'))
    }
    element('#outside').focus()
    expect(document.activeElement).toBe(element('#outside'))
  })

  it('closes only the nested alert and restores focus inside its parent', async () => {
    const { alert, open, cancelled } = fixture()
    await launch()
    element('#open-alert').focus()
    element('#open-alert').click()
    await settle()
    const inner = element('[role="alertdialog"]')
    expect(inner.getAttribute('aria-label')).toBe('Confirm link')
    expect(inner.contains(document.activeElement)).toBe(true)
    key('Tab', true)
    expect(inner.contains(document.activeElement)).toBe(true)
    key('Escape')
    await settle()
    expect(alert.value).toBe(false)
    expect(open.value).toBe(true)
    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(element('#open-alert'))
    key('Escape')
    await settle()
    expect(open.value).toBe(false)
    expect(document.activeElement).toBe(element('#launch'))
  })

  it('keeps teleported dropdown actions inside the dialog focus scope', async () => {
    fixture()
    await launch()
    element('#formats').click()
    await settle()
    const menu = element('[data-stream-markdown="dropdown-overlay"]')
    expect(element('[role="dialog"]').contains(menu)).toBe(true)
    menu.querySelector('button')!.focus()
    expect(document.activeElement).toBe(menu.querySelector('button'))
  })

  it('focuses a dialog without interactive children and handles initial open', async () => {
    const { open } = fixture({ empty: true, initialOpen: true })
    await settle()
    expect(document.activeElement).toBe(element('[role="dialog"]'))
    key('Tab')
    expect(document.activeElement).toBe(element('[role="dialog"]'))
    key('Escape')
    await settle()
    expect(open.value).toBe(false)
  })

  it('honors a custom close callback without invoking it twice', async () => {
    const { open, close } = fixture({ customClose: true })
    await launch()
    key('Escape')
    await settle()
    expect(close).toHaveBeenCalledTimes(1)
    expect(open.value).toBe(false)
  })

  it('ignores Escape consumed by a child or used during text composition', async () => {
    const { open } = fixture()
    await launch()
    element('#first').addEventListener('keydown', event => event.preventDefault(), { once: true })
    key('Escape')
    await settle()
    expect(open.value).toBe(true)
    element('#first').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))
    await settle()
    expect(open.value).toBe(true)
  })

  it('cleans up when unmounted and tolerates a removed opener', async () => {
    const { wrapper } = fixture()
    await launch()
    element('#launch').remove()
    wrapper.unmount()
    await settle()
    const outside = document.createElement('button')
    document.body.append(outside)
    outside.focus()
    expect(document.activeElement).toBe(outside)
    expect(key('Escape').defaultPrevented).toBe(false)
  })

  it('does not activate after being closed before the dialog mounts', async () => {
    const { open } = fixture()
    element('#launch').focus()
    element('#launch').click()
    open.value = false
    await settle()
    element('#outside').focus()
    expect(document.activeElement).toBe(element('#outside'))
    expect(key('Escape').defaultPrevented).toBe(false)
  })

  it('releases nested traps when their parent is removed', async () => {
    const { open } = fixture()
    await launch()
    element('#open-alert').focus()
    element('#open-alert').click()
    await settle()
    open.value = false
    await settle()
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(document.activeElement).toBe(element('#launch'))
    element('#outside').focus()
    expect(document.activeElement).toBe(element('#outside'))
  })
})
