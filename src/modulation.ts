import {
  clamp,
  fixedCubeControl,
  BOUNCE,
  partSources,
  isAudio,
  isHueControl,
  sources,
  rates,
  freeRates,
  oscIndex,
  lfoID,
  isPath,
  isParticle,
  DRIVE,
  type Block,
  type LFO,
  type Scene,
  type Route,
  type Link,
} from './rack.ts'
import { HitGate, Bounce } from './clocks.ts'
import { rise, release } from './motion.ts'
// Above unity, taper the extra gain as a signal approaches the available
// travel. This stays monotonic for the whole 0–175% range.
export function respond(x: number, gain: number, room = 1) {
  if (gain <= 1) return x * gain
  return room > Math.abs(x) ? x * (1 + (gain - 1) * (1 - Math.abs(x) / room)) : x
}
// Shapes, phase and seeded step sequence follow Rift's modulation.ts.
export function value(l: LFO, cycle: number) {
  const x = cycle + l.phase / 100,
    u = x - Math.floor(x)
  switch (l.shape) {
    case 0:
      return Math.sin(u * 2 * Math.PI)
    case 1:
      return 1 - 4 * Math.abs(u - 0.5)
    case 2:
      return u * 2 - 1
    case 3:
      return u < 0.5 ? 1 : -1
    case 4: {
      let k = Math.imul(Math.floor(x * 8) + l.seed * 7919, 0x45d9f3b)
      k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
      return (k ^ (k >>> 16)) / 2147483648
    }
    default:
      return l.steps[Math.floor(u * 8)] / 100
  }
}
export class Knobs extends WeakMap<Route, number> {
  steps = new WeakMap<Block, number>()
}

