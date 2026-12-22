// Render the preview soundtrack from the neighboring Rift checkout.
// Only the launcher reel and analysis tools use this track.
import { preset, presets } from '../../synth2/src/model.ts'
import { renderLoop } from '../../synth2/src/export.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const rate = 44100
const song = preset(presets.findIndex((s) => s.name === 'First Light'))
song.bpm = 122
const bars = song.patterns
const plain = structuredClone(bars)
const roll = structuredClone(bars)
const finale = structuredClone(bars)
for (let j = 0; j < 4; j++) {
  for (let i = 0; i < 16; i++) {
    for (const n of [1, 2, 3, 4, 5]) plain[j][n][i] = null
    // Let the bass fall away, then build a snare roll from eighths
    // into sixteenths. Leave a breath before the return of the kick.
    if (j < 3) for (const n of [1, 2, 3, 5]) roll[j][n][i] = null
    if (j < 2) roll[j][4][i] = null
    if (j >= 2) {
      roll[j][2][i] = null
      roll[j][3][i] =
        (j === 2 && i % 2) || (i > 13 && j === 3)
          ? null
          : { ...bars[0][3][4], velocity: 0.23 + 0.023 * (16 * (j - 2) + i) }
      if (j === 3 && i >= 12) for (const n of [0, 1, 4, 5]) roll[j][n][i] = null
    }
    if (j === 1) {
      finale[j][2][i] = bars[0][2][i]
      finale[j][5][i] = bars[0][5][i]
    }
    if (finale[j][0][i])
      finale[j][0][i].notes = finale[j][0][i].notes.map((note, k) => (k === 0 ? note + 12 : note))
  }
}
function mix(patterns, levels) {
  const copy = structuredClone(song)
  copy.patterns = patterns
  copy.tracks.forEach((t, i) => (t.volume *= levels[i] ?? 1))
  return new Uint8Array(renderLoop(copy, [], rate))
}
const full = mix(bars, [])
const pulse = mix(bars, [0.13, 0.91, 1, 1, 0.85, 0.8, 0.65])
const climb = mix(roll, [0.75, 1, 1, 0.94, 1, 1, 0.8])
const haze = mix(plain, [0.47, 1, 1, 1, 1, 1, 1])
const last = mix(finale, [0.84, 1, 1, 1, 1, 1, 1])
const frames = Math.round((80 * 60 * rate) / song.bpm)
const result = Buffer.alloc(frames * 4 + 44)
result.set(full.subarray(0, 44))
result.writeUInt32LE(frames * 4 + 36, 4)
result.writeUInt32LE(frames * 4, 40)
const layers = [pulse, full, climb, full, last]
const pcm = new Map(
  [...layers, haze].map((b) => [b, new Int16Array(b.buffer, b.byteOffset + 44, (b.length - 44) / 2)]),
)
function at(data, index, c) {
  const row = pcm.get(data)
  return row[(index * 2 + c) % row.length]
}
const smooth = (t) => Math.min(1, Math.max(0, t))
for (let i = 0; i < frames; i++) {
  const abs = (i / frames) * 20
  const part = Math.floor(abs / 4)
  const bar = abs % 4
  const fade = smooth(bar * 85)
  const previous = layers[(part + 4) % 5]
  for (let c = 0; c < 2; c++) {
    let value = at(layers[part], i, c)
    if (part === 0) {
      const t = smooth((bar - 1) / 3)
      value = value * (1 - t) + t * at(full, i, c)
    }
    if (part === 2) {
      const t = smooth((bar - 1.28) / 1.6)
      value = (0.19 + 0.81 * smooth((bar - 1.5) / 2.25)) * (value * t + at(haze, i, c) * (1 - t))
      value *= 1 - 0.94 * smooth((bar - 3.81) / 0.06)
    }
    if (part === 3 && bar < 0.02) value *= 0.06 + 0.94 * fade
    else if (part !== 2) value = fade * value + (1 - fade) * at(previous, i, c)
    else if (bar < 0.02) value = value * fade + (1 - fade) * at(previous, i, c)
    result.writeInt16LE(Math.round(value * 0.94), 44 + i * 4 + c * 2)
  }
}
mkdirSync('build', { recursive: true })
writeFileSync('build/First-Light.wav', result)
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-y',
  '-i',
  'build/First-Light.wav',
  '-codec:a',
  'libmp3lame',
  '-b:a',
  '160k',
  'media/first-light.mp3',
])
