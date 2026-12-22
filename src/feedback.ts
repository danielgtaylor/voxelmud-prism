import { clamp, oscIndex, type Link, type Route } from './rack.ts'
import { box, el, get, button, tool } from './ui.ts'

// Native thumbs stop half a thumb-width inside the track.
export function span(element: HTMLElement, a: number, b: number) {
  const start = Math.min(a, b)
  const width = Math.abs(a - b)
  element.style.left = 'calc(' + start + '% + ' + (7.5 - start * 0.15) + 'px)'
  element.style.width = 'calc(' + width + '% - ' + width * 0.15 + 'px)'
}

// Keep the saved value separate from the moving result. The colored
// underlines show each link's own travel even when no sound is playing.
export function rail(
  slider: HTMLInputElement,
  live: HTMLElement,
  route: Route,
  color: (n: number) => string,
) {
  const root = box('rail', slider, live)
  const band = (l: Link, slot: number) => {
    const strip = el('i', 'travel')
    strip.style.background = color(l.band)
    if (slot) strip.classList.add('second')
    root.append(strip)
    return () => {
      const start = route.base
      const end = start + l.depth
      const other = oscIndex(l.band) < 0 ? start : start - l.depth
      const min = clamp(Math.min(end, other), 0, 100)
      const max = clamp(Math.max(end, other), 0, 100)
      span(strip, min, max)
    }
  }
  const bands = [route, route.secondary].flatMap((l, i) => (l.band ? [band(l, i)] : []))
  const update = () => {
    slider.setAttribute(
      'aria-valuetext',
      route.base + '%' + (slider.dataset.center && route.base === 50 ? ' neutral' : ''),
    )
    for (const draw of bands) draw()
  }
  slider.addEventListener('input', update)
  update()
  return { root, update }
}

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
    const input = event.target
    if (!(input instanceof HTMLInputElement) || input.type !== 'range') return
    if (event instanceof PointerEvent && event.pointerType === 'touch') return
    const name = input.getAttribute('aria-label')!
    const row = input.closest<HTMLElement>('.knob,.control')!
    const text = row.querySelector('output,.amount')?.textContent ?? input.value + '%'
    const label = context()
    showValue(label ? label + ' · ' + name : name, text, input.style.getPropertyValue('--v'))
  }
  root.addEventListener('input', show)
  root.addEventListener(
    'pointerdown',
    (event) => {
      if ((event.target as HTMLElement).matches('input[type=range], canvas')) held = true
      show(event)
    },
    true,
  )
}

// Drag the named source itself. A tap still opens the detailed link editor.
// Keep vertical touch swipes available for scrolling a long rack.
export function amountChip(
  title: string,
  source: string,
  link: Link,
  color: string,
  inspect: () => void,
  unlink: () => void,
  checkpoint: () => void,
  changed: () => void,
) {
  let dragged = false
  const amount = el('span', 'depth')
  const chip = button(
    '',
    () => {
      if (!dragged) inspect()
    },
    undefined,
    'link',
  )
  chip.append(el('span', 'sourceLabel', source), amount)
  const remove = tool('close', 'Unlink ' + source + ' from ' + title, unlink, 'unlink')
  const root = box('amountChip', chip, remove)
  root.style.setProperty('--band', color)
  chip.title = 'Drag sideways to change amount · Tap for settings'
  function paint(feedback = false) {
    const text = (link.depth > 0 ? '+' : '') + link.depth + '%'
    amount.textContent = '↔ ' + text
    chip.setAttribute(
      'aria-label',
      'Link ' + title + ' · ' + source + ' ' + text + '. Arrow keys change amount.',
    )
    if (feedback) {
      changed()
      showValue(source + ' → ' + title, text, (link.depth + 100) / 2 + '%')
    }
  }
  paint()
  chip.onpointerdown = (down) => {
    if (!down.isPrimary || down.button !== 0) return
    dragged = false
    const start = link.depth
    chip.setPointerCapture(down.pointerId)
    chip.onpointermove = (e) => {
      if (e.pointerId !== down.pointerId) return
      const dx = e.clientX - down.clientX
      if (!dragged && (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(e.clientY - down.clientY))) return
      const depth = clamp(start + Math.round(dx * (e.shiftKey ? 0.25 : 1)), -100, 100)
      if (depth === link.depth) return
      if (!dragged) checkpoint()
      dragged = true
      link.depth = depth
      paint(true)
    }
    chip.onlostpointercapture = () => {
      chip.onpointermove = null
    }
  }
  chip.onkeydown = (e) => {
    dragged = false
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      unlink()
      return
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) checkpoint()
    link.depth = clamp(link.depth + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowLeft' ? -1 : 1), -100, 100)
    paint(true)
  }
  return root
}
