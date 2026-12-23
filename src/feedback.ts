import { get } from './ui.ts'

// Put the readout over the image, clear of either thumb or a stylus.
let timer = 0
let held = false
function hideLater() {
  clearTimeout(timer)
  if (!held) timer = window.setTimeout(() => (get('#readout').hidden = true), 1100)
}
function release() {
  if (!held) return
  held = false
  hideLater()
}
window.addEventListener('pointerup', release, true)
window.addEventListener('pointercancel', release, true)
window.addEventListener('blur', release)
export function showValue(title: string, value: string, fraction: string) {
  const hud = get('#readout')
  hud.querySelector('span')!.textContent = title
  hud.querySelector('strong')!.textContent = value
  hud.querySelector('b')!.style.width = fraction
  hud.hidden = false
  hideLater()
}
export function readout(root: HTMLElement, context: () => string) {
  const show = (event: Event) => {
    const target = event.target as HTMLElement
    const input = event instanceof PointerEvent
      ? target.closest('.vm-slider')?.querySelector<HTMLInputElement>('input[type=range]:not([hidden])')
      : target
    if (!(input instanceof HTMLInputElement) || input.type !== 'range' || input.disabled) return
    if (event instanceof PointerEvent && event.pointerType === 'touch') return
    const name = input.getAttribute('aria-label')!
    const text = input.getAttribute('aria-valuetext') ?? input.value + '%'
    const label = context()
    showValue(label ? label + ' · ' + name : name, text, input.parentElement!.style.getPropertyValue('--value'))
  }
  root.addEventListener('input', show)
  root.addEventListener(
    'pointerdown',
    (event) => {
      if ((event.target as HTMLElement).closest('.vm-slider, canvas')) held = true
      show(event)
    },
    true,
  )
}
