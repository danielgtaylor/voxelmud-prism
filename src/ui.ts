import {
  createElement,
  ChevronDown,
  Undo2,
  Redo2,
  Share,
  Maximize,
  Minimize,
  Play,
  Pause,
  Settings,
  Snowflake,
  X,
  Dices,
  Circle,
  Hand,
  AudioLines,
  Music2,
  Mic,
  FolderOpen,
  Clipboard,
  Square,
  Repeat2,
  Trash2,
  Heart,
  Check,
  LibraryBig,
  SlidersHorizontal,
  Sun,
  Timer,
  Grid2x2,
  Save,
  Plus,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Link2,
  Waves,
  Activity,
  Download,
  Shapes,
  Monitor,
  Layers,
  Palette,
  Sparkles,
  Orbit,
  Clock3,
  Copy,
  Shuffle,
  Lock,
  LockOpen,
  ArrowRight,
  Radio,
  Volume2,
} from 'lucide'
export const icons = {
  down: ChevronDown,
  undo: Undo2,
  redo: Redo2,
  share: Share,
  expand: Maximize,
  minimize: Minimize,
  play: Play,
  pause: Pause,
  settings: Settings,
  freeze: Snowflake,
  close: X,
  dice: Dices,
  rec: Circle,
  hand: Hand,
  wave: AudioLines,
  music: Music2,
  mic: Mic,
  file: FolderOpen,
  copy: Clipboard,
  stop: Square,
  loop: Repeat2,
  delete: Trash2,
  heart: Heart,
  check: Check,
  book: LibraryBig,
  make: SlidersHorizontal,
  sun: Sun,
  tempo: Timer,
  grid: Grid2x2,
  save: Save,
  plus: Plus,
  back: ArrowLeft,
  up: ArrowUp,
  lower: ArrowDown,
  on: Eye,
  off: EyeOff,
  right: ChevronRight,
  left: ChevronLeft,
  reset: RotateCcw,
  link: Link2,
  echo: Waves,
  scope: Activity,
  download: Download,
  shape: Shapes,
  monitor: Monitor,
  layers: Layers,
  palette: Palette,
  star: Sparkles,
  orbit: Orbit,
  clock: Clock3,
  duplicate: Copy,
  drift: Shuffle,
  lock: Lock,
  unlock: LockOpen,
  arrow: ArrowRight,
  live: Radio,
  volume: Volume2,
}
export type Icon = keyof typeof icons
export const get = <T extends HTMLElement = HTMLButtonElement>(q: string) => document.querySelector<T>(q)!
export function icon(i: Icon) {
  const svg = createElement(icons[i])
  svg.setAttribute('data-i', i)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', text = '') {
  const node = document.createElement(tag)
  if (css) node.className = css
  if (text) node.textContent = text
  return node
}
export function box(css: string, ...children: (Node | string)[]) {
  const div = el('div', css)
  div.append(...children)
  return div
}
export function button(label: string, fn: () => void, glyph?: Icon, css = '') {
  const b = el('button', css)
  if (glyph) b.append(icon(glyph))
  if (label) b.append(label)
  b.onclick = fn
  return b
}
export function tool(glyph: Icon, label: string, fn: () => void, css = '') {
  const b = button('', fn, glyph, css)
  b.setAttribute('aria-label', label)
  b.title = label
  return b
}
export function choice(label: string, hint: string, glyph: Icon, fn: () => void) {
  const b = button('', fn, glyph, 'choice')
  b.append(box('', el('strong', '', label), el('small', '', hint)), icon('right'))
  return b
}
export function pressed(b: HTMLElement, state: boolean) {
  b.setAttribute('aria-pressed', String(state))
}
export function labelValue(r: HTMLInputElement) {
  const v = (100 * (+r.value - Number(r.min))) / (+r.max - Number(r.min))
  const zero = +r.min < 0 ? 50 : 0
  r.style.setProperty('--v', v + '%')
  r.style.setProperty('--lo', Math.min(zero, v) + '%')
  r.style.setProperty('--hi', Math.max(zero, v) + '%')
}
export function range(
  label: string,
  min: number,
  max: number,
  value: number,
  write: (v: number) => void,
  before?: () => void,
) {
  const r = el('input')
  r.type = 'range'
  r.min = String(min)
  r.max = String(max)
  r.value = String(value)
  labelValue(r)
  r.setAttribute('aria-label', label)
  let editing = false
  let touchValue: string | undefined
  // A touch may be the start of a vertical scroll. Wait for a tap or a
  // horizontal drag before writing, and keep the native keyboard control.
  r.onpointerdown = (down) => {
    editing = false
    if (down.pointerType !== 'touch') return
    down.preventDefault()
    if (!down.isPrimary) return
    touchValue = r.value
    r.setPointerCapture(down.pointerId)
    const bounds = r.getBoundingClientRect()
    let axis: 'x' | 'y' | undefined
    const slide = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      const dx = Math.abs(event.clientX - down.clientX)
      const dy = Math.abs(event.clientY - down.clientY)
      if (!axis && Math.max(dx, dy) >= 7) axis = dx > dy ? 'x' : 'y'
      if (axis === 'y' || (!axis && event.type !== 'pointerup')) return
      const fraction = (event.clientX - bounds.left - 7.5) / Math.max(1, bounds.width - 15)
      const prior = r.value
      r.value = String(Math.round(min + fraction * (max - min)))
      if (r.dataset.center && Math.abs(+r.value - 50) <= 2) r.value = '50'
      touchValue = r.value
      if (r.value !== prior) r.dispatchEvent(new Event('input', { bubbles: true }))
    }
    r.onpointermove = r.onpointerup = slide
    r.onlostpointercapture = () => {
      r.onpointermove = r.onpointerup = null
      touchValue = undefined
      editing = false
    }
  }
  r.oninput = (event) => {
    // Some native range implementations jump to the touch on contact
    // even after preventDefault on pointerdown.
    if (touchValue !== undefined && event.isTrusted) {
      event.stopImmediatePropagation()
      r.value = touchValue
      return
    }
    // A narrow neutral stop for pointer drags. Arrow keys still reach 49 and 51.
    if (r.dataset.center && r.matches(':active') && Math.abs(+r.value - 50) <= 2) r.value = '50'
    if (!editing) before?.()
    editing = true
    write(+r.value)
    labelValue(r)
  }
  r.onchange = r.onblur = () => {
    if (touchValue === undefined) editing = false
  }
  return r
}
export function control(
  name: string,
  value: number,
  write: (v: number) => void,
  format: (v: number) => string = (v) => v + '%',
  min = 0,
  max = 100,
  before?: () => void,
) {
  const output = el('output', '', format(value))
  return box(
    'control',
    box('spread', el('span', '', name), output),
    range(
      name,
      min,
      max,
      value,
      (v) => {
        write(v)
        output.textContent = format(v)
      },
      before,
    ),
  )
}
export function swatch(stops: string[]) {
  const strip = el('span', 'swatch')
  for (const c of stops) {
    const dot = el('b')
    dot.style.background = '#' + c
    strip.append(dot)
  }
  return strip
}
let timer = 0
export function clearEdit() {
  if (get('#notice').querySelector('button')) get('#notice').hidden = true
  get('#readout').hidden = true
}
export function edited(message: string) {
  notify(message, 3200)
  get('#notice').append(button('Undo', () => get('#undo').click(), 'undo'))
}
export function notify(message: string, ms = 2700) {
  get('#readout').hidden = true
  get('#notice').textContent = message
  get('#notice').hidden = false
  clearTimeout(timer)
  timer = window.setTimeout(() => (get('#notice').hidden = true), ms)
}
export const dialog = get<HTMLDialogElement>('dialog')
// Preserve the active control across the small inspector rebuilds. A move
// can change a card's index, and a bypass changes the accessible label.
export function focusAfterRender(root: HTMLElement) {
  const old = document.activeElement
  if (!(old instanceof HTMLElement) || !root.contains(old)) return () => {}
  const selector = 'button,input,summary,textarea'
  const card = old.closest('.card')?.id
  const label = (e: HTMLElement) => e.getAttribute('aria-label') ?? e.textContent
  const index = [...(old.closest('.card') ?? root).querySelectorAll(selector)].indexOf(old)
  const link =
    old.classList.contains('link') || old.classList.contains('back') || old.textContent === 'Done'
  return () => {
    const parent = (card && document.getElementById(card)) || root
    const buttons = Array.from(parent.querySelectorAll<HTMLElement>(selector))
    const match = buttons.find((b) => (old.id ? b.id === old.id : label(b) === label(old)))
    const candidate = match ?? (link ? buttons[0] : buttons[index])
    const next =
      candidate && !candidate.matches(':disabled')
        ? candidate
        : buttons.find((b) => !b.matches(':disabled'))
    next?.focus({ preventScroll: true })
  }
}
export function panel(title: string, body: HTMLElement[], style = '') {
  const restore = focusAfterRender(get('#sheet'))
  get('#sheet').replaceChildren(...body)
  get('#question').textContent = title
  dialog.className = style
  if (!dialog.open) dialog.showModal()
  else restore()
  dialog.scrollTop = 0
}
document
  .querySelectorAll<HTMLElement>('[data-i]')
  .forEach((item) => item.replaceWith(icon(item.dataset.i as Icon)))
document
  .querySelectorAll('button[aria-label]')
  .forEach((b) => b.setAttribute('title', b.getAttribute('aria-label')!))
get('#close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (dialog.classList.contains('audition')) return
  const rect = dialog.getBoundingClientRect()
  if (
    e.target === dialog &&
    (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
  )
    dialog.close()
}
