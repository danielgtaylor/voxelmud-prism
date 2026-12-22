// One cached causal convolution per audio hop. Predict part activity and
// a six-way mask for every band, including the unassigned backing.
import { PartScope } from './stems.ts'
// Calibrated separately. Harsh vocals compete with buzzing guitars, and
// the small network needs a lower threshold for bright synth notes.
const detailOffset = [0.84, 1.18, 0.9, 0.78, -0.64]
const quickOffset = [1, 1.34, 1, 0.78, -1]
const sat = (x: number) => Math.min(1, Math.max(0, x))
type Stage = {
  delay: number
  history: Float32Array
  output: Float32Array
  weights: Float32Array
  bias: Float32Array
}
export class Instruments {
  private layers: Stage[] = []
  private midpoint: number[]
  private peak = 0
  private frames = 0
  private input = new Float32Array(56)
  // Five levels, five attacks and five tone controls.
  readonly scores = new Float32Array(15)
  readonly masks = new Float32Array(6 * 56)
  readonly spectra = Array.from({ length: 5 }, () => new Float32Array(64))
  private previous = new Float32Array(64)
  private attackPeak = new Float32Array(5)
  scope?: PartScope
  waveMask = 31
  private totalMs = 0
  private count = 0
  averageMs = -1
  // Average across multiple hops because browser timers may be rounded.
  measure(magnitude: Float32Array, dt: number, wave?: Float32Array, rate = 48000) {
    const start = performance.now()
    this.update(magnitude, dt, wave, rate)
    this.totalMs += performance.now() - start
    if (++this.count === 64) {
      this.averageMs =
        this.averageMs < 0 ? this.totalMs / 64 : 0.75 * this.averageMs + (0.25 * this.totalMs) / 64
      this.totalMs = this.count = 0
    }
  }
  constructor(model: string, size = 48) {
    this.midpoint = size === 48 ? quickOffset : detailOffset
    const data = Uint8Array.from(atob(model), (ch) => ch.charCodeAt(0)).buffer
    let pos = 0,
      width = 56
    for (const delay of [1, 1, 2, 4, 8, 0]) {
      const n = delay ? size : 5 + 6 * 56
      const count = width * (delay ? 3 : 1)
      const bias = new Float32Array(data, pos, n)
      const scale = new Float32Array(data, pos + 4 * n, n)
      const bytes = new Int8Array(data, pos + 8 * n, n * count)
      const weights = Float32Array.from(bytes, (v, i) => v * scale[Math.floor(i / count)])
      pos += n * (8 + count)
      this.layers.push({
        delay,
        weights,
        bias,
        history: new Float32Array((2 * delay + 1) * width),
        output: new Float32Array(n),
      })
      width = n
    }
    if (pos !== data.byteLength) throw Error('Invalid instrument model')
    this.reset()
  }
  reset() {
    for (const layer of this.layers) layer.history.fill(0)
    this.scores.fill(0)
    this.previous.fill(0)
    this.attackPeak.fill(0)
    this.masks.fill(0)
    this.masks.fill(1, 280)
    this.scope?.reset()
    for (const bins of this.spectra) bins.fill(0)
    this.peak = this.frames = 0
    this.input.fill(0)
    this.count = this.totalMs = 0
    this.averageMs = -1
  }
  update(magnitude: Float32Array, dt: number, wave?: Float32Array, rate = 48000) {
    if (!Number.isFinite(dt) || dt <= 0) {
      this.reset()
      return this.scores
    }
    if (dt > 0.12) this.reset()
    let x: Float32Array = this.input,
      total = 0
    for (let i = 0; i < x.length; i++) total += magnitude[i] * magnitude[i]
    if (!(total > 1e-9)) {
      if (this.frames) this.reset()
      return this.scores
    }
    this.peak = Math.max(total, this.peak * Math.exp(-dt / 0.14))
    for (let i = 0; i < x.length; i++) {
      const power = magnitude[i] * magnitude[i]
      x[i] = (Math.max(-72, 10 * Math.log10(power / this.peak + 1e-9)) + 30) / 16
    }
    // Histories are oldest first, including the current frame. Each filter
    // reads three slices at its dilation. The last projection uses one.
    for (const { delay, history, weights, bias, output } of this.layers) {
      const step = delay * x.length
      if (delay) history.copyWithin(0, x.length)
      history.set(x, 2 * step)
      let w = 0
      for (let i = 0; i < output.length; i++) {
        let value = bias[i] + (delay >= 2 ? 0.6 * x[i] : 0)
        for (let start = 0; start < history.length; start += step || x.length) {
          const end = start + x.length
          for (let j = start; j < end; j++) value += weights[w++] * history[j]
        }
        output[i] = delay ? Math.max(0, value) : value
      }
      x = output
    }
    this.frames++
    for (let b = 0; b < 56; b++) {
      let max = -Infinity
      for (let i = 0; i < 6; i++) max = Math.max(max, x[5 + 56 * i + b])
      let sum = 0
      for (let i = b; i < this.masks.length; i += 56) sum += this.masks[i] = Math.exp(x[5 + i] - max)
      for (let i = b; i < this.masks.length; i += 56) this.masks[i] /= sum
    }
    const release = Math.exp(-dt / 0.078)
    const gain = 1 / Math.sqrt(this.peak)
    for (let i = 0; i < 5; i++) {
      const bins = this.spectra[i]
      let mass = 0,
        flux = 0,
        center = 0,
        max = 0,
        note = 0
      for (let b = 0; b < 56; b++) {
        const j = i * 56 + b,
          w = this.masks[j],
          v = magnitude[b] * w
        const power = v * v
        mass += power
        center += power * b
        if (b < (i === 2 ? 7 : 23) && b >= (i === 2 ? 0 : 3) && power > max) {
          max = power
          note = b
        }
        // Only count fresh sound. Reclassifying a held note can't create a hit.
        flux += (w * Math.max(0, magnitude[b] - this.previous[b])) ** 2
        bins[b] = Math.max(bins[b] * release, sat(1 + Math.log10(1e-9 + v * gain) / 2.25) * Math.sqrt(w))
      }
      const strength = Math.sqrt(mass) * gain
      // Harmonic buzz often lights up two meters. Demand stronger evidence
      // for keys under a dominant guitar or singer, but never mute the part.
      const overlap = i === 4 ? 2 * Math.max(this.scores[0], this.scores[3]) : 0
      const activity = 1 / (1 + Math.exp(1.25 * (this.midpoint[i] + overlap - x[i])))
      const raw = activity * sat(strength * 14)
      const k = 1 - Math.exp(-dt / (raw > this.scores[i] ? 0.012 : 0.052))
      this.scores[i] += k * (raw - this.scores[i])
      const attack = Math.sqrt(flux) * gain
      const peak = (this.attackPeak[i] = Math.max(
        0.055,
        attack,
        this.attackPeak[i] * Math.exp(-dt / 0.48),
      ))
      this.scores[i + 5] = Math.max(
        this.scores[i + 5] * Math.exp(-dt / 0.043),
        Math.sqrt(activity) * sat(attack / peak),
      )
      const tone =
        i === 0 || i === 2 ? (note + 1) / (i === 2 ? 7 : 23) : sat(center / (mass * 34 + 1e-15))
      this.scores[i + 10] += (raw * tone - this.scores[i + 10]) * (1 - Math.exp(-dt / 0.055))
    }
    this.previous.set(magnitude)
    if (wave && this.waveMask) {
      if (!this.scope || this.scope.rate !== rate) this.scope = new PartScope(rate)
      this.scope.draw(wave, this.masks, this.scores, this.peak, this.waveMask)
    } else if (this.scope) this.scope = undefined
    return this.scores
  }
}
