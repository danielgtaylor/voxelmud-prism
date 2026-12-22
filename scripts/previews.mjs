// Generate once when changing the presets or renderer. Ordinary builds, including
// Pages, can use the checked-in WebP images without a GPU or a browser.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { original } from '../src/library.ts'

const { outputFiles } = await build({
  stdin: {
    resolveDir: resolve('src'),
    contents: "export { renderer } from './renderer.ts'; export { decode } from './rack.ts'",
  },
  bundle: true,
  write: false,
  globalName: 'rig',
  loader: { '.wgsl': 'text' },
})
mkdirSync('build/qa', { recursive: true })
const file = resolve('build/qa/previews.html')
writeFileSync(file, '<!doctype html><canvas width="160" height="99"></canvas>')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('Validation Error')) errors.push(m.text())
  })
  await page.goto(pathToFileURL(file).href)
  await page.addScriptTag({ content: outputFiles[0].text })
  const images = await page.evaluate(async (codes) => {
    const gpu = await rig.renderer(document.createElement('canvas'))
    const canvas = document.querySelector('canvas')
    const results = codes.map((code) => {
      gpu.thumbnail(canvas, rig.decode(code))
      return canvas.toDataURL('image/webp', 0.68)
    })
    gpu.destroy()
    return results
  }, original)
  assert.deepEqual(errors, [])
  assert(images.every((s) => s.startsWith('data:image/webp;base64,')))
  assert.equal(new Set(images).size, original.length)
  const previews = Object.fromEntries(original.map((code, i) => [code, images[i]]))
  writeFileSync('media/previews.json', JSON.stringify(previews, null, 2) + '\n')
  console.log('Rendered', images.length, 'preset previews')
} finally {
  await browser.close()
}
