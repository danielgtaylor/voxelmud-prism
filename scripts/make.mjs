// Run after npm run build. Isolated Chrome profiles, no live input or network.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { studies } from '../src/presets.ts'
import { block, encode, fresh, layer, route } from '../src/rack.ts'

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
const url = pathToFileURL(resolve('build/Prism.html')).href
const errors = []
async function open(width, height, hasTouch = false, initial = studies.find(s => s.name === 'Candy coil').scene) {
  const p = await browser.newPage({ viewport: { width, height }, hasTouch, offline: true })
  p.on('pageerror', e => errors.push(e.message))
  p.setDefaultTimeout(7000)
  await p.goto(url + '#' + encode(initial))
  await p.waitForSelector('body[data-drawn] #make')
  await p.click('#startMotion')
  await p.click('#make')
  return p
}
async function scene(p) {
  await p.getByRole('button', { name: /Share scene or export/ }).click()
  assert.match(await p.innerText('#sheet'), /Music and mic audio stay here/)
  await p.click('.switch button:text-is("Code")')
  const code = await p.inputValue('textarea')
  await p.click('#close')
  return code
}
async function fits(p, selector) {
  const result = await p.locator(selector).evaluateAll(nodes => nodes
    .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
    .map(el => el.id || el.textContent))
  assert.deepEqual(result, [], 'Horizontal overflow in ' + selector)
}
async function targets(p, selector) {
  const small = await p.locator(selector).evaluateAll(els => els.filter(e =>
    e.offsetWidth && (e.offsetHeight < 44 || e.offsetWidth < 44)).map(e => e.getAttribute('aria-label') ?? e.textContent))
  assert.deepEqual(small, [], selector)
}
async function comparison(p) {
  await p.waitForSelector('dialog.exampleSheet[open]')
  await p.waitForFunction(() => {
    const tiles = [...document.querySelectorAll('.exampleStill canvas')]
    return tiles.length === 2 && tiles.every(c => c.getContext('2d')
      .getImageData(0, 0, c.width, c.height).data.some((n, i) => i % 4 !== 3 && n > 40))
  })
  const [a, b] = await p.locator('.exampleStill canvas').evaluateAll(tiles => tiles.map(c => c.toDataURL()))
  assert(a !== b, 'Different values should produce different pictures')
  await fits(p, 'dialog, #sheet, .exampleStill')
}
const rack = '#studio, #editbar, #layerbar, #editor, .inside, .stacktitle, .knob, .vm-caption, .vm-source-name, .vm-depth'
const link = '[aria-label="Link Density · Off"]'
try {
  const p = await open(720, 540)
  const before = await scene(p)
  await fits(p, rack)
  await p.getByRole('button', { name: 'Save scene on this device' }).click()
  assert.match(await p.innerText('#sheet'), /all masks, drawings and links.*only the active mask/s)
  await p.click('#close')
  const tips = p.getByRole('button', { name: /Density tips.*Torus/ })
  await tips.press('Enter')
  await comparison(p)
  assert.deepEqual(await p.locator('.exampleStill strong').allTextContents(), ['Density 15%', 'Density 85%'])
  await p.keyboard.press('Escape')
  assert(await tips.evaluate(e => e === document.activeElement))
  await tips.press('Space')
  await p.click('button:text-is("Show Density")')
  assert(await p.isVisible('#knob-2:focus'))
  await p.keyboard.press('Tab')
  assert(await p.isVisible(link + ':focus'))
  await p.keyboard.press('Enter')
  assert(await p.isVisible('.mapping .back:focus'))
  await p.keyboard.press('Tab')
  assert(await p.isVisible('.mapping .exampleButton:focus'))
  await p.keyboard.press('Enter')
  await comparison(p)
  await p.click('.exampleActions button:text-is("Done")')
  assert(await p.isVisible('.mapping .exampleButton:focus'))
  assert.equal(await scene(p), before)
  const bounce = p.locator('.sources button:text-is("Bounce")')
  assert(await bounce.evaluate(b => b.getBoundingClientRect().bottom <= document.querySelector('#editor').getBoundingClientRect().bottom))
  await bounce.press('Enter')
  await p.waitForSelector('.linkHead .testing:focus')
  assert(await p.isVisible('[aria-label="Resting value"]'))
  assert(await p.isVisible('[aria-label="Amount"]'))
  assert.match(await p.textContent('.mapping .result'), /^Now \d+%$/)
  const after = await scene(p)
  assert.notEqual(after, before)
  await p.setViewportSize({ width: 800, height: 600 })
  await p.click('.mapping .exampleButton')
  await comparison(p)
  await p.click('#close')
  await p.getByRole('button', { name: 'Test Bounce on Density' }).click()
  await p.waitForSelector('.linkHead .testing')
  assert.equal(await scene(p), after)
  await p.click('#undo')
  assert.equal(await scene(p), before, 'One undo removes just the real link')
  await p.click('.mapping .back')
  await tips.click()
  await p.keyboard.press('Escape')
  await p.click('#redo')
  assert.equal(await scene(p), after, 'Viewing a tip must preserve redo')
  await p.press('#layerbar button:nth-child(2)', 'Enter')
  assert(await p.isVisible('#layerbar button[aria-pressed=true]:focus'))
  await p.close()

  const touch = await open(390, 844, true)
  for (const [width, height] of [[360, 780], [390, 844], [834, 1194]]) {
    await touch.setViewportSize({ width, height })
    await fits(touch, rack)
    await targets(touch, '#studio :is(.stacktitle button, .link, .vm-unlink, .vm-amount, .rail, .exampleButton), #editbar button')
    await touch.tap('.exampleButton')
    await comparison(touch)
    await targets(touch, 'dialog button')
    await touch.tap('#close')
    await touch.tap(link)
    await fits(touch, '#editor, .mapping, .sources button, .linkHead')
    await targets(touch, '.mapping :is(button, .rail)')
    await touch.tap('.sources button:text-is("Bounce")')
    await targets(touch, '.mapping :is(.signalHelp button, .control, summary)')
    await touch.tap('.signalHelp button')
    await touch.tap('.mapping .back')
  }
  await touch.close()

  // Exercise every other comparison, including upper layers with Blend,
  // alongside two long source labels and full signed amounts at 360px.
  const weave = route(route(block(1, 9), 2, 41, -100), 2, 44, 100)
  const all = fresh([
    layer(weave, [block(5), block(4), block(6), block(21)]),
    layer(block(39, 0)), layer(block(39, 1)), layer(block(2, 9)),
  ])
  const sample = await open(360, 780, true, all)
  const original = await scene(sample)
  assert.equal(await sample.locator('.knob:has(#knob-2) .vm-source').count(), 2)
  for (const [i, label] of ['Count', 'Folds', 'Twist', 'Columns', 'Block size', 'Windows', 'Density', 'Spokes'].entries()) {
    if (i > 4) {
      await sample.tap('#layerbar button:nth-child(' + (i - 3) + ')')
      assert(await sample.isVisible('[aria-label="Layer blend"]'))
    } else if (i) await sample.tap('#card-' + i + ' .cardTitle')
    await fits(sample, rack)
    await sample.tap('.exampleButton')
    await comparison(sample)
    await sample.tap('button:text-is("Show ' + label + '")')
    assert.equal(await sample.getAttribute('.knob input:focus', 'aria-label'), label)
  }
  assert.equal(await scene(sample), original)
  assert.deepEqual(errors, [])
  console.log('Make: compact layout, isolated examples, keyboard, link pulse, undo/redo, disclosures and emulated touch passed.')
} finally {
  await browser.close()
}
