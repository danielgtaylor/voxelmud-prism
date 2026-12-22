// Generate independent lead timbres, backing instruments and rhythms with
// the local Rift engine. Keep Sunroof out of the training set.
import { renderLoop } from '../../../synth2/src/export.ts'
import { preset, presets } from '../../../synth2/src/model.ts'
import { instrument } from '../../../synth2/src/patches.ts'
import { execFileSync } from 'node:child_process'

function render(song, ids, tag, key) {
  song.tracks.forEach((t, j) => (t.mute = !ids.includes(j)))
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      '-ar',
      '24000',
      'build/v10/pool/' + tag + '_rift' + key + '.wav',
    ],
    { input: new Uint8Array(renderLoop(song, [], 44100)) },
  )
}
for (let i = 1; i < presets.length; i++) {
  const song = preset(i)
  render(song, [1], 'bass', i)
  if (![5, 9].includes(i)) render(song, [2, 3, 4], 'drums', i)
}
// Sequences are shared across patches so a melody alone cannot predict
// the rendering instrument. Exclude sample-based and bass patches.
for (const id of [
  1, 3, 5, 9, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 29, 30, 31, 37, 40, 42, 44, 45,
  46, 48, 49, 50, 52,
]) {
  for (const i of [4, 6, 9, 12]) {
    const song = preset(i)
    song.parts[0] = instrument(id)
    render(song, [0], 'keys', id + '_' + i)
  }
}
