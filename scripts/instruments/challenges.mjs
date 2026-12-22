// A real-time replay for the extra held-out tasks. Optional --old uses
// the unmodified archived 0.9 frontend. All mixtures are identical.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { createHash } from 'node:crypto'
const old = process.argv.includes('--old')
const base = 'build/v10/'
const origin = old ? '../../build/v10/before/' : '../../'
const { FeatureBank } = await import(origin + 'src/features.ts')
const { Instruments } = await import(origin + 'src/instruments.ts')
const { StemBank } = await import(origin + 'src/stems.ts')
const items = JSON.parse(read(base + 'challenge/cases.json'))
const labels = ['Vocals', 'Drums', 'Bass', 'Guitar', 'Synth']
const rate = 48000,
  hop = Number(process.argv[3] || 768) || 768,
  dt = hop / rate
const median = (xs) => {
  if (!xs.length) return null
  const s = xs.toSorted((a, b) => a - b)
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2
}
const mean = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length
const report = {}
const modelName = process.argv[2]
const weights = read(
  (old ? base + 'before/' : '') + 'media/' + (modelName === 'Detail' ? 'detail' : 'instruments') + '.txt',
  'utf8',
)
const model = new Instruments(weights, modelName === 'Detail' ? 96 : 48)
const bank = new FeatureBank()
const audio = new StemBank(rate)
function listen(x, index, target) {
  model.reset()
  bank.reset()
  audio.reset()
  const frames = []
  let ref = 0,
    err = 0
  for (let t = 2048; t <= x.length; t += hop) {
    const wave = x.subarray(t - 2048, t)
    bank.updatePCM(wave, rate, dt)
    const value = model.update(bank.magnitude, dt)
    if (target && index >= 0) {
      const count = audio.update(wave, model.masks, dt)
      for (let i = 0, j = t - 2048 - count; j >= rate && i < count; i++, j++) {
        ref += target[j] ** 2
        err += (target[j] - audio.pcm[index][i]) ** 2
      }
    }
    frames.push({ t, s: value.slice(0, old ? 4 : 5), hit: value[index + (old ? 4 : 5)] })
  }
  return { frames, sdr: ref > 0 ? 10 * Math.log10(ref / err) : null }
}
function score(item, i) {
  const f = read(base + 'challenge/' + i + '.f32')
  const x = new Float32Array(f.buffer, f.byteOffset, f.length / 4)
  const part = labels.indexOf(item.part)
  const k = old && part === 4 ? -1 : part
  const target = x.subarray(0, x.length / 2),
    back = x.subarray(target.length)
  const mix = Float32Array.from(target, (a, j) => a + back[j])
  const full = listen(mix, k, target),
    muted = listen(back, k)
  const pos = [],
    neg = [],
    hits = []
  const meters = labels.slice(0, old ? 4 : 5).map(() => [0, 0])
  let prominent = 0,
    signal = 0,
    noise = 0
  for (let i = rate; i < target.length; i++) {
    signal += target[i] ** 2
    noise += back[i] ** 2
  }
  let time = null
  for (let j = 1; j < full.frames.length; j++) {
    const a = full.frames[j],
      b = muted.frames[j]
    if (a.t < rate) continue
    const delay = (a.t - rate) / 48
    if (
      k >= 0 &&
      delay <= 300 &&
      a.hit >= 0.4 &&
      full.frames[j - 1].hit < 0.4 &&
      b.hit < 0.4 &&
      a.hit - b.hit >= 0.1
    )
      hits.push(delay)
    if (
      k >= 0 &&
      time === null &&
      delay < 750 &&
      [j, j + 1, j + 2].every(
        (q) =>
          full.frames[q].s[k] >= 0.5 &&
          muted.frames[q].s[k] < 0.5 &&
          full.frames[q].s[k] - muted.frames[q].s[k] >= 0.1,
      )
    )
      time = delay
    if (delay < 160) continue
    let e = 0,
      r = 0
    for (let t = a.t - 7680; t < a.t; t++) {
      e += target[t] ** 2
      r += mix[t] ** 2
    }
    if (e < Math.max(0.0768, r * 0.01585)) continue
    if (k >= 0) {
      pos.push(+(a.s[k] >= 0.5))
      neg.push(+(b.s[k] >= 0.5))
    }
    prominent++
    meters.forEach((m, k) => {
      m[0] += +(a.s[k] >= 0.5)
      m[1] += +(b.s[k] >= 0.5)
    })
  }
  if (!prominent) throw Error('No prominent frames for ' + item.id)
  return {
    ...item,
    full: mean(pos),
    muted: mean(neg),
    meters: Object.fromEntries(meters.map((v, i) => [labels[i], v.map((y) => y / prominent)])),
    vocals: meters[0][0] / prominent,
    guitar: meters[3][0] / prominent,
    synth: old ? null : meters[4][0] / prominent,
    improvement: full.sdr === null ? null : full.sdr - 10 * Math.log10(signal / noise),
    sdr: full.sdr,
    delay: time,
    hit: hits[0] ?? null,
  }
}
const trials = items.map(score)
for (const group of new Set([...items.map((x) => x.group), 'Extreme', 'Melody + chords'])) {
  const selected = trials.filter(
    (r) =>
      r.group === group ||
      (group === 'Extreme' && r.part === 'Vocals' && r.group !== 'ClearVoice') ||
      (group === 'Melody + chords' && ['Loop melody', 'Loop chords'].includes(r.group)),
  )
  const pct = (k) =>
    selected[0][k] == null || isNaN(selected[0][k])
      ? null
      : +(100 * mean(selected.map((r) => r[k]))).toFixed(1)
  const entries = selected.filter((r) => r.delay !== null).map((r) => r.delay)
  const attacks = selected.filter((r) => r.hit !== null).map((r) => r.hit)
  const sdr = selected.filter((r) => r.sdr !== null).map((r) => r.sdr)
  report[group] = {
    n: selected.length,
    full: pct('full'),
    mute: pct('muted'),
    vocals: pct('vocals'),
    guitar: pct('guitar'),
    synth: pct('synth'),
    sdr: median(sdr),
    improvement: median(selected.map((x) => x.improvement).filter((x) => x !== null)),
    entries: entries.length,
    delay: median(entries),
    hits: attacks.length,
    hit: median(attacks),
    within100: attacks.filter((v) => v <= 100).length,
  }
}
write(
  base + (old ? 'previous-' : 'current-') + modelName + (hop === 768 ? '' : '-' + hop) + '.json',
  JSON.stringify(
    { hop, weights: createHash('sha256').update(weights).digest('hex'), report, trials },
    null,
    2,
  ),
)
console.table(report)
