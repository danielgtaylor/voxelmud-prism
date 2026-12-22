import { clamp } from './rack.ts'

const maxDensity = -Math.log(0.06)
const absorption = (value: number) => -Math.log(0.06 + 0.94 * value) / maxDensity

// Store pigment concentrations. Place the six painter's hues
// red, orange, yellow, green, blue and violet on the RGB hue wheel. Each
// secondary uses equal amounts of its two primaries. A common share of
// all three is neutral. Do this once per well, never per simulation cell.
export function loadPigment(f: Float32Array, i: number, hue: number, hi: number, lo: number) {
  // RGB hue runs from 0 to 6. The two shorter segments keep cyan
  // and magenta on their own side of the blue primary.
  const red = hue < 1 ? 1 - hue : hue < 5 ? Math.max(0, (hue - 4) * 0.75) : 1 - (6 - hue) * 0.25
  const yellow = hue < 1 ? hue : hue < 2 ? 1 - (hue - 1) * 0.5 : Math.max(0, (4 - hue) * 0.25)
  // Limit absorption at black, so even a pure screen primary can be
  // diluted. A light wash lets the paper show through.
  const neutral = absorption(hi) / 3
  const tint = hi ? absorption(lo / hi) : 0
  const strength = tint * (1.55 - 0.55 * tint) * Math.min(1, hi / 0.6)
  f[i] = neutral + red * strength
  f[i + 1] = neutral + yellow * strength
  f[i + 2] = neutral + (1 - (red + yellow)) * strength
}

// A moving brush has a stable curve, a bristle pattern and one shade
// until it lifts. Its pressure follows the musician throughout the stroke.
const styles = [
  // length, width, curvature, duration (seconds)
  [1.76, 0.113, 0.43, 0.78], // voice
  [1.24, 0.055, 0.27, 0.3], // drums
  [1.52, 0.124, 0.27, 0.74], // bass
  [1.94, 0.058, 0.34, 0.49], // guitar
  [1.66, 0.085, 0.56, 0.77], // synth
]

