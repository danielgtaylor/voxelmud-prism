// One asynchronous read at a time, sampled only for the main Make canvas.
// Time from the first render/compute pass through the presentation pass.
export type Sample = (ms: number, metric: 'GPU' | 'Queue') => void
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
