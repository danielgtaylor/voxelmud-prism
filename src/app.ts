import './style.css'
import { paintTiles, presetImage, previewCanvas, queuePreview } from './previews.ts'
import detailedModel from '../media/detail.txt?raw'
import encodedModel from '../media/instruments.txt?raw'
import { Instruments } from './instruments.ts'
import { Sound, native, tabInput, labels, type Source } from './audio.ts'
import {
  clamp,
  fresh,
  isPart,
  isParticle,
  waveFeed,
  usesParts,
  drawingPart,
  blocks,
  isInk,
  isWatercolor,
  isBrush,
  isPath,
  decode,
  encode,
  invitation,
  type Block,
  type Scene,
  type Link,
} from './rack.ts'
import { premieres, offbeat, studies, lessons } from './presets.ts'
import { Modulator } from './modulation.ts'
import { keywords } from './guide.ts'
import { Library, original, sceneTitle, draftName } from './library.ts'
import { project, restoreProject, sameProject } from './project.ts'
import { BeatClock } from './clocks.ts'
import { Gesture, TapTempo, sample } from './motion.ts'
import { Editor } from './editor.ts'
import { FrameBudget, frameLoop, frameMeter } from './timing.ts'
import { renderer } from './renderer.ts'
import {
  labelValue,
  get,
  icon,
  el,
  box,
  button,
  tool,
  choice,
  panel,
  pressed,
  notify,
  edited,
  clearEdit,
  control,
  dialog,
  type Icon,
} from './ui.ts'
import { share, openCode, showRecoveryCode } from './share.ts'
import { openCapture, captureFrame } from './capture.ts'
import { saveMedia } from './saveMedia.ts'
import { isInteractive, isTyping } from './keys.ts'
import { watchOffline, type OfflineState } from '../vmkit/web/offline.ts'

document.documentElement.dataset.vm = 'prism'
const library = new Library(),
  sound = new Sound(),
  mod = new Modulator(),
  tapped = new TapTempo(),
  rhythm = new BeatClock()
