import './capture.css'
import { saveFile, shareFile, type SaveBridge } from '../vmkit/web/files.ts'
import type { Sound } from './audio.ts'
import { FramePacer } from './timing.ts'
import { box, button, dialog, el, panel, pressed } from './ui.ts'

// WebGPU presents the canvas at the end of the animation frame. Copy only
// during the submitting frame, and only while a live preview needs it.
let draw: (() => void) | undefined
export function captureFrame() {
  draw?.()
}

const formats = ['Full', '16:9', '1:1', '9:16']
const seconds = [3, 5, 10, 15, 30, 60, 120]
const limit = 64 * 1024 * 1024
function videoType(audio: boolean) {
  if (!window.MediaRecorder?.isTypeSupported || !HTMLCanvasElement.prototype.captureStream) return
  return [
    'video/mp4;codecs=avc1.42E01F' + (audio ? ',mp4a.40.2' : ''),
    'video/webm;codecs=vp8' + (audio ? ',opus' : ''),
    'video/mp4',
    'video/webm',
  ].find((type) => MediaRecorder.isTypeSupported(type))
}

// On a phone or tablet the share sheet is the way into Photos.
function touchFile(file: Blob, name: string) {
  if (!matchMedia('(pointer: coarse)').matches) return
  try {
    const item = new File([file], name, { type: file.type })
    return navigator.canShare?.({ files: [item] }) ? item : undefined
  } catch {
    return
  }
}

// The recorder owns only its canvas track and the optional file branch.
// Release both at the deadline, even if the final chunk takes longer.
function record(
  canvas: HTMLCanvasElement,
  song: Sound | undefined,
  duration: number,
  signal: AbortSignal,
  update: (elapsed: number) => void,
) {
  let finish = () => {}
  const done = new Promise<{ file: Blob; elapsed: number }>((resolve, reject) => {
    let stream: MediaStream | undefined
    let branch: ReturnType<Sound['recordSong']>
    let recorder: MediaRecorder | undefined
    let deadline = 0, ticker = 0, watchdog = 0
    const chunks: Blob[] = []
    let bytes = 0, elapsed = 0
    const release = () => {
      window.clearTimeout(deadline)
      window.clearInterval(ticker)
      branch?.release()
      branch = undefined
      stream?.getVideoTracks().forEach((t) => t.stop())
    }
    const fail = (reason: string) => {
      reject(new Error(reason))
      window.clearTimeout(watchdog)
      if (recorder) {
        recorder.onstop = recorder.ondataavailable = recorder.onerror = null
        if (recorder.state !== 'inactive') recorder.stop()
      }
      release()
    }
    const failure = song ? 'Couldn’t record with sound. Try a silent video.' : 'Video unavailable. Try a still.'
    try {
      const mimeType = videoType(!!song)
      if (!mimeType) return fail(failure)
      stream = canvas.captureStream(30)
      if (song) {
        branch = song.recordSong()
        if (!branch?.track || branch.track.readyState !== 'live') return fail(failure)
        stream.addTrack(branch.track)
      }
      const active = (recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 }))
      active.ondataavailable = ({ data }) => {
        bytes += data.size
        if (bytes > limit) return fail('Clip exceeds 64 MiB. Try a shorter duration.')
        if (data.size) chunks.push(data)
      }
      active.onerror = () => fail(failure)
      active.onstop = () => {
        window.clearTimeout(watchdog)
        if (!watchdog || !bytes) return fail(failure)
        const type = (chunks[0].type || mimeType).split(';')[0]
        if (type !== 'video/mp4' && type !== 'video/webm') return fail(failure)
        resolve({ file: new Blob(chunks, { type }), elapsed })
      }
      signal.addEventListener('abort', () => fail(signal.reason), { once: true })
      active.start(1000)
      const start = performance.now()
      finish = () => {
        if (active.state === 'inactive') return
        elapsed = (performance.now() - start) / 1000
        active.stop()
        release()
        watchdog = window.setTimeout(() => fail(failure), 10000)
      }
      deadline = window.setTimeout(finish, duration * 1000)
      ticker = window.setInterval(() => update((performance.now() - start) / 1000), 150)
    } catch {
      fail(failure)
    }
  })
  return { done, finish }
}

