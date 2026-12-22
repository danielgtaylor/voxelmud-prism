// Fixed sample clock with the production GPU and analyzer. No audio output.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const launcher = process.argv.includes('--launcher')
const teach = process.argv.includes('--teach')
const newOnly = teach || process.argv.includes('--new')
const concert = launcher || process.argv.includes('--concert')
const sheet = process.argv.includes('--sheet')
const stats = process.argv.includes('--stats')
const pulses = process.argv.includes('--pulses')
assert(!pulses || stats)
const solo = process.argv.includes('--solo')
assert(!launcher || !(solo || newOnly || sheet || stats))
const showcase = launcher || solo || process.argv.includes('--showcase')
const single = showcase || sheet
assert(!single || !stats)
const pack = teach ? 'Lessons' : 'Flight'
const defaultOut = newOnly
  ? stats
    ? pulses
      ? pack + '-kicks'
      : concert
        ? pack + '-concert'
        : pack + '-music'
    : solo
      ? 'Single'
      : showcase
        ? pack
        : pack + '-response'
  : concert
    ? stats
      ? 'Concert-motion'
      : solo
        ? 'One-scene'
        : showcase
          ? 'First-Light'
          : 'Remix-comparison'
    : pulses
      ? 'Pulses'
      : solo
        ? 'Solo'
        : showcase
          ? 'Showcase'
          : 'Music-response'
const out = launcher ? 'Prism-Presets' : defaultOut
mkdirSync('build/qa', { recursive: true })
writeFileSync(
  'build/qa/bench.html',
  '<!doctype html><meta charset="utf-8"><style>canvas{display:block}</style>',
)
async function bundle() {
  const result = await build({
    stdin: {
      resolveDir: resolve('src'),
      contents: `
    export {Instruments} from './instruments.ts'
    export {default as model} from '../media/detail.txt'
    export { renderer } from './renderer.ts'
    export { FeatureBank } from './features.ts'
    export {isPart,usesParts,blocks,waveFeed,drawingPart} from './rack.ts'
    export { studies, ${teach ? 'lessons as premieres' : 'premieres'} } from './presets.ts'
    export { Modulator } from './modulation.ts'`,
    },
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'rig',
    loader: { '.wgsl': 'text', '.txt': 'text' },
  })
  return result.outputFiles[0].text
}
const path = concert ? 'media/first-light.mp3' : 'media/sunroof.wav'
const wav = concert
  ? execFileSync(
      'ffmpeg',
      ['-loglevel', 'error', '-i', path, '-ar', '44100', '-ac', '2', '-f', 's16le', '-'],
      { maxBuffer: 1e7 },
    )
  : readFileSync(path)
