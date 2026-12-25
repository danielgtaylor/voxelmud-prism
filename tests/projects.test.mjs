import test from 'node:test'
import assert from 'node:assert/strict'
import { Library } from '../src/library.ts'
import { project, restoreProject, sameProject } from '../src/project.ts'
import {
  block, blocks, decode, encode, fresh, layer, lfoID, link, oscillator, removeLFO, setMask,
} from '../src/rack.ts'

// In-memory origin shared only by the Library instances in one test.
function storage(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const rows = new Map()
  const store = {
    get length() { return rows.size },
    key: i => [...rows.keys()][i],
    getItem: key => rows.get(key),
    setItem: (key, value) => rows.set(key, value),
    removeItem: key => rows.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  return store
}

function example(byte = 213) {
  const fx = setMask(block(28), 7)
  fx.paint[3] = byte
  fx.routes.at(-4).base = 35
  Object.assign(fx.routes.at(-4), link(lfoID(0), -88, 32, 5, 2))
  fx.routes.at(-4).secondary = link(lfoID(1), 40, 9, 10, 1)
  setMask(fx, 5)
  fx.routes.at(-4).base = 69
  fx.routes.at(-4).secondary = link(lfoID(1), 28)
  return fresh([layer(block(0), [fx])])
}

test('local copies, favorites and drafts distinguish paintings with the same playable code', t => {
  storage(t)
  const library = new Library()
  const a = example()
  const b = example(85)
  assert.equal(encode(a), encode(b))
  assert(!sameProject(project(a), project(b)))
  library.save(a, 'First')
  library.save(b, 'Second')
  library.star(a)
  library.draft(b, 'Second')
  library.branch()
  library.draft(a, undefined, 'Guest title')
  const opened = new Library()
  assert.equal(opened.saved.length, 2)
  assert.equal(opened.drafts.length, 2)
  assert.equal(opened.saved.find(x => x.star).name, 'First')
  assert.equal(opened.drafts.find(x => x.name === 'Guest title').receivedTitle, 'Guest title')
  for (const entry of opened.items) {
    const restored = restoreProject(entry)
    assert.deepEqual(restored, entry.name === 'Second' ? b : a)
    setMask(restored.layers[0].fx[0], 8)
    restored.layers[0].fx[0].paint.fill(0)
    assert.deepEqual(restoreProject(entry), entry.name === 'Second' ? b : a)
  }
  assert.equal(opened.star(b), true)
  assert.equal(opened.star(a), false)
  assert.equal(new Library().saved.find(x => x.star).name, 'Second')
})

test('undo snapshots restore both mask polarities and remap inactive links when removing an LFO', () => {
  const before = project(example())
  const scene = restoreProject(before)
  const fx = scene.layers[0].fx[0]
  removeLFO(scene, 0)
  const after = project(scene)
  assert.deepEqual(restoreProject(before), example())
  const edited = restoreProject(after).layers[0].fx[0]
  assert.equal(edited.routes.at(-4).secondary.band, lfoID(0))
  setMask(edited, 8)
  assert.equal(edited.paint[3], 213)
  assert.equal(edited.routes.at(-4).band, 0)
  assert.deepEqual(edited.routes.at(-4).secondary, link(lfoID(0), 40, 9, 10, 1))
  setMask(edited, 6)
  assert.deepEqual(edited.routes, fx.routes)
  const imported = decode(before.code).layers[0].fx[0]
  assert.equal(imported.routes.at(-4).base, 69)
  setMask(imported, 7)
  assert(!imported.paint.some(Boolean))
  assert.equal(imported.routes.at(-4).band, 0)
})

test('all five mask families on all 24 effects fit locally without enlarging the public payload', () => {
  const effects = Array.from({ length: 24 }, () => block(28))
  const s = fresh(
    Array.from({ length: 4 }, (_, i) => layer(block(0, 15), effects.slice(i * 5, i * 5 + 5))),
    effects.slice(20),
  )
  s.lfos = Array.from({ length: 8 }, (_, i) => oscillator(i))
  s.loop = 'aB'.repeat(96)
  function connect(r) {
    Object.assign(r, link(lfoID(7), 100))
    r.secondary = link(50, -100, 100, 100, 2)
  }
  for (const b of blocks(s)) b.routes.forEach(connect)
  const plain = encode(s)
  for (const [i, b] of effects.entries()) {
    for (const mode of [2, 3, 4, 6, 8]) {
      setMask(b, mode)
      b.routes.forEach(connect)
      if (b.paint) b.paint[95] = i + 1
    }
    setMask(b, 0)
  }
  assert.equal(encode(s), plain)
  assert.deepEqual(restoreProject(project(s)), s)
  effects.forEach(b => setMask(b, 7))
  const entry = project(s)
  assert(entry.code.length < 10240 && entry.code.length + entry.masks.length > 10240)
  assert.deepEqual(restoreProject(entry), s)
  assert.equal(encode(decode(entry.code)), entry.code)
  assert.equal(decode(entry.code + entry.masks), null)
})

test('legacy saves open and invalid mask data falls back to the intact active scene', t => {
  const store = storage(t)
  const { code, masks } = project(example())
  const row = { code, name: 'Legacy', at: 1, star: false }
  store.setItem('prism.m6.save.legacy', JSON.stringify(row))
  store.setItem('prism.m6.draft.bad', JSON.stringify({ ...row, masks: '1.?' }))
  const library = new Library()
  assert(library.damaged)
  assert.equal(library.items.length, 2)
  for (const entry of library.items) assert.deepEqual(restoreProject(entry), decode(code))
  const bytes = Buffer.from(masks.slice(2), 'base64')
  for (const [index, value] of [[0, 0], [0, 30], [1, 5], [1, 8], [98, 101], [99, lfoID(2)]]) {
    const bad = Buffer.from(bytes)
    bad[index] = value
    assert.equal(restoreProject({ code, masks: '1.' + bad.toString('base64') }), null)
  }
  for (const bad of [null, {}, '2.', masks.slice(0, -4), masks.repeat(100)])
    assert.equal(restoreProject({ code, masks: bad }), null)
})

test('failed local writes never evict a recoverable draft', t => {
  const store = storage(t)
  const library = new Library()
  for (let i = 0; i < 24; i++) {
    library.draft(example(i))
    library.branch()
  }
  const before = new Library().drafts
  store.setItem = () => { throw new Error('Storage full') }
  library.draft(example())
  assert(library.memory)
  assert.deepEqual(restoreProject(library.items[0]), example())
  assert.deepEqual(new Library().drafts, before)
})

test('a temporary copy stays marked until that particular write succeeds', t => {
  const store = storage(t)
  const write = store.setItem
  store.setItem = (key, value) => {
    if (key.includes('.save.')) throw Error('Not enough space')
    write(key, value)
  }
  const library = new Library()
  library.save(example(), 'Long project')
  const key = library.saved[0].key
  library.draft(fresh())
  assert(library.memory && library.temporary(key))
  assert.equal(new Library().saved.length, 0)
  store.setItem = write
  library.remove(library.draftKey)
  assert(!library.memory && !library.temporary(key))
  assert.deepEqual(restoreProject(new Library().saved[0]), example())
})

test('returning from an untouched mask keeps the project and favorite identity', t => {
  storage(t)
  const library = new Library()
  const fx = block(28)
  const scene = fresh([layer(block(0), [fx])])
  assert.equal(library.star(scene, 'Guest title'), true)
  assert.equal(new Library().saved[0].name, 'Guest title')
  for (const mask of [5, 7, 4, 8, 0]) setMask(fx, mask)
  assert.equal(fx.otherMasks, undefined)
  assert.equal(library.star(scene), false)
  assert.equal(library.saved.length, 1)
})
