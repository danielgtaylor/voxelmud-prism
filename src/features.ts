import { Partials } from './partials.ts'

export const signals = [
  'Off',
  'Bass',
  'Mids',
  'Highs',
  'Level',
  'Thump',
  'Snap',
  'Tick',
  'Hit',
  'Pulse',
  'Swell',
  'Bright',
  'Voiced',
  'Noise',
  'Pitch',
  'Change',
  'Sub',
  'Low mids',
  'Chord',
  'Air',
]

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ramp = (x: number, a: number, b: number) => clamp((x - a) / (b - a))
const TAU = 2 * Math.PI
const follow = (x: number, y: number, dt: number, seconds: number) =>
  y + (x - y) * Math.exp(-dt / seconds)
const sample = (x: number) => (Number.isFinite(x) ? Math.min(4, Math.max(-4, x)) : 0)

// Same periodic Blackman window and 1/N magnitude normalization as a Web
// Audio AnalyserNode at zero smoothing. Sound is real, so even samples go in as
// the real part and odd ones as the imaginary part of a transform of half the
// size, which is then taken apart. Reuse the twiddles and scratch arrays.
export class WindowFFT {
  readonly power: Float32Array
  // Bins 0 to n / 2. The upper half of the spectrum would only mirror them.
  private readonly re: Float64Array
  private readonly im: Float64Array
  private readonly win: Float64Array
  private readonly reverse: Uint16Array
  private readonly cos: Float64Array
  private readonly sin: Float64Array

  constructor(n: number) {
    const m = n / 2
    this.power = new Float32Array(m)
    this.re = new Float64Array(m + 1)
    this.im = new Float64Array(m + 1)
    this.win = new Float64Array(n)
    this.reverse = new Uint16Array(m)
    this.cos = new Float64Array(n)
    this.sin = new Float64Array(n)
    for (let i = 0; i < n; ++i) {
      const angle = (TAU * i) / n
      this.win[i] = (0.42 - 0.5 * Math.cos(angle) + 0.08 * Math.cos(2 * angle)) / n
      this.cos[i] = Math.cos(angle)
      this.sin[i] = -Math.sin(angle)
      if (i < m) this.reverse[i] = (this.reverse[i >> 1] >> 1) | ((i & 1) * (m >> 1))
    }
  }

  transform(wave: ArrayLike<number>) {
    const { re, im, win, reverse, power, cos, sin } = this
    const n = win.length,
      m = n / 2
    const start = wave.length - n
    for (let i = 0; i < n; i += 2) {
      const j = reverse[i / 2]
      re[j] = i + start < 0 ? 0 : sample(wave[i + start]) * win[i]
      im[j] = i + 1 + start < 0 ? 0 : sample(wave[i + 1 + start]) * win[i + 1]
    }
    this.fft(re, im)
    // Bin m is the mirror of bin 0. Each pair k and m - k holds the sum and the
    // difference of the even and the odd samples' spectra.
    re[m] = re[0]
    im[m] = im[0]
    for (let k = 0; k <= m / 2; ++k) {
      const l = m - k
      const evenR = (re[k] + re[l]) / 2,
        evenI = (im[k] - im[l]) / 2
      const r = (im[k] + im[l]) / 2,
        q = (re[l] - re[k]) / 2
      const oddR = r * cos[k] - q * sin[k],
        oddI = r * sin[k] + q * cos[k]
      re[k] = evenR + oddR
      im[k] = evenI + oddI
      re[l] = evenR - oddR
      im[l] = oddI - evenI
    }
    for (let i = 0; i < m; ++i) power[i] = re[i] * re[i] + im[i] * im[i]
    return power
  }

