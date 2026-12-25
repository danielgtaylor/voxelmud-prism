import { FeatureBank } from './features.ts'

// Analysis-only side branch. Leave audio playback on a separate path so
// microphone, tab and monitor inputs can never be routed to the speakers here.
class PrismFeatures extends AudioWorkletProcessor {
  constructor() {
    super()
    this.running = true
    this.paused = false
    this.bank = new FeatureBank()
    const size = sampleRate > 64000 ? 4096 : 2048
    // The latest samples, oldest first. A hop is written at the end, analyzed,
    // and then moves down to make room for the next one.
    this.window = new Float32Array(size)
    this.side = new Float32Array(size)
    this.hop = Math.round(sampleRate * 0.016)
    this.remaining = this.hop
    this.dt = this.hop / sampleRate
    // Allocate and initialize the FFT once before rendering begins.
    this.bank.updatePCM(this.window, sampleRate, this.dt)
    this.bank.reset()
    this.frame = {
      values: this.bank.values,
      spectrum: this.bank.spectrum,
      magnitude: this.bank.magnitude,
      side: this.bank.side,
      scope: this.bank.scope,
      bpm: 0,
      confidence: 0,
      phase: 0,
      time: 0,
    }
    this.port.onmessage = ({ data }) => {
      // Only the isolated waveform drawing needs a mono window on the UI side.
      if (typeof data?.wave === 'boolean') this.frame.wave = data.wave ? this.window : undefined
      if (typeof data?.paused === 'boolean') this.paused = data.paused
      if (data !== 'stop') return
      this.running = false
      this.bank.reset()
      this.side.fill(0)
      this.window.fill(0)
      this.port.close()
    }
  }

  analyze(stereo, time) {
    this.bank.updatePCM(this.window, sampleRate, this.dt)
    if (stereo) this.bank.stereo(this.side)
    const frame = this.frame
    frame.bpm = this.bank.bpm
    frame.phase = this.bank.phase
    frame.confidence = this.bank.confidence
    frame.time = time
    // MessagePort snapshots these arrays before their next update.
    this.port.postMessage(frame)
  }

  process(inputs, outputs) {
    const out = outputs[0]?.[0]
    out?.fill(0)
    if (!this.running) return false
    const channels = inputs[0]
    const count = channels?.length ?? 0
    const n = channels?.[0]?.length ?? out?.length ?? 0
    const { window, side, hop } = this
    for (let i = 0; i < n; ) {
      const start = window.length - this.remaining
      // Above 256 kHz a hop is longer than the window. Skip what would not fit.
      if (start < 0) {
        const skip = Math.min(n - i, -start)
        i += skip
        this.remaining -= skip
        continue
      }
      const m = Math.min(n - i, this.remaining)
      window.fill(0, start, start + m)
      side.fill(0, start, start + m)
      for (let c = 0; c < count; c++) {
        const channel = channels[c]
        for (let k = 0; k < m; k++) window[start + k] += channel[i + k] / count
      }
      if (count === 2) {
        const [left, right] = channels
        for (let k = 0; k < m; k++) side[start + k] = (left[i + k] - right[i + k]) * 0.5
      }
      i += m
      this.remaining -= m
      if (this.remaining) break
      this.remaining = hop
      // The window keeps up through a pause. A gap in it would sound like a hit.
      if (!this.paused) this.analyze(count === 2, currentTime + i / sampleRate)
      window.copyWithin(0, hop)
      side.copyWithin(0, hop)
    }
    return true
  }
}

registerProcessor('prism-features', PrismFeatures)
