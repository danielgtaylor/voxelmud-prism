// Safari's silent switch mutes Web Audio unless the page asks for playback.
// Best effort: other browsers have no session, and a refused type is harmless.
export type SessionType = 'auto' | 'playback' | 'play-and-record'

export function setAudioSession(type: SessionType) {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (!session) return
  try {
    if (session.type !== type) session.type = type
  } catch {
    // Sound still works under the device's default policy.
  }
}
