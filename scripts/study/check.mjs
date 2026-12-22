import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('build/qa', { recursive: true })
const b = await chromium.launch({ channel: 'chrome' })
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 820 } })
  const err = []
  p.on('pageerror', (e) => {
    console.log(e.message)
    err.push(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      console.log(m.text().slice(0, 360))
      err.push(m.text())
    }
  })
  const shot = async (name) => {
    await p.waitForTimeout(410)
    await p.screenshot({ path: 'build/qa/study-' + name + '.png' })
  }
  await p.goto(pathToFileURL(resolve('build/Motion-study.html')).href)
  p.setDefaultTimeout(6000)
  await p.waitForSelector('#play:enabled')
  await shot('first')
  await p.click('#play')
  await p.waitForSelector('[aria-label="Stop Sunroof"]')
  await p.waitForTimeout(2900)
  await shot('start')
  const pick = async (id, n) => p.click('#' + id + ' button:nth-child(' + n + ')')
  for (const [i, v] of [
    [1, 1],
    [2, 3],
    [3, 2],
  ]) {
    await pick('path', i)
    await pick('finish', v)
    await pick('motion', i)
    await shot('item' + i)
  }
  for (const [width, height] of [
    [834, 1194],
    [1024, 768],
    [390, 844],
    [780, 390],
    [568, 320],
    [768, 600],
    [667, 375],
  ]) {
    await p.setViewportSize({ width, height })
    await shot(width)
    assert.deepEqual(await p.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]), [
      width,
      height,
    ])
    assert.equal(
      await p
        .locator('.group button')
        .evaluateAll((btns) => btns.every((b) => b.scrollWidth <= b.clientWidth && b.clientHeight >= 44)),
      true,
    )
  }
  await p.click('#rewind')
  await p.waitForSelector('[aria-label="Stop Sunroof"]')
  await p.click('#play')
  await p.waitForSelector('[aria-label="Play Sunroof"]')
  await p.setInputFiles('#file', 'media/sunroof.wav')
  await p.waitForSelector('[aria-label="Stop sunroof.wav"]')
  await p.waitForTimeout(400)
  assert.equal(await p.locator('#err').isVisible(), false)
  assert.deepEqual(err, [])
  console.log('OK')
} finally {
  await b.close()
}
