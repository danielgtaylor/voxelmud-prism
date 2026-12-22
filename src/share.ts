import { box, el, button, choice, panel, dialog, icon, pressed } from './ui.ts'
import { encode, invitation, type Scene } from './rack.ts'
import { sceneTitle } from './library.ts'
import { shareFile } from './audio.ts'

type Accept = (s: Scene, start: number, concert: boolean) => void
type Thumb = (s: Scene) => HTMLCanvasElement

function summary(s: Scene, thumbnail: Thumb, name = sceneTitle(s)) {
  const n = s.layers.length
  const count = s.master.length + s.layers.reduce((total, l) => total + l.fx.length, 0)
  const text =
    n +
    (n === 1 ? ' layer' : ' layers') +
    ' · ' +
    count +
    (count === 1 ? ' effect' : ' effects') +
    (s.loop ? ' · Gesture' : '')
  return box('sceneSummary', thumbnail(s), box('', el('strong', '', name), el('small', '', text)))
}
export function openCode(accept: Accept, thumbnail: Thumb) {
  const field = el('textarea')
  field.rows = 3
  field.setAttribute('aria-label', 'Scene code or link')
  field.spellcheck = false
  field.autocapitalize = 'off'
  field.placeholder = 'Paste a scene code or link'
  const message = box('sceneCheck')
  message.setAttribute('role', 'status')
  const check = () => {
    const data = invitation(field.value)
    message.replaceChildren(
      data
        ? summary(
            data.scene,
            thumbnail,
            sceneTitle(data.scene) === 'My remix' ? 'Shared remix' : sceneTitle(data.scene),
          )
        : field.value.trim()
          ? 'Check the full code or link. Codes start with m6~.'
          : 'Your current scene stays available in Undo.',
    )
    open.disabled = !data
  }
  const open = button(
    'Open scene',
    () => {
      const result = invitation(field.value)
      if (result) {
        dialog.close()
        accept(result.scene, result.start, result.concert)
      } else check()
    },
    'play',
    'primary',
  )
  field.oninput = check
  check()
  panel('Open a scene', [
    field,
    message,
    box(
      'spread',
      button('Cancel', () => dialog.close()),
      open,
    ),
  ])
  field.focus()
}

