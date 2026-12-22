import { studies } from './presets.ts'
import { decode, encode, type Scene } from './rack.ts'

type Entry = { key: string; code: string; name: string; star: boolean; at: number }
const root = 'prism.m6.'
const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
export const original = studies.map((s) => encode(s.scene))
export function sceneTitle(s: Scene, code = encode(s)) {
  const i = original.indexOf(code)
  return i >= 0 ? studies[i].name : s.layers.length ? 'My remix' : 'Blank preset'
}
// Drafts have a separate key per running window. A stale window can never
// overwrite the current session, even if two instances resume the same draft.
export class Library {
  items: Entry[] = []
  draftKey = 'draft.' + uid()
  memory = false
  constructor() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const id = localStorage.key(i)!
        if (!id.startsWith(root)) continue
        try {
          const v = JSON.parse(localStorage.getItem(id)!)
          if (
            !v ||
            typeof v.name !== 'string' ||
            typeof v.star !== 'boolean' ||
            !Number.isFinite(v.at) ||
            !decode(v.code)
          )
            continue
          this.items.push({
            key: id.slice(root.length),
            name: v.name.slice(0, 48),
            star: v.star,
            code: v.code,
            at: v.at,
          })
        } catch {}
      }
    } catch {
      this.memory = true
    }
  }
  get drafts() {
    return this.items.filter((x) => x.key.startsWith('draft.')).sort((a, b) => b.at - a.at)
  }
  get saved() {
    return this.items.filter((x) => !x.key.startsWith('draft.')).sort((a, b) => b.at - a.at)
  }
  private put(entry: Entry) {
    this.items = this.items.filter((x) => x.key !== entry.key)
    this.items.unshift(entry)
    try {
      localStorage.setItem(root + entry.key, JSON.stringify(entry))
    } catch {
      this.memory = true
    }
  }
  branch() {
    this.draftKey = 'draft.' + uid()
  }
  draft(scene: Scene) {
    this.put({
      key: this.draftKey,
      code: encode(scene),
      name: sceneTitle(scene),
      at: Date.now(),
      star: false,
    })
    for (const x of this.drafts.slice(24)) this.remove(x.key)
  }
  save(s: Scene, name: string, star = false) {
    this.put({
      key: 'save.' + uid(),
      code: encode(s),
      name: name.trim().slice(0, 48) || sceneTitle(s),
      star,
      at: Date.now(),
    })
  }
  star(scene: Scene) {
    const code = encode(scene)
    const entry =
      this.saved.find((x) => x.code === code && x.star) ?? this.saved.find((x) => x.code === code)
    if (entry) this.put({ ...entry, star: !entry.star })
    else this.save(scene, sceneTitle(scene), true)
    return !entry?.star
  }
  remove(key: string) {
    this.items = this.items.filter((x) => x.key !== key)
    try {
      localStorage.removeItem(root + key)
    } catch {
      this.memory = true
    }
  }
}
