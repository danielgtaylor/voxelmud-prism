import { linkSlider } from '../vmkit/web/linkedSlider.ts'
import { bandColor, sliderSources } from './sliderSources.ts'
import { readout, showValue } from './feedback.ts'
import { designDynamics } from './dynamics.ts'
import { paintTools, stencil } from './stencil.ts'
import { Audition } from './audition.ts'
import { exampleButton } from './examples.ts'
import { describe, family, starterEffect, quickPicks } from './guide.ts'
import {
  fixedCubeControl,
  isHueControl,
  hiddenControl,
  FLIGHT,
  sourceIDs,
  isSource,
  BOUNCE,
  PARTS,
  ATTACKS,
  TONES,
  isAudio,
  controls,
  isBrush,
  isParticle,
  isPart,
  maskNames,
  setMask,
  DRIVE,
  BUILD,
  RETURN,
  isThread,
  isInk,
  isWatercolor,
  linkBrushes,
  paintWells,
  isCloud,
  isLandscape,
  isPath,
  isTerrain,
  isType,
  hitSources,
  hitCounts,
  newLink,
  layer,
  block,
  blocks,
  fits,
  catalog,
  name,
  waveNames,
  lfoID,
  removeLFO,
  oscIndex,
  rates,
  freeRates,
  oscillator,
  clamp,
  colors,
  blends,
  feeds,
  waveFeed,
  partIndex,
  partFeed,
  sources as options,
  MAX_LAYERS,
  MAX_LFO,
  link,
  type Scene,
  type Link,
  type LFO,
  type Block,
} from './rack.ts'
import { studies } from './presets.ts'
import { value, respond, type Modulator } from './modulation.ts'
import { rise, release } from './motion.ts'
import {
  labelValue,
  focusAfterRender,
  focusKnob,
  get,
  button,
  tool,
  box,
  el,
  swatch,
  range,
  control,
  pressed,
  icon,
  notify,
  edited,
  dialog,
  panel,
  type Icon,
} from './ui.ts'
const descriptions = [
  'No movement',
  'Low notes and kicks',
  'Body of voices and instruments',
  'Cymbals and hiss',
  'How loud it feels',
  'Low attacks',
  'Midrange attacks',
  'High attacks',
  'Claps and sudden changes',
  'Estimated beat when confident',
  'Slow changes in loudness',
  'How bright it sounds',
  'Vowel-like harmonics in voices, strings and synths',
  'Diffuse or noisy sound',
  'Height of a strong note',
  'A shift in spectral balance',
  'Very low sounds',
  'Warmth and body',
  'Several different notes sounding together',
  'Highest frequencies',
  ...Array(MAX_LFO).fill('Repeating motion'),
  'Drag right or record a rightward move',
  'Drag up or record an upward move',
  'Active during a drag or the drawn parts of a loop',
  'Beat clock · follows music or manual timing in Sound',
]
descriptions[BOUNCE] = 'Kicks, claps and surges above the recent music level'
descriptions[33] = 'Singing, shouts and growls. Distorted guitars can fool it'
descriptions[34] = 'Drum activity over a phrase. Use Drum hit for individual hits'
descriptions[35] = 'A sustained bass line. Use Bass under Frequencies for all low sounds'
descriptions[36] = 'Possible guitar. Keys and other bright chords also show up'
descriptions.push(
  'The start of a sung sound',
  'Quick percussion attacks',
  'A new low note',
  'A plucked or strummed attack',
  'Height of the strongest vocal band',
  'High frequencies in the drum sound',
  'Height of the strongest bass band',
  'High frequencies in the guitar sound',
  'Synths and keys, including leads and pads. Low synths can also light up Bass',
  'A new synth or keyboard note',
  'High frequencies in the synth sound',
  'Sustained energy over several beats. Turn a quiet passage into a different look',
  'A sustained lift above the previous few beats. Try opening a circle mask',
  'One hit when the music comes back after a lull. Try it on a particle burst',
)
const families = [
  ['Everyday', [0, BOUNCE, 4, 8, 11, 12, 10]],
  ['Phrases', [DRIVE, BUILD, RETURN]],
  ['Parts · Level', PARTS],
  ['Parts · Attacks', ATTACKS],
  ['Parts · Tone', TONES],
  ['Rhythm', [5, 6, 7, 9, 31]],
  ['Texture', [13, 14, 18, 15]],
  ['Frequencies', [16, 1, 17, 2, 3, 19]],
  ['Motion · Drag or loop', [28, 29, 30]],
] as const
const curves = ['Linear', 'Soft', 'Punch']
const blendHint: Record<string, string> = {
  Screen: 'Overlapping colors glow brighter. Black lets the lower layers show through.',
  Add: 'Add the light from both pictures. Bright areas can turn white.',
  Cutout: 'Bright areas punch holes in the picture below.',
  Normal: 'Cover the picture below. Lower Opacity to see both layers.',
  Multiply: 'Darken overlapping colors. White leaves the picture below unchanged.',
  Difference: 'Matching colors turn black. Different colors stand out.',
  Mask: 'Show the picture below through the bright parts of this layer.',
  Lighten: 'Keep the brighter red, green and blue from either layer.',
  Refract: 'Bend the picture below. Raise Opacity for a deeper bend.',
}
function hasLink(b: Block, index: number, label: string) {
  const r = b.routes[index]
  return [r, r.secondary].some(l => options[l.band] === label)
}
function sunHint(b: Block) {
  if (hasLink(b, 2, 'Vocals')) return 'The sun follows singing. Tap Vocals and try Test.'
  if (hasLink(b, 2, 'Voiced'))
    return 'Voiced hears vowels and instruments. Tap Voiced and switch to Vocals to follow singing.'
  const r = b.routes[2]
  return r.band && r.secondary.band
    ? 'The ridges trace the waveform. Replace a Sun link with Vocals to follow singing.'
    : 'The ridges trace the waveform. Try linking the Sun to Vocals.'
}
function switchHint(b: Block, s: Scene) {
  const r = b.routes[3]
  const i = [r, r.secondary].map(l => oscIndex(l.band)).find(n => n >= 0)
  if (i === undefined) return 'Switch changes tracks. Link it to a repeating motion with an LFO.'
  const l = s.lfos[i]
  return 'LFO ' + (i + 1) + ' moves Switch. ' +
    (!l.on ? 'Turn it on to reroute the beads.' : l.shape === 5
      ? 'Open it and draw new steps to reroute the beads.' : 'Try the Stepper to draw a new path.')
}
type Lesson = {
  target: Block
  progress: { tip: string; initial: Block; dismissed: boolean; compared: boolean; complete: boolean }
}
function lessonTip({ target: b, progress }: Lesson) {
  if (progress.complete) {
    const next = b.id === 28 ? 'Try Hexagon or replay to compare Star and Triangle.'
      : b.id === 30 ? 'Each slice spreads in rings. Try Rows next.'
      : 'Higher Decay leaves longer trails. Try changing Zoom.'
    return 'Lesson complete. ' + next
  }
  if (b.id === 28) {
    const shape = controls(b).variants[b.mode]
    if (shape === 'Triangle') return 'Triangle selected. Tap Send wave and watch the three corners expand.'
    if (progress.compared || shape !== 'Star') return 'Choose Triangle, then tap Send wave to compare the outlines.'
  }
  if (b.id === 12) return progress.compared
    ? 'Now raise Decay to 65% or more. Watch the trails grow longer.'
    : 'Lower Decay to 20% or less. Watch the trails fade faster.'
  return progress.tip
}
const short = (v: number) => (v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms')
// A new assignment should feel the same by drag and by tap. Keep a
// hand-tuned envelope when switching an existing link to another signal.
function assignSource(l: Link, id: number, base: number) {
  if (!id) return Object.assign(l, link())
  if (!l.band) return Object.assign(l, newLink(id, base > 65 ? -35 : 35))
  const defaults = newLink(l.band, l.depth)
  if (l.attack === defaults.attack && l.release === defaults.release) {
    const next = newLink(id, l.depth)
    l.attack = next.attack
    l.release = next.release
  }
  l.band = id
  if (!l.depth) l.depth = base > 65 ? -35 : 35
}
type Actions = {
  lesson: () => Lesson | undefined
  scene: () => Scene
  checkpoint: () => void
  changed: () => void
  repaint: () => void
  thumb: (s: Scene) => HTMLCanvasElement
  test: (l: Link) => void
  sendWave: (b: Block) => void
  clearWaves: (b: Block) => void
  resumeWaves: () => void
}
export class Editor {
  opened = 0
  route = -1
  slot = 0
  private layerIndex = 0
  private osc = -1
  get showsParts() {
    return this.osc === -3 || this.route >= 0
  }
  detail = !matchMedia('(pointer: coarse)').matches
  private partGroup = 0
  private partCost?: HTMLElement
  private charts: { id: number; graph: HTMLCanvasElement; score: HTMLElement }[] = []

  private pad?: ReturnType<typeof stencil>
  private tools = paintTools()
  private wave?: { target: Block; message: string }
  private refreshLesson?: () => void
  waveStatus(sent?: { target: Block; seconds: number }) {
    if (sent) {
      const { target, seconds } = sent
      const shape = controls(target).variants[target.mode]
      this.wave = { target, message: shape + ' sent · Manual waves only for ' + seconds + ' seconds' }
      const lesson = this.a.lesson()
      if (lesson?.target === target) {
        if (shape === 'Star') lesson.progress.compared = true
        if (shape === 'Triangle') lesson.progress.complete = true
        this.refreshLesson?.()
      }
    } else this.wave = undefined
    this.refreshWave()
  }
  private refreshWave() {
    const status = get('#waveStatus')
    if (!status) return
    status.textContent = this.wave?.message ?? ''
    const resume = get('#resumeWaves')
    if (document.activeElement === resume && !this.wave) get('#sendWave').focus({ preventScroll: true })
    resume.hidden = !this.wave
  }
  paint(e: PointerEvent, mod: Modulator) {
    if (!this.pad || !this.pad.node.isConnected || this.muted()) return false
    this.pad.start(e, mod.knobs)
    return true
  }
  private graph?: HTMLCanvasElement
  private triggerMeter?: HTMLElement
  private target(): Block {
    const s = this.a.scene()
    return this.opened === 0 ? s.layers[this.layerIndex]?.source : this.fx()[this.opened - 1]
  }
  private muted() {
    const source = this.a.scene().layers[this.layerIndex]?.source
    if (source && !source.on) return source
    const b = this.target()
    return !b?.on ? b : undefined
  }
  private fx() {
    const s = this.a.scene()
    return this.layerIndex === -1 ? s.master : s.layers[this.layerIndex].fx
  }
  private drag = -1
  private pending = 0
  private testButton?: HTMLButtonElement
  private result?: HTMLElement
  private metersAt = 0

  private brushMeters: HTMLElement[] = []
  private markers: { id: number; track: ReturnType<typeof linkSlider> }[] = []
  private meters: { id: number; meter: HTMLElement }[] = []
  private mount = get<HTMLElement>('#editor')
  private a: Actions
  private audition: Audition
  constructor(a: Actions) {
    this.audition = new Audition(a)
    this.a = a
    readout(this.mount, () => {
      const b = this.target()
      return this.route < 0 ? name(b) : name(b) + ' · ' + controls(b).labels[this.route]
    })
    readout(get('#modbar'), () => 'LFO ' + (this.osc + 1))
  }
  reset() {
    this.tools = paintTools()
    this.pending = 0
    this.route = -1
    this.opened = 0
    this.layerIndex = this.a.scene().layers.length ? 0 : -1
    this.osc = -1
    this.mount.scrollTop = 0
  }
  private mutate(fn: () => void) {
    this.a.checkpoint()
    fn()
    this.a.changed()
    this.draw()
  }
  private list(labels: string[], selected: number, change: (i: number) => void) {
    const list = box('switch')
    labels.forEach((name, i) => {
      const b = button(name, () => change(i))
      pressed(b, i === selected)
      list.append(b)
    })
    return list
  }
  private knob(i: number) {
    const r = this.target().routes[i]
    const title = controls(this.target()).labels[i]
    const id = this.target().id
    const centered =
      ['Spin', 'Roll', 'Cycle', 'Bulge', 'Pan X', 'Pan Y'].includes(title) ||
      (id === 34 && title === 'Speed') ||
      (id === 12 && title === 'Zoom') ||
      (id === 4 && title === 'Twist')
    const format = (v: number) =>
      title === 'Alphabet'
        ? v < 34
          ? '0–9'
          : v < 67
            ? 'A–Z'
            : '0–9 + A–Z'
        : centered && v === 50
          ? 'Neutral'
          : v + '%'
    const { root, input: slider } = range({
      label: title, min: 0, max: 100, value: r.base,
      defaultValue: controls(this.target()).defaults[i] ?? 50,
      format, unit: '%', before: this.a.checkpoint,
      snap: v => centered && Math.abs(v - 50) <= 2 ? 50 : v,
      hint: centered ? '50% is neutral. Use arrow keys for small changes.' : undefined,
      set: v => {
        r.base = v
        this.a.changed()
      },
    })
    slider.id = 'knob-' + i
    if (id === 12 && i === 0) {
      const lesson = this.a.lesson()
      if (lesson?.target === this.target()) slider.addEventListener('change', () => {
        if (r.base <= 20) lesson.progress.compared = true
        if (lesson.progress.compared && r.base >= 65) lesson.progress.complete = true
        this.refreshLesson?.()
      })
    }
    root.classList.add('rail')
    if (fixedCubeControl(this.target(), i)) {
      const state = el('small', '', r.band || r.secondary.band ? 'Paused' : 'Fixed')
      state.title = 'Switch cube motion to Moving to use links on this control.'
      return box('knob', root, state)
    }
    const main = r.band || r.secondary.band
    const links = box('links')
    const open = (slot: number) => {
      this.route = i
      this.slot = slot
      this.draw(true)
      get('.mapping .back').focus({ preventScroll: true })
    }
    if (this.pending || !main) {
      const add = button(
        this.pending ? options[this.pending] : 'Link',
        () => {
          if (this.pending) this.connect(i, this.pending)
          else open(0)
        },
        'plus',
        'link',
      )
      add.setAttribute(
        'aria-label',
        this.pending ? 'Link ' + options[this.pending] + ' to ' + title : 'Link ' + title + ' · Off',
      )
      if (this.pending) {
        add.style.setProperty('--band', bandColor(this.pending))
        add.classList.add('connecting')
      }
      links.append(add)
    }
    if (main) {
      const sources = sliderSources(r)
      const track = linkSlider(root, {
        sources, wrap: isHueControl(id, i), before: this.a.checkpoint,
        inspect: index => open(sources[index].slot),
        unlink: index => {
          const { link, label } = sources[index]
          this.mutate(() => assignSource(link, 0, r.base))
          edited('Unlinked ' + label + ' from ' + title)
        },
        set: this.pending ? undefined : (index, depth) => {
          const { link, label } = sources[index]
          link.depth = depth
          this.a.changed()
          showValue(label + ' → ' + title, (depth > 0 ? '+' : '') + depth + '%', (depth + 100) / 2 + '%')
        },
      })
      if (!this.pending) links.append(track.buttons)
      this.markers.push({ id: i, track })
    }
    const row = box('knob', root, links)
    row.style.setProperty('--band', bandColor(main))
    row.ondragover = (e) => {
      if (this.drag >= 0) {
        e.preventDefault()
        row.classList.add('drop')
      }
    }
    row.ondragleave = () => row.classList.remove('drop')
    row.ondrop = (e) => {
      e.preventDefault()
      row.classList.remove('drop')
      if (this.drag >= 0) this.connect(i, this.drag)
      this.drag = -1
    }
    return row
  }
  private connect(i: number, id: number) {
    const b = this.target()
    const r = b.routes[i]
    if (r.band && r.secondary.band && r.band !== id && r.secondary.band !== id) {
      notify('Both links are in use. Cancel and open a link to replace it.')
      return
    }
    const destination = r.band === id || (!r.band && r.secondary.band !== id) ? r : r.secondary
    this.pending = 0
    if (destination.band !== id) {
      this.mutate(() => assignSource(destination, id, r.base))
      edited(options[id] + ' → ' + controls(b).labels[i] + ' · Drag ↔ for amount')
    } else this.draw()
    this.a.test(destination)
    const knob = get('#knob-' + i)
    knob?.focus({ preventScroll: true })
    knob?.closest('.knob')?.classList.add('updated')
  }
  private startLink(id: number) {
    dialog.close()
    this.pending = id
    this.osc = -1
    this.route = -1
    if (this.opened < 0) this.opened = this.layerIndex >= 0 ? 0 : this.fx().length ? 1 : -1
    this.draw()
    this.reveal()
  }
  cancelLink() {
    if (!this.pending) return false
    this.pending = 0
    this.draw()
    return true
  }
  private inspector() {
    const i = this.route,
      slot = this.slot,
      r = this.target().routes[i]
    const l: Link = slot === 0 ? r : r.secondary
    const done = () => {
      this.route = -1
      this.draw(true)
      focusKnob(i)
    }
    const b = this.target()
    const title = controls(b).labels[i]
    const back = button('Done', done, 'back', 'back')
    const test = button('Test', () => this.a.test(l), 'play', 'quiet')
    test.setAttribute('aria-label', l.band ? 'Test ' + options[l.band] + ' on ' + title : 'Test ' + title)
    test.title = l.band ? 'Pulse ' + options[l.band] + ' on ' + title + ' without editing' : 'Choose a source to test it'
    this.testButton = test
    test.disabled = !l.band
    const main = box(
      'mapping',
      box('spread linkHead', back, el('strong', '', name(b) + ' · ' + title), test),
    )
    main.style.setProperty('--band', bandColor(l.band))
    const slots = this.list(['A · ' + options[r.band], 'B · ' + options[r.secondary.band]], slot, (j) => {
      this.slot = j
      this.draw(true)
    })
    const muted = this.muted()
    if (muted)
      main.append(
        button(
          'Turn on ' + name(muted) + ' to see edits',
          () => this.mutate(() => (muted.on = true)),
          'off',
          'mutedCard wide',
        ),
      )
    const example = exampleButton(b, this.a.thumb, { index: i, link: l })
    const hint = el('small', 'slotHint', 'A + B move this slider. Tap a number to type.')
    main.append(example ? box('spread', hint, example) : hint, slots)
    const limit = el('small', 'limitHint')
    function updateLimit() {
      const room = l.depth >= 0 ? 100 - r.base : r.base
      limit.hidden = !l.band || isHueControl(b.id, i) || room >= Math.abs(l.depth)
      if (!limit.hidden) {
        const more = l.depth >= 0 ? 'Lower' : 'Raise'
        limit.textContent = room + (room === 1 ? ' point' : ' points') + ' from rest to ' +
          (l.depth >= 0 ? '100%' : '0%') + '. ' + more + ' the resting value for more movement.'
      }
    }
    const base = control(
      'Resting value',
      r.base,
      (v) => {
        r.base = v
        updateLimit()
        this.a.changed()
      },
      (v) => v + '%',
      0,
      100,
      this.a.checkpoint,
      controls(this.target()).defaults[i] ?? 50,
    )
    base.classList.add('rail')
    const sources = sliderSources(r)
    const track = linkSlider(base, { sources, wrap: isHueControl(b.id, i) })
    const sourceIndex = sources.findIndex(source => source.slot === slot)
    const current = el('span', 'result')
    current.setAttribute('aria-hidden', 'true')
    this.result = current
    base.insertBefore(current, base.querySelector('output'))
    if (!r.band && !r.secondary.band) current.hidden = true
    base.style.setProperty('--band', bandColor(l.band))
    this.markers.push({ id: i, track })
    main.append(base)
    updateLimit()
    main.append(limit)
    const change = (name: 'depth' | 'release' | 'attack') => (v: number) => {
      l[name] = v
      if (name === 'depth' && sourceIndex >= 0) {
        track.setDepth(sourceIndex, v)
        updateLimit()
      }
      this.a.changed()
    }
    if (l.band) {
      const defaults = newLink(l.band, 0)
      const duration = (attack: boolean) => {
        const start = attack ? 6 : 34
        const scale = attack ? 4 : 12
        const osc = oscIndex(l.band) >= 0
        return {
          unit: (v: number) => !osc && start + scale * v >= 1000 ? 's' : 'ms',
          entry: {
            show: (v: number) => {
              const ms = osc ? v * .75 : start + scale * v
              return ms >= 1000 ? ms / 1000 : ms
            },
            read: (n: number, unit: string) => osc ? n / .75 : ((unit === 's' ? n * 1000 : n) - start) / scale,
          },
        }
      }
      const group = box('mappingDetail')
      group.append(
        control(
          'Amount',
          l.depth,
          change('depth'),
          (v) => (v > 0 ? '+' : '') + v + '%',
          -100,
          100,
          this.a.checkpoint,
          0,
        ),
      )
      const more = el('details')
      const summary = el('summary', '', 'Rise, return & curve')
      more.append(
        summary,
        control(
          'Rise',
          l.attack,
          change('attack'),
          (v) => short(oscIndex(l.band) >= 0 ? v * 0.75 : rise({ ...l, attack: v }) * 1000),
          0,
          100,
          this.a.checkpoint,
          defaults.attack, duration(true),
        ),
        control(
          'Return',
          l.release,
          change('release'),
          (v) => short(oscIndex(l.band) >= 0 ? v * 0.75 : release({ ...l, release: v }) * 1000),
          0,
          100,
          this.a.checkpoint,
          defaults.release, duration(false),
        ),
        this.list(curves, l.curve, (j) => {
          this.mutate(() => (l.curve = j))
          this.mount.querySelector('details')?.setAttribute('open', '')
        }),
      )
      group.append(more)
      if (oscIndex(l.band) >= 0)
        group.append(
          button(
            'Edit ' + options[l.band],
            () => {
              this.osc = oscIndex(l.band)
              this.modBar()
            },
            'scope',
            'quiet',
          ),
        )
      main.append(group)
    }
    const help = box(
      'signalHelp',
      el(
        'span',
        '',
        l.band
          ? options[l.band] + ' · ' + descriptions[l.band]
          : 'Try Bounce for kicks and claps, or an LFO for repeating motion.',
      ),
    )
    if (l.band)
      help.append(
        button(
          'Unlink',
          () => {
            const removed = options[l.band]
            this.mutate(() => assignSource(l, 0, r.base))
            this.mount.scrollTop = 0
            get('.mapping .switch button[aria-pressed="true"]').focus({ preventScroll: true })
            edited('Unlinked ' + removed + ' from ' + title)
          },
          undefined,
          'quiet',
        ),
      )
    main.append(help)
    for (const [title, ids] of [
      families[0],
      ['LFOs', this.a.scene().lfos.map((_, j) => lfoID(j))] as const,
      ...families.slice(1),
    ]) {
      const family = box('sources')
      for (const id of ids) {
        const b = button(options[id], () => {
          if (id !== l.band)
            this.mutate(() => {
              assignSource(l, id, r.base)
            })
          if (id) {
            this.a.test(l)
            this.mount.scrollTop = 0
            this.testButton?.focus({ preventScroll: true })
          }
        })
        b.title = descriptions[id] ?? options[id]
        b.style.setProperty('--band', bandColor(id))
        pressed(b, l.band === id)
        const meter = el('b')
        this.meters.push({ id, meter })
        b.append(meter)
        family.append(b)
      }
      main.append(el('h4', '', title), family)
    }
    main.append(button('Done', done, undefined, 'primary wide'))
    return main
  }
  private palette(brush?: Block) {
    const s = this.a.scene()
    const area = box('colorEditor')
    const line = box('stops')
    if (brush) line.classList.add('brushPalette')
    const arr = s.custom.length ? s.custom : colors[s.palette].stops
    for (let i = 0; i < 5; i++) {
      const node = el('input')
      node.type = 'color'
      node.value = '#' + arr[i]
      const well = brush ? controls(brush).labels[paintWells + i] : null
      node.setAttribute('aria-label', well ? well + ' paint color' : 'Color ' + (i + 1))
      let active = false
      node.oninput = () => {
        if (!active) this.a.checkpoint()
        active = true
        if (!s.custom.length) s.custom = colors[s.palette].stops.slice()
        s.custom[i] = node.value.slice(1)
        get('.paletteButton span').style.background =
          'linear-gradient(110deg, #' + s.custom.join(', #') + ')'
        this.a.changed()
      }
      node.onchange = node.onblur = () => {
        active = false
      }
      if (well) {
        const meter = el('i')
        this.brushMeters.push(meter)
        const label = el('label')
        label.append(node, el('span', '', well), box('paintMeter', meter))
        line.append(label)
      } else line.append(node)
    }
    if (brush) return line
    area.append(box('spread', el('small', '', 'Edit colors'), line))
    return area
  }

  private palettes() {
    const s = this.a.scene()
    const extra = studies
      .filter((p) => p.scene.custom.length)
      .map(({ name, scene }) => ({ name, stops: scene.custom }))
    this.audition.open(
      'Palettes · All layers and brush colors',
      () =>
        [...colors, ...extra].map(({ name, stops }, i) => ({
          title: name,
          scene: {
            ...s,
            palette: i < colors.length ? i : s.palette,
            custom: i < colors.length ? [] : [...stops],
          },
          swatch: swatch(stops),
        })),
      (pick) => {
        this.mutate(() => {
          s.palette = pick.scene.palette
          s.custom = pick.scene.custom
        })
        edited('Palette · ' + pick.title)
      },
    )
  }

  private select(labels: string[], selected: number, change: (i: number) => void, title: string) {
    const sel = el('select')
    sel.setAttribute('aria-label', title)
    labels.forEach((n) => sel.append(new Option(n)))
    sel.selectedIndex = selected
    sel.onchange = () => change(sel.selectedIndex)
    return sel
  }
  private dynamics?: ReturnType<typeof designDynamics>
  get drivePreview() {
    return dialog.open && dialog.classList.contains('dynamics') ? this.dynamics?.drive : undefined
  }
  displayed(s: Scene) {
    return dialog.open && dialog.classList.contains('dynamics') && this.dynamics
      ? this.dynamics.scene
      : this.audition.displayed(s)
  }
  private design() {
    this.dynamics = designDynamics(this.a.scene(), this.a.repaint, (draft) => {
      this.mutate(() => Object.assign(this.a.scene(), draft))
      edited('Drive links applied · Undo to go back')
    })
  }
  private finish() {
    const s = this.a.scene()
    const light = s.master.some((b) => b.id === 16 && b.on) ? [] : [block(16, 0, [21, 28, 28])]
    const choices: [string, Block[]][] = [
      ['Enamel', [block(35, 0, [61, 39, 27, 62, 52, 78]), ...light]],
      ['Engraving', [block(37, 2, [36, 60, 48, 97, 86])]],
      ['In bloom', [block(36, 0, [58, 87, 28, 21, 32, 82]), block(33, 1, [28, 36, 47, 45, 38])]],
      ['Glass', [block(9, 0, [37, 21, 16]), block(17, 0, [36, 47, 66]), ...light]],
      ['Foil', [block(29, 0, [63, 40, 60, 88]), block(13, 0, [0, 33, 55, 50])]],
      ['Prism', [block(5, 0, [22, 48, 50]), block(17, 0, [15, 50, 72]), ...light]],
    ]
    this.audition.open(
      'Try a finish',
      () =>
        choices.map(([title, fx]) => ({
          title,
          scene: { ...s, master: s.master.concat(fx) },
          note: 'Master + ' + fx.map(name).join(' → '),
          disabled: !fits(s, fx),
        })),
      (pick) => {
        this.mutate(() => {
          this.layerIndex = -1
          this.opened = s.master.length + 1
          s.master = pick.scene.master
        })
        this.reveal()
        edited(pick.title + ' added to Master')
      },
    )
  }

  private choose(action: 'layer' | 'replace' | 'effect' | 'swap', category = 0) {
    const s = this.a.scene()
    const adding = action === 'effect' || action === 'swap'
    const slot = action === 'swap' ? this.opened - 1 : this.fx().length
    const previous = action === 'swap' ? this.fx()[slot] : undefined
    const target = this.layerIndex < 0 ? 'Master' : 'Layer ' + (this.layerIndex + 1)
    const titles = {
      effect: 'Add effect',
      swap: 'Change effect',
      layer: 'Add layer',
      replace: 'Change source',
    }
    const groups = adding
      ? ['Picks', 'Space', 'Warp', 'Time', 'Color', 'Light']
      : sourceIDs.map((id) => catalog[id].name)
    const option = (b: Block) => {
      if (isPath(b)) {
        Object.assign(b.routes[1], link(BOUNCE, 94, 0, 0))
        b.routes[1].secondary = link(4, 12, 5, 3)
        Object.assign(b.routes[2], newLink(7, 22))
      }
      if (isTerrain(b) || isType(b)) {
        Object.assign(b.routes[1], link(BOUNCE, 31, 8))
      }
      if (isBrush(b) || isParticle(b)) Object.assign(b.routes[0], newLink(BOUNCE, 20))
      if (isWatercolor(b)) {
        linkBrushes(b)
        Object.assign(b.routes[14], newLink(BOUNCE, 72))
        Object.assign(b.routes[4], newLink(35, 38))
        b.routes[4].secondary = newLink(36, -38)
        Object.assign(b.routes[2], newLink(BOUNCE, 86))
        Object.assign(b.routes[3], newLink(12, 58))
      }
      if (b.id === FLIGHT) {
        Object.assign(b.routes[1], newLink(BOUNCE, 38))
        Object.assign(b.routes[2], newLink(1, 24))
        Object.assign(b.routes[14], newLink(8, 49))
      }
      if (isInk(b)) Object.assign(b.routes[11], newLink(BOUNCE, 74))
      if (isLandscape(b))
        Object.assign(b.routes[b.mode === 12 || b.mode === 13 ? 3 : 2], newLink(BOUNCE, 36))
      if (isCloud(b)) Object.assign(b.routes[0], newLink(BOUNCE, 21))
      if (b.id === 2 && b.mode === 4) b.feed = 1
      if (b.id === 2 && b.mode === 7) b.routes[3].base = 79
      // Share unchanged blocks by identity to keep their animation clocks
      // and feedback running. Never write to the live stack while browsing.
      let example = { ...s, layers: [...s.layers] }
      if (action === 'layer' && !s.layers.length) {
        if (isLandscape(b) || isWatercolor(b)) {
          Object.assign(b.routes[1], link(4, 36, 7))
        } else if (b.id !== FLIGHT && !isPath(b) && !isTerrain(b) && !isType(b)) {
          Object.assign(b.routes[0], link(BOUNCE, isBrush(b) || isParticle(b) ? 18 : 23, 3, 3))
          Object.assign(b.routes[1], link(4, 36, 7))
        }
        if (!isWatercolor(b) && b.id !== FLIGHT) {
          Object.assign(b.routes[5], link(21, 12, 24))
          b.routes[5].secondary = link(14, 32, 12)
        }
        example.layers.push(layer(b))
      } else if (action === 'layer') {
        b.routes[6].base = 70
        example.layers.push(layer(b))
      } else if (action === 'replace') {
        const current = s.layers[this.layerIndex]
        const from = current.source
        const labels = controls(from).labels
        b.routes = b.routes.map((r, i) => (labels[i] === controls(b).labels[i] ? from.routes[i] : r))
        if (b.id === 2 && from.id === 2) b.feed = from.feed
        if (isParticle(b) && isParticle(from)) {
          b.trigger = from.trigger
          b.feed = from.feed
        }
        if (isPath(b) && isPath(from)) {
          b.motion = from.motion
          b.trigger = from.trigger
        }
        example.layers[this.layerIndex] = { ...current, source: b }
      } else {
        const stack = this.fx().slice()
        stack[slot] = b
        if (this.layerIndex < 0) example.master = stack
        else {
          const current = s.layers[this.layerIndex]
          example.layers[this.layerIndex] = { ...current, fx: stack }
        }
      }
      return {
        title: name(b),
        scene: example,
        // Show the source clearly on the tile. The full-size audition still
        // shows the actual stack, blend and opacity that Apply will keep.
        thumbnail: !adding && (action === 'replace' || s.layers.length)
          ? { ...s, layers: [layer(b)], master: [] }
          : undefined,
        note:
          describe(b) +
          (previous
            ? ' Mask and matching controls stay.'
            : action === 'replace'
              ? ' Matching links stay.'
              : ''),
        family: adding ? '' : family(b),
        disabled: !fits(example, []),
      }
    }
    this.audition.open(
      adding ? titles[action] + ' · ' + (previous ? name(previous) : target) : titles[action],
      (i) =>
        adding
          ? (i === 0 ? quickPicks : catalog.flatMap((d, id) => (d.group === groups[i] ? [id] : [])))
              .filter((id) => id !== previous?.id)
              .map((id) => option(starterEffect(id, previous)))
          : catalog[sourceIDs[i]].variants.map((_, k) => option(block(sourceIDs[i], k))),
      (pick) => {
        this.mutate(() => {
          s.layers = pick.scene.layers
          s.master = pick.scene.master
          if (action === 'layer') this.layerIndex = s.layers.length - 1
          this.opened = adding ? slot + 1 : 0
        })
        this.reveal()
        this.mount.querySelector('.card.open')?.classList.add('arrived')
        edited(titles[action] + ' · ' + pick.title)
      },
      groups,
      category,
    )
  }

  private reveal() {
    const card = this.mount.querySelector('.open')
    if (card) card.scrollIntoView({ block: 'start' })
  }
  private jitter(b: Block, amount: number) {
    if (b.lock) return
    b.routes.forEach((r, i) => {
      if ((isSource(b.id) && i >= 6) || hiddenControl(b, i)) return
      r.base = clamp(Math.round(r.base + (Math.random() - 0.5) * amount), 0, 100)
    })
  }
  shuffle(only?: Block) {
    const source = this.a.scene()
    const all = blocks(source)
    const eligible = all.map((b) => (only ? b === only : b.on && !b.lock))
    if (!eligible.some(Boolean)) return notify('Unlock or enable an effect first')
    const variants = [12, 22, 32, 44, 62, 85].map((amount, i) => {
      const scene = structuredClone(source)
      blocks(scene).forEach((b, index) => {
        if (eligible[index]) this.jitter(b, amount)
      })
      return {
        scene,
        title: 'Remix ' + (i + 1),
        note: 'Try another variation or compare with Original. Your links stay in place.',
      }
    })
    this.audition.open(
      only ? 'Remix · ' + name(only) : 'Remix the preset',
      () => variants,
      (pick) => {
        this.mutate(() => {
          // Remix varies only resting values. Keep the original blocks so
          // lessons and running effects stay attached to the same controls.
          blocks(pick.scene).forEach((b, i) => {
            b.routes.forEach((r, j) => { all[i].routes[j].base = r.base })
          })
        })
        edited(pick.title + ' applied')
      },
    )
  }
  private card(b: Block, index: number) {
    const source = index === 0,
      fx = this.fx(),
      s = this.a.scene(),
      d = catalog[b.id],
      open = index === this.opened
    const list = source ? s.layers : fx,
      pos = source ? this.layerIndex : index - 1
    const card = box('card' + (open ? ' open' : '') + (!b.on ? ' bypass' : ''))
    card.id = 'card-' + index
    const label = name(b)
    const item = source ? 'layer ' + (pos + 1) + ' · ' + label : label
    const glyph: Record<string, Icon> = {
      Source: ['star', 'shape', 'scope', 'orbit'][sourceIDs.indexOf(b.id)] as Icon,
      Space: 'orbit',
      Warp: 'echo',
      Time: 'clock',
      Light: 'sun',
      Color: 'palette',
    }
    const title = button(
      label,
      () => {
        this.opened = open ? -1 : index
        this.draw()
        if (!open) this.reveal()
      },
      glyph[d.group],
      'cardTitle',
    )
    if (b.mask) {
      title.classList.add('masked')
      title.title = 'Applies to ' + maskNames[b.mask].toLowerCase()
    }
    title.setAttribute('aria-expanded', String(open))
    title.append(icon(open ? 'down' : 'right'))
    const enabled = tool(b.on ? 'on' : 'off', (b.on ? 'Bypass ' : 'Enable ') + label, () =>
      this.mutate(() => (b.on = !b.on)),
    )
    const lock = tool(b.lock ? 'lock' : 'unlock', (b.lock ? 'Unlock ' : 'Lock ') + label, () => {
      this.mutate(() => (b.lock = !b.lock))
      notify(label + (b.lock ? ' protected from Remix' : ' unlocked'), 1800)
    })
    function moveItem<T>(a: T[], at: number, to: number) {
      a.splice(to, 0, ...a.splice(at, 1))
    }
    const move = (n: number) => {
      const btn = tool(n < 0 ? 'up' : 'lower', 'Move ' + item + (n < 0 ? ' up' : ' down'), () =>
        this.mutate(() => {
          if (source) {
            moveItem(s.layers, pos, pos + n)
            this.layerIndex += n
          } else {
            moveItem(fx, pos, pos + n)
            if (open) this.opened += n
            else if (this.opened === index + n) this.opened = index
          }
        }),
      )
      btn.disabled = pos + n < 0 || pos + n >= list.length
      return btn
    }
    const bar = box('cardbar', title)
    if (list.length > 1) bar.append(move(-1), move(1))
    bar.append(lock, enabled)
    card.append(bar)
    if (!open) return card
    const inside = box('inside')
    const example = this.pending ? undefined : exampleButton(b, this.a.thumb)
    const lesson = this.a.lesson()
    if (lesson?.target === b) inside.append(this.lessonStep(lesson))
    const muted = this.muted()
    if (muted)
      inside.append(
        button(
          'Turn on ' + name(muted) + ' to see edits',
          () => this.mutate(() => (muted.on = true)),
          'off',
          'mutedCard wide',
        ),
      )
    if (source) {
      const l = s.layers[this.layerIndex]
      const blend = this.select(blends, l.blend, (i) => this.mutate(() => (l.blend = i)), 'Layer blend')
      const replace = button('', () => this.choose('replace', sourceIDs.indexOf(b.id)), 'shape', 'quiet')
      const caption = el('span', 'sourceCaption', 'Change source')
      replace.append(caption)
      const position = this.layerIndex
        ? box('blendMode', el('small', '', 'Blend'), blend)
        : el('small', '', 'Base layer')
      if (example && !this.layerIndex) caption.append(position)
      inside.append(box('spread', replace, example ?? position))
      if (example && this.layerIndex) inside.append(position)
      if (this.layerIndex)
        inside.append(el('small', 'motionHint', blendHint[blends[l.blend]]))
      if (b.id === FLIGHT) {
        const hints = [
          b.motion
            ? 'The blocks stay put and the camera stays level. Shape and path links pause. Music still drives speed and light.'
            : 'Beats resize individual cubes. Raise Windows to see through the walls.',
          'The music grows clouds ahead of you. Drag to part the mist or open a path with Clearing.',
          hasLink(b, 2, 'Bass') ? 'Bass lifts the columns. Drag the Bass amount sideways to change how high they jump.'
            : 'Each rock listens to a frequency. Raise Height to fly between the peaks.',
          'Notes fold the colored curtains. Let a slow LFO change Clearing to fly in and out of the folds.',
        ]
        inside.append(
          this.select(
            d.variants,
            b.mode,
            (i) =>
              this.mutate(() => {
                b.mode = i
                b.motion = 0
              }),
            'Flight scenery',
          ),
        )
        if (b.mode === 0) {
          const motion = this.list(['Moving', 'Fixed'], b.motion, (i) =>
            this.mutate(() => (b.motion = i)),
          )
          motion.classList.add('motionTabs')
          motion.setAttribute('role', 'group')
          motion.setAttribute('aria-label', 'Cube motion')
          inside.append(box('spread', el('strong', '', 'Motion'), motion))
        }
        inside.append(el('small', 'motionHint', hints[b.mode]))
      } else if (isLandscape(b)) {
        const hints = [
          'Each tower listens to one frequency. Try linking Windows to a drum hit.',
          sunHint(b),
          switchHint(b, s),
          'Sound lights individual panes. Link Bevel to a bright sound for flashes along the edges.',
          'The waveform connects the two ends. Link Gap to Bass and Forks to a clap.',
        ]
        inside.append(el('small', 'motionHint', hints[b.mode - 10]))
      } else if (isCloud(b)) {
        inside.append(
          this.list(d.variants.slice(6, 10), b.mode - 6, (i) => this.mutate(() => (b.mode = 6 + i))),
          el(
            'small',
            'motionHint',
            'Sound pushes the beads with the spectrum and waveform. Try linking Tilt to an LFO.',
          ),
        )
      } else if (isParticle(b)) {
        inside.append(
          box(
            'spread',
            el('small', '', 'Motion'),
            this.select(
              d.variants.slice(12),
              b.mode - 12,
              (i) => this.mutate(() => (b.mode = 12 + i)),
              'Particle motion',
            ),
          ),
          this.list(['Streaks', 'Bubbles', 'Stars', 'Foil'], b.feed, (i) =>
            this.mutate(() => (b.feed = i)),
          ),
        )
        const ids = [...hitSources, 0]
        const fire = button('Launch', () => this.a.sendWave(b), 'star', 'quiet')
        fire.disabled = !!muted
        inside.append(
          box(
            'spread',
            el('small', '', 'Burst on'),
            this.select(
              ids.map((id) => (id ? options[id] : 'Manual')),
              ids.indexOf(b.trigger),
              (i) => this.mutate(() => (b.trigger = ids[i])),
              'Burst on',
            ),
            fire,
          ),
          el(
            'small',
            'motionHint',
            [
              'Each hit launches a shell. Drag the picture to pull sparks into orbit.',
              'The current waveform sprays particles in both directions. Try rotating Angle.',
              'Two streams spiral inward. Try a sustained note on Curl.',
              'Watch the sparks bounce off the walls and an invisible moving ball.',
            ][b.mode - 12] + ' Set Stream to zero for bursts only.',
          ),
        )
      } else if (isPath(b) || isBrush(b)) {
        const start = isPath(b) ? 10 : isThread(b) ? 9 : 6
        inside.append(
          this.list(d.variants.slice(start, isPath(b) ? 13 : isThread(b) ? 12 : 9), b.mode - start, (i) =>
            this.mutate(() => (b.mode = start + i)),
          ),
        )
        if (isPath(b)) {
          const tabs = this.list(['Follow', 'Coast', 'Step'], b.motion, (i) =>
            this.mutate(() => (b.motion = i)),
          )
          tabs.classList.add('motionTabs')
          inside.append(
            tabs,
            el(
              'small',
              'motionHint',
              [
                'The stroke springs back as each hit fades.',
                'Stronger hits carry the stroke farther.',
                b.trigger
                  ? 'A strong hit moves the stroke one pose.'
                  : 'Link Push to a pulse that rises past 50% and falls below 34%.',
              ][b.motion],
            ),
          )
          if (b.motion === 2) {
            const ids = [...hitSources, 0]
            inside.append(
              box(
                'spread',
                el('small', '', 'Step on'),
                this.select(
                  ids.map((n) => (n ? options[n] : 'Push slider')),
                  ids.indexOf(b.trigger),
                  (n) => this.mutate(() => (b.trigger = ids[n])),
                  'Step on',
                ),
              ),
            )
          }
        } else
          inside.append(
            el(
              'small',
              'motionHint',
              isThread(b)
                ? 'Each strand follows one frequency. Spread separates the strands. Try linking a drum hit to Twist.'
                : 'Each mark listens to its own part of the spectrum.',
            ),
          )
      }
      if (isTerrain(b))
        inside.append(
          el(
            'small',
            'motionHint',
            'Each new wave becomes a ridge at the horizon. Try Spectrum for peaks, or Waveform for valleys.',
          ),
        )
      if (isType(b))
        inside.append(
          this.list(['Glyph rain', 'Type wave'], b.mode - 14, (i) =>
            this.mutate(() => (b.mode = 14 + i)),
          ),
          button(
            'Make a big meter',
            () =>
              this.mutate(() => {
                // A shortcut to ordinary sliders. Use the existing Value link if present.
                b.mode = 15
                const meter = block(2, 15, [100, 42, 0, 0, 0, 0, 100, 50, 50, 50, 0])
                for (const i of [0, 3, 7, 8, 9, 10]) b.routes[i] = meter.routes[i]
                if (!b.routes[4].band && !b.routes[4].secondary.band) {
                  b.routes[4] = meter.routes[4]
                  Object.assign(b.routes[4], link(4, 100, 5))
                }
              }),
            'wave',
            'quiet',
          ),
          el(
            'small',
            'motionHint',
            'Gain reads the wave. Link Value to choose characters with sound. A big meter uses Size 100%, Gain 0% and digits.',
          ),
        )
      if (b.id === 2) {
        const select = this.select(feeds, b.feed, (i) => this.mutate(() => (b.feed = i)), 'Drawing input')
        inside.append(box('spread', el('small', '', isPath(b) ? 'Bend with' : 'Draw from'), select))
        if (b.feed >= 4)
          inside.append(
            el(
              'small',
              'motionHint',
              !waveFeed(b.feed)
                ? 'Shows the energy in each frequency band of this part.'
                : 'Traces a locally separated estimate. Other instruments may leak through.',
            ),
          )
        else if (b.mode === 8 || b.mode === 9)
          inside.append(
            el(
              'small',
              'motionHint',
              b.mode === 8
                ? 'Draw from bends the cloth. Threads sets the weave.'
                : 'Draw from bends the inner ring. The outer spokes follow the spectrum.',
            ),
          )
        else if (b.mode === 7)
          inside.append(
            el(
              'small',
              '',
              b.feed === 2 || b.feed === 3
                ? 'Left vs right · stereo Web Audio'
                : 'Draws a delayed copy on the other axis.',
            ),
          )
        else if (b.feed === 2 || b.feed === 3)
          inside.append(el('small', '', 'Mono inputs show the same trace on both sides.'))
      }
    } else {
      const change = button('Change effect', () => this.choose('swap'), 'layers', 'quiet')
      change.title = 'Preview a replacement here. Keep the mask and matching controls.'
      inside.append(example ? box('spread', change, example) : change)
    }
    if (b.id === 8 || b.id === 28) {
      const shape = this.select(
        d.variants,
        b.mode,
        (i) => {
          if (b.id === 28 && lesson?.target === b) {
            this.a.clearWaves(b)
            if (this.wave?.target === b) this.wave.message = 'Manual preview · Tap Send wave'
          }
          this.mutate(() => (b.mode = i))
          // The guided comparison counts only an explicit Send wave.
          if (b.id === 28 && lesson?.target !== b && !this.muted()) this.a.sendWave(b)
        },
        'Wave shape',
      )
      const send = button('Send wave', () => this.a.sendWave(b), 'echo', 'quiet')
      send.id = 'sendWave'
      send.disabled = !!this.muted()
      inside.append(box('spread', el('small', '', 'Shape'), shape, ...(b.id === 28 ? [send] : [])))
    } else if (!source && d.variants.length)
      inside.append(this.list(d.variants, b.mode, (i) => this.mutate(() => {
        b.mode = i
        if (lesson?.target === b && b.id === 30 && d.variants[i] === 'Rings') lesson.progress.complete = true
      })))
    if (isWatercolor(b))
      inside.append(
        this.palette(b),
        el(
          'small',
          'motionHint',
          'Tap a color to change its shades. Draw on the paper or play music. Water wakes dry paint and Tilt steers the drips.',
        ),
      )
    if (isInk(b))
      inside.append(
        el(
          'small',
          'motionHint',
          'Fill adds dye across the canvas. Stir swirls it where the music is loudest.',
        ),
      )
    if (b.id === 7)
      inside.append(
        el(
          'small',
          'motionHint',
          b.mode >= 4
            ? 'Bend steers left and right. Wander adds climbs and drops. Turn Roll away from 50% to spin.'
            : 'Try Bends to fly around corners in 3D. Dive adds speed and spin.',
        ),
      )
    if (b.id === 38) {
      const splash = button('Drop', () => this.a.sendWave(b), 'echo', 'quiet')
      splash.disabled = !!this.muted()
      inside.append(
        box(
          'spread',
          el(
            'small',
            'motionHint',
            'Raising Splash drops a pebble at X and Y. Drag on the picture to make waves. Wake listens to changes in the layer.',
          ),
          splash,
        ),
      )
    }
    if (!source && ![7, 12, 28, 38].includes(b.id)) inside.append(el('small', 'motionHint', describe(b)))
    if (b.id === 12)
      inside.append(
        el(
          'small',
          '',
          b.mode === 3
            ? 'Curl moves the trails along their own edges. Scale changes the size of the currents.'
            : 'Grow spreads ridges through older trails. Scale controls their spacing.',
        ),
      )
    if (b.id === 28) {
      const status = el('small')
      status.id = 'waveStatus'
      status.setAttribute('role', 'status')
      const resume = button('Resume triggers', this.a.resumeWaves, undefined, 'quiet')
      resume.id = 'resumeWaves'
      inside.append(box('waveState', status, resume), el('small', 'waveHint', 'Trigger launches a wave from Center X and Y. Raise Decay to fade it sooner.'))
    }
    const count = source ? 4 : d.labels.length
    if (!source) {
      inside.append(
        box(
          'spread',
          el('small', '', 'Apply to'),
          this.select(maskNames, b.mask ?? 0, (i) => this.mutate(() => setMask(b, i)), 'Apply to'),
        ),
      )
      if (b.mask) {
        if (b.paint) {
          this.pad = stencil(b, this.a.checkpoint, this.a.changed, this.tools)
          inside.append(this.pad.node)
        } else
          inside.append(
            el(
              'small',
              'motionHint',
              b.mask < 5
                ? 'Follows the light going into this effect. Link the mask sliders to sound.'
                : hasLink(b, d.labels.length, 'Bounce')
                  ? 'Bounce moves the radius. Tap Bounce and choose Test to see it pulse.'
                  : 'Move the circle with Mask X and Y. Try Bounce on Radius.',
            ),
          )
        for (let j = count; j < b.routes.length; j++) inside.append(this.knob(j))
        inside.append(el('div', 'areaDivider'))
      }
      if (b.otherMasks)
        inside.append(el('small', 'motionHint', 'Switch back to reuse a mask. Local saves keep all masks and links. Links, codes and playable pages include only the active mask.'))
    }
    for (let i = 0; i < count; i++) if (!hiddenControl(b, i)) inside.append(this.knob(i))
    if (source) {
      if (isPath(b) || isBrush(b) || isParticle(b)) inside.append(this.knob(10))
      if (isType(b)) inside.append(this.knob(4), this.knob(10))
      if (b.id === FLIGHT) {
        inside.append(
          this.knob(4),
          this.knob(13),
          this.knob(14),
          this.knob(15),
          el('h4', '', 'Flight path'),
          this.knob(10),
          this.knob(12),
        )
        if (!b.motion) inside.append(this.knob(11))
      } else if (isWatercolor(b)) {
        inside.append(
          this.knob(15),
          this.knob(14),
          this.knob(13),
          this.knob(4),
          this.knob(12),
          this.knob(10),
          this.knob(11),
        )
        inside.append(
          el('h4', '', 'Brush links'),
          el(
            'small',
            'motionHint',
            'Each brush follows its own links. Try an LFO or another sound. The five colors belong to the whole scene.',
          ),
        )
        for (let i = paintWells; i < b.routes.length; i++) inside.append(this.knob(i))
      } else if (isInk(b) || isCloud(b) || isLandscape(b)) inside.append(this.knob(10), this.knob(11))
      inside.append(this.knob(6))
      const more = el('details')
      more.append(el('summary', '', 'Position, color & motion'))
      for (let i = count; i < b.routes.length; i++)
        if (
          i !== 6 &&
          !(b.id === FLIGHT && (i === 4 || i >= 10)) &&
          !(isType(b) && (i === 4 || i === 10)) &&
          !((isPath(b) || isBrush(b) || isParticle(b)) && i === 10) &&
          !(isWatercolor(b) && (i === 4 || i >= 10)) &&
          !((isInk(b) || isCloud(b) || isLandscape(b)) && i >= 10)
        ) {
          const r = b.routes[i]
          if (r.band || r.secondary.band) inside.append(this.knob(i))
          else more.append(this.knob(i))
        }
      if (more.childElementCount > 1) inside.append(more)
    }
    const copy = button(
      source ? 'Copy layer' : 'Copy',
      () => {
        const extra = source ? [b, ...fx] : [b]
        if (!fits(s, extra) || (source && s.layers.length >= MAX_LAYERS)) {
          notify('Limit of 4 layers, 24 effects and 4 time effects')
          return
        }
        this.mutate(() => {
          if (source) {
            s.layers.splice(pos + 1, 0, structuredClone(s.layers[pos]))
            this.layerIndex++
          } else {
            fx.splice(index, 0, structuredClone(b))
            this.opened++
          }
        })
        this.reveal()
        edited('Copied ' + item)
      },
      'duplicate',
    )
    copy.setAttribute('aria-label', 'Duplicate ' + item)
    const dice = button('Remix', () => this.shuffle(b), 'dice')
    dice.title = 'Remix only ' + label
    dice.setAttribute('aria-label', dice.title)
    dice.disabled = b.lock
    const remove = tool('delete', 'Remove ' + item, () => {
      this.mutate(() => {
        if (source) {
          s.layers.splice(pos, 1)
          this.layerIndex = Math.min(pos, s.layers.length - 1)
        } else fx.splice(pos, 1)
        this.opened = -1
      })
      edited('Removed ' + item)
    })
    remove.disabled = source && s.layers.length === 1
    inside.append(box('spread foot', copy, dice, remove))
    card.append(inside)
    return card
  }
  private lessonStep(lesson: Lesson) {
    const { target: b, progress } = lesson
    const tip = el('span')
    tip.setAttribute('role', 'status')
    const replay = button('Replay', () => {
      // Keep edits to the rest of the scene. Only a real parameter
      // change belongs in undo history, never the guidance itself.
      this.a.resumeWaves()
      if (b.id === 28) this.a.clearWaves(b)
      progress.complete = progress.compared = false
      const initial = progress.initial
      if (b.id === 12 && b.routes[0].base !== initial.routes[0].base)
        this.mutate(() => (b.routes[0].base = initial.routes[0].base))
      else if (b.id !== 12 && b.mode !== initial.mode)
        this.mutate(() => (b.mode = initial.mode))
      else this.refreshLesson?.()
      const control = b.id === 28 ? '#sendWave' : b.id === 12 ? '#knob-0' : '.inside > .switch [aria-pressed=true]'
      this.mount.querySelector<HTMLElement>(control)?.focus({ preventScroll: true })
    }, 'reset')
    this.refreshLesson = () => {
      const text = lessonTip(lesson)
      if (tip.textContent !== text) tip.textContent = text
      replay.hidden = !progress.complete
    }
    this.refreshLesson()
    return box('learnStep', box('lessonBody', tip, replay), this.dismissTip(lesson))
  }
  private dismissTip(lesson: Lesson) {
    return tool('close', 'Dismiss lesson', () => {
      this.a.resumeWaves()
      lesson.progress.dismissed = true
      this.draw()
    }, 'quiet')
  }
  draw(top = false) {
    const s = this.a.scene()
    this.pad = undefined
    this.refreshLesson = undefined
    if (this.layerIndex >= s.layers.length) this.reset()
    if (this.osc >= s.lfos.length) this.osc = -1
    if (oscIndex(this.pending) >= s.lfos.length) this.pending = 0
    const active = this.layerIndex >= 0 ? s.layers[this.layerIndex] : null
    if (this.opened > this.fx().length || (!active && this.opened === 0)) this.opened = -1
    if (this.opened < 0 || this.route >= (this.target()?.routes.length ?? 0)) this.route = -1
    if (this.wave && (this.target() !== this.wave.target || this.route >= 0 || this.muted()))
      this.a.resumeWaves()
    const expanded = this.mount.querySelector('.card.open details[open]')?.closest('.card')?.id
    const restore = focusAfterRender(this.mount)
    const scroll = top ? 0 : this.mount.scrollTop
    this.testButton = this.result = undefined
    for (const { track } of this.markers) track.destroy()
    this.markers = []
    this.brushMeters = []
    this.meters = []
    const tabs = get('#layerbar')
    const restoreTab = focusAfterRender(tabs)
    tabs.replaceChildren()
    const tab = (i: number, text: string, hint: string) => {
      const b = button(text, () => {
        this.layerIndex = i
        this.route = -1
        this.opened = i >= 0 ? 0 : -1
        this.draw(true)
      })
      b.title = hint
      b.setAttribute('aria-label', hint)
      pressed(b, i === this.layerIndex)
      tabs.append(b)
    }
    s.layers.forEach((l, i) =>
      tab(
        i,
        i + 1 + (s.layers.length < 3 ? ' · ' + name(l.source) : ''),
        'Layer ' + (i + 1) + ' · ' + name(l.source),
      ),
    )
    const add = tool('plus', 'Add layer', () => this.choose('layer'))
    add.disabled = s.layers.length >= MAX_LAYERS
    tabs.append(add)
    tab(-1, 'Master', 'Master effects')
    restoreTab()
    this.mount.replaceChildren()
    tabs.hidden = !s.layers.length
    get('#modbar').hidden = !s.layers.length
    if (!s.layers.length) {
      this.mount.append(
        box(
          'emptyScene',
          el('h3', '', 'Start with a layer'),
          el(
            'p',
            '',
            'Try a field of color, a shape, a wave or a flight. Preview each one with your music.',
          ),
          button('Add first layer', () => this.choose('layer'), 'plus', 'primary'),
        ),
      )
    } else if (this.route >= 0) this.mount.append(this.inspector())
    else {
      const palette = button('Palettes', () => this.palettes(), undefined, 'paletteButton')
      const colorsNow = s.custom.length ? s.custom : colors[s.palette].stops
      const strip = el('span')
      strip.style.background = 'linear-gradient(110deg, #' + colorsNow.join(', #') + ')'
      palette.prepend(strip)
      const finish = button('Finish', () => this.finish(), 'star', 'finish')
      finish.title = 'Preview a finish on all layers'
      const add = button('Add effect', () => this.choose('effect'), 'plus', 'addFx')
      const lesson = this.a.lesson()
      if (lesson && lesson.target !== this.target()) {
        const tryIt = button(
          '',
          () => {
            this.reset()
            this.layerIndex = s.layers.findIndex(l => l.fx.includes(lesson.target))
            this.opened = this.fx().indexOf(lesson.target) + 1
            this.draw(true)
            this.reveal()
            this.mount
              .querySelector<HTMLButtonElement>('.open .cardTitle')
              ?.focus({ preventScroll: true })
          },
          'star',
          'tryIt',
        )
        tryIt.append(el('span', '', lessonTip(lesson)))
        tryIt.title = 'Show the effect'
        this.mount.append(box('learnJump', tryIt, this.dismissTip(lesson)))
      }
      this.mount.append(box('spread stacktitle', palette, finish, add))
      if (active) this.mount.append(this.card(active.source, 0))
      else this.mount.append(el('p', 'masterHelp', 'These effects run after the layers blend.'))
      this.fx().forEach((b, i) => this.mount.append(this.card(b, i + 1)))
      if (!this.brushMeters.length) this.mount.append(this.palette())
    }
    this.refreshWave()
    this.modBar()
    if (expanded && !top) {
      const section = this.mount.querySelector<HTMLDetailsElement>('#' + expanded + ' details')
      if (section) section.open = true
    }
    this.mount.scrollTop = scroll
    restore()
  }
  private draggable(b: HTMLElement, id: number) {
    b.draggable = true
    b.ondragstart = (e) => {
      this.drag = id
      e.dataTransfer?.setData('text/plain', options[id])
    }
    b.ondragend = () => {
      this.drag = -1
    }
  }
  private modBar() {
    this.meters = this.meters.filter((m) => this.mount.contains(m.meter))
    const root = get('#modbar'),
      s = this.a.scene()
    root.replaceChildren()
    this.graph = undefined
    this.charts = []
    this.partCost = undefined
    this.triggerMeter = undefined
    if (this.pending) {
      const chip = el('strong', '', options[this.pending])
      chip.style.color = bandColor(this.pending)
      root.append(
        box(
          'connectBar',
          chip,
          '→ Tap a highlighted link',
          button('Cancel', () => this.cancelLink(), undefined, 'quiet'),
        ),
      )
      return
    }
    const row = box('oscTabs')
    const tab = (text: string, n: number, glyph: Icon) => {
      const b = button(
        text,
        () => {
          this.osc = this.osc === n ? -1 : n
          this.modBar()
        },
        glyph,
      )
      if (n >= 0) {
        const id = lfoID(n)
        b.style.setProperty('--tint', bandColor(id))
        this.draggable(b, id)
        b.title = 'Edit ' + text + ' or drag to a control'
      }
      pressed(b, this.osc === n)
      row.append(b)
    }
    tab('Audio', -2, 'wave')
    tab('Parts', -3, 'music')
    s.lfos.forEach((_, i) => tab('LFO ' + (i + 1), i, 'scope'))
    const add = tool('plus', 'Add LFO', () =>
      this.mutate(() => {
        this.osc = s.lfos.length
        s.lfos.push(oscillator(this.osc))
      }),
    )
    add.disabled = s.lfos.length >= MAX_LFO
    row.append(add)
    root.append(row)
    if (this.osc === -1) return
    const panel = box('modPanel')
    const close = tool('close', 'Close modulation', () => {
      this.osc = -1
      this.modBar()
    })
    root.append(panel)
    if (this.osc === -3) {
      const cost = (this.partCost = el('small', ''))
      const grid = box('partsBank')
      const mode = this.select(
        ['Quick', 'Detail'],
        +this.detail,
        (n) => {
          this.detail = !!n
          this.modBar()
        },
        'Part analysis',
      )
      mode.title = 'Quick uses the smaller model. Applies to this device for this session.'
      const tabs = this.list(['Level', 'Attacks', 'Tone'], this.partGroup, (n) => {
        this.partGroup = n
        this.modBar()
      })
      tabs.classList.add('partTabs')
      panel.append(
        box('spread partHead', tabs, mode, cost, close),
        grid,
        el(
          'small',
          'partHint',
          [
            'Tap a part to draw or link it. Drag to a slider. Synth includes keys and pads.',
            'Try Drum hit on a shockwave or Synth hit on a Stepper.',
            'Height follows the strongest band. Shine follows brightness. Tap to draw or link.',
          ][this.partGroup] + ' Quick saves CPU. Detail helps isolate parts.',
        ),
      )
      for (const id of [PARTS, ATTACKS, TONES][this.partGroup]) {
        const b = button(options[id], () => this.destinations(id))
        b.title = descriptions[id]
        b.style.setProperty('--band', bandColor(id))
        const graph = el('canvas')
        graph.width = 300
        graph.height = 90
        graph.setAttribute('aria-hidden', 'true')
        const score = el('span', '')
        this.charts.push({ id, graph, score })
        b.append(score, graph)
        this.draggable(b, id)
        grid.append(b)
      }
      return
    }
    if (this.osc === -2) {
      panel.append(
        box(
          'spread',
          el('small', '', 'Drag to link. Tap for routes.'),
          button('Quiet & loud', () => this.design(), undefined, 'quiet dynamicsOpen'),
          close,
        ),
      )
      const meters = box('sources audioBank')
      for (const j of families
        .flatMap(([, ids]) => [...ids])
        .filter((id) => isAudio(id) && !isPart(id))) {
        const b = button(options[j], () => this.destinations(j))
        b.title = descriptions[j]
        b.style.setProperty('--band', bandColor(j))
        this.draggable(b, j)
        const meter = el('b')
        b.append(meter)
        this.meters.push({ id: j, meter })
        meters.append(b)
      }
      panel.append(meters)
      return
    }
    const i = this.osc,
      l = s.lfos[i],
      id = lfoID(i)
    const select = this.select(
      waveNames,
      l.shape,
      (n) =>
        this.mutate(() => {
          l.shape = n
          if (n < 4) {
            l.trigger = 0
            l.every = 1
            l.threshold = 50
          }
        }),
      'LFO shape',
    )
    const mode = this.select(
      l.shape >= 4 ? ['Beats', 'Seconds', 'On sound'] : ['Beats', 'Seconds'],
      l.trigger ? 2 : +l.free,
      (n) =>
        this.mutate(() => {
          l.free = n === 1
          l.trigger = n === 2 ? BOUNCE : 0
          if (!l.trigger) {
            l.every = 1
            l.threshold = 50
          }
          l.rate = Math.min(l.rate, (l.free ? freeRates : rates).length - 1)
        }),
      'Clock',
    )
    const enabled = tool(l.on ? 'on' : 'off', l.on ? 'Bypass LFO' : 'Enable LFO', () =>
      this.mutate(() => (l.on = !l.on)),
    )
    const links = button('Routes', () => this.destinations(id), 'link')
    const remove = tool(
      'delete',
      'Remove LFO ' + (i + 1),
      () => this.destinations(id, true),
      'quiet removeOsc',
    )
    remove.disabled = s.lfos.length === 1
    if (remove.disabled) remove.title = 'One LFO stays available. Use the eye to turn it off.'
    const top = box('oscHead', enabled, select, mode, links, remove, close)
    const graph = el('canvas')
    graph.width = 1080
    graph.height = 176
    graph.tabIndex = 0
    this.graph = graph
    graph.title = l.shape === 5 ? 'Paint the eight steps' : 'Drag to set phase and depth'
    graph.setAttribute('aria-label', graph.title)
    const reflect = (label: string, value: number, text: string) => {
      const slider = panel.querySelector<HTMLInputElement>('input[aria-label="' + label + '"]')!
      slider.value = String(value)
      labelValue(slider)
      slider.closest('.control')!.querySelector('output')!.textContent = text
    }
    let previous = -1
    const paint = (e: PointerEvent) => {
      const r = graph.getBoundingClientRect(),
        x = clamp((e.clientX - r.left) / r.width),
        y = clamp((e.clientY - r.top) / r.height)
      if (l.shape === 5) {
        const j = Math.min(7, Math.floor(x * 8))
        if (previous < 0) previous = j
        for (let k = Math.min(j, previous); k <= Math.max(j, previous); k++) {
          l.steps[k] = Math.round(100 - 200 * y)
          reflect('Step ' + (k + 1), l.steps[k], String(l.steps[k]))
        }
        showValue(options[id] + ' · Step ' + (j + 1), String(l.steps[j]), (l.steps[j] + 100) / 2 + '%')
        previous = j
      } else {
        l.phase = Math.round(x * 100)
        l.depth = Math.round(100 - y * 100)
        reflect('Phase', l.phase, Math.round(l.phase * 3.6) + '°')
        reflect('Depth', l.depth, l.depth + '%')
        showValue(
          options[id] + ' · Phase ' + Math.round(l.phase * 3.6) + '°',
          'Depth ' + l.depth + '%',
          l.depth + '%',
        )
      }
      this.a.changed()
      this.paintGraph(l, 0)
    }
    graph.onpointerdown = (e) => {
      this.a.checkpoint()
      graph.setPointerCapture(e.pointerId)
      previous = -1
      paint(e)
    }
    graph.onpointermove = (e) => {
      if (graph.hasPointerCapture(e.pointerId)) paint(e)
    }
    const defaults = oscillator(i)
    const list = l.free ? freeRates : rates
    const param = (key: 'rate' | 'depth' | 'phase' | 'smooth', label: string) =>
      control(
        label,
        l[key],
        (v) => {
          l[key] = v
          this.a.changed()
        },
        (v) =>
          key === 'rate'
            ? list[v] + (l.free ? ' s' : ' beats')
            : key === 'phase'
              ? Math.round(v * 3.6) + '°'
              : v + '%',
        0,
        key === 'rate' ? list.length - 1 : 100,
        this.a.checkpoint,
        defaults[key],
        key === 'rate' ? {
          unit: l.free ? 's' : 'beats',
          entry: {
            show: v => list[v],
            read: n => list.reduce((best, rate, i) =>
              Math.abs(rate - n) < Math.abs(list[best] - n) ? i : best, 0),
          },
        } : key === 'phase' ? { entry: { show: v => v * 3.6, read: deg => deg / 3.6 }, unit: '°' } : {},
      )
    if (l.trigger) {
      const meter = box('thresholdMeter', el('b'), el('i'))
      meter.style.setProperty('--threshold', l.threshold + '%')
      meter.title = options[l.trigger] + ' level · the white tick marks the trigger threshold'
      meter.setAttribute('role', 'meter')
      meter.setAttribute('aria-label', options[l.trigger] + ' level')
      meter.setAttribute('aria-valuemin', '0')
      meter.setAttribute('aria-valuemax', '100')
      meter.setAttribute('aria-valuenow', '0')
      this.triggerMeter = meter
    }
    panel.style.setProperty('--tint', bandColor(id))
    panel.append(
      top,
      graph,
      ...(l.trigger
        ? [
            box(
              'hitClock',
              el('small', '', 'Listen for'),
              this.select(
                hitSources.map((n) => options[n]),
                hitSources.indexOf(l.trigger),
                (n) => this.mutate(() => (l.trigger = hitSources[n])),
                'Listen for',
              ),
              this.select(
                ['Every hit', 'Every 2 hits', 'Every 4 hits', 'Every 8 hits'],
                hitCounts.indexOf(l.every),
                (n) => this.mutate(() => (l.every = hitCounts[n])),
                'Advance on',
              ),
            ),
            this.triggerMeter!,
          ]
        : []),
      box(
        'oscSliders',
        l.trigger
          ? control(
              'Threshold',
              l.threshold,
              (v) => {
                l.threshold = v
                this.triggerMeter?.style.setProperty('--threshold', v + '%')
                this.a.changed()
              },
              (v) => v + '%',
              10,
              90,
              this.a.checkpoint,
              defaults.threshold,
            )
          : param('rate', 'Rate'),
        param('depth', 'Depth'),
        param('phase', 'Phase'),
        param('smooth', l.trigger ? 'Glide' : 'Smooth'),
      ),
    )
    if (remove.disabled)
      panel.append(el('small', '', 'One LFO stays available. Tap its eye to turn it off.'))
    if (l.shape === 5) {
      const sliders = el('details')
      sliders.append(el('summary', '', 'Paint the steps above or edit their values'))
      const grid = box('oscSliders')
      l.steps.forEach((v, k) =>
        grid.append(
          control(
            'Step ' + (k + 1),
            v,
            (x) => {
              l.steps[k] = x
              this.a.changed()
            },
            String,
            -100,
            100,
            this.a.checkpoint,
            defaults.steps[k],
            { unit: '' },
          ),
        ),
      )
      sliders.append(grid)
      panel.append(sliders)
    }
    this.paintGraph(l, 0)
    row.children[i + 2].scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  private destinations(id: number, deleting = false) {
    const scene = this.a.scene(),
      i = oscIndex(id)
    const list = box('list')
    const audio = isAudio(id)
    if (audio) {
      scene.lfos.forEach((l, n) => {
        if (l.trigger === id)
          list.append(
            button(
              'LFO ' + (n + 1) + (l.shape === 4 ? ' · New random value' : ' · Advance Stepper'),
              () => {
                dialog.close()
                this.osc = n
                this.modBar()
              },
              'scope',
              'quiet',
            ),
          )
      })
      scene.layers.forEach(({ source }, n) => {
        if ((isParticle(source) || (isPath(source) && source.motion === 2)) && source.trigger === id)
          list.append(
            button(
              'Layer ' +
                (n + 1) +
                ' · ' +
                name(source) +
                (isParticle(source) ? ' · Burst on' : ' · Step on'),
              () => {
                dialog.close()
                this.osc = -1
                this.layerIndex = n
                this.route = -1
                this.opened = 0
                this.draw(true)
              },
              'link',
              'quiet',
            ),
          )
      })
    }
    const stack = (fx: Block[], j: number) => {
      fx.forEach((b, k) =>
        b.routes.forEach((r, idx) => {
          for (const [slot, route] of [r, r.secondary].entries()) {
            if (!deleting && (fixedCubeControl(b, idx) || hiddenControl(b, idx))) continue
            if (route.band !== id) continue
            list.append(
              button(
                (j < 0 ? 'Master' : 'Layer ' + (j + 1)) +
                  ' · ' +
                  name(b) +
                  ' · ' +
                  controls(b).labels[idx] +
                  '  ' +
                  (route.depth > 0 ? '+' : '') +
                  route.depth +
                  '%',
                () => {
                  dialog.close()
                  if (fixedCubeControl(b, idx)) return notify('Switch cubes to Moving to edit this link.')
                  // A portrait sound clock temporarily occupies the inspector.
                  // Leave both open on screens with room to edit side by side.
                  if (audio || getComputedStyle(this.mount).visibility === 'hidden') this.osc = -1
                  this.layerIndex = j
                  this.opened = j < 0 ? k + 1 : k
                  this.route = idx
                  this.slot = slot
                  this.draw(true)
                },
                'link',
                'quiet',
              ),
            )
          }
        }),
      )
    }
    scene.layers.forEach((l, j) => stack([l.source, ...l.fx], j))
    stack(scene.master, -1)
    const start = button('Link to a control', () => this.startLink(id), 'plus', 'primary')
    if (audio) {
      const draw = (wave: boolean) => {
        const part = partIndex(id)
        const source = block(2, wave ? 0 : 1, [
          49,
          12,
          20,
          55,
          0,
          [73, 27, 46, 95, 8][part],
          38,
          50,
          50,
          50,
          95,
          12,
        ])
        source.feed = partFeed(part, wave)
        Object.assign(source.routes[6], newLink(PARTS[part], 55))
        dialog.close()
        this.mutate(() => {
          this.layerIndex = scene.layers.length
          scene.layers.push(layer(source))
          this.route = this.osc = -1
          this.opened = 0
        })
        this.mount.scrollTop = 0
      }
      const drawActions = !isPart(id)
        ? []
        : scene.layers.length >= MAX_LAYERS
          ? [el('small', '', 'Four layers in use. Choose Draw from on a Wave layer to switch parts.')]
          : [
              box(
                'partDraw',
                button('Add spectrum', () => draw(false), 'wave'),
                button('Add waveform', () => draw(true), 'scope'),
              ),
            ]
      panel(options[id] + ' routes', [
        el('p', '', descriptions[id] + '.'),
        ...drawActions,
        ...(id === DRIVE ? [button('Design quiet & loud settings', () => this.design(), 'make')] : []),
        start,
        list,
        el(
          'p',
          '',
          list.childElementCount
            ? 'Pick a control to change how it reacts.'
            : 'No links yet. Pick a slider for ' + options[id] + '.',
        ),
      ])
      return
    }
    const requestRemoval = () => {
      if (scene.lfos.length <= 1) return
      const inactive = blocks(scene).flatMap(b => Object.entries(b.otherMasks ?? {})
        .filter(([, mask]) => mask.routes.some(r => r.band === id || r.secondary.band === id))
        .map(([mode]) => name(b) + ' · ' + maskNames[+mode]))
      const erase = () => {
        dialog.close()
        this.mutate(() => {
          removeLFO(scene, i)
          this.osc = -1
        })
      }
      if (!list.childElementCount && !inactive.length) {
        erase()
        return
      }
      panel('Remove LFO ' + (i + 1) + '?', [
        el('p', '', 'Remove these links? Other sources stay connected.'),
        list,
        ...(inactive.length ? [el('p', '', 'Links in inactive masks will be removed too. ' + inactive.join(', '))] : []),
        box(
          'spread',
          button('Keep', () => (deleting ? dialog.close() : this.destinations(id))),
          button('Remove', erase, 'delete', 'danger'),
        ),
      ])
    }
    if (deleting) return requestRemoval()
    const remove = button('Remove LFO ' + (i + 1), requestRemoval, 'delete', 'danger')
    remove.disabled = scene.lfos.length === 1
    panel('LFO ' + (i + 1) + ' routes', [
      start,
      list,
      el(
        'p',
        '',
        'Tap Link beside a slider or drag the LFO tab onto it. Each slider can listen to two sources.',
      ),
      remove,
    ])
  }
  private paintGraph(l: LFO, cycle: number) {
    const ctx = this.graph!.getContext('2d')!,
      color = bandColor(lfoID(this.osc))
    ctx.clearRect(0, 0, 1080, 176)
    ctx.fillStyle = '#ffffff19'
    for (let j = 0; j < 8; j++) ctx.fillRect(j * 135, 0, 2, 176)
    ctx.fillRect(0, 87, 1080, 2)
    ctx.lineWidth = 4
    ctx.strokeStyle = color
    ctx.beginPath()
    const step = l.shape === 5
    for (let x = 0; x <= 1080; x++) {
      const y =
        88 -
        78 *
          value(l, Math.floor(cycle) + x / 1080 - (step ? l.phase / 100 : 0)) *
          (step ? 1 : l.depth / 100)
      ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.lineTo(1080, 88)
    ctx.lineTo(0, 88)
    ctx.fillStyle = color + '29'
    ctx.fill()
    const cursor = (cycle + (step ? l.phase / 100 : 0)) % 1
    if (l.trigger) {
      ctx.fillStyle = color + '4d'
      ctx.fillRect(135 * Math.floor(cursor * 8), 0, 135, 176)
      this.graph!.dataset.step = String(1 + Math.floor(cursor * 8))
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(1080 * cursor, 0, 3, 176)
  }
  animate(mod: Modulator, test?: Link, cost?: number) {
    const now = performance.now()
    if (now - this.metersAt < 30) return
    this.metersAt = now
    if (this.partCost) {
      const text =
        cost === undefined
          ? 'Play music'
          : cost < 0
            ? 'Listening…'
            : (cost < 0.01 ? '<0.01' : cost.toFixed(2)) + ' ms / update'
      if (this.partCost.textContent !== text) this.partCost.textContent = text
      for (const { id, score, graph } of this.charts) {
        const v = mod.inputs[id]
        const pct = Math.round(100 * v) + '%'
        if (score.textContent !== pct) score.textContent = pct
        const ctx = graph.getContext('2d')!
        // Replace old pixels so falling levels leave space above the trace.
        ctx.globalCompositeOperation = 'copy'
        ctx.drawImage(graph, -3, 0)
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = bandColor(id)
        ctx.globalAlpha = 0.32
        ctx.fillRect(297, 90 - 86 * v, 3, 86 * v)
        ctx.globalAlpha = 1
        ctx.fillRect(297, 86 - 86 * v, 3, 4)
      }
    }
    if (this.graph && this.osc >= 0) {
      const l = this.a.scene().lfos[this.osc]
      this.paintGraph(l, mod.cycles[this.osc])
      if (this.triggerMeter && l.trigger) {
        const level = clamp(respond(mod.inputs[l.trigger], mod.response))
        this.triggerMeter.style.setProperty('--level', String(level))
        this.triggerMeter.setAttribute('aria-valuenow', String(Math.round(level * 100)))
        this.triggerMeter.classList.toggle('over', level * 100 >= l.threshold)
      }
    }
    for (let i = 0; i < this.brushMeters.length; i++) {
      const r = this.target().routes[paintWells + i]
      this.brushMeters[i].style.transform = 'scaleX(' + (mod.knobs.get(r) ?? r.base / 100) + ')'
    }
    if (this.opened >= 0)
      for (const { id, track } of this.markers) {
        const r = this.target().routes[id]
        const value = mod.knobs.get(r) ?? r.base / 100
        if (this.result) {
          const text = 'Now ' + Math.round(value * 100) + '%'
          if (text !== this.result.textContent) this.result.textContent = text
          this.testButton?.classList.toggle('testing', !!test && (test === r || test === r.secondary))
        }
        track.setLive(value)
      }
    for (const { id, meter } of this.meters)
      if (meter.isConnected) meter.style.transform = 'scaleX(' + Math.abs(mod.inputs[id]) + ')'
  }
}
