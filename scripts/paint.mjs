// Paint actual overlapping dabs in the shipping renderer. Run separately
// from the fast unit tests with node scripts/paint.mjs.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

mkdirSync('build/qa', { recursive: true })
writeFileSync('build/qa/paint.html', '<!doctype html><canvas width="1190" height="570"></canvas>')
const { outputFiles } = await build({
  stdin: {
    resolveDir: resolve('src'),
    contents: `export {renderer} from './renderer.ts'
      export {Knobs} from './modulation.ts'
      export {studies} from './presets.ts'`,
  },
  bundle: true,
  write: false,
  globalName: 'rig',
  loader: { '.wgsl': 'text' },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('Validation Error')) errors.push(m.text())
  })
  await p.goto(pathToFileURL(resolve('build/qa/paint.html')).href)
  await p.addScriptTag({ content: outputFiles[0].text })
  const { rgb, image, reverse, forward, factory, drip } = await p.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const gpu = await rig.renderer(canvas)
    const { scene } = rig.studies.find((s) => s.name === 'Wet paint')
    const [, yellow, blue] = scene.custom
    scene.master = []
    const knobs = new rig.Knobs()
    const zero = new Float32Array(128)
    const routes = scene.layers[0].source.routes
    // Lock the paper and avoid the opening preview wash.
    for (const i of [1, 3, 11, 13, 14, 15]) knobs.set(routes[i], 0)
    knobs.set(routes[2], 0.06)
    const stamp = (color, x, y, pressure, reset = false) => {
      scene.custom.fill(color)
      gpu.render(scene, 1 / 60, knobs, [x, y, pressure], [], reset, zero, zero, zero, 1, false)
    }
    const page = document.createElement('canvas')
    page.width = canvas.width
    page.height = canvas.height
    const g = page.getContext('2d', { willReadFrequently: true })
    const sample = (x, y) => {
      const bytes = g.getImageData(x - 6, y - 6, 12, 12).data
      const sum = [0, 0, 0]
      for (let i = 0; i < bytes.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += bytes[i + c]
      return sum.map((n) => Math.round(n / 144))
    }
    const center = () => sample(canvas.width / 2, canvas.height / 2)
    const stroke = (left, right, t, x, y) => {
      for (let i = -3; i <= 3; i++) {
        const u = x + 0.033 * i,
          v = y - 0.027 * i + 0.011 * Math.sin(3 * i + x)
        stamp(left, u, v, 1 - t)
        stamp(right, u, v, t)
      }
    }
    const test = (a, b) => {
      stamp(a, 0, 0, 0, true)
      // A second brush crosses the first wash while it is still wet.
      for (const color of [a, b])
        for (let i = -2; i <= 2; i++)
          stamp(color, color === a ? 0.04 * i : 0, color === b ? 0.04 * i : 0, 0.42)
      g.drawImage(canvas, 0, 0)
      return center()
    }
    const drip = test('ffdc12', '2855b9')
    const reverse = test('0000ff', 'ffff00')
    const forward = test('ffff00', '0000ff')
    const factory = test(yellow, blue)
    const rows = [
      ['ffff00', '0000ff'],
      ['ff0000', 'ffff00'],
      ['ff0000', '0000ff'],
    ]
    stamp('ffffff', 0, 0, 0, true)
    const cols = Array.from({ length: 7 }, (_, i) => 85 + 170 * i)
    for (const [i, [a, b]] of rows.entries())
      for (const [j, x] of cols.entries())
        stroke(a, b, j / 6, (x - 595) / 285, (95 + 190 * i - 285) / 285)
    g.drawImage(canvas, 0, 0)
    const rgb = rows.map((_, i) => cols.map((x) => sample(x, 95 + 190 * i)))
    gpu.destroy()
    return { rgb, image: page.toDataURL().split(',')[1], reverse, forward, factory, drip }
  })
  writeFileSync('build/Wet-paint-mixes.png', Buffer.from(image, 'base64'))
  console.log(JSON.stringify({ rgb, reverse, forward, factory, drip }))
  assert.deepEqual(errors, [])
  const [yr, yg, yb] = rgb[0][0]
  assert(Math.min(yr, yg) > 180 && yb < 80, 'unmixed yellow')
  assert(rgb[0][6][2] > 180 && rgb[0][6][0] < 80, 'unmixed blue')
  for (const [r, g, b] of [rgb[0][3], reverse, forward, factory, drip])
    assert(g > Math.max(r, b) + 25, 'yellow + blue → green')
  const [r, g, b] = rgb[1][3]
  assert(r > g + 25 && g > b + 25, 'red + yellow → orange')
  const [red, green, blue] = rgb[2][3]
  assert(Math.min(red, blue) > green + 25, 'red + blue → violet')
} finally {
  await browser.close()
}
