// Same seed and clock for each capture. In Perform, pointer events can
// reveal controls but must never perturb the actual visualizer.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { block, encode, fresh, layer, route } from '../src/rack.ts'

const browser = await chromium.launch({ channel: 'chrome' })
const url = pathToFileURL(resolve('build/Prism.html')).href
try {
  const p = await browser.newPage({ viewport: { width: 800, height: 520 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window)
    let n = 0,
      queue = []
    performance.now = () => (n * 1000) / 60
    window.requestAnimationFrame = (f) => queue.push(f)
    window.step = async (count) => {
      for (let j = 0; j < count; j++) {
        n++
        const callbacks = queue
        queue = []
        for (const f of callbacks) f(performance.now())
        await new Promise(raf)
      }
    }
  })
  const src = route(block(2, 9, [35, 63, 75, 52, 60, 0, 95, 57, 56, 50]), 5, 20, 18)
  const echo = block(12, 0, [84, 83, 93, 40, 54, 50, 50])
  const mirror = block(5, 0, [30, 52, 58])
  const bend = block(9, 0, [35, 38, 32])
  const images = [],
    codes = []
  const scenes = [[bend], [bend, echo], [bend, mirror, echo], [bend, echo, mirror], [bend, echo, mirror]]
  for (const [i, fx] of scenes.entries()) {
    const s = fresh([layer(src, fx)], [block(16, 0, [18, 35, 25])], 5, 8)
    const code = encode(s)
    await p.goto('about:blank')
    await p.goto(url + '#' + code)
    await p.waitForFunction(() => document.body.dataset.ready, null, { polling: 100, timeout: 7500 })
    await p.evaluate(() => document.querySelector('#dismiss').click())
    await p.addStyleTag({ content: 'header,#lower,#notice,#invite{display:none!important}' })
    await p.evaluate(() => window.step(28))
    if (i === 4) {
      await p.mouse.move(140, 130)
      await p.mouse.down()
      await p.mouse.move(500, 340, { steps: 20 })
      await p.mouse.up()
    }
    await p.evaluate(() => window.step(80))
    images.push(await p.screenshot())
    if (i < 4) codes.push(code)
  }
  assert(images[4].equals(images[3]), 'Pointer affected the render')
  assert(!images[2].equals(images[3]), 'Effect order did not change the render')
  assert.deepEqual(errors, [])
  const sheet = await browser.newPage({ viewport: { width: 1320, height: 958 } })
  const titles = [
    'Halo + Liquid',
    'Add Feedback',
    'Kaleidoscope before Feedback',
    'Kaleidoscope after Feedback',
  ]
  await sheet.setContent(
    `<style>*{box-sizing:border-box}body{margin:0;background:#0c0c16;color:white;padding:24px;font:600 22px system-ui;display:grid;grid-template-columns:1fr 1fr;gap:20px}img{display:block;width:100%;border-radius:16px;margin-top:12px}b{color:#ccfc72;margin-right:13px}</style>` +
      titles
        .map(
          (n, i) =>
            '<div><b>0' +
            (i + 1) +
            '</b>' +
            n +
            '<img src="data:image/png;base64,' +
            images[i].toString('base64') +
            '"></div>',
        )
        .join(''),
  )
  await sheet.waitForFunction(() => Array.from(document.images).every((i) => i.complete))
  await sheet.screenshot({ path: 'build/Comparison.png', fullPage: true })
  writeFileSync('build/Comparison.txt', codes.join('\n') + '\n')
  console.log(
    'Four stacks captured. Matched frames stayed pixel-identical with and without a drag in Perform.',
  )
} finally {
  await browser.close()
}