if (!concert) {
  assert.equal(wav.readUInt32LE(24), 44100)
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt16LE(34), 16)
}
// Cut on musical phrases in First Light. Give the breakdown and snare roll
// an extra bar each, so the skyline arrives on the downbeat of bar 13.
const shots = [
  ['Hyperbloom', 8],
  ['Escher', 8],
  ['Red giant', 12],
  ['Candy coil', 12],
  ['Block party', 8],
  ['Prism weather', 8],
  ['Breakaway', 8],
]
const offset = launcher ? (8 * 60) / 122 : 0
const pcmStart = concert ? 4 * Math.round(offset * 44100) : wav.indexOf('data') + 8
const browser = await chromium.launch({ channel: 'chrome' })
let video
try {
  const p = await browser.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto(pathToFileURL(resolve('build/qa/bench.html')).href)
  await p.addScriptTag({ content: await bundle() })
  await p.evaluate(
    async ({ data, single, stats, pulses, showcase, sheet, portrait, solo, newOnly }) => {
      const library = newOnly ? rig.premieres : rig.studies
      const w = sheet ? (portrait ? 244 : 400) : showcase ? 1280 : stats ? 288 : 720,
        h = sheet ? (portrait ? 350 : 250) : showcase ? 720 : stats ? 192 : 480
      const canvas = (width, height) => {
        const c = document.createElement('canvas')
        c.width = width
        c.height = height
        document.body.append(c)
        return c
      }
      const cols = newOnly ? 3 : 7
      const final = sheet
          ? canvas(w * cols, (h + 28) * Math.ceil(library.length / cols))
          : canvas(w * (single ? 1 : 2), solo ? h : h + 76),
        g = final.getContext('2d', { alpha: false, willReadFrequently: true })
      const thumbnail = canvas(36, 24).getContext('2d', { willReadFrequently: true })
      thumbnail.imageSmoothingQuality = 'high'
      const stereo = new Int16Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer)
      const pcm = Float32Array.from(
        { length: stereo.length / 2 },
        (_, i) => (stereo[i * 2] + stereo[i * 2 + 1]) / 65536,
      )
      // One identical synthesized kick every quarter note. Leave a
      // genuinely empty interval before the next attack.
      if (pulses)
        for (let k = 0; k < pcm.length; k++) {
          const t = (k / 44100) % (60 / 122)
          pcm[k] =
            t > 0.21
              ? 0
              : 0.8 * Math.sin(2 * Math.PI * (63 * t + 2 * (1 - Math.exp(-55 * t)))) * Math.exp(-24 * t)
        }
      const segment = new Float32Array(2048),
        silence = new Float32Array(2048)
      const rigs = await Promise.all(
        Array.from({ length: single ? 1 : 2 }, async (_, j) => {
          const c = canvas(w, h)
          return {
            c,
            gpu: await rig.renderer(c),
            mod: new rig.Modulator(),
            bank: new rig.FeatureBank(),
            muted: !single && !j,
          }
        }),
      )
      let sample = 0
      window.renderFrame = (index, frame, first, capture) => {
        const end = (frame + 1) * 735
        if (first)
          for (const r of rigs) {
            r.selected = rig.studies.find((s) => s.name === index)
            r.mod.reset()
            const { scene } = r.selected
            r.parts =
              rig.blocks(scene).some(rig.usesParts) || scene.lfos.some((l) => rig.isPart(l.trigger))
                ? new rig.Instruments(rig.model, 96)
                : undefined
            if (r.parts)
              r.parts.waveMask = scene.layers.reduce(
                (mask, { source }) =>
                  mask |
                  (source.id === 2 && rig.waveFeed(source.feed) ? 1 << rig.drawingPart(source.feed) : 0),
                0,
              )
            r.last = null
          }
        // Source analysis is independent of the 60 Hz display.
        while (sample + 706 <= end) {
          sample += 706
          for (let k = 0; k < 2048; k++) segment[k] = pcm[(sample + k - 2048 + pcm.length) % pcm.length]
          for (const r of rigs) {
            r.bank.updatePCM(r.muted ? silence : segment, 44100, 706 / 44100)
            r.parts?.update(r.bank.magnitude, 706 / 44100, r.muted ? silence : segment, 44100)
            r.mod.analyze(r.selected.scene, r.bank.values, 706 / 44100, r.parts?.scores)
          }
        }
        const row = []
        for (const [j, r] of rigs.entries()) {
          const { scene, name } = r.selected,
            { bank, mod } = r
          const knobs = mod.update(
            scene,
            bank.values,
            1 / 60,
            ((frame + 1) * scene.bpm) / 3600,
            [0, 0, 0],
            false,
            undefined,
            true,
            undefined,
            undefined,
            r.parts?.scores,
          )
          r.gpu.render(
            scene,
            1 / 60,
            knobs,
            [0, 0, 0],
            [],
            first,
            bank.spectrum,
            bank.scope,
            bank.side,
            1,
            false,
            1,
            undefined,
            r.parts,
          )
          if (sheet) {
            if (capture) {
              const i = library.indexOf(r.selected),
                x = (i % cols) * w,
                y = Math.floor(i / cols) * (h + 28)
              g.drawImage(r.c, x, y)
              g.fillStyle = '#131320'
              g.fillRect(x, y + h, w, 28)
              g.fillStyle = '#fffffe'
              g.font = 'bold 16px system-ui'
              g.fillText(name, x + 10, y + h + 20)
            }
            continue
          }
          if (frame % 2 === 0) continue
          if (stats) {
            thumbnail.drawImage(r.c, 0, 0, 36, 24)
            const pixels = thumbnail.getImageData(0, 0, 36, 24).data
            let diff = 0,
              level = 0
            for (let k = 0; k < pixels.length; k++)
              if (k % 4 !== 3) {
                diff += Math.abs(pixels[k] - (r.last || pixels)[k])
                level += pixels[k]
              }
            const size = 36 * 24 * 3
            row.push([diff / size, level / size])
            r.last = pixels
          } else {
            g.drawImage(r.c, j * w, 0)
            if (solo) continue
            g.fillStyle = '#101018'
            g.fillRect(j * w, h, w, 76)
            g.fillStyle = j || showcase ? '#c9fa7d' : '#c2bdd1'
            g.font = 'bold 22px system-ui'
            g.fillText(showcase ? name : ['No sound input', 'With music'][j], j * w + 28, h + 46)
            g.fillStyle = '#fff'
            g.font = '500 22px system-ui'
            g.textAlign = 'right'
            g.fillText(showcase ? r.selected.cue : name, (j + 1) * w - 28, h + 46, w * 0.65)
            g.textAlign = 'left'
          }
        }
        if (sheet || frame % 2 === 0) return
        return stats ? row : final.toDataURL('image/jpeg', 0.94).split(',')[1]
      }
    },
    {
      data: wav.subarray(pcmStart).toString('base64'),
      single,
      stats,
      pulses,
      showcase,
      solo: solo || launcher,
      sheet,
      newOnly,
      portrait: process.argv.includes('--portrait'),
    },
  )
  const results = []
  const names = await p.evaluate(
    (fresh) => (fresh ? rig.premieres : rig.studies).map((s) => s.name),
    newOnly,
  )
  const reel = newOnly
    ? names
    : concert
      ? [
          'Sky parade',
          'Event horizon',
          'Undertow',
          'Laser tag',
          'Love letter',
          'Storm eye',
          'Pearl dive',
          'Spore print',
          'Party cannon',
          'Slip gates',
        ]
      : [
          'Hyperbloom',
          'Liquid gold',
          'Firebirds',
          'Midnight sun',
          'Petri dish',
          'Silkworm',
          'Sunken city',
          'Spellbound',
          'Heat haze',
          'Slipstream',
        ]
  const compare = newOnly
    ? names
    : concert
      ? [
          'Sky parade',
          'Spore print',
          'Undertow',
          'Event horizon',
          'Love letter',
          'Storm eye',
          'Moon jelly',
        ]
      : ['Paper dolls', 'Silkworm', 'Petri dish', 'Subway', 'Midnight sun', 'Firebirds']
  const order = launcher
    ? shots.map(([name]) => name)
    : process.env.SCENES?.split(',') ??
      (solo ? names.slice(0, 1) : sheet || stats ? names : showcase ? reel : compare)
  assert(order.every((name) => names.includes(name)))
  const beats = solo ? (concert ? 80 : 32) : newOnly && showcase ? 80 / order.length : 8
  const beatMarks = [0]
  for (let i = 0; i < order.length; i++)
    beatMarks.push(launcher ? beatMarks[i] + shots[i][1] : (i + 1) * beats)
  if (!stats && !sheet) {
    video = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-framerate',
        '30',
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        ...(launcher ? ['-ss', String(offset)] : ['-stream_loop', '-1']),
        '-i',
        path,
        '-af',
        'volume=0.55,afade=t=out:st=' + ((beatMarks.at(-1) * 60) / 122 - 0.55) + ':d=0.5',
        '-c:v',
        'libx264',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-shortest',
        'build/' + out + '.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
  }
  const span = sheet ? Number(process.env.FRAMES || 135) : (beats * 60 * 60) / 122
  const frameAt = (i) => Math.round(launcher ? (beatMarks[i] * 3600) / 122 : i * span)
  const cues = []
  for (const [i, index] of order.entries()) {
    const start = frameAt(i),
      stop = frameAt(i + 1)
    // Odd simulation frames are the ones captured at 30 fps.
    if (launcher) cues.push([Math.floor(start / 2) / 30, index])
    const motion = [[], []]
    for (let frame = start; frame < stop; frame += 8) {
      const list = await p.evaluate(
        ({ index, frame, start, stop }) =>
          Array.from({ length: Math.min(8, stop - frame) }, (_, k) =>
            renderFrame(index, frame + k, frame + k === start, frame + k === stop - 1),
          ).filter(Boolean),
        { index, frame, start, stop },
      )
      for (let [k, entry] of list.entries()) {
        if (stats) {
          const beat = ((frame + (frame % 2 === 0 ? 2 : 1) + 2 * k - i * span) * 122) / 3600
          if (beat >= 1) entry.forEach(([diff, lum], j) => motion[j].push({ phase: beat % 1, diff, lum }))
        } else {
          const bytes = Buffer.from(entry, 'base64')
          if (!video.stdin.write(bytes)) await once(video.stdin, 'drain')
          if (!k && [40, 56, 64, 72, 80, 88, 96].includes(frame - start))
            writeFileSync(
              'build/qa/' + out + '-' + names.indexOf(index) + '-' + (frame - start) + '.jpg',
              bytes,
            )
        }
      }
      assert.deepEqual(errors, [])
    }
    if (stats) {
      const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
      const measure = (a) => {
        const avg = (low, high) =>
          mean(a.filter((t) => t.phase >= low && t.phase < high).map((x) => x.diff))
        const round = (v) => Math.round(v * 100) / 100
        return {
          motion: round(avg(0, 1)),
          beat: round(avg(0.025, 0.24)),
          before: round(avg(0.78, 1)),
          light: round(mean(a.map((x) => x.lum))),
        }
      }
      const pair = motion.map(measure)
      assert(pair.every((x) => x.light > 1))
      results.push({ name: index, pair })
      console.log(index, pair)
    } else console.log(index)
  }
  if (sheet) {
    const data = await p.evaluate(
      () => document.querySelector('canvas').toDataURL('image/jpeg', 0.95).split(',')[1],
    )
    writeFileSync('build/qa/Sheet.jpg', Buffer.from(data, 'base64'))
  }
  if (stats) writeFileSync('build/qa/' + out + '.json', JSON.stringify(results, null, 2))
  if (video) {
    const done = once(video, 'close')
    video.stdin.end()
    assert.equal((await done)[0], 0)
    if (launcher) writeFileSync('build/Prism-Presets.json', JSON.stringify(cues, null, 2) + '\n')
  }
} finally {
  video?.stdin.end()
  await browser.close()
}