export function openCapture(
  art: HTMLCanvasElement,
  sound: Sound,
  frozen: boolean,
  back: () => void,
  nativeSave?: SaveBridge,
) {
  const canvas = el('canvas')
  const context = canvas.getContext('2d', { alpha: false })
  const snapshot = frozen ? el('canvas') : undefined
  let snapped = false
  let video = false, aspect = 0
  let lastFrame = 0
  const pacer = new FramePacer()
  const session = new AbortController()
  const { signal } = session
  let take: AbortController | undefined
  let url = ''
  const stage = box('captureStage', canvas)
  const detail = el('small', 'captureDetail')
  const status = el('small', 'fine')
  status.id = 'captureStatus'
  status.setAttribute('role', 'status')
  const actions = box('spread')
  const still = button('Still', () => configure(false))
  const movie = button('Video', () => configure(true))
  movie.id = 'captureVideo'
  movie.disabled = frozen || !videoType(false)
  const modes = box('switch', still, movie)
  const sizes = formats.map((label, i) => button(label, () => {
    aspect = i
    resize()
  }))
  const ratios = box('switch', ...sizes)
  ratios.setAttribute('role', 'group')
  ratios.setAttribute('aria-label', 'Aspect ratio')
  const duration = el('select')
  duration.id = 'captureLength'
  for (const s of seconds) duration.add(new Option(s + ' seconds', String(s)))
  duration.value = '5'
  const lengthLabel = el('label', 'spread', 'Duration')
  lengthLabel.append(duration)
  const include = el('input')
  let offeredSource = sound.sourceSignal
  include.type = 'checkbox'
  include.id = 'captureSound'
  const audio = el('label', 'captureAudio')
  const songTitle = el('span')
  audio.append(include, songTitle)
  const hint = el('small')
  const options = box('captureOptions', lengthLabel, audio, hint)
  const setup = box('captureSetup', ratios, options)
  const progress = el('progress')
  progress.setAttribute('aria-label', 'Recording progress')
  progress.hidden = true
  const root = box('captureBody', modes, stage, detail, setup, progress, status, actions)
  const start = button('Capture still', begin, 'rec', 'primary')
  start.id = 'captureStart'
  const exit = button('Share', () => { dispose(); back() }, 'back')
  const again = button('Retake', () => {
    configure(video)
    ;(video ? movie : still).focus()
  }, 'reset')
  again.id = 'captureAgain'

  function clearPreview() {
    const player = stage.querySelector('video')
    if (player) {
      player.pause()
      if (!offeredSource.aborted) sound.previewSong(false)
      player.removeAttribute('src')
      player.load()
    }
    if (url) URL.revokeObjectURL(url)
    url = ''
    stage.replaceChildren(canvas)
  }
  function dispose() {
    if (signal.aborted) return
    session.abort()
    observer.disconnect()
    take?.abort('Cancelled')
    clearPreview()
    if (draw === frame) draw = undefined
    root.remove()
  }
  // The shared dialog may be replaced without a close event.
  const observer = new MutationObserver(() => {
    if (!dialog.open || !root.isConnected) dispose()
  })
  const interrupt = () => {
    if (video) take?.abort('Recording cancelled when Prism left the foreground.')
    stage.querySelector('video')?.pause()
  }
  // Switching focus to a second window doesn't necessarily hide this one.
  // Only cancel when rendering is suspended or the source goes away.
  window.addEventListener('blur', () => stage.querySelector('video')?.pause(), { signal })
  window.addEventListener('pagehide', interrupt, { signal })
  window.addEventListener('prismStopped', interrupt, { signal })
  window.addEventListener('prismCaptureLost', () => {
    take?.abort('Recording cancelled. The graphics device stopped.')
    start.disabled = true
  }, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt() }, { signal })

  function resize() {
    sizes.forEach((b, i) => pressed(b, aspect === i))
    let w = art.width, h = art.height
    if (aspect === 1) [w, h] = [1280, 720]
    if (aspect === 2) w = h = 960
    if (aspect === 3) [w, h] = [720, 1280]
    if (video && !aspect) {
      // H.264 level 3.1 counts partial 16×16 blocks as full ones.
      let factor = Math.min(1, 1280 / Math.max(w, h), Math.sqrt(921600 / (w * h)))
      do {
        w = Math.max(2, Math.round(art.width * factor / 2) * 2)
        h = Math.max(2, Math.round(art.height * factor / 2) * 2)
        factor *= 0.99
      } while (Math.ceil(w / 16) * Math.ceil(h / 16) > 3600)
    }
    canvas.width = w
    canvas.height = h
    detail.textContent = (aspect ? 'Center crop' : 'Full picture') + ' · ' + w + ' × ' + h
    start.disabled = true
    pacer.reset()
    draw = frame
    if (snapped) frame()
  }
  function frame() {
    const now = performance.now()
    if (!dialog.open || document.hidden || !root.isConnected) return
    if (!pacer.ready(now, 1000 / (take ? 30 : 15))) return
    try {
      if (snapshot && !snapped) {
        snapshot.width = art.width
        snapshot.height = art.height
        snapshot.getContext('2d')!.drawImage(art, 0, 0)
        snapped = true
      }
      const source = snapshot ?? art
      const w = canvas.width, h = canvas.height
      const scale = Math.max(w / source.width, h / source.height)
      const sw = w / scale, sh = h / scale
      context!.drawImage(source, (source.width - sw) / 2, (source.height - sh) / 2, sw, sh, 0, 0, w, h)
      lastFrame = now
      start.disabled = false
      if (snapshot) draw = undefined
    } catch {
      draw = undefined
      start.disabled = true
      status.textContent = 'Couldn’t copy the picture. Close and try again.'
      take?.abort(status.textContent)
    }
  }
  function configure(asVideo: boolean) {
    clearPreview()
    video = asVideo
    modes.hidden = setup.hidden = false
    options.hidden = !video
    progress.hidden = true
    pressed(movie, video)
    pressed(still, !video)
    offeredSource = sound.sourceSignal
    songTitle.textContent = 'Include ' + sound.title
    include.checked = false
    audio.hidden = !sound.canRecordSong || !videoType(true)
    hint.textContent = !audio.hidden
      ? 'Use a song you have permission to include. Video uses the file’s original volume.'
      : sound.active && sound.kind === 'file'
        ? 'Silent video only. This device can’t add a song.'
        : 'Silent video. To include your own music, play a file from Sound → Open a song first.'
    status.textContent = frozen ? 'Picture frozen. Choose Animate before capturing video.'
      : movie.disabled ? 'Video recording is unavailable here. You can save a PNG.'
      : video ? 'Keep Prism visible. Hiding or closing cancels recording.' : ''
    start.textContent = video ? 'Record video' : 'Capture still'
    actions.replaceChildren(exit, start)
    resize()
  }

  async function begin() {
    if (start.disabled || take || document.hidden) return
    const controller = (take = new AbortController())
    const source = sound.sourceSignal
    const cancelSource = () => controller.abort('Recording cancelled because the sound source changed.')
    const withAudio = video && !audio.hidden && include.checked
    const track = withAudio ? sound.title : 'Silent'
    const s = Number(duration.value)
    modes.hidden = setup.hidden = true
    status.textContent = 'Preparing preview…'
    actions.replaceChildren()
    let elapsed = 0
    try {
      let file: Blob
      if (video) {
        if (withAudio && source !== offeredSource) throw Error('Sound changed. Check the new source before recording.')
        source.addEventListener('abort', cancelSource)
        progress.hidden = false
        progress.max = s
        progress.value = 0
        const update = (t: number) => {
          if (performance.now() - lastFrame > 1500) controller.abort('Picture stopped. Please try again.')
          progress.value = t
          const label = 'Recording · ' + Math.max(0, Math.ceil(s - t)) + ' s left · ' + track
          if (status.textContent !== label) status.textContent = label
        }
        const { done, finish } = record(canvas, withAudio ? sound : undefined, s, controller.signal, update)
        pacer.reset()
        update(0)
        const cancel = button('Cancel', () => controller.abort('Recording discarded.'))
        const stop = button('Finish now', finish, 'stop', 'primary')
        actions.replaceChildren(cancel, stop)
        cancel.focus()
        const recording = await done
        file = recording.file
        elapsed = recording.elapsed
      } else {
        draw = undefined
        file = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
          (b) => b ? resolve(b) : reject(Error('Couldn’t make a PNG. Try again.')), 'image/png',
        ))
      }
      if (signal.aborted) return
      if (controller.signal.aborted) throw Error(controller.signal.reason)
      draw = undefined
      progress.hidden = true
      url = URL.createObjectURL(file)
      const preview = el(video ? 'video' : 'img')
      const ext = file.type.split('/')[1]
      // A local project name may be private even if the clip is public.
      const name = 'Prism capture.' + ext
      const shared = nativeSave ? undefined : touchFile(file, name)
      const download = async (from: HTMLButtonElement) => {
        from.disabled = true
        try {
          await saveFile(file, name, nativeSave)
          if (preview.isConnected) status.textContent = nativeSave ? 'Saved on this device.' : 'Download requested.'
        } catch (e) {
          if (preview.isConnected) status.textContent = e instanceof DOMException && e.name === 'AbortError'
            ? 'Save cancelled.' : 'Couldn’t save the file. Try again.'
        } finally {
          from.disabled = false
        }
      }
      const share = async (item: File) => {
        save.disabled = true
        // Never turn a closed share sheet into a download. That button is
        // right beside this one.
        const result = await shareFile(item)
        save.disabled = false
        if (preview.isConnected) status.textContent = {
          done: 'Shared.',
          cancelled: 'Share cancelled.',
          tap: 'Tap Share again, or choose Download.',
          download: 'Couldn’t open sharing. Choose Download instead.',
        }[result]
      }
      const save = button(
        (shared ? 'Share ' : 'Save ') + ext.toUpperCase(),
        () => {
          if (shared) void share(shared)
          else void download(save)
        },
        shared ? 'share' : 'download',
        'primary',
      )
      save.id = 'captureSave'
      const fallback = button('Download', () => { void download(fallback) }, 'download')
      fallback.id = 'captureDownload'
      preview.id = 'capturePreview'
      preview.setAttribute('aria-label', 'Capture preview')
      if (preview instanceof HTMLVideoElement) {
        preview.controls = preview.playsInline = preview.loop = true
        preview.muted = true
        preview.preload = 'auto'
        if (withAudio) {
          const monitor = () => {
            if (!source.aborted && preview.isConnected)
              sound.previewSong(!preview.paused && !preview.muted && preview.volume > 0)
          }
          preview.onplay = preview.onpause = preview.onvolumechange = monitor
        }
        detail.textContent = canvas.width + ' × ' + canvas.height + ' · ' + elapsed.toFixed(1) + ' s · ' + track
      }
      preview.onerror = () => {
        if (preview.isConnected) status.textContent = 'Preview unavailable. Try another capture or save and check the file.'
      }
      preview.src = url
      stage.replaceChildren(preview)
      status.textContent = withAudio ? 'Preview muted. Unmute the video to check its sound.' : 'Ready to save.'
      actions.replaceChildren(again, ...(shared ? [fallback] : []), save)
      save.focus()
    } catch (e) {
      if (!signal.aborted) {
        configure(video)
        status.textContent = e instanceof Error ? e.message : 'Couldn’t capture. Try again.'
        ;(video ? movie : still).focus()
      }
    } finally {
      source.removeEventListener('abort', cancelSource)
      take = undefined
    }
  }
  panel('Capture', [root], 'captureSheet')
  observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
  observer.observe(root.parentElement!, { childList: true })
  configure(false)
  still.focus()
}
