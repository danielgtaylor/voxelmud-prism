import images from '../media/previews.json'
import { decode, type Scene } from './rack.ts'
import { dialog, el } from './ui.ts'

const factory: Record<string, string> = images
const visible = new Set<HTMLCanvasElement>()
const pending = new WeakMap<HTMLCanvasElement, Scene | string>()
// Keep at most a page of personal previews, without retaining the old DOM.
const cache = new Map<string, HTMLCanvasElement>()
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const tile = entry.target as HTMLCanvasElement
    if (entry.isIntersecting && pending.has(tile)) visible.add(tile)
    else visible.delete(tile)
    if (!tile.isConnected) observer.unobserve(tile)
  }
})
dialog.addEventListener('close', () => {
  if (dialog.open) return
  observer.disconnect()
  visible.clear()
})

export function previewCanvas() {
  const c = el('canvas')
  c.width = 240
  c.height = 148
  c.setAttribute('aria-hidden', 'true')
  return c
}

// Make's candidate scenes are transient. Only saved codes are cached.
export function queuePreview(source: string | Scene) {
  const tile = previewCanvas()
  const cached = typeof source === 'string' && cache.get(source)
  if (cached) tile.getContext('2d')?.drawImage(cached, 0, 0)
  else {
    pending.set(tile, source)
    observer.observe(tile)
  }
  return tile
}

export function presetImage(code: string) {
  if (!factory[code]) return queuePreview(code)
  const image = el('img')
  image.alt = ''
  image.decoding = 'async'
  image.loading = 'lazy'
  image.draggable = false
  image.src = factory[code]
  return image
}

export function paintTiles(draw: (tile: HTMLCanvasElement, scene: Scene) => void) {
  // One tile may need several warm-up frames for a feedback effect.
  if (!visible.size) return
  const start = performance.now()
  let drawn = 0
  for (const tile of visible) {
    visible.delete(tile)
    observer.unobserve(tile)
    const source = pending.get(tile)
    pending.delete(tile)
    if (!source || !tile.isConnected) continue
    if (typeof source === 'string') {
      const image = cache.get(source) ?? previewCanvas()
      if (!cache.has(source)) {
        draw(image, decode(source)!)
        cache.set(source, image)
        if (cache.size > 16) cache.delete(cache.keys().next().value!)
      }
      tile.getContext('2d')?.drawImage(image, 0, 0)
    } else draw(tile, source)
    if (++drawn === 2 || performance.now() - start > 3) break
  }
}
