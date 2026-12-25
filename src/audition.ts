import { type Scene } from './rack.ts'
import { box, button, dialog, el, panel, pressed } from './ui.ts'

type Pick = {
  title: string
  scene: Scene
  family?: string
  note?: string
  swatch?: HTMLElement
  thumbnail?: Scene
  disabled?: boolean
}

// A single transient selection drives the main renderer. Only Apply hands a
// candidate to the editor, so trying ten tiles still creates one undo step.
export class Audition {
  private preview?: Scene
  constructor(private a: { thumb: (s: Scene) => HTMLCanvasElement; repaint: () => void }) {}

  displayed(scene: Scene) {
    return dialog.open && dialog.classList.contains('audition') && this.preview ? this.preview : scene
  }

  open(
    title: string,
    choices: (tab: number) => Pick[],
    commit: (pick: Pick) => void,
    groups: string[] = [],
    initial = 0,
  ) {
    const tabs = box('switch')
    const grid = box('')
    const note = el('small', 'auditionNote')
    note.setAttribute('role', 'status')
    let current: Pick | undefined
    const draw = (s?: Scene) => {
      this.preview = s
      this.a.repaint()
    }
    const compare = button(
      'Original',
      () => {
        draw(this.preview ? undefined : current?.scene)
        update()
      },
      undefined,
      'quiet',
    )
    const apply = button(
      'Apply',
      () => {
        if (!current) return
        dialog.close()
        commit(current)
      },
      'check',
      'primary apply',
    )
    const update = () => {
      compare.textContent = current && !this.preview ? 'Preview' : 'Original'
      apply.disabled = !this.preview
      compare.disabled = !current
      pressed(compare, !!current && !this.preview)
      note.textContent = current
        ? this.preview
          ? (current.note ?? 'Preview · ' + current.title)
          : 'Original · Choose Preview to see ' + current.title
        : 'Tap a tile to try it on the picture. Apply to keep it.'
    }
    const show = (tab: number) => {
      current = undefined
      draw()
      update()
      Array.from(tabs.children).forEach((b, i) => pressed(b as HTMLElement, tab === i))
      grid.replaceChildren()
      grid.scrollTop = 0
      const list = choices(tab)
      grid.className = list[0]?.swatch ? 'palettes' : 'grid chooser'
      let family = ''
      for (const pick of list) {
        if (pick.family && pick.family !== family) {
          family = pick.family
          grid.append(el('h4', 'family', family))
        }
        const tile = button(
          '',
          () => {
            current = pick
            draw(pick.scene)
            for (const b of grid.querySelectorAll('button')) pressed(b, b === tile)
            update()
          },
          undefined,
          pick.swatch ? 'choice' : 'tile',
        )
        tile.disabled = !!pick.disabled
        if (!tile.disabled) tile.append(pick.swatch ?? this.a.thumb(pick.thumbnail ?? pick.scene))
        tile.append(el('span', '', pick.title + (tile.disabled ? ' · full' : '')))
        grid.append(tile)
      }
      if (!list.some((p) => !p.disabled))
        note.textContent = 'No room here. Remove an effect to make space.'
    }
    groups.forEach((g, i) => tabs.append(button(g, () => show(i))))
    show(initial)
    dialog.addEventListener('close', () => draw(), { once: true })
    panel(
      title,
      [
        ...(groups.length ? [tabs] : []),
        grid,
        note,
        box(
          'spread auditionBar',
          button('Cancel', () => dialog.close()),
          compare,
          apply,
        ),
      ],
      'audition',
    )
  }
}
