// Two passes through the same recording. Draw each motion against exactly
// the same analysis frames. The selected path changes at the loop point.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const wav = readFileSync('media/sunroof.wav')
assert.equal(wav.readUInt32LE(24), 44100)
assert.equal(wav.readUInt16LE(22), 2)
assert.equal(wav.readUInt16LE(34), 16)
const samples = wav.subarray(wav.indexOf('data') + 8)
const loop = samples.length / 4 / 44100
const bundle = await build({
  stdin: {
    resolveDir: resolve('.'),
    contents: `
    export {renderer} from './src/renderer.ts'
    export {FeatureBank} from './src/features.ts'
    export * from './scripts/study/rig.js'
  `,
  },
  loader: { '.wgsl': 'text' },
  format: 'iife',
  globalName: 'rig',
  bundle: true,
  write: false,
})
mkdirSync('build/qa', { recursive: true })
writeFileSync(
  'build/qa/study-video.html',
  '<!doctype html><meta charset="utf-8"><style>canvas{display:block}</style>',
)
const browser = await chromium.launch({ channel: 'chrome' })
let video
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(pathToFileURL(resolve('build/qa/study-video.html')).href)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.evaluate(async (data) => {
    const stereo = new Int16Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer)
    const pcm = Float32Array.from(
      { length: stereo.length / 2 },
      (_, i) => (stereo[i * 2] + stereo[i * 2 + 1]) / 65536,
    )
    const width = 504,
      height = 496
    function canvas(w, h) {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      document.body.append(c)
      return c
    }
    const panels = await Promise.all(
      ['Follow', 'Coast', 'Step'].map(async (label, i) => {
        const c = canvas(width, height)
        return { label, i, c, gpu: await rig.renderer(c) }
      }),
    )
    const output = canvas(3 * width, height + 96)
    const g = output.getContext('2d')
    const chunk = new Float32Array(2048)
    const bank = new rig.FeatureBank()
    let sample = 0,
      previous = -1
    rig.resetMotion()
    window.frame = (index) => {
      const end = (index + 1) * 735
      while (sample + 706 <= end) {
        sample += 706
        for (let k = 0; k < chunk.length; k++) {
          const t = sample + k - chunk.length
          chunk[k] = t < 0 ? 0 : pcm[t % pcm.length]
        }
        bank.updatePCM(chunk, 44100, 706 / 44100)
      }
      const path = end <= pcm.length ? 0 : 2
      const knobs = rig.advance(bank.values, 1 / 60)
      for (const { label, i, c, gpu } of panels) {
        rig.draw(gpu, width / height, path, i, 1 / 60, knobs, bank.spectrum, previous !== path)
        if (!(index % 2)) continue
        const x = width * i
        g.drawImage(c, x, 0)
        g.fillStyle = '#15141d'
        g.fillRect(x, height, width, 96)
        g.fillRect(x, 0, 2, height)
        g.fillStyle = '#cdff88'
        g.font = 'bold 27px system-ui'
        g.fillText(label, x + 25, height + 38)
        g.fillStyle = '#e4e2f3'
        g.font = '20px system-ui'
        g.fillText(
          ['Returns as the hit fades', 'Stronger hits carry it farther', 'Moves one pose per strong hit'][
            i
          ],
          x + 25,
          height + 70,
        )
      }
      previous = path
      if (index % 2) return output.toDataURL('image/jpeg', 0.95).split(',')[1]
    }
  }, samples.toString('base64'))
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
      '-stream_loop',
      '1',
      '-i',
      'media/sunroof.wav',
      '-af',
      'volume=0.55,afade=t=out:st=' + (loop * 2 - 0.45) + ':d=0.4',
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
      'build/Motion-study.mp4',
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const count = Math.floor(loop * 60) * 2
  for (let i = 0; i < count; i += 8) {
    const frames = await page.evaluate(
      ({ i, count }) =>
        Array.from({ length: Math.min(8, count - i) }, (_, k) => window.frame(i + k)).filter(Boolean),
      { i, count },
    )
    for (const [j, frame] of frames.entries()) {
      const bytes = Buffer.from(frame, 'base64')
      if (!j && i % 160 === 80) writeFileSync('build/qa/study-video-' + i + '.jpg', bytes)
      if (!video.stdin.write(bytes)) await once(video.stdin, 'drain')
    }
    assert.deepEqual(errors, [])
  }
  const done = once(video, 'close')
  video.stdin.end()
  assert.equal((await done)[0], 0)
} finally {
  video?.stdin.end()
  await browser.close()
}
