import stage from './stage.wgsl?raw'
import fields from './fields.wgsl?raw'
import flight from './flight.wgsl?raw'
import { particleStride } from './particles.ts'
import { passes, scenePasses, specialKey, type Pass, type Scene } from './rack.ts'

const vertexEntry: Partial<Record<Pass, string>> = {
  finishFlight: 'buildFlight',
  bead: 'pointField',
  spark: 'sparkVertex',
  fiber: 'strand',
  building: 'tower',
  land: 'ridge',
  passage: 'ride',
  xyTrace: 'segment',
  stamp: 'brush',
}
// Numbers in Frame, the uniform block in stage.wgsl.
export const frameLength = 512
export const usesDepth = (pass: Pass) =>
  pass === 'passage' || pass === 'land' || pass === 'building' || pass === 'finishFlight'

// The top level of the shaders, by name.
const parts = new Map<string, string>()
const code = [stage, fields, flight].join('\n').replace(/\/\/.*/g, '')
let depth = 0,
  start = 0
for (const { 0: c, index } of code.matchAll(/[(){};]/g)) {
  if (c === '(' || c === '{') depth++
  else if (c !== ';') depth--
  if (depth || c === ')') continue
  const text = code.slice(start, index + 1)
  start = index + 1
  const name = text.match(/\b(?:fn|struct|const|override|alias|var(?:<.*?>)?)\s+(\w+)/)
  if (name) parts.set(name[1], text)
}
// Give each pass a module with only the parts it reaches. In WebKit the native
// shader also depends on what the same module built before, so a shared module
// would miss the system's cache whenever the order changes.
function reach(...names: string[]) {
  const found = new Set(names)
  for (const name of found)
    for (const word of parts.get(name)!.match(/[a-z]\w*/gi)!) if (parts.has(word)) found.add(word)
  return Array.from(found, (name) => parts.get(name)).join('\n')
}

// Shader constants that leave a pipeline with a single effect or source.
type Only = Record<string, number>
type Special = { name: Pass; only: Only; missed: number; seen: number; pipeline?: GPURenderPipeline }
// Draws before a special pipeline is built, and how many are kept. A scene has
// at most 28 blocks.
const patience = 90,
  maxSpecials = 48

function workshop(device: GPUDevice, format: GPUTextureFormat) {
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
  const inkLayout = device.createPipelineLayout({ bindGroupLayouts: [base, write] })
  const compute = (): GPUComputePipelineDescriptor => ({
    layout: inkLayout,
    compute: { module: device.createShaderModule({ code: reach('advect') }), entryPoint: 'advect' },
  })
  function render(entryPoint: Pass, only?: Only): GPURenderPipelineDescriptor {
    const vertex = vertexEntry[entryPoint] ?? 'vertex'
    const module = device.createShaderModule({ code: reach(vertex, entryPoint), label: entryPoint })
    const strip = entryPoint === 'passage' || entryPoint === 'land' || entryPoint === 'fiber'
    return {
      layout,
      primitive: strip ? { topology: 'triangle-strip' } : undefined,
      depthStencil: usesDepth(entryPoint)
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
        entryPoint: vertex,
      },
      fragment: {
        module,
        entryPoint,
        constants: only,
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
    }
  }
  const build = (name: Pass, only?: Only) =>
    name === 'advect'
      ? device.createComputePipelineAsync(compute())
      : device.createRenderPipelineAsync(render(name, only))
  // WebKit finishes the work on a pipeline at its first draw. When a helper has
  // drawn a pixel with it, the page's own device does not pause for that.
  function prime(pipeline: GPURenderPipeline) {
    const pixel = (usage: number) =>
      device.createTexture({ size: [1, 1], format: 'rgba16float', usage }).createView()
    const image = pixel(GPUTextureUsage.TEXTURE_BINDING)
    const frame = device.createBuffer({ size: frameLength * 4, usage: GPUBufferUsage.UNIFORM })
    const encoder = device.createCommandEncoder()
    const p = encoder.beginRenderPass({
      colorAttachments: [
        { view: pixel(GPUTextureUsage.RENDER_ATTACHMENT), loadOp: 'clear', storeOp: 'store' },
      ],
    })
    p.setPipeline(pipeline)
    p.setBindGroup(
      0,
      device.createBindGroup({
        layout: base,
        entries: [
          { binding: 0, resource: { buffer: frame } },
          { binding: 1, resource: image },
          { binding: 2, resource: device.createSampler() },
        ],
      }),
      [0],
    )
    p.setBindGroup(1, device.createBindGroup({ layout: aux, entries: [{ binding: 0, resource: image }] }))
    p.draw(3)
    p.end()
    device.queue.submit([encoder.finish()])
    return device.queue.onSubmittedWorkDone()
  }
  return { layouts: { base, aux, write }, render, compute, build, prime }
}

