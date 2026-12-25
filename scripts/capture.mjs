// Run after npm run build. Add --long for a real-time one-minute capture.
// ffprobe reports delivered frames and gaps independently of the draw loop.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.setDefaultTimeout(10000)
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
    const Native = window.MediaRecorder
    window.MediaRecorder = class extends Native {
      constructor(stream, options) {
        super(stream, options)
        window.lastTracks = stream.getTracks()
      }
    }
  })
  await p.goto(pathToFileURL(resolve('build/Prism.html')).href)
  await p.waitForSelector('body[data-drawn] #share')
  const open = async () => {
    await p.click('#share')
    await p.click('#captureScene')
    await p.waitForSelector('#captureStart:enabled')
  }
  const end = async () => {
    await p.waitForFunction(() => window.lastTracks.every(t => t.readyState === 'ended'))
  }
  async function verify(w, h, duration = 0, audio = false) {
    const preview = p.locator('#capturePreview')
    await preview.waitFor({ timeout: (duration + 10) * 1000 })
    await p.waitForFunction(() => {
      const m = document.querySelector('#capturePreview')
      return m instanceof HTMLImageElement ? m.naturalWidth : m.readyState >= 2
    })
    const pixels = await preview.evaluate(m => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 32
      const ctx = canvas.getContext('2d')
      ctx.drawImage(m, 0, 0, 32, 32)
      return new Set(ctx.getImageData(0, 0, 32, 32).data).size
    })
    assert(pixels > 12, 'preview has picture detail')
    const pending = p.waitForEvent('download')
    await p.click('#captureSave')
    const download = await pending
    assert.match(download.suggestedFilename(), /^Prism capture\./)
    const path = await download.path()
    const probe = (...args) => JSON.parse(execFileSync('ffprobe', [
      '-v', 'error', '-of', 'json', ...args, path,
    ], { encoding: 'utf8', maxBuffer: 4 * 1024 ** 2 }))
    const { streams, format } = probe('-show_streams', '-show_format')
    const visual = streams.find(s => s.codec_type === 'video')
    assert.deepEqual([visual.width, visual.height], [w, h])
    assert.equal(streams.some(s => s.codec_type === 'audio'), audio)
    if (!duration) {
      assert.equal(visual.codec_name, 'png')
      assert(download.suggestedFilename().endsWith('.png'))
      return
    }
    await end()
    assert.match(download.suggestedFilename(), /\.(mp4|webm)$/)
    const { frames } = probe('-select_streams', 'v', '-show_entries', 'frame=best_effort_timestamp_time')
    const times = frames.map(f => Number(f.best_effort_timestamp_time))
    const gaps = times.slice(1).map((t, i) => (t - times[i]) * 1000)
    const length = Number(format.duration) || times.at(-1) - times[0]
    console.log({
      w, h, audio, requested: duration, seconds: length, frames: times.length,
      fps: (times.length / length).toFixed(1), largestGapMs: Math.round(Math.max(...gaps)),
      gapsOver67ms: gaps.filter(g => g > 67).length,
    })
    assert(Math.abs(length - duration) < 0.6, 'encoded duration')
    assert(times.length > duration * 10, 'moving picture')
  }
  await open()
  await p.click('button:text-is("1:1")')
  await p.click('#captureStart')
  await verify(960, 960)
  await p.click('#captureAgain')
  await p.click('#captureVideo')
  assert(await p.isHidden('#captureSound'))
  await p.selectOption('#captureLength', '3')
  await p.click('button:text-is("9:16")')
  await p.click('#captureStart')
  await verify(720, 1280, 3)
  await p.click('#captureAgain')
  if (process.argv.includes('--long')) {
    await p.click('button:text-is("16:9")')
    await p.selectOption('#captureLength', '60')
    await p.click('#captureStart')
    await verify(1280, 720, 60)
    await p.click('#captureAgain')
  }
  await p.click('#captureStart')
  await p.waitForSelector('progress')
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  await p.waitForTimeout(200)
  assert(await p.isVisible('progress'), 'focus loss alone must not discard a visible take')
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await end()
  await p.waitForSelector('#captureStart:enabled')
  assert.equal(await p.locator('#captureSave').count(), 0)
  await p.click('#close')

  // A silent PCM fixture exercises the user-selected file path without
  // requesting a mic or playing music.
  const header = Buffer.from('52494646a43e000057415645666d74201000000001000100401f0000803e00000200100064617461803e0000', 'hex')
  await p.setInputFiles('#upload', {
    name: 'Silence.wav', mimeType: 'audio/wav', buffer: Buffer.concat([header, Buffer.alloc(16000)]),
  })
  await p.waitForSelector('#play[aria-label="Stop Silence.wav"]')
  await open()
  await p.click('#captureVideo')
  assert(!await p.isChecked('#captureSound'))
  await p.check('#captureSound')
  await p.click('button:text-is("16:9")')
  await p.selectOption('#captureLength', '3')
  await p.click('#captureStart')
  await verify(1280, 720, 3, true)
  await p.click('#captureAgain')
  assert(!await p.isChecked('#captureSound'))
  await p.check('#captureSound')
  await p.click('#captureStart')
  await p.waitForSelector('progress')
  await p.evaluate(() => document.querySelector('#play').click())
  await end()
  await p.waitForSelector('#captureStart:enabled')
  assert(await p.isHidden('#captureSound'))
  await p.click('#captureStart')
  await p.waitForSelector('progress')
  await p.click('#close')
  await end()

  await p.evaluate(() => { window.MediaRecorder = undefined })
  await open()
  assert(await p.isDisabled('#captureVideo'))
  await p.click('button:text-is("1:1")')
  await p.click('#captureStart')
  await verify(960, 960)
  await p.click('#close')
  await p.click('#freeze')
  await open()
  await p.click('button:text-is("9:16")')
  await p.click('#captureStart')
  await verify(720, 1280)

  // Touch offers the share sheet. Closing it must not start a download.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  phone.setDefaultTimeout(10000)
  phone.on('pageerror', e => errors.push(e.message))
  let downloads = 0
  phone.on('download', () => downloads++)
  await phone.addInitScript(() => {
    window.shares = []
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'share', { value: async ({ files }) => {
      window.shares.push(files[0].name)
      if (window.shares.length > 1) throw new DOMException('Closed', 'AbortError')
    } })
  })
  await phone.goto(pathToFileURL(resolve('build/Prism.html')).href)
  await phone.waitForSelector('body[data-drawn] #share')
  await phone.tap('#share')
  await phone.tap('#captureScene')
  await phone.waitForSelector('#captureStart:enabled')
  await phone.tap('#captureStart')
  await phone.tap('#captureSave')
  await phone.waitForSelector('#captureStatus:has-text("Shared.")')
  await phone.tap('#captureSave')
  await phone.waitForSelector('#captureStatus:has-text("cancelled")')
  assert.deepEqual(await phone.evaluate(() => window.shares), ['Prism capture.png', 'Prism capture.png'])
  assert.equal(downloads, 0)
  const saved = phone.waitForEvent('download')
  await phone.tap('#captureDownload')
  await saved

  assert.deepEqual(errors, [])
  console.log('Capture checks passed')
} finally {
  await browser.close()
}