  // A real mask keeps the mixture phase and Hermitian symmetry. The
  // analysis window already includes 1/N, so the inverse is unscaled. This is
  // the split in transform backwards, and the conjugate turns the direction.
  // The caller lends two arrays of n / 2 to work in.
  inverse(mask: Float32Array, wave: Float32Array, outR: Float64Array, outI: Float64Array) {
    const { re, im, reverse, cos, sin } = this
    const m = reverse.length
    for (let k = 0; k < m; k++) {
      const l = m - k
      const kr = re[k] * mask[k],
        ki = im[k] * mask[k],
        lr = re[l] * mask[l],
        li = im[l] * mask[l]
      const r = kr - lr,
        q = ki + li
      outR[reverse[k]] = kr + lr + r * sin[k] - q * cos[k]
      outI[reverse[k]] = li - ki - r * cos[k] - q * sin[k]
    }
    this.fft(outR, outI)
    for (let i = 0; i < m; i++) {
      wave[2 * i] = outR[i]
      wave[2 * i + 1] = -outI[i]
    }
  }
  window(i: number) {
    return this.win[i] * this.win.length
  }

  // Two doublings at a time (radix 4), so each point is loaded, multiplied and
  // stored half as often. An odd number of doublings starts with a single one.
  private fft(re: Float64Array, im: Float64Array) {
    const { sin, cos } = this
    const n = this.reverse.length
    let half = 1
    if (Math.log2(n) % 2) {
      for (let a = 0; a < n; a += 2) {
        const r = re[a + 1],
          q = im[a + 1]
        re[a + 1] = re[a] - r
        im[a + 1] = im[a] - q
        re[a] += r
        im[a] += q
      }
      half = 2
    }
    for (; half < n; half *= 4) {
      const step = n / (2 * half)
      for (let j = 0; j < half; ++j) {
        const t = j * step
        const cos1 = cos[t],
          sin1 = sin[t],
          cos2 = cos[2 * t],
          sin2 = sin[2 * t],
          cos3 = cos[3 * t],
          sin3 = sin[3 * t]
        for (let a = j; a < n; a += 4 * half) {
          const b = a + half,
            c = b + half,
            d = c + half
          const br = re[b] * cos2 - im[b] * sin2,
            bi = re[b] * sin2 + im[b] * cos2
          const cr = re[c] * cos1 - im[c] * sin1,
            ci = re[c] * sin1 + im[c] * cos1
          const dr = re[d] * cos3 - im[d] * sin3,
            di = re[d] * sin3 + im[d] * cos3
          const sumR = re[a] + br,
            sumI = im[a] + bi,
            gapR = re[a] - br,
            gapI = im[a] - bi
          re[a] = sumR + cr + dr
          im[a] = sumI + ci + di
          re[b] = gapR + ci - di
          im[b] = gapI - cr + dr
          re[c] = sumR - cr - dr
          im[c] = sumI - ci - di
          re[d] = gapR - ci + di
          im[d] = gapI + cr - dr
        }
      }
    }
  }

  clear() {
    this.power.fill(0)
    this.re.fill(0)
    this.im.fill(0)
  }
}

// Use source timestamps so a missed display frame leaves the song clock
// running. This is a pulse hint, with no claim about bars.
class BeatGuide {
  private readonly times = new Float64Array(72)
  private readonly weights = new Float32Array(72)
  private count = 0
  private clock = 0
  private anchor = 0
  private certainty = 0
  bpm = 0
  phase = 0
  confidence = 0

  reset() {
    this.count = this.clock = this.anchor = this.certainty = 0
    this.bpm = this.phase = this.confidence = 0
  }

