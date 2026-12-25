// The inner loop of the instrument model and the memory it works in. The loop
// runs in wasm, four numbers at a time. Where wasm is refused, as in Lockdown
// Mode or under a strict content policy, the same loop runs in JavaScript.
import code from './convolve.generated.ts'

// Detail needs 0.65 MB. Pages that are never touched cost nothing, and a fixed
// size keeps the views valid for the life of the model.
const bytes = 1 << 20

// output = bias + weights × inputs, for a multiple of 16 outputs. Weights are
// stored as [block of 16 outputs][input][16]. Only the first `count` inputs take
// part. `at` says where the weights of each one start inside a block. A block
// is `size` floats.
type Convolve = (
  weights: Float32Array,
  size: number,
  value: Float32Array,
  at: Uint32Array,
  count: number,
  bias: Float32Array,
  output: Float32Array,
) => void

const plain: Convolve = (weights, size, value, at, count, bias, output) => {
  // Half a block at a time, which fits the processor's registers.
  for (let i = 0; i < output.length; i += 8) {
    const start = (i >> 4) * size + (i & 8)
    let a = bias[i],
      b = bias[i + 1],
      c = bias[i + 2],
      d = bias[i + 3],
      e = bias[i + 4],
      f = bias[i + 5],
      g = bias[i + 6],
      h = bias[i + 7]
    for (let k = 0; k < count; k++) {
      const x = value[k],
        w = start + at[k]
      a += weights[w] * x
      b += weights[w + 1] * x
      c += weights[w + 2] * x
      d += weights[w + 3] * x
      e += weights[w + 4] * x
      f += weights[w + 5] * x
      g += weights[w + 6] * x
      h += weights[w + 7] * x
    }
    output[i] = a
    output[i + 1] = b
    output[i + 2] = c
    output[i + 3] = d
    output[i + 4] = e
    output[i + 5] = f
    output[i + 6] = g
    output[i + 7] = h
  }
}

export function convolver(wasm = true) {
  let convolve = plain,
    buffer: ArrayBuffer | undefined,
    top = 0
  if (wasm)
    try {
      const memory = new WebAssembly.Memory({ initial: bytes / 65536 })
      const module = new WebAssembly.Module(Uint8Array.from(atob(code), (c) => c.charCodeAt(0)))
      const kernel = new WebAssembly.Instance(module, { env: { memory } }).exports as {
        convolve: (...args: number[]) => void
        __heap_base: WebAssembly.Global
      }
      convolve = (weights, size, value, at, count, bias, output) =>
        kernel.convolve(
          weights.byteOffset,
          size,
          value.byteOffset,
          at.byteOffset,
          count,
          bias.byteOffset,
          output.byteOffset,
          output.length,
        )
      top = kernel.__heap_base.value
      buffer = memory.buffer
    } catch {}
  const memory = buffer ?? new ArrayBuffer(bytes)
  const take = (n: number) => {
    const at = top
    top += Math.ceil(n / 4) * 16
    return at
  }
  return {
    simd: !!buffer,
    convolve,
    floats: (n: number) => new Float32Array(memory, take(n), n),
    offsets: (n: number) => new Uint32Array(memory, take(n), n),
  }
}
