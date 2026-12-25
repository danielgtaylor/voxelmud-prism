// Test the installed site over loopback and a second, completely offline page.
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { encode, invitation } from '../src/rack.ts'
import { studies } from '../src/presets.ts'
const root = '/music/prism/'
const types = {
  'index.html': 'text/html; charset=utf-8',
  'manifest.webmanifest': 'application/manifest+json',
  'prism.png': 'image/png',
  'offline.js': 'application/javascript',
}
const marker = '<meta name="prism-offline"'
function checkPortable(html, label) {
  const shell = /<template id="portable" data-shell="([^"]+)"/.exec(html)
  assert(shell, label + ' can export again')
  for (const page of [html, Buffer.from(shell[1], 'base64').toString()])
    assert(!page.includes(marker), label + ' has no hosted marker')
}
let release = ''
const server = createServer((req, res) => {
  const path = req.url === root ? 'index.html' : req.url.slice(root.length)
  if (!req.url.startsWith(root) || !Object.hasOwn(types, path)) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', types[path])
  const body = readFileSync('build/web/' + path)
  res.end(path === 'offline.js' ? body + release : body)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  assert.equal(readFileSync('build/web/index.html', 'utf8').split(marker).length, 2)
  checkPortable(readFileSync('build/Prism.html', 'utf8'), 'portable player')
  const url = 'http://127.0.0.1:' + server.address().port + root
  const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 834, height: 1194 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    window.asked = 0
    navigator.storage.persist = async () => !!++window.asked
  })
  const code = encode(studies.find((s) => s.name === 'Paper dolls').scene)
  page.setDefaultTimeout(8000)
  await page.goto(url + '#' + code)
  await page.waitForSelector('body[data-drawn] #invite')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  assert.equal(page.url(), url)
  await page.tap('#startMotion')
  await page.tap('#dismiss')
  // The status follows a new release while Settings stays open.
  await page.tap('#settings')
  await page.waitForSelector('#offlineStatus:has-text("Ready to use offline")')
  assert.equal(await page.evaluate(() => window.asked), 0, 'opening Prism asks for nothing')
  release = '\n// next release'
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration()).update()
  })
  await page.waitForSelector('#offlineStatus:has-text("Update ready")')
  await page.tap('#close')
  await page.tap('#make')
  await page.tap('[aria-label="Move Mirror up"]')
  await page.tap('#share')
  const changed = await page.inputValue('textarea')
  assert(changed.startsWith('https://prism.voxelmud.com/#m6~'))
  assert.notEqual(changed.split('#')[1], code)
  await page.tap('#close')
  await page.tap('#perform')
  await page.waitForSelector('.watching:not(.sleep) #dock')
  await page.touchscreen.tap(120, 145)
  await page.waitForSelector('.sleep #art')
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
  await page.touchscreen.tap(200, 245)
  await page.waitForSelector('#dock')
  await page.tap('#scenes')
  await page.tap('.library .shelf:nth-child(2) .tile')
  await page.waitForTimeout(300)
  await page.tap('#heart')
  assert.equal(await page.evaluate(() => window.asked), 1, 'a favorite asks the browser to keep it')
  await ctx.setOffline(true)
  await page.reload()
  await page.waitForSelector('body[data-drawn] #play')
  assert.equal(await page.textContent('#title'), studies[1].name)
  await page.tap('#scenes')
  await page.tap('.tabs button:has-text("Drafts")')
  await page.tap('.library .shelf:nth-child(2) button')
  await page.tap('#share')
  assert.equal(await page.inputValue('textarea'), changed)
  await page.tap('#close')
  await page.tap('#source')
  await page.tap('#tempo')
  await page.tap('button:has-text("Half")')
  await page.tap('#close')
  await page.keyboard.press('Control+z')
  await page.tap('#share')
  assert.equal(await page.inputValue('textarea'), changed)
  await page.tap('#close')
  await page.tap('#make')
  await page.focus('[aria-label="Bypass Mirror"]')
  await page.keyboard.press('Enter')
  assert.equal(
    await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
    'Enable Mirror',
  )
  await page.keyboard.press('Enter')
  await page.tap('#perform')
  await page.waitForSelector('.watching:not(.sleep) #dock')
  await page.touchscreen.tap(120, 145)
  await page.waitForSelector('.sleep #art')
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
  await page.touchscreen.tap(200, 245)
  await page.waitForSelector('#dock')
  await page.tap('#play')
  await page.waitForSelector('#play[aria-label="Stop Sunroof"]')
  await page.tap('#play')
  await page.goto(url + '#' + code + '!' + (Date.now() + 2200))
  await page.tap('#startMotion')
  await page.waitForSelector('#invite', { state: 'hidden', timeout: 4500 })
  await page.waitForSelector('#notice:has-text("Go!")')
  await page.reload()
  await page.waitForSelector('body[data-drawn] #play')
  assert.equal(await page.isVisible('#invite'), false)
  // Serve the deployment in memory, including its nested path. Both
  // browser profiles are isolated, with all requests intercepted locally.
  const address = 'https://prism.example.test/music/prism/'
  async function openHosted(url) {
    const profile = await browser.newContext({ serviceWorkers: 'block' })
    await profile.route('**/*', (route) => {
      const { href } = new URL(route.request().url())
      if (!href.startsWith(address)) return route.abort()
      const path = href.slice(address.length).split('#')[0] || 'index.html'
      if (!Object.hasOwn(types, path)) return route.abort()
      return route.fulfill({ contentType: types[path], body: readFileSync('build/web/' + path) })
    })
    const p = await profile.newPage()
    p.setDefaultTimeout(7000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(url)
    await p.waitForSelector('body[data-drawn] #play')
    return p
  }
  const author = await openHosted(address)
  await author.click('#share')
  await author.click('.shareOptions summary')
  const download = author.waitForEvent('download')
  await author.click('button:has-text("Save playable page")')
  checkPortable(readFileSync(await (await download).path(), 'utf8'), 'exported player')
  await author.click('#close')
  await author.click('#scenes')
  await author.click('.library .shelf:nth-child(7) .tile')
  await author.click('#share')
  await author.click('.switch button:text-is("Code")')
  assert.equal(await author.inputValue('textarea'), encode(studies[6].scene))
  await author.click('.switch button:text-is("Link")')
  assert(await author.isVisible('.countdown'))
  await author.click('.countdown')
  const invite = await author.inputValue('textarea')
  assert(invite.startsWith(address + '#' + encode(studies[6].scene) + '!'))
  const friend = await openHosted(invite)
  await friend.waitForSelector('#invite')
  assert.equal(await friend.textContent('#title'), studies[6].name)
  assert.equal(friend.url(), address)
  await friend.click('#share')
  assert.equal(await friend.inputValue('textarea'), invite)
  const title = 'Sunset 🌅 #2 <i>sky</i>'
  await author.check('#includeTitle')
  await author.fill('[aria-label="Title to share"]', title)
  const named = await author.inputValue('textarea')
  assert.equal(named.split('#').at(-1), invite.split('#').at(-1))
  assert.equal(invitation(named).title, title)
  const namedPlayer = await openHosted(named)
  assert.equal(await namedPlayer.textContent('#title'), title)
  assert.equal(namedPlayer.url(), address)
  await namedPlayer.click('#share')
  assert.equal(await namedPlayer.inputValue('textarea'), invite, 're-sharing a title requires opt-in')
  await namedPlayer.close()
  await friend.click('button:has-text("Open code")')
  await friend.fill('textarea', named.slice(address.length + 1))
  await friend.waitForSelector('.sceneCheck canvas')
  assert.equal(await friend.textContent('.sceneCheck strong'), title)
  assert.equal(await friend.locator('.sceneCheck strong i').count(), 0)
  await friend.click('button:text-is("Open scene")')
  await friend.waitForSelector('#invite')
  assert.equal(await friend.textContent('#title'), title)
  console.log('Hosted edition shared a fragment and timer in two isolated profiles')
  assert.deepEqual(errors, [])
  console.log(
    'Passed offline launch, nested path, invite, recovery, touch, keyboard, tempo undo and countdown',
  )
} finally {
  await browser.close()
  server.close()
}
