// Same seed and clock for every capture, including recorded and live steering.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { block, encode, fresh, layer, route, FLIGHT } from '../src/rack.ts'
import { Gesture } from '../src/motion.ts'

const browser = await chromium.launch({ channel: 'chrome' })
const url = pathToFileURL(resolve('build/Prism.html')).href
try {
  const p = await browser.newPage({ viewport: { width: 800, height: 520 }, offline: true, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window)
    let n = 0,
      queue = []
    performance.now = () => (n * 1000) / 30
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
  async function open(code) {
    await p.goto('about:blank')
    await p.goto(url + '#' + code)
    await p.waitForFunction(() => document.body.dataset.ready, null, { polling: 100, timeout: 7500 })
    await p.evaluate(() => {
      document.querySelector('#startMotion').click()
      document.querySelector('#dismiss').click()
    })
    await p.addStyleTag({ content: 'header,#lower,#notice,#invite{display:none!important}' })
    await p.evaluate(() => window.step(28))
  }
  const scenes = [[bend], [bend, echo], [bend, mirror, echo], [bend, echo, mirror], [bend, echo, mirror]]
  for (const [i, fx] of scenes.entries()) {
    const code = encode(fresh([layer(src, fx)], [block(16, 0, [18, 35, 25])], 5, 8))
    await open(code)
    if (i === 4) {
      await p.mouse.move(140, 130)
      await p.mouse.down()
      await p.mouse.move(145, 132)
      await p.evaluate(() => window.step(10))
      await p.mouse.up()
      await p.mouse.move(500, 340)
      await p.touchscreen.tap(200, 240)
    }
    await p.evaluate(n => window.step(n), i === 4 ? 70 : 80)
    images.push(await p.screenshot())
    if (i < 4) codes.push(code)
  }
  assert(images[4].equals(images[3]), 'Hover and taps should only operate the controls')
  assert(!images[2].equals(images[3]), 'Effect order did not change the render')

  // A saved path plays in Perform. Dragging takes over but leaves the
  // original path running on the same beat clock, including after release.
  const flight = fresh([layer(block(FLIGHT))])
  const gesture = new Gesture(0, flight.bpm)
  for (let i = 0; i < 96; i++)
    gesture.write(gesture.duration * (i + 0.1) / 96, [-0.8, 0.5 * Math.sin(i * .25), 1])
  const session = await p.context().newCDPSession(p)
  const touch = (type, x, y) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: x === undefined ? [] : [{ x, y }],
  })
  let idle, loop, resumed
  for (const input of ['idle', 'loop', 'mouse', 'touch']) {
    flight.loop = input === 'idle' ? '' : gesture.result()
    const code = encode(flight)
    await open(code)
    if (input === 'mouse') {
      await p.mouse.move(350, 240)
      await p.mouse.down()
      await p.mouse.move(635, 160, { steps: 6 })
    } else if (input === 'touch') {
      await touch('touchStart', 350, 240)
      await touch('touchMove', 635, 160)
    }
    await p.evaluate(() => window.step(24))
    const during = await p.screenshot()
    if (input === 'idle') {
      idle = during
      continue
    }
    if (input === 'loop') {
      loop = during
      assert(!idle.equals(loop), 'Recorded path should steer the flight')
    } else {
      assert(!loop.equals(during), input + ' should override the loop')
      if (input === 'mouse') {
        // Finishing back at the origin is still a drag, never a click.
        await p.mouse.move(350, 240)
        await p.mouse.up()
      } else await touch('touchEnd')
      assert(await p.evaluate(() => document.body.classList.contains('sleep') && !document.fullscreenElement))
    }
    // Let the camera settle for over two seconds. Subpixel residuals of
    // the steering spring can otherwise change a single rasterized edge.
    await p.evaluate(() => window.step(72))
    const after = await p.screenshot()
    if (input === 'loop') resumed = after
    else assert(resumed.equals(after), input + ' release should rejoin the current beat')
    const shared = await p.evaluate(() => {
      document.querySelector('#share').click()
      return document.querySelector('#sheet textarea').value.split('#').at(-1)
    })
    assert.equal(shared, code, 'Playing must not overwrite the recorded loop')
  }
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
    'Compared four stacks. Perform ignores hover and taps, plays saved loops and resumes after mouse and touch steering.',
  )
} finally {
  await browser.close()
}