  private estimate() {
    const span = this.clock - this.times[0]
    if (this.count < 4 || span < 0.93) return
    let best = 0,
      bestBpm = 0,
      offset = 0
    let mass = 0,
      squared = 0
    for (let i = 0; i < this.count; i++) {
      mass += this.weights[i]
      squared += this.weights[i] ** 2
    }
    // One strong clap plus a few faint taps cannot establish phase.
    const effectiveCount = (mass * mass) / squared
    if (effectiveCount < 2.8) {
      this.certainty = 0
      return
    }
    for (let bpm = 64; bpm <= 184; bpm++) {
      const speed = (bpm * TAU) / 60
      let x = 0,
        y = 0
      for (let i = 0; i < this.count; i++) {
        const a = (this.times[i] - this.clock) * speed
        x += this.weights[i] * Math.cos(a)
        y += this.weights[i] * Math.sin(a)
      }
      // A double-time hypothesis also lines up, but misses half its beats.
      const occupancy = clamp(((this.count - 1) * 60) / (span * bpm))
      const stay = Math.abs(this.bpm - bpm) < 4 ? 0.04 * this.confidence : 0
      const prior = 1 - 0.035 * Math.log2(bpm / 115) ** 2
      const score = (Math.sqrt(x * x + y * y) / mass) * Math.sqrt(occupancy) * prior + stay
      if (score > best) {
        best = score
        bestBpm = bpm
        offset = Math.atan2(y, x) / speed
      }
    }
    this.certainty =
      ramp(best, 0.45, 0.86) * ramp((span * bestBpm) / 60, 2.2, 4.4) * ramp(effectiveCount, 2.8, 5)
    if (this.certainty > 0.07) {
      this.bpm = bestBpm
      this.anchor = this.clock + offset
    } else this.certainty = 0
  }

  step(dt: number, weight: number) {
    this.clock += dt
    let age = this.count ? this.clock - this.times[this.count - 1] : 0
    if (age > 1.6) this.reset()
    if (weight > 0 && (!this.count || age > 0.085)) {
      let stale = this.count === this.times.length ? 1 : 0
      while (stale < this.count && this.clock - this.times[stale] > 5.5) stale++
      if (stale) {
        this.times.copyWithin(0, stale, this.count)
        this.weights.copyWithin(0, stale, this.count)
        this.count -= stale
      }
      this.times[this.count] = this.clock
      this.weights[this.count++] = weight
      age = 0
      this.estimate()
    }
    if (!this.bpm) return 0
    const cycles = ((this.clock - this.anchor) * this.bpm) / 60
    this.phase = cycles - Math.floor(cycles)
    const quality = this.certainty * (1 - ramp((age * this.bpm) / 60, 1.2, 2.3))
    this.confidence = follow(this.confidence, quality, dt, 0.13)
    if (this.confidence < 0.01 && quality === 0) this.confidence = this.bpm = this.phase = 0
    // A narrow lead-in avoids a disappearing pulse at a frame boundary.
    return this.confidence * Math.exp(-Math.min(this.phase * 7, (1 - this.phase) * 29))
  }
}

// Correct one-sided power for the Blackman window's mean squared gain. These
// levels are relative to digital full scale. Acoustic loudness needs calibration.
const dbOf = (power: number) => 10 * Math.log10(power * (2 / 0.3046) + 1e-12)
const quiet = (db: number) => ramp(db, -72, -50)
// A narrow band has less energy than the whole mix. Apply the room and
// broadband gates once, then use this lower floor for individual bands.
const bandGate = (db: number) => ramp(db, -82, -66)
const bands = [1, 2, 3, 4, 16, 17, 19]

// A short rise in high-passed energy can be visible before it reaches the
// middle of a Blackman window. Check only new samples plus two reference hops.
function fastHit(wave: ArrayLike<number>, rate: number, dt: number) {
  const size = Math.round(rate * 0.005)
  const available = Math.floor((wave.length - 1) / size) - 2
  const count = Math.min(available, Math.max(1, Math.ceil((Math.min(0.04, dt) * rate) / size)))
  if (count <= 0) return 0
  let start = wave.length - (count + 2) * size
  let last = sample(wave[start - 1]),
    previous = 0,
    before = 0,
    best = 0
  for (let j = -2; j < count; j++) {
    let energy = 0
    for (let k = 0; k < size; k++) {
      const x = sample(wave[start++])
      energy += (x - last) * (x - last)
      last = x
    }
    energy /= size
    if (j >= 0 && energy > 1e-7) {
      const ratio = energy / Math.max(1e-10, previous, before)
      if (ratio > 8) {
        const rise = ramp(10 * Math.log10(ratio), 9, 21)
        best = Math.max(best, rise * ramp(10 * Math.log10(energy), -70, -44))
      }
    }
    before = previous
    previous = energy
  }
  return best
}

