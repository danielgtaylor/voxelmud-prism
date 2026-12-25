import { studies } from './presets.ts'
import { decode, encode, name, shareTitle, type Scene } from './rack.ts'
import { project, restoreProject, sameProject, type Project } from './project.ts'

type Entry = Project & { key: string; name: string; star: boolean; at: number; receivedTitle?: string }
const root = 'prism.m6.'
const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
export const original = studies.map((s) => encode(s.scene))
export function sceneTitle(s: Scene, code = encode(s)) {
  const i = original.indexOf(code)
  return i >= 0 ? studies[i].name : s.layers.length ? 'My remix' : 'Blank preset'
}
export function draftName(s: Scene, from?: string) {
  const title = sceneTitle(s)
  if (title !== 'My remix') return title
  if (from && from !== 'My remix' && from !== 'Blank preset') return from
  return s.layers.map(l => name(l.source)).join(' + ')
}
// Drafts have a separate key per running window. A stale window can never
// overwrite the current session, even if two instances resume the same draft.
export class Library {
  items: Entry[] = []
  draftKey = 'draft.' + uid()
  private pending = new Map<string, Entry | null>()
  memory = false
  damaged = false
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
            !Number.isFinite(v.at)
          )
            continue
          if (!restoreProject(v)) {
            // Keep a playable scene even if its local extension is damaged.
            if (v.masks === undefined || !decode(v.code)) continue
            delete v.masks
            this.damaged = true
          }
          this.items.push({
            key: id.slice(root.length),
            name: v.name.slice(0, 48),
            star: v.star,
            code: v.code,
            masks: v.masks,
            receivedTitle: shareTitle(v.receivedTitle) || undefined,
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
  // A smaller write succeeding doesn't make a failed save durable.
  // Retry pending entries when space becomes available.
  private write(key: string, value: Entry | null) {
    const attempt = (id: string, item: Entry | null) => {
      try {
        if (item) localStorage.setItem(root + id, JSON.stringify(item))
        else localStorage.removeItem(root + id)
        this.pending.delete(id)
        return true
      } catch {
        this.pending.set(id, item)
        return false
      }
    }
    if (attempt(key, value))
      for (const [id, item] of this.pending) attempt(id, item)
    this.memory = this.pending.size > 0
  }
  temporary(key: string) {
    return this.pending.has(key)
  }
  private put(entry: Entry) {
    this.items = this.items.filter((x) => x.key !== entry.key)
    this.items.unshift(entry)
    this.write(entry.key, entry)
  }
  branch() {
    this.draftKey = 'draft.' + uid()
  }
  draft(scene: Scene, from?: string, receivedTitle?: string) {
    this.put({
      key: this.draftKey,
      ...project(scene),
      name: receivedTitle || draftName(scene, from),
      receivedTitle,
      at: Date.now(),
      star: false,
    })
    // Never evict a recoverable draft for a write that failed.
    if (!this.memory) for (const x of this.drafts.slice(24)) this.remove(x.key)
  }
  save(s: Scene, name: string, star = false) {
    this.put({
      key: 'save.' + uid(),
      ...project(s),
      name: name.trim().slice(0, 48) || sceneTitle(s),
      star,
      at: Date.now(),
    })
  }
  star(scene: Scene, title = sceneTitle(scene)) {
    const active = project(scene)
    const matches = this.saved.filter((x) => sameProject(x, active))
    const entry = matches.find((x) => x.star) ?? matches[0]
    if (entry) this.put({ ...entry, star: !entry.star })
    else this.save(scene, title, true)
    return !entry?.star
  }
  remove(key: string) {
    this.items = this.items.filter((x) => x.key !== key)
    this.write(key, null)
  }
}
