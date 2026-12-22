// Rolling 128-sample traces shared by the terrain and falling type shaders.
// One byte per sample, biased so exactly 128 is silence. A row always
// represents the same amount of travel, even when the display rate changes.
import { clamp } from './rack.ts'
export const columns = 128,
  rows = 96
export class WaveRows {
  readonly samples = new Uint8Array(rows * columns)
  private head = new Float32Array(columns)
  private phase = 0
  private feed = -1
  advance(
    bins: Float32Array,
    wave: Float32Array,
    side: Float32Array,
    feed: number,
    input: number,
    step: number,
    smooth: number,
    reset: boolean,
    preview = false,
  ) {
    const restart = reset || this.feed !== input
    this.feed = input
    if (restart) {
      this.head.fill(0)
      this.phase = 0
    }
    this.phase += Math.min(step, rows - 1)
    const shift = Math.floor(this.phase)
    this.phase -= shift
    if (shift) this.samples.copyWithin(shift * columns, 0, (rows - shift) * columns)
    const span = Math.round(5 * smooth)
    const k = restart ? 1 : 1 - Math.exp(-step / (0.02 + 2.5 * smooth * smooth))
    for (let j = 0; j < columns; j++) {
      let sample = 0
      for (let x = j - span; x <= j + span; x++) {
        const i = Math.max(0, Math.min(127, x))
        sample += feed === 1 ? bins[i >> 1] : wave[i] + (feed === 2 ? side[i] : feed === 3 ? -side[i] : 0)
      }
      const prev = this.head[j]
      const value = prev + (sample / (1 + span * 2) - prev) * k
      this.head[j] = value
      for (let row = 0; row < Math.max(1, shift); row++) {
        this.samples[row * columns + j] = Math.round(
          128 + 127 * clamp(value + ((prev - value) * row) / Math.max(1, shift), -1, 1),
        )
      }
    }
    if (restart) {
      // No fabricated history during playback. Thumbnails use the
      // preview signal to show how a series of notes would look.
      if (preview) {
        for (let j = columns; j < this.samples.length; j++) {
          const y = j >> 7
          this.samples[j] = this.samples[(j + Math.round(14 * Math.sin(y * 0.12))) & 127]
        }
      } else this.samples.fill(128, columns)
    }
    return this.phase
  }
}