const art = get<HTMLCanvasElement>('#art')
const timing = frameMeter(get('#timing'))
const budget = new FrameBudget()
const meter = get<HTMLCanvasElement>('#meter').getContext('2d')!
const layout = { x: 0, y: 0, unit: 1 }
const originalScene = structuredClone(studies[0].scene)
// The grid, the manual arrows and Auto all use the same ordered list.
const matching = (test: (b: Block) => boolean) => studies.filter(({ scene }) => blocks(scene).some(test))
const collections = {
  All: studies,
  Learn: lessons,
  Flight: premieres,
  Offbeat: offbeat,
  Tunnels: matching((b) => b.id === 7 || b.id === 34 || (b.id === 1 && b.mode === 0)),
  Ink: matching((b) => isInk(b) || isWatercolor(b) || b.id === 36 || b.id === 38),
  Pens: matching(isPath),
  Brushes: matching(isBrush),
  Instruments: matching(usesParts),
  Particles: matching(isParticle),
  Masks: matching((b) => !!b.mask),
}
type Collection = keyof typeof collections
const personal = ['Favorites', 'My scenes', 'Drafts'] as const
type Playlist = Collection | (typeof personal)[number]
let selection: Playlist = 'All'
let activeSearch = ''
let position = ''
const presetEntries = new Map(
  studies.map((item, i) => [
    item,
    {
      key: original[i],
      name: item.name,
      code: original[i],
      terms: keywords(item.scene) + (lessons.some((l) => l === item) ? ' learn' : ''),
    },
  ]),
)
function entries(group: Playlist) {
  if (group === 'Drafts')
    return library.drafts.map(x => ({
      ...x,
      name: x.name === 'My remix' ? draftName(decode(x.code)!) : x.name,
    }))
  if (group === 'Favorites' || group === 'My scenes')
    return library.saved.filter((x) => group !== 'Favorites' || x.star)
  return collections[group].map((item) => presetEntries.get(item)!)
}
function matchingEntries(items: ReturnType<typeof entries>, query: string) {
  if (!query.trim()) return items
  const words = query.toLowerCase().trim().split(/\s+/)
  return items.filter((x) => {
    const text = x.name.toLowerCase() + ' ' + ('terms' in x ? x.terms : keywords(decode(x.code)!))
    return words.every((w) => text.includes(w))
  })
}
function currentIndex(items: ReturnType<typeof matchingEntries>) {
  const active = project(scene)
  // Saved copies may be visually identical. Keep the selected copy's position
  // and use it as an anchor for arrow navigation after an edit.
  const selected = items.findIndex((item) => item.key === selectedKey)
  if (selected >= 0 && sameProject(items[selected], active)) return selected
  const match = items.findIndex((item) => sameProject(item, active))
  return match < 0 ? selected : match
}
const embedded = document.documentElement.dataset.invite
// Local players can share a storage origin. Resume only this player's
// own draft, even after opening another page or replacing a file in place.
const bookmark = 'prism.opened.' + location.pathname
function latestDraft() {
  if (!embedded) return library.drafts[0]
  try {
    const mark = JSON.parse(localStorage.getItem(bookmark) ?? 'null')
    if (mark?.invite === embedded) return library.drafts.find(d => d.key === mark.key)
  } catch {}
}
const latest = latestDraft()
const initial = location.hash.slice(1) || (latest ? '' : embedded ?? '')
const incoming = invitation(initial)
let scene = incoming?.scene ?? (latest && restoreProject(latest)) ?? originalScene
let resumed = !!(embedded && !incoming && latest && (latest.masks || latest.code !== embedded.split('#').at(-1)))
let selectedKey = encode(scene)
function recall(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
function remember(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {}
}
// A scene from someone else stays still until the user picks how to start.
// Remember its code so a reload can't play it from the saved draft instead.
let waiting = recall('prism.waiting')
function hold(code: string) {
  if (waiting === code) return
  waiting = code
  remember('prism.waiting', code)
}
if (incoming) hold(selectedKey)
let target = incoming?.start ?? 0,
  sharedClock = 0,
  heard = false
let resumeSource: Source | undefined,
  resumeAt = 0,
  resuming = false
const olderRipples: number[][] = []
let gpu: Awaited<ReturnType<typeof renderer>> | undefined
// The last scene whose shaders were ready.
let shown = scene
let reset = true,
  dirty = true,
  // Show the picture again without changing it, unless its size changed.
  repaint = true,
  // The next scene fades in once it can be drawn.
  fading = false,
  editing = false,
  watching = false,
  drift = false,
  driftAt = 0
// A frozen picture draws nothing, so it stops asking for frames. Whatever can
// change the picture or the controls goes through one of these four.
const nextFrame = frameLoop(frame, () =>
  !frozen || dialog.open || sound.active || !!target || retryAt < Infinity ||
  (!!gpu && (reset || dirty || repaint)))
function redraw() {
  dirty = true
  nextFrame()
}
function showAgain() {
  repaint = true
  nextFrame()
}
// Time spent frozen or hidden never reaches the picture.
function skipPause() {
  last = performance.now()
  nextFrame()
}
// Every dialog may hold previews and live values.
new MutationObserver(nextFrame).observe(dialog, { attributes: true, attributeFilter: ['open'] })
let frozen = matchMedia('(prefers-reduced-motion: reduce)').matches,
  calm = frozen || recall('prism.motion') === 'calm',
  dim = 0
// The still picture while a received scene waits for a choice.
let gated = false,
  frozenBefore = false
let origin = 0,
  now = performance.now(),
  last = now
let test: Link | undefined,
  testEnd = 0,
  quiet = 0
let pointer = [0, 0, 0],
  touch = [0, 0, 0],
  ripple = [0, 0, 2],
  held = false,
  pointerId = -1
let gesture: Gesture | null = null,
  hide = 0,
  draft = 0,
  openInvite = !!incoming
// This context follows the edit, never the shared code. A lesson stays
// attached to its particular effect even when the stack is reordered.
type Sender = { title?: string }
function beginScene(s: Scene, sender?: Sender, draftLabel?: string) {
  const code = encode(s)
  const study = studies[original.indexOf(code)]
  const lesson = lessons.find(l => l === study)
  const active = project(s, code)
  const local = library.saved.find(x => sameProject(x, active))?.name
  return {
    // Undo entries share this object, so one choice covers every edit.
    motion: code === waiting ? { pending: true } : undefined,
    from: sender?.title || local || (study ? 'From ' + study.name : draftLabel),
    received: sender && (sender.title || !study) ? { code, title: sender.title } : undefined,
    // Undo changes the scene, but shouldn't reopen a dismissed tip.
    lesson: lesson && { tip: lesson.tip, dismissed: false, compared: false, complete: false,
      initial: lesson.scene.layers[0].fx[0] },
    target: lesson ? s.layers[0].fx[0] : undefined,
  }
}
let session = beginScene(scene, incoming ?? (latest?.receivedTitle ? { title: latest.receivedTitle } : undefined), latest?.name)
const editor = new Editor({
  lesson: () => {
    const { lesson, target } = session
    if (!lesson || lesson.dismissed || !target || !blocks(scene).includes(target)) return
    return { target, progress: lesson }
  },
  scene: () => scene,
  changed,
  repaint: redraw,
  checkpoint,
  thumb: queuePreview,
  sendWave,
  clearWaves: b => gpu?.clearWaves(b),
  resumeWaves,
  test: (k) => {
    if (frozen) {
      notify('Choose Animate to see the test pulse.')
      return
    }
    test = k
    testEnd = performance.now() + 520
    redraw()
  },
})
const reduced = () => frozen || calm
function setCalm(on: boolean) {
  calm = on
  redraw()
  remember('prism.motion', on ? 'calm' : 'full')
}
// Hold or release the picture to match the scene that is open now. Leaving
// a waiting scene restores the user's own Freeze setting.
function syncMotion() {
  const wait = !!session.motion?.pending
  if (wait === gated) return
  gated = wait
  if (wait) {
    frozenBefore = frozen
    frozen = true
    pin()
  } else frozen = frozenBefore
  skipPause()
  budget.reset()
  timing.show(editing, frozen)
  updateInvite()
}
function startMotion() {
  if (!gated) return
  if (session.motion) session.motion.pending = false
  hold('')
  gated = frozen = false
  skipPause()
  resetPhase()
  timing.show(editing, frozen)
  updateInvite()
  transport()
  wake()
  if (editing) notify('Shared scene opened in Make · Undo to go back')
}
get('#startMotion').onclick = startMotion
get('#startCalm').onclick = () => {
  setCalm(true)
  startMotion()
}
let waveTimer = 0
function resumeWaves() {
  clearTimeout(waveTimer)
  gpu?.resumeWaves()
  get('#wavePulse').hidden = true
  editor.waveStatus()
}
function sendWave(b: Block) {
  if (frozen) return notify('Choose Animate to see this effect.')
  if (!gpu) return
  const guided = session.target === b && !session.lesson?.dismissed
  gpu.sendWave(b, guided)
  if (b.id !== 28) return
  const seconds = guided ? 15 : 2
  editor.waveStatus({ target: b, seconds })
  clearTimeout(waveTimer)
  waveTimer = window.setTimeout(resumeWaves, seconds * 1000)
  if (reduced()) return
  const pulse = get('#wavePulse')
  const at = (i: number) => mod.knobs.get(b.routes[i]) ?? b.routes[i].base / 100
  const area = art.getBoundingClientRect()
  pulse.style.left = area.left + area.width * at(5) + 'px'
  pulse.style.top = area.top + area.height * at(6) + 'px'
  pulse.hidden = false
  pulse.getAnimations().forEach(a => a.cancel())
  pulse.animate([
    { opacity: 1, transform: 'scale(.25)' },
    { opacity: 0, transform: 'scale(1.8)' },
  ], { duration: 560, easing: 'ease-out' })
}
const clock = () => (sound.active ? sound.time : performance.now() / 1000)
const cached = (active = project(scene)) => library.saved.find((x) => sameProject(x, active))
const sceneIndex = () => original.indexOf(encode(scene))
function thumbnail(s: Scene) {
  const c = previewCanvas()
  gpu?.thumbnail(c, s)
  return c
}
// Undo and local saves use the same snapshot, including inactive masks.
function snapshot() {
  const all = blocks(scene)
  return {
    ...project(scene),
    motion: session.motion,
    from: session.from,
    received: session.received,
    lesson: session.lesson,
    target: session.target ? all.indexOf(session.target) : -1,
  }
}
type HistoryEntry = ReturnType<typeof snapshot>
const previous: HistoryEntry[] = [], next: HistoryEntry[] = []
function historyUI() {
  get('#undo').disabled = !previous.length
  get('#redo').disabled = !next.length
}
function checkpoint() {
  clearEdit()
  const entry = snapshot()
  const last = previous.at(-1)
  if (!sameProject(last, entry) || last?.received !== entry.received) previous.push(entry)
  if (previous.length > 72) previous.shift()
  next.length = 0
  historyUI()
}
// Browsers may clear the offline copy and saved scenes of a page that is rarely
// opened. Ask to keep them once something is saved. Safari and Chrome decide
// without a prompt, and nothing changes if they refuse.
function keepStorage() {
  if (!native) void navigator.storage?.persist?.().catch(() => {})
}
const storageWarning = 'Storage unavailable for some changes. Save again when space is available. A code keeps active masks only.'
function saveDraft(from?: string) {
  const warned = library.memory
  // An edit made before the choice changes the code to wait for.
  if (session.motion?.pending) hold(encode(scene))
  const guest = session.received
  library.draft(scene, from, guest && guest.code === encode(scene) ? guest.title : undefined)
  if (embedded && !library.temporary(library.draftKey)) {
    try {
      localStorage.setItem(bookmark, JSON.stringify({ invite: embedded, key: library.draftKey }))
    } catch {
      notify('Open your edits from Drafts next time.', 5000)
    }
  }
  if (library.memory && !warned) notify(storageWarning, 8000)
}
function flush() {
  if (!draft) return
  clearTimeout(draft)
  draft = 0
  saveDraft(cached()?.name ?? session.from)
}
function preserve() {
  flush()
  const active = project(scene)
  if ((active.masks || sceneIndex() < 0) && !cached(active)) {
    if (!library.drafts.some((x) => sameProject(x, active))) saveDraft(session.from)
    library.branch()
  }
}
function changed(clear = false, saveDraft = true) {
  if (clear) reset = true
  redraw()
  const active = project(scene)
  const { code } = active
  const copy = library.saved.find((x) => x.key === selectedKey && sameProject(x, active))
  const guest = code === session.received?.code ? session.received : undefined
  const title = guest?.title ?? copy?.name ?? cached(active)?.name ??
    (guest ? 'Shared remix' : sceneTitle(scene, code))
  const pageTitle = guest?.title ? guest.title + ' · Prism' : 'Prism · VoxelMud'
  if (document.title !== pageTitle) document.title = pageTitle
  if (title !== get('#title').textContent) get('#title').textContent = title
  get('#shuffle').disabled = !scene.layers.length
  const where = get('#listName')
  const listName = activeSearch ? 'Search' : selection === 'All' ? 'Preset' : selection
  const header = listName + (position ? ' · ' + position : '')
  if (where.textContent !== header) where.textContent = header
  const label = title + ' · ' + header + ' · Browse presets'
  if (get('#scenes').getAttribute('aria-label') !== label) {
    get('#scenes').setAttribute('aria-label', label)
    get('#scenes').title = label
  }
  pressed(
    get('#heart'),
    library.saved.some((x) => x.star && sameProject(x, active)),
  )
  if (saveDraft) {
    clearTimeout(draft)
    draft = window.setTimeout(flush, 220)
  }
  historyUI()
}
function autoBpm() {
  if (sound.active && !sound.builtIn && sound.bank.confidence >= 0.45 && sound.bank.bpm)
    return sound.bank.bpm
  return 122
}
// Join music that is already playing on its own beat. Sunroof's tempo is
// known. Other songs need a confident pulse. Never guess a downbeat, and
// leave manual tempos and shared countdowns on their own clocks.
function songBeats() {
  if (!scene.autoTempo || !sound.active || sharedClock) return 0
  if (sound.builtIn) return (sound.time * 122) / 60
  return sound.bank.bpm && sound.bank.confidence >= 0.45 ? sound.bank.phase : 0
}
function resetPhase() {
  budget.reset()
  origin = clock()
  rhythm.reset(scene.autoTempo ? autoBpm() : scene.bpm, songBeats())
  mod.reset()
  touch = [0, 0, 0]
  ripple = [0, 0, 2]
  olderRipples.length = 0
  held = false
  reset = true
  nextFrame()
  if (sharedClock) {
    origin -= (Date.now() - sharedClock) / 1000
  }
}
function setScene(s: Scene, undo?: HistoryEntry, sender?: Sender) {
  resumeWaves()
  retryScene()
  const wasBlank = !scene.layers.length
  // A color edit changes the next brush stroke, not the paint, particles
  // or trails already on the canvas. Preserve GPU keys and live clocks.
  const colorOnly = undo && (s.palette !== scene.palette || s.custom.join() !== scene.custom.join()) &&
    sameProject(project({ ...scene, palette: s.palette, custom: s.custom }), undo)
  if (colorOnly) {
    scene.palette = s.palette
    scene.custom = s.custom
  } else scene = structuredClone(s)
  if (undo) {
    const all = blocks(scene)
    session = {
      motion: undo.motion, from: undo.from, received: undo.received, lesson: undo.lesson, target: all[undo.target],
    }
  } else {
    // Only a link, code or page has a sender.
    if (sender) hold(encode(scene))
    const draft = library.drafts.find(x => x.key === selectedKey)
    session = beginScene(scene, sender ?? (draft?.receivedTitle ? { title: draft.receivedTitle } : undefined), draft?.name)
  }
  gesture = null
  syncMotion()
  if (!undo || wasBlank || !scene.layers.length) editor.reset()
  if (editing) editor.draw(!undo)
  if (!colorOnly) resetPhase()
  // Opening a draft must not reshuffle the list we're navigating.
  changed(!colorOnly, !!undo || selection !== 'Drafts')
  transport()
}
function load(s: Scene, group: Playlist = 'All', key?: string, search = '', sender?: Sender) {
  selection = group
  activeSearch = search.trim()
  selectedKey = key ?? encode(s)
  const list = matchingEntries(entries(group), activeSearch)
  const index = list.findIndex((item) => item.key === selectedKey)
  position = index >= 0 ? index + 1 + '/' + list.length : ''
  preserve()
  if (group === 'Drafts') library.branch()
  dialog.close()
  pin()
  openInvite = false
  resumed = false
  updateInvite()
  checkpoint()
  setScene(s, undefined, sender)
  if (watching) {
    changedInWatch = false
    wake()
  }
}
function newBlank() {
  target = sharedClock = 0
  load(fresh([]))
  if (!editing) mode(true)
  edited('Started a blank scene')
}
get('#newScene').onclick = newBlank
function restore(from: HistoryEntry[], to: HistoryEntry[]) {
  const item = from.pop()
  if (!item) return
  to.push(snapshot())
  setScene(restoreProject(item)!, item)
  notify(from === previous ? 'Undone' : 'Redone', 1100)
  if (watching) changedInWatch = false
}
get('#undo').onclick = () => restore(previous, next)
get('#redo').onclick = () => restore(next, previous)
get('#shuffle').onclick = () => editor.shuffle()
get('#heart').onclick = () => {
  const on = library.star(scene, get('#title').textContent!)
  if (on) keepStorage()
  notify(
    library.memory
      ? storageWarning
      : on
        ? 'Saved in Favorites'
        : 'Removed from Favorites',
  )
  changed()
}
function save() {
  const input = el('input', 'name')
  input.value = get('#title').textContent || sceneTitle(scene)
  input.maxLength = 48
  input.setAttribute('aria-label', 'Scene name')
  const keep = button(
    'Save a copy',
    () => {
      library.save(scene, input.value)
      keepStorage()
      session.received = undefined
      session.from = input.value.trim() || sceneTitle(scene)
      selectedKey = library.saved[0].key
      dialog.close()
      changed()
      notify(library.memory ? storageWarning : 'Saved in My scenes', library.memory ? 8000 : 2400)
    },
    'save',
    'primary',
  )
  input.onkeydown = (e) => {
    if (e.key === 'Enter') keep.click()
  }
  panel('Save scene', [
    input,
    el('p', '', 'This device keeps all masks, drawings and links. Shared codes, links and pages keep only the active mask on each effect.'),
    el('small', '', 'Your title stays here unless you share it. Moving paint and trails start fresh.'),
    // The Mac app and Home Screen apps keep their own storage.
    ...(native || matchMedia('(display-mode: standalone)').matches
      ? []
      : [el('small', '', 'Browsers can clear saved scenes. Copy the code from Share to keep the active scene.')]),
    box(
      'spread',
      button('Cancel', () => dialog.close()),
      keep,
    ),
  ])
  input.focus()
  input.select()
}
get('#save').onclick = save
function consumeLink() {
  if (location.hash)
    try {
      history.replaceState(null, '', location.pathname + location.search)
    } catch {}
}
if (incoming) consumeLink()
window.addEventListener('hashchange', () => {
  if (!location.hash) return
  const parsed = invitation(location.hash)
  if (!parsed) {
    notify('Could not read that scene. Your draft is unchanged.')
    return
  }
  consumeLink()

  accept(parsed.scene, parsed.start, parsed.title)
})
function accept(s: Scene, start: number, title?: string) {
  target = start
  sharedClock = 0
  load(s, 'All', undefined, '', { title })
  wake()
  openInvite = !editing
  updateInvite()
}

function browse(group: Playlist = selection, page?: number, query = activeSearch) {
  const limit = 16
  const builtIn = group in collections
  const all = entries(group)
  const search = el('input', 'sceneSearch')
  search.type = 'search'
  search.placeholder = matchMedia('(max-width: 590px)').matches
    ? 'Name or tool'
    : 'Find a preset, tool or sound'
  search.setAttribute('aria-label', 'Find a preset, tool or sound')
  search.value = query
  const status = el('small', 'resultCount')
  status.setAttribute('role', 'status')
  const results = box('results')
  const tabs = box('tabs')
  const filters = box('presetFilters')
  function tab(label: string, key: Playlist, active: boolean) {
    const b = button(label, () => browse(key, 0, ''))
    pressed(b, active)
    return b
  }
  tabs.append(tab('Presets', 'All', builtIn))
  for (const key of personal) tabs.append(tab(key, key, key === group))
  if (builtIn)
    for (const key of Object.keys(collections) as Collection[])
      filters.append(tab(key, key, key === group))

  const body: HTMLElement[] = [tabs]
  if (builtIn) body.push(filters)
  if (group === 'Learn')
    body.push(el('small', 'learnHint', 'Pick a preset, then open Make to try its experiment.'))
  const searchRow = box('searchRow', search, status)
  body.push(searchRow, results)
  function show(requested?: number) {
    const text = search.value
    const items = matchingEntries(all, text)
    const index = currentIndex(items)
    status.textContent = String(items.length) + ' ' + (items.length === 1 ? 'scene' : 'scenes')
    results.replaceChildren()
    searchRow.querySelector('button')?.remove()
    const grid = box('grid library')
    const last = builtIn ? 0 : Math.max(0, Math.ceil(items.length / limit) - 1)
    const current = Math.max(0, Math.min(requested ?? Math.floor(index / limit), last))
    const visible = builtIn ? items : items.slice(current * limit, (current + 1) * limit)
    const currentProject = project(scene)
    for (const entry of visible) {
      const { name, key, code } = entry
      const item = box('shelf')
      const tile = button('', () => load(restoreProject(entry)!, group, key, text), undefined, 'tile')
      const label = el('span', '', name)
      tile.append(presetImage(code), label)
      if (library.temporary(key)) label.append(el('small', 'draftTime', 'This visit only'))
      if (group === 'Drafts' && 'at' in entry) {
        const time = new Date(entry.at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
        label.append(el('small', 'draftTime', time))
      }
      pressed(tile, key === items[index]?.key && sameProject(entry, currentProject))
      item.append(tile)
      if (group === 'My scenes' || group === 'Drafts') {
        item.append(
          tool(
            'delete',
            'Delete ' + name,
            () => {
              panel(group === 'Drafts' ? 'Delete draft?' : 'Delete saved copy?', [
                el('p', '', name),
                box(
                  'spread',
                  button('Keep', () => browse(group, current, text)),
                  button(
                    'Delete',
                    () => {
                      library.remove(key)
                      changed()
                      browse(group, current, text)
                    },
                    'delete',
                    'danger',
                  ),
                ),
              ])
            },
            'remove',
          ),
        )
      }
      grid.append(item)
    }
    if (items.length > 1) {
      const playSet = button(
        'Play all ' + items.length,
        () => {
          load(restoreProject(items[0])!, group, items[0].key, text)
          if (!watching) mode(false)
          if (!sound.active && !sound.pending) void play(sound.kind)
          toggleDrift()
        },
        'play',
        'primary',
      )
      playSet.title = 'Auto play with ' + sound.title
      searchRow.append(playSet)
    }
    const empty =
      group === 'Favorites'
        ? 'Press the heart to add a scene to your favorites.'
        : group === 'Drafts'
          ? 'Edits are kept in a local draft.'
          : 'Save a copy to start your collection.'
    results.append(
      items.length
        ? grid
        : el('p', '', text.trim() ? 'No matches here. Try a shorter search or another list.' : empty),
    )
    if (last) {
      const prev = button('Previous', () => show(current - 1), 'left')
      const next = button('Next', () => show(current + 1), 'right')
      prev.disabled = current === 0
      next.disabled = current === last
      results.append(box('spread', prev, el('small', '', current + 1 + ' / ' + (last + 1)), next))
    }
    const active = grid.querySelector<HTMLElement>('[aria-pressed=true]')
    if (active)
      grid.scrollTop = Math.max(
        0,
        active.getBoundingClientRect().top -
          grid.getBoundingClientRect().top -
          (grid.clientHeight - active.clientHeight) / 2,
      )
  }
  search.oninput = () => show(0)
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      e.stopPropagation()
      results.querySelector<HTMLButtonElement>('.tile')?.click()
    }
  }
  body.push(
    box(
      'spread shelfActions',
      button('New blank', newBlank, 'plus', 'quiet'),
      button('Open code', () => openCode(accept, thumbnail), 'link', 'quiet'),
      button('Save current', save, 'save'),
    ),
  )
  panel('Browse presets', body, 'wideSheet')
  show(page)
}
get('#scenes').onclick = () => browse()
function shareScene() {
  const title = get('#title').textContent!
  share(
    scene,
    (time) => {
      target = time
      sharedClock = 0
      openInvite = false
      updateInvite()
    },
    target,
    accept,
    thumbnail,
    title,
    gpu ? () => {
      showAgain()
      openCapture(art, sound, frozen, shareScene, saveMedia)
    } : undefined,
  )
}
get('#share').onclick = shareScene
get('#accept').onclick = () => {
  openInvite = false
  updateInvite()
  void play('demo')
}
get('#seeGesture').onclick = () => {
  openInvite = false
  mode(true)
}
get('#dismiss').onclick = () => {
  openInvite = false
  target = 0
  sharedClock = 0
  updateInvite()
}
let displayed = ''
function updateInvite() {
  const distance = target - Date.now()
  if (target && distance <= 0) {
    sharedClock = target
    target = 0
    sound.alignDemo(sharedClock)
    openInvite = false
    resetPhase()
    // The choice stays up. Starting later joins the countdown in progress.
    if (!gated) notify(
      distance < -1100 ? 'Started ' + Math.floor(-distance / 1000) + 's ago' : 'Go! Start your song',
      1800,
    )
  }
  const text = target
    ? 'Start your song in ' + Math.ceil(distance / 1000) + 's'
    : (session.received?.title || 'Shared scene') + (gated ? '' : ' · Try your music')
  const line = text + (gated ? ' · May flash or move fast' : '')
  if (line !== displayed) {
    get('#inviteText').textContent = displayed = line
  }
  get('#invite').hidden = !target && !openInvite && !gated
  if (target || openInvite || gated) document.body.classList.remove('sleep')
  if (!target && distance <= 0 && sharedClock) wake()
  get('#startMotion').hidden = !gated
  get('#startMotion').textContent = calm ? 'Start calm' : 'Start'
  get('#startCalm').hidden = !gated || calm
  get('#dismiss').hidden = gated
  get('#accept').hidden = !!target || gated
  get('#seeGesture').hidden = !!target || gated || !scene.loop
}
function audioPanel() {
  const l = box('list')
  function source(name: string, hint: string, glyph: Icon, kind: Source) {
    const b = choice(name, hint, glyph, () => {
      if (kind === 'file') upload.click()
      else void play(kind)
    })
    if (sound.kind === kind && sound.active) b.classList.add('selected')
    l.append(b)
  }
  source(
    'Room mic',
    'Clap, sing or play a speaker nearby. No sound is sent to the speakers.',
    'mic',
    'mic',
  )
  if (native)
    source(
      'Mac audio',
      'Listen to this Mac, including alerts. Try with headphones. Some streams may stay silent.',
      'monitor',
      'mac',
    )
  source('Sunroof', 'Built-in Rift loop · 122 BPM', 'music', 'demo')
  source('Open a song', 'Play a local audio file on repeat', 'file', 'file')
  if (tabInput)
    source(
      'Tab audio',
      'Choose a browser tab and share its audio. Prism stops video immediately. Audio capture continues when you switch tabs until you stop it.',
      'monitor',
      'tab',
    )
  const volume = control('Song volume', Math.round(sound.volume * 100), (v) => sound.setVolume(v / 100), undefined, 0, 100, undefined, 55)
  const response = control(
    'Music response',
    Math.round(mod.response * 100),
    (v) => {
      mod.response = v / 100
      redraw()
    },
    undefined,
    0,
    175,
    undefined,
    100,
  )
  const help = el('p', '', 'Only one source at a time. Audio stays on this device.')
  const sync = choice('Beat sync', tempoStatus(), 'tempo', tempo)
  sync.id = 'tempo'
  sync.disabled = !!gesture
  tempoValue = sync.querySelector('small')!
  panel('Sound', [
    l,
    sync,
    response,
    el('p', '', 'How much the picture reacts in this session. Try 0% to see the scene without music.'),
    volume,
    help,
  ])
}
function promptText() {
  if (gated) return 'Picture paused · Choose how to start'
  if (frozen) return 'Picture frozen · Choose Animate to start'
  if (!scene.layers.length && !editing) return 'Open Make to add a layer'
  if (editing) return scene.loop ? 'Loop playing · Drag to take over' : 'Drag the picture to play'
  if (sound.pending) return 'Starting sound…'
  if (!sound.active) return sound.builtIn
    ? 'Preview · Play Sunroof or choose Sound → Room mic'
    : 'No sound yet · Press Play or choose Sound'
  const study = studies[sceneIndex()]
  if (lessons.some(l => l === study)) return study.cue
  if (sound.kind === 'mic') {
    return study?.cue ?? 'Try a clap or play a song nearby'
  }
  return sound.live ? 'Listening on this device' : 'Drag to play · Tap to hide controls'
}
function transport() {
  const live = sound.active || sound.pending
  get('#play').replaceChildren(icon(live ? 'stop' : 'play'))
  const label = (live ? 'Stop ' : 'Play ') + sound.title
  get('#play').setAttribute('aria-label', label)
  get('#play').title = label
  get('#track').textContent = sound.pending ? 'Starting…' : sound.title
  const status = sound.pending ? 'Sound' : !sound.active ? 'Preview' : sound.live ? 'Listening' : 'Playing'
  const state = get('#soundState')
  state.textContent = sound.active ? status : 'Sound'
  state.classList.toggle('active', sound.active)
  get('#source').setAttribute('aria-label', 'Sound · ' + status + ' · ' + sound.title)
  get('#source').title = 'Choose sound source'
  const rec = get('#record')
  rec.classList.toggle('busy', !!gesture)
  rec.setAttribute(
    'aria-label',
    gesture ? 'Cancel loop' : scene.loop ? 'Edit gesture loop' : 'Loop gesture',
  )
  rec.replaceChildren(
    icon(gesture ? 'stop' : scene.loop ? 'loop' : 'hand'),
    el('span', '', gesture ? 'Cancel' : scene.loop ? 'Loop on' : 'Loop gesture'),
  )
  get('#bars').hidden = !gesture
  get('#prompt').hidden = !!gesture
  get('#prompt span').textContent = promptText()
  get('#prompt').style.opacity = '1'
  get('#freeze').replaceChildren(
    icon(frozen ? 'play' : 'freeze'),
    el('span', '', frozen ? 'Animate' : 'Freeze'),
  )

  for (const sel of ['#freeze']) {
    get(sel).setAttribute('aria-label', frozen ? 'Animate picture' : 'Freeze picture')
    get(sel).title = get(sel).getAttribute('aria-label')!
  }
  measure()
}
const upload = get<HTMLInputElement>('#upload')
upload.onchange = () => {
  if (upload.files?.[0]) void play('file', upload.files[0])
  upload.value = ''
}
get('#source').onclick = audioPanel
get('#play').onclick = () => (sound.active || sound.pending ? sound.stop() : void play(sound.kind))
sound.onerror = (msg) => notify(msg, 5000)
let parts: Instruments | undefined
let listening = false,
  detail = false
