// Inspect the long controls on the built-in loop and launcher soundtrack.
import { FeatureBank } from '../src/features.ts'
import { execFileSync } from 'node:child_process'
import { HitGate } from '../src/clocks.ts'
import { writeFileSync, mkdirSync } from 'node:fs'
const files = ['media/sunroof.wav', 'media/first-light.mp3']
const report = []
for (const path of files) {
  const mono = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', '44100', '-'],
    { maxBuffer: 10000000 },
  )
  const pcm = new Float32Array(mono.buffer, mono.byteOffset, mono.length / 4)
  const bank = new FeatureBank()
  const hop = 706
  const gate = new HitGate()
  const bars = []
  const returns = []
  for (let end = hop; end <= pcm.length; end += hop) {
    const v = bank.updatePCM(pcm.subarray(Math.max(0, end - 2048), end), 44100, hop / 44100)
    const time = end / 44100
    const i = Math.floor((time * 122) / 240)
    const bar = (bars[i] ??= { bar: i + 1, drive: 0, build: 0, frames: 0 })
    bar.drive += v[20]
    bar.build += v[21]
    bar.frames++
    if (gate.update(v[22], hop / 44100)) returns.push(+time.toFixed(3))
  }
  for (const bar of bars) {
    bar.drive = +(bar.drive / bar.frames).toFixed(3)
    bar.build = +(bar.build / bar.frames).toFixed(3)
    delete bar.frames
  }
  report.push({ path, bars, returns })
  console.log(path, returns)
  console.table(bars)
}
mkdirSync('build', { recursive: true })
writeFileSync('build/Phrases.json', JSON.stringify(report, null, 2))