// Slow controls compare sections of the same recording. Keep absolute,
// gated energy here: the display level deliberately adapts to soft sounds.
export const phrases = ['Drive', 'Build', 'Return']
class Phrases {
  private peak = 0
  private fast = 0
  private bed = 0
  private age = 0
  private loudTime = 0
  private lowTime = 0
  private ready = false
  private window = 0
  private cooldown = 0
  step(v: Float32Array, db: number, gate: number, dt: number, bpm: number) {
    const beat = 60 / Math.max(70, Math.min(190, bpm || 120))
    const power = gate * 10 ** (db / 20)
    // A soft peak holds for several bars. A lone transient shouldn't
    // make everything that follows feel like a quiet breakdown.
    this.fast = follow(this.fast, power, dt, 0.65 * beat)
    this.peak = Math.max(this.fast, this.peak * Math.exp(-dt / (beat * 40)))
    // A whisper at startup should not set the ceiling for the song.
    const strength = this.fast / Math.max(0.011, this.peak)
    this.bed = follow(this.bed, strength, dt, beat * (this.age < beat * 2 ? 0.3 : 6))
    this.age += dt
    this.cooldown -= dt
    const drive = ramp(strength, 0.14, 0.89)
    v[20] = follow(v[20], drive, dt, beat * (drive > v[20] ? 1.4 : 1.95))
    const building = this.age > beat * 5 ? ramp(strength - this.bed, 0.09, 0.51) * drive : 0
    v[21] = follow(v[21], building, dt, beat * (building > v[21] ? 0.44 : 1.15))
    // Returning from a lull needs a sustained loud passage first.
    // The first attack of a song and regular rests between kicks don't qualify.
    if (strength > 0.46 && power > 0.0003) this.loudTime += dt
    if (strength < 0.32) {
      this.lowTime += dt
      if (this.lowTime > 2.3 * beat && this.loudTime > beat * 1.4 && this.cooldown <= 0) this.ready = true
    } else this.lowTime = 0
    // A rise that took several seconds belongs to Build. Return is
    // for a distinct new attack that clears the previous level.
    this.window = this.ready && strength > 0.43 ? this.window + dt : 0
    if (this.window > beat * 6) {
      this.ready = false
      this.loudTime = 0
    }
    v[22] *= Math.exp(-dt / 0.16)
    if (this.ready && power > Math.max(0.0003, this.peak * 0.84, this.fast * 2.12) && v[8] > 0.25) {
      v[22] = 1
      this.ready = false
      this.loudTime = 0
      this.cooldown = beat * 6
    }
  }
}
export type FeatureFrame = {
  values: Float32Array
  spectrum: Float32Array
  magnitude?: Float32Array
  side?: Float32Array
  scope: Float32Array
  bpm: number
  confidence: number
  phase: number
  time: number
}

/** 0..1 modulation signals, 64 display bands and a signed, 128-point scope.
 * Buffers are overwritten in place. Supply elapsed source seconds per new
 * snapshot. Reset on source changes, seeks and teardown.
 */
export class FeatureBank {
  readonly values = new Float32Array(signals.length + phrases.length)
  private sections = new Phrases()
  readonly spectrum = new Float32Array(64)
  readonly side = new Float32Array(128)
  readonly scope = new Float32Array(128)
  private readonly beat = new BeatGuide()
  private readonly partials = new Partials()
  get bpm() {
    return this.beat.bpm
  }
  get confidence() {
    return this.beat.confidence
  }
  get phase() {
    return this.beat.phase
  }

