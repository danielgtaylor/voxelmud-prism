import stage from './stage.wgsl?raw'
import fields from './fields.wgsl?raw'
import flight from './flight.wgsl?raw'
import { particleStride } from './particles.ts'
import { passes, scenePasses, type Pass, type Scene } from './rack.ts'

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
  function render(entryPoint: Pass): GPURenderPipelineDescriptor {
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
  const build = (name: Pass) =>
    name === 'advect'
      ? device.createComputePipelineAsync(compute())
      : device.createRenderPipelineAsync(render(name))
  return { layouts: { base, aux, write }, render, compute, build }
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
    return { build: workshop(device, format).build, leave }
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
  return {
    layouts: shop.layouts,
    // A pass failed after the opening. Other scenes would wait for ever.
    failed,
    render: (name: Pass) => built.get(name)!,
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
