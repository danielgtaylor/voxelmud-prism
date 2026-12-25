import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, keywords, starterEffect } from '../src/guide.ts'
import { catalog, isSoft, isSource, name as toolName } from '../src/rack.ts'
import { studies } from '../src/presets.ts'
import {
  BOUNCE,
  DRIVE,
  FLIGHT,
  BUILD,
  RETURN,
  sources,
  setMask,
  usesParts,
  block,
  blocks,
  controls,
  decode,
  encode,
  fixedCubeControl,
  fresh,
  hiddenControl,
  invitation,
  titledCode,
  layer,
  link,
  lfoID,
  oscillator,
  passes,
  removeLFO,
  scenePasses,
  specialKey,
} from '../src/rack.ts'
import { Particles, capacity } from '../src/particles.ts'
import { FlightPath } from '../src/flight.ts'
import { Watercolor } from '../src/watercolor.ts'
import { WaveRows } from '../src/rows.ts'
import { StemBank } from '../src/stems.ts'
import { Instruments } from '../src/instruments.ts'
import { bendTrack, ringCount } from '../src/track.ts'
import { BeatClock } from '../src/clocks.ts'
import { Shockwaves } from '../src/shockwave.ts'
import { FeatureBank } from '../src/features.ts'
import { Modulator } from '../src/modulation.ts'
import { sliderSources } from '../src/sliderSources.ts'
import { sliderRanges } from '../vmkit/web/linkedSlider.ts'
import { FrameBudget, FramePacer, frameLoop } from '../src/timing.ts'

test('recording keeps a steady grid through jitter and never bunches up after a stall', () => {
  const step = 1000 / 30
  for (const hz of [30, 60, 120]) {
    const pacer = new FramePacer()
    const taken = []
    for (let i = 1; i <= hz * 4; i++) {
      const t = (i * 1000) / hz + 2.5 * Math.sin(i * 2.4)
      if (pacer.ready(t, step)) taken.push(t)
    }
    assert(Math.abs(taken.length - 120) <= 1, hz + ' Hz')
    for (let i = 1; i < taken.length; i++)
      assert(Math.abs(taken[i] - taken[i - 1] - step) < 6, hz + ' Hz gap')
  }
  const pacer = new FramePacer()
  const taken = []
  for (let i = 1; i < 240; i++) {
    const t = (i * 1000) / 120
    if (t > 500 && t < 905) continue
    if (pacer.ready(t, step)) taken.push(t)
  }
  const gaps = taken.slice(1).map((t, i) => t - taken[i])
  assert.equal(gaps.filter(g => g > 60).length, 1)
  assert(gaps.every(g => g >= step / 2 - 6))
  assert(gaps.filter(g => g < step - 6).length <= 1)
})

test('Calm softens a fast square wave on Invert but keeps slow links and sliders', () => {
  const invert = block(15, 0, [50])
  const s = fresh([layer(block(0), [invert])])
  Object.assign(s.lfos[0], { shape: 3, free: true, rate: 0, depth: 100, smooth: 0 })
  Object.assign(invert.routes[0], link(lfoID(0), 100, 0, 0))
  // A quarter-second cycle, sped up to 8 Hz or slowed to one in 8 seconds.
  const swing = (calm, speed) => {
    const mod = new Modulator(), values = []
    for (let i = 0; i < 1440; i++) {
      const knobs = mod.update(s, new Float32Array(23), 1 / 60, 0, [0, 0, 0], calm, undefined, false, (i / 60) * speed)
      if (i >= 480) values.push(knobs.get(invert.routes[0]))
    }
    return Math.max(...values) - Math.min(...values)
  }
  assert.equal(swing(false, 2), 1)
  assert(swing(true, 2) < 0.1)
  assert(swing(true, 1 / 32) > 0.45)
  const mod = new Modulator()
  const read = () => mod.update(s, new Float32Array(23), 1 / 60, 0, [0, 0, 0], true).get(invert.routes[0])
  const before = read()
  invert.routes[0].base = 20
  assert(before - read() > 0.25, 'a dragged slider answers at once')
})

test('a new scene can join the beat of music that is already playing', () => {
  const clock = new BeatClock()
  clock.reset(120, 6.5)
  clock.update(1)
  assert.equal(clock.beats, 8.5)
  assert.equal(clock.seconds, 1)
  clock.reset(120)
  assert.equal(clock.beats, 0)
})

test('only Aurora and Mist are drawn small and enlarged', () => {
  const soft = catalog.flatMap((d, id) => d.variants.filter((_, mode) => isSoft({ id, mode })))
  assert.deepEqual(soft, ['Aurora', 'Mist'])
})

