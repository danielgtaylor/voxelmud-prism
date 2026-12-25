import { FlightPath, cloudNoise } from './flight.ts'
import flightShader from './flight.wgsl?raw'
import { loadPigment, Watercolor } from './watercolor.ts'
import { Particles, capacity, particleStride } from './particles.ts'
import { WaveRows, columns, rows } from './rows.ts'
import type { Instruments } from './instruments.ts'
import stage from './stage.wgsl?raw'
import fields from './fields.wgsl?raw'
import { bendTrack, ringCount } from './track.ts'
import { frameProbe, type Sample } from './timing.ts'
import { PathClock } from './clocks.ts'
import { Shockwaves } from './shockwave.ts'
import { respond, Knobs } from './modulation.ts'
import {
  clamp,
  colors,
  waveFeed,
  drawingPart,
  isBrush,
  isParticle,
  catalog,
  isThread,
  isPath,
  FLIGHT,
  isSource,
  isInk,
  isWatercolor,
  isCloud,
  isLandscape,
  isTerrain,
  hasHistory,
  type Scene,
  type Block,
  type Route,
} from './rack.ts'

// Frame is a single, 16-byte aligned uniform block. See Frame in stage.wgsl.
const colorOffset = 40,
  bodyOffset = 60,
  binsOffset = 100,
  waveOffset = 164,
  rippleOffset = 292,
  frameLength = 512
// Circle, two lines, square, pentagon, star, triangle, hexagon.
const waveExtent = [1, 1, 1, 1, 1 / Math.cos(Math.PI / 5), 2, 2, 1 / Math.cos(Math.PI / 6)]
const silentSpectrum = new Float32Array(64)
const silentScope = new Float32Array(128)
const { sin, cos, abs, exp, min, max, hypot } = Math

// Turn each of the five stops once per frame. The shader can keep using
// linear interpolation, even for custom palettes with neutral colors.
function palette(frame: Float32Array, s: Scene, shift: number, shades?: Float32Array) {
  const stops = s.custom.length ? s.custom : colors[s.palette].stops
  for (let j = 0; j < 5; j++) {
    const rgb = parseInt(stops[j], 16)
    const r = (rgb >> 16) / 255,
      g = ((rgb >> 8) & 255) / 255,
      b = (rgb & 255) / 255
    const hi = max(r, g, b),
      lo = min(r, g, b)
    const chroma = hi - lo
    const h =
      chroma > 0
        ? hi === r
          ? (g - b) / chroma
          : hi === g
            ? 2 + (b - r) / chroma
            : 4 + (r - g) / chroma
        : 0
    const k = (h + 12 + (shift + (shades?.[j] ?? 0)) * 6) % 6
    const i = colorOffset + 4 * j
    if (shades) {
      loadPigment(frame, i, k, hi, lo)
      continue
    }
    frame[i] = lo + chroma * clamp(abs(k - 3) - 1)
    frame[i + 1] = lo + chroma * clamp(2 - abs(k - 2))
    frame[i + 2] = lo + chroma * clamp(2 - abs(k - 4))
  }
}

// The rest pose moves freely. Add a damped displacement to each mass.
// Velocity survives lift-off and neighboring centers follow the grabbed one.
// A bounded substep keeps a stall from launching the body offscreen.
export class Drops {
  private motion = new Float32Array(10 * 4)
  private held = -1
  private gripX = 0
  private gripY = 0
  private accumulator = 0
  update(frame: Float32Array, reset: boolean) {
    const t = frame[4],
      sway = 0.22 + frame[21] * 1.73,
      impulse = frame[10]
    const f = frame,
      m = this.motion
    function body(i: number, x: number, y: number, z: number, size: number) {
      const k = bodyOffset + i * 4
      f[k] = x
      f[k + 1] = y
      f[k + 2] = z
      f[k + 3] = size
    }
    body(0, 0.12 * sin(t) * sway, 0.095 * cos(t) * sway, 0, 0.585)
    body(1, -0.61 + 0.17 * sin(t * 0.87) * sway, 0.24 * cos(t * 1.1) * sway, 0.18 * sin(t * 1.17), 0.43)
    body(2, 0.63 + 0.18 * cos(t) * sway, -0.225 * cos(0.86 * t) * sway, 0.13 * cos(t), 0.418)
    body(3, 0.38 * cos(t * 0.83) * sway, -0.49 + 0.14 * sin(t * 1.32) * sway, 0.16, 0.36)
    body(4, -0.42 * cos(t) * sway, 0.55 + 0.125 * cos(t * 1.5) * sway, -0.03, 0.3)
    body(5, 0.85 + 0.44 * sin(t * 0.94) * sway, 0.53 + 0.22 * cos(t), 0.07, 0.185)
    body(6, -0.99 - 0.41 * sin(t * 0.79) * sway, -0.42 - 0.23 * sin(t), 0.12, 0.145)
    body(7, -1.26 + 0.19 * sin(t) * sway, 0.36 + 0.18 * cos(t * 0.9), 0.13, 0.089)
    body(8, 1.28 + 0.15 * cos(t) * sway, -0.38 + 0.16 * cos(t * 0.62), -0.06, 0.106)
    body(9, 0.89 + 0.18 * sin(t) * sway, -0.67 + 0.1 * cos(t), 0.12, 0.048)
    if (reset) {
      m.fill(0)
      this.held = -1
      this.accumulator = 0
      this.lastPressure = 0
    }
    // A smoothed lift starts falling from one. Let go promptly enough for
    // the spring to keep the user's throw velocity.
    if (impulse < 0.115 || (impulse < 0.91 && impulse < this.lastPressure)) this.held = -1
    const x = f[8] / f[16],
      y = f[9] / f[16]
    if (this.held < 0 && impulse >= 0.125 && impulse >= this.lastPressure) {
      let best = Infinity
      for (let i = 0; i < m.length; i += 4) {
        const k = bodyOffset + i
        const dx = f[k] + m[i] - x,
          dy = f[k + 1] + m[i + 1] - y
        const score = hypot(dx, dy) - f[k + 3] * 0.45
        if (score < best) {
          best = score
          this.held = i
          this.gripX = dx
          this.gripY = dy
        }
      }
    }
    this.lastPressure = impulse
    // Loosening the initial offset makes a press just outside a bead attract it.
    const dt = clamp(f[5], 0, 0.08)
    this.gripX *= exp(-dt * 8)
    this.gripY *= exp(-dt * 8)
    this.accumulator += dt
    const step = 1 / 120
    const steps = Math.floor(this.accumulator / step)
    this.accumulator -= steps * step
    const held = bodyOffset + max(0, this.held)
    const hx = f[held],
      hy = f[held + 1]
    const dx = this.held < 0 ? 0 : clamp(x + this.gripX - hx, -2.6, 2.6)
    const dy = this.held < 0 ? 0 : clamp(y + this.gripY - hy, -2.6, 2.6)
    for (let i = 0; i < m.length; i += 4) {
      const k = bodyOffset + i,
        direct = this.held === i
      const d2 = (f[k] - hx) ** 2 + (f[k + 1] - hy) ** 2
      const influence = direct ? 1 : 0.1 + 0.33 * exp(-1.6 * d2)
      const stiffness = direct ? 1490 : this.held < 0 ? 121 : 205
      const drag = direct ? 55 : this.held < 0 ? 8.1 : 14
      for (let j = 0; j < steps; j++) {
        m[i + 2] = clamp(
          m[i + 2] + ((dx * influence - m[i]) * stiffness - drag * m[i + 2]) * step,
          -12,
          12,
        )
        m[i + 3] = clamp(
          m[i + 3] + ((dy * influence - m[i + 1]) * stiffness - drag * m[i + 3]) * step,
          -12,
          12,
        )
        m[i] += m[i + 2] * step
        m[i + 1] += m[i + 3] * step
      }
      f[k] += m[i]
      f[k + 1] += m[i + 1]
    }
  }
  private lastPressure = 0
}

