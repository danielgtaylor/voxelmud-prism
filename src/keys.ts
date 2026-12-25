// Keyboard shortcuts yield to whatever the focused element already does.
const typing =
  'textarea,[contenteditable]:not([contenteditable="false"]),' +
  'input:not([type=range],[type=checkbox],[type=radio],[type=button],[type=color],[type=file])'
const interactive =
  'button,a[href],input,select,textarea,summary,audio,video,canvas[tabindex]:not(#art),' +
  '[contenteditable]:not([contenteditable="false"]),' +
  ':is([role=button],[role=slider],[role=checkbox],[role=switch],[role=tab],[role=menuitem],[role=option])'

// The window and document are valid event targets but have no closest().
const within = (target: EventTarget | null, selector: string) =>
  !!(target as Partial<Element> | null)?.closest?.(selector)

export const isTyping = (target: EventTarget | null) => within(target, typing)
export const isInteractive = (target: EventTarget | null) => within(target, interactive)