test('every preset has a unique, editable and shareable rack', () => {
  assert.deepEqual(decode(encode(fresh([]))), fresh([]))
  const previews = JSON.parse(readFileSync(new URL('../media/previews.json', import.meta.url)))
  const seen = new Set()
  for (const { name, scene } of studies) {
    const code = encode(scene)
    assert(previews[code]?.startsWith('data:image/webp;base64,'), name + ' needs node scripts/previews.mjs')
    assert(!seen.has(code), name)
    seen.add(code)
    assert.deepEqual(decode(code), scene, name)
    for (const b of blocks(scene)) {
      assert.equal(b.routes.length, controls(b).labels.length, name)
      assert(describe(b), toolName(b))
      assert(keywords(scene).includes(toolName(b).toLowerCase()), name)
    }
  }
  assert.equal(Object.keys(previews).length, seen.size)
})

test('factory gestures move visible controls on both axes and leave hands-off modulation alone', () => {
  const signals = new Float32Array(23).fill(0.2)
  const read = (scene, point) => {
    const knobs = new Modulator().update(scene, signals, 0.2, 1, point, false)
    return blocks(scene).flatMap(b => b.routes.map(r => knobs.get(r)))
  }
  for (const { name, scene } of studies) {
    assert.equal(scene.loop, '', name)
    const without = structuredClone(scene)
    for (const b of blocks(without))
      b.routes.forEach((r, i) => {
        for (const input of [r, r.secondary]) {
          if (input.band < 28 || input.band > 30) continue
          assert(b.on && !fixedCubeControl(b, i) && !hiddenControl(b, i), name)
          Object.assign(input, link())
        }
      })
    const rest = read(scene, [1, -1, 0])
    assert.deepEqual(rest, read(without, [0, 0, 0]), name)
    // At bottom left both axes are zero, isolating the contact link.
    const down = read(scene, [-1.6, 1, 1])
    const moves = values => values.some((v, i) => Math.abs(v - down[i]) > 0.05)
    assert(moves(rest), name + ' · Touch')
    assert(moves(read(scene, [1.6, 1, 1])), name + ' · Touch X')
    assert(moves(read(scene, [-1.6, -1, 1])), name + ' · Touch Y')
  }
})

test('the frame loop rests when nothing changes, joins requests and survives a failed frame', () => {
  let queue = [],
    drawn = 0,
    wanted = true,
    fail = false
  globalThis.requestAnimationFrame = (f) => queue.push(f)
  const step = () => queue.splice(0).forEach((f) => f(0))
  const request = frameLoop(() => {
    drawn++
    if (fail) throw Error('lost')
  }, () => wanted)
  request()
  request()
  assert.equal(queue.length, 1)
  for (let i = 0; i < 5; i++) step()
  assert.equal(drawn, 5)
  fail = true
  assert.throws(step, /lost/)
  assert.equal(queue.length, 1)
  fail = wanted = false
  step()
  assert.equal(queue.length, 0)
  request()
  step()
  assert.equal(drawn, 8)
  assert.equal(queue.length, 0)
  delete globalThis.requestAnimationFrame
})

test('frame budget respects display caps, sheds GPU load and recovers when capped', () => {
  const rates = [
    [30, 30, 30],
    [60, 60, 30],
    [75, 75, 25],
    [90, 90, 30],
    [120, 60, 30],
    [144, 72, 28.8],
  ]
  for (const [hz, normal, saving] of rates) {
    for (const saver of [false, true]) {
      const b = new FrameBudget()
      let last = 0
      for (let i = 0; i < 5 * hz; i++) {
        const t = Math.round((i * 1000) / hz)
        if (!b.ready(t, saver)) continue
        if (i > hz) assert(Math.abs(t - last - 1000 / (saver ? saving : normal)) <= 1, hz + ' Hz')
        last = t
      }
      assert(last > 4900)
    }
  }
  const b = new FrameBudget()
  let now = 0
  function run(deltas, cost, seconds, type = 'GPU', saver = false) {
    const stop = now + 1000 * seconds
    for (let i = 0; now < stop; i++) {
      const dt = deltas[i % deltas.length]
      now += dt
      b.ready(now, saver)
      b.observe(dt)
      b.sample(now)?.(cost, type)
    }
  }
  run([33.33], 20, 7)
  assert.equal(b.quality, 1)
  run([18.18], 18, 2.2)
  assert.equal(b.quality, 0.84)
  run([16.67, 33.33], 19, 5)
  assert(b.quality < 1)
  run([50], 24, 9, 'Queue')
  assert.equal(b.quality, 0.52)
  run([22.2], 5, 10)
  run([33.33], 5, 10, 'GPU', true)
  assert.equal(b.quality, 0.52)
  run([33.33], 5, 42)
  assert.equal(b.quality, 1)
  b.lowMemory()
  run([16.67], 5, 50)
  assert.equal(b.quality, 0.84)
  run([333], 300, 10)
  assert.equal(b.quality, 0.52)
})

