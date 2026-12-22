// Film a scripted, real-time run of the bundled app in a temporary browser.
// Use three repeats of the same Rift demo WAV for sound. No system recording.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
const browser = await chromium.launch({ channel: 'chrome' })
const frames = []
const length = (48 * 60) / 122
let start
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  await page.addInitScript(() => {
    const original = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.began = Date.now()
      return original.apply(this, a)
    }
  })
  await page.goto(pathToFileURL(resolve('build/Prism.html')).href)
  await page.waitForSelector('body[data-drawn] #play')
  const cdp = await page.context().newCDPSession(page)
  cdp.on('Page.screencastFrame', ({ sessionId, metadata, data }) => {
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    frames.push({ t: metadata.timestamp, bytes: Buffer.from(data, 'base64') })
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1200, maxHeight: 800 })
  await page.waitForTimeout(400)
  await page.click('#play')
  await page.waitForFunction(() => window.began)
  start = await page.evaluate(() => window.began / 1000)
  const until = async (t) => page.waitForTimeout(Math.max(0, (start + t) * 1000 - Date.now()))
  const hide = () => page.mouse.click(500, 250)
  const tile = async (n, time) => {
    await until(time)
    await page.mouse.move(350, 229)
    await page.click('#scenes')
    await page.click('.library .shelf:nth-child(' + n + ') .tile')
    await hide()
  }
  await until(0.58)
  await hide()
  await until(3.8)
  await page.keyboard.press('m')
  await until(5.4)
  await page.click('#layerbar button:nth-child(2)')
  await page.click('#card-1 .cardTitle')
  await until(6.2)
  await page.click('.oscTabs button:has-text("LFO 1")')
  await until(6.82)
  await page.selectOption('[aria-label="LFO shape"]', { label: 'Stepper' })
  await until(7.35)
  const g = await page.locator('.modPanel canvas').boundingBox()
  await page.mouse.move(g.x + 2, g.y + g.height * 0.5)
  await page.mouse.down()
  for (let i = 0; i <= 40; i++) {
    await until(7.38 + i * 0.029)
    await page.mouse.move(g.x + (g.width * i) / 40, g.y + g.height * (0.5 - 0.4 * Math.sin(i * 0.3)))
  }
  await page.mouse.up()
  await until(9.4)
  await page.click('#perform')
  await tile(4, 11.85)
  await tile(5, 15.72)
  await tile(3, 19.65)
  await until(length + 0.1)
  await cdp.send('Page.stopScreencast')
} finally {
  await browser.close()
}
console.log('Captured', frames.length, 'frames, time range', frames[0].t - start, frames.at(-1).t - start)
let cursor = 0
const video = []
for (let i = 0; i < Math.round(length * 30); i++) {
  while (frames[cursor + 1]?.t <= start + i / 30) cursor++
  video.push(frames[cursor].bytes)
}
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    '30',
    '-vcodec',
    'mjpeg',
    '-i',
    'pipe:0',
    '-stream_loop',
    '2',
    '-i',
    'media/sunroof.wav',
    '-af',
    'volume=0.52,afade=t=out:st=23.12:d=0.48',
    '-c:v',
    'libx264',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-shortest',
    'build/Prism.mp4',
  ],
  { input: Buffer.concat(video) },
)
