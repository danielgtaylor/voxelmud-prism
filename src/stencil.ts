import { box, button, el, pressed } from './ui.ts'
import { clamp, type Block, type Route } from './rack.ts'

// Rows are bitmaps in both the portable recipe and the GPU frame.
// A drag can cross many cells between pointer events on a large stage.
export function stencil(b: Block, checkpoint: () => void, changed: () => void) {
  const bytes = b.paint!
  const canvas = el('canvas', 'stencil')
  canvas.width = 320
  canvas.height = 240
  canvas.setAttribute('aria-label', 'Paint the effect area')
  const ctx = canvas.getContext('2d')!
  let erase = false,
    radius = 1.65
  const pen = button('Paint', () => select(false))
  const rubber = button('Erase', () => select(true))
  function select(off: boolean) {
    erase = off
    pressed(pen, !off)
    pressed(rubber, off)
  }
  select(false)
  function render() {
    ctx.clearRect(0, 0, 320, 240)
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 32; x++) {
        const on = bytes[4 * y + (x >> 3)] & (1 << (x & 7))
        ctx.fillStyle = on ? '#c9fa7d' : (x + y) % 2 ? '#ffffff13' : '#ffffff0b'
        ctx.fillRect(10 * x, 10 * y, 9, 9)
      }
  }
  render()
  function start(e: PointerEvent, knobs?: WeakMap<Route, number>) {
    if (!e.isPrimary || e.button !== 0) return
    const target = e.currentTarget as HTMLCanvasElement
    const bounds = target.getBoundingClientRect()
    const v = (i: number) => {
      const r = b.routes.at(-i)!
      return knobs?.get(r) ?? r.base / 100
    }
    // Hold the transform at contact so an LFO can't tear a stroke.
    const pad = target === canvas
    const zoom = pad ? 1 : 2 ** (4 * (0.5 - v(4)))
    const ox = pad ? 0.5 : v(2),
      oy = pad ? 0.5 : v(1)
    const aspect = pad ? 1 : (0.75 * bounds.width) / bounds.height
    let px = 0,
      py = 0,
      first = true,
      committed = false
    const line = (event: PointerEvent) => {
      if (event.pointerId !== e.pointerId || !node.isConnected) return
      const x =
        32 * (0.5 + ((event.clientX - bounds.left) / bounds.width - ox) * zoom * Math.max(1, aspect))
      const y =
        24 * (0.5 + ((event.clientY - bounds.top) / bounds.height - oy) * zoom * Math.max(1, 1 / aspect))
      if (first) {
        px = x
        py = y
        first = false
      }
      const dx = x - px,
        dy = y - py
      let dirty = false
      for (let j = 0; j < 24; j++)
        for (let i = 0; i < 32; i++) {
          const u = i + 0.5 - px,
            w = j + 0.5 - py
          const t = clamp((u * dx + w * dy) / Math.max(0.00001, dx * dx + dy * dy))
          if ((u - dx * t) ** 2 + (w - dy * t) ** 2 > radius * radius) continue
          const k = 4 * j + (i >> 3),
            bit = 1 << (i & 7)
          if (!!(bytes[k] & bit) === !erase) continue
          if (!committed) {
            checkpoint()
            committed = true
          }
          bytes[k] = erase ? bytes[k] & ~bit : bytes[k] | bit
          dirty = true
        }
      px = x
      py = y
      if (dirty) {
        render()
        changed()
      }
    }
    const stop = (event: PointerEvent) => {
      if (event.pointerId !== e.pointerId) return
      target.removeEventListener('pointermove', line)
      target.removeEventListener('lostpointercapture', stop)
    }
    target.setPointerCapture(e.pointerId)
    target.addEventListener('pointermove', line)
    target.addEventListener('lostpointercapture', stop)
    line(e)
  }
  canvas.onpointerdown = (e) => start(e)
  const brush = button('Fine', () => {
    radius = radius > 1 ? 0.93 : 1.65
    pressed(brush, radius < 1)
  })
  const clear = button('Clear', () => {
    if (bytes.some(Boolean)) {
      checkpoint()
      bytes.fill(0)
      render()
      changed()
    }
  })
  const fill = button('Fill', () => {
    if (bytes.some((n) => n !== 255)) {
      checkpoint()
      bytes.fill(255)
      render()
      changed()
    }
  })
  const node = box(
    'paintPad',
    el('small', 'motionHint', 'Draw here or on the picture. Green marks the painted area.'),
    box('switch', pen, rubber, brush, fill, clear),
    canvas,
  )
  return { start, node }
}