  private fft?: WindowFFT
  private power = new Float32Array(0)
  private cells = new Uint8Array(0)
  readonly magnitude = new Float32Array(64)
  private readonly previous = new Float32Array(64)
  private readonly white = new Float32Array(64)
  private readonly slow = new Float32Array(64)
  private readonly energy = new Float32Array(signals.length)
  private readonly ref = new Float32Array(signals.length)
  private readonly peak = new Float32Array(signals.length)
  private readonly gap = new Float32Array(signals.length)
  private readonly flux = new Float32Array(3)
  private readonly mass = new Float32Array(3)
  private readonly floor = new Float32Array(3)
  private readonly variation = new Float32Array(3)
  private readonly wait = new Float32Array(3)
  private readonly attackBed = new Float32Array(3)
  private readonly scatter = new Float32Array(3)
  private readonly rearm = new Float32Array(3)
  private readonly crest = new Float32Array(3)
  private rate = 0
  private first = 0
  private end = 0
  private background = -76
  private hitWait = 0
  private hitPeak = 0

  constructor() {
    this.reset()
  }

  reset() {
    for (const a of [
      this.values,
      this.spectrum,
      this.scope,
      this.side,
      this.power,
      this.magnitude,
      this.previous,
      this.white,
      this.slow,
      this.floor,
      this.variation,
      this.wait,
      this.rearm,
      this.scatter,
      this.crest,
    ])
      a.fill(0)
    this.ref.fill(-120)
    this.peak.fill(-120)
    this.gap.fill(0)
    this.background = -76
    this.sections = new Phrases()
    this.hitWait = this.hitPeak = 0
    this.attackBed.fill(-90)
    this.fft?.clear()
    this.partials.reset()
    this.beat.reset()
  }

  /** Import a frame from our local, fixed-hop worklet without running a second analysis. */
  receive(packet: FeatureFrame) {
    const { values, spectrum, scope, bpm, phase, confidence } = packet
    if (values.length !== this.values.length || spectrum.length !== 64 || scope.length !== 128)
      return this.values
    this.values.set(values)
    this.spectrum.set(spectrum)
    if (packet.magnitude?.length === 64) this.magnitude.set(packet.magnitude)
    else this.magnitude.fill(0)
    this.scope.set(scope)
    if (packet.side?.length === 128) this.side.set(packet.side)
    else this.side.fill(0)
    this.beat.bpm = bpm
    this.beat.phase = phase
    this.beat.confidence = confidence
    return this.values
  }

  private configure(n: number, sampleRate: number, dt: number) {
    if (
      !Number.isFinite(sampleRate) ||
      sampleRate < 8000 ||
      sampleRate > 384000 ||
      !Number.isInteger(n) ||
      n < 16 ||
      n > 16384 ||
      !Number.isFinite(dt)
    ) {
      this.reset()
      return false
    }
    if (n !== this.power.length || this.rate !== sampleRate) {
      this.reset()
      this.rate = sampleRate
      this.power = new Float32Array(n)
      this.cells = new Uint8Array(n)
      const hz = sampleRate / (2 * n)
      this.first = Math.max(1, Math.ceil(30 / hz))
      this.end = Math.min(n, Math.ceil(16000 / hz))
      // Near-linear sub-bass cells gradually widen to roughly a semitone.
      const scale = 64 / Math.log(1 + (16000 - 30) / 360)
      for (let k = this.first; k < this.end; k++) {
        this.cells[k] = Math.min(63, Math.floor(scale * Math.log(1 + (k * hz - 30) / 360)))
      }
    }
    if (dt > 0.45) this.reset()
    return dt > 0
  }

  /** Web Audio getFloatFrequencyData, smoothingTimeConstant = 0. */
  update(db: ArrayLike<number>, sampleRate: number, dt: number, wave?: ArrayLike<number>) {
    if (!this.configure(db.length, sampleRate, dt)) return this.values
    const p = this.power
    for (let k = this.first; k < this.end; k++) {
      const v = db[k]
      p[k] = Number.isFinite(v) && v > -240 ? 10 ** (Math.min(12, v) * 0.1) : 0
    }
    return this.analyze(p, dt, wave)
  }

