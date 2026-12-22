// Causal median HPSS baseline. Split sustained content using the strongest
// harmonic series in the singing and bass registers. The midrange residual
// is a plucked/chord proxy. It cannot identify a guitarist reliably.
const sat = (x) => Math.min(1, Math.max(0, x))
const freq = (b) => 30 + 360 * Math.expm1(((b + 0.5) * Math.log1p(15970 / 360)) / 64)
const cell = (f) => Math.floor((64 * Math.log1p((f - 30) / 360)) / Math.log1p(15970 / 360))
const median5 = (a, b, c, d, e) => {
  if (a > b) [a, b] = [b, a]
  if (c > d) [c, d] = [d, c]
  if (a > c) {
    ;[a, c] = [c, a]
    ;[b, d] = [d, b]
  }
  return Math.min(Math.max(b, c), Math.max(Math.min(b, c), Math.min(d, e)))
}
export class DSP {
  masks = new Float32Array(6 * 56)
  scores = new Float32Array(15)
  spectra = Array.from({ length: 4 }, () => new Float32Array(64))
  history = new Float32Array(6 * 56)
  harmonic = new Float32Array(56)
  peak = 0
  reset() {
    this.history.fill(0)
    this.masks.fill(0)
    this.scores.fill(0)
    for (const a of this.spectra) a.fill(0)
    this.peak = 0
  }
  update(mag, dt) {
    const h = this.history,
      m = this.masks,
      a = this.harmonic
    h.copyWithin(56, 0, 224)
    let total = 0
    for (let i = 0; i < 56; i++) {
      total += mag[i] ** 2
      const past = median5((h[i] = mag[i]), h[i + 56], h[i + 112], h[i + 168], h[i + 224])
      const broad = median5(
        mag[Math.max(0, i - 2)],
        mag[Math.max(0, i - 1)],
        mag[i],
        mag[i + 1],
        mag[i + 2],
      )
      const steady = past ** 2 / (past ** 2 + 0.42 * broad ** 2 + 1e-16)
      const transient = sat((mag[i] - past) / (mag[i] + 1e-10))
      m[56 + i] = 1 - steady * (1 - transient)
      a[i] = mag[i] * (1 - m[56 + i])
    }
    this.peak = Math.max(total, this.peak * Math.exp(-dt / 0.14))
    let best = 0,
      voice = 0
    for (let k = 3; k <= 14; k++) {
      let mass = 0,
        hits = 0
      for (let j = 1; j <= 7; j++) {
        const v = a[cell(freq(k) * j)]
        mass += v / j
        if (v * v > total * 0.0009) hits++
      }
      if (hits >= 3 && mass > best) {
        best = mass
        voice = freq(k)
      }
    }
    for (let i = 0; i < 56; i++) {
      const f = freq(i),
        h = f / voice,
        rem = 1 - m[i + 56]
      m[i + 112] = rem * sat((232 - f) / 105)
      let high = rem - m[i + 112]
      m[i] = voice && h < 12 ? high * sat(1 - 4 * Math.abs(h - Math.max(1, Math.round(h)))) : 0
      m[i + 168] = (high - m[i]) * 0.7 * sat((5900 - f) / 2500)
      m[i + 280] = high - m[i] - m[i + 168]
    }
    for (let k = 0; k < 4; k++) {
      let e = 0,
        flux = 0
      for (let i = 0; i < 56; i++) {
        const v = mag[i] * m[i + k * 56]
        e += v * v
        flux += (Math.max(0, mag[i] - h[i + 56]) * m[i + k * 56]) ** 2
        this.spectra[k][i] =
          sat(1 + Math.log10(1e-9 + v / Math.sqrt(this.peak + 1e-10)) / 2.25) * Math.sqrt(m[i + k * 56])
      }
      const amp = Math.sqrt(e / (this.peak + 1e-12))
      const level = k === 1 ? sat((amp - 0.27) / 0.34) : sat((amp - 0.06) / 0.29)
      this.scores[5 + k] = Math.max(
        this.scores[5 + k] * Math.exp(-dt / 0.043),
        sat(Math.sqrt(flux / (this.peak + 1e-12)) / 0.22),
      )
      this.scores[k] +=
        (level - this.scores[k]) * (1 - Math.exp(-dt / (level > this.scores[k] ? 0.012 : 0.052)))
    }
    return this.scores
  }
}
