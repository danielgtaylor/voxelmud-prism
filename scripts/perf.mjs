// Measure browser cadence and end-to-end queue completion in the shipping
// player. The Promise timing includes browser scheduling, not pure GPU time.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { studies, premieres, lessons } from '../src/presets.ts'
import { encode, block, fresh, layer } from '../src/rack.ts'
import assert from 'node:assert/strict'
const teach = process.argv.includes('--teach')
const batch = process.argv.includes('--new')
const parts = process.argv.includes('--parts')
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 920 } })
  const errors = []
  p.setDefaultTimeout(6500)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('Validation Error')) errors.push(m.text())
  })
  await p.addInitScript(() => {
    window.times = []
    const original = GPUQueue.prototype.submit
    GPUQueue.prototype.submit = function (...args) {
      const start = performance.now()
      const result = original.apply(this, args)
      if (window.measuring) {
        window.renders.push(start)
        const samples = window.times
        this.onSubmittedWorkDone().then(() => samples.push(performance.now() - start))
      }
      return result
    }
  })
  const url = pathToFileURL(resolve('build/Prism.html')).href
  await p.goto(url)
  await p.waitForSelector('body[data-drawn] #play')
  await p.click('#play')
  await p.waitForSelector('#play[aria-label^=Stop]')
  await p.waitForTimeout(900)
  const log = []
  const stress = fresh(
    Array.from({ length: 4 }, (_, i) =>
      layer(block(i % 3, i === 2 ? 1 : i), [
        block(12),
        block(16),
        block(9),
        block(5),
        block(4),
        block(17),
      ]),
    ),
  )
  const fullCloud = fresh(
    Array.from({ length: 4 }, (_, i) =>
      layer(block(1, 12 + i, [100, 77, 100, 100, 80, 0, 100, 50, 50, 50, 100, 54])),
    ),
  )
  fullCloud.layers.forEach((layer, i) => {
    layer.source.feed = i
  })
  const dense = { name: 'Four maximum particle layers', scene: fullCloud }
  const scenes = teach
    ? lessons
    : batch
      ? premieres
      : process.argv.includes('--dense')
        ? [dense]
        : parts
          ? [
              ...[0, 4, 8, 9, 5, 0].map((feed) => {
                const scene = structuredClone(studies.find((s) => s.name === 'Silkworm').scene)
                // Same draw calls and visible scene. The silent layer enables
                // either masks alone, or masks plus waveform synthesis.
                const probe = block(2, 0)
                probe.feed = feed
                probe.routes[6].base = 0
                scene.layers.push(layer(probe))
                return { name: 'Silkworm · ' + (feed >= 8 ? 'wave' : feed ? 'spectrum' : 'off'), scene }
              }),
              ...studies.filter((s) =>
                ['Quartet', 'Sunken city', 'Subway', 'Petri dish', 'Firebirds'].includes(s.name),
              ),
            ]
          : [...studies, { name: 'Four layers, 24 effects', scene: stress }, dense]
  for (const { name, scene } of scenes) {
    await p.evaluate((code) => (location.hash = code), encode(scene))
    await p.waitForSelector('#invite')
    await p.evaluate(() => {
      document.querySelector('#startMotion').click()
      document.querySelector('#dismiss').click()
    })
    await p.evaluate(() => document.querySelector('#art').click())
    await p.waitForTimeout(scene === fullCloud ? 2600 : 480)
    const record = await p.evaluate(
      async (duration) => {
        window.times = []
        window.renders = []
        window.measuring = true
        const ms = []
        const start = performance.now()
        let last
        while (performance.now() - start < duration) {
          const t = await new Promise(requestAnimationFrame)
          if (last !== undefined) ms.push(t - last)
          last = t
        }
        window.measuring = false
        function stats(samples) {
          samples.sort((a, b) => a - b)
          return [0.5, 0.95].map((f) => Number(samples[Math.floor(f * samples.length)]?.toFixed(2)))
        }
        const c = document.querySelector('#art')
        const frames = window.renders.slice(1).map((t, i) => t - window.renders[i])
        const pixels = Math.min(1750000, c.clientWidth * c.clientHeight * devicePixelRatio ** 2)
        return {
          size: c.width + 'x' + c.height,
          quality: Math.round(100 * Math.sqrt(c.width * c.height / pixels)),
          samples: window.renders.length,
          fps: Math.round(window.renders.length * 1000 / (performance.now() - start)),
          cadence: stats(frames),
          display: stats(ms),
          queue: stats(window.times),
          slow: frames.filter((t) => t > 50).length,
          hidden: document.body.classList.contains('sleep'),
        }
      },
      parts ? 5200 : 2400,
    )
    log.push({ name, ...record })
    assert(record.samples > 1, name + ' did not render')
    console.log(name, JSON.stringify(record))
  }
  writeFileSync(
    teach
      ? 'build/Lessons-perf.json'
      : batch
        ? 'build/Flight-perf.json'
        : process.argv.includes('--dense')
          ? 'build/Dense.json'
          : parts
            ? 'build/Parts-perf.json'
            : 'build/perf.json',
    JSON.stringify({ log, errors }, null, 2),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