function readInputs(target: Float32Array, signals: Float32Array, values?: Float32Array) {
  for (let n = 0; n < 20; n++) target[n] = signals[n] ?? 0
  // The three phrase signals follow the original 20 analyzer channels.
  // Their saved route numbers come after LFOs, gestures and instrument parts.
  for (let n = 0; n < 3; n++) target[DRIVE + n] = signals[20 + n] ?? 0
  for (let j = 0; j < partSources.length; j++) target[partSources[j]] = values?.[j] ?? 0
}
// Calm also eases every linked movement, in seconds. A quarter-depth square
// wave is still a sharp flash on Invert or Light. Slow swells pass through.
const calmEase = 0.4
export class Modulator {
  response = 1
  private wasCalm = false
  private eased = new WeakMap<Route, number>()
  private displayBounce = new Bounce()
  private packetBounce = new Bounce()
  private events = new WeakMap<
    LFO | Block,
    { gate: HitGate; source: number; every: number; hits: number; index: number }
  >()
  // Count at analyzer cadence, even when a slow display skips the trough
  // between two attacks. All destinations see the same saved cursor.
  private packetSignals = new Float32Array(sources.length)
  analyze(scene: Scene, signals: Float32Array, dt: number, parts?: Float32Array) {
    readInputs(this.packetSignals, signals, parts)
    this.advanceSteps(scene, this.packetSignals, dt, this.packetBounce.update(signals, dt))
  }
  private advanceSteps(scene: Scene, signals: Float32Array, dt: number, bounce: number) {
    for (const l of scene.lfos) this.count(l, signals, dt, bounce, l.every, l.threshold)
    for (const { source } of scene.layers)
      if (isPath(source) || isParticle(source)) {
        const index = this.count(source, signals, dt, bounce, 1, 50)
        this.knobs.steps.set(source, index)
      }
  }
  private count(
    l: LFO | Block,
    signals: Float32Array,
    dt: number,
    bounce: number,
    every: number,
    threshold: number,
  ) {
    if (!l.trigger) {
      this.events.delete(l)
      return 0
    }
    let e = this.events.get(l)
    if (!e || e.source !== l.trigger || e.every !== every) {
      e = { gate: new HitGate(), source: l.trigger, every, hits: 0, index: e?.index ?? 0 }
      this.events.set(l, e)
    }
    const signal = l.trigger === BOUNCE ? bounce : signals[l.trigger]
    // Still consume muted attacks so restoring the response cannot
    // advance a held sound that started while the input was disabled.
    if (
      e.gate.update(respond(signal, this.response || 1), dt, threshold / 100) &&
      l.on &&
      this.response > 0
    ) {
      if (++e.hits >= every) {
        e.index++
        e.hits = 0
      }
    }
    return e.index
  }
  inputs = new Float32Array(sources.length)
  cycles = new Float64Array(8)
  levels = new WeakMap<Link, number>()
  knobs = new Knobs()
  osc = new Float32Array(8)
  reset() {
    this.displayBounce = new Bounce()
    this.packetBounce = new Bounce()
    this.events = new WeakMap()
    this.cycles.fill(0)
    this.levels = new WeakMap()
    this.eased = new WeakMap()
    this.knobs = new Knobs()
    this.osc.fill(0)
    this.inputs.fill(0)
  }
  update(
    scene: Scene,
    signals: Float32Array,
    dt: number,
    beat: number,
    touch: number[],
    calm: boolean,
    test?: Link,
    packetClock = false,
    seconds = (beat * 60) / scene.bpm,
    bpm = scene.bpm,
    parts?: Float32Array,
    previewDrive?: number,
  ) {
    const i = this.inputs
    readInputs(i, signals, parts)
    // Compare the current low end and overall energy with the last fraction
    // of a second. Weight low attacks above hi-hats, but let a lone clap
    // through immediately, even before the FFT window fills. No beat clock.
    i[BOUNCE] = this.displayBounce.update(i, dt)
    if (!packetClock) this.advanceSteps(scene, i, dt, i[BOUNCE])
    i[28] = clamp(0.5 + touch[0] / 3.2) * touch[2]
    i[29] = clamp(0.5 - touch[1] / 2) * touch[2]
    i[30] = touch[2]
    i[31] = Math.exp(-6 * (beat % 1))
    scene.lfos.forEach((l, j) => {
      const c = (this.cycles[j] = l.trigger
        ? (this.events.get(l)?.index ?? 0) / 8
        : l.free
          ? seconds / freeRates[l.rate]
          : beat / rates[l.rate])
      // Scale edge smoothing with the selected period for slow visual LFOs.
      const period = l.free ? freeRates[l.rate] : (60 * rates[l.rate]) / bpm
      const tau = ((l.trigger ? 0.32 : Math.min(1.5, period * 0.18)) * l.smooth) / 100
      const alpha = tau ? 1 - Math.exp(-dt / tau) : 1
      this.osc[j] += (value(l, c) - this.osc[j]) * alpha
      i[lfoID(j)] = l.on ? (this.osc[j] * l.depth) / 100 : 0
    })
    const amount = (l: Link) => {
      if (l.band === DRIVE && previewDrive !== undefined) return previewDrive * l.depth
      const prev = this.levels.get(l) ?? 0
      if (!l.band) {
        if (prev) this.levels.delete(l)
        return 0
      }
      const x = l === test ? 1 : i[l.band]
      const dest =
        l.curve === 1 ? Math.sign(x) * Math.sqrt(Math.abs(x)) : l.curve === 2 ? Math.abs(x) * x : x
      const tau =
        oscIndex(l.band) >= 0
          ? 0.00075 * (dest > prev ? l.attack : l.release)
          : dest > prev
            ? rise(l)
            : release(l)
      const y = tau ? dest + (prev - dest) * Math.exp(-dt / tau) : dest
      this.levels.set(l, y)
      return y * l.depth
    }
    if (calm && !this.wasCalm) this.eased = new WeakMap()
    this.wasCalm = calm
    const ease = 1 - Math.exp(-dt / calmEase)
    const apply = (block: Block) =>
      block.routes.forEach((r, j) => {
        if (fixedCubeControl(block, j)) {
          this.knobs.set(r, r.base / 100)
          return
        }
        const a = amount(r),
          b = amount(r.secondary)
        const first = isAudio(r.band) && r !== test && !(r.band === DRIVE && previewDrive !== undefined)
        const second =
          isAudio(r.secondary.band) &&
          r.secondary !== test &&
          !(r.secondary.band === DRIVE && previewDrive !== undefined)
        const audio = (first ? a : 0) + (second ? b : 0)
        const motion = (first ? 0 : a) + (second ? 0 : b)
        const start = r.base + motion
        const hue = isHueControl(block.id, j)
        const room = hue ? Infinity : audio >= 0 ? 100 - start : start
        const shift = respond(audio, this.response, room)
        let offset = motion + shift
        if (calm) {
          // Ease only the links. Dragging a slider still answers at once.
          const from = this.eased.get(r) ?? 0
          offset = from + (offset * 0.25 - from) * ease
          this.eased.set(r, offset)
        }
        const v = (r.base + offset) / 100
        this.knobs.set(r, hue ? v - Math.floor(v) : clamp(v))
      })
    for (const l of scene.layers) {
      apply(l.source)
      for (const b of l.fx) apply(b)
    }
    for (const b of scene.master) apply(b)
    return this.knobs
  }
}
