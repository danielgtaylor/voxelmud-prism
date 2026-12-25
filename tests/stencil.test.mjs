// Stencil pointer ownership with a minimal fake canvas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// ui.ts needs the whole page. The stencil only uses these four helpers.
const ui = `
class Fake extends EventTarget {
  isConnected = true
  listeners = 0
  children = []
  addEventListener(...args) { this.listeners++; super.addEventListener(...args) }
  removeEventListener(...args) { this.listeners--; super.removeEventListener(...args) }
  setAttribute() {}
  setPointerCapture() {}
  matches() { return false }
  getContext() { return { clearRect() {}, fillRect() {}, strokeRect() {} } }
  getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 240 } }
}
export const el = () => new Fake()
export const button = () => new Fake()
export const pressed = () => {}
export const box = (css, ...children) => Object.assign(new Fake(), { children })
`
registerHooks({
  resolve(name, context, next) {
    if (name === './ui.ts' && context.parentURL?.endsWith('/src/stencil.ts'))
      return { url: 'stub:ui', shortCircuit: true }
    return next(name, context)
  },
  load(url, context, next) {
    if (url === 'stub:ui') return { format: 'module', source: ui, shortCircuit: true }
    return next(url, context)
  },
})
const { stencil, paintTools } = await import('../src/stencil.ts')

function setup() {
  const block = { paint: new Uint8Array(96), routes: [] }
  const history = []
  const pad = stencil(block, () => history.push(block.paint.slice()), () => {}, paintTools())
  const canvas = pad.node.children.find((child) => child.onpointerdown)
  const send = (type, pointerId, x, y) =>
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX: x, clientY: y }))
  return {
    history, canvas,
    marks: () => block.paint.slice(),
    painted: (x, y) => !!(block.paint[4 * y + (x >> 3)] & (1 << (x & 7))),
    down: (pointerId, pointerType, x, y) => canvas.onpointerdown({
      pointerId, pointerType, clientX: x, clientY: y, isPrimary: true, button: 0, currentTarget: canvas,
    }),
    move: (id, x, y) => send('pointermove', id, x, y),
    up: (id, x, y) => send('pointerup', id, x, y),
    cancel: (id) => send('pointercancel', id, 0, 0),
  }
}

test('a pen takes over from a resting touch and keeps the marks it made', () => {
  const s = setup()
  s.down(1, 'touch', 35, 35)
  const palm = s.marks()
  assert(s.painted(3, 3))
  s.down(2, 'pen', 205, 105)
  assert(s.painted(3, 3), 'touch marks stay')
  assert(s.painted(20, 10))
  assert.equal(s.history.length, 2)
  assert.deepEqual(s.history[1], palm, 'undoing the pen stroke returns to the touch marks')
  const before = s.marks()
  s.move(1, 35, 205)
  assert.deepEqual(s.marks(), before, 'the touch no longer draws')
  s.move(2, 265, 105)
  assert(s.painted(26, 10))
  s.up(1, 35, 205)
  s.move(2, 265, 165)
  assert(s.painted(26, 16), 'lifting the palm leaves the pen drawing')
  s.up(2, 265, 165)
  assert.equal(s.history.length, 2)
  assert.equal(s.canvas.listeners, 0)
})

test('one pointer draws at a time, and fingers draw again after the pen', () => {
  const s = setup()
  s.down(2, 'pen', 35, 35)
  const before = s.marks()
  s.down(3, 'touch', 205, 105)
  s.move(3, 265, 105)
  s.up(3, 265, 105)
  assert.deepEqual(s.marks(), before, 'touch is ignored while the pen draws')
  s.cancel(2)
  assert.equal(s.canvas.listeners, 0)
  s.down(4, 'touch', 205, 105)
  s.down(5, 'mouse', 35, 205)
  assert(!s.painted(3, 20))
  s.up(4, 265, 105)
  assert(s.painted(20, 10) && s.painted(23, 10) && s.painted(26, 10), 'a finger flick draws a line')
  assert.equal(s.history.length, 2)
  assert.equal(s.canvas.listeners, 0)
})
