import { FeatureBank } from './features.ts'

// Analysis-only side branch. Leave audio playback on a separate path so
// microphone, tab and monitor inputs can never be routed to the speakers here.
class PrismFeatures extends AudioWorkletProcessor {
  constructor() {
    super()
    this.running = true
    this.bank = new FeatureBank()
    const size = sampleRate > 64000 ? 4096 : 2048
    this.ring = new Float32Array(size)
    this.window = new Float32Array(size)
    this.side = new Float32Array(size)
    this.mask = size - 1
    this.index = 0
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
      if (data !== 'stop') return
      this.running = false
      this.bank.reset()
      this.ring.fill(0)
      this.side.fill(0)
      this.window.fill(0)
      this.port.close()
    }
  }

  process(inputs, outputs) {
    const out = outputs[0]?.[0]
    out?.fill(0)
    if (!this.running) return false
    const channels = inputs[0]
    const count = channels?.length ?? 0
    const n = channels?.[0]?.length ?? out?.length ?? 0
    for (let i = 0; i < n; i++) {
      let x = 0
      for (let c = 0; c < count; c++) x += channels[c][i]
      this.side[this.index] = count === 2 ? (channels[0][i] - channels[1][i]) * 0.5 : 0
      this.ring[this.index] = count ? x / count : 0
      this.index = (this.index + 1) & this.mask
      if (--this.remaining) continue
      this.remaining = this.hop
      for (let k = 0; k < this.window.length; k++)
        this.window[k] = this.ring[(this.index + k) & this.mask]
      this.bank.updatePCM(this.window, sampleRate, this.dt)
      if (count === 2) this.bank.stereo(this.side, this.index)
      const frame = this.frame
      frame.bpm = this.bank.bpm
      frame.phase = this.bank.phase
      frame.confidence = this.bank.confidence
      frame.time = currentTime + (i + 1) / sampleRate
      // MessagePort snapshots these arrays before their next update.
      this.port.postMessage(frame)
    }
    return true
  }
}

registerProcessor('prism-features', PrismFeatures)
