import { renderer } from '../../src/renderer.ts'
import { Sound } from '../../src/audio.ts'
import { clamp } from '../../src/rack.ts'
import { advance, draw, resetMotion, scene, finishes } from './rig.js'
const el = (id) => document.getElementById(id)
const view = el('view'),
  sound = new Sound()
const meter = el('meter').getContext('2d')
const mode = { path: 0, motion: 1, finish: 1 }
let gpu,
  reset = true,
  dirty = true,
  last = 0,
  file
const tips = [
  'The path springs back as each hit fades.',
  'Stronger hits carry the path farther. It keeps that distance.',
  'Each strong hit advances one pose. The path stays there until the next hit.',
]
function hint() {
  el('hint').textContent = sound.active
    ? tips[mode.motion]
    : 'Press play, then switch between Follow, Coast and Step.'
}
for (const id of Object.keys(mode)) {
  const choices = [...el(id).children]
  const select = (i) => {
    if (mode[id] !== i) dirty = reset = true
    mode[id] = i
    for (const [j, btn] of choices.entries()) btn.setAttribute('aria-pressed', String(i === j))
    scene.master = finishes[mode.finish]
    hint()
  }
  for (const [i, btn] of choices.entries()) btn.onclick = () => select(i)
  select(mode[id])
}
function transport() {
  const on = sound.active || sound.pending
  el('playIcon').setAttribute('d', on ? 'M5 5H19V19H5Z' : 'M6 3L21 12L6 21Z')
  el('song').textContent = sound.pending ? 'Loading…' : file?.name || 'Sunroof'
  const label = (on ? 'Stop ' : 'Play ') + (file?.name || 'Sunroof')
  el('play').setAttribute('aria-label', label)
  el('play').title = label
  el('rewind').disabled = !gpu || !!sound.pending
  hint()
  dirty = true
}
function restart() {
  reset = dirty = true
  resetMotion()
  return sound.play(file ? 'file' : 'demo', file)
}
function toggle() {
  if (sound.active || sound.pending) sound.stop()
  else restart()
}
el('play').onclick = toggle
el('rewind').onclick = restart
el('open').onclick = () => el('file').click()
el('file').onchange = () => {
  const chosen = el('file').files[0]
  if (!chosen) return
  el('file').value = ''
  file = chosen
  restart()
}
sound.onstate = transport
sound.onerror = (message) => {
  file = undefined
  transport()
  el('hint').textContent = message
}
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body && gpu && !e.repeat) {
    e.preventDefault()
    toggle()
  }
})
window.addEventListener('resize', () => {
  reset = dirty = true
})
window.addEventListener('pagehide', () => sound.stop())
function render(time) {
  const dt = clamp((time - last) / 1000, 0.001, 0.06)
  last = time
  if ((sound.active || dirty) && !document.hidden) {
    const signals = sound.levels(time)
    const knobs = advance(signals, dt, sound.active)
    draw(
      gpu,
      view.clientWidth / view.clientHeight,
      mode.path,
      mode.motion,
      dt,
      knobs,
      sound.bank.spectrum,
      reset,
    )
    reset = dirty = false
    meter.clearRect(0, 0, 110, 48)
    for (let i = 0; i < 14; i++) {
      const h = 4 + 38 * sound.bank.spectrum[4 * i]
      meter.fillStyle = i < 4 ? '#c7fb81' : '#b0aec0'
      meter.fillRect(2 + i * 8, 24 - h / 2, 4, h)
    }
  }
  requestAnimationFrame(render)
}
function error(message) {
  el('err').hidden = false
  el('err').textContent = message
  sound.stop()
}
renderer(view, error)
  .then((r) => {
    gpu = r
    el('play').disabled = el('open').disabled = false
    transport()
    requestAnimationFrame(render)
  })
  .catch((e) => error(e.message))
