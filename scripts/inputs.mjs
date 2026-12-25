// Exercise capture state and error paths using fake packet, track and audio data.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync, readFileSync } from 'node:fs'
import { encode, titledCode } from '../src/rack.ts'
import { studies } from '../src/presets.ts'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream'] })
const url = pathToFileURL(resolve('build/Prism.html')).href
// The fill now spans from zero. Measure its distance from the resting value
// so a stationary, nonzero slider cannot pass the audio checks.
function moved(pixels) {
  const rail = document.querySelector('#knob-3')?.parentElement
  const live = rail?.querySelector('.vm-live')
  if (!live) return false
  const saved = parseFloat(getComputedStyle(rail, '::after').width)
  return Math.abs(live.getBoundingClientRect().width - saved) > pixels
}
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.addInitScript(() => {
    window.calls = []
    window.webkit = {
      messageHandlers: {
        prismAudio: {
          postMessage: async (op) => {
            window.calls.push(op)
            if (op === 'stop') {
              clearInterval(window.synthetic)
              return true
            }
            if (!op.startsWith('start:')) throw Error('Unexpected operation')
            const id = Number(op.split(':')[1])
            let sampleTime = 0
            window.synthetic = setInterval(() => {
              sampleTime += 0.02
              const samples = new Int16Array(2048)
              for (let i = 0; i < samples.length; i++)
                samples[i] = Math.round(23000 * Math.sin((i * 110 * Math.PI * 2) / 48000))
              window.dispatchEvent(
                new CustomEvent('prismPCM', {
                  detail: {
                    id,
                    rate: 48000,
                    sampleTime,
                    samples: btoa(String.fromCharCode(...new Uint8Array(samples.buffer))),
                  },
                }),
              )
            }, 20)
            return true
          },
        },
      },
    }
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Simulated denial', 'NotAllowedError')
    }
  })
  await page.goto(url)
  await page.waitForSelector('body[data-drawn] #play')
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  assert.equal(await page.textContent('#title'), 'Hyperbloom')
  await page.click('#scenes')
  await page.click('.library .tile:has-text("Sky parade")')
  await page.click('#source')
  await page.click('button:has-text("Room mic")')
  await page.waitForSelector('#notice:has-text("permission")')
  await page.click('#source')
  await page.click('button:has-text("Mac audio")')
  await page.waitForSelector('#play[aria-label="Stop Mac audio"]')
  await page.click('#make')
  // Sky parade routes Swell to the fourth slider on its base layer.
  await page.waitForFunction(moved, 2)
  await page.evaluate(() => window.dispatchEvent(new Event('prismStopped')))
  assert.equal(await page.textContent('#track'), 'Sunroof')
  assert.equal(await page.evaluate(() => window.calls.at(-1)), 'stop')
  await page.waitForSelector('#resume:has-text("Mac audio")')
  await page.click('#resume')
  await page.waitForSelector('#play[aria-label="Stop Mac audio"]')
  await page.click('#play')
  await page.click('#play')
  await page.waitForSelector('#play[aria-label="Stop Sunroof"]')
  await page.waitForFunction(moved, 5)
  console.log('Denied mic, synthetic Mac packet, route stop and restart passed')
  await page.close()
  const second = await browser.newPage({ reducedMotion: 'reduce' })
  second.on('pageerror', (e) => errors.push(e.message))
  second.setDefaultTimeout(6000)
  await second.addInitScript(() => {
    AudioWorklet.prototype.addModule = async () => {
      throw Error('Simulated unavailable worklet')
    }
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('Simulated unavailable storage')
      },
    })
  })
  await second.goto(url)
  await second.waitForSelector('body[data-drawn] #freeze[aria-label="Animate picture"]')
  assert.equal(await second.textContent('#title'), 'Hyperbloom')
  await second.click('#scenes')
  await second.click('.library .tile:has-text("Sky parade")')
  await second.click('#heart')
  await second.waitForSelector('#notice:has-text("Storage unavailable")')
  await second.click('#freeze')
  await second.click('#make')
  await second.click('#play')
  await second.waitForFunction(moved, 1)
  await second.click('#scenes')
  await second.click('button:has-text("Open code")')
  await second.fill('textarea', 'm6~invalid~')
  assert(await second.isDisabled('button:has-text("Open scene")'))
  await second.waitForSelector('#sheet:has-text("Check the full code")')
  const copper = studies.find((s) => s.name === 'Copper maze')
  await second.fill('textarea', encode(copper.scene))
  await second.click('button:has-text("Open scene")')
  await second.waitForSelector('.editing #studio')
  assert.equal(await second.textContent('#title'), copper.name)
  await second.close()
  const interrupted = await browser.newPage()
  interrupted.on('pageerror', (e) => errors.push(e.message))
  interrupted.setDefaultTimeout(6500)
  await interrupted.addInitScript(() => {
    const resume = AudioContext.prototype.resume
    let once = true
    AudioContext.prototype.resume = function () {
      window.current = this
      if (once) {
        once = false
        return new Promise(() => {})
      }
      return resume.call(this)
    }
  })
  await interrupted.goto(url)
  await interrupted.waitForSelector('body[data-drawn] #play')
  await interrupted.click('#play')
  await interrupted.waitForSelector('#track:has-text("Starting")')
  await interrupted.waitForTimeout(300)
  await interrupted.click('#play')
  await interrupted.click('#play')
  await interrupted.waitForSelector('#track:has-text("Sunroof")')
  await interrupted.waitForSelector('#play[aria-label="Stop Sunroof"]')
  await interrupted.evaluate(() => window.current.suspend())
  await interrupted.waitForSelector('#resume:has-text("Restart Sunroof")')
  await interrupted.click('#resume')
  await interrupted.waitForSelector('#play[aria-label="Stop Sunroof"]')
  await interrupted.close()
  console.log('Pending stop, restart and AudioContext interruption passed')
  const late = await browser.newPage()
  late.on('pageerror', (e) => errors.push(e.message))
  late.setDefaultTimeout(8000)
  await late.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    window.starts = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.starts.push({ offset: args[1] || 0, now: Date.now(), duration: this.buffer.duration })
      return start.apply(this, args)
    }
  })
  const deadline = Date.now() - 2400
  await late.goto(url + '#' + encode(studies[0].scene) + '!' + deadline)
  await late.waitForSelector('body[data-drawn] #play')
  assert.deepEqual(await late.evaluate(() => window.starts), [])
  await late.click('#play')
  await late.waitForSelector('#play[aria-label="Stop Sunroof"]')
  // Stop is available while the source is still loading. Wait for the
  // actual AudioBufferSourceNode.start before reading the captured offset.
  await late.waitForFunction(() => window.starts.length > 0)
  const start = await late.evaluate(() => window.starts.at(-1))
  assert(Math.abs((((start.now - deadline) / 1000) % start.duration) - start.offset) < 0.035)
  await late.close()
  console.log('Late demo joins the shared phase only after Play')
  const app = 'build/Prism.app/Contents/MacOS/Prism'
  if (process.platform === 'darwin' && existsSync(app)) {
    const recipient = 'Blue 🌊 #3'
    const original = titledCode(encode(studies.at(-1).scene), recipient)
    const output = execFileSync(app, ['--test-share', original], {
      maxBuffer: 5_000_000,
      encoding: 'utf8',
    })
    assert.equal(
      output,
      readFileSync('build/Prism.html', 'utf8').replace(
        '<html lang="en">',
        '<html lang="en" data-invite="' + original + '">',
      ),
    )
    writeFileSync('build/NativeFriend.html', output)
    const third = await browser.newPage()
    third.on('pageerror', (e) => errors.push(e.message))
    third.setDefaultTimeout(8000)
    await third.goto(pathToFileURL(resolve('build/NativeFriend.html')).href)
    await third.waitForSelector('body[data-drawn] #invite')
    assert.equal(await third.textContent('#title'), recipient)
    const noGPU = await browser.newPage({ offline: true })
    await noGPU.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null } }))
    await noGPU.goto(third.url())
    await noGPU.click('#error button:has-text("Get scene code")')
    assert.equal(await noGPU.inputValue('#sheet textarea'), original)
    await noGPU.close()
    await third.click('#scenes')
    await third.click('.library .shelf:nth-child(3) .tile')
    await third.waitForTimeout(300)
    // Another player using the same storage origin creates a newer draft.
    await third.evaluate(code => {
      localStorage.setItem('prism.m6.draft.unrelated', JSON.stringify({
        code, name: 'Unrelated', at: Date.now() + 100000, star: false,
      }))
    }, encode(studies[0].scene))
    await third.reload()
    await third.waitForSelector('body[data-drawn] #play')
    assert.equal(await third.textContent('#title'), studies[2].name)
    assert.equal(await third.isVisible('#invite'), false)
    await third.click('#share')
    assert.equal(await third.isChecked('#includeTitle'), false)
    await third.check('#includeTitle')
    await third.fill('[aria-label="Title to share"]', recipient + ' · Encore')
    const download = third.waitForEvent('download')
    await third.click('.shareOptions summary')
    await third.click('button:has-text("Save playable page")')
    await (await download).saveAs('build/NextFriend.html')
    await third.goto(pathToFileURL(resolve('build/NextFriend.html')).href)
    await third.waitForSelector('body[data-drawn] #invite')
    assert.equal(await third.textContent('#title'), recipient + ' · Encore')
    await third.click('#heart')
    await third.click('#scenes')
    await third.click('.tabs button:text-is("Favorites")')
    assert.equal(await third.textContent('.library .tile span'), recipient + ' · Encore')
    console.log('Mac page to browser to second browser passed')
  }
  assert.deepEqual(errors, [])
  console.log('Reduced motion, blocked storage, analyser fallback and scene import passed')
} finally {
  await browser.close()
}
