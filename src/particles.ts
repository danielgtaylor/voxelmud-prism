// A layer owns a pool of live particles. Keep their birth conditions
// independent of subsequent changes in the sound, palette or window.
export const capacity = 2048,
  particleStride = 12
const tick = 1 / 120
const tau = 2 * Math.PI
const { min, max, sin, cos, sqrt } = Math

export class Particles {
  // Position, velocity, age, inverse lifetime, palette index, radius,
  // depth, phase, energy and phase speed. Also the GPU instance buffer.
  readonly data = new Float32Array(capacity * particleStride)
  count = 0
  private randomState: number
  remainder = 0
  private carry = 0
  private time = 0
  private replace = 0
  private seen = 0
  sync(events: number) {
    this.seen = events
  }
  constructor(seed: number) {
    this.randomState = (seed + 1) * 7919
  }
  private random() {
    let x = this.randomState
    x ^= x << 13
    x ^= x >>> 17
    this.randomState = x
    return (x >>> 0) / 4294967296
  }
  // a is Size, Speed, Stream, Life, Curl, Hue, Opacity, X, Y, Angle,
  // Burst and Gravity. Coordinates use the same units as the scope.
  private emit(
    mode: number,
    a: Float32Array,
    n: number,
    hit: boolean,
    scope: Float32Array,
    bands: Float32Array,
    w: number,
    h: number,
    x: number,
    y: number,
  ) {
    const d = this.data
    const rotation = (a[9] - 0.5) * tau
    const angle = rotation + this.time * 0.41
    const speed = 0.24 + 3.55 * a[1] * a[1]
    const hue = this.random()
    for (let j = 0; j < n; j++) {
      // Keep room for the next hit. A continuous stream should not
      // cut off older trails when the pool approaches capacity.
      if (!hit && this.count >= capacity - 352) break
      const k = particleStride * (this.count < capacity ? this.count++ : this.replace++ % capacity)
      const u = hit ? (j + this.random()) / n : this.random()
      const energy = bands[Math.min(63, Math.floor(64 * u))]
      const z = 0.36 + 0.64 * this.random()
      const v =
        speed * (0.64 + 0.51 * this.random()) * (0.77 + 0.31 * z + 0.78 * energy) * (hit ? 1.26 : 0.85)
      const phase = this.random() * tau
      let dx = x,
        dy = y,
        vx = 0,
        vy = 0
      if (mode === 12) {
        // Petalled shells. A salvo shares its rotation, color and origin.
        const theta = u * tau + angle
        const force = v * (0.48 + 0.44 * Math.abs(cos(5 * theta - 5 * angle)) + 0.18 * this.random())
        vx = cos(theta) * force
        vy = sin(theta) * force
      } else if (mode === 13) {
        // Emit directly from the signed waveform, with a pair of opposed jets.
        const at = Math.floor(u * 127)
        const along = (2 * u - 1) * w
        const height = 0.57 * scope[at]
        const rise = (this.random() > 0.5 ? -1 : 1) * v * 0.66
        const drift = 0.23 * v * sin(phase)
        dx += along * cos(rotation) - height * sin(rotation)
        dy += along * sin(rotation) + height * cos(rotation)
        vx = drift * cos(rotation) - rise * sin(rotation)
        vy = drift * sin(rotation) + rise * cos(rotation)
      } else if (mode === 14) {
        // Torn rings fall inward under a softened central attraction.
        const theta = angle + Math.PI * (j % 2) + 1.72 * (u - 0.5) + 0.18 * sin(phase)
        const r = 0.62 + 0.84 * z + 0.28 * energy
        dx += r * cos(theta)
        dy += r * sin(theta)
        vx = -v * 0.62 * sin(theta) - cos(theta) * 0.46
        vy = v * 0.62 * cos(theta) - sin(theta) * 0.46
      } else {
        const theta =
          rotation + (u - 0.5) * (hit ? 4.2 : 1.15) + 0.75 * sin(this.time * 1.91) - Math.PI / 2
        dx = max(-w, min(w, x))
        dy = max(-h, min(h, y))
        vx = cos(theta) * v * 1.52
        vy = sin(theta) * v * 1.52
      }
      d[k] = dx
      d[k + 1] = dy
      d[k + 2] = vx
      d[k + 3] = vy
      d[k + 4] = 0
      d[k + 5] = 1 / ((0.32 + 3.8 * a[3]) * (0.56 + 0.67 * this.random()))
      d[k + 6] = (0.24 * hue + 0.68 * u + 0.08 * energy) % 1
      d[k + 7] = (0.46 + 0.64 * z) * (0.71 + 0.55 * this.random())
      d[k + 8] = z
      d[k + 9] = phase
      d[k + 10] = 0.37 + energy * 0.84 + (hit ? 0.39 : 0)
      d[k + 11] = 0.68 + this.random() * 0.93
    }
  }
  advance(
    mode: number,
    a: Float32Array,
    dt: number,
    events: number,
    scope: Float32Array,
    bands: Float32Array,
    w: number,
    h: number,
    touch: number[],
    fire = false,
  ) {
    const x = (a[7] - 0.5) * 2 * w,
      y = (a[8] - 0.5) * 2 * h
    const n = min(4, max(0, events - this.seen)) + (fire ? 1 : 0)
    this.seen = events
    if (n > 0 && a[10] > 0) this.emit(mode, a, n * Math.ceil(a[10] * 352), true, scope, bands, w, h, x, y)
    this.remainder += min(0.1, dt)
    const d = this.data
    const force = 3.6 * a[4],
      gravity = (a[11] - 0.5) * 4.6
    const drag = Math.exp(-(mode === 15 ? 0.175 : mode === 14 ? 0.45 : 0.72) * tick)
    while (this.remainder >= tick - 1e-9) {
      this.remainder -= tick
      this.time += tick
      this.carry += tick * 940 * a[2] * a[2]
      const spawn = Math.floor(this.carry)
      this.carry -= spawn
      if (spawn) this.emit(mode, a, spawn, false, scope, bands, w, h, x, y)
      for (let i = 0; i < this.count;) {
        const k = i * particleStride
        const age = d[k + 4] + tick
        if (age * d[k + 5] >= 1) {
          const last = --this.count * particleStride
          if (k !== last) d.copyWithin(k, last, last + particleStride)
          continue
        }
        let px = d[k],
          py = d[k + 1],
          vx = d[k + 2],
          vy = d[k + 3]
        const dx = x - px,
          dy = y - py
        const t = this.time
        if (mode === 14) {
          const inv = 1 / (0.13 + dx * dx + dy * dy)
          const orbit = force * 0.35
          vx += tick * (3.65 * dx + orbit * dy) * inv
          vy += tick * (3.65 * dy - orbit * dx) * inv
        } else {
          // Flow along the contours of a changing field. Neighboring
          // particles share a current, with different inertia by depth.
          const power = force * (0.47 + 0.53 * d[k + 8])
          vx += tick * power * cos(3.36 * py + 1.42 * t + 0.63 * px)
          vy -= tick * power * sin(3.22 * px - 0.93 * t - 0.63 * py)
        }
        if (touch[2]) {
          const tx = touch[0] - px,
            ty = touch[1] - py
          const pull = (tick * 4.1 * touch[2]) / (0.1 + tx * tx + ty * ty)
          vx += (tx + 0.52 * ty) * pull
          vy += (ty - 0.52 * tx) * pull
        }
        vy += tick * gravity
        vx *= drag
        vy *= drag
        px += tick * vx
        py += tick * vy
        if (mode === 15) {
          // Keep within the stage and rebound from an off-center bumper.
          const qx = px - 0.29 * sin(t * 0.71),
            qy = py - 0.25 * cos(t * 0.83)
          const dist = sqrt(qx * qx + qy * qy)
          if (dist < 0.325 && dist > 0.00001) {
            const nx = qx / dist,
              ny = qy / dist
            const impact = min(0, nx * (vx - 0.206 * cos(t * 0.71)) + ny * (vy + 0.208 * sin(t * 0.83)))
            px += nx * (0.325 - dist)
            py += ny * (0.325 - dist)
            vx -= 1.92 * impact * nx
            vy -= 1.92 * impact * ny
          }
          if (Math.abs(px) > w) {
            px = Math.sign(px) * w
            vx = -Math.sign(px) * Math.abs(vx) * 0.94
          }
          if (Math.abs(py) > h) {
            py = Math.sign(py) * h
            vy = -Math.sign(py) * Math.abs(vy) * 0.94
          }
        }
        d[k] = px
        d[k + 1] = py
        d[k + 2] = vx
        d[k + 3] = vy
        d[k + 4] = age
        i++
      }
    }
  }
}
