import { clamp } from './rack.ts'

// Require a fresh attack after the threshold clears. A second rise inside
// the refractory window is consumed, never queued until the window ends.
export class HitGate {
  private armed = true
  private elapsed = 1
  update(level: number, dt: number, threshold = 0.5) {
    if (dt <= 0) return false
    this.elapsed += dt
    if (level < threshold * 0.69) this.armed = true
    if (!this.armed || level < threshold) return false
    this.armed = false
    if (this.elapsed < 0.16) return false
    this.elapsed = 0
    return true
  }
}

// The three playheads run in parallel, so changing
// motion in Make doesn't restart the drawing or replay a previous attack.
export class PathClock {
  private gate = new HitGate()
  private follow = 0
  private coast = 0
  private step = 0
  private target = 0
  private seen = 0
  advance(mode: number, drive: number, travel: number, dt: number, count?: number) {
    const amount = travel * 2
    this.follow += (drive * 1.8 * amount - this.follow) * (1 - Math.exp(-dt / 0.045))
    this.coast += dt * amount * (0.32 * drive + 7.2 * drive * drive)
    // Sound events arrive at analyzer cadence. Custom Drive can also
    // use a free-running LFO or a gesture and runs at display cadence.
    const hit = this.gate.update(drive, dt)
    const steps = count === undefined ? +hit : clamp(count - this.seen, 0, 4)
    this.seen = count ?? 0
    this.target += (steps * amount * Math.PI * 2) / 7
    this.step += (this.target - this.step) * (1 - Math.exp(-dt / 0.051))
    return mode === 0 ? this.follow : mode === 1 ? this.coast : this.step
  }
}

export class Bounce {
  private bed = -1
  private bounce = 0
  update(i: Float32Array, dt: number) {
    const energy = 0.55 * i[1] * (1 - 0.55 * i[13]) + 0.45 * i[4]
    if (this.bed < 0) this.bed = energy
    const lift = Math.max(0, energy - this.bed - 0.065)
    this.bed += (energy - this.bed) * (1 - Math.exp(-dt / 0.28))
    const accent = Math.max(i[5] * 1.05, i[6] * 0.8, i[8] * (1 - 0.85 * this.bed))
    this.bounce = Math.max(this.bounce * Math.exp(-dt / 0.088), clamp(accent + 1.24 * lift))
    return this.bounce
  }
}

// A phase-locked clock for beat-synced motion. Integrate tempo changes
// instead of reinterpreting the whole elapsed song at each new BPM.
export class BeatClock {
  seconds = 0
  beats = 0
  bpm = 122
  locked = false
  // A new scene can join music that is already on a known beat.
  reset(bpm: number, beats = 0) {
    this.seconds = 0
    this.beats = beats
    this.bpm = bpm
    this.locked = false
  }
  update(seconds: number, guide?: { bpm: number; phase: number; confidence: number }) {
    const dt = Math.max(0, seconds - this.seconds)
    this.seconds = seconds
    let next = this.beats + (dt * this.bpm) / 60
    // Hysteresis keeps weak beats from constantly dropping the lock. Coast
    // at the last tempo through breaks or while recording a gesture.
    this.locked = !!guide && guide.bpm > 0 && guide.confidence >= (this.locked ? 0.22 : 0.45)
    if (this.locked && guide) {
      this.bpm += (guide.bpm - this.bpm) * (1 - Math.exp(-dt / 0.45))
      const error = guide.phase - next
      const correction = (error - Math.round(error)) * (1 - Math.exp(-dt / 0.34))
      next += clamp(correction, -0.36 * dt, 0.36 * dt)
    }
    this.beats = next
  }
}
