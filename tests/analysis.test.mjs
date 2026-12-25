// The sound analysis against slow and obvious versions of the same sums.
import assert from 'node:assert/strict'
import test from 'node:test'
import { FeatureBank, WindowFFT } from '../src/features.ts'

const near = (a, b, error) => assert(Math.abs(a - b) <= error, `${a} is not ${b}`)
const noise = (n) => Float32Array.from({ length: n }, (_, i) => ((i * i * 7919) % 2003) / 2003 - 0.5)

test('the transform matches a direct sum and turns back into the windowed wave', () => {
  for (const n of [2048, 4096]) {
    const fft = new WindowFFT(n),
      wave = noise(n)
    const power = fft.transform(wave)
    for (const k of [0, 1, 2, 17, 500, n / 4 - 1, n / 4, n / 4 + 1, n / 2 - 2, n / 2 - 1]) {
      let re = 0,
        im = 0
      for (let i = 0; i < n; i++) {
        const angle = (2 * Math.PI * ((i * k) % n)) / n
        re += ((wave[i] * fft.window(i)) / n) * Math.cos(angle)
        im += ((wave[i] * fft.window(i)) / n) * Math.sin(angle)
      }
      const exact = re * re + im * im
      near(power[k], exact, 1e-6 * exact + 1e-18)
    }
    const back = new Float32Array(n),
      all = new Float32Array(n / 2 + 1).fill(1)
    fft.inverse(all, back, new Float64Array(n / 2), new Float64Array(n / 2))
    back.forEach((v, i) => near(v, wave[i] * fft.window(i), 1e-6))
  }
})

test('the worklet analyzes the latest samples of both channels on every hop', async () => {
  let Processor
  const packets = []
  globalThis.currentTime = 0
  globalThis.AudioWorkletProcessor = class {
    port = { postMessage: (frame) => packets.push(structuredClone(frame)) }
  }
  globalThis.registerProcessor = (_, type) => (Processor = type)
  await import('../src/worklet.js')
  for (const [rate, size, hop] of [
    [44100, 2048, 706],
    [96000, 4096, 1536],
    // A hop longer than the window.
    [352800, 4096, 5645],
  ]) {
    globalThis.sampleRate = rate
    packets.length = 0
    const processor = new Processor(),
      bank = new FeatureBank()
    processor.port.onmessage({ data: { wave: true } })
    const left = noise(rate / 5),
      right = left.map((v, i) => v * Math.sin(i / 300))
    const mix = left.map((v, i) => (v + right[i]) / 2),
      side = left.map((v, i) => (v - right[i]) / 2)
    for (let i = 0; i + 128 <= left.length; i += 128)
      processor.process([[left, right].map((x) => x.subarray(i, i + 128))], [])
    assert.equal(packets.length, Math.floor((128 * Math.floor(left.length / 128)) / hop))
    packets.forEach((packet, j) => {
      const end = (j + 1) * hop
      const latest = (x) => Float32Array.from({ length: size }, (_, i) => x[end - size + i] ?? 0)
      assert.deepEqual(packet.wave, latest(mix))
      bank.updatePCM(packet.wave, rate, hop / rate)
      bank.stereo(latest(side))
      for (const key of ['values', 'magnitude', 'scope', 'side'])
        assert.deepEqual(packet[key], bank[key])
      assert(packet.side.every(Number.isFinite))
    })
    assert(packets.at(-1).side.some((v) => v))
    // Paused, it reports nothing but keeps listening, so the first report
    // afterwards has no gap in its window.
    const sent = packets.length,
      steady = new Float32Array(128).fill(0.5)
    const play = (blocks) => {
      for (let i = 0; i < blocks; i++) processor.process([[steady]], [])
    }
    processor.port.onmessage({ data: { paused: true } })
    play(400)
    assert.equal(packets.length, sent)
    processor.port.onmessage({ data: { paused: false } })
    play(Math.ceil(hop / 128))
    assert.equal(packets.length, sent + 1)
    assert(packets.at(-1).wave.every((v) => v === 0.5))
  }
})
