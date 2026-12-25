// Close Chrome completely between visits. Only this test's temporary profile
// is reused, so a reload or a previous QA run cannot supply the missing masks.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { decode, lfoID } from '../src/rack.ts'

const profile = await mkdtemp(join(tmpdir(), 'prism-projects-'))
const errors = []
const url = pathToFileURL(resolve(process.argv[2] ?? 'build/Prism.html')).href
let context, page
async function launch() {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome', viewport: { width: 1280, height: 900 }, offline: true,
  })
  page = context.pages()[0]
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('body[data-drawn] #make')
  await page.click('#make')
}
const click = selector => page.click(selector)
const mask = label => page.selectOption('select[aria-label="Apply to"]', { label })
const effect = code => decode(code).layers[0].fx[0]
async function code() {
  await click('#share')
  await click('.switch button:text-is("Code")')
  const result = await page.inputValue('textarea')
  await click('#close')
  assert(decode(result))
  return result
}
async function link(label, source) {
  await click('[aria-label="Link ' + label + ' · Off"]')
  await click('.mapping .sources button:text-is("' + source + '")')
  await click('.mapping .back')
}
async function save(name) {
  await click('#save')
  assert.match(await page.textContent('#sheet'), /all masks/)
  await page.fill('[aria-label="Scene name"]', name)
  await click('button:text-is("Save a copy")')
}
async function open(group, name) {
  await click('#scenes')
  await click('.tabs button:text-is("' + group + '")')
  await click('.library .tile:has-text("' + name + '")')
  await click('.cardTitle:has-text("Shockwave")')
}

try {
  await launch()
  await click('#scenes')
  await click('.presetFilters button:text-is("Learn")')
  await click('.library .tile:has-text("Star struck")')
  await click('.cardTitle:has-text("Shockwave")')
  await mask('Paint')
  await page.locator('.stencil').click({ position: { x: 24, y: 35 } })
  await page.press('#knob-10', 'ArrowLeft')
  await link('Brush zoom', 'LFO 1')
  const painting = await code()
  assert(effect(painting).paint.some(Boolean))
  assert.equal(effect(painting).routes.at(-4).base, 49)
  assert.equal(effect(painting).routes.at(-4).band, lfoID(0))
  await mask('Inside circle')
  await page.press('#knob-10', 'ArrowRight')
  await link('Radius', 'LFO 2')
  await click('#share')
  assert.match(await page.textContent('.shareWarning'), /Only active masks/)
  await click('#close')
  const circle = await code()
  assert.equal(effect(circle).routes.at(-4).base, 51)
  assert.equal(effect(circle).routes.at(-4).band, lfoID(1))
  await save('One mark')
  await click('#heart')

  // Same active code, different inactive drawing. Keep both copies.
  await mask('Paint')
  await page.locator('.stencil').click({ position: { x: 90, y: 23 } })
  const second = await code()
  assert.notDeepEqual(effect(second).paint, effect(painting).paint)
  await mask('Inside circle')
  assert.equal(await code(), circle)
  assert.equal(await page.getAttribute('#heart', 'aria-pressed'), 'false')
  await save('Two marks')
  await click('#perform') // Flush the draft before process exit.
  await context.close()
  await launch()
  assert.equal(await page.textContent('#title'), 'Two marks')
  await click('.cardTitle:has-text("Shockwave")')
  assert.equal(await code(), circle)
  await mask('Paint')
  assert.equal(await code(), second)
  await click('#undo')
  assert.equal(await code(), circle)
  await click('#redo')
  assert.equal(await code(), second)
  await click('#newScene')
  await open('My scenes', 'Two marks')
  await mask('Paint')
  assert.equal(await code(), second)
  await open('Favorites', 'One mark')
  assert.equal(await code(), circle)
  await mask('Paint')
  assert.equal(await code(), painting)
  await mask('Inside circle')

  // An imported code has no access to matching local artwork. Undo restores it.
  await click('#scenes')
  await click('button:text-is("Open code")')
  await page.fill('textarea', circle)
  await click('button:text-is("Open scene")')
  await click('.cardTitle:has-text("Shockwave")')
  assert.equal(await code(), circle)
  await mask('Paint')
  const imported = effect(await code())
  assert(!imported.paint.some(Boolean))
  assert.equal(imported.routes.at(-4).band, 0)
  await click('#undo')
  await click('#undo')
  await mask('Paint')
  assert.equal(await code(), painting)
  await mask('Inside circle')
  await click('.oscTabs button:text-is("LFO 1")')
  await click('[aria-label="Remove LFO 1"]')
  assert.match(await page.textContent('#sheet'), /inactive masks/)
  await click('#sheet button:text-is("Remove")')
  assert.equal(effect(await code()).routes.at(-4).band, lfoID(0))
  await mask('Paint')
  const removed = effect(await code())
  assert.deepEqual(removed.paint, effect(painting).paint)
  assert.equal(removed.routes.at(-4).band, 0)

  // With every mask inactive this looks identical to the built-in preset.
  // New must still branch and keep the unsaved project in Drafts.
  await open('My scenes', 'Two marks')
  await mask('Everywhere')
  await click('#newScene')
  await open('Drafts', 'Star struck')
  await mask('Paint')
  assert.equal(await code(), second)
  await mask('Inside circle')
  assert.equal(await code(), circle)
  assert.deepEqual(errors, [])
  console.log('Passed Chrome restart, drafts, two local copies, favorites, undo/redo, code import and LFO removal.')
} finally {
  await context?.close()
  await rm(profile, { recursive: true, force: true })
}