test('effect previews preserve masks, routes and centers without mutating the source', () => {
  for (let id = 0; id < catalog.length; id++) {
    if (isSource(id)) continue
    const fx = starterEffect(id)
    assert(
      fx.routes.some((r) => r.band && r.depth),
      toolName(fx),
    )
    assert(describe(fx))
    assert.deepEqual(decode(encode(fresh([layer(block(0), [fx])]))).layers[0].fx[0], fx)
  }
  const a = starterEffect(4)
  setMask(a, 7)
  a.paint[3] = 215
  a.routes.at(-1).base = 28
  for (const x of [50, 73]) {
    a.routes[3].base = x
    const b = starterEffect(5, a)
    assert.equal(b.routes[3].base, x)
    assert.deepEqual(b.paint, a.paint)
    assert.equal(b.routes.at(-1).base, 28)
    const s = fresh([layer(block(0), [a, b])])
    assert.deepEqual(decode(encode(s)), s)
    b.paint[3] = 0
    assert.equal(a.paint[3], 215)
  }
  assert.deepEqual(starterEffect(26, starterEffect(9)).routes[0], starterEffect(9).routes[0])
})

test('switching masks keeps drawings and links with their own controls, sharing only the active mask', () => {
  const fx = block(5)
  const s = fresh([layer(block(0), [fx])])
  const plain = encode(s)
  setMask(fx, 5)
  const radius = fx.routes.at(-4)
  radius.base = 64
  Object.assign(radius, link(BOUNCE, 35))
  radius.secondary = link(lfoID(1), 24)
  setMask(fx, 7)
  assert.equal(fx.routes.at(-4).band, 0)
  Object.assign(fx.routes.at(-4), link(lfoID(0)))
  fx.paint[3] = 215
  setMask(fx, 0)
  assert.equal(encode(s), plain)
  removeLFO(s, 0)
  setMask(fx, 6)
  assert.equal(fx.routes.at(-4).base, 64)
  assert.equal(fx.routes.at(-4).band, BOUNCE)
  assert.equal(fx.routes.at(-4).secondary.band, lfoID(0))
  assert.equal(fx.paint, undefined)
  const shared = decode(encode(s)).layers[0].fx[0]
  setMask(shared, 7)
  assert.equal(shared.paint[3], 0)
  setMask(fx, 8)
  assert.equal(fx.routes.at(-4).band, 0)
  assert.equal(fx.paint[3], 215)
  setMask(fx, 7)
  assert.equal(decode(encode(s)).layers[0].fx[0].paint[3], 215)
})

