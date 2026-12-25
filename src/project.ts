import {
  blocks, decode, encode, isSource, link, maskFamily, maskNames, oscIndex, paintBytes, sources,
  type Link, type Scene,
} from './rack.ts'

// A local record adds an optional, independently versioned mask bank to the
// playable code. Old saves and presets have no bank. Never append it to a URL.
export type Project = { code: string; masks?: string }

function maskBank(s: Scene) {
  const data: number[] = []
  function write(l: Link) {
    data.push(l.band, l.depth + 100, l.release, l.attack, l.curve)
  }
  blocks(s).forEach((b, i) => {
    if (!b.otherMasks) return
    for (const [family, mask] of Object.entries(b.otherMasks)) {
      data.push(i, Number(family), ...(mask.paint ?? []))
      for (const r of mask.routes) {
        data.push(r.base)
        write(r)
        write(r.secondary)
      }
    }
  })
  return data.length ? '1.' + btoa(String.fromCharCode(...data)) : undefined
}

export function project(s: Scene, code = encode(s)): Project {
  return { code, masks: maskBank(s) }
}

export function sameProject(a: Project | undefined, b: Project) {
  return a?.code === b.code && a.masks === b.masks
}

export function restoreProject({ code, masks }: Project): Scene | null {
  const scene = decode(code)
  if (!scene || masks === undefined) return scene
  // At most 24 effects × (5 two-byte headers + 96 paint bytes + 14
  // eleven-byte routes). Reject malformed local data before it reaches Make.
  if (typeof masks !== 'string' || masks.length > 8322 || !masks.startsWith('1.')) return null
  try {
    const data = atob(masks.slice(2))
    const all = blocks(scene)
    const lfoCount = scene.lfos.length
    let k = 0
    function take(max = 100) {
      const n = data.charCodeAt(k++)
      if (!(n <= max)) throw Error('Invalid mask field')
      return n
    }
    function readLink() {
      const band = take(sources.length - 1)
      if (oscIndex(band) >= lfoCount) throw Error('Missing LFO')
      return link(band, take(200) - 100, take(), take(), take(2))
    }
    while (k < data.length) {
      const b = all[take(all.length - 1)]
      const family = take(maskNames.length - 1)
      if (!family || isSource(b.id) || family !== maskFamily(family)) return null
      if (family === maskFamily(b.mask ?? 0) || b.otherMasks?.[family]) return null
      const paint = family === 7 ? Array.from({ length: paintBytes }, () => take(255)) : undefined
      const routes = Array.from({ length: family >= 5 ? 4 : 2 }, () => ({
        base: take(), ...readLink(), secondary: readLink(),
      }))
      const bank = (b.otherMasks ??= {})
      bank[family] = { routes, paint }
    }
    return maskBank(scene) === masks ? scene : null
  } catch {
    return null
  }
}
