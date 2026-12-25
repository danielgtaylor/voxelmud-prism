import { dataURL, type SaveBridge } from '../vmkit/web/files.ts'

type MediaHandler = { postMessage: (message: Record<string, unknown>) => Promise<boolean> }
const bridge = (window as { webkit?: { messageHandlers?: { prismExport?: MediaHandler } } })
  .webkit?.messageHandlers?.prismExport

// Bound the transient copies crossing WebKit. No JS-supplied path is used.
export const saveMedia: SaveBridge | undefined = bridge && (async (file, name) => {
  const chunk = 384 * 1024
  const send = (op: string, extra = {}) => bridge.postMessage({ op, ...extra })
  await send('begin', { type: file.type, size: file.size, name })
  try {
    for (let i = 0; i < file.size; i += chunk) {
      const part = await dataURL(file.slice(i, i + chunk))
      await send('chunk', { bytes: part.slice(part.indexOf(',') + 1) })
    }
    return await send('save')
  } catch (e) {
    await send('cancel').catch(() => {})
    throw e
  }
})
