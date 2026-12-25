import workletSource from 'virtual:worklet'
import song from '../media/sunroof.wav?inline'
import { FeatureBank } from './features.ts'
import { setAudioSession } from './audioSession.ts'
export type Source = 'demo' | 'mac' | 'mic' | 'file' | 'tab'
type Bridge = { postMessage: (message: string) => Promise<boolean> }
const handlers = (window as { webkit?: { messageHandlers?: { prismAudio?: Bridge; prismShare?: Bridge } } })
  .webkit?.messageHandlers
export const native = handlers?.prismAudio
export const shareFile = handlers?.prismShare
export const tabInput =
  !native && !!navigator.mediaDevices?.getDisplayMedia && /Chrom(e|ium)\//.test(navigator.userAgent)
export const labels: Record<Source, string> = {
  demo: 'Sunroof',
  mac: 'Mac audio',
  mic: 'Room mic',
  file: 'Local song',
  tab: 'Tab audio',
}
export class Sound {
  private ctx?: AudioContext
  private analyser?: AnalyserNode
  private frequencies = new Float32Array(1024)
  private wave = new Float32Array(2048)
  private input?: AudioNode
  private stream?: MediaStream
  private file?: File
  private media?: HTMLAudioElement
  private buffer?: AudioBuffer
  private serial = 0
  // Where a refused resume should pick up on the next Play.
  private cue = 0
  private sourceLife = new AbortController()
  private start = 0
  private last = 0
  private origin = 0
  private gain?: GainNode
  private module?: Promise<void>
  private processor?: AudioWorkletNode
  private packet = 0
  private latched = new Float32Array(5)
  private sampleTime = 0
  private requestWave = false
  set partWave(value: boolean) {
    if (this.requestWave === value) return
    this.requestWave = value
    this.processor?.port.postMessage({ wave: value })
  }
  private paused = false
  // Nothing reads the analysis of a hidden page. The song itself plays on.
  pauseAnalysis(paused: boolean) {
    if (this.paused === paused) return
    this.paused = paused
    this.processor?.port.postMessage({ paused })
  }
  onanalysis = (_values: Float32Array, _dt: number, _wave?: Float32Array, _rate?: number) => {}
  private lastPacketTime = 0
  private latch(time: number, wave: Float32Array | undefined, rate: number) {
    const dt = this.lastPacketTime ? Math.max(0.001, Math.min(0.2, time - this.lastPacketTime)) : 0.016
    this.lastPacketTime = time
    this.onanalysis(this.bank.values, dt, this.requestWave ? wave : undefined, rate)
    this.packet = performance.now()
    for (let j = 0; j < 5; j++) this.latched[j] = Math.max(this.latched[j], this.bank.values[j + 5])
  }
  private async attach(ctx: AudioContext, id: number) {
    if (!ctx.audioWorklet) return
    try {
      if (!this.module) {
        const data = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(workletSource)
        const url = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }))
        this.module = (
          location.protocol === 'file:'
            ? ctx.audioWorklet.addModule(data).catch(() => ctx.audioWorklet.addModule(url))
            : ctx.audioWorklet.addModule(url).catch(() => ctx.audioWorklet.addModule(data))
        ).finally(() => URL.revokeObjectURL(url))
      }
      await this.module
      if (this.serial !== id || !this.input) return
      const node = (this.processor = new AudioWorkletNode(ctx, 'prism-features', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      }))
      if (this.requestWave) node.port.postMessage({ wave: true })
      if (this.paused) node.port.postMessage({ paused: true })
      node.port.onmessage = ({ data }) => {
        if (
          this.serial !== id ||
          !this.active ||
          this.processor !== node ||
          ctx.currentTime - data.time > 0.18
        )
          return
        this.bank.receive(data)
        this.latch(data.time, data.wave, ctx.sampleRate)
      }
      node.onprocessorerror = () => {
        if (this.serial === id) this.detach()
      }
      this.input.connect(node)
      node.connect(ctx.destination)
    } catch {
      this.module = undefined
      if (this.serial === id) this.detach()
    }
  }
  private detach() {
    if (!this.processor) return
    this.processor.port.postMessage('stop')
    this.processor.port.close()
    this.processor.disconnect()
    this.processor = undefined
    this.packet = 0
    this.latched.fill(0)
  }
  volume = 0.55
  bank = new FeatureBank()
  private display = new Float32Array(this.bank.values.length)
  kind: Source = 'demo'
  active = false
  pending = false
  processed = false
  onstate = () => {}
  oninterrupt = () => this.stop()
  onerror = (_message: string) => {}
  constructor() {
    if (!native) return
    window.addEventListener('prismPCM', (event) => {
      if (this.kind !== 'mac' || (!this.active && !this.pending)) return
      const { samples, rate, id } = (event as CustomEvent).detail
      if (
        id !== this.serial ||
        typeof samples !== 'string' ||
        samples.length !== 5464 ||
        !(rate > 0 && rate <= 64000)
      )
        return
      const raw = atob(samples)
      for (let i = 0; i < 2048; i++) {
        const v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8)
        this.wave[i] = ((v << 16) >> 16) / 32768
      }
      const clock = (event as CustomEvent).detail.sampleTime
      if (!Number.isFinite(clock) || clock <= this.sampleTime) return
      // Analyze each 20 ms Mac packet on arrival. A clap can otherwise be
      // overwritten by the next window before a 30 Hz display reads it.
      const dt = this.sampleTime ? clock - this.sampleTime : 0.02
      this.sampleTime = clock
      this.bank.updatePCM(this.wave, rate, Math.min(0.12, Math.max(0.002, dt)))
      this.latch(clock, this.wave, rate)
    })
    window.addEventListener('prismStopped', () => {
      if (this.live && (this.active || this.pending)) this.oninterrupt()
    })
  }
  get builtIn() {
    return this.kind === 'demo'
  }
  get live() {
    return this.kind === 'mic' || this.kind === 'mac' || this.kind === 'tab'
  }
  get title() {
    return this.kind === 'file' && this.file ? this.file.name : labels[this.kind]
  }
  get sourceSignal() {
    return this.sourceLife.signal
  }
  get canRecordSong() {
    return this.kind === 'file' && this.active && !!this.file && !!this.ctx?.createMediaStreamDestination
  }
  // Listen to a recorded take without hearing the live song a second time.
  // Leave the analysis running and the user's volume setting intact.
  previewSong(playing: boolean) {
    const gain = this.gain
    if (this.kind === 'file' && gain)
      gain.gain.setTargetAtTime(playing ? 0 : this.volume, gain.context.currentTime, 0.02)
  }
  // A separate branch before speaker volume. Never request a new input or
  // allow a later source to reach an earlier recording.
  recordSong() {
    const input = this.input
    if (!this.canRecordSong || !this.ctx || !input) return
    const output = this.ctx.createMediaStreamDestination()
    input.connect(output)
    return {
      track: output.stream.getAudioTracks()[0],
      release() {
        input.disconnect(output)
        output.stream.getTracks().forEach((t) => t.stop())
      },
    }
  }
  // Read before stop(), which releases the media element.
  get position() {
    return this.media?.currentTime ?? 0
  }
  get time() {
    if (!this.active) return 0
    if (this.builtIn && this.ctx) return Math.max(0, this.ctx.currentTime - this.start)
    return performance.now() / 1000 - this.origin
  }
  setVolume(v: number) {
    this.volume = v
    if (this.gain) this.gain.gain.setTargetAtTime(v, this.gain.context.currentTime, 0.02)
  }
  stop(clear = false, suspend = true) {
    this.sourceLife.abort()
    this.sourceLife = new AbortController()
    this.serial++
    this.lastPacketTime = 0
    if (this.kind === 'mac' && (this.pending || this.active))
      void native?.postMessage('stop').catch(() => {})
    if (this.input instanceof AudioBufferSourceNode && this.active) this.input.stop()
    this.detach()
    this.input?.disconnect()
    this.input = undefined
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = undefined
    if (this.media) {
      this.media.onerror = null
      this.media.pause()
      URL.revokeObjectURL(this.media.src)
      this.media.removeAttribute('src')
      this.media.load()
      this.media = undefined
    }
    this.analyser?.disconnect()
    this.analyser = undefined
    this.gain?.disconnect()
    this.gain = undefined
    this.pending = this.active = this.processed = false
    this.bank.reset()
    this.display.fill(0)
    this.wave.fill(0)
    this.latched.fill(0)
    this.sampleTime = this.last = this.packet = 0
    if (suspend && this.ctx && this.ctx.state !== 'closed') void this.ctx.suspend().catch(() => {})
    if (suspend) setAudioSession('auto')
    if (this.live || clear) {
      this.kind = 'demo'
      this.file = undefined
    }
    this.onstate()
  }
  private context() {
    if (!this.ctx || this.ctx.state === 'closed') {
      const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
      this.module = undefined
      ctx.onstatechange = () => {
        if (this.active && this.ctx === ctx && this.kind !== 'mac' && ctx.state !== 'running')
          this.oninterrupt()
      }
    }
    return this.ctx
  }
  async play(kind: Source, file?: File, from = 0) {
    const at = from || (kind === 'file' && !file ? this.cue : 0)
    this.cue = 0
    this.stop(kind !== this.kind, kind === 'mac')
    // Set this before opening the output or asking for the mic. Safari
    // refuses the mic while the session is still limited to playback.
    setAudioSession(
      kind === 'mic' ? 'play-and-record' : kind === 'file' || kind === 'demo' ? 'playback' : 'auto',
    )
    const id = this.serial
    this.kind = kind
    this.pending = true
    this.onstate()
    const fail = (message: string) => {
      if (id === this.serial) {
        this.stop(true)
        this.onerror(message)
      }
    }
    try {
      if (kind === 'mac') {
        if (!native) throw Error()
        this.wave = new Float32Array(2048)
        await native.postMessage('start:' + id)
      } else {
        const ctx = this.context()
        const ready = ctx.resume()
        void ready.catch(() => {})
        const a = (this.analyser = ctx.createAnalyser())
        a.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048
        a.smoothingTimeConstant = 0
        this.frequencies = new Float32Array(a.frequencyBinCount)
        this.wave = new Float32Array(a.fftSize)
        if (kind === 'mic' || kind === 'tab') {
          // No path from a live input to speakers.
          const stream =
            kind === 'mic'
              ? await navigator.mediaDevices.getUserMedia({
                  audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                  },
                })
              : await navigator.mediaDevices.getDisplayMedia({
                  audio: true,
                  video: { displaySurface: 'browser' },
                  selfBrowserSurface: 'exclude',
                  systemAudio: 'exclude',
                  monitorTypeSurfaces: 'exclude',
                } as DisplayMediaStreamOptions)
          if (id !== this.serial) {
            stream.getTracks().forEach((t) => t.stop())
            return
          }
          this.stream = stream
          stream.getVideoTracks().forEach((t) => t.stop())
          const track = stream.getAudioTracks()[0]
          if (!track || track.readyState === 'ended') {
            fail('No audio track. Choose a tab and include tab audio.')
            return
          }
          track.onended = () => fail('Listening ended.')
          const settings = track.getSettings()
          this.processed = !!(
            settings.echoCancellation ||
            settings.noiseSuppression ||
            settings.autoGainControl
          )
          this.input = ctx.createMediaStreamSource(stream)
          this.input.connect(a)
        } else {
          const gain = (this.gain = ctx.createGain())
          gain.gain.value = this.volume
          a.connect(gain).connect(ctx.destination)
          if (kind === 'file') {
            this.file = file ?? this.file
            if (!this.file) throw Error()
            const el = (this.media = new Audio())
            el.loop = true
            el.onerror = () => fail('Couldn’t play that track. Try a local MP3 or WAV.')
            // Seek once the length is known, before the first sample. Waiting
            // to call play() instead could outlive the tap that allows it.
            if (at > 0)
              el.addEventListener(
                'loadedmetadata',
                () => {
                  if (this.media === el) el.currentTime = at
                },
                { once: true },
              )
            el.src = URL.createObjectURL(this.file)
            this.input = ctx.createMediaElementSource(el)
            this.input.connect(a)
            await el.play()
          } else {
            const buffer = this.buffer ?? (await ctx.decodeAudioData(await (await fetch(song)).arrayBuffer()))
            if (id !== this.serial) return
            this.buffer = buffer
            const p = (this.input = ctx.createBufferSource())
            p.loop = true
            p.buffer = buffer
            p.connect(a)
          }
        }
        // Some WebKit interruptions leave resume() pending until the next
        // tap. A pending source can always be stopped or retried.
        await ready
        if (id !== this.serial) return
        void this.attach(ctx, id)
        this.start = ctx.currentTime
        if (this.input instanceof AudioBufferSourceNode) this.input.start()
      }
      if (id !== this.serial) return
      this.origin = performance.now() / 1000
      this.pending = false
      this.active = true
      this.onstate()
    } catch (e) {
      if (kind === 'tab' && e instanceof DOMException && e.name === 'NotAllowedError') {
        if (id === this.serial) this.stop(true)
        return
      }
      // The browser wants a fresh tap. Nothing is wrong with the song, so
      // keep it selected and wait for the user instead of retrying.
      if ((kind === 'file' || kind === 'demo') && e instanceof DOMException && e.name === 'NotAllowedError') {
        if (id === this.serial) {
          this.stop()
          this.cue = at
          this.onerror('Tap Play to start ' + (kind === 'file' ? 'your song.' : 'Sunroof.'))
        }
        return
      }
      fail(
        kind === 'mic'
          ? 'Room mic unavailable. Check microphone permission or play Sunroof.'
          : kind === 'mac'
            ? 'Couldn’t start Mac audio. Check Privacy & Security → Screen & System Audio Recording.'
            : kind === 'tab'
              ? 'Tab audio unavailable. Try a local song or speaker.'
              : 'Can’t play this track. Try another audio file.',
      )
    }
  }
  // Re-cue an already playing demo at the same point for late arrivals.
  // Never start audio from an invitation alone.
  alignDemo(epoch: number) {
    const ctx = this.ctx
    if (
      !this.active ||
      !this.builtIn ||
      !this.buffer ||
      !ctx ||
      !this.analyser ||
      !(this.input instanceof AudioBufferSourceNode)
    )
      return
    const elapsed = Math.max(0, (Date.now() - epoch) / 1000)
    const replacement = ctx.createBufferSource()
    replacement.loop = true
    replacement.buffer = this.buffer
    replacement.connect(this.analyser)
    if (this.processor) replacement.connect(this.processor)
    this.input.stop()
    this.input.disconnect()
    this.input = replacement
    this.start = ctx.currentTime - elapsed
    replacement.start(0, elapsed % this.buffer.duration)
  }
  get fresh() {
    return this.kind === 'mac' ? this.packet > 0 : !!(this.packet || this.last)
  }
  levels(now: number) {
    if (!this.active) return this.bank.values
    if (this.kind === 'mac' || (this.processor && this.packet)) {
      if (this.packet && now - this.packet > 320) {
        this.bank.reset()
        this.latched.fill(0)
        this.packet = 0
      }
      // Keep the analyzer's precise decay independent of display cadence.
      this.display.set(this.bank.values)
      for (let j = 0; j < 5; j++) this.display[j + 5] = Math.max(this.display[j + 5], this.latched[j])
      this.latched.fill(0)
      return this.display
    }
    const a = this.analyser
    if (!a || now - this.last < 14) return this.bank.values
    a.getFloatFrequencyData(this.frequencies)
    a.getFloatTimeDomainData(this.wave)
    const dt = this.last ? Math.min(0.12, (now - this.last) / 1000) : 0.016
    this.last = now
    const levels = this.bank.update(this.frequencies, a.context.sampleRate, dt, this.wave)
    this.onanalysis(levels, dt, this.requestWave ? this.wave : undefined, a.context.sampleRate)
    return levels
  }
}
