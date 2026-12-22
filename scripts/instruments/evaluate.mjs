// All detectors receive the exact same mono windows. The held set must
// stay out of model selection. Separate sources are only used for scoring.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
const fresh = process.argv.includes('--fresh')
const old = process.argv.includes('--old')
const origin = old ? '../../build/v10/before/' : '../../'
const { FeatureBank } = await import(origin + 'src/features.ts')
const { Instruments } = await import(origin + 'src/instruments.ts')
const { StemBank, PartScope } = await import(origin + 'src/stems.ts')
import { DSP } from './dsp.mjs'

const root = 'build/v10/'
const hop = Number(process.argv[2] || 768),
  rate = 48000,
  dt = hop / rate
const labels = ['Vocals', 'Drums', 'Bass', 'Guitar']
const round = (v, n = 1) => (Number.isFinite(v) ? +v.toFixed(n) : null)
const sorted = (a) => a.toSorted((a, b) => a - b)
function median(a) {
  const s = sorted(a)
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2
}
const p90 = (a, p = 0.9) => sorted(a)[Math.ceil(a.length * p) - 1]
const frames = [],
  meters = [],
  waves = []
const stems = new StemBank(rate),
  display = new PartScope(rate),
  draw = []
function power(s, end) {
  let e = 0
  for (let i = end - 7680; i < end; i++) e += s[i] * s[i]
  return e / 7680
}
const corr = (x, y) => {
  const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length
  let dx = 0,
    dy = 0,
    both = 0
  const a = mean(x),
    b = mean(y)
  for (let i = 0; i < x.length; i++) {
    dx += (x[i] - a) ** 2
    dy += (y[i] - b) ** 2
    both += (x[i] - a) * (y[i] - b)
  }
  return both / Math.sqrt(dx * dy)
}
function empty() {
  return {
    full: 0,
    muted: 0,
    n: 0,
    quiet: 0,
    fp: 0,
    prior: 0,
    miss: 0,
    times: [],
    hitTimes: [],
    correlation: [],
    sdr: [],
    sum: 0,
    leak: 0,
  }
}
const report = (s) => {
  const count = s.times.length + s.miss + s.prior
  return {
    full: round((100 * s.full) / s.n),
    muted: round((100 * s.muted) / s.n),
    seconds: round(s.n * dt),
    quietSec: round(s.quiet * dt),
    natural: round((100 * s.fp) / s.quiet),
    tracking: round(median(s.correlation), 3),
    leakageDB: s.sum ? round(10 * Math.log10(s.leak / s.sum)) : null,
    pcmSDR: round(median(s.sdr)),
    entries: count,
    prior: s.prior,
    miss: s.miss,
    detected: s.times.length,
    median: round(median(s.times), 0),
    p90: round(p90(s.times), 0),
    within100: s.times.filter((t) => t <= 100).length,
    hits: s.hitTimes.length,
    hitMs: round(median(s.hitTimes), 0),
    hit100: s.hitTimes.filter((t) => t <= 100).length,
  }
}
function measure(set, name, group, track, model, bank) {
  const raw = read(root + track + '.f32')
  const samples = raw.length / 24
  const s = Array.from(
    { length: 6 },
    (_, i) => new Float32Array(raw.buffer, raw.byteOffset + 4 * samples * i, samples),
  )
  const len = 1 + Math.floor((samples - 2048) / hop)
  const reference = s[4]
  function listen(signal, rebuild = false) {
    model.reset()
    bank.reset()
    if (rebuild) stems.reset()
    const level = labels.map(() => new Float32Array(len)),
      attacks = labels.map(() => new Float32Array(len)),
      energy = labels.map(() => new Float32Array(len))
    const err = new Float64Array(4),
      ref = new Float64Array(4)
    for (let j = 0; j < len; j++) {
      const pcm = signal.subarray(j * hop, j * hop + 2048)
      const a = performance.now()
      bank.updatePCM(pcm, rate, dt)
      const b = performance.now()
      const v = model.update(bank.magnitude, dt)
      const c = performance.now()
      const emitted = rebuild ? stems.update(pcm, model.masks, dt) : 0
      if (j >= 32 && signal === reference) {
        waves.push(performance.now() - b)
        const start = performance.now()
        display.draw(pcm, model.masks, v, model.peak, 1)
        draw.push(performance.now() - start + c - b)
        meters.push(c - b)
        frames.push(b - a)
      }
      for (let k = 0; k < 4; k++) {
        level[k][j] = v[k]
        attacks[k][j] = v[k + (old ? 4 : 5)] || 0
        let mag = 0
        for (let q = 0; q < 56; q++) mag += (bank.magnitude[q] * model.masks[56 * k + q]) ** 2
        energy[k][j] = mag
        if (rebuild && j * hop >= rate) {
          const buf = stems.pcm[k]
          for (let i = 0; i < emitted; i++) {
            const value = s[k][(j - 1) * hop + i]
            ref[k] += value ** 2
            err[k] += (value - buf[i]) ** 2
          }
        }
      }
    }
    return { level, attacks, energy, sdr: labels.map((_, k) => 10 * Math.log10(ref[k] / err[k])) }
  }
  const full = listen(reference, true)
  const parts = set === 'Guitar remixes' ? [3] : set === 'SiSEC' ? [0, 1, 2] : [0, 1, 2, 3]
  for (const k of parts) {
    const g = group[k]
    const backing = Float32Array.from(s[5], (x, i) => {
      for (let p = 0; p < 4; p++) if (k !== p) x += s[p][i]
      return x
    })
    const muted = listen(backing)
    const valid = [],
      xs = [],
      ys = []
    for (let j = 0; j < len; j++) {
      const end = j * hop + 2048
      if (end < rate) continue
      const target = power(s[k], end),
        level = power(reference, end)
      if (level < 1e-5) continue
      xs.push(Math.sqrt(target))
      ys.push(full.level[k][j])
      if (target >= Math.max(1e-5, level * 0.01585)) {
        g.n++
        valid.push(j)
        g.full += +(full.level[k][j] >= 0.5)
        g.muted += +(muted.level[k][j] >= 0.5)
        g.sum += full.energy[k][j]
        g.leak += muted.energy[k][j]
      } else if (target < level * 0.000316) {
        g.quiet++
        g.fp += +(full.level[k][j] >= 0.5)
      }
    }
    const r = corr(xs, ys)
    if (Number.isFinite(r) && valid.length >= 10) g.correlation.push(r)
    if (valid.length >= 10 && Number.isFinite(full.sdr[k])) g.sdr.push(full.sdr[k])
    const chopped = listen(
      Float32Array.from(backing, (x, i) => x + (Math.floor(i / rate) % 2 ? s[k][i] : 0)),
    )
    if (set === 'Kit') {
      const row = (q) => Array.from(q[k], (v) => Math.floor(v * 1000))
      plots.push({
        method: name,
        song: +track.at(-1),
        label: labels[k],
        valid,
        full: row(full.level),
        muted: row(muted.level),
        cut: row(chopped.level),
      })
    }
    function scoreStart(start, signal, record) {
      const j = Math.floor((start - 2048) / hop) + 1
      const delay = (i) => (i * hop + 2048 - start) / 48
      // Treat every entrance as an opportunity, including already-high
      // controls. Pulses get a separate shorter test, with a matched mute.
      for (let i = j; i < len && delay(i) <= 300; i++) {
        const value = signal.attacks[k][i]
        if (
          value >= 0.4 &&
          signal.attacks[k][i - 1] < 0.4 &&
          muted.attacks[k][i] < 0.4 &&
          value - muted.attacks[k][i] >= 0.1
        ) {
          record.hitTimes.push(delay(i))
          break
        }
      }
      if (signal.level[k][j - 1] >= 0.5) {
        record.prior++
        return
      }
      let found = false
      for (let i = j; i < Math.min(len - 2, j + Math.round(0.75 / dt)); i++) {
        if (
          [i, i + 1, i + 2].every(
            (t) =>
              signal.level[k][t] >= 0.5 &&
              muted.level[k][t] < 0.5 &&
              signal.level[k][t] - muted.level[k][t] >= 0.1,
          )
        ) {
          record.times.push(delay(i))
          found = true
          break
        }
      }
      if (!found) record.miss++
    }
    for (let time = 1; time * rate + rate <= samples; time += 2) {
      const start = time * rate,
        end = start + 7680
      if (power(s[k], end) < Math.max(power(reference, end) * 0.01585, 1e-5)) continue
      scoreStart(start, chopped, g)
    }
    // A second, independent test on the unmodified recording. Look for
    // a strong 80 ms phrase following 160 ms at least 12 dB quieter.
    if (set === 'SiSEC') {
      const energy = (signal, start, n) => {
        let sum = 0
        for (let i = start; i < start + n; i++) sum += signal[i] * signal[i]
        return sum / n
      }
      const step = 768,
        target = s[k]
      for (let start = rate; start + rate <= samples; start += step) {
        const next = energy(target, start, 5 * step)
        if (next < 1e-5 || next < 0.01585 * energy(reference, start, 5 * step)) continue
        if (
          energy(target, start, step) < 0.25 * next ||
          energy(target, start - 10 * step, 10 * step) > 0.0631 * next
        )
          continue
        scoreStart(start, full, g.naturalStarts)
        start += 31 * step
      }
    }
  }
}
function bytesUsed(model) {
  const unique = new Set()
  function visit(v) {
    if (ArrayBuffer.isView(v)) unique.add(v.buffer)
    else if (v && typeof v === 'object') Object.values(v).forEach(visit)
  }
  visit(model)
  return [...unique].reduce((n, b) => n + b.byteLength, 0)
}
const plots = [],
  summary = []
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const sets = fresh
  ? { SiSEC: range(94, (i) => 'fresh/mix' + i) }
  : { Kit: range(6, (i) => 'demo' + (i + 1)) }
