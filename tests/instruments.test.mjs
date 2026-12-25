import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { FeatureBank } from '../src/features.ts'
import { Instruments } from '../src/instruments.ts'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('the compiled instrument kernel matches its source', () => {
  const hash = createHash('sha256').update(read('../scripts/instruments/convolve.rs')).digest('hex')
  // After an edit to convolve.rs, run npm run kernel.
  assert(read('../src/convolve.generated.ts').includes(hash))
})

test('the wasm and JavaScript instrument kernels agree, with several models alive', () => {
  const wav = readFileSync(new URL('../media/sunroof.wav', import.meta.url))
  const start = wav.indexOf('data') + 8
  const bank = new FeatureBank()
  const pairs = [
    ['../media/instruments.txt', 48],
    ['../media/detail.txt', 96],
  ].map(([path, size]) => [true, false].map((wasm) => new Instruments(read(path), size, wasm)))
  // Without this the fallback could hide a kernel that never starts.
  for (const [wasm, plain] of pairs) assert(wasm.simd && !plain.simd)
  for (let j = 0; j < 120; j++) {
    const pcm = Float32Array.from(
      { length: 2048 },
      (_, i) => wav.readInt16LE(start + 4 * (i + 706 * j)) / 32768,
    )
    bank.updatePCM(pcm, 44100, 0.016)
    for (const [wasm, plain] of pairs) {
      wasm.update(bank.magnitude, 0.016)
      plain.update(bank.magnitude, 0.016)
      for (const key of ['scores', 'masks'])
        wasm[key].forEach((v, i) => assert(Math.abs(v - plain[key][i]) < 0.00001))
    }
  }
  for (const [wasm] of pairs) assert(wasm.scores[1] > 0.1)
})
