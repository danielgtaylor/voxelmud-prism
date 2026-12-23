import {
  DRIVE,
  clamp,
  controls,
  fixedCubeControl,
  encode,
  hiddenControl,
  link,
  name,
  newLink,
  type Scene,
  type Block,
  type Link,
} from './rack.ts'
import { box, button, dialog, el, panel, pressed, range } from './ui.ts'

// Quiet is a slider's saved value. Loud is its value plus a normal
// Drive link. Keep the rest of the rack running when either is auditioned.
export function designDynamics(original: Scene, repaint: () => void, commit: (draft: Scene) => void) {
  const scene = structuredClone(original)
  const audition: { scene: Scene; drive?: number } = { scene, drive: 1 }
  const choices: { label: string; block: Block }[] = []
  function add(group: string, b: Block) {
    if (b.on) choices.push({ label: group + ' · ' + name(b), block: b })
  }
  scene.layers.forEach((l, i) => {
    if (l.source.on) {
      const label = 'Layer ' + (i + 1)
      add(label, l.source)
      for (const effect of l.fx) add(label, effect)
    }
  })
  for (const effect of scene.master) add('Master', effect)
  const list = box('ends')
  const select = el('select')
  select.setAttribute('aria-label', 'Edit quiet and loud settings for')
  for (const choice of choices) select.append(new Option(choice.label))
  const tabs = box('switch')
  const tip = el('small', 'auditionNote')
  const apply = button(
    'Apply',
    () => {
      dialog.close()
      commit(scene)
    },
    'check',
    'primary apply',
  )
  apply.disabled = true
  function update() {
    apply.disabled = encode(scene) === encode(original)
    repaint()
  }
  const buttons = ['Quiet', 'Loud', 'Music'].map((text, i) =>
    button(text, () => {
      audition.drive = i === 2 ? undefined : i
      draw()
    }),
  )
  tabs.append(...buttons)
  function draw() {
    const drive = audition.drive
    buttons.forEach((b, i) => pressed(b, i === (drive ?? 2)))
    list.replaceChildren()
    tip.textContent =
      drive === undefined
        ? 'Listening to Drive. The other links keep playing.'
        : 'Set both ends. Drive moves between them as the music changes. Other links keep playing.'
    const b = choices[select.selectedIndex]?.block
    if (!b) {
      list.append(el('p', '', 'Turn on a layer first.'))
      return
    }
    const labels = controls(b).labels
    b.routes.forEach((r, i) => {
      if (fixedCubeControl(b, i)) return
      if (hiddenControl(b, i)) return
      const links: Link[] = [r, r.secondary]
      const active = links.filter((l) => l.band === DRIVE)
      const slot = active[0] ?? links.find((l) => !l.band)
      const end = r.base + (active[0]?.depth ?? 0)
      const label = box('endpoint')
      if (!slot || active.length > 1 || end < 0 || end > 100) {
        label.append(box('spread', el('span', '', labels[i]), el('strong', '', 'Edit in Links')))
        label.classList.add('fixed')
      } else {
        let quiet = r.base, loud = end
        const { root } = range({
          disabled: drive === undefined, unit: '%',
          label: labels[i], min: 0, max: 100, value: clamp(drive === 0 ? quiet : loud, 0, 100),
          defaultValue: controls(b).defaults[i] ?? 50,
          format: v => (drive === 0 ? v : quiet) + ' → ' + (drive !== 0 ? v : loud) + '%',
          set: v => {
            if (drive === 0) quiet = v
            else loud = v
            r.base = quiet
            if (loud === quiet) Object.assign(slot, link())
            else if (slot.band === DRIVE) slot.depth = loud - quiet
            else Object.assign(slot, newLink(DRIVE, loud - quiet))
            label.classList.toggle('driven', quiet !== loud)
            update()
          },
        })
        label.classList.toggle('driven', quiet !== loud)
        label.append(root)
      }
      list.append(label)
    })
    update()
  }
  select.onchange = () => {
    list.scrollTop = 0
    draw()
  }
  panel(
    'Quiet & loud',
    [
      tabs,
      select,
      tip,
      list,
      box(
        'spread auditionBar',
        button('Cancel', () => dialog.close()),
        apply,
      ),
    ],
    'audition dynamics',
  )
  draw()
  dialog.addEventListener('close', repaint, { once: true })
  return audition
}