if (!fresh && !process.argv.includes('--kit')) {
  sets.SiSEC = range(50, (i) => 'held/mix' + i)
  sets['Guitar remixes'] = range(12, (i) => 'held/guitar' + i)
}
for (const name of fresh || old ? ['Quick', 'Detail'] : ['DSP', 'Quick', 'Detail']) {
  const detail = name === 'Detail'
  const model =
    name === 'DSP'
      ? new DSP()
      : new Instruments(
          read(
            (old ? root + 'before/' : '') + (detail ? 'media/detail.txt' : 'media/instruments.txt'),
            'utf8',
          ),
          detail ? 96 : 48,
        )
  const bank = new FeatureBank()
  for (const [set, files] of Object.entries(sets)) {
    draw.length = waves.length = meters.length = frames.length = 0
    const group = labels.map(() => ({ ...empty(), naturalStarts: empty() }))
    for (const track of files) measure(set, name, group, track, model, bank)
    const results = group.map((s, k) => ({ part: labels[k], ...report(s) })).filter((s) => s.seconds)
    const times = group.flatMap((g) => g.times)
    const timing = {
      detected: times.length,
      entries: group.reduce((n, g) => n + g.times.length + g.miss + g.prior, 0),
      median: round(median(times), 0),
      p90: round(p90(times), 0),
      within100: times.filter((t) => t <= 100).length,
    }
    const unconditioned = (records) => {
      const times = records.flatMap((r) => [...r.times, ...Array(r.prior + r.miss).fill(Infinity)])
      const hits = records.flatMap((r) => r.hitTimes)
      return {
        total: times.length,
        detected: times.filter(Number.isFinite).length,
        medianAll: round(median(times), 0),
        within100: times.filter((t) => t <= 100).length,
        attacks: hits.length,
        attack100: hits.filter((t) => t <= 100).length,
        medianAttackMatched: round(median(hits), 0),
      }
    }
    timing.medianAll = unconditioned(group).medianAll
    if (set === 'SiSEC') {
      timing.natural = unconditioned(group.map((r) => r.naturalStarts))
      timing.byPart = group
        .slice(0, 3)
        .map((r, i) => ({ name: labels[i], ...unconditioned([r.naturalStarts]) }))
    }
    const costs = {
      updates: meters.length,
      baseMs: round(median(frames), 3),
      ms: round(median(meters), 3),
      p95: round(p90(meters, 0.95), 3),
      withWaveMs: round(median(waves), 3),
      waveP95: round(p90(waves, 0.95), 3),
      bytes: bytesUsed(model),
      waveBytes: bytesUsed(stems),
      drawBytes: bytesUsed(display),
      drawMs: round(median(draw), 3),
      drawP95: round(p90(draw, 0.95), 3),
    }
    summary.push({ name, set, results, costs, timing })
    console.log(name, set, JSON.stringify(timing), JSON.stringify(costs))
    write(
      root + (old ? 'old-' : '') + (fresh ? 'fresh-' : 'compare-') + hop + '.json',
      JSON.stringify(summary, null, 2),
    )
  }
}
if (hop === 768 && !fresh && !old && !process.argv.includes('--kit')) {
  write(root + 'curves.json', JSON.stringify(plots))
}
