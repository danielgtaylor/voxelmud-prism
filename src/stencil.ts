import { box, button, el, pressed } from './ui.ts'
import { clamp, type Block, type Route } from './rack.ts'

// Tool choices and keyboard position survive a redraw or an undo. They
// belong to the editor, never to the mask saved in the scene.
export function paintTools() {
  return { erase: false, fine: false, x: 15, y: 11 }
}

// Rows are bitmaps in both the portable recipe and the GPU frame.
export function stencil(b: Block, checkpoint: () => void, changed: () => void, tools: ReturnType<typeof paintTools>) {
  const bytes = b.paint!
  const canvas = el('canvas', 'stencil')
  canvas.width = 320
  canvas.height = 240
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'application')
  canvas.setAttribute('aria-label', 'Paint the effect area')
  canvas.setAttribute('aria-describedby', 'paintHelp')
  const ctx = canvas.getContext('2d')!
  const help = el('small', 'motionHint', 'Draw here or on the picture. Use arrow keys to move and Space to apply the brush.')
  help.id = 'paintHelp'
  const status = el('small', 'paintStatus')
  status.setAttribute('role', 'status')
  const pen = button('Paint', () => select(false))
  const rubber = button('Erase', () => select(true))
  const brush = button('Fine', () => {
    tools.fine = !tools.fine
    pressed(brush, tools.fine)
  })
  pressed(brush, tools.fine)
  function select(off: boolean) {
    tools.erase = off
    pressed(pen, !off)
    pressed(rubber, off)
  }
  select(tools.erase)
  const marked = (x: number, y: number) => bytes[4 * y + (x >> 3)] & (1 << (x & 7))
  function render() {
    ctx.clearRect(0, 0, 320, 240)
    let count = 0
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 32; x++) {
        const on = marked(x, y)
        if (on) count++
        ctx.fillStyle = on ? '#c9fa7d' : (x + y) % 2 ? '#ffffff13' : '#ffffff0b'
        ctx.fillRect(10 * x, 10 * y, 9, 9)
      }
    if (canvas.matches(':focus-visible')) {
      const { x, y, erase } = tools
      ctx.strokeStyle = '#090913'
      ctx.lineWidth = 5
      ctx.strokeRect(x * 10 - 1, y * 10 - 1, 12, 12)
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.strokeRect(x * 10, y * 10, 10, 10)
      status.textContent = (erase ? 'Erase' : 'Paint') + ' · Column ' + (x + 1) + ', row ' + (y + 1) +
        (marked(x, y) ? ' · Painted' : ' · Empty')
    } else status.textContent = count + ' of 768 cells painted'
  }
  render()
  function update() {
    render()
    changed()
  }
  // Project each cell center onto the stroke segment. Traversing only
  // the grid clips at the edges, even on a release far outside the pad.
  function stroke() {
    const { erase, fine } = tools
    const radius = fine ? 0.93 : 1.65
    let px: number | undefined, py: number | undefined, committed = false
    return (x: number, y: number) => {
      px ??= x
      py ??= y
      const dx = x - px, dy = y - py
      let dirty = false
      for (let j = 0; j < 24; j++)
        for (let i = 0; i < 32; i++) {
          const u = i + 0.5 - px, w = j + 0.5 - py
          const t = clamp((u * dx + w * dy) / Math.max(0.00001, dx * dx + dy * dy))
          if ((u - dx * t) ** 2 + (w - dy * t) ** 2 > radius * radius) continue
          if (!!marked(i, j) === !erase) continue
          if (!committed) {
            checkpoint()
            committed = true
          }
          bytes[4 * j + (i >> 3)] ^= 1 << (i & 7)
          dirty = true
        }
      px = x
      py = y
      return dirty
    }
  }
  canvas.onfocus = canvas.onblur = render
  canvas.onkeydown = e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const apply = e.key === ' ' || e.key === 'Enter'
    if (!apply && !e.key.startsWith('Arrow')) return
    e.preventDefault()
    e.stopPropagation()
    tools.x = clamp(tools.x + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'), 0, 31)
    tools.y = clamp(tools.y + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'), 0, 23)
    if (apply && stroke()(tools.x + 0.5, tools.y + 0.5)) update()
    else render()
  }
  // Each pointer type has its own primary pointer, so a resting palm and a
  // pen can both be primary. Only one draws, on the pad or on the picture.
  let active: { id: number; type: string; release: () => void } | undefined
  function start(e: PointerEvent, knobs?: WeakMap<Route, number>) {
    if (!e.isPrimary || e.button !== 0) return
    if (active) {
      // A pen takes over from a touch. The touch keeps the marks it made, with
      // their own undo step. The same pointer again means its end was missed.
      const takeover = e.pointerType === 'pen' && active.type === 'touch'
      if (!takeover && active.id !== e.pointerId) return
      active.release()
    }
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
    const paint = stroke()
    const sample = (event: PointerEvent) => {
      const x =
        32 * (0.5 + ((event.clientX - bounds.left) / bounds.width - ox) * zoom * Math.max(1, aspect))
      const y =
        24 * (0.5 + ((event.clientY - bounds.top) / bounds.height - oy) * zoom * Math.max(1, 1 / aspect))
      tools.x = clamp(Math.floor(x), 0, 31)
      tools.y = clamp(Math.floor(y), 0, 23)
      return paint(x, y)
    }
    const line = (event: PointerEvent) => {
      if (event.pointerId !== e.pointerId || !node.isConnected) return
      const points = event.getCoalescedEvents?.()
      let dirty = false
      if (points?.length) {
        for (const point of points) if (sample(point)) dirty = true
      } else dirty = sample(event)
      if (dirty) update()
    }
    const stop = (event: PointerEvent) => {
      if (event.pointerId !== e.pointerId) return
      // A quick flick may deliver only down and up. Cancellations and
      // capture loss have no reliable endpoint.
      if (event.type === 'pointerup') line(event)
      release()
    }
    const release = () => {
      target.removeEventListener('pointermove', line)
      target.removeEventListener('pointerup', stop)
      target.removeEventListener('pointercancel', stop)
      target.removeEventListener('lostpointercapture', stop)
      active = undefined
    }
    target.setPointerCapture(e.pointerId)
    active = { id: e.pointerId, type: e.pointerType, release }
    target.addEventListener('pointermove', line)
    target.addEventListener('pointerup', stop)
    target.addEventListener('pointercancel', stop)
    target.addEventListener('lostpointercapture', stop)
    line(e)
  }
  canvas.onpointerdown = (e) => start(e)
  function fill(value: number) {
    if (bytes.every(n => n === value)) return
    checkpoint()
    bytes.fill(value)
    update()
  }
  const node = box(
    'paintPad', help,
    box('switch', pen, rubber, brush, button('Fill', () => fill(255)), button('Clear', () => fill(0))),
    canvas, status,
  )
  return { start, node }
}
