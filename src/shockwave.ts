// Per-block state. Attacks launch fronts that travel independently of the
// input's release. A long note should make one wave, not a train of them.
export class Shockwaves {
  readonly fronts = new Float32Array(4 * 4) // x, y, distance, strength
  readonly start = new Float32Array(4)
  count = 0
  private age = Infinity
  private trough = 0
  step(
    dt: number,
    trigger: number,
    speed: number,
    x: number,
    y: number,
    limit: number,
    start = 0,
    send = false,
    manualOnly = false,
  ) {
    if (!dt) return
    this.age += dt
    const f = this.fronts
    for (let i = 0; i < this.count; i++) f[4 * i + 2] += dt * (0.48 + 4.6 * speed)
    while (this.count && f[4 * this.count - 2] > limit) this.count--
    // Fade the oldest front before the next impact can replace it.
    if (this.count === 4 && this.age >= 0.14) this.count--
    else if (this.count === 4) f[15] *= (0.14 - this.age) / (0.14 - this.age + dt)
    // Keep listening during manual preview. A sustained note must not
    // look like a fresh attack when automatic launches come back.
    this.trough = manualOnly ? trigger : Math.min(trigger, this.trough)
    if (send || (this.age >= 0.14 && trigger - this.trough > 0.17)) {
      this.age = 0
      f.copyWithin(4, 0, 12)
      this.count = Math.min(4, this.count + 1)
      f[0] = x
      f[1] = y
      f[2] = 0
      f[3] = send ? 1 : trigger
      this.start.copyWithin(1, 0, 3)
      this.start[0] = start
    }
    if (this.age < 0.14) {
      // Track the crest while the trigger is rising, then rearm on a dip.
      if (this.age < 0.075) f[3] = Math.max(f[3], trigger)
      this.trough = trigger
    }
  }
}
