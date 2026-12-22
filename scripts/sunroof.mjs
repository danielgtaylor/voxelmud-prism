// Optional regeneration with the neighboring Rift checkout. The normal build is standalone.
import { renderLoop } from '../../synth2/src/export.ts'
import { preset } from '../../synth2/src/model.ts'
import { writeFileSync } from 'node:fs'
const song = preset()
if (song.name !== 'Sunroof' || !song.chain || song.bpm !== 122)
  throw Error('Expected Sunroof, 4 bars at 122 BPM')
writeFileSync('media/sunroof.wav', new Uint8Array(renderLoop(song, [], 44100)))
