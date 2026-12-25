// Animation frames on request. Requests before the next frame count as one,
// and the loop runs by itself for as long as `wanted` says so.
export function frameLoop(draw: (time: number) => void, wanted: () => boolean) {
  let queued = false
  function request() {
    if (queued) return
    queued = true
    requestAnimationFrame(run)
  }
  function run(time: number) {
    queued = false
    // One failed frame must not end the animation.
    try {
      draw(time)
    } finally {
      if (wanted()) request()
    }
  }
  return request
}

// One asynchronous read at a time, sampled only for the main canvas.
// Time from the first render/compute pass through the presentation pass.
export type Sample = (ms: number, metric: 'GPU' | 'Queue') => void

// Only slow a display by whole refresh intervals, e.g. 120 → 60 or 144 → 72.
// Keep the pacing estimate separate from the quality controller. A missed
// deadline shouldn't automatically buy the renderer a larger time budget.
const normal = 1000 / 60
export class FrameBudget {
  quality = 1
  fps = 0
  private ceiling = 100
  private saver = false
  private lastTick = -Infinity
  private lastDraw = -Infinity
  private tick = normal
  private readonly ticks: number[] = []
  private capped = false
  private probe?: { quality: number; cost: number }
  private elapsed = 0
  private frames = 0
  private shortest = Infinity
  private roomy = 0
  private readonly costs: number[] = []
  private metric = ''
  private generation = 0
  private lastSample = -Infinity

  reset() {
    this.fps = this.roomy = 0
    this.probe = undefined
    this.capped = false
    this.clearWindow()
  }
  lowMemory() {
    this.ceiling = Math.max(52, Math.round(this.quality * 100) - 16)
    this.quality = 0.52
    this.reset()
  }
  private clearWindow() {
    this.generation++
    this.elapsed = this.frames = this.costs.length = 0
    this.shortest = Infinity
    this.lastSample = -Infinity
  }
  ready(now: number, saver: boolean) {
    if (this.saver !== saver) {
      this.saver = saver
      this.reset()
    }
    const gap = now - this.lastTick
    this.lastTick = now
    if (gap >= 3 && gap < 100) {
      if (gap < 25) this.capped = false
      this.ticks.push(gap)
      if (this.ticks.length === 12) {
        this.ticks.sort((a, b) => a - b)
        // A lower quartile ignores occasional missed callbacks.
        this.tick = this.ticks[3]
        this.ticks.length = 0
      }
    }
    const every = saver
      ? Math.ceil(2 * normal / this.tick - 0.2)
      : Math.floor(normal / this.tick + 0.1)
    if (every > 1 && now - this.lastDraw < (every - 0.5) * this.tick) return false
    this.lastDraw = now
    return true
  }

  observe(ms: number) {
    if (ms < 3) return
    this.elapsed += Math.min(ms, 250)
    this.shortest = Math.min(this.shortest, ms)
    this.frames++
    if (this.elapsed < 2000) return
    const interval = this.elapsed / this.frames
    this.fps = Math.round(1000 / interval)
    const queue = this.metric === 'Queue'
    const costs = this.costs.sort((a, b) => a - b)
    const cost = costs[Math.floor(costs.length / 2)]
    const measured = costs.length >= (queue ? 4 : 3)
    // At a steady 30 fps, try a lower resolution once. If the GPU then
    // fits a 60 Hz frame or the reduction didn't help, respect the cap.
    const steady30 = this.shortest > 25 && interval >= 31 && interval < 36
    const expensive = queue ? 1.2 : 0.84
    const fits = cost <= normal * expensive
    const noBenefit = this.probe && cost >= this.probe.cost * 0.9
    if (!this.saver && steady30 && measured && !this.capped && (fits || noBenefit)) {
      this.capped = true
      if (this.probe) this.quality = this.probe.quality
    }
    this.probe = undefined
    const target = this.saver || this.capped ? normal * 2 : normal
    const slow = interval > target * 1.06
    const overloaded = measured ? cost > target * expensive : interval > 40
    if (slow && overloaded) {
      if (steady30 && measured) this.probe = { quality: this.quality, cost }
      this.quality = Math.max(52, Math.round(this.quality * 100) - 16) / 100
      this.roomy = 0
    } else {
      // Queue includes scheduling and earlier work. Require a sustained
      // margin before moving up, and keep the savings in Energy saver.
      const cheap = measured && cost < target * (queue ? 0.72 : 0.56)
      this.roomy = !this.saver && !slow && cheap ? this.roomy + 1 : 0
      if (this.roomy === 3) {
        this.quality = Math.min(this.ceiling, Math.round(this.quality * 100) + 8) / 100
        this.roomy = 0
      }
    }
    this.clearWindow()
  }

  sample(now: number, meter?: Sample): Sample | undefined {
    if (!meter && now - this.lastSample < 400) return
    this.lastSample = now
    const version = this.generation
    return (ms, type) => {
      meter?.(ms, type)
      if (version !== this.generation) return
      if (type !== this.metric) {
        this.costs.length = 0
        this.metric = type
      }
      this.costs.push(ms)
    }
  }
}

