import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const log = []
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 920 } })
  const errors = []
  await page.addInitScript(() => {
    const Worklet = window.AudioWorkletNode
    window.packets = 0
    window.AudioWorkletNode = class extends Worklet {
      constructor(...args) {
        super(...args)
        this.port.addEventListener('message', () => {
          window.packets++
        })
      }
    }
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(pathToFileURL(resolve(process.argv[2] || 'build/Prism.html')).href)
  await page.waitForSelector('body[data-drawn] #play')
  await page.click('#play')
  await page.waitForSelector('#play[aria-label^=Stop]')
  await page.click('#scenes')
  await page.click('.library .shelf:nth-child(7) .tile')
  await page.click('#watch')
  await page.waitForTimeout(1200)
  for (let n = 0; n < 10; n++) {
    const sample = await page.evaluate(async () => {
      const ms = []
      const start = performance.now(),
        base = window.packets
      let last = start
      for (;;) {
        const t = await new Promise(requestAnimationFrame)
        ms.push(t - last)
        last = t
        if (t - start >= 60000) break
      }
      ms.sort((a, b) => a - b)
      const c = document.querySelector('#art')
      return {
        audioPackets: window.packets - base,
        title: document.querySelector('#title').innerText,
        frames: ms.length,
        median: ms[Math.floor(ms.length * 0.5)],
        p95: ms[Math.floor(ms.length * 0.95)],
        slow: ms.filter((i) => i > 50).length,
        max: ms.at(-1),
        size: [c.width, c.height],
        heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576),
        error: document.querySelector('#error').textContent,
      }
    })
    console.log(n + 1, sample)
    log.push(sample)
    writeFileSync('build/soak.json', JSON.stringify({ log, errors }, null, 2))
    assert(!sample.error)
    assert(sample.audioPackets > 100)
    if (n === 4) {
      await page.keyboard.press('Escape')
      await page.click('#scenes')
      await page.click('.library .shelf:first-child .tile')
      await page.click('#watch')
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
