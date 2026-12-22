// A unit-radius tube. Integrate its unit tangent on a fixed distance grid
// so turns don't stretch the markings or change the speed. Maximum curvature
// is below hypot(.89*.41+.31*.69, .59*.337+.24*.57) = .67 per unit.
// Send the local centerline only, reusing the effect's three unused audio
// arrays. The GPU sweeps a circle around each tangent.
export const ringCount = 64
export function bendTrack(f: Float32Array, distance: number, seed: number, bend: number, climb: number) {
  const step = 0.3
  const first = Math.floor(distance / step) - 9
  f[17] = first * step
  f[18] = distance / step - first
  let x = 0,
    y = 0,
    z = 0
  for (let i = 0; i < ringCount; i++) {
    f[100 + i] = x
    f[164 + i] = y
    f[308 + i] = z
    const s = (first + i + 0.5) * step
    const yaw = bend * (0.89 * Math.cos(0.41 * s + seed) + 0.31 * Math.cos(0.69 * s - 0.32 * seed))
    const pitch =
      climb * (0.59 * Math.cos(0.337 * s + 0.76 * seed) - 0.24 * Math.sin(0.57 * s + 0.9 * seed))
    const horizontal = step * Math.cos(pitch)
    x += horizontal * Math.sin(yaw)
    y += step * Math.sin(pitch)
    z += horizontal * Math.cos(yaw)
  }
}