sound.onanalysis = (values, dt, wave, rate) => {
  if (!sound.active || frozen || document.hidden) return
  if (listening) parts?.measure(sound.bank.magnitude, dt, wave, rate)
  mod.analyze(editor.displayed(scene), values, dt, listening ? parts?.scores : undefined)
}
sound.onstate = () => {
  quiet = 0
  heard = false
  // The meter may have only one frame left to settle.
  lastMeter = 0
  parts?.reset()
  gesture = null
  transport()
  if (watching) wake()
  if (sound.active) {
    if (sharedClock) sound.alignDemo(sharedClock)
    openInvite = false
    updateInvite()
  }
  if (sound.active && !resuming) resetPhase()
  else {
    // Stopping, or picking up where an interruption left off, keeps the
    // picture and its clock running.
    origin = clock() - rhythm.seconds
    rhythm.locked = false
  }
  if (sound.active) resuming = false
}
async function play(kind: Source, file?: File, at = 0, resume = false) {
  resumeSource = undefined
  resuming = resume
  get('#resume').hidden = true
  dialog.close()
  await sound.play(kind, file, at)
  if (document.hidden && sound.live && sound.kind !== 'tab') {
    pauseInput()
    return
  }
  if (sound.active && sound.processed && sound.kind === 'mic')
    notify('Your device is filtering the mic. Music may sound quieter to Prism.', 5000)
}
function freeze() {
  // Animate is as clear a choice as Start.
  if (gated) return startMotion()
  frozen = !frozen
  budget.reset()
  timing.show(editing, frozen)
  if (frozen) {
    gesture = null
    sound.partWave = false
    pin()
  } else {
    skipPause()
    parts?.reset()
  }
  transport()
}
get('#freeze').onclick = freeze
function record() {
  if (gesture) {
    gesture = null
    transport()
    notify('Loop cancelled')
    return
  }
  if (gated) return
  if (frozen) freeze()
  const start = clock()
  sharedClock = 0
  origin = start
  rhythm.reset(rhythm.bpm)
  gesture = new Gesture(start, rhythm.bpm)
  transport()
  notify('Draw for four bars in Make. Lift to leave a gap.', 2200)
}
get('#record').onclick = () => {
  if (!scene.loop || gesture) {
    record()
    return
  }
  panel('Gesture loop', [
    box(
      'list',
      choice('Draw a new loop', 'Replace the current move in four bars', 'rec', () => {
        dialog.close()
        record()
      }),
      choice('Clear gesture', 'Keep your visual settings', 'delete', () => {
        dialog.close()
        checkpoint()
        scene.loop = ''
        changed()
        transport()
      }),
    ),
  ])
}
function loopTick() {
  if (!gesture) return
  const t = clock(),
    progress = gesture.progress(t)
  gesture.write(t, pointer)
  get('#bars').style.setProperty('--phase', 100 * progress + '%')
  get('#record span').textContent = 'Cancel · ' + Math.ceil((1 - progress) * gesture.duration) + 's'
  if (progress >= 1) {
    const path = gesture.result()
    gesture = null
    if (path) {
      checkpoint()
      scene.loop = path
      changed()
      notify('Gesture saved · Loops in Make and Perform')
    } else notify('No gesture yet. Draw while the bars fill.')
    transport()
  }
}
let tempoValue: HTMLElement | undefined
function tempoStatus() {
  const bpm = Math.round(rhythm.bpm) + ' BPM'
  if (!scene.autoTempo) return 'Manual · ' + bpm
  if (gesture) return 'Recording at ' + bpm
  if (!sound.active) return 'Auto · ' + bpm + ' until music starts'
  if (sound.builtIn) return 'Auto · ' + sound.title + ' · 122 BPM'
  return rhythm.locked ? 'Following the beat · ' + bpm : 'Listening for beats · ' + bpm
}
function tempo() {
  tempoValue = el('p', '', tempoStatus())
  const follow = button(
    'Follow music',
    () => {
      if (!scene.autoTempo) {
        checkpoint()
        scene.autoTempo = true
        scene.bpm = 122
        resetClock(autoBpm())
        changed()
        tempo()
      }
    },
    'wave',
  )
  pressed(follow, scene.autoTempo)
  const slider = control(
    'Manual tempo',
    Math.round(rhythm.bpm),
    (v) => set(v, true),
    (v) => v + ' BPM',
    40,
    220,
    checkpoint,
    122,
    { unit: 'BPM', commitSame: () => scene.autoTempo },
  )
  const input = slider.querySelector('input')!
  function resetClock(bpm: number) {
    sharedClock = 0
    origin = clock()
    rhythm.reset(bpm)
  }
  function set(bpm: number, drag = false) {
    if (!drag) checkpoint()
    scene.autoTempo = false
    scene.bpm = bpm
    resetClock(bpm)
    pressed(follow, false)
    input.value = String(bpm)
    labelValue(input)
    slider.querySelector('output')!.textContent = bpm + ' BPM'
    changed()
  }
  const tap = button(
    'Tap to the beat',
    () => {
      const bpm = tapped.tap(performance.now())
      if (bpm) {
        delete tempoValue!.dataset.tapping
        set(bpm)
      } else {
        const status = tempoValue!
        status.textContent = 'Tap again'
        status.dataset.tapping = 'true'
        window.setTimeout(() => delete status.dataset.tapping, 1600)
      }
    },
    'tempo',
    'primary tap',
  )
  panel('Beat sync', [
    tempoValue,
    el('p', '', 'Beat LFOs and gesture loops follow steady music. They keep time through quiet parts.'),
    box(
      'switch',
      follow,
      button(
        'Restart here',
        () => {
          resetClock(rhythm.bpm)
          dialog.close()
        },
        'reset',
      ),
    ),
    el(
      'p',
      '',
      'Can’t hear the music or counting too fast? Tap along or set a speed to switch to manual.',
    ),
    slider,
    tap,
    box(
      'switch',
      button('Half', () => set(Math.max(40, Math.round(rhythm.bpm / 2)))),
      button('Double', () => set(Math.min(220, Math.round(rhythm.bpm * 2)))),
    ),
    button('Sound', audioPanel, 'back', 'quiet'),
  ])
}
// Keeping a display on is opt-in, limited to visible Perform sessions.
let keepAwake = false,
  energySaver = false,
  screenLock: WakeLockSentinel | undefined,
  lockPending = false
