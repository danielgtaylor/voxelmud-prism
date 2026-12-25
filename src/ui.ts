import { createSlider, type SliderOptions } from '../vmkit/web/slider.ts'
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
  CircleHelp,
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
  help: CircleHelp,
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
// The graph and tempo tap button also write values without starting edits.
const displays = new WeakMap<HTMLInputElement, (value: number) => void>()
export function labelValue(r: HTMLInputElement) {
  displays.get(r)?.(+r.value)
}
export function range(options: SliderOptions) {
  const slider = createSlider(options)
  slider.root.classList.add('vm-baseline')
  displays.set(slider.input, slider.refresh)
  return slider
}
export function control(
  name: string,
  value: number,
  write: (v: number) => void,
  format: (v: number) => string = (v) => v + '%',
  min = 0,
  max = 100,
  before?: () => void,
  defaultValue = value,
  options: Pick<SliderOptions, 'entry' | 'unit' | 'commitSame'> = {},
) {
  const { root } = range({
    label: name, min, max, value, set: write, before, defaultValue, format, unit: '%', ...options,
  })
  root.classList.add('control')
  return root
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
export function focusKnob(index: number, block: ScrollLogicalPosition = 'nearest') {
  const knob = get<HTMLInputElement>('#knob-' + index)
  if (!knob) return
  const section = knob.closest('details')
  if (section) section.open = true
  knob.focus({ preventScroll: true })
  knob.scrollIntoView({ block })
}
// Preserve the active control across the small inspector rebuilds. A move
// can change a card's index, and a bypass changes the accessible label.
export function focusAfterRender(root: HTMLElement) {
  const old = document.activeElement
  if (!(old instanceof HTMLElement) || !root.contains(old)) return () => {}
  const selector = 'button,input,summary,textarea,select,canvas[tabindex]'
  const card = old.closest('.card')?.id
  const label = (e: HTMLElement) => e.getAttribute('aria-label') ?? e.textContent
  const index = [...(old.closest('.card') ?? root).querySelectorAll(selector)].indexOf(old)
  const link =
    old.matches('.link, .vm-amount, .back') || old.textContent === 'Done'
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
