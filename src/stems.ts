import { WindowFFT } from './features.ts'

// One frequency map for visual traces and continuous audio reconstruction.
class PartFFT {
  protected fft: WindowFFT
  protected wave: Float32Array
  private re: Float64Array
  private im: Float64Array
  private band: Int16Array
  private frac: Float32Array
  private gains: Float32Array
  readonly size: number
  readonly rate: number
  constructor(rate: number) {
    this.rate = rate
    const n = (this.size = rate > 64000 ? 4096 : 2048)
    this.fft = new WindowFFT(n)
    this.wave = new Float32Array(n)
    this.re = new Float64Array(n / 2)
    this.im = new Float64Array(n / 2)
    this.gains = new Float32Array(n / 2 + 1)
    this.band = new Int16Array(n / 2 + 1)
    this.frac = new Float32Array(n / 2 + 1)
    for (let k = 0; k <= n / 2; k++) {
      const f = (k * rate) / n
      const b = Math.max(0, (64 * Math.log1p((f - 30) / 360)) / Math.log1p(15970 / 360) - 0.5)
      this.band[k] = f < 30 || b >= 56 ? -1 : Math.floor(b)
      this.frac[k] = b >= 55 ? 0 : b - Math.floor(b)
    }
  }
  protected inverse(p: number, masks: Float32Array) {
    for (let k = 0; k < this.band.length; k++) {
      const b = this.band[k],
        j = p * 56 + b
      this.gains[k] =
        b < 0 ? +(p === 5) : masks[j] + (this.frac[k] ? this.frac[k] * (masks[j + 1] - masks[j]) : 0)
    }
    this.fft.inverse(this.gains, this.wave, this.re, this.im)
  }
}

// A drawing only needs the latest window. Avoid stitching overlapping
// packets with wall-clock timestamps, especially on the analyser fallback.
export class PartScope extends PartFFT {
  readonly traces = Array.from({ length: 5 }, () => new Float32Array(128))
  reset() {
    for (const line of this.traces) line.fill(0)
  }
  draw(input: Float32Array, masks: Float32Array, scores: Float32Array, peak: number, selected: number) {
    const n = this.size
    if (input.length !== n || !selected || !peak) return this.reset()
    this.fft.transform(input)
    for (let p = 0; p < 5; p++) {
      const trace = this.traces[p]
      if (!(selected & (1 << p)) || scores[p] < 0.005) {
        trace.fill(0)
        continue
      }
      this.inverse(p, masks)
      // Center on the nearest rising zero crossing. Stay clear of
      // window edges where undoing the Blackman taper amplifies noise.
      let center = n / 2,
        distance = n / 12
      for (let i = Math.ceil((n * 5) / 12); i < (n * 7) / 12; i++) {
        const d = Math.abs(i - n / 2)
        if (d < distance && this.wave[i - 1] <= 0 && this.wave[i] > 0) {
          center = i
          distance = d
        }
      }
      const stride = n / 256
      const gain = (Math.min(160, 0.27 / Math.sqrt(peak * 6.57 + 1e-12)) * Math.sqrt(scores[p])) / stride
      for (let i = 0, start = center - n / 4; i < 128; i++) {
        let sum = 0
        for (let j = 0; j < stride; j++, start++) sum += this.wave[start] / this.fft.window(start)
        trace[i] = Math.max(-1, Math.min(1, sum * gain))
      }
    }
  }
}

// Streaming mono reconstruction. A packet ending at sample t emits audio
// ending at t-N, including contributions from all earlier windows. Slots
// 0..4 are vocals, drums, bass, guitar and keys. 5 is the remaining mix.
export class StemBank extends PartFFT {
  private norm: Float32Array
  private overlap: Float32Array[]
  readonly pcm: Float32Array[]
  constructor(rate: number) {
    super(rate)
    const n = this.size
    this.norm = new Float32Array(n)
    this.overlap = Array.from({ length: 6 }, () => new Float32Array(n))
    this.pcm = Array.from({ length: 6 }, () => new Float32Array(n))
  }
  reset() {
    this.norm.fill(0)
    for (const group of [this.overlap, this.pcm]) for (const a of group) a.fill(0)
  }
  // The returned hop is the valid prefix of each pcm buffer. No synthesized
  // samples are ever connected to a speaker in the visualizer.
  update(input: Float32Array, masks: Float32Array, dt: number) {
    const n = this.size,
      hop = Math.round(dt * this.rate)
    if (input.length !== n || !(hop > 0 && hop <= n * 0.6)) {
      this.reset()
      return 0
    }
    const fft = this.fft
    fft.transform(input)
    for (let p = 0; p < 6; p++) {
      this.inverse(p, masks)
      const mix = this.overlap[p],
        out = this.pcm[p]
      for (let i = 0; i < hop; i++) out[i] = this.norm[i] > 0.001 ? mix[i] / this.norm[i] : 0
      mix.copyWithin(0, hop)
      mix.fill(0, n - hop)
      for (let i = 0; i < n; i++) mix[i] += this.wave[i] * fft.window(i)
    }
    this.norm.copyWithin(0, hop)
    this.norm.fill(0, n - hop)
    for (let i = 0; i < n; i++) this.norm[i] += fft.window(i) ** 2
    return hop
  }
}