  /** Most recent 2,048 mono samples at 44.1/48 kHz, or 4,096 at 88.2/96. */
  updatePCM(wave: ArrayLike<number>, sampleRate: number, dt: number) {
    const n = sampleRate > 64000 ? 4096 : 2048
    if (!this.configure(n / 2, sampleRate, dt)) return this.values
    if (!this.fft || this.fft.power.length !== n / 2) this.fft = new WindowFFT(n)
    return this.analyze(this.fft.transform(wave), dt, wave)
  }

  private traceGain = 0
  private traceStart = 0
  private traceStride = 1
  // M/S share the same zero crossing, gain and window, preserving phase. Above
  // 256 kHz both traces outrun the window, and sample() reads silence there.
  stereo(side: Float32Array) {
    if (!this.traceGain) return
    let k = this.traceStart
    for (let i = 0; i < 128; i++) {
      let sum = 0
      for (let j = 0; j < this.traceStride; j++) sum += sample(side[k++])
      this.side[i] = Math.max(-1, Math.min(1, (sum * this.traceGain) / this.traceStride))
    }
  }
  private timeTrace(wave: ArrayLike<number> | undefined, gain: number) {
    const out = this.scope
    this.side.fill(0)
    this.traceGain = 0
    if (!wave || !gain || !wave.length) {
      out.fill(0)
      return
    }
    const stride = Math.max(1, Math.round(this.rate / 8000))
    let start = Math.max(0, wave.length - stride * out.length)
    // Trigger near a rising crossing so held tones stand still on screen.
    const first = Math.max(0, start - stride * 100)
    for (let j = start; j > first; j--) {
      if (wave[j] >= 0 && wave[j - 1] < 0) {
        start = j
        break
      }
    }
    this.traceGain = gain
    this.traceStart = start
    this.traceStride = stride
    for (let i = 0; i < out.length; i++) {
      let avg = 0
      for (let j = 0; j < stride; j++) avg += sample(wave[start++])
      out[i] = Math.min(1, Math.max(-1, (avg * gain) / stride))
    }
  }

  private level(id: number, db: number, dt: number) {
    // A sharp yell may move the peak at once. Limit its influence on the
    // slow reference so a following quiet clap can still be seen.
    let mean = this.ref[id]
    if (db < -70 || db < mean - 31) this.gap[id] += dt
    else this.gap[id] = 0
    if (this.gap[id] >= 0.12) {
      this.peak[id] = mean = -120
      this.gap[id] = 0
    }
    if (db > -72) {
      this.ref[id] =
        mean < -90
          ? db
          : follow(mean, mean + Math.max(-18, Math.min(10, db - mean)), dt, db > mean ? 1.4 : 0.55)
    } else this.ref[id] = mean > -90 ? mean - 12 * dt : -120
    this.peak[id] = Math.max(db, this.peak[id] - dt * 6)
    const ceiling = Math.max(-65, Math.min(this.peak[id], this.ref[id] + 8))
    const strength = bandGate(db) * ramp(db - ceiling, -16, 0) ** 1.35
    return strength
  }