test('opt-in titles travel as plain text and leave the old scene and timer readable', () => {
  const scene = fresh()
  const code = encode(scene)
  const title = 'Prism 🌈 · #5 <b>"火"</b>'
  const now = 1800000000000
  const start = now + 120000
  const named = titledCode(code, title) + '!' + start
  assert.equal(titledCode(code), code)
  assert.equal(titledCode(code, '\u202e\n'), code)
  assert.equal(titledCode(code, 'A'.repeat(49)), code)
  assert.match(named, /^t1~[A-Za-z0-9_-]+#m6~/)
  assert.equal(named.split('#').at(-1), code + '!' + start)
  for (const text of [named, 'https://example.org/#' + named, named.replace('#', '%23')]) {
    assert.deepEqual(invitation(text, now), { scene, title, start })
  }
  assert.equal(invitation(named, start + 12000).start, start)
  assert.equal(invitation(named, start + 601000).start, 0)
  assert.equal(invitation(named, start - 601000).start, 0)
  for (const bad of ['_', '__', 'YWJj'.repeat(60)]) {
    assert.deepEqual(invitation('t1~' + bad + '#' + code), { scene, start: 0 })
  }
})

test('maximum stack fits an invite and rejects malformed or over-budget edits', () => {
  const scene = fresh(
    Array.from({ length: 4 }, (_, i) =>
      layer(block(2, 10), [block(i % 2 ? 12 : 30), ...Array.from({ length: 5 }, () => block(28, 5))]),
    ),
  )
  scene.lfos = Array.from({ length: 8 }, (_, i) => oscillator(i))
  scene.loop = 'aB'.repeat(96)
  for (const b of blocks(scene))
    for (const r of b.routes) {
      Object.assign(r, link(lfoID(7), 100))
      r.secondary = link(BOUNCE, -99)
    }
  for (const effect of blocks(scene).filter((b) => b.id >= 3)) {
    setMask(effect, 7)
    effect.paint[95] = 193
    for (const r of effect.routes.slice(-4)) {
      Object.assign(r, link(lfoID(7), 100))
      r.secondary = link(RETURN, -99)
    }
  }
  const code = encode(scene)
  const when = Date.now() + 5000
  const maxTitle = '音'.repeat(48)
  const titled = titledCode(code, maxTitle)
  assert(titled.length <= 10460)
  assert.deepEqual(invitation(titled), { scene, title: maxTitle, start: 0 })
  assert.deepEqual(invitation('#' + code + '!' + when), { scene, start: when })
  assert.deepEqual(invitation('#' + code + '!f!' + when), { scene, start: when })
  assert.equal(invitation(code + '!f!f'), null)
  assert.equal(invitation(code + '!mic'), null)
  for (const bad of [
    code.slice(0, -1),
    code + 'x',
    encode(fresh([], [block(12)])),
    encode(fresh(Array.from({ length: 5 }, () => layer(block(0))))),
    encode(fresh([layer(block(12))])),
    encode(fresh(undefined, [block(0)])),
  ])
    assert.equal(decode(bad), null)
  removeLFO(scene, 0)
  assert.equal(decode(encode(scene)).layers[0].source.routes[1].band, lfoID(6))
  scene.layers[0].fx[1] = block(30)
  assert.equal(decode(encode(scene)), null)
})

test('claps advance the drawing and Stepper once per attack even if the display stalls', () => {
  const pen = block(2, 11)
  pen.motion = 2
  const scene = fresh([layer(pen)])
  Object.assign(scene.lfos[0], { shape: 5, trigger: BOUNCE })
  Object.assign(scene.lfos[1], { shape: 4, trigger: BOUNCE, smooth: 0 })
  assert.equal(decode(encode(scene)).lfos[1].trigger, BOUNCE)
  const raw = new Float32Array(20),
    mod = new Modulator()
  for (let i = 0; i < 5; i++) {
    if (i === 4) mod.response = 0
    for (let j = 0; j < 24; j++) {
      raw[6] = +(j < 9)
      mod.analyze(scene, raw, 0.016)
    }
  }
  const knobs = mod.update(scene, raw, 1 / 60, 0, [0, 0, 0], false, undefined, true)
  assert.equal(knobs.steps.get(pen), 4)
  assert.equal(mod.cycles[0], 4 / 8)
  const held = mod.osc[1]
  mod.response = 1
  const read = () => {
    mod.update(scene, raw, 1 / 60, 99, [0, 0, 0], false, undefined, true)
    return mod.osc[1]
  }
  assert.equal(read(), held)
  const draws = new Set([held])
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 24; j++) {
      raw[6] = +(j < 9)
      mod.analyze(scene, raw, 0.016)
    }
    draws.add(read())
  }
  assert.equal(draws.size, 9)
})

test('a short clip of Sunroof moves an accent control in every scene', () => {
  const wav = readFileSync(new URL('../media/sunroof.wav', import.meta.url))
  const offset = wav.indexOf('data') + 8
  const pcm = Float32Array.from(
    { length: 44100 * 2 },
    (_, i) => (wav.readInt16LE(offset + i * 4) + wav.readInt16LE(offset + i * 4 + 2)) / 65536,
  )
  const bank = new FeatureBank(),
    frames = []
  for (let end = 706; end < pcm.length; end += 706)
    frames.push(bank.updatePCM(pcm.subarray(Math.max(0, end - 2048), end), 44100, 706 / 44100).slice())
  for (const { name, scene } of studies) {
    const m = new Modulator()
    const accents = blocks(scene)
      .flatMap((b) => b.routes)
      .filter((r) => r.band === BOUNCE)
    const values = frames
      .map((f, i) => {
        const knobs = m.update(
          scene,
          f,
          706 / 44100,
          (((i * 706) / 44100) * scene.bpm) / 60,
          [0, 0, 0],
          false,
        )
        return accents.map((r) => knobs.get(r))
      })
      .slice(24)
    assert(
      accents.some((_, i) => {
        const v = values.map((frame) => frame[i]).sort((a, b) => a - b)
        return v.at(-10) - v[9] > 0.12
      }),
      name,
    )
  }
})