function random(seed: number) {
  let x = Math.imul(seed ^ 0x73127a3f, 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

class Brush {
  stroke = 0
  progress = 1
  strength = 0
  previous = 0
  age = 0
  duration = 1
  shade = 0
}

// An underdamped support returns to balance after a hit. Use the exact
// spring solution so a slow display won't make the sheet tip farther.
class Pivot {
  value = 0
  velocity = 0
  move(goal: number, dt: number) {
    const d = this.value - goal,
      c = Math.cos(10 * dt),
      s = Math.sin(10 * dt),
      decay = Math.exp(-5 * dt)
    this.value = goal + decay * (d * c + (this.velocity + 5 * d) * s * 0.1)
    this.velocity = decay * (this.velocity * c - (5 * this.velocity + 125 * d) * s * 0.1)
    return clamp(this.value, -1, 1)
  }
}

// A few heavy drops retain their direction when the paper tips. Smaller
// wet areas take the local flow in the compute shader immediately.
class Drop {
  x = 0
  y = 0
  vx = 0
  vy = 0
  load = 0
  well = 0
  release(f: Float32Array, i: number, u: number) {
    const pos = 308 + i * 12
    const along = (u - 0.5) * f[pos + 4]
    const cross =
      f[pos + 5] * (0.51 - 4 * (u - 0.5) ** 2) +
      0.038 * Math.sin(u * 11 + f[pos + 7]) +
      0.019 * Math.sin(u * 21 + 2 * f[pos + 7])
    this.x = f[pos] + along * f[pos + 2] - cross * f[pos + 3]
    this.y = f[pos + 1] + along * f[pos + 3] + cross * f[pos + 2]
    this.load = Math.min(1, 0.28 + 0.67 * f[pos + 10] + 0.24 * f[439])
    this.well = i
    this.vx = 0.24 * f[pos + 2]
    this.vy = 0.24 * f[pos + 3]
  }
  move(f: Float32Array, dt: number, offset: number) {
    const rate = 1 - Math.exp(-5.4 * dt)
    const drip = f[25]
    const speed = (3.76 + 1.93 * f[439]) * this.load
    this.vx += (speed * f[68] - this.vx) * rate
    this.vy += (speed * f[69] - this.vy) * rate
    // Track the sheet motion before integrating the drop relative to it.
    const travel = f[447] * dt
    const x = (this.x - 0.042 * Math.sin(f[4]) * travel) / (1 + 0.205 * travel)
    const y = (this.y - 0.062 * travel) / (1 + 0.205 * travel)
    this.x = x + drip * this.vx * dt
    this.y = y + drip * this.vy * dt
    this.load -= dt * (0.21 + f[446] * 0.8)
    f[offset] = x
    f[offset + 1] = y
    f[offset + 2] = this.x
    f[offset + 3] = this.y
    f[offset + 4] = this.well
    f[offset + 5] = Math.max(0, this.load) * drip
  }
}

export class Watercolor {
  private drops = Array.from({ length: 8 }, () => new Drop())
  private nextDrop = 0
  private x = new Pivot()
  private y = new Pivot()
  private brushes = styles.map(() => new Brush())
  private clock = 0
  private family = new Float32Array(5)

  // Frame slots 24–32 (coat through before.x) carry nine extra controls.
  // The unused stereo trace holds five strokes and up to eight drop paths.
  update(f: Float32Array, dt: number, preview: boolean) {
    dt = Math.min(0.05, dt)
    this.clock += dt
    f[68] = this.x.move(2 * f[440] - 1, dt)
    f[69] = this.y.move(2 * f[24] - 1, dt)
    f[70] = Math.sin(this.clock * 43)
    f[71] = Math.cos(this.clock * 57)
    const gain = f[438]
    const rate = f[39]
    const portrait = f[454] < f[455]
    let strongest = 0
    for (let i = 0; i < 5; i++) strongest = Math.max(strongest, f[28 + i])
    // A quiet gallery starts with a pale wash. If a part is already
    // playing, let that brush alone make the first mark.
    const previewWash = preview || (!!f[64] && strongest < 0.05 && gain < 0.05)
    // A lone clap or a mix without a confident instrument still paints.
    const fallback = Math.floor(f[4] * 2.3) % 5
    for (let i = 0; i < 5; i++) {
      const brush = this.brushes[i],
        style = styles[i],
        pos = 308 + i * 12
      const pressure = previewWash
        ? preview
          ? 0.65
          : 0.31
        : Math.max(f[28 + i], strongest < 0.11 && i === fallback ? gain : 0)
      const attack = pressure - brush.previous
      brush.previous = pressure
      brush.age += dt
      const start = pressure > 0.19 && (brush.progress >= 1 || (attack > 0.27 && brush.age > 0.22))
      if (start) {
        const k = Math.imul(f[7] + 1, 7919) + i * 1013 + brush.stroke++ * 37
        const angle = random(k) * Math.PI * 2
        const length = style[0] * (0.79 + 0.39 * random(k + 1) + 0.32 * pressure)
        const x = Math.cos(angle),
          y = Math.sin(angle)
        f[pos] = (random(k + 2) - 0.5) * (portrait ? 1.6 : 2.69)
        f[pos + 1] = (random(k + 3) - 0.5) * (portrait ? 2.69 : 1.6)
        f[pos + 2] = x
        f[pos + 3] = y
        f[pos + 4] = length
        f[pos + 5] = style[2] * (random(k + 4) < 0.5 ? -1 : 1) * (0.54 + 0.8 * random(k + 5))
        f[pos + 6] = style[1] * (0.72 + 0.62 * random(k + 6))
        f[pos + 7] = random(k + 7) * 83
        // Stay within about 13 degrees of this instrument's palette color.
        brush.shade = (random(k + 8) - 0.5) * 0.071
        brush.duration = style[3] * (1.02 + 0.37 * random(k + 9))
        brush.age = 0
        brush.progress = 0
        brush.strength = pressure
        this.curves.set(f.subarray(pos, pos + 8), i * 8)
      } else f.set(this.curves.subarray(i * 8, i * 8 + 8), pos)
      this.family[i] = brush.shade
      const from = brush.progress
      brush.progress = previewWash
        ? 1
        : Math.min(1, from + (rate * dt * (1 + 0.58 * gain)) / brush.duration)
      brush.strength = Math.max(pressure, brush.strength * Math.exp(-dt * 6.4))
      f[pos + 8] = from
      f[pos + 9] = brush.progress
      f[pos + 10] = pressure > 0.015 || brush.age < 0.1 ? brush.strength : 0
      f[pos + 11] = gain
      const spill = 0.32 + 0.39 * random(brush.stroke * 17 + i)
      if (!previewWash && from < spill && brush.progress >= spill && f[pos + 10] > 0.29 && f[25] > 0.03) {
        this.drops[this.nextDrop++ % this.drops.length].release(f, i, spill)
      }
    }
    let count = 0
    for (const d of this.drops) if (d.load > 0) d.move(f, dt, 308 + 5 * 12 + 8 * count++)
    f[65] = count
    return this.family
  }
  private curves = new Float32Array(5 * 8)
}