// Pack the whole recipe into a fragment. Never include the current query,
// a private filesystem path, credentials or an earlier invitation.
function webPlayer(address: string) {
  try {
    const u = new URL(address)
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      /(^localhost$|\.localhost$|^127\.|^\[::1\]$)/i.test(u.hostname)
    )
      return ''
    return u.origin + u.pathname
  } catch {
    return ''
  }
}
const pageTemplate = document.querySelector<HTMLTemplateElement>('#portable')
let player = webPlayer(location.href) || 'https://prism.voxelmud.com/'
export function share(
  s: Scene,
  start: (time: number) => void,
  existing: number,
  accept: Accept,
  thumbnail: Thumb,
  title: string,
  concert: boolean,
) {
  const code = encode(s) + (concert ? '!f' : '')
  let stamp = existing > Date.now() ? existing : 0
  let asLink = !!player
  const entry = el('textarea')
  entry.readOnly = true
  entry.rows = 1
  entry.wrap = 'off'
  entry.onclick = () => entry.select()
  const note = el('small', 'fine')
  note.setAttribute('role', 'status')
  const payload = () => code + (stamp ? '!' + stamp : '')

  const save = choice(
    'Save playable page',
    'Open on a Mac or PC with WebGPU. Includes the player and both Rift songs.',
    'download',
    async () => {
      try {
        if (shareFile) {
          const done = await shareFile.postMessage(code)
          if (!done) return
        } else {
          if (!pageTemplate) throw Error()
          const shell = pageTemplate.dataset.shell!
          const skeleton = new TextDecoder().decode(Uint8Array.from(atob(shell), (c) => c.charCodeAt(0)))
          const source = skeleton.replace(
            '<!--ENTRY-->',
            () =>
              '<template id="portable" data-shell="' +
              shell +
              '"></template><script id="entry" type="module">' +
              document.getElementById('entry')!.textContent +
              '</script>',
          )
          const html = source.replace('<html lang="en">', '<html lang="en" data-invite="' + code + '">')
          if (source === html) throw Error()
          const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
          const a = el('a')
          a.href = url
          a.download = 'Prism scene.html'
          a.click()
          setTimeout(() => URL.revokeObjectURL(url), 10000)
        }
        note.textContent = 'Page ready. Send it as a file. Friends can also paste your code into Prism.'
      } catch {
        note.textContent = 'Couldn’t save the page. Copy the scene code instead.'
      }
    },
  )
  const copy = button(
    '',
    async () => {
      const text = entry.value
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        if (entry.value !== text || !entry.isConnected) return
        entry.focus()
        entry.select()
        if (!document.execCommand?.('copy')) {
          note.textContent = 'Choose Copy from the selection menu.'
          return
        }
      }
      if (text === entry.value) {
        copy.replaceChildren(icon('check'), 'Copied')
        note.textContent = asLink
          ? 'Link copied. Friends can open it in a browser.'
          : 'Code copied. In Prism, choose Share → Open code or link.'
      }
    },
    'copy',
    'primary',
  )
  const send = button(
    'Send…',
    async () => {
      try {
        await navigator.share(asLink ? { title: 'Prism', url: entry.value } : { text: entry.value })
      } catch (e) {
        if ((e as DOMException).name !== 'AbortError') note.textContent = 'Try copying it instead.'
      }
    },
    'share',
  )
  const tabs = box('switch')
  const link = button(
    'Link',
    () => {
      asLink = true
      refresh()
    },
    'link',
  )
  const raw = button(
    'Code',
    () => {
      asLink = false
      refresh()
    },
    'copy',
  )
  tabs.append(link, raw)
  const when = el('small', 'timing')
  const together = button(
    '',
    () => {
      stamp = stamp ? 0 : Date.now() + 120000
      start(stamp)
      refresh()
    },
    undefined,
    'quiet countdown',
  )
  const extras = el('details', 'shareOptions')
  extras.open = !!stamp
  extras.append(
    el('summary', '', 'Start together' + (shareFile || pageTemplate ? ' or save a playable page' : '')),
    together,
    when,
  )
  if (shareFile || pageTemplate) extras.append(save)
  const setup = box('hostSetup')
  const actions = box('shareButtons', copy, ...(typeof navigator.share === 'function' ? [send] : []))
  const change = button(
    'Change web address',
    () => {
      setup.hidden = false
      setup.querySelector('input')?.focus()
    },
    undefined,
    'changeHost',
  )
  if (!webPlayer(location.href)) {
    const url = el('input', 'name')
    url.type = 'url'
    url.setAttribute('aria-label', 'Hosted Prism player URL')
    url.placeholder = 'https://…'
    url.value = player
    const use = button('Use', () => {
      const value = webPlayer(url.value)
      if (url.value.trim() && !value) {
        url.setCustomValidity('Enter the full HTTPS address of a hosted Prism player.')
        url.reportValidity()
        return
      }
      player = value
      asLink = !!player
      url.value = player
      setup.hidden = true
      refresh()
      copy.focus()
    })
    url.oninput = () => url.setCustomValidity('')
    setup.append(
      el(
        'small',
        '',
        'Links need a copy of Prism on the web. Enter a trusted Prism address for this session, or choose Code to share offline.',
      ),
      box('spread', url, use),
    )
  }
  const refresh = () => {
    const needsAddress = asLink && !player
    setup.hidden = !needsAddress
    change.hidden = !asLink || !player || !setup.childElementCount
    entry.hidden = actions.hidden = note.hidden = needsAddress
    pressed(link, asLink)
    pressed(raw, !asLink)
    entry.value = needsAddress ? '' : (asLink ? player + '#' : '') + payload()
    entry.setAttribute('aria-label', asLink ? 'Scene link' : 'Scene code')
    together.replaceChildren(icon('clock'), stamp ? 'Stop my countdown' : 'Start together in 2 min')
    copy.replaceChildren(icon('copy'), asLink ? 'Copy link' : 'Copy code')
    note.textContent = asLink
      ? entry.value.length > 2000
        ? 'Long link. If a message cuts it short, send the code.'
        : 'Open this link in a browser to play or remix the scene.'
      : 'In Prism, your friend can choose Share → Open code or link.'
    when.textContent = stamp
      ? 'Send a fresh copy. Start your music at ' +
        new Date(stamp).toLocaleTimeString() +
        '. Sent invites keep their time.'
      : 'Get the same song ready, then press play at zero.'
  }
  refresh()
  panel(
    'Share scene',
    [
      summary(s, thumbnail, title),
      el(
        'small',
        '',
        (s.loop ? 'The gesture plays in Make. ' : '') +
          (concert ? 'Suggests First Light for playback. ' : 'Includes settings and tempo. ') +
          'Music and mic audio stay here.',
      ),
      tabs,
      setup,
      entry,
      change,
      actions,
      note,
      button('Open code or link', () => openCode(accept, thumbnail), 'link', 'quiet'),
      extras,
    ],
    'shareSheet',
  )
}