async function updateScreenLock() {
  if (!keepAwake || !watching || document.hidden) {
    const old = screenLock
    screenLock = undefined
    await old?.release().catch(() => {})
    return
  }
  if (lockPending || screenLock || !navigator.wakeLock) return
  lockPending = true
  try {
    const lock = await navigator.wakeLock.request('screen')
    screenLock = lock
    lock.addEventListener('release', () => {
      if (screenLock === lock) screenLock = undefined
    })
    if (!keepAwake || !watching || document.hidden) void updateScreenLock()
  } catch {
    keepAwake = false
    notify('This device did not allow the screen to stay awake.')
    if (dialog.open && get('#question').textContent === 'Performance') settings()
  } finally {
    lockPending = false
  }
}
// Only the hosted page carries this marker. Portable, exported and native
// players never register a worker. Settings reuses one live status line.
const hosted = !!document.querySelector('meta[name="prism-offline"]')
const offlineText: Record<OfflineState, string> = {
  preparing: 'Preparing for offline use…',
  ready: 'Ready to use offline',
  update: 'Update ready · Close every Prism window, then reopen',
  unavailable: 'Offline use unavailable',
}
const offlineStatus = el('small', 'fine', offlineText.preparing)
offlineStatus.id = 'offlineStatus'
offlineStatus.setAttribute('role', 'status')
if (hosted)
  watchOffline('./offline.js', (state) => {
    offlineStatus.textContent = offlineText[state]
  })
