import { FeatureBank } from '../../src/features.ts'
import { Instruments } from '../../src/instruments.ts'
import { StemBank } from '../../src/stems.ts'
import { DSP } from './dsp.mjs'
import quick from '../../media/instruments.txt'
import detail from '../../media/detail.txt'
import demo from '../../media/sunroof.wav'

const rate = 48000,
  hop = 768,
  n = 2048
const $ = (id) => document.getElementById(id)
const names = ['Mix', 'Vocals', 'Drums', 'Bass', 'Guitar', 'Synth', 'Rest']
const colors = ['#c6fa7d', '#edb1ff', '#ffab85', '#71d5ff', '#bbf57d', '#d4adff', '#b6adfa']
const modes = Array.from(document.querySelectorAll('.modes button'))
const rows = names.map((name, i) => {
  const row = document.createElement('button')
  row.className = 'strip'
  row.style.setProperty('--ink', colors[i])
  const label = document.createElement('span')
  label.textContent = name
  row.append(label, document.createElement('canvas'))
  $('tracks').append(row)
  row.onclick = () => {
    part = i
    show()
    if (!playing()) play()
  }
  return row
})
let song,
  ctx,
  active,
  part = 0,
  model = 2,
  start = 0,
  cursor = 0,
  duration = 1,
  revision = 0,
  ready = false
let buffers = [],
  cost = []
