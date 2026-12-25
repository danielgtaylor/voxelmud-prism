// The camera advances on a continuous path. The scenery is fixed to
// whole world-space stations. A new row enters beyond the fog, carrying
// bass and treble from when it first appeared. Side holds 32 such rows.
const { sin, cos, hypot, floor } = Math
export class FlightPath {
  private energy = new Float32Array(64)
  private last = -Infinity
  advance(f: Float32Array, z: number, steerX = 0, steerY = 0) {
    const seed = f[7],
      turn = f[446],
      climb = f[24]
    const x = (s: number) => turn * (5.3 * sin(s * 0.15 + seed) + 1.32 * sin(s * 0.304 + 0.71 * seed))
    const y = (s: number) =>
      climb * (3.24 * sin(s * 0.161 - 0.4 * seed) + 0.76 * sin(s * 0.33 + 0.68 * seed))
    let low = 0,
      high = 0
    for (let i = 0; i < 64; i++) {
      if (i < 22) low += f[100 + i]
      else high += f[100 + i]
    }
    low /= 22
    high /= 42
    const cell = floor(z)
    for (let i = 0; i < 32; i++) {
      const n = cell + i - 3,
        p = 308 + 4 * i,
        k = (n & 31) * 2
      if (n > this.last || cell + 28 < this.last) {
        this.energy[k] = low
        this.energy[k + 1] = high
      }
      f[p] = x(n)
      f[p + 1] = y(n)
      f[p + 2] = this.energy[k]
      f[p + 3] = this.energy[k + 1]
    }
    this.last = cell + 28
    // Look slightly into the next bend.
    const ex = x(z),
      ey = y(z),
      ahead = 4.2
    const vx = x(z + ahead) - ex,
      vy = y(z + ahead) - ey
    const len = hypot(vx, vy, ahead),
      flat = hypot(vx, ahead)
    const fx = vx / len,
      fy = vy / len,
      fz = ahead / len
    const rx = ahead / flat,
      rz = -vx / flat
    const bank = f[447] * (0.82 * (x(z + 2) + x(z - 2) - 2 * x(z)) + 0.36 * sin(z * 0.27 + seed))
    const roll = bank + (f[445] - 0.5) * 2 * Math.PI
    // Position, right, down, forward. Keep the draw coordinates local
    // even after hours of playback. The integer hash repeats every 4096.
    f[60] = ex
    f[61] = ey
    f[62] = z - cell
    f[63] = cell & 4095
    f[64] = rx
    f[65] = 0
    f[66] = rz
    f[67] = cos(roll)
    f[68] = fy * rz
    f[69] = flat / len
    f[70] = -fy * rx
    f[71] = sin(roll)
    // Strafe across the lane in screen coordinates even while banking.
    // Stay clear of the first row of cubes, including at the corners.
    const travel = Math.min(0.47, 0.72 / (hypot(steerX, steerY) || 1))
    f[60] += travel * (steerX * f[67] - steerY * f[71])
    f[61] += travel * (steerY * f[67] + steerX * f[71])
    f[72] = fx
    f[73] = fy
    f[74] = fz
    f[75] = 1.32 * 2 ** ((f[436] - 0.5) * 2.45)
    f[76] = low
    f[77] = high
  }
}

// One filtered RG lookup gives neighboring Z slices of a tileable
// 3D noise field. No volume upload or per-frame texture generation.
export function cloudNoise() {
  const data = new Uint8Array(257 * 257 * 2)
  let seed = 0x132768ac
  for (let i = 0; i < data.length; i += 2) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  // Duplicate the first edge so the clamp sampler also filters across the seam.
  for (let y = 0; y <= 256; y++)
    for (let x = 0; x <= 256; x++) {
      const p = (y * 257 + x) * 2
      data[p] = data[((y & 255) * 257 + (x & 255)) * 2]
      data[p + 1] = data[(((y + 17) & 255) * 257 + ((x + 37) & 255)) * 2]
    }
  return data
}