function settings() {
  const c = choice('Calm motion', 'Reduce speed, music response, highlights and sudden changes', 'sun', () => {
    setCalm(!calm)
    updateInvite()
    settings()
  })
  pressed(c, calm)
  const saver = choice(
    'Energy saver',
    'Aim for 30 fps in Perform and turn off panel blur',
    'tempo',
    () => {
      energySaver = !energySaver
      if (watching) budget.reset()
      document.body.classList.toggle('saving', energySaver)
      settings()
    },
  )
  pressed(saver, energySaver)
  const list = box('list', c, saver)
  if (navigator.wakeLock) {
    const awake = choice(
      'Keep screen awake',
      'Ask the device to stay awake while Perform is visible. Uses more battery.',
      'monitor',
      () => {
        keepAwake = !keepAwake
        void updateScreenLock()
        settings()
      },
    )
    pressed(awake, keepAwake)
    list.append(awake)
  }
  const screen = control(
    'Dim picture',
    dim,
    (v) => {
      dim = v
      get('#shade').style.opacity = String(dim * 0.01)
    },
    (v) => v + '%',
    0,
    85,
    undefined,
    0,
  )
  const stats = el(
    'small',
    '',
    art.width +
      ' × ' +
      art.height +
      ' · ' +
      (gpu ? 'WebGPU' : 'Graphics unavailable') +
      ' · ' +
      Math.round(budget.quality * 100) +
      '% quality' +
      (budget.fps && !frozen && gpu ? ' · ' + budget.fps + ' fps' : ''),
  )
  panel('Performance', [
    list,
    screen,
    el(
      'p',
      '',
      'B opens presets. In Make, tap the frame time to compare edits. Double tap in Perform or press F for fullscreen. P freezes the picture. M switches modes. In Perform, D toggles Auto and the arrows change scenes. In Make, undo with ⌘Z or Ctrl+Z.',
    ),
    stats,
    ...(hosted ? [offlineStatus] : []),
  ])
}
get('#settings').onclick = settings