function playing() {
  return !!active
}
function now() {
  return playing() ? Math.max(0, ctx.currentTime - start) % duration : cursor
}
function stop() {
  if (!active) return
  cursor = now()
  active.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.004)
  active.node.stop(ctx.currentTime + 0.03)
  active = undefined
  $('play').textContent = 'Play'
}
function play() {
  if (!ready) return
  stop()
  ctx ??= new AudioContext()
  ctx.resume().catch(() => {
    $('status').textContent = 'Tap Play to enable audio.'
    stop()
  })
  const node = ctx.createBufferSource()
  const gain = ctx.createGain()
  node.buffer = buffers[model][part]
  node.loop = true
  node.connect(gain).connect(ctx.destination)
  gain.gain.value = 0
  gain.gain.setTargetAtTime(0.68, ctx.currentTime, 0.004)
  start = ctx.currentTime - cursor
  node.start(0, cursor)
  active = { node, gain }
  $('play').textContent = 'Pause'
}
function draw() {
  if (!ready) return
  rows.forEach((row, i) => {
    const canvas = row.lastChild
    canvas.width = canvas.clientWidth * 2
    canvas.height = 96
    const g = canvas.getContext('2d'),
      width = canvas.width
    const samples = buffers[model][i].getChannelData(0)
    g.fillStyle = colors[i]
    for (let x = 0; x < width; x++) {
      let highest = 0
      for (let j = Math.floor((x * samples.length) / width); j < ((x + 1) * samples.length) / width; j++)
        highest = Math.max(highest, Math.abs(samples[j]))
      const h = Math.min(46, Math.sqrt(highest) * 46)
      g.fillRect(x, 48 - h, 1, 1 + 2 * h)
    }
  })
}
function show() {
  if (model === 0 && part === 5) part = 0
  rows[5].hidden = model === 0
  modes.forEach((el, k) => el.setAttribute('aria-pressed', String(model === k)))
  rows.forEach((el, k) => el.setAttribute('aria-pressed', String(k === part)))
  $('caption').textContent = [
    'DSP has no separate synth track. Try Quick or Detail to hear it.',
    'Quick uses a compact neural model trained to follow the larger model. Try it with a bass line.',
    'Detail uses the larger neural model. Try a chorus, then switch between the full mix and the voice.',
  ][model]
  if (ready) {
    $('status').textContent =
      modes[model].textContent +
      '   ·   ' +
      cost[model].toFixed(2) +
      ' ms per 16 ms of audio   ·   ' +
      names[part] +
      (part > 0 ? ' solo' : '')
    draw()
    if (playing()) play()
  }
}
function lock() {
  ready = false
  stop()
  cursor = 0
  buffers = []
  $('play').disabled = $('scrub').disabled = $('position').disabled = true
  rows.forEach((row) => {
    row.disabled = true
    row.lastChild.width = 0
  })
}
const stamp = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
async function prepare() {
  const id = ++revision
  lock()
  const offset = Math.floor(Number($('position').value) * rate)
  const size = Math.min(song.length - offset, 12 * rate)
  duration = size / rate
  const source = new AudioBuffer({ numberOfChannels: 1, length: size, sampleRate: rate })
  source.copyToChannel(song.subarray(offset, offset + size), 0)
  const mix = new Float32Array(size + 2 * n + hop)
  mix.set(song.subarray(offset, offset + size), n)
  const models = [new DSP(), new Instruments(quick), new Instruments(detail, 96)]
  for (const [k, net] of models.entries()) {
    const stem = new StemBank(rate),
      bank = new FeatureBank()
    const tracks = names
      .slice(1)
      .map(() => new AudioBuffer({ numberOfChannels: 1, length: size, sampleRate: rate }))
    const out = tracks.map((t) => t.getChannelData(0))
    let sum = 0,
      count = 0
    for (let j = 0; j < size + n + hop; j += hop) {
      if (j % (100 * hop) === 0) {
        $('status').textContent =
          'Preparing ' + modes[k].textContent + ' · ' + Math.min(100, Math.floor((100 * j) / size)) + '%'
        await new Promise((r) => setTimeout(r, 0))
        if (id !== revision) return
      }
      const window = mix.subarray(j, j + n)
      bank.updatePCM(window, rate, hop / rate)
      const t = performance.now()
      net.update(bank.magnitude, hop / rate)
      stem.update(window, net.masks, hop / rate)
      sum += performance.now() - t
      count++
      // Each returned hop ends one analysis window behind the input.
      const pos = j - n - hop,
        from = Math.max(0, -pos),
        to = Math.min(hop, size - pos)
      if (to > from)
        for (let i = 0; i < out.length; i++) out[i].set(stem.pcm[i].subarray(from, to), pos + from)
    }
    cost[k] = sum / count
    buffers[k] = [source, ...tracks]
  }
  ready = true
  $('play').disabled = $('scrub').disabled = false
  $('position').disabled = song.length <= 12 * rate
  rows.forEach((row) => (row.disabled = false))
  show()
}
function failed() {
  lock()
  $('status').textContent = 'Could not open this audio. Try a local WAV or MP3 file.'
}
async function open(file) {
  const id = ++revision
  lock()
  $('status').textContent = 'Reading on this device…'
  $('title').textContent = file?.name || 'Sunroof · synth demo'
  try {
    const bytes = file
      ? await file.arrayBuffer()
      : Uint8Array.from(atob(demo), (c) => c.charCodeAt(0)).buffer
    const decoded = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes)
    if (id !== revision) return
    song = new Float32Array(decoded.length)
    const channels = Math.min(decoded.numberOfChannels, 2)
    for (let c = 0; c < channels; c++) {
      const samples = decoded.getChannelData(c)
      for (let j = 0; j < samples.length; j++) song[j] += samples[j] / channels
    }
    $('position').max = String(Math.max(0, song.length / rate - 12))
    $('position').value = '0'
    $('offset').textContent = '0:00'
    part = 0
    await prepare()
  } catch {
    if (id === revision) failed()
  }
}
modes.forEach(
  (b, i) =>
    (b.onclick = () => {
      model = i
      show()
    }),
)
$('file').onchange = (e) => {
  const f = e.target.files[0]
  if (f) open(f)
  e.target.value = ''
}
$('demo').onclick = () => open()
$('position').oninput = (e) => ($('offset').textContent = stamp(+e.target.value))
$('position').onchange = () => prepare().catch(failed)
$('play').onclick = () => (playing() ? stop() : play())
$('scrub').oninput = (e) => {
  const was = playing()
  stop()
  cursor = Math.min(duration - 0.00001, +e.target.value * duration)
  if (was) play()
}
window.onresize = draw
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
})
function tick() {
  if (ready) {
    const at = now()
    $('scrub').value = String(at / duration)
    $('time').textContent = stamp(at) + ' / ' + stamp(duration)
    const c = rows[0].lastChild
    $('head').style.left = c.offsetLeft + (c.clientWidth * at) / duration + 'px'
  }
  requestAnimationFrame(tick)
}
tick()
show()
open()