// Pick display frames for a slower recording. Deadlines stay on a fixed grid,
// and a frame may arrive slightly early so jitter can't push it a whole
// refresh late. After a stall, skip missed deadlines instead of catching up.
export class FramePacer {
  private next = 0
  reset() {
    this.next = 0
  }
  ready(now: number, step: number) {
    if (!this.next) {
      this.next = now + step
      return true
    }
    if (now < this.next - Math.min(6, step / 4)) return false
    this.next += step
    // Leave at least half a step before the following deadline.
    const behind = now + step / 2 - this.next
    if (behind > 0) this.next += Math.ceil(behind / step) * step
    return true
  }
}

export function frameProbe(device: GPUDevice) {
  const queries = device.features.has('timestamp-query')
    ? device.createQuerySet({ type: 'timestamp', count: 2 })
    : undefined
  const result =
    queries &&
    device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    })
  const read =
    queries &&
    device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
  let busy = false,
    invalid = 0,
    useQueries = !!queries
  return (sample?: Sample) => {
    if (!sample || busy) return
    let first = true
    return {
      writes(last = false) {
        if (!useQueries || !queries || (!first && !last)) return
        const start = first
        first = false
        return {
          querySet: queries,
          beginningOfPassWriteIndex: start ? 0 : undefined,
          endOfPassWriteIndex: last ? 1 : undefined,
        }
      },
      resolve(encoder: GPUCommandEncoder) {
        if (useQueries && queries && result && read) {
          encoder.resolveQuerySet(queries, 0, 2, result, 0)
          encoder.copyBufferToBuffer(result, 0, read, 0, 16)
        }
      },
      async submitted() {
        busy = true
        try {
          if (useQueries && read) {
            await read.mapAsync(GPUMapMode.READ)
            const ticks = new BigUint64Array(read.getMappedRange())
            const ms = Number(ticks[1] - ticks[0]) / 1e6
            read.unmap()
            if (ms > 0 && ms < 1000) {
              invalid = 0
              sample(ms, 'GPU')
            } else if (++invalid >= 4) useQueries = false
          } else {
            const start = performance.now()
            await device.queue.onSubmittedWorkDone()
            sample(performance.now() - start, 'Queue')
          }
        } catch {
          useQueries = false
        } finally {
          busy = false
        }
      },
    }
  }
}

// Frame intervals reflect display pacing. Only compare cost against a
// fixed 60 fps target so a slowdown never makes the budget look bigger.
export function frameMeter(root: HTMLButtonElement) {
  const budget = 1000 / 60
  const costs: number[] = []
  const bar = document.createElement('i')
  const label = document.createElement('span')
  const diff = document.createElement('span')
  root.append(label, diff, bar)
  let metric = '',
    width = 0,
    height = 0,
    generation = 0
  let elapsed = 0,
    count = 0,
    lastSample = -Infinity
  let reference: number | undefined, current: number | undefined
  function compare(value?: number) {
    reference = value
    diff.textContent = value === undefined ? '' : ' · ±0.0 ms'
    root.setAttribute('aria-pressed', String(value !== undefined))
    root.title = value === undefined ? 'Tap to compare render times' : 'Tap to stop comparing'
  }
  root.onclick = () => {
    compare(reference === undefined ? current : undefined)
  }
  function reset() {
    generation++
    compare()
    current = undefined
    root.disabled = true
    costs.length = count = elapsed = 0
    lastSample = -Infinity
    bar.hidden = true
    label.textContent = 'Timing…'
  }
  return {
    show(editing: boolean, frozen: boolean) {
      root.hidden = !editing
      reset()
      if (frozen) label.textContent = 'Frozen'
    },
    frame(now: number, ms: number, canvas: HTMLCanvasElement, quality: number): Sample | undefined {
      if (width !== canvas.width || height !== canvas.height || ms > 1000) {
        width = canvas.width
        height = canvas.height
        reset()
        return
      }
      if (ms > 0) {
        elapsed += ms
        count++
      }
      if (elapsed >= 400) {
        const sorted = costs.slice().sort((a, b) => a - b)
        const cost = (current = sorted[Math.floor(sorted.length / 2)])
        root.disabled = cost === undefined
        const avg = elapsed / count
        const fps = Math.round(1000 / avg)
        const scale = Math.round(quality * 100) + '%'
        const size = width + ' × ' + height
        const measured = cost === undefined ? '' : ' · ' + metric + ' ' + cost.toFixed(1) + ' ms'
        if (reference !== undefined)
          diff.textContent = ' · ' + (cost > reference ? '+' : '') + (cost - reference).toFixed(1) + ' ms'
        label.textContent = fps + ' fps · ' + avg.toFixed(1) + ' ms' + measured + ' · ' + scale
        root.title =
          (reference === undefined ? 'Tap to compare edits. ' : 'Tap to stop comparing. ') +
          size +
          ' at ' +
          scale +
          ' quality. Average frame interval. ' +
          (metric === 'GPU' ? 'Median time on GPU.' : 'Median queue wait including browser scheduling.') +
          ' Bar shows cost against 16.7 ms for 60 fps.'
        bar.hidden = cost === undefined
        bar.style.transform = 'scaleX(' + Math.min(1, (cost ?? 0) / budget) + ')'
        bar.style.background = cost > budget ? '#ff9070' : cost > budget * 0.8 ? '#ffd177' : 'var(--lime)'
        elapsed = count = 0
      }
      if (now - lastSample < 100) return
      lastSample = now
      const version = generation
      return (ms, type) => {
        if (version !== generation) return
        if (type !== metric) {
          costs.length = 0
          compare()
        }
        metric = type
        costs.push(ms)
        if (costs.length > 7) costs.shift()
      }
    },
  }
}
