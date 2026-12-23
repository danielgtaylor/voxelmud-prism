// One short end-to-end remix. Only Sunroof plays in the temporary profile.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { decode, BOUNCE } from '../src/rack.ts'
import { studies } from '../src/presets.ts'
mkdirSync('build/qa', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 920 }, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.setDefaultTimeout(6000)
  const click = (s) => p.click(s)
  const shot = async (name) => {
    await p.waitForTimeout(240)
    await p.screenshot({ path: 'build/' + name + '.png' })
  }
  const url = pathToFileURL(resolve('build/Prism.html')).href
  await p.goto(url)
  await p.waitForSelector('body[data-drawn] #play')
  assert.equal(await p.textContent('#title'), 'Hyperbloom')
  await shot('First')
  await click('#play')
  await p.waitForSelector('#play[aria-label="Stop Sunroof"]')
  assert.equal(await p.textContent('#drift'), 'Pinned')
  await click('#settings')
  const saver = p.getByRole('button', { name: /^Energy saver/ })
  await saver.click()
  assert.equal(await saver.getAttribute('aria-pressed'), 'true')
  await saver.click()
  await click('#close')
  const tunnel = studies.find((s) => s.name === 'Hyperbloom')
  await click('#drift')
  assert.equal(await p.textContent('#drift'), 'Auto')
  await click('#make')
  assert.equal(await p.textContent('#drift'), 'Pinned')
  await p.waitForSelector('#timing:enabled')
  await click('#timing')
  await p.waitForSelector('#timing[aria-pressed="true"]')
  // The live fill, saved value and both links share one control.
  // Adding a link must never push a label or a value above the midpoint.
  async function checkRails() {
    const offsets = await p.locator('#editor .rail').evaluateAll((rails) => {
      const center = (el) => {
        const rect = el.getBoundingClientRect()
        return rect.top + rect.height / 2
      }
      return rails.flatMap((rail) =>
        [...rail.querySelectorAll('.vm-caption, output')].map((el) => center(el) - center(rail)),
      )
    })
    assert.ok(offsets.length && offsets.every((offset) => Math.abs(offset) < 1), 'centered slider text')
  }
  await checkRails()
  // A swipe that starts on a slider should scroll without editing.
  const touch = await p.context().newCDPSession(p)
  const knob = p.locator('#knob-1')
  const start = await knob.inputValue()
  const swipe = async (dx, dy) => {
    await knob.scrollIntoViewIfNeeded()
    const pos = await knob.boundingBox()
    for (let n = 0; n <= 5; n++) {
      await touch.send('Input.dispatchTouchEvent', {
        type: n ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: pos.x + pos.width / 2 + dx * n, y: pos.y + pos.height / 2 + dy * n }],
      })
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe(0, -18)
  assert.equal(await knob.inputValue(), start)
  assert.equal(await p.textContent('#title'), tunnel.name)
  await p.locator('#editor').evaluate((e) => (e.scrollTop = 0))
  await p.waitForTimeout(220)
  await swipe(8, 0)
  assert.notEqual(await knob.inputValue(), start)
  assert(await p.isVisible('#readout'))
  await click('#undo')
  assert.equal(await knob.inputValue(), start)
  // A linked slider keeps its guide even when the pointer is elsewhere.
  const target = p.locator('.knob:has(#knob-0)')
  const height = (await target.boundingBox()).height
  const rail = target.locator('.rail')
  const guide = await rail.evaluate((el) => {
    const line = getComputedStyle(el, '::before')
    const base = getComputedStyle(el, '::after')
    return {
      visible: line.content !== 'none' && Number(line.opacity) > 0,
      offset: parseFloat(line.left) + parseFloat(line.width) / 2 - parseFloat(base.width),
    }
  })
  assert.ok(guide.visible && Math.abs(guide.offset) < 1, 'guide meets the saved value')
  await p.waitForFunction(() => {
    const rail = document.querySelector('#knob-0').parentElement
    const fill = rail.querySelector('.vm-live').getBoundingClientRect().width
    return Math.abs(fill - parseFloat(getComputedStyle(rail, '::after').width)) > 1
  })
  await click('.oscTabs button:has-text("Audio")')
  // A second link can be adjusted and removed without opening the inspector.
  await p.locator('.audioBank button:text-is("Chord")').dragTo(target)
  await target.locator('.vm-band-1').waitFor({ state: 'attached' })
  await checkRails()
  assert.equal((await target.boundingBox()).height, height)
  const chord = target.locator('.vm-source .vm-amount').filter({ hasText: 'Chord' })
  const order = () => target.locator('.vm-source-name').allTextContents()
  const box = await chord.boundingBox()
  await p.mouse.move(box.x + 22, box.y + 20)
  await p.mouse.down()
  await p.mouse.move(box.x - 33, box.y + 20, { steps: 5 })
  assert.deepEqual(await order(), ['Bounce', 'Chord'])
  assert.equal(await rail.getAttribute('data-vm-source'), '1')
  assert.equal(await target.locator('.vm-travel.vm-stacked').count(), 0)
  await p.mouse.up()
  assert.deepEqual(await order(), ['Chord', 'Bounce'])
  assert.match(await chord.innerText(), /-20%/)
  await chord.press('Delete')
  assert.deepEqual(await order(), ['Bounce'])
  await click('#undo')
  await click('#undo')
  await click('#undo')
  assert.equal(await p.textContent('#title'), tunnel.name)
  await click('.audioBank button:has-text("Bounce")')
  await shot('qa/SoundRoutes')
  await click('#sheet button:has-text("Tunnel")')
  await click('.mapping .back')
  await click('.inside .switch button:has-text("Hall")')
  await shot('qa/Tunnel')
  await click('#undo')
  assert.equal(await p.textContent('#title'), tunnel.name)
  await click('#scenes')
  assert.equal(await p.locator('.library .tile').count(), studies.length)
  assert.equal(await p.locator('.library .tile img').count(), studies.length)
  await p.locator('.library .tile img').first().evaluate((image) => image.decode())
  await shot('Scenes')
  await click('.presetFilters button:has-text("Ink")')
  await click('.library .tile:has-text("Cut paper")')
  await click('button:has-text("Change source")')
  await p.waitForFunction(() => {
    const tile = document.querySelector('.chooser .tile canvas')
    return tile?.getContext('2d').getImageData(12, 12, 1, 1).data[3] > 0
  })
  await click('.chooser .tile:has-text("Marble")')
  await click('.auditionBar .quiet')
  assert(await p.isDisabled('.audition .apply'))
  await click('.auditionBar .quiet')
  await click('.audition .apply')
  await click('#share')
  await click('.switch button:text-is("Code")')
  const swap = decode(await p.inputValue('textarea'))
  const paper = studies.find((s) => s.name === 'Cut paper').scene.layers[0]
  assert.deepEqual(swap.layers[0].fx, paper.fx)
  assert.deepEqual(swap.layers[0].source.routes, paper.source.routes.slice(0, 10))
  await click('#close')
  await click('#undo')
  await click('button:has-text("Palettes")')
  await click('.palettes button:has-text("Geode")')
  await click('.audition .apply')
  await click('#undo')
  await click('.cardTitle:has-text("Scan")')
  await click('.inside .switch button:has-text("Rings")')
  await p.waitForTimeout(550)
  await shot('qa/Scan')
  await click('#share')
  const link = await p.inputValue('textarea')
  await click('.switch button:text-is("Code")')
  const code = await p.inputValue('textarea')
  assert.equal(link, 'https://prism.voxelmud.com/#' + code)
  const scan = decode(code).layers[0].fx.find((b) => b.id === 30)
  assert.equal(scan.mode, 2)
  assert.equal(scan.routes[0].band, BOUNCE)
  await click('#close')
  await p.setViewportSize({ width: 834, height: 1194 })
  await click('#perform')
  await p.waitForSelector('.sleep #art')
  assert.equal(await p.evaluate(() => !!document.fullscreenElement), false)
  await shot('qa/TabletScan')
  await p.touchscreen.tap(180, 340)
  await click('#make')
  await click('.cardTitle:has-text("Ink")')
  await shot('qa/TabletInk')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('#scenes')
  await click('.presetFilters button:has-text("Pens")')
  await shot('qa/SmallLibrary')
  await click('.library .tile:has-text("Paper dolls")')
  await click('.oscTabs button:has-text("Audio")')
  await click('.audioBank button:has-text("Bounce")')
  await shot('qa/StepRoutes')
  await click('#sheet button:has-text("Advance Stepper")')
  await p.waitForSelector('.modPanel canvas[data-step]')
  assert(await p.evaluate(() => document.body.scrollWidth === innerWidth))
  await p.goto(url + '#' + code)
  await p.waitForSelector('.editing #studio')
  await p.waitForSelector('#notice:has-text("Shared scene")')
  await click('#share')
  assert.equal(await p.inputValue('textarea'), link)
  assert.deepEqual(errors, [])
  console.log(
    'Played Sunroof, traced Bounce, changed Tunnel and Scan, opened the Stepper on touch, shared and reopened.',
  )
} finally {
  await browser.close()
}
