// Reuse the attack FFT. Work only on peaks that can affect the picture.
// These are timbre and chord hints for a mix, without any instrument labels.
export class Partials {
  private frequencies = new Float32Array(40)
  private weights = new Float32Array(40)
  private classes = new Float32Array(12)
  private previous = new Float32Array(0)
  reset() {
    this.previous.fill(0)
  }
  voiced = 0
  chord = 0
  noise = 0

  measure(p: Float32Array, hz: number, total: number, end: number) {
    let n = 0,
      mass = 0,
      treble = 0,
      diffuse = 0,
      variation = 0,
      weight = 0,
      squaredPower = 0
    const freq = this.frequencies,
      weights = this.weights
    this.classes.fill(0)
    if (this.previous.length !== end) this.previous = new Float32Array(end)
    // Keep a low fundamental as a parent for overtone suppression, but
    // limit how strongly a huge kick can mask higher pitches.
    const bottom = Math.max(1, Math.ceil(35 / hz))
    let sub = 0
    for (let k = Math.max(1, Math.ceil(30 / hz)); k < end && k * hz < 90; k++) sub += p[k]
    total = Math.max(total * 0.08, total - sub)
    for (let k = bottom; k < end - 1; k++) {
      const mid = p[k],
        f = k * hz
      if (f >= 250) {
        squaredPower += mid * mid
        treble += mid
        diffuse += Math.min(mid, p[k - 3] ?? 0)
        variation += Math.abs(mid - this.previous[k])
        weight += mid + this.previous[k]
        this.previous[k] = mid
      }
      if (mid <= p[k - 1] || mid < p[k + 1]) continue
      if (f > 3800 || n === freq.length || mid < total * 0.0012) continue
      const left = Math.log(p[k - 1] + 1e-16),
        right = Math.log(p[k + 1] + 1e-16)
      const curvature = 2 * Math.log(mid + 1e-16) - left - right
      if (curvature < 0.48) continue
      freq[n] = (k + (0.5 * (right - left)) / curvature) * hz
      weights[n] = Math.sqrt(mid)
      if (freq[n] >= 90) mass += weights[n]
      n++
    }
    // Compare power three bins apart, beyond the main lobe of an
    // isolated line. Diffuse noise has much more overlapping energy.
    // Require either a wide spectrum or changing bins. Close, steady
    // harmonics on a bass note can also be three bins apart.
    const bins = (treble * treble) / (squaredPower + 1e-24)
    this.noise =
      Math.min(1, treble / (total * 0.14)) *
      Math.min(1, Math.max(0, (bins - 6) / 12)) *
      Math.min(1, Math.max(0, (bins - 36) / 64, (variation / (weight + 1e-15) - 0.1) / 0.29)) *
      Math.min(1, Math.max(0, (diffuse / (treble + 1e-15) - 0.055) / 0.43))
    let voice = 0
    for (let i = 0; i < n; i++) {
      const base = freq[i]
      let partials = 0,
        support = 0
      // A clear low note with several regularly spaced upper partials.
      // A bare whistle and unrelated stacks of notes should score low.
      if (base >= 90 && base < 510) {
        let last = 1
        for (let j = i + 1; j < n; j++) {
          const h = Math.round(freq[j] / base)
          if (h > 10) break
          if (h === last || Math.abs(freq[j] - base * h) > Math.max(0.52 * hz, freq[j] * 0.016)) continue
          last = h
          partials++
          support += weights[j]
        }
        const stack = (support + weights[i]) / mass
        const balance = Math.min(1, support / (0.55 * weights[i]))
        voice = Math.max(
          voice,
          balance *
            Math.min(1, Math.max(0, (partials - 1) * 0.65)) *
            Math.min(1, Math.max(0, (stack - 0.22) * 1.9)),
        )
      }
      // Fold octaves together and suppress likely overtones of lower notes.
      let overtone = false
      for (let j = 0; j < i; j++) {
        const h = Math.round(base / freq[j])
        if (
          h >= 2 &&
          h <= 9 &&
          weights[j] > 0.25 * weights[i] &&
          Math.abs(base - h * freq[j]) < Math.max(0.45 * hz, base * 0.014)
        ) {
          overtone = true
          break
        }
      }
      if (!overtone && base >= 140) {
        const note = Math.round(69 + 12 * Math.log2(base / 440)) % 12
        this.classes[note] += weights[i] * weights[i]
      }
    }
    let sum = 0,
      squared = 0
    for (let j = 0; j < 12; j++) {
      const x = this.classes[j]
      sum += x
      squared += x * x
    }
    const variety = (sum * sum) / (squared + 1e-24)
    const tonal = Math.min(1, Math.max(0, (sum / total - 0.04) / 0.15))
    this.chord = tonal * Math.min(1, Math.max(0, (variety - 1.15) / 1.95))
    this.voiced = voice
  }
}