// One slice per block, plus a second for effects that blur in two directions.
// Four sources, four blends, at most 24 pairs of slices, then presentation.
const slices = 57
const stride = frameLength * 4
const knobOffset = 436,
  opOffset = 448
export async function renderer(
  canvas: HTMLCanvasElement,
  onError: (msg: string, memory: boolean) => void = console.error,
) {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('Prism needs WebGPU. Try Safari 26 or recent Chrome on HTTPS or localhost.')
  const device = await adapter.requestDevice({
    requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
  })
  try {
    return await initialize(canvas, device, onError)
  } catch (e) {
    device.destroy()
    throw e
  }
}

async function initialize(
  canvas: HTMLCanvasElement,
  device: GPUDevice,
  onError: (msg: string, memory: boolean) => void,
) {
  const probe = frameProbe(device)
  device.addEventListener('uncapturederror', (e) => {
    console.error(e.error.message)
    const memory = e.error instanceof GPUOutOfMemoryError
    onError(
      memory
        ? 'Graphics memory low. Remove effects or reduce the window size.'
        : 'Graphics error. Save your scene code and reopen Prism.',
      memory,
    )
  })
  const format = navigator.gpu.getPreferredCanvasFormat()
  function configure(c: HTMLCanvasElement) {
    const ctx = c.getContext('webgpu')
    if (!ctx) throw Error('Unable to open WebGPU')
    ctx.configure({ device, format, alphaMode: 'opaque' })
    return ctx
  }
  const ctx = configure(canvas)
  const module = device.createShaderModule({
    code: stage + '\n' + fields + '\n' + flightShader,
    label: 'Prism layers',
  })
  const info = await module.getCompilationInfo?.()
  const errors = info?.messages.filter((m) => m.type === 'error')
  if (errors?.length) throw Error(errors.map((m) => m.lineNum + ' ' + m.message).join('\n'))
  const data = new Float32Array(frameLength * slices)
  const uniform = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  const vis = GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE
  const base = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: vis | GPUShaderStage.VERTEX,
        buffer: { type: 'uniform', hasDynamicOffset: true },
      },
      { binding: 1, visibility: vis, texture: {} },
      { binding: 2, visibility: vis, sampler: {} },
    ],
  })
  const aux = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, texture: {} }],
  })
  const write = device.createBindGroupLayout({
    entries: [
      { binding: 1, visibility: GPUShaderStage.COMPUTE, storageTexture: { format: 'rgba16float' } },
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [base, aux] })
  function pipeline(entryPoint: string) {
    const tube = entryPoint === 'passage' || entryPoint === 'land'
    return device.createRenderPipelineAsync({
      layout,
      primitive: tube || entryPoint === 'fiber' ? { topology: 'triangle-strip' } : undefined,
      depthStencil:
        tube || entryPoint === 'building' || entryPoint === 'finishFlight'
          ? { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }
          : undefined,
      vertex: {
        module,
        buffers:
          entryPoint === 'spark'
            ? [
                {
                  arrayStride: particleStride * 4,
                  stepMode: 'instance',
                  attributes: [0, 1, 2].map((shaderLocation) => ({
                    shaderLocation,
                    offset: shaderLocation * 16,
                    format: 'float32x4' as const,
                  })),
                },
              ]
            : undefined,
        entryPoint:
          entryPoint === 'finishFlight'
            ? 'buildFlight'
            : entryPoint === 'bead'
              ? 'pointField'
              : entryPoint === 'spark'
                ? 'sparkVertex'
                : entryPoint === 'fiber'
                  ? 'strand'
                  : entryPoint === 'building'
                    ? 'tower'
                    : entryPoint === 'land'
                      ? 'ridge'
                      : tube
                        ? 'ride'
                        : entryPoint === 'xyTrace'
                          ? 'segment'
                          : entryPoint === 'stamp'
                            ? 'brush'
                            : 'vertex',
      },
      fragment: {
        module,
        entryPoint,
        targets: [
          {
            format: entryPoint === 'present' ? format : 'rgba16float',
            blend:
              entryPoint === 'fiber' || entryPoint === 'spark' || entryPoint === 'bead'
                ? {
                    color: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
                    alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
                  }
                : entryPoint === 'xyTrace' || entryPoint === 'stamp'
                  ? {
                      color: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
                      alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
                    }
                  : undefined,
          },
        ],
      },
    })
  }
  const [
    generate,
    flightSky,
    flightMesh,
    cloudPass,
    enlarge,
    xyTrace,
    stamp,
    fiber,
    spark,
    bead,
    grow,
    land,
    building,
    passage,
    effect,
    reduce,
    blur,
    composite,
    present,
    advect,
  ] = await Promise.all([
    pipeline('generate'),
    pipeline('flightSky'),
    pipeline('finishFlight'),
    pipeline('cloudPass'),
    pipeline('enlarge'),
    pipeline('xyTrace'),
    pipeline('stamp'),
    pipeline('fiber'),
    pipeline('spark'),
    pipeline('bead'),
    pipeline('grow'),
    pipeline('land'),
    pipeline('building'),
    pipeline('passage'),
    pipeline('effect'),
    pipeline('reduce'),
    pipeline('blur'),
    pipeline('composite'),
    pipeline('present'),
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [base, write] }),
      compute: { module, entryPoint: 'advect' },
    }),
  ])
  function surface(w: number, h: number, ink = false, traces = false, noise = false) {
    const tex = device.createTexture({
      size: [w, h],
      format: noise ? 'rg8unorm' : traces ? 'r8unorm' : 'rgba16float',
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_SRC |
        GPUTextureUsage.COPY_DST |
        (ink ? GPUTextureUsage.STORAGE_BINDING : GPUTextureUsage.RENDER_ATTACHMENT),
    })
    const view = tex.createView()
    const group = device.createBindGroup({
      layout: base,
      entries: [
        { binding: 0, resource: { buffer: uniform, size: stride } },
        { binding: 1, resource: view },
        { binding: 2, resource: sampler },
      ],
    })
    const extra = device.createBindGroup({ layout: aux, entries: [{ binding: 0, resource: view }] })
    const storage = ink
      ? device.createBindGroup({ layout: write, entries: [{ binding: 1, resource: view }] })
      : null
    return { view, tex, group, extra, storage }
  }
  type Surface = ReturnType<typeof surface>
  const empty = surface(1, 1)
  let noise: Surface | undefined
  type Emitter = { cloud: Particles; buffer: GPUBuffer }
  function simulation() {
    return {
      emitters: new Map<Block, Emitter>(),
      paths: new WeakMap<Block, PathClock>(),
      phases: new WeakMap<Block, number>(),
      scrolls: new WeakMap<Block, number>(),
      rolls: new WeakMap<Block, number>(),
      fronts: new Map<Block, Shockwaves>(),
      drops: new WeakMap<Block, Drops>(),
      held: new WeakMap<Block, number[]>(),
      flights: new WeakMap<Block, FlightPath>(),
      brushes: new WeakMap<Block, Watercolor>(),
      inks: new Map<Block, Surface[]>(),
      grids: new Map<Block, Surface[]>(),
      lines: new Map<Block, { image: Surface; buffer: WaveRows }>(),
      history: new Map<Block, Surface>(),
      subpixel: new WeakMap<Block, number>(),
      dissolve: { still: undefined as Surface | undefined, fade: 1 },
    }
  }
  const live = simulation()
  const sent = new WeakSet<Block>()
  let manualWave: Block | undefined
  // Three full-size scratch surfaces suffice even at the layer boundary.
  // State is keyed by block identity so a reorder cannot borrow a sibling's trail.
  function pool(w: number, h: number, preview = false, quality = 1) {
    const scratch = [surface(w, h), surface(w, h), surface(w, h)]
    const lo = [surface(Math.ceil(w / 4), Math.ceil(h / 4)), surface(Math.ceil(w / 4), Math.ceil(h / 4))]
    const {
      emitters,
      paths,
      phases,
      scrolls,
      rolls,
      drops,
      held,
      brushes,
      flights,
      inks,
      fronts,
      grids,
      history,
      lines,
      subpixel,
      dissolve,
    } = preview ? simulation() : live
    const retired: Surface[] = []
    const used = new Set<Block>()
    let previous: Surface | undefined
    let depth: GPUTexture | undefined
    let clouds: Surface | undefined
    let steerX = 0, steerY = 0
    const fresh = (a: Surface, b?: Surface) =>
      scratch[0] !== a && scratch[0] !== b
        ? scratch[0]
        : scratch[1] !== a && scratch[1] !== b
          ? scratch[1]
          : scratch[2]
    return {
      w,
      h,
      transition() {
        // The outgoing scene is about to be replaced. Take ownership of its
        // final texture, even if it belongs to a Feedback or Scan pass.
        if (!previous || previous === empty) return
        const index = scratch.indexOf(previous)
        if (index >= 0) scratch[index] = surface(w, h)
        else {
          for (const [block, image] of history) if (image === previous) history.delete(block)
        }
        dissolve.still?.tex.destroy()
        dissolve.still = previous
        dissolve.fade = 0
        previous = undefined
      },
      // Show the finished picture again. Nothing in the scene is simulated
      // or resampled, so any number of repeats gives the same pixels.
      present(target: GPUCanvasContext) {
        if (!previous) return false
        const f = data.subarray(0, frameLength)
        f.fill(0, knobOffset)
        f[451] = dissolve.fade
        f[452] = w
        f[453] = h
        device.queue.writeBuffer(uniform, 0, data, 0, frameLength)
        const encoder = device.createCommandEncoder()
        const p = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: target.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 1],
            },
          ],
        })
        p.setPipeline(present)
        p.setBindGroup(0, previous.group, [0])
        p.setBindGroup(1, (dissolve.still ?? empty).extra)
        p.draw(3)
        p.end()
        device.queue.submit([encoder.finish()])
        return true
      },
      dispose(resize = false) {
        depth?.destroy()
        clouds?.tex.destroy()
        for (const s of [...scratch, ...lo]) s.tex.destroy()
        if (resize) return
        for (const e of emitters.values()) e.buffer.destroy()
        for (const pair of grids.values()) for (const tex of pair) tex.tex.destroy()
        dissolve.still?.tex.destroy()
        for (const { image } of lines.values()) image.tex.destroy()
        for (const s of history.values()) s.tex.destroy()
        for (const pair of inks.values()) for (const s of pair) s.tex.destroy()
      },
      draw(
        target: GPUCanvasContext,
        s: Scene,
        dt: number,
        knobs: Knobs,
        reset: boolean,
        touch: number[],
        rings: number[][],
        spectrum: Float32Array,
        scope: Float32Array,
        side: Float32Array,
        calm = false,
        time = 0,
        sample?: Sample,
        parts?: Instruments,
        gain = 1,
      ) {
        const timer = probe(sample)
        const encoder = device.createCommandEncoder()
        if (reset && dissolve.fade > 0) dissolve.fade = 1
        const unit = Math.min(w, h * 1.45) / 2.9
        // Keep the camera softer than the brush. Steering offsets only this
        // frame, never the path, authored controls or accumulated speed.
        if (reset) steerX = steerY = 0
        const pressure = touch[2] * (calm ? 0.3 : 1)
        const follow = 1 - exp(-dt * (calm ? 5 : 10))
        steerX += (touch[0] * pressure - steerX) * follow
        steerY += (touch[1] * pressure - steerY) * follow
        if (!pressure && abs(steerX) + abs(steerY) < 0.0001) steerX = steerY = 0
        let index = 0
        used.clear()
        const read = (r: Route) => knobs.get(r) ?? r.base / 100
        function params(b: Block) {
          const start = index++ * frameLength
          const f = data.subarray(start, start + frameLength)
          f.fill(0, knobOffset)
          const count = b.mask ? catalog[b.id].labels.length : b.routes.length
          for (let j = 0; j < count; j++) {
            // Keep extended source controls clear of the pass metadata.
            f[j < 12 ? knobOffset + j : 24 + j - 12] = read(b.routes[j])
          }
          if (b.mask) {
            f[456] = b.mask
            for (let j = count; j < b.routes.length; j++) f[457 + j - count] = read(b.routes[j])
            if (b.paint) new Uint8Array(f.buffer, f.byteOffset + 464 * 4, 96).set(b.paint)
          }
          const a = f.subarray(knobOffset)
          const id = b.id
          const source = isSource(id)
          let rate =
            id === 34
              ? (a[1] - 0.5) * 2.6
              : id === FLIGHT
                ? a[1] * (b.mode === 1 || b.mode === 3 ? 6.5 : 10.5)
                : source
                  ? a[1] * 1.62
                  : id === 4 || id === 5 || id === 32
                    ? (a[2] - 0.5) * 2
                    : id === 7
                      ? a[1] * (b.mode >= 4 ? 9.5 : b.mode === 3 ? 3.25 : 1.6)
                      : id === 8 || id === 9
                        ? a[2] * 1.9
                        : id === 13
                          ? (a[3] - 0.5) * 0.5
                          : id === 26
                            ? a[1]
                            : 0.58
          if (calm) {
            rate *= 0.35
            if (id === 16 || id === 33) a[0] *= 0.4
            if (id === 31) a[0] *= 0.5
            if (id === 36) a[1] *= 0.35
            if (id === 38) a[5] *= 0.55
            if (id === 12 || id === 30) a[0] *= 0.62
            // Rays and RGB split amplify every bright edge that moves below
            // them. Shockwave adds a bright ring on each hit.
            if (id === 17 || id === 22) a[0] *= 0.5
            if (id === 28) a[4] *= 0.5
          }
          const advance = rate * (dt + (reset ? time : 0))
          const phase = (reset ? 0 : (phases.get(b) ?? 0)) + advance
          // Integrate the second velocity as well. Multiplying by elapsed
          // time makes a note jump farther the longer a scene has played.
          if (isLandscape(b) && b.mode < 14) {
            const origin = s.seed * 0.455
            const scroll = (reset ? origin : (scrolls.get(b) ?? origin)) + advance * a[4]
            scrolls.set(b, scroll)
            f[17] = scroll
          }
          phases.set(b, phase)
          f[0] = w / 2
          f[1] = h / 2
          f[2] = unit
          f[3] = 1 / unit
          f[4] = phase + (source ? s.seed * 0.91 : 0)
          f[5] = dt
          f[6] = id
          f[7] = s.seed
          f[opOffset] = id
          f[449] = b.mode
          f[450] = b.feed < 4 ? b.feed : +!waveFeed(b.feed)
          f[451] = +reset
          f[452] = w
          f[453] = h
          f[454] = w / (unit * 2)
          f[455] = h / (unit * 2)
          if (id === 5) {
            // Turn the reflected slice and slide its pivot.
            a[1] += steerX * 0.12
            a[4] += steerY * 0.18
          }
          if (id === 7) {
            const roll = (reset ? 0 : (rolls.get(b) ?? 0)) + (a[8] - 0.5) * dt * (calm ? 0.6 : 2.8)
            rolls.set(b, roll)
            f[16] = roll
            f[19] = calm ? 0.35 : 1
            if (b.mode >= 4) {
              f[8] = steerX
              f[9] = steerY
              palette(f, s, 0)
              bendTrack(f, phase, s.seed, a[6] * f[19], a[7] * f[19])
              return f
            }
            // Seeded, continuous turns. Music changes the rate along this
            // path without teleporting the vanishing point on a loud beat.
            const t = phase * 0.42 + s.seed
            const wander = a[7] * (calm ? 0.33 : 1)
            f[17] = wander * (0.32 * sin(t) + 0.14 * sin(1.73 * t + 1.8) + 0.09 * cos(t * 0.41))
            f[18] = wander * (0.29 * cos(0.83 * t) + 0.14 * sin(1.39 * t) - 0.08 * sin(2.07 * t))
            f[17] += steerX * 0.34
            f[18] += steerY * 0.44
          }
          if (!isWatercolor(b) && (source || id === 24 || (id >= 33 && id <= 36)))
            palette(f, s, source ? a[5] : 0)
          if (source || id === 11) {
            f.set(spectrum, binsOffset)
            f.set(scope, waveOffset)
            f.set(side, 308)
            if (id === 2 && b.feed >= 4 && !preview) {
              const part = drawingPart(b.feed)
              const bins = parts?.spectra[part]
              const trace = parts?.scope?.traces[part]
              // Map all 56 estimated bands across the entire drawing.
              const activity = Math.sqrt(parts?.scores[part] ?? 0)
              for (let i = 0; i < 64; i++) {
                const u = (i * 55) / 63,
                  j = Math.floor(u),
                  a = bins?.[j] ?? 0,
                  b = bins?.[Math.min(55, j + 1)] ?? 0
                f[binsOffset + i] = respond((a + (b - a) * (u - j)) * activity, gain)
              }
              if (waveFeed(b.feed))
                for (let i = 0; i < 128; i++) f[waveOffset + i] = respond(trace?.[i] ?? 0, gain)
            }
          }
          if (id === FLIGHT) {
            f[450] = b.motion
            if (b.motion) f[447] = 0
            if (reset || !flights.has(b)) flights.set(b, new FlightPath())
            flights.get(b)!.advance(f, phase + s.seed * 0.91, steerX, steerY)
            if (b.mode === 1) {
              f[8] = touch[0]
              f[9] = touch[1]
              f[10] = pressure
            }
            return f
          }
          if (source) {
            if (isPath(b)) {
              if (reset || !paths.has(b)) paths.set(b, new PathClock())
              const motion = paths.get(b)!
              // The path drive is already modulated, including Music response.
              // Use a synthetic phase only for the small source previews.
              const travel = motion.advance(
                b.motion,
                a[1],
                a[10] * (calm ? 0.35 : 1),
                dt,
                b.trigger ? (knobs.steps.get(b) ?? 0) : undefined,
              )
              f[4] = 0.24 + (preview ? time + phase : travel)
            }
            f[16] = 2 ** ((a[0] - 0.5) * 3)
            if (isInk(b) || isWatercolor(b)) {
              // Rotate the long dye axis into portrait. Cover the stage at
              // Size 50, reserving the outer 9% of the simulation for outflow.
              if (h > w && isInk(b)) a[9] += 0.25
              f[16] *= max(1, max(w, h) / (unit * 3.14), min(w, h) / (unit * 1.96))
            }
            f[19] = a[2]
            f[20] = a[3]
            f[21] = a[4]
            f[39] = rate
            f.set(touch, 8)
            if (isCloud(b)) {
              // Globe, Pendulum, Torus and Galaxy rotate in depth.
              f[8] = steerX
              f[9] = steerY
            } else if (id === 0 && b.mode === 10) f[10] = pressure
            if ((id === 1 && b.mode === 3) || isInk(b) || isWatercolor(b)) {
              // Invert the source's position and rotation before simulation.
              const x = touch[0] - (a[7] - 0.5) * 2 * f[454],
                y = touch[1] - (a[8] - 0.5) * 2 * f[455]
              const theta = (0.5 - a[9]) * 2 * Math.PI
              f[8] = x * cos(theta) - y * sin(theta)
              f[9] = x * sin(theta) + y * cos(theta)
            }
            f[15] = 0
            for (const r of rings) {
              if (r[2] >= 1.65 || f[15] === 4) continue
              const k = rippleOffset + 4 * f[15]++
              f[k] = r[0]
              f[k + 1] = r[1]
              f[k + 2] = r[2] * 1.85
              f[k + 3] = exp(-r[2] * 2.8)
            }
          }
          return f
        }
        function run(
          pipe: GPURenderPipeline,
          f: Float32Array,
          out: GPUTextureView,
          first = empty,
          second = empty,
          emitter?: Emitter,
        ) {
          const depthTest = pipe === passage || pipe === land || pipe === building || pipe === flightMesh
          if (depthTest)
            depth ??= device.createTexture({
              size: [w, h],
              format: 'depth24plus',
              usage: GPUTextureUsage.RENDER_ATTACHMENT,
            })
          const p = encoder.beginRenderPass({
            depthStencilAttachment: depthTest
              ? {
                  view: depth!.createView(),
                  depthClearValue: 1,
                  depthLoadOp: 'clear',
                  depthStoreOp: 'discard',
                }
              : undefined,
            timestampWrites: timer?.writes(pipe === present),
            colorAttachments: [
              {
                view: out,
                loadOp: pipe === flightMesh ? 'load' : 'clear',
                storeOp: 'store',
                clearValue: [0, 0, 0, 1],
              },
            ],
          })
          p.setPipeline(pipe)
          p.setBindGroup(0, first.group, [f.byteOffset])
          p.setBindGroup(1, second.extra)
          if (emitter) {
            p.setVertexBuffer(0, emitter.buffer)
            p.draw(6, emitter.cloud.count)
          } else if (pipe === flightMesh) {
            // Six faces per cube or a hexagonal column with a cap.
            if (f[449] === 0) p.draw(36, 32 * 12 * 12)
            else p.draw(54, 32 * 20)
          } else if (pipe === bead) p.draw(6, 64 * Math.round(5 + 43 * f[knobOffset + 2]))
          else if (pipe === fiber) p.draw(258, Math.ceil(8 + 176 * f[knobOffset + 2]))
          else if (pipe === building) p.draw(18, 48 * 48)
          else if (pipe === land) p.draw(columns * 2, rows - 1)
          else if (pipe === passage) {
            p.draw(162, ringCount - 3, 0, 1)
            // Instance zero fills only the distant opening. A mask can
            // reveal the original picture there, just as on the walls.
            if (f[456]) p.draw(3, 1)
          } else if (pipe === xyTrace) p.draw(6, 127)
          else if (pipe === stamp) p.draw(6, Math.ceil(8 + 184 * f[knobOffset + 2]))
          else p.draw(3)
          p.end()
        }
        function stack(input: Surface, fx: Block[], reserve?: Surface) {
          for (const b of fx) {
            if (!b.on) continue
            const f = params(b)
            const out = fresh(input, reserve)
            let other = empty
            if (b.id === 28) {
              used.add(b)
              if (reset || !fronts.has(b)) fronts.set(b, new Shockwaves())
              const waves = fronts.get(b)!
              const a = f.subarray(knobOffset)
              if (preview) waves.step(0.016, 1, 0, 0, 0, 5, a[8])
              waves.step(
                preview ? 0.23 : dt,
                a[0],
                a[2],
                (a[5] - 0.5) * 2 * f[454],
                (a[6] - 0.5) * 2 * f[455],
                // Polygon radii are measured at the tips. Keep each
                // front until its shortest side has cleared every corner.
                2 * (waveExtent[b.mode] ?? 1) * hypot(f[454], f[455]) + 1.5,
                a[8],
                !preview && sent.delete(b),
                !preview && b === manualWave,
              )
              if (!waves.count) continue
              f[15] = waves.count
              f.set(waves.start, 16)
              f.set(waves.fronts, rippleOffset)
            } else if (b.id === 36 || b.id === 38) {
              const water = b.id === 38
              // Culture and Water each store their own pair of surfaces. Each step reads
              // the same input layer and the last simulation state.
              used.add(b)
              let pair = grids.get(b)
              if (!pair) {
                const scale = (preview ? 128 : 360) / max(w, h)
                const make = () => surface(max(8, Math.round(w * scale)), max(8, Math.round(h * scale)))
                pair = [make(), make()]
                grids.set(b, pair)
              } else if (reset) {
                const clear = encoder.beginRenderPass({
                  colorAttachments: [
                    { view: pair[0].view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
                  ],
                })
                clear.end()
              }
              // The gallery has only a few frames to germinate and no sound links.
              if (water) {
                if (preview || sent.delete(b)) f[knobOffset] = 1
                if (!preview && touch[2]) {
                  f[knobOffset + 6] = 0.5 + touch[0] / (2 * f[454])
                  f[knobOffset + 7] = 0.5 + touch[1] / (2 * f[455])
                  f[knobOffset] = 1
                }
              } else if (preview && f[knobOffset] > 0) f[knobOffset] = max(f[knobOffset], 0.81)
              const elapsed = preview
                ? 5
                : water
                  ? min(8, dt * 180)
                  : Math.min(6, dt * (25 + 240 * f[knobOffset + 1]))
              const count = max(1, Math.ceil(elapsed))
              f[16] = elapsed / count
              // Use the existing 4x reduction for fine lines on large canvases.
              const seeds = max(w, h) > 1080 ? lo[0] : input
              if (seeds !== input) run(reduce, f, seeds.view, input)
              for (let i = 0; i < count; i++) {
                run(grow, f, pair[1].view, pair[0], seeds)
                pair.reverse()
              }
              other = pair[0]
            } else if (hasHistory(b)) {
              used.add(b)
              other = history.get(b) ?? surface(w, h)
              f[451] = +(reset || !history.has(b))
              if (b.id === 30) {
                // Repeated bilinear filtering erases thin lines. Carry fractions
                // forward and scroll by whole pixels along the scan axis.
                const speed = 0.04 + 1.96 * f[knobOffset]
                if (b.mode === 2) f[17] = dt * speed * 1.8
                else {
                  const axis = b.mode === 1 ? w : h
                  const pixels = dt * speed * axis + (f[451] ? 0 : (subpixel.get(b) ?? 0))
                  f[17] = Math.floor(pixels) / axis
                  subpixel.set(b, pixels - Math.floor(pixels))
                }
              }
            } else if (b.id === 16 || b.id === 18 || b.id === 33 || b.id === 35) {
              f[451] = 0
              run(reduce, f, lo[1].view, input)
              run(blur, f, lo[0].view, lo[1])
              const g = data.subarray(index * frameLength, ++index * frameLength)
              g.set(f)
              g[451] = 1
              run(blur, g, lo[1].view, lo[0])
              other = lo[1]
            }
            run(b.id === 7 && b.mode >= 4 ? passage : effect, f, out.view, input, other)
            if (hasHistory(b) && b.id !== 36 && b.id !== 38) {
              // Normalized sampling resizes the old trail in this very pass.
              // Only matching surfaces may rotate back into the scratch pool.
              const resized = other.tex.width !== w || other.tex.height !== h
              scratch[scratch.indexOf(out)] = resized ? surface(w, h) : other
              if (resized) retired.push(other)
              history.set(b, out)
            }
            input = out
          }
          return input
        }
        let mix = empty
        for (const l of s.layers) {
          const b = l.source
          if (!b.on) continue
          const f = params(b)
          let plume = empty
          if (b.id === 1 && b.mode === 3) {
            if (!drops.has(b)) drops.set(b, new Drops())
            drops.get(b)!.update(f, reset)
          }
          if (isInk(b) || isWatercolor(b)) {
            used.add(b)
            const restart = reset || !inks.has(b)
            const dye =
              inks.get(b) ??
              Array.from({ length: 2 }, () => surface(preview ? 160 : 384, preview ? 96 : 240, true))
            inks.set(b, dye)
            const x = f[8] / f[16],
              y = f[9] / f[16]
            const old = held.get(b)
            f[60] = x
            f[61] = y
            f[62] = f[63] = 0
            f[64] = +restart
            if (!restart && dt && old && old[2] > 0.1 && touch[2] > 0.1) {
              f[62] = clamp((x - old[0]) / dt, -6, 6)
              f[63] = clamp((y - old[1]) / dt, -6, 6)
            }
            held.set(b, [x, y, touch[2]])
            if (isWatercolor(b)) {
              if (restart) brushes.set(b, new Watercolor())
              const shades = brushes.get(b)!.update(f, dt, preview)
              palette(f, s, f[knobOffset + 5], shades)
            }
            const p = encoder.beginComputePass({ timestampWrites: timer?.writes() })
            p.setPipeline(advect)
            p.setBindGroup(0, dye[0].group, [f.byteOffset])
            p.setBindGroup(1, dye[1].storage)
            p.dispatchWorkgroups(dye[0].tex.width / 8, dye[0].tex.height / 8)
            p.end()
            dye.reverse()
            plume = dye[0]
          }
          if (isTerrain(b) || (b.id === 2 && b.mode === 14)) {
            used.add(b)
            let cache = lines.get(b)
            if (!cache) {
              cache = { image: surface(columns, rows, false, true), buffer: new WaveRows() }
              lines.set(b, cache)
            }
            plume = cache.image
            f[17] = cache.buffer.advance(
              f.subarray(binsOffset, waveOffset),
              f.subarray(waveOffset, rippleOffset),
              f.subarray(308, 436),
              f[450],
              b.feed,
              Math.min(0.1, dt) * f[39] * 37,
              f[knobOffset + 11],
              reset,
              preview,
            )
            device.queue.writeTexture(
              { texture: plume.tex },
              cache.buffer.samples,
              { bytesPerRow: columns },
              [columns, rows],
            )
          }
          let emitter: Emitter | undefined
          if (isParticle(b)) {
            used.add(b)
            emitter = emitters.get(b)
            const seed = s.seed * 17 + b.mode
            const start = reset || !emitter
            if (!emitter) {
              emitter = {
                cloud: new Particles(seed),
                buffer: device.createBuffer({
                  size: capacity * particleStride * 4,
                  usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                }),
              }
              emitters.set(b, emitter)
            } else if (reset) emitter.cloud = new Particles(seed)
            const cloud = emitter.cloud
            const a = f.subarray(knobOffset, opOffset)
            const step = (seconds: number, events: number, fire = false) =>
              cloud.advance(b.mode, a, seconds, events, scope, spectrum, f[454], f[455], touch, fire)
            // Prime only the steady stream during live playback. A silent
            // hit-only emitter must wait for a real attack.
            if (start) for (let j = 0; j < 7; j++) step(0.1, 0, preview && j === 2)
            const events = knobs.steps.get(b) ?? 0
            if (start && !reset) cloud.sync(events)
            step(calm ? dt * 0.45 : dt, events, !preview && sent.delete(b))
            f[17] = Math.max(0, cloud.remainder)
            if (cloud.count)
              device.queue.writeBuffer(emitter.buffer, 0, cloud.data, 0, cloud.count * particleStride)
          }
          const raw = fresh(mix)
          if (b.id === FLIGHT && (b.mode === 1 || b.mode === 3)) {
            if (!noise) {
              noise = surface(257, 257, false, false, true)
              device.queue.writeTexture(
                { texture: noise.tex },
                cloudNoise(),
                { bytesPerRow: 514 },
                [257, 257],
              )
            }
            // Keep volume sampling independent of a Retina display's pixel count.
            const budget = max(120000, 350000 * quality * quality)
            const scale = min(1, Math.sqrt(budget / (w * h)))
            clouds ??= surface(Math.ceil(w * scale), Math.ceil(h * scale))
            f[36] = clouds.tex.width
            f[37] = clouds.tex.height
            run(cloudPass, f, clouds.view, empty, noise)
            run(enlarge, f, raw.view, clouds)
          } else if (b.id === FLIGHT) {
            run(flightSky, f, raw.view)
            run(flightMesh, f, raw.view)
          } else
            run(
              emitter
                ? spark
                : b.id === 0 && b.mode === 10
                  ? building
                  : isCloud(b)
                    ? bead
                    : isThread(b)
                      ? fiber
                      : isTerrain(b)
                        ? land
                        : isBrush(b)
                          ? stamp
                          : b.id === 2 && (b.mode === 7 || isPath(b))
                            ? xyTrace
                            : generate,
              f,
              raw.view,
              empty,
              plume,
              emitter,
            )
          const top = stack(raw, l.fx, mix)
          if (mix === empty && f[442] === 1) {
            mix = top
            continue
          }
          const dest = fresh(top, mix)
          const g = data.subarray(index * frameLength, ++index * frameLength)
          g.set(f)
          g[449] = mix === empty ? 3 : l.blend
          run(composite, g, dest.view, mix, top)
          mix = dest
        }
        const image = stack(mix, s.master)
        const end = data.subarray(index * frameLength, ++index * frameLength)
        end[452] = w
        end[453] = h
        previous = image
        dissolve.fade = min(1, dissolve.fade + dt / 1.25)
        if (dissolve.fade === 1 && dissolve.still) {
          dissolve.still.tex.destroy()
          dissolve.still = undefined
        }
        end[451] = dissolve.fade
        run(present, end, target.getCurrentTexture().createView(), image, dissolve.still)
        device.queue.writeBuffer(uniform, 0, data, 0, index * frameLength)
        timer?.resolve(encoder)
        device.queue.submit([encoder.finish()])
        for (const old of retired) old.tex.destroy()
        retired.length = 0
        void timer?.submitted()
        for (const [b, { image }] of lines)
          if (!used.has(b)) {
            image.tex.destroy()
            lines.delete(b)
          }
        for (const [b, e] of emitters)
          if (!used.has(b)) {
            e.buffer.destroy()
            emitters.delete(b)
          }
        for (const b of fronts.keys()) if (!used.has(b)) fronts.delete(b)
        for (const [b, surface] of history)
          if (!used.has(b)) {
            surface.tex.destroy()
            history.delete(b)
          }
        for (const [b, pair] of grids)
          if (!used.has(b)) {
            for (const tex of pair) tex.tex.destroy()
            grids.delete(b)
          }
        for (const [b, pair] of inks)
          if (!used.has(b)) {
            for (const s of pair) s.tex.destroy()
            inks.delete(b)
          }
      },
    }
  }
  let main: ReturnType<typeof pool> | undefined, preview: typeof main
  const thumb = document.createElement('canvas')
  const dest = configure(thumb)
  const zeros = new Float32Array(128)
  const scaled = [new Float32Array(64), new Float32Array(128), new Float32Array(128)]
  function scale(values: Float32Array, gain: number, out: Float32Array) {
    if (gain === 1) return values
    for (let i = 0; i < values.length; i++) out[i] = respond(values[i], gain)
    return out
  }
  const dummy = new Knobs()
  let lastSizeChange = 0
  function size(quality: number) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const dpr = min(devicePixelRatio, Math.sqrt(1_750_000 / max(1, w * h))) * clamp(quality, 0.4, 1)
    return [max(1, Math.round(w * dpr)), max(1, Math.round(h * dpr))]
  }
  return {
    lost: device.lost,
    // False means there is no finished picture at this size. Render one.
    present(quality: number) {
      const [width, height] = size(quality)
      return !!main && main.w === width && main.h === height && main.present(ctx)
    },
    clearWaves(b: Block) {
      live.fronts.delete(b)
      sent.delete(b)
    },
    sendWave(b: Block, isolate = false) {
      if (b.id === 28 && (isolate || manualWave !== b)) {
        live.fronts.delete(b)
        manualWave = b
      }
      sent.add(b)
    },
    resumeWaves() {
      manualWave = undefined
    },
    transition() {
      main?.transition()
    },
    destroy() {
      ctx.unconfigure()
      dest.unconfigure()
      main?.dispose()
      preview?.dispose()
      uniform.destroy()
      device.destroy()
    },
    thumbnail(c: HTMLCanvasElement, s: Scene, t = 0) {
      if (!preview || preview.w !== c.width || preview.h !== c.height) {
        preview?.dispose()
        thumb.width = c.width
        thumb.height = c.height
        preview = pool(c.width, c.height, true)
      }
      for (let j = 0; j < 128; j++)
        silentScope[j] = 0.42 * sin(j * 0.148 + t) * cos(j * 0.059) + 0.13 * sin(j * 0.41 + t)
      for (let j = 0; j < 64; j++)
        silentSpectrum[j] = 0.42 + 0.24 * sin(j * 0.42 + t) + 0.15 * sin(j * 3.8)
      const warm = s.layers.some((l) => l.fx.some(hasHistory)) || s.master.some(hasHistory)
      for (let i = 0; i < (warm ? 4 : 1); i++)
        preview.draw(
          dest,
          s,
          0.052,
          dummy,
          !i,
          [0, 0, 0],
          [],
          silentSpectrum,
          silentScope,
          zeros,
          false,
          t,
        )
      c.getContext('2d')?.drawImage(thumb, 0, 0)
    },
    render(
      s: Scene,
      dt: number,
      knobs: Knobs,
      touch: number[],
      rings: number[][],
      reset: boolean,
      spectrum: Float32Array,
      scope: Float32Array,
      side: Float32Array,
      quality: number,
      calm: boolean,
      response = 1,
      sample?: Sample,
      parts?: Instruments,
    ) {
      const [width, height] = size(quality)
      if (
        !main ||
        ((main.w !== width || main.h !== height) &&
          (dt === 0 || reset || performance.now() - lastSizeChange > 130))
      ) {
        lastSizeChange = performance.now()
        main?.dispose(true)
        canvas.width = width
        canvas.height = height
        main = pool(width, height, false, quality)
      }
      const gain = response * (calm ? 0.45 : 1)
      main.draw(
        ctx,
        s,
        dt,
        knobs,
        reset,
        touch,
        rings,
        scale(spectrum, gain, scaled[0]),
        scale(scope, gain, scaled[1]),
        scale(side, gain, scaled[2]),
        calm,
        0,
        sample,
        parts,
        gain,
      )
    },
  }
}