test('a live rhythm changes beat speed smoothly while a free LFO keeps time', () => {
  const clock = new BeatClock(),
    bank = new FeatureBank(),
    s = fresh(),
    mod = new Modulator()
  Object.assign(s.lfos[1], { free: true, rate: 3 })
  const pcm = Float32Array.from({ length: 48000 * 6 }, (_, j) => {
    const t = (j / 48000) % 0.625
    return 0.6 * Math.exp(-24 * t) * Math.sin(2 * Math.PI * 110 * t)
  })
  for (let end = 768; end <= pcm.length; end += 768) {
    bank.updatePCM(pcm.subarray(Math.max(0, end - 2048), end), 48000, 0.016)
    const before = clock.beats
    clock.update(end / 48000, bank)
    assert(clock.beats > before && clock.beats - before < 0.05)
  }
  assert(clock.locked && Math.abs(clock.bpm - 96) < 0.2)
  assert(Math.abs((clock.beats % 1) - bank.phase) < 0.03)
  mod.update(
    s,
    bank.values,
    0.016,
    clock.beats,
    [0, 0, 0],
    false,
    undefined,
    false,
    clock.seconds,
    clock.bpm,
  )
  assert.equal(mod.cycles[1], 3)
  const tempo = clock.bpm
  clock.update(7)
  assert.equal(clock.bpm, tempo)
})

test('a stack of harmonics, a triad and hiss drive different controls', () => {
  const bank = new FeatureBank()
  let seed = 42
  for (const [id, notes] of [
    [12, [180, 360, 540, 720, 900]],
    [18, [440, 554.37, 659.25]],
    [13, []],
  ]) {
    bank.reset()
    const wave = Float32Array.from({ length: 2048 }, (_, j) =>
      notes.length
        ? notes.reduce((v, f) => v + 0.12 * Math.sin((2 * Math.PI * f * j) / 48000), 0)
        : ((seed = Math.imul(seed, 48271) >>> 0) / 2147483648 - 1) * 0.2,
    )
    for (let i = 0; i < 24; i++) bank.updatePCM(wave, 48000, 0.016)
    for (const k of [12, 13, 18]) assert(k === id ? bank.values[k] > 0.75 : bank.values[k] < 0.25)
  }
  // Moving the window across a single saw bass should not turn its harmonics into a chord or hiss.
  bank.reset()
  for (let n = 0; n < 24; n++) {
    const wave = Float32Array.from(
      { length: 2048 },
      (_, i) => 0.27 * (2 * (((70 * (i + 768 * n)) / 48000) % 1) - 1),
    )
    bank.updatePCM(wave, 48000, 0.016)
  }
  assert(bank.values[13] < 0.15 && bank.values[18] < 0.15)
})

test('each shockwave keeps its own launch position and radius', () => {
  const waves = new Shockwaves()
  waves.step(0.02, 1, 0.5, 0, 1, 5, 0.4)
  waves.step(0.2, 1, 0.5, 0.6, 0, 5, 0.1)
  assert.equal(waves.count, 1)
  waves.step(0.02, 1, 0.5, 0.6, 0, 5, 0.1, true)
  assert.equal(waves.count, 2)
  assert.equal(waves.fronts[5], 1)
  assert.equal(waves.start[1], Math.fround(0.4))
  // Ignore a new hit during manual preview, then wait for a fresh attack.
  for (const level of [0, 1]) waves.step(0.2, level, 0.5, 0, 0, 5, 0, false, true)
  waves.step(0.2, 1, 0.5, 0, 0, 5)
  assert.equal(waves.count, 2)
  for (const level of [0, 1]) waves.step(0.2, level, 0.5, 0, 0, 5)
  assert.equal(waves.count, 3)
})

test('instrument activity survives worklet snapshots, links and shares and clears on silence', () => {
  const model = new Instruments(
    readFileSync(new URL('../media/instruments.txt', import.meta.url), 'utf8'),
  )
  const input = new FeatureBank(),
    output = new FeatureBank()
  const wav = readFileSync(new URL('../media/sunroof.wav', import.meta.url))
  const start = wav.indexOf('data') + 8
  for (let j = 0; j < 40; j++) {
    const pcm = Float32Array.from(
      { length: 2048 },
      (_, i) => wav.readInt16LE(start + 4 * (i + 706 * j)) / 32768,
    )
    input.updatePCM(pcm, 44100, 0.016)
    output.receive(input)
    model.update(output.magnitude, 0.016)
  }
  assert(model.scores.every((v) => v >= 0 && v <= 1) && model.scores[1] > 0.5)
  const scene = fresh(undefined, [block(7, 4)])
  scene.master[0].routes.slice(0, 4).forEach((r, i) => Object.assign(r, link(33 + i, 40), { base: 0 }))
  const restored = decode(encode(scene))
  const mod = new Modulator()
  const args = [
    restored,
    output.values,
    0.016,
    0,
    [0, 0, 0],
    false,
    undefined,
    true,
    0,
    122,
    model.scores,
  ]
  const speed = restored.master[0].routes[1]
  assert(mod.update(...args).get(speed) > 0)
  mod.response = 0
  assert.equal(mod.update(...args).get(speed), 0)
  output.reset()
  assert(model.update(output.magnitude, 0.016).every((v) => v === 0))
})

