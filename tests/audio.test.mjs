// Sound source lifecycle with fake browser audio. Nothing is played.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Vite supplies these two imports in the real build.
registerHooks({
  resolve(name, context, next) {
    if (name === 'virtual:worklet' || name.endsWith('?inline'))
      return { url: 'stub:' + encodeURIComponent(name), shortCircuit: true }
    return next(name, context)
  },
  load(url, context, next) {
    if (url.startsWith('stub:'))
      return { format: 'module', source: 'export default ""', shortCircuit: true }
    return next(url, context)
  },
})

const session = { type: 'auto' }
let denied = false,
  players = [],
  micSession = ''
const define = (target, key, value) =>
  Object.defineProperty(target, key, { value, configurable: true, writable: true })
const node = () => ({ connect: (next) => next, disconnect() {} })
const track = { readyState: 'live', stop() {}, getSettings: () => ({}) }

define(globalThis, 'window', { addEventListener() {} })
define(navigator, 'audioSession', session)
define(navigator, 'mediaDevices', {
  async getUserMedia() {
    micSession = session.type
    return { getTracks: () => [track], getAudioTracks: () => [track], getVideoTracks: () => [] }
  },
})
define(globalThis, 'AudioBufferSourceNode', class {})
define(globalThis, 'AudioContext', class {
  state = 'running'
  sampleRate = 48000
  currentTime = 0
  destination = {}
  async resume() {}
  async suspend() {}
  createAnalyser() {
    return { ...node(), frequencyBinCount: 1024 }
  }
  createGain() {
    return { ...node(), gain: { value: 0 } }
  }
  createMediaElementSource() {
    return node()
  }
  createMediaStreamSource() {
    return node()
  }
})
define(globalThis, 'Audio', class extends EventTarget {
  currentTime = 0
  src = ''
  constructor() {
    super()
    players.push(this)
  }
  async play() {
    if (denied) throw new DOMException('A tap is required', 'NotAllowedError')
    this.dispatchEvent(new Event('loadedmetadata'))
  }
  pause() {}
  load() {}
  removeAttribute() {}
})

const { Sound } = await import('../src/audio.ts')
const song = new File(['song'], 'Song.wav', { type: 'audio/wav' })
const refused = 'Tap Play to start your song.'
function setup() {
  denied = false
  players = []
  session.type = 'auto'
  const sound = new Sound(),
    errors = []
  sound.onerror = (message) => errors.push(message)
  return { sound, errors }
}

test('an interrupted song resumes in place, while a stopped song starts over', async () => {
  const { sound } = setup()
  await sound.play('file', song)
  assert(sound.active)
  players[0].currentTime = 40
  const at = sound.position
  assert.equal(at, 40)
  sound.stop()
  assert.equal(sound.position, 0)
  await sound.play('file', undefined, at)
  assert.equal(sound.title, song.name)
  assert.equal(players[1].currentTime, 40)
  sound.stop()
  await sound.play('file')
  assert.equal(players[2].currentTime, 0)
})

test('a refused Play keeps the song and its place, and waits for another tap', async () => {
  const { sound, errors } = setup()
  denied = true
  await sound.play('file', song, 12)
  assert(!sound.active && !sound.pending)
  assert.equal(sound.kind, 'file')
  assert.equal(sound.title, song.name)
  assert.deepEqual(errors, [refused])
  assert.equal(players.length, 1, 'no automatic retry')
  denied = false
  await sound.play('file')
  assert(sound.active)
  assert.equal(players[1].currentTime, 12)
})

test('the audio session follows the source and lets go when it stops', async () => {
  const { sound } = setup()
  await sound.play('file', song)
  assert.equal(session.type, 'playback')
  await sound.play('mic')
  assert.equal(micSession, 'play-and-record', 'set before asking for the mic')
  assert(sound.active)
  sound.stop()
  assert.equal(session.type, 'auto')
})