function measure() {
  const area = art.getBoundingClientRect()
  layout.x = area.left + area.width / 2
  layout.y = area.top + area.height / 2
  layout.unit = Math.max(1, Math.min(area.width, area.height * 1.45) / 2.9)
  showAgain()
}
let changedInWatch = false
let touchOverlay = false
let duration = 30,
  dissolve = true,
  onBeat = false
let changeBeat = 0
function mode(make: boolean) {
  resumeWaves()
  budget.reset()
  if (!make && editing) editor.cancelLink()
  clearEdit()
  pin()
  lift()
  touch = [0, 0, 0]
  held = false
  ripple = [0, 0, 2]
  olderRipples.length = 0
  gesture = null
  testEnd = 0
  clearTimeout(hide)
  document.body.classList.remove('sleep')
  editing = make
  // Keep one picker and one keyboard target. Make reserves the dock for editing.
  if (make) get('.left').append(get('#scenes'))
  else get('#next').before(get('#scenes'))
  timing.show(editing, frozen)
  watching = !make
  void updateScreenLock()
  document.body.classList.toggle('editing', make)
  document.body.classList.toggle('watching', watching)
  get('#studio').hidden = !make
  get('#modbar').hidden = !make
  pressed(get('#make'), make)
  pressed(get('#perform'), watching)
  art.setAttribute(
    'aria-label',
    make
      ? 'Interactive picture. Drag, tap or use arrow keys.'
      : 'Music visualization. Drag to play, tap for controls or double tap for fullscreen.',
  )
  if (make) {
    openInvite = false
    if (changedInWatch) {
      editor.reset()
      changed(false, selection !== 'Drafts')
    }
    editor.draw()
  } else {
    flush()
    changedInWatch = false
    wake()
  }
  updateInvite()
  transport()
}
function perform() {
  if (!watching) mode(false)
  sleep()
}
function fullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {})
    return
  }
  if (!document.fullscreenEnabled) {
    notify('Fullscreen is unavailable in this window.')
    return
  }
  perform()
  void document.documentElement.requestFullscreen().catch(() => {
    wake()
    notify('Fullscreen is unavailable in this window.')
  })
}
function sleep() {
  if (!watching || dialog.open || target || gated) return
  clearTimeout(hide)
  art.focus({ preventScroll: true })
  document.body.classList.add('sleep')
}
function wake() {
  if (!watching) return
  document.body.classList.remove('sleep')
  clearTimeout(hide)
  const idle = !sound.active && !drift
  hide = window.setTimeout(
    () => {
      if (
        dialog.open ||
        document.querySelector('button:focus-visible, input:focus-visible') ||
        document.querySelector('button:active')
      ) {
        wake()
        return
      }
      sleep()
    },
    idle ? 12000 : touchOverlay ? 4800 : 2650,
  )
}
get('#make').onclick = () => {
  if (!editing) mode(true)
}
get('#perform').onclick = () => {
  if (sound.active || drift) perform()
  else if (editing) mode(false)
  else wake()
}
get('#watch').hidden = !document.fullscreenEnabled
get('#watch').onclick = fullscreen
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement
  get('#watch').replaceChildren(icon(full ? 'minimize' : 'expand'))
  get('#watch').title = full ? 'Exit fullscreen' : 'Fullscreen'
  get('#watch').setAttribute('aria-label', get('#watch').title)
  if (!full) wake()
  measure()
})
// Capture across the canvas, controls and dialogs, including WebKit's
// mouse-only events. Touch produces compatibility mouse events on release.
let revealedByMove = -Infinity
function mouseActivity() {
  if (!watching || pointerId !== -1) return
  if (document.body.classList.contains('sleep')) revealedByMove = performance.now()
  touchOverlay = false
  wake()
}
window.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') mouseActivity()
  },
  true,
)
window.addEventListener(
  'mousemove',
  (e) => {
    if (e.movementX || e.movementY) mouseActivity()
  },
  true,
)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') wake()
})
document.addEventListener('pointerdown', (e) => {
  touchOverlay = e.pointerType === 'touch'
  if (e.target !== art) {
    lastTap = undefined
    wake()
  }
})
document.addEventListener('focusin', (e) => {
  if (e.target !== art && e.target instanceof HTMLElement && e.target.matches(':focus-visible')) wake()
})
dialog.addEventListener('close', wake)
function rotation() {
  const row = box('switch')
  for (const n of [10, 30, 60, 120]) {
    const b = button(n >= 60 ? n / 60 + ' min' : n + ' s', () => {
      duration = n
      changeBeat = 0
      driftAt = performance.now()
      rotation()
    })
    pressed(b, n === duration)
    row.append(b)
  }
  const trans = choice('Crossfade', 'Blend scenes when motion is enabled', 'layers', () => {
    dissolve = !dissolve
    rotation()
  })
  pressed(trans, dissolve)
  const beat = choice(
    'On beat',
    'After the timer, wait for the next beat when the rhythm is clear.',
    'music',
    () => {
      onBeat = !onBeat
      changeBeat = 0
      rotation()
    },
  )
  pressed(beat, onBeat)
  panel('Auto play', [
    el(
      'p',
      '',
      'Pinned keeps one preset. Auto follows ' +
        (activeSearch
          ? 'matches for “' + activeSearch + '”'
          : selection === 'All'
            ? 'all scenes'
            : selection) +
        ' in order. Choose a preset in another list to switch.',
    ),
    row,
    beat,
    trans,
    button(
      drift ? 'Stay here' : 'Start auto play',
      () => {
        dialog.close()
        toggleDrift()
      },
      drift ? 'lock' : 'drift',
      'primary',
    ),
  ])
}
get('#interval').onclick = rotation
function pin() {
  if (drift) get('#notice').hidden = true
  drift = false
  const b = get('#drift')
  b.classList.remove('auto')
  b.title = 'Pinned · Keep this preset. Click for Auto play.'
  pressed(b, false)
  b.setAttribute('aria-label', b.title)
  b.replaceChildren(icon('lock'), 'Pinned')
}
function toggleDrift() {
  if (!watching) return
  if (drift) {
    pin()
    notify('Pinned · Animation continues')
    return
  }
  if (gated) return
  if (frozen) freeze()
  drift = true
  wake()
  changeBeat = 0
  driftAt = performance.now()
  const b = get('#drift')
  b.classList.add('auto')
  b.title = 'Auto play · Click to pin this preset'
  pressed(b, true)
  b.setAttribute('aria-label', b.title)
  b.replaceChildren(icon('drift'), 'Auto')
  notify(
    (activeSearch
      ? 'Matches · every '
      : selection === 'All'
        ? 'Changing scenes every '
        : selection + ' · every ') +
      duration +
      ' seconds' +
      (onBeat ? ' on beat' : '') +
      '. Tap Auto to pin.',
    3200,
  )
}
function traverse(offset: number, automatic = false) {
  if (!automatic) wake()
  let list = matchingEntries(entries(selection), activeSearch)
  if (!list.length) {
    selection = 'All'
    activeSearch = ''
    list = entries(selection)
  }
  const i = currentIndex(list)
  const nextIndex = i < 0 ? (offset > 0 ? 0 : list.length - 1) : (i + offset + list.length) % list.length
  const item = list[nextIndex]
  position = nextIndex + 1 + '/' + list.length
  if (item.key === list[i]?.key && sameProject(item, project(scene))) {
    if (automatic) pin()
    return
  }
  if (!changedInWatch) {
    preserve()
    checkpoint()
    changedInWatch = true
  }
  selectedKey = item.key
  openInvite = resumed = false
  updateInvite()
  changeBeat = 0
  driftAt = performance.now()
  // A held picture has no time to finish a crossfade.
  if (dissolve && !reduced() && item.code !== waiting) fading = true
  if (!automatic) retryScene()
  scene = restoreProject(item)!
  const guest = 'receivedTitle' in item && item.receivedTitle ? { title: item.receivedTitle } : undefined
  session = beginScene(scene, guest, selection === 'Drafts' ? item.name : undefined)
  gesture = null
  const held = gated
  syncMotion()
  resetPhase()
  changed(false, false)
  if (gated !== held) transport()
  else get('#prompt span').textContent = promptText()
}
get('#prev').onclick = () => traverse(-1)
get('#next').onclick = () => traverse(1)
get('#drift').onclick = toggleDrift
window.addEventListener('resize', measure)
function move(e: PointerEvent) {
  if (e.pointerId !== pointerId) return
  if (watching) {
    if (!press) return
    if (!press.dragged) {
      // Only a deliberate drag takes the stage from the music or a loop.
      // Remember crossings even when a stroke ends back where it started.
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 10) return
      press.dragged = true
      lastTap = undefined
      if (!frozen) sleep()
    }
    if (frozen) return
  }
  pointer = [
    clamp((e.clientX - layout.x) / layout.unit, -1.6, 1.6),
    clamp((e.clientY - layout.y) / layout.unit, -1, 1),
    1,
  ]
  gesture?.write(clock(), pointer)
}
function ring(x: number, y: number) {
  if (ripple[2] < 1.2) {
    olderRipples.unshift(ripple)
    if (olderRipples.length > 3) olderRipples.pop()
  }
  ripple = [x, y, 0]
}
// Use the completed click (a user activation on touch as well). Browsers
// that synthesize no dblclick on touch still deliver the two taps.
let lastTap: { x: number; y: number; at: number } | undefined
let press: { x: number; y: number; touch: boolean; dragged: boolean } | undefined
art.onclick = (e) => {
  if (!watching) return
  const start = press
  press = undefined
  if (start?.dragged || (start && e.detail && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10)) {
    lastTap = undefined
    return
  }
  touchOverlay = !!start?.touch
  const double = lastTap && (touchOverlay
    ? e.timeStamp - lastTap.at < 380 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 32
    : e.detail === 2)
  lastTap = double ? undefined : { x: e.clientX, y: e.clientY, at: e.timeStamp }
  if (double) fullscreen()
  // A small movement just ahead of the click can already have woken
  // the controls. Treat the pair as a single reveal.
  else if (
    document.body.classList.contains('sleep') ||
    (!touchOverlay && performance.now() - revealedByMove < 450)
  ) {
    revealedByMove = -Infinity
    wake()
  } else sleep()
}
art.onpointerdown = (e) => {
  if (watching) {
    if (!e.isPrimary || e.button !== 0 || pointerId !== -1) return
    press = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', dragged: false }
    pointerId = e.pointerId
    art.setPointerCapture(pointerId)
    return
  }
  if (editing && editor.paint(e, mod)) return
  if (pointerId !== -1) {
    ring(
      clamp((e.clientX - layout.x) / layout.unit, -2.3, 2.3),
      clamp((e.clientY - layout.y) / layout.unit, -1.7, 1.7),
    )
    return
  }
  // A stray tap isn't an answer to the motion notice.
  if (gated) return
  if (frozen) freeze()
  pointerId = e.pointerId
  art.setPointerCapture(e.pointerId)
  get('#prompt').style.opacity = '0'
  openInvite = false
  updateInvite()
  move(e)
  ring(pointer[0], pointer[1])
  touch[0] = pointer[0]
  touch[1] = pointer[1]
  held = true
}
art.onpointermove = move
function lift() {
  pointer[2] = 0
  pointerId = -1
  gesture?.write(clock(), pointer)
}
art.onlostpointercapture = (e) => {
  if (pointerId === e.pointerId) lift()
}
window.addEventListener('blur', lift)
window.addEventListener('pagehide', () => {
  flush()
  sound.stop()
})
function pauseInput() {
  resumeSource = sound.kind
  resumeAt = sound.position
  sound.stop()
  // Sunroof is a short loop and starts over. A song keeps its place.
  get('#resume').textContent = (resumeSource === 'demo' ? 'Restart ' : 'Resume ') + labels[resumeSource]
  get('#resume').hidden = false
  wake()
}
sound.oninterrupt = pauseInput
get('#resume').onclick = () => {
  if (resumeSource) void play(resumeSource, undefined, resumeAt, resumeSource !== 'demo')
}
document.addEventListener('visibilitychange', () => {
  budget.reset()
  sound.pauseAnalysis(document.hidden)
  void updateScreenLock()
  if (document.hidden) {
    if (!frozen) parts?.reset()
    flush()
    gesture = null
    lift()
    if (sound.live && sound.kind !== 'tab') pauseInput()
    else if (sound.pending && sound.kind !== 'tab') sound.stop()
    transport()
  } else {
    // Trails, paint and a frozen picture survive in GPU textures. measure()
    // presents a frozen one again, in case the browser dropped the canvas.
    // A lost device still resets in launch().
    skipPause()
    wake()
    measure()
  }
})
window.addEventListener('keydown', (e) => {
  if (dialog.open || e.altKey || (e.repeat && ['Space', 'KeyM', 'KeyD', 'KeyF', 'KeyP'].includes(e.code)))
    return
  if (e.metaKey || e.ctrlKey) {
    if (watching && changedInWatch) return
    if (e.code === 'KeyZ') {
      e.preventDefault()
      get(e.shiftKey ? '#redo' : '#undo').click()
    }
    if (e.code === 'KeyS') {
      e.preventDefault()
      save()
    }
    return
  }
  if (e.target instanceof HTMLSelectElement || isTyping(e.target)) return
  if (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow')) return
  if (e.code === 'Space' && !isInteractive(e.target)) {
    e.preventDefault()
    get('#play').click()
  }
  if (e.code === 'Escape' && editing && editor.cancelLink()) return
  if (e.code === 'Escape' && watching) wake()
  if (e.code === 'KeyF') fullscreen()
  if (e.code === 'KeyB') {
    e.preventDefault()
    wake()
    browse()
    return
  }
  if (e.code === 'KeyM') {
    if (watching) mode(true)
    else perform()
  }
  if (e.code === 'KeyP') freeze()
  if (watching && e.code === 'KeyD') toggleDrift()
  if (e.key.startsWith('Arrow')) {
    e.preventDefault()
    if (watching && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) {
      traverse(e.code === 'ArrowRight' ? 1 : -1)
      wake()
      return
    }
    if (watching || gated) return
    if (frozen) freeze()
    pointer = [
      Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
      0.76 * (Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')),
      1,
    ]
  }
})
window.addEventListener('keyup', (e) => {
  if (e.key.startsWith('Arrow') && pointerId === -1) pointer[2] = 0
})
// The sound behind the picture on screen. Resizing or editing a frozen
// picture must not pick up music that kept playing.
const heardFrame = {
  levels: sound.bank.values.slice(),
  spectrum: sound.bank.spectrum.slice(),
  scope: sound.bank.scope.slice(),
  side: sound.bank.side.slice(),
}
let lastMeter = 0
function paintMeter() {
  const s = sound.bank.spectrum
  meter.clearRect(0, 0, 84, 44)
  meter.fillStyle = sound.active ? '#ccfc72' : '#b6b7c6'
  for (let j = 0; j < 14; j++) {
    const h =
      4 +
      (sound.active
        ? 38 * Math.max(s[4 * j + 3], s[4 * j + 4])
        : 0)
    meter.fillRect(j * 6 + 1, 22 - h / 2, 3, h)
  }
  if (tempoValue?.isConnected && !tempoValue.dataset.tapping) {
    const sync = tempoValue.closest('button')
    if (sync) sync.disabled = !!gesture
    const status = tempoStatus()
    if (status !== tempoValue.textContent) tempoValue.textContent = status
  }
}
function frame(time: number) {
  if (document.hidden || !budget.ready(time, watching && energySaver)) return
  now = time
  const ms = now - last,
    dt = clamp(ms / 1000, 0.001, 0.08)
  last = now
  if (now >= retryAt) void launch()
  const raw = sound.levels(now)
  if (test && (frozen || !editing || now >= testEnd)) test = undefined
  if (sound.live && sound.active) {
    if (raw[4] > 0.025 || raw[8] > 0.12) heard = true
    else if (!heard && quiet < 6 && (quiet += dt) >= 6)
      notify(
        sound.kind === 'mac'
          ? 'No Mac audio. Check playback and System Audio Recording permission, or try a speaker.'
          : 'No sound detected yet. Try a speaker, or choose another source.',
        5000,
      )
  }
  if (target) updateInvite()
  if (watching && drift && !dialog.open && now - driftAt >= duration * 1000) {
    // No inferred downbeat. Quantize only the automatic change to a
    // reliable pulse, with a short ceiling if the clock stalls.
    const synced = onBeat && sound.active && (sound.builtIn || rhythm.locked)
    if (!changeBeat) changeBeat = Math.floor(rhythm.beats) + 1
    if (!synced || rhythm.beats >= changeBeat || now - driftAt >= duration * 1000 + 1250)
      traverse(1, true)
  }
  if (gesture) loopTick()
  if (now - lastMeter > 31) {
    if (!document.body.classList.contains('sleep')) paintMeter()
    lastMeter = now
  }
  if (gpu && repaint && frozen && !reset && !dirty) {
    try {
      if (gpu.present(budget.quality)) captureFrame()
      else dirty = true
    } catch (e) {
      console.error(e)
      recover('Couldn’t show this picture.')
      return
    }
    repaint = false
  }
  // Right after an update the browser still builds shaders. A new scene waits
  // for its own while the last one plays on, or while a frozen picture stays.
  const next = editor.displayed(scene)
  const ready = !!gpu?.ready(next)
  if (ready) shown = next
  if (gpu && (ready ? !frozen || reset || dirty : !frozen && shown !== next && gpu.ready(shown))) {
    // A frozen picture answers edits and resizing, but its smoothing, touch
    // and sound hold still. A new scene still needs its first step.
    const still = frozen && !reset
    if (!still) {
      heardFrame.levels.set(raw)
      heardFrame.spectrum.set(sound.bank.spectrum)
      heardFrame.scope.set(sound.bank.scope)
      heardFrame.side.set(sound.bank.side)
    }
    if (!frozen) {
      const seconds = sharedClock
        ? sound.active && sound.builtIn
          ? sound.time
          : (Date.now() - sharedClock) / 1000
        : clock() - origin
      const follow = scene.autoTempo && sound.active && !sound.builtIn && !gesture
      rhythm.update(Math.max(0, seconds), follow ? sound.bank : undefined)
    }
    if (!still) {
      // Live input temporarily overrides playback. Keep the loop on the song's
      // clock so releasing a drag rejoins it in time without writing an edit.
      const path = sample(scene.loop, (rhythm.beats % 16) / 16)
      const goal = pointer[2] || gesture ? pointer : [(path[0] - 0.5) * 3.2, (path[1] - 0.5) * 2, path[2]]
      if (!held && goal[2]) {
        touch[0] = goal[0]
        touch[1] = goal[1]
        ring(goal[0], goal[1])
      }
      held = !!goal[2]
      if (!frozen) {
        ripple[2] = Math.min(2, ripple[2] + dt)
        for (const r of olderRipples) r[2] += dt
        while (olderRipples.length && olderRipples.at(-1)![2] > 1.2) olderRipples.pop()
      }
      for (let j = 0; j < 3; j++)
        if (j === 2 || goal[2])
          touch[j] += (goal[j] - touch[j]) * (1 - Math.exp(-dt / (goal[2] ? 0.028 : 0.115)))
      if (!goal[2] && touch[2] < 0.001) touch[2] = 0
    }
    const displayed = shown
    const need =
      !frozen &&
      sound.active &&
      ((editing && editor.showsParts) ||
        displayed.lfos.some((l) => l.on && isPart(l.trigger)) ||
        displayed.master.some(usesParts) ||
        displayed.layers.some((l) => l.source.on && (usesParts(l.source) || l.fx.some(usesParts))))
    if (!still) {
      let waveMask = 0
      if (need)
        for (const { source } of displayed.layers)
          if (source.on && source.id === 2 && waveFeed(source.feed))
            waveMask |= 1 << drawingPart(source.feed)
      sound.partWave = waveMask !== 0
      if (need && (!parts || detail !== editor.detail)) {
        detail = editor.detail
        parts = detail ? new Instruments(detailedModel, 96) : new Instruments(encodedModel)
      }
      if (parts) parts.waveMask = waveMask
      if (need !== listening) {
        listening = need
        parts?.reset()
      }
      if (listening && !sound.fresh) parts?.reset()
    }
    const knobs = mod.update(
      displayed,
      heardFrame.levels,
      still ? 0 : dt,
      rhythm.beats,
      touch,
      calm,
      now < testEnd ? test : undefined,
      true,
      rhythm.seconds,
      rhythm.bpm,
      listening ? parts?.scores : undefined,
      editing ? editor.drivePreview : undefined,
    )
    if (editing && !dialog.open) editor.animate(mod, test, listening ? parts?.averageMs : undefined)
    if (reset) budget.reset()
    const measureCost = !dialog.open && !frozen
    if (measureCost && !reset) budget.observe(ms)
    const meter = editing && measureCost ? timing.frame(now, ms, art, budget.quality) : undefined
    try {
      if (ready && fading) gpu.transition()
      if (ready) fading = false
      gpu.render(
        displayed,
        frozen ? 0 : dt,
        knobs,
        touch,
        [ripple, ...olderRipples],
        reset && ready,
        heardFrame.spectrum,
        heardFrame.scope,
        heardFrame.side,
        budget.quality,
        calm,
        mod.response,
        measureCost ? budget.sample(now, meter) : undefined,
        listening ? parts : undefined,
      )
    } catch (e) {
      console.error(e)
      recover('Couldn’t render this scene. Try a simpler preset or fewer effects.')
      return
    }
    captureFrame()
    if (!document.body.dataset.drawn) {
      document.body.dataset.drawn = 'true'
      if (resumed && embedded) {
        const original = invitation(embedded)
        if (original) {
          notify('Resumed your edits', 10000)
          get('#notice').append(button('Open original', () => {
            clearEdit()
            accept(original.scene, 0, original.title)
          }, 'reset'))
        }
      } else if (!recall('prism.motion') && !calm && !gated && get('#notice').hidden) {
        // Once per device. Settings keeps the same choice.
        remember('prism.motion', 'full')
        notify('Prism can flash and move fast.', 12000)
        get('#notice').append(button('Use Calm motion', () => {
          setCalm(true)
          notify('Calm motion is on. Change it in Settings.')
        }, 'sun'))
      }
    }
    if (failures && (stable += dt) >= 60) failures = 0
    if (ready) reset = dirty = repaint = false
  }
  if (gpu && dialog.open) {
    try {
      paintTiles(gpu.thumbnail)
    } catch (e) {
      console.error(e)
      recover('Couldn’t draw the previews.')
    }
  }
}
// A device may vanish while a tablet is locked. Only retry from a visible
// frame, and stop a repeatedly failing scene without discarding the editor.
let retryAt = Infinity,
  failures = 0,
  stable = 0
function relaunch(delay = 0) {
  retryAt = performance.now() + delay
  nextFrame()
}
function recover(message: string, memory = false) {
  window.dispatchEvent(new Event('prismCaptureLost'))
  const old = gpu
  gpu = undefined
  old?.destroy()
  if (memory) budget.lowMemory()
  else {
    budget.reset()
    if (failures) budget.quality = 0.52
  }
  stable = 0
  if (++failures <= 2) {
    relaunch(failures === 1 ? 300 : 1500)
    return
  }
  graphicsError(message, true)
}
function retryScene() {
  // Only an explicit choice can rearm a stopped device. An Auto loop or
  // repeated background events must never keep relaunching a bad scene.
  if (!gpu && failures > 2) {
    failures = 2
    relaunch()
    get('#error').hidden = true
  }
}
function graphicsError(message: string, retry = false) {
  const box = get('#error')
  box.hidden = false
  box.textContent = message
  box.append(
    el('small', '', 'You can still open this scene on a device with WebGPU.'),
    button('Get scene code', () => {
      const guest = session.received
      showRecoveryCode(scene, guest?.code === encode(scene) ? guest.title : undefined)
    }, 'copy'),
  )
  if (retry)
    box.append(
      button('Retry graphics', () => {
        failures = 0
        box.hidden = true
        relaunch()
      }, 'reset'),
    )
}
async function launch() {
  retryAt = Infinity
  try {
    let owner: typeof gpu
    const r = await renderer(art, (message, memory) => {
      if (!owner || gpu !== owner) return
      if (memory) recover(message, true)
      else graphicsError(message)
    }, editor.displayed(scene))
    owner = r
    gpu = r
    get('#error').hidden = true
    get('#error').replaceChildren()

    reset = true
    redraw()
    r.lost.then(() => {
      if (gpu !== r) return
      recover('Graphics stopped. Your scene is still here.')
    })
    document.body.dataset.ready = 'true'
    if (editing) editor.draw()
  } catch (e) {
    console.error(e)
    const message = e instanceof Error ? e.message : 'WebGPU is unavailable.'
    if (failures || document.hidden) recover(message)
    else graphicsError(message, !!navigator.gpu)
  }
}
syncMotion()
changed(false, !!incoming)
mode(!scene.layers.length && !incoming)
resetPhase()
transport()
updateInvite()
if (initial && !incoming) notify('Couldn’t read that scene. Opening your last picture.')
else if (library.damaged) notify('Some inactive masks could not be read. Your active settings are still available.', 8000)
else if (library.memory) notify(storageWarning, 8000)
void launch()
nextFrame()