test('tight turns keep rings evenly spaced and fixed when the camera crosses a ring', () => {
  const before = new Float32Array(456)
  const after = new Float32Array(456)
  bendTrack(before, 2.999, 8, 1, 1)
  bendTrack(after, 3.001, 8, 1, 1)
  const vector = (f, i) => [100, 164, 308].map((base) => f[base + i] - f[base + i - 1])
  for (let i = 2; i < ringCount; i++) {
    const step = vector(before, i)
    const previous = vector(before, i - 1)
    const shifted = vector(after, i - 1)
    assert(Math.abs(Math.hypot(...step) - 0.3) < 0.00001)
    assert(Math.hypot(...step.map((v, k) => v - previous[k])) < 0.7 * 0.3 ** 2)
    assert(step.every((v, k) => Math.abs(v - shifted[k]) < 0.00001))
  }
})

test('parts reconstruct the mix across changing hops and can drive a Stepper without a level link', () => {
  const model = new Instruments(readFileSync(new URL('../media/detail.txt', import.meta.url), 'utf8'), 96)
  const bank = new FeatureBank()
  const signal = Float32Array.from(
    { length: 23000 },
    (_, i) => 0.23 * Math.sin(i * 0.026) + 0.13 * Math.sin(i * 0.15),
  )
  const stems = new StemBank(48000)
  let pos = 0,
    maxError = 0
  for (let j = 0; j < 20; j++) {
    const hop = [896, 1024, 768][j % 3],
      dt = hop / 48000
    pos += hop
    const input = signal.subarray(pos, pos + 2048)
    bank.updatePCM(input, 48000, dt)
    model.update(bank.magnitude, dt, input, 48000)
    assert.equal(stems.update(input, model.masks, dt), hop)
    for (let i = 0; j >= 4 && i < hop; i++) {
      const sum = stems.pcm.reduce((x, s) => x + s[i], 0)
      maxError = Math.max(maxError, Math.abs(sum - signal[pos - hop + i]))
    }
  }
  assert(maxError < 0.00001, maxError)
  assert.equal(model.spectra.length, 5)
  assert.equal(model.scores.length, 15)
  assert(model.spectra.every((s) => s.some((v) => v > 0)))
  assert(model.scope.traces.some((s) => s.some((v) => v !== 0)))
  const sample = signal.subarray(pos, pos + 2048)
  // Feed a known mask to test selection independently of classification.
  model.masks.fill(0)
  model.masks.fill(1, 112, 168)
  model.scope.draw(sample, model.masks, new Float32Array([0, 0, 1, 0]), model.peak, 4)
  assert(model.scope.traces.every((s, i) => i === 2 || s.every((v) => v === 0)))
  assert(model.scope.traces[2].some((v) => v !== 0))
  model.reset()
  assert(model.scope.traces.every((s) => s.every((v) => v === 0)))
  const s = fresh([layer(block(2, 10))])
  Object.assign(s.layers[0].source, { feed: 13, motion: 2, trigger: 46 })
  Object.assign(s.lfos[0], { shape: 5, trigger: 38, every: 1, threshold: 40 })
  assert.deepEqual(decode(encode(s)), s)
  const mod = new Modulator()
  const hit = new Float32Array(15)
  for (let j = 0; j < 40; j++) {
    hit[9] = j === 15 ? 1 : 0
    hit[6] = j === 24 ? 1 : 0
    mod.analyze(s, new Float32Array(20), 0.016, hit)
  }
  assert.equal(mod.knobs.steps.get(s.layers[0].source), 1)
})

test('terrain and type keep successive traces and clear the history when the input changes', () => {
  const buffer = new WaveRows()
  const mono = new Float32Array(128).fill(-1)
  const bins = new Float32Array(64).fill(1)
  const side = new Float32Array(128)
  const step = (amount, feed = 0) => buffer.advance(bins, mono, side, feed, feed, amount, 0, false)
  assert.equal(step(0.5), 0.5)
  assert.equal(buffer.samples[0], 1)
  mono.fill(1)
  assert.equal(step(0.5), 0)
  assert.equal(buffer.samples[0], 255)
  assert.equal(buffer.samples[128], 1)
  step(1, 1)
  assert.equal(buffer.samples[0], 255)
  assert(buffer.samples.subarray(128).every((v) => v === 128))
})