// A second device. WebKit runs the devices of one page on one queue, so this
// one lives in a frame of its own.
async function hire(format: GPUTextureFormat) {
  const frame = document.createElement('iframe')
  try {
    frame.hidden = true
    document.body.append(frame)
    const adapter = await frame.contentWindow!.navigator.gpu.requestAdapter()
    const device = await adapter!.requestDevice()
    const leave = () => {
      device.destroy()
      frame.remove()
    }
    return { ...workshop(device, format), leave }
  } catch {
    // Without it, pictures pause while the page's own device builds.
    frame.remove()
  }
}

// After an update WebKit takes a quarter of a second or more for each pipeline.
// A device builds them one by one and draws nothing meanwhile. So helpers build
// side by side, and the page's device then finds the results in the system's
// cache. Resolves once the first scene has what it needs.
export async function pipelines(device: GPUDevice, format: GPUTextureFormat, first?: Scene) {
  const shop = workshop(device, format)
  const built = new Map<Pass, GPURenderPipeline>()
  let advect: GPUComputePipeline | undefined
  let stopped = false
  let left: readonly Pass[] = passes
  const started = new Set<Pass>()
  function missing(s: Scene) {
    const wanted = scenePasses(s)
    return left.filter((name) => wanted.has(name))
  }
  // A scene that has to wait moves to the front.
  function ready(s: Scene) {
    if (!left.length) return true
    const wanted = missing(s)
    if (wanted.length) left = [...new Set([...wanted, ...left])]
    return !wanted.length
  }
  function add(name: Pass, pipeline: GPURenderPipeline | GPUComputePipeline) {
    if (name === 'advect') advect = pipeline as GPUComputePipeline
    else built.set(name, pipeline as GPURenderPipeline)
    left = left.filter((n) => n !== name)
  }
  if (first) ready(first)
  const opening = () => (first ? missing(first) : left)
  let fail: () => void
  const failed = new Promise<void>((resolve) => (fail = resolve))
  await new Promise<void>((resolve, reject) => {
    async function work(list: () => readonly Pass[], build?: (name: Pass) => Promise<unknown>) {
      for (let name; !stopped && (name = list().find((n) => !started.has(n))); ) {
        started.add(name)
        await build?.(name).catch(() => {})
        if (left.includes(name)) add(name, await shop.build(name))
        if (!opening().length) resolve()
      }
    }
    async function help() {
      const helper = await hire(format)
      await work(() => left, helper?.build).finally(helper?.leave)
    }
    // Nothing is drawn yet, so the page's own device can build as well.
    Promise.all([work(opening), help(), help(), help()]).catch((e) => {
      if (stopped) return
      stopped = true
      if (opening().length) return reject(e)
      console.error(e)
      fail()
    })
  })
  // The general effect and source pipelines carry the code of every kind. A
  // special one draws a single kind, the same way but faster. The general one
  // fills in until a helper has built it.
  const specials = new Map<number, Special>()
  // Stays true when there is no helper, a build is slow or anything fails. Then
  // the general pipelines go on drawing until the next launch, on purpose.
  let tailoring = false
  async function tailor() {
    tailoring = true
    const helper = await hire(format)
    // Not worth a pause, so never build without the helper.
    if (!helper) return
    const due = (s: Special) =>
      !s.pipeline && s.missed >= patience && performance.now() - s.seen < 1000
    try {
      for (let s; !stopped && (s = [...specials.values()].find(due)); ) {
        await helper.prime((await helper.build(s.name, s.only)) as GPURenderPipeline)
        const start = performance.now()
        s.pipeline = (await shop.build(s.name, s.only)) as GPURenderPipeline
        // The helper's work was not shared, and the picture stood still.
        if (performance.now() - start > 150) return
        const kept = [...specials].filter(([, s]) => s.pipeline)
        if (kept.length > maxSpecials)
          specials.delete(kept.reduce((a, b) => (b[1].seen < a[1].seen ? b : a))[0])
      }
      tailoring = false
    } catch (e) {
      if (!stopped) console.warn(e)
    } finally {
      helper.leave()
    }
  }
  function special(name: Pass, id: number, mode: number) {
    if (left.length || (name !== 'effect' && name !== 'generate')) return
    const key = specialKey(id, mode)
    let s = specials.get(key)
    if (!s) {
      const only: Only = name === 'effect' ? { onlyId: id } : { onlyId: id, onlyMode: mode }
      specials.set(key, (s = { name, only, missed: 0, seen: 0 }))
    }
    s.seen = performance.now()
    if (!s.pipeline && ++s.missed >= patience && !tailoring) void tailor()
    return s.pipeline
  }
  return {
    layouts: shop.layouts,
    // A pass failed after the opening. Other scenes would wait for ever.
    failed,
    // Previews leave out what they draw and get the general pipeline.
    render: (name: Pass, id = -1, mode = 0) =>
      (id < 0 ? undefined : special(name, id, mode)) ?? built.get(name)!,
    get advect() {
      return advect
    },
    ready,
    // Build now what a preview needs.
    require(s: Scene) {
      if (left.length)
        for (const name of missing(s))
          add(
            name,
            name === 'advect'
              ? device.createComputePipeline(shop.compute())
              : device.createRenderPipeline(shop.render(name)),
          )
    },
    stop() {
      stopped = true
    },
  }
}
