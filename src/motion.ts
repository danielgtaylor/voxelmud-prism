import { clamp, type Link } from './rack.ts'

export const rise = (l: Link) => 0.006 + 0.004 * l.attack
export const release = (l: Link) => 0.034 + 0.012 * l.release
export const steps = 96
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export function point(x: number, y: number, down: number) {
  return down < 0.1 ? '..' : alphabet[Math.round(clamp(x) * 63)] + alphabet[Math.round(clamp(y) * 63)]
}
export function sample(loop: string, phase: number) {
  if (!loop) return [0, 0, 0]
  const t = phase * steps,
    i = Math.floor(t) % steps,
    j = (i + 1) % steps
  if (loop[2 * i] === '.') return [0, 0, 0]
  const pos = (a: number) => alphabet.indexOf(loop[a]) / 63
  const axis = (a: number) =>
    pos(2 * i + a) + (pos(2 * j + a) - pos(2 * i + a)) * (loop[2 * j] === '.' ? 0 : t % 1)
  return [axis(0), axis(1), 1]
}
export class Gesture {
  cells = Array<string>(steps).fill('..')
  private previous = -1
  start: number
  duration: number
  constructor(seconds: number, bpm: number) {
    this.start = seconds
    this.duration = 960 / bpm
  }
  progress(seconds: number) {
    return clamp((seconds - this.start) / this.duration)
  }
  write(seconds: number, pointer: number[]) {
    // Sampling on down as well as animation frames preserves short touches.
    const pos = Math.floor(this.progress(seconds) * steps)
    if (!pointer[2]) {
      this.previous = -1
      return
    }
    const mark = point(0.5 + pointer[0] / 3.2, 0.5 + pointer[1] / 2, 1)
    if (this.previous >= 0)
      for (let j = this.previous + 1; j < pos; j++) this.cells[j] = this.cells[this.previous]
    if (pos < steps) {
      this.cells[pos] = mark
      this.previous = pos
    }
  }
  result() {
    return this.cells.some((x) => x !== '..') ? this.cells.join('') : ''
  }
}
export class TapTempo {
  private times: number[] = []
  tap(ms: number) {
    const last = this.times.at(-1) ?? -Infinity
    if (ms - last > 1600) this.times = []
    else if (ms - last < 240) return 0
    this.times.push(ms)
    if (this.times.length > 7) this.times.shift()
    if (this.times.length < 2) return 0
    const gaps = this.times
      .slice(1)
      .map((x, i) => x - this.times[i])
      .sort((a, b) => a - b)
    return clamp(Math.round(60000 / gaps[Math.floor(gaps.length / 2)]), 40, 220)
  }
}