test('a burst keeps the same flight across frame rates and cannot replay a stale hit', () => {
  const scope = new Float32Array(128),
    bins = new Float32Array(64)
  const knobs = Float32Array.of(0.5, 0.61, 0, 0.85, 0.3, 0, 1, 0.5, 0.5, 0.5, 0.64, 0.55)
  for (const mode of [12, 13, 14, 15]) {
    const fly = (fps) => {
      const cloud = new Particles(31)
      const step = (events) => cloud.advance(mode, knobs, 1 / fps, events, scope, bins, 1.5, 1, [0, 0, 0])
      cloud.sync(7)
      for (let n = 0; n < fps / 10; n++) step(7)
      assert.equal(cloud.count, 0)
      for (let n = 0; n < fps; n++) step(8)
      assert(cloud.count > 150 && cloud.count <= capacity)
      assert(cloud.data.every(Number.isFinite))
      const end = cloud.data.slice()
      for (let n = 0; n < fps * 4; n++) step(8)
      assert.equal(cloud.count, 0)
      return end
    }
    assert.deepEqual(fly(30), fly(120))
  }
})

test('a lull arms one Return, while Drive and Build stay separate from LFOs and instruments', () => {
  const bank = new FeatureBank()
  const s = fresh(),
    mod = new Modulator()
  assert.deepEqual(sources.slice(DRIVE), ['Drive', 'Build', 'Return'])
  Object.assign(s.layers[0].source.routes[0], link(BUILD, 38))
  assert(!usesParts(s.layers[0].source))
  s.lfos[0].trigger = RETURN
  s.lfos[0].shape = 5
  const wave = Float32Array.from({ length: 2048 }, (_, j) => 0.18 * Math.sin(j * 0.031))
  const quiet = new Float32Array(2048)
  const run = (input, times) => {
    for (let j = 0; j < times; j++) {
      const signal = bank.updatePCM(input, 44100, 0.016)
      mod.analyze(s, signal, 0.016)
      mod.update(s, signal, 0.016, 0, [0, 0, 0], false, undefined, true)
    }
  }
  run(wave, 260)
  assert(mod.inputs[DRIVE] > 0.9)
  assert.equal(mod.cycles[0], 0)
  run(quiet, 250)
  assert(mod.inputs[DRIVE] < 0.08)
  run(wave, 4)
  assert(mod.inputs[RETURN] > 0.5)
  run(wave, 90)
  assert(mod.inputs[BUILD] > 0.25)
  assert.equal(mod.cycles[0], 0.125)
  assert.equal(mod.inputs[lfoID(0)], mod.osc[0] * 0.75)
  assert.equal(mod.inputs[lfoID(2)], 0)
  bank.reset()
  assert(bank.values.every((v) => v === 0))
})

test('one watercolor brush keeps a shade per stroke, tips both ways and stops dripping', () => {
  const brush = new Watercolor()
  const f = new Float32Array(512)
  f[7] = 38 // seed
  f[24] = 0.5 // neutral vertical tilt
  f[25] = 0.9 // drip
  f[29] = 0.92 // drums only
  f[39] = 0.8 // speed
  f[440] = 1 // horizontal tilt
  f[446] = 0.6 // drying
  const shades = new Set()
  for (let i = 0; i < 90; i++) {
    const shade = brush.update(f, 1 / 60, false)[1]
    assert(Math.abs(shade) <= 0.036)
    if (f[328] === 0) shades.add(shade)
    assert(shades.has(shade))
    for (let j = 0; j < 5; j++) assert.equal(f[318 + j * 12] > 0, j === 1)
  }
  assert(shades.size >= 3)
  assert(f[65] > 0 && f[65] <= 8)
  assert(f[68] > 0.9 && f[69] === 0)
  f[29] = f[440] = 0
  for (let i = 0; i < 120; i++) brush.update(f, 1 / 30, false)
  assert(f[68] < -0.9)
  assert.equal(f[330], 0)
  assert.equal(f[65], 0)
})

test('fixed cubes pause geometry links and keep speed and lighting reactive', () => {
  const cubes = block(FLIGHT)
  const s = fresh([layer(cubes)])
  const raw = new Float32Array(20).fill(1)
  const mod = new Modulator()
  for (const i of [1, 2, 3, 4, 9, 10, 11, 12, 14]) Object.assign(cubes.routes[i], link(4, 20, 0, 0))
  const value = (i) => mod.knobs.get(cubes.routes[i])
  const base = (i) => cubes.routes[i].base / 100
  cubes.motion = 1
  assert.deepEqual(decode(encode(s)), s)
  mod.update(s, raw, 1 / 60, 0, [0, 0, 0], false)
  for (const i of [2, 3, 4, 9, 10, 11, 12]) assert.equal(value(i), base(i))
  assert(value(1) > base(1) && value(14) > base(14))
  cubes.motion = 0
  mod.update(s, raw, 1 / 60, 0, [0, 0, 0], false)
  assert(value(2) > base(2))
})

