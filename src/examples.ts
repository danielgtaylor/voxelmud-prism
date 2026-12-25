import { block, controls, fixedCubeControl, fresh, isSource, layer, name, type Block, type Link, type Scene } from './rack.ts'
import { box, button, dialog, el, focusKnob, panel } from './ui.ts'

// Pick controls with a clear difference in a still frame. Both pictures use
// the same reference scene, even if the actual layer is masked or bypassed.
const examples: Record<string, [control: string, low: number, high: number, change: string]> = {
  Torus: ['Density', 15, 85, 'More beads fill the ring. At high density they look like threads.'],
  Weave: ['Count', 10, 80, 'More strands cross over one another, filling in the gaps.'],
  Clouds: ['Density', 10, 85, 'Thicker clouds hide the wisps in the distance.'],
  Cubes: ['Windows', 5, 95, 'Open windows in the blocks to see through the walls.'],
  Halo: ['Spokes', 10, 90, 'Fit more bars of sound around the ring.'],
  Kaleidoscope: ['Folds', 5, 80, 'Repeat a smaller slice more times around the center.'],
  Swirl: ['Twist', 50, 90, 'Twist the picture into a spiral around its center.'],
  Tile: ['Columns', 5, 75, 'Squeeze more copies into each row.'],
  Pixelate: ['Block size', 5, 50, 'Larger squares hide the fine detail in the picture.'],
}

export function exampleButton(
  b: Block,
  thumb: (s: Scene) => HTMLCanvasElement,
  slot?: { index: number; link: Link },
) {
  const subject = name(b)
  const example = examples[subject]
  if (!example) return
  const [label, low, high, change] = example
  const index = controls(b).labels.indexOf(label)
  if (index < 0 || fixedCubeControl(b, index) || (slot && slot.index !== index)) return

  const picture = (value: number) => {
    const sample = block(b.id, b.mode)
    sample.routes[index].base = value
    const scene = fresh([isSource(b.id) ? layer(sample) : layer(block(1, 2), [sample])])
    return box('exampleStill', thumb(scene), el('strong', '', label + ' ' + value + '%'))
  }
  const trigger = button(slot ? 'See example' : label + ' tips', () => {
    trigger.focus({ preventScroll: true })
    const r = b.routes[index]
    const linked = slot ? slot.link.band : r.band || r.secondary.band
    const hint = linked
      ? (slot ? 'Press Test' : 'Open a link beside ' + label + ', then press Test') + ' for one pulse. Amount sets its strength and direction.'
      : (slot ? 'Choose ' : 'Choose + Link beside ' + label + ', then ') + 'Bounce for kicks and claps. Test repeats the pulse.'
    const actions = box('exampleActions', button('Done', () => dialog.close(), undefined, 'quiet'))
    if (!slot) actions.append(button('Show ' + label, () => {
      dialog.close()
      focusKnob(index, 'center')
    }, 'arrow', 'primary'))
    panel(subject + ' · ' + label, [
      el('p', 'exampleChange', change),
      box('examplePair', picture(low), picture(high)),
      el('p', '', 'Sample only. Your scene stays untouched.'),
      el('p', '', hint),
      actions,
    ], 'exampleSheet')
  }, 'help', 'exampleButton')
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-label', trigger.textContent + ' · ' + subject + (slot ? ' · ' + label : ''))
  return trigger
}
