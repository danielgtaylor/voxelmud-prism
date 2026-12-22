import { Modulator } from '../../src/modulation.ts'
import { BOUNCE, block, fresh, layer, route } from '../../src/rack.ts'

// Isolated experiment. All three clocks run simultaneously so changing
// the selection won't reset the song, advance a step, or lose a pose.
const mod = new Modulator()
const { sin, cos, PI } = Math,
  TAU = PI * 2
const axisA = new Float32Array(128),
  axisB = new Float32Array(128)
const idle = [0, 0, 0]
const xy = block(2, 7, [50, 0, 16, 70, 7, 0, 100])
xy.feed = 2
route(xy, 2, 7, 14, 3, 2)
route(xy, 5, 14, 22, 9, 9)
const loop = block(12, 0, [55, 79, 61, 16, 83, 50, 50])
const prism = block(5, 0, [22, 48, 50])
const bloom = block(16, 0, [40, 29, 18])
const split = block(17, 0, [12, 50, 72])
export const finishes = [[bloom], [loop, bloom], [loop, prism, split, bloom]]
export const scene = fresh([layer(xy)], finishes[1])
scene.custom = ['662aff', '566dff', '2af2df', 'ff7ac6', 'ffb152']
let coast = 0,
  step = 0,
  target = 0,
  armed = true,
  age = 0,
  follow = 0
function position(t, path, aspect) {
  const width = Math.max(1.45, aspect) * 0.91
  const height = Math.max(1, 1.45 / aspect) * 0.79
  for (let i = 0; i < 128; i++) {
    // u is distance along a drawing, not amplitude. Both coordinates
    // are authored here. Reuse the renderer's 127 connected XY segments.
    const u = i / 127,
      a = TAU * u
    let x, y
    if (path === 0) {
      const r = 0.69 + 0.265 * cos(3 * a + 0.8 * t)
      x = r * cos(2 * a + t)
      y = r * sin(2 * a + t) * 0.87 + 0.17 * sin(3 * a - 1.24 * t)
    } else if (path === 1) {
      const theta = t * 1.21 - 7.6 * u + 0.34
      x = 0.56 * sin(theta) + 0.29 * cos(3.13 * theta + 0.34 * t) + 0.11 * sin(7.7 * theta)
      y = 0.55 * cos(theta) + 0.34 * sin(3.13 * theta + 0.34 * t) + 0.11 * cos(7.7 * theta)
    } else {
      x = 0.96 * (2 * u - 1) + 0.16 * sin(5 * a + t)
      y = 0.55 * sin(2 * a - 1.43 * t) + 0.27 * sin(5 * a + t) + 0.11 * cos(12 * a - t)
    }
    // Encode normalized x/y as mid and side for the existing XY pass.
    axisA[i] = (x * width + y * height) / 2
    axisB[i] = (x * width - y * height) / 2
  }
}

export function resetMotion() {
  coast = step = target = follow = 0
  age = 0.18
  armed = true
  mod.reset()
}
export function advance(signals, dt, playing = true) {
  const knobs = mod.update(scene, signals, dt, 0, idle, false)
  const impulse = mod.inputs[BOUNCE]
  if (playing) {
    coast += dt * (0.19 * signals[4] + 7.2 * impulse * impulse)
    follow += (impulse * 1.8 - follow) * (1 - Math.exp(-dt / 0.045))
    age += dt
    if (impulse < 0.28) armed = true
    if (armed && impulse > 0.54 && age > 0.18) {
      target += TAU / 7
      age = 0
      armed = false
    }
    step += (target - step) * (1 - Math.exp(-dt / 0.051))
  }

  return knobs
}
export function draw(gpu, aspect, path, motion, dt, knobs, spectrum, reset) {
  position(0.24 + [follow, coast, step][motion], path, aspect)
  gpu.render(scene, dt, knobs, idle, [], reset, spectrum, axisA, axisB, 1, false)
}