test('flight keeps the path and its sound continuous as the station buffer wraps', () => {
  const path = new FlightPath()
  const f = new Float32Array(512)
  f[24] = f[446] = f[447] = 1
  f[436] = f[445] = 0.5
  f[7] = 73
  f.fill(0.75, 100, 164)
  path.advance(f, 4095.99999)
  const before = f.slice()
  f.fill(0, 100, 164)
  path.advance(f, 4096)
  assert.deepEqual(f.slice(308, 432), before.slice(312, 436))
  assert.equal(f[430], 0.75)
  assert.equal(f[434], 0)
  for (const i of [60, 61, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74])
    assert(Math.abs(f[i] - before[i]) < 0.001)
  for (const i of [64, 68, 72]) assert(Math.abs(Math.hypot(...f.slice(i, i + 3)) - 1) < 0.00001)
  assert(f[74] > 0)

  // Even a corner drag can only move the eye, never the path or its audio.
  const home = f.slice()
  path.advance(f, 4096, 1.6, -1)
  const offset = Math.hypot(f[60] - home[60], f[61] - home[61])
  assert(offset > 0.5 && offset < 0.73)
  assert.deepEqual(f.slice(62), home.slice(62))
  path.advance(f, 4096)
  assert.deepEqual(f, home)
})

test('the rack maps opposing links in slot order, regardless of visual order', () => {
  const route = { ...link(BOUNCE, 21), base: 53, secondary: link(18, -35) }
  const links = sliderSources(route)
  assert.equal(links[0].label, sources[BOUNCE])
  assert.equal(links[1].label, sources[18])
  assert.deepEqual(links.map(s => s.slot), [0, 1])
  assert.equal(sliderRanges(links).reverse, true)
  assert.equal(links[0].link, route)
  assert.equal(links[1].link, route.secondary)
})

test('a link in the B slot alone still opens and edits the secondary route', () => {
  const route = { ...link(), base: 50, secondary: link(18, 23) }
  const [source] = sliderSources(route)
  assert.equal(source.slot, 1)
  source.link.depth = 42
  assert.equal(route.secondary.depth, 42)
  assert.equal(route.depth, 35)
  route.secondary.band = 0
  assert.deepEqual(sliderSources(route), [])
})

test('LFO travel is bipolar and an audio source moves in one direction', () => {
  const route = { ...link(lfoID(0), -25), base: 90, secondary: link(BOUNCE, 50) }
  const links = sliderSources(route)
  assert.deepEqual(links.map(s => s.bipolar), [true, false])
  assert.equal(sliderRanges(links).stacked, true)
  assert.deepEqual(sliderRanges(links).bands, [[[-25, 25]], [[0, 50]]])
})

test('a scene knows every shader pass it can need before it is drawn', () => {
  const names = (s) => [...scenePasses(s)].sort().join(' ')
  const bloom = structuredClone(studies.find((s) => s.name === 'Hyperbloom').scene)
  assert.equal(names(bloom), 'blur composite effect fiber generate passage present reduce')
  const sky = structuredClone(studies.find((s) => s.name === 'Midnight sun').scene)
  assert.ok(scenePasses(sky).has('enlarge'))
  for (const b of blocks(bloom)) b.on = false
  assert.equal(names(bloom), 'composite present')
  const used = new Set()
  catalog.forEach((spec, id) =>
    spec.variants.forEach((_, mode) => {
      const s = fresh()
      const b = Object.assign(block(id), { mode, on: true })
      if (isSource(id)) s.layers = [{ ...layer(id), source: b, fx: [] }]
      else s.master = [b]
      for (const pass of scenePasses(s)) used.add(pass)
    }),
  )
  const shaders = ['stage', 'fields', 'flight'].map((f) =>
    readFileSync(new URL('../src/' + f + '.wgsl', import.meta.url), 'utf8'),
  )
  const entries = [...shaders.join('\n').matchAll(/@(?:fragment|compute @workgroup_size\(8,8\))\s*fn (\w+)/g)]
  assert.deepEqual([...used].sort(), entries.map((m) => m[1]).sort())
  assert.deepEqual([...used].sort(), [...passes].sort())
})

test('each effect and each mode of a source gets a pipeline of its own', () => {
  const kinds = new Map()
  catalog.forEach((spec, id) => {
    for (let mode = 0; mode < Math.max(1, spec.variants.length); mode++) {
      const kind = isSource(id) ? id + '.' + mode : 'effect ' + id
      const key = specialKey(id, mode)
      assert.equal(kinds.get(key) ?? kind, kind)
      kinds.set(key, kind)
    }
  })
  assert.equal(new Set(kinds.values()).size, kinds.size)
  // Without these the browser refuses the pipelines, and only the speed is lost.
  const stage = readFileSync(new URL('../src/stage.wgsl', import.meta.url), 'utf8')
  for (const name of ['onlyId', 'onlyMode']) assert.ok(stage.includes('override ' + name + ':i32=-1;'))
})