  private analyze(p: Float32Array, dt: number, wave?: ArrayLike<number>) {
    const hz = this.rate / (2 * p.length)
    const mag = this.magnitude,
      v = this.values,
      e = this.energy
    mag.fill(0)
    e.fill(0)
    let centroid = 0,
      ampSum = 0,
      toneBin = 0,
      tonePeak = 0
    for (let k = this.first; k < this.end; k++) {
      const f = k * hz,
        power = p[k],
        amplitude = Math.sqrt(power)
      e[4] += power
      e[f < 210 ? 1 : f < 2500 ? 2 : 3] += power
      if (f < 90) e[16] += power
      if (f >= 210 && f < 550) e[17] += power
      if (f >= 8000) e[19] += power
      mag[this.cells[k]] += power
      ampSum += amplitude
      centroid += f * amplitude
      if (f >= 85 && f < 2600 && power > tonePeak && power > p[k - 1] && power >= p[k + 1]) {
        toneBin = k
        tonePeak = power
      }
    }
    const levelDb = dbOf(e[4]),
      total = e[4] + 1e-15
    // Effective number of active FFT bins, normalized to ~23 Hz resolution.
    const width = (((ampSum * ampSum) / total) * hz) / 23.4375
    const spread = ramp(Math.log2(Math.max(1, width)), 2.4, 7.6)
    // A fan can be quite bright. Only learn quiet, diffuse background sound,
    // and never chase a sustained voice or compress a loud live performance.
    this.background = Math.min(
      levelDb,
      -46,
      Math.max(-76, this.background) + (spread > 0.72 && levelDb < -43 ? 6 : -12) * dt,
    )
    const room = ramp(levelDb - Math.max(-76, this.background), 1, 9)
    const gate = quiet(levelDb) * room
    for (const i of bands) {
      const db = dbOf(e[i])
      // Don't normalize distant leakage from a powerful narrow tone.
      v[i] = this.level(i, db, dt) * ramp(db - levelDb, -46, -26) * gate
    }
    const scopeGain = gate * Math.min(72, 0.28 / Math.sqrt(total * (2 / 0.3046)))
    this.timeTrace(wave, scopeGain)

    this.flux.fill(0)
    this.mass.fill(0)
    const peakDecay = Math.exp(-dt / 0.34)
    const memory = peakDecay
    const meterDecay = Math.exp(-dt / 0.12)
    let dot = 0,
      slowEnergy = 0
    const minRef = Math.max(0.000025, Math.sqrt(total) * 0.002)
    for (let j = 0; j < 64; j++) {
      const power = mag[j],
        x = (mag[j] = Math.sqrt(power))
      const previous = Math.max(this.previous[j], this.previous[j - 1] || 0, this.previous[j + 1] || 0)
      const ref = (this.white[j] = Math.max(x, this.white[j] * peakDecay))
      const rise = Math.max(0, x - previous) / Math.max(x, Math.min(1.5 * x, 0.4 * ref), minRef)
      // Cell 7 starts near 217 Hz. Cell 41 starts near 3.8 kHz.
      const region = j < 7 ? 0 : j < 41 ? 1 : 2
      this.flux[region] += power * rise * rise
      this.mass[region] += power
      const old = this.slow[j]
      dot += old * x
      slowEnergy += old * old
      this.slow[j] = old * memory + x * (1 - memory)
      // Shared gain across cells keeps an equalizer's overall shape intact.
      const height = ramp(dbOf(power) - Math.max(-54, this.peak[4]), -48, 0)
      this.spectrum[j] = Math.max(gate * height, this.spectrum[j] * meterDecay)
    }
    this.previous.set(mag)
    let weight = 0,
      hit = 0,
      trigger = 0
    const adapt = 1 - Math.exp(-dt / 0.62)
    for (let i = 0; i < 3; i++) {
      const mass = this.mass[i]
      const db = dbOf(mass)
      const audible = bandGate(db) * ramp(db - levelDb, -42, -22) * gate
      const change = Math.sqrt(this.flux[i] / (mass + 1e-15)) * audible
      const excess = change - this.floor[i]
      // A kick can rise over two or three overlapping FFT windows. Compare
      // with the recent band level as well as the previous spectrum so
      // splitting the rise between hops doesn't cut the kick in half.
      const bed = this.attackBed[i]
      const deviation = Math.abs(db - bed)
      const surge = audible * ramp(db - bed - this.scatter[i], 2.6, i === 0 ? 8 : 11)
      this.scatter[i] += (audible * Math.min(5, deviation) - this.scatter[i]) * adapt
      this.attackBed[i] = Math.max(db - 10, follow(bed, Math.max(-90, db), dt, db > bed ? 0.064 : 0.049))
      const flux = ramp(excess - 1.45 * this.variation[i], 0.115, 0.62)
      this.floor[i] += excess * adapt
      this.variation[i] += (Math.abs(excess) - this.variation[i]) * adapt

      // Tempo needs precise, independent onset times. Only spectral flux
      // gets a vote. Visual envelopes can use a wider attack window.
      const lock = i === 0 ? 0.1 : i === 1 ? 0.084 : 0.067
      this.wait[i] -= dt
      if (flux > 0.16 && this.wait[i] <= 0) {
        this.wait[i] = lock
        hit = Math.max(hit, flux)
        weight += flux * (i === 0 ? 1.4 : i === 1 ? 0.8 : 0.35) * ramp(db - levelDb, -28, -10)
      }
      // A handful of low FFT cells fluctuate even in steady wide-band
      // hiss. Require a meaningful share of the mix after noise settles.
      const focus = i === 0 ? 1 - v[13] * (1 - ramp(db - levelDb, -23, -10)) : 1
      const strength = Math.max(surge, flux) * focus
      this.rearm[i] -= dt
      v[5 + i] *= Math.exp(-dt / (i === 0 ? 0.084 : i === 1 ? 0.069 : 0.047))
      if (strength > 0.16 && (this.rearm[i] <= 0 || strength > this.crest[i] + 0.06)) {
        if (this.rearm[i] <= 0) this.rearm[i] = lock
        this.crest[i] = strength
        v[5 + i] = Math.max(v[5 + i], strength)
        trigger = Math.max(trigger, strength)
      }
    }
    // A stronger spectral peak can complete a weak leading edge. Never
    // extend the lockout or replay the same crest on subsequent frames.
    this.hitWait -= dt
    v[8] *= Math.exp(-dt / 0.074)
    if (wave && this.hitWait <= 0) trigger = Math.max(trigger, fastHit(wave, this.rate, dt))
    if (trigger > 0.16 && (this.hitWait <= 0 || trigger > this.hitPeak + 0.06)) {
      if (this.hitWait <= 0) this.hitWait = 0.061
      this.hitPeak = trigger
      v[8] = Math.max(v[8], trigger)
    }
    v[9] = this.beat.step(dt, hit >= 0.4 ? weight * hit : 0)
    v[10] = follow(v[10], v[4], dt, !gate ? 0.21 : v[4] > v[10] ? 0.38 : 0.83)
    const bright = ramp(Math.log2(Math.max(1, centroid / (ampSum + 1e-15)) / 100), 0, 6.5)
    v[11] = follow(v[11], gate * bright, dt, 0.065)
    this.partials.measure(p, hz, total, this.end)
    v[12] = follow(v[12], gate * this.partials.voiced, dt, 0.1)
    v[13] = follow(v[13], gate * this.partials.noise, dt, 0.076)
    v[18] = follow(v[18], gate * this.partials.chord, dt, 0.105)
    let pitch = 0
    if (toneBin && tonePeak > 1e-13) {
      const left = Math.log(p[toneBin - 1] + 1e-16),
        right = Math.log(p[toneBin + 1] + 1e-16)
      const denominator = left + right - 2 * Math.log(tonePeak + 1e-16)
      const offset = denominator < -1e-6 ? (0.5 * (left - right)) / denominator : 0
      const salience = ramp(tonePeak / total, 0.015, 0.13)
      pitch = gate * salience * ramp(Math.log2(((toneBin + offset) * hz) / 65), 0, 5.4)
    }
    v[14] = follow(v[14], pitch, dt, 0.104)
    const novelty = slowEnergy > 1e-9 ? clamp((1 - dot / Math.sqrt(total * slowEnergy)) * 1.6) : 0
    v[15] = follow(v[15], gate * novelty, dt, 0.11)
    this.sections.step(v, levelDb, gate, dt, this.beat.confidence > 0.4 ? this.beat.bpm : 120)
    // The classifier normalizes level. Keep it from amplifying gated room noise.
    if (!gate) mag.fill(0)
    return v
  }
}
