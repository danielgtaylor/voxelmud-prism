import { signals, phrases } from './features.ts'

export const colors = [
  { name: 'Opal', stops: ['4214ae', '506bff', '47f4f0', 'ff77d4', 'ffca83'] },
  { name: 'Bonfire', stops: ['850744', 'ed163b', 'ff5730', 'ffba2d', 'fff3b3'] },
  { name: 'Kelp', stops: ['042f61', '048b7e', '34efa3', 'ceff62', 'ffffc3'] },
  { name: 'Sorbet', stops: ['5220cb', 'a950fc', 'ff5ca3', 'ff986e', 'fff2ca'] },
  { name: 'Polar', stops: ['122376', '1979ed', '36dcff', '89f9eb', 'fffafa'] },
  { name: 'Lava lamp', stops: ['3c1b91', '9138fa', 'ff2f82', 'ff623a', 'ffdf36'] },
  { name: 'Voltage', stops: ['192d50', '1851e7', '10d3d4', 'caff3f', 'fffaae'] },
  { name: 'Moonlight', stops: ['262438', '545576', 'aaa6d3', 'e5daf5', 'fff8f5'] },
  { name: 'Oasis', stops: ['12233b', '007a9a', '25f5d4', 'fac674', 'ff7454'] },
  { name: 'Blackberry', stops: ['29175d', '6b21c5', 'd8339e', 'fa5777', 'ffcced'] },
]
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
export type Link = { band: number; depth: number; release: number; attack: number; curve: number }
export type Route = Link & { base: number; secondary: Link }
export function link(band = 0, depth = 35, release = 22, attack = 4, curve = 0): Link {
  return { band, depth, release, attack, curve }
}

export const MAX_LAYERS = 4,
  MAX_FX = 24,
  MAX_HISTORY = 4,
  MAX_LFO = 8
export const BOUNCE = 32
export const PARTS = [33, 34, 35, 36, 45] as const
export const ATTACKS = [37, 38, 39, 40, 46] as const
export const TONES = [41, 42, 43, 44, 47] as const
export const sources = [
  ...signals,
  ...Array.from({ length: MAX_LFO }, (_, i) => 'LFO ' + (i + 1)),
  'Touch X',
  'Touch Y',
  'Touch',
  'Tempo',
  'Bounce',
  'Vocals',
  'Drums',
  'Bass part',
  'Guitar',
  'Vocal start',
  'Drum hit',
  'Bass hit',
  'Guitar pick',
  'Vocal height',
  'Drum shine',
  'Bass height',
  'Guitar shine',
  'Synth',
  'Synth hit',
  'Synth shine',
  ...phrases,
]
export const DRIVE = 48,
  BUILD = 49,
  RETURN = 50
export const isPart = (id: number) => id >= PARTS[0] && id < DRIVE
export const isAudio = (id: number) => (id > 0 && id < 20) || (id >= BOUNCE && id < sources.length)
export const isAccent = (id: number) =>
  (id >= 5 && id <= 9) || id === BOUNCE || id === RETURN || ATTACKS.some((value) => value === id)
export const lfoID = (i: number) => 20 + i
export const oscIndex = (id: number) => (id >= 20 && id < 20 + MAX_LFO ? id - 20 : -1)

export const waveNames = ['Sine', 'Triangle', 'Saw', 'Square', 'Random', 'Stepper']
export const rates = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256]
export const freeRates = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 30, 45, 60, 90, 120]
export const blends = [
  'Screen',
  'Add',
  'Cutout',
  'Normal',
  'Multiply',
  'Difference',
  'Mask',
  'Lighten',
  'Refract',
]
export const feeds = [
  'Waveform',
  'Spectrum',
  'Left',
  'Right',
  'Vocals · spectrum',
  'Drums · spectrum',
  'Bass · spectrum',
  'Guitar · spectrum',
  'Vocals · wave',
  'Drums · wave',
  'Bass · wave',
  'Guitar · wave',
  'Synth · spectrum',
  'Synth · wave',
]
// Saved signal and drawing ids are independent of model output order.
export const partSources = [...PARTS, ...ATTACKS, ...TONES]
export const partIndex = (id: number) => partSources.findIndex((source) => source === id) % PARTS.length
const spectrumIds = [4, 5, 6, 7, 12],
  waveIds = [8, 9, 10, 11, 13]
export const waveFeed = (feed: number) => waveIds.includes(feed)
export const drawingPart = (feed: number) =>
  waveFeed(feed) ? waveIds.indexOf(feed) : spectrumIds.indexOf(feed)
export const partFeed = (part: number, wave: boolean) => (wave ? waveIds : spectrumIds)[part]
export const hitSources = [BOUNCE, 5, 6, 7, 8, 9, ...ATTACKS, RETURN]
export const hitCounts = [1, 2, 4, 8]
export type LFO = {
  trigger: number
  every: number
  threshold: number
  on: boolean
  shape: number
  free: boolean
  rate: number
  depth: number
  phase: number
  smooth: number
  steps: number[]
  seed: number
}
export function oscillator(i: number): LFO {
  return {
    on: true,
    trigger: 0,
    every: 1,
    threshold: 50,
    shape: i % 3,
    free: false,
    rate: 5 + (i % 4),
    depth: 75,
    phase: 0,
    smooth: 6,
    seed: 1 + i,
    steps: [100, -50, 25, -80, 65, -15, 45, -65],
  }
}

function spec(name: string, group: string, labels: string, defaults: number[], variants: string[] = []) {
  return { name, group, labels: labels.split('|'), defaults, variants }
}
const basic = 'Size|Speed|Detail|Bend|Drift|Hue|Opacity|X|Y|Angle'
const fronts = ['Circle', 'Horizontal', 'Vertical', 'Square', 'Pentagon', 'Star', 'Triangle', 'Hexagon']
const base = [50, 45, 54, 40, 45, 0, 100, 50, 50, 50]
export const FLIGHT = 39
// Keep the scenery numbers in shared codes stable when pruning the menu.
const flightCodes = [0, 1, 3, 5]
// Keep the shape and path links intact, but suspend them during fixed flight.
export const fixedCubeControl = (b: Block, i: number) =>
  b.id === FLIGHT && b.motion === 1 && ((i >= 2 && i <= 4) || (i >= 9 && i <= 12))
const flightModes = [
  ['Cubes', 'Block size|Windows|Gaps', 70, 68, 29],
  ['Clouds', 'Density|Turbulence|Clearing', 56, 60, 47],
  ['Basalt', 'Height|Facets|Valley', 48, 60, 41],
  ['Veils', 'Silk|Folds|Clearing', 51, 60, 48],
] as const
const flights = flightModes.map(([name, shape, x, y, z]) =>
  spec(
    name,
    'Source',
    'Zoom|Speed|' + shape + '|Hue|Opacity|X|Y|Angle|Turns|Bank|Climb|Sound|Light|Haze',
    [50, 38, x, y, z, 0, 100, 50, 50, 50, 60, 42, 55, 75, 47, 50],
  ),
)
export const catalog = [
  spec('Field', 'Source', basic, base, [
    'Plasma',
    'Marble',
    'Ink',
    'Aurora',
    'Mist',
    'Geode',
    'Globe',
    'Pendulum',
    'Torus',
    'Galaxy',
    'Skyline',
    'Ridgelines',
    'Tracks',
    'Mosaic',
    'Arc',
    'Watercolor',
  ]),
  spec('Geometry', 'Source', basic, base, [
    'Grid',
    'Stars',
    'Prism',
    'Jelly',
    'Orbits',
    'Shards',
    'Lanterns',
    'Petals',
    'Sparks',
    'Weave',
    'Streamers',
    'Fountain',
    'Fireworks',
    'Riptide',
    'Cyclone',
    'Pinballs',
  ]),
  spec(
    'Wave',
    'Source',
    'Size|Speed|Width|Gain|Repeat|Hue|Opacity|X|Y|Angle|Range|Smooth',
    [...base.slice(0, 4), 0, ...base.slice(5), 100, 15],
    [
      'Line',
      'Circle',
      'Ribbon',
      'Dots',
      'Bars',
      'Fill',
      'Spiral',
      'Scope XY',
      'Silk',
      'Halo',
      'Knot',
      'Comet',
      'Sway',
      'Terrain',
      'Glyph rain',
      'Type wave',
    ],
  ),
  spec('Transform', 'Space', 'Zoom|Angle|X|Y', [62, 55, 50, 50]),
  spec('Swirl', 'Warp', 'Twist|Radius|Spin|Center X|Center Y', [73, 50, 52, 50, 50]),
  spec('Kaleidoscope', 'Space', 'Folds|Angle|Spin|Center X|Center Y', [35, 50, 54, 50, 50]),
  spec('Tile', 'Space', 'Columns|Rows|Offset', [28, 25, 5], ['Reflect', 'Repeat']),
  spec(
    'Tunnel',
    'Space',
    'Depth|Speed|Twist|Center X|Center Y|Wraps|Bend|Wander|Roll',
    [44, 42, 55, 50, 50, 18, 16, 0, 50],
    ['Tube', 'Coil', 'Hall', 'Dive', 'Bends', 'Vault'],
  ),
  spec(
    'Ripple',
    'Warp',
    'Amount|Waves|Speed|Center X|Center Y|Decay|Start size|Angle',
    [42, 34, 55, 50, 50, 0, 0, 50],
    fronts,
  ),
  spec('Liquid', 'Warp', 'Amount|Scale|Speed', [45, 36, 46]),
  spec('Lens', 'Warp', 'Bulge|Radius|Center X|Center Y', [74, 48, 50, 50]),
  spec('Displace', 'Warp', 'Amount|Scale|Angle|Smooth', [30, 16, 50, 20], ['Waveform', 'Spectrum']),
  spec(
    'Feedback',
    'Time',
    'Decay|Zoom|Spin|Curl|Feed|Pan X|Pan Y|Grow|Scale',
    [76, 67, 58, 12, 65, 50, 50, 0, 40],
    ['Lighten', 'Mix', 'Add', 'Flow'],
  ),
  spec('Color', 'Color', 'Hue|Saturation|Light|Cycle', [18, 55, 50, 50]),
  spec('Posterize', 'Color', 'Levels|Mix', [20, 70]),
  spec('Invert', 'Color', 'Mix', [82]),
  spec('Bloom', 'Light', 'Amount|Radius|Threshold', [47, 43, 15]),
  spec('RGB split', 'Light', 'Amount|Angle|Radial', [33, 56, 53]),
  spec('Blur', 'Light', 'Radius|Mix', [42, 66]),
  spec('Vignette', 'Light', 'Amount|Radius', [56, 50]),
  spec('Mirror', 'Space', 'Angle|Offset', [50, 50], ['Left', 'Right', 'Both']),
  spec('Pixelate', 'Color', 'Block size|Mix', [22, 90]),
  spec('Rays', 'Light', 'Amount|Reach|Center X|Center Y', [50, 43, 50, 50]),
  spec('Threshold', 'Color', 'Cutoff|Softness|Mix', [33, 28, 90]),
  spec('Palette', 'Color', 'Offset|Contrast|Mix', [0, 50, 87]),
  spec('Smear', 'Light', 'Length|Angle|Mix', [42, 50, 65]),
  spec('Vortex', 'Warp', 'Amount|Speed|Scale', [45, 27, 50]),
  spec('Contour', 'Color', 'Width|Strength|Mix', [32, 55, 89]),
  spec(
    'Shockwave',
    'Warp',
    'Trigger|Push|Speed|Width|Shine|Center X|Center Y|Decay|Start size|Angle',
    [0, 65, 54, 44, 50, 50, 50, 50, 0, 50],
    fronts,
  ),
  spec('Relief', 'Light', 'Depth|Scale|Angle|Mix', [58, 37, 62, 74]),
  spec('Scan', 'Time', 'Speed|Slice|Bend|Drift|Live', [38, 50, 12, 50, 35], ['Rows', 'Columns', 'Rings']),
  spec(
    'Refraction',
    'Warp',
    'Bend|Scale|Angle|Spread|Mix',
    [44, 45, 50, 34, 84],
    ['Glass', 'Current', 'Prism'],
  ),
  spec(
    'Echo',
    'Space',
    'Zoom|Angle|Spin|Mirror|Center X|Center Y|Mix',
    [67, 54, 51, 80, 50, 50, 62],
    ['Screen', 'Difference', 'Lighten', 'Mix'],
  ),
  spec(
    'Edge light',
    'Light',
    'Gain|Width|Tint|Mix|Coarse',
    [55, 36, 42, 75, 31],
    ['Neon', 'Halo', 'Etch'],
  ),
  spec(
    'Infinity',
    'Space',
    'Scale|Speed|Turn|Spiral|Center X|Center Y|Depth|Mix',
    [52, 62, 54, 20, 50, 50, 68, 95],
    ['Round', 'Square', 'Diamond'],
  ),
  spec(
    'Glaze',
    'Light',
    'Depth|Softness|Light|Tint|Gloss|Mix',
    [57, 53, 45, 31, 56, 85],
    ['Pearl', 'Foil', 'Glass'],
  ),
  spec(
    'Culture',
    'Time',
    'Seed|Speed|Twist|Hue|Glow|Mix',
    [55, 68, 28, 24, 54, 82],
    ['Coral', 'Spots', 'Maze'],
  ),
  spec(
    'Print',
    'Color',
    'Spacing|Angle|Darkness|Paper|Mix',
    [34, 57, 56, 94, 86],
    ['Dots', 'Lines', 'Crosshatch'],
  ),
  spec(
    'Water',
    'Time',
    'Splash|Speed|Damping|Bend|Shine|Mix|X|Y|Width|Wake',
    [0, 71, 30, 64, 64, 86, 50, 50, 43, 47],
    ['Clear', 'Silver', 'Oil'],
  ),
  spec(
    'Flight',
    'Source',
    '',
    [],
    flightModes.map(([name]) => name),
  ),
]
export const sourceIDs = catalog.flatMap((d, id) => (d.group === 'Source' ? [id] : []))
export const isSource = (id: number) => catalog[id]?.group === 'Source'
export const isHueControl = (id: number, index: number) =>
  (isSource(id) && index === 5) || ((id === 13 || id === 24) && index === 0)
export const hasHistory = (b: Block) => b.id === 12 || b.id === 30 || b.id === 36 || b.id === 38
export const isInk = (b: Pick<Block, 'id' | 'mode'>) => b.id === 0 && b.mode === 2
export const isWatercolor = (b: Pick<Block, 'id' | 'mode'>) => b.id === 0 && b.mode === 15
const watercolorSpec = spec(
  'Watercolor',
  'Source',
  'Size|Speed|Paint|Water|Tilt X|Hue|Opacity|X|Y|Angle|Drying|Fresh paper|Tilt Y|Drip|Vibration|Spray|Vocals|Drums|Bass|Guitar|Synth',
  [50, 43, 0, 24, 50, 0, 100, 50, 50, 50, 42, 35, 64, 57, 0, 61, 0, 0, 0, 0, 0],
)
// Five wells in palette order. Their levels and attacks are ordinary
// links so any other input can play a brush in their place.
export const paintWells = 16
export function linkBrushes(b: Block) {
  for (let i = 0; i < PARTS.length; i++) {
    route(b, paintWells + i, PARTS[i], i === 1 ? 31 : 54, 4, 1)
    route(b, paintWells + i, ATTACKS[i], i === 1 ? 86 : 49, 2, 0)
    b.routes[paintWells + i].secondary.curve = 2
  }
  return b
}
const inkSpec = spec('Ink', 'Source', basic + '|Fill|Stir', [...base, 64, 20])
export const isPath = (b: Pick<Block, 'id' | 'mode'>) => b.id === 2 && b.mode >= 10 && b.mode <= 12
export const isTerrain = (b: Pick<Block, 'id' | 'mode'>) => b.id === 2 && b.mode === 13
export const isType = (b: Pick<Block, 'id' | 'mode'>) => b.id === 2 && b.mode >= 14
export const isCloud = (b: Pick<Block, 'id' | 'mode'>) => b.id === 0 && b.mode >= 6 && b.mode < 10
export const isLandscape = (b: Pick<Block, 'id' | 'mode'>) => b.id === 0 && b.mode >= 10 && b.mode < 15
// Large canvases draw Aurora and Mist small and enlarge them. Mist is smooth, and
// Aurora fades the outlines of its hills over two pixels, so neither shows stairs.
export const isSoft = (b: Pick<Block, 'id' | 'mode'>) => b.id === 0 && (b.mode === 3 || b.mode === 4)
const landscapes = [
  spec(
    'Skyline',
    'Source',
    'Size|Speed|Height|Streets|Heading|Hue|Opacity|X|Y|Angle|Sound|Windows',
    [50, 32, 45, 29, 61, 0, 100, 50, 50, 50, 74, 42],
  ),
  spec(
    'Ridgelines',
    'Source',
    'Size|Speed|Sun|Peaks|Parallax|Hue|Opacity|X|Y|Angle|Sound|Horizon',
    [50, 34, 46, 45, 55, 0, 100, 50, 50, 50, 72, 50],
  ),
  spec(
    'Tracks',
    'Source',
    'Size|Speed|Width|Switch|Travel|Hue|Opacity|X|Y|Angle|Sound|Beads',
    [50, 43, 48, 38, 55, 0, 100, 50, 50, 50, 57, 44],
  ),
  spec(
    'Mosaic',
    'Source',
    'Size|Speed|Seams|Light|Drift|Hue|Opacity|X|Y|Angle|Sound|Bevel',
    [50, 38, 38, 45, 49, 0, 100, 50, 50, 50, 70, 52],
  ),
  spec(
    'Arc',
    'Source',
    'Size|Speed|Voltage|Gap|Swing|Hue|Opacity|X|Y|Angle|Sound|Forks',
    [50, 47, 47, 54, 55, 0, 100, 50, 50, 50, 72, 48],
  ),
]
const cloudSpec = spec(
  'Point field',
  'Source',
  'Size|Speed|Density|Tilt|Twist|Hue|Opacity|X|Y|Angle|Sound|Bead size',
  [54, 32, 44, 61, 42, 0, 100, 50, 50, 50, 67, 48],
)
const terrainSpec = spec(
  'Terrain',
  'Source',
  'Size|Speed|Wire|Height|Crossbars|Hue|Opacity|X|Horizon|Bank|Range|Smooth',
  [51, 49, 34, 58, 64, 0, 100, 50, 39, 50, 90, 48],
)
const typeSpec = spec(
  'Type',
  'Source',
  'Size|Speed|Trail|Gain|Value|Hue|Opacity|X|Y|Angle|Alphabet|Smooth',
  [50, 42, 56, 68, 0, 0, 100, 50, 50, 50, 100, 38],
)
export const isBrush = (b: Pick<Block, 'id' | 'mode'>) => b.id === 1 && b.mode >= 6 && b.mode < 12
export const isThread = (b: Pick<Block, 'id' | 'mode'>) => b.id === 1 && b.mode >= 9 && b.mode < 12
export const isParticle = (b: Pick<Block, 'id' | 'mode'>) => b.id === 1 && b.mode >= 12
const particleSpec = spec(
  'Particles',
  'Source',
  'Size|Speed|Stream|Life|Curl|Hue|Opacity|X|Y|Angle|Burst|Gravity',
  [52, 48, 34, 47, 42, 0, 100, 50, 50, 50, 72, 55],
)
const threadSpec = spec(
  'Threads',
  'Source',
  'Size|Speed|Count|Width|Twist|Hue|Opacity|X|Y|Angle|Sound|Spread',
  [49, 32, 44, 32, 42, 0, 100, 50, 50, 50, 72, 48],
)
const pathSpec = spec(
  'Path',
  'Source',
  'Size|Push|Width|Sound|Bend|Hue|Opacity|X|Y|Angle|Travel|Smooth',
  [50, 0, 16, 12, 50, 0, 100, 50, 50, 50, 50, 22],
)
const brushSpec = spec(
  'Brush',
  'Source',
  'Size|Speed|Count|Spread|Drift|Hue|Opacity|X|Y|Angle|Sound|Scatter',
  [48, 23, 49, 62, 44, 0, 100, 50, 50, 50, 78, 43],
)
// Keep the same rack slots when changing drawings, but label what they do.
const fabric = ['Silk', 'Halo'].map((title, i) =>
  spec(
    title,
    'Source',
    'Size|Speed|' +
      (i ? 'Spokes|Bend|Twirl' : 'Threads|Fold|Drift') +
      '|Hue|Opacity|X|Y|Angle|Range|Smooth',
    catalog[2].defaults,
  ),
)
const settings = (b: Pick<Block, 'id' | 'mode'>) =>
  b.id === 2 && (b.mode === 8 || b.mode === 9)
    ? fabric[b.mode - 8]
    : isWatercolor(b)
      ? watercolorSpec
      : isLandscape(b)
        ? landscapes[b.mode - 10]
        : isCloud(b)
          ? cloudSpec
          : isParticle(b)
            ? particleSpec
            : isPath(b)
              ? pathSpec
              : isThread(b)
                ? threadSpec
                : isBrush(b)
                  ? brushSpec
                  : isInk(b)
                    ? inkSpec
                    : isTerrain(b)
                      ? terrainSpec
                      : isType(b)
                        ? typeSpec
                        : catalog[b.id]
export const maskNames = [
  'Everywhere',
  'Highlights',
  'Shadows',
  'Midtones',
  'Edges',
  'Inside circle',
  'Outside circle',
  'Paint',
  'Outside paint',
]
export const paintBytes = 96
export function controls(b: Pick<Block, 'id' | 'mode' | 'mask'> & { feed?: number }) {
  if (b.id === 2 && b.mode === 7 && b.feed !== 2 && b.feed !== 3) {
    const spec = catalog[2]
    return { ...spec, labels: [...spec.labels.slice(0, -1), 'Delay'] }
  }
  const spec = b.id === FLIGHT ? flights[b.mode] : settings(b)
  if (!b.mask) return spec
  const move = b.mask >= 5
  return {
    ...spec,
    labels: [
      ...spec.labels,
      b.mask >= 7 ? 'Brush zoom' : move ? 'Radius' : b.mask === 3 ? 'Tone' : 'Threshold',
      'Feather',
      ...(move ? ['Mask X', 'Mask Y'] : []),
    ],
    defaults: [...spec.defaults, b.mask === 4 ? 15 : move ? 50 : 38, 28, ...(move ? [50, 50] : [])],
  }
}
// Opposite polarities use the same drawing/shape. Unrelated controls must
// never inherit a link just because they occupy the same shader slot.
export function maskFamily(mode: number) {
  return mode === 2 || mode === 6 || mode === 8 ? mode - 1 : mode
}
export function setMask(b: Block, mode: number) {
  const start = catalog[b.id].labels.length
  const old = maskFamily(b.mask ?? 0)
  const next = maskFamily(mode)
  if (old && old !== next) {
    const defaults = controls(b).defaults
    const routes = b.routes.splice(start)
    // Visiting an untouched mask should not detach a scene from Favorites.
    if (b.paint?.some(Boolean) || routes.some((r, i) =>
      r.base !== defaults[start + i] || r.band || r.secondary.band)) {
      const saved = (b.otherMasks ??= {})
      saved[old] = { routes, paint: b.paint }
    }
    delete b.paint
  }
  if (mode) b.mask = mode
  else delete b.mask
  if (!mode || old === next) return b
  const bank = b.otherMasks
  if (bank?.[next]) {
    const saved = bank[next]
    b.routes.push(...saved.routes)
    if (saved.paint) b.paint = saved.paint
    delete bank[next]
    if (!Object.keys(bank).length) delete b.otherMasks
    return b
  }
  if (mode >= 7) b.paint ??= Array(paintBytes).fill(0)
  const ds = controls(b).defaults
  for (let j = b.routes.length; j < ds.length; j++)
    b.routes.push({ base: ds[j], ...link(), secondary: link() })
  return b
}
export type Block = {
  mask?: number
  paint?: number[]
  // Local projects and undo only. Never render or share an inactive mask.
  otherMasks?: Record<number, { routes: Route[]; paint?: number[] }>
  trigger: number
  motion: number
  id: number
  mode: number
  feed: number
  on: boolean
  lock: boolean
  routes: Route[]
}
export type Layer = { source: Block; blend: number; fx: Block[] }
export type Scene = {
  layers: Layer[]
  master: Block[]
  palette: number
  custom: string[]
  seed: number
  loop: string
  autoTempo: boolean
  bpm: number
  lfos: LFO[]
}
export function block(id: number, mode = 0, values: number[] = []): Block {
  return {
    id,
    mode,
    feed: 0,
    motion: isPath({ id, mode }) ? 1 : 0,
    trigger: isPath({ id, mode }) || isParticle({ id, mode }) ? BOUNCE : 0,
    on: true,
    lock: false,
    routes: controls({ id, mode }).defaults.map((v, i) => ({
      base: values[i] ?? v,
      ...link(),
      secondary: link(),
    })),
  }
}
export const layer = (source: Block, fx: Block[] = [], blend = 0): Layer => ({ source, fx, blend })
export const fresh = (
  layers = [layer(block(0))],
  master: Block[] = [],
  palette = 0,
  seed = 1,
): Scene => ({
  layers,
  master,
  palette,
  seed,
  autoTempo: true,
  bpm: 122,
  custom: [],
  loop: '',
  lfos: [oscillator(0), oscillator(1)],
})
export function blocks(s: Scene) {
  return [...s.layers.flatMap((l) => [l.source, ...l.fx]), ...s.master]
}
// Every shader pass, named after its fragment or compute entry point. The
// slowest to build come first.
export const passes = [
  'generate',
  'advect',
  'passage',
  'land',
  'effect',
  'finishFlight',
  'fiber',
  'bead',
  'building',
  'xyTrace',
  'stamp',
  'cloudPass',
  'spark',
  'grow',
  'composite',
  'reduce',
  'blur',
  'present',
  'enlarge',
  'flightSky',
] as const
export type Pass = (typeof passes)[number]
// One pass draws each source. Flight takes two of its own.
export function sourcePass(b: Block): Pass {
  if (isParticle(b)) return 'spark'
  if (b.id === 0 && b.mode === 10) return 'building'
  if (isCloud(b)) return 'bead'
  if (isThread(b)) return 'fiber'
  if (isTerrain(b)) return 'land'
  if (isBrush(b)) return 'stamp'
  if (b.id === 2 && (b.mode === 7 || isPath(b))) return 'xyTrace'
  return 'generate'
}
export const isVolume = (b: Block) => b.id === FLIGHT && (b.mode === 1 || b.mode === 3)
export const effectPass = (b: Block): Pass => (b.id === 7 && b.mode >= 4 ? 'passage' : 'effect')
export const usesBlur = (b: Block) => b.id === 16 || b.id === 18 || b.id === 33 || b.id === 35
// Effects with the same key share a pipeline of their own. Sources get one for
// each mode.
export const specialKey = (id: number, mode: number) => id * 32 + (isSource(id) ? mode : 0)
// Every pass this scene may need, whatever its links and the window size do.
export function scenePasses(s: Scene) {
  const all = new Set<Pass>(['composite', 'present'])
  const add = (...names: Pass[]) => names.forEach((n) => all.add(n))
  const addEffects = (fx: Block[]) => {
    for (const b of fx) {
      if (!b.on) continue
      add(effectPass(b))
      if (b.id === 36 || b.id === 38) add('reduce', 'grow')
      if (usesBlur(b)) add('reduce', 'blur')
    }
  }
  for (const { source, fx } of s.layers) {
    if (!source.on) continue
    if (isVolume(source)) add('cloudPass', 'enlarge')
    else if (source.id === FLIGHT) add('flightSky', 'finishFlight')
    else add(sourcePass(source))
    if (isSoft(source)) add('enlarge')
    if (isInk(source) || isWatercolor(source)) add('advect')
    addEffects(fx)
  }
  addEffects(s.master)
  return all
}
export function fits(s: Scene, add: Block[]) {
  const all = blocks(s).concat(add)
  return (
    all.filter((b) => !isSource(b.id)).length <= MAX_FX && all.filter(hasHistory).length <= MAX_HISTORY
  )
}
export function name(b: Block) {
  const d = catalog[b.id]
  return isSource(b.id) ? d.variants[b.mode] : d.name
}
// Attacks already have decay in the audio analyzer. Long returns here
// flatten consecutive notes into a nearly constant offset.
export function newLink(band: number, depth: number) {
  return isAccent(band) ? link(band, depth, 3, 1) : link(band, depth, isAudio(band) ? 10 : 22)
}
export function route(
  b: Block,
  index: number,
  band: number,
  depth: number,
  release?: number,
  attack?: number,
) {
  const r = b.routes[index]
  const l = newLink(band, depth)
  if (release !== undefined) l.release = release
  if (attack !== undefined) l.attack = attack
  Object.assign(r.band ? r.secondary : r, l)
  return b
}
const hasPivot = (id: number) => id === 4 || id === 5
// Keep the values when switching variants. A circular wave has no
// orientation and a stepped pen ignores Push when there is a trigger.
export function hiddenControl(b: Block, i: number) {
  if (isPath(b) && b.motion === 2 && b.trigger && i === 1) return true
  return !b.mode && ((b.id === 8 && i === 7) || (b.id === 28 && i === 9))
}
// One numeric format for local drafts, portable pages and shared links.
export function encode(s: Scene) {
  const data = [+s.autoTempo, s.bpm, s.palette, s.seed, s.custom.length]
  for (const c of s.custom) for (let i = 0; i < 6; i += 2) data.push(parseInt(c.slice(i, i + 2), 16))
  data.push(s.lfos.length)
  for (const l of s.lfos) {
    data.push(
      l.shape + (l.on ? 8 : 0) + (l.free ? 16 : 0),
      l.rate,
      l.depth,
      l.phase,
      l.smooth,
      l.seed,
      ...l.steps.map((x) => x + 100),
    )
    data.push(l.trigger, l.every, l.threshold)
  }
  function write(b: Block) {
    // Bit 7 extends Wave inputs, the Watercolor controls or a block ID.
    // Swirl and Kaleidoscope use variant 1 to carry an off-center pivot.
    // Omit an untouched pivot so existing drafts and links stay identical.
    const pivot =
      hasPivot(b.id) && b.routes.slice(3, 5).some((r) => r.base !== 50 || r.band || r.secondary.band)
    const extra = b.id === 2 && b.feed >= 4
    const wells =
      isWatercolor(b) &&
      b.routes.some(
        (r, i) => i >= 12 && (r.band || r.secondary.band || r.base !== watercolorSpec.defaults[i]),
      )
    data.push(
      (b.id % 32) + (b.on ? 32 : 0) + (b.lock ? 64 : 0) + (extra || wells || b.id >= 32 ? 128 : 0),
      (b.id === FLIGHT ? flightCodes[b.mode] : pivot ? 1 : b.mode) +
        (b.mask ? 192 : 16 * (extra ? 0 : b.feed) + 64 * b.motion),
    )
    // The fourth clock tag (192) is free on effects. Unmasked blocks
    // keep their original byte layout, including saved animation clocks.
    if (extra) data.push(b.feed)
    if (isPath(b) || isParticle(b)) data.push(b.trigger)
    if (b.mask) data.push(b.mask, ...(b.paint ?? []))
    const count = isWatercolor(b) && !wells ? 12 : b.routes.length
    for (let i = 0; i < count; i++) {
      if (hasPivot(b.id) && !pivot && (i === 3 || i === 4)) continue
      const r = b.routes[i]
      data.push(r.base + (r.band || r.secondary.band ? 128 : 0))
      if (r.band || r.secondary.band)
        for (const t of [r, r.secondary]) {
          data.push(t.band)
          if (t.band) data.push(t.depth + 100, t.release, t.attack, t.curve)
        }
    }
  }
  function stack(fx: Block[]) {
    data.push(fx.length)
    fx.forEach(write)
  }
  data.push(s.layers.length)
  for (const l of s.layers) {
    data.push(l.blend)
    write(l.source)
    stack(l.fx)
  }
  stack(s.master)
  return (
    'm6~' +
    btoa(String.fromCharCode(...data))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '') +
    '~' +
    s.loop +
    'Z'
  )
}
export function decode(code: string): Scene | null {
  if (typeof code !== 'string' || code.length > 10240) return null
  const m = /^m6~([a-zA-Z0-9_-]+)~((?:(?:\.\.|[a-zA-Z0-9_-]{2}){96})?)Z$/.exec(code)
  if (!m) return null
  try {
    const data = atob(m[1].replaceAll('-', '+').replaceAll('_', '/'))
    let k = 0
    function take(max = 100, min = 0) {
      const v = data.charCodeAt(k++)
      if (!(v >= min && v <= max)) throw Error('Invalid field')
      return v
    }
    const s = fresh([])
    s.loop = m[2]
    s.autoTempo = !!take(1)
    s.bpm = take(220, 40)
    s.palette = take(colors.length - 1)
    s.seed = take(99)
    const n = take(5)
    if (n !== 0 && n !== 5) return null
    for (let i = 0; i < n; i++)
      s.custom.push(
        [take(255), take(255), take(255)].map((x) => x.toString(16).padStart(2, '0')).join(''),
      )
    s.lfos = Array.from({ length: take(MAX_LFO, 1) }, () => {
      const tag = take(29),
        shape = tag % 8,
        free = !!(tag & 16)
      return {
        on: !!(tag & 8),
        shape,
        free,
        rate: take((free ? freeRates : rates).length - 1),
        depth: take(),
        phase: take(),
        smooth: take(),
        seed: take(99),
        steps: Array.from({ length: 8 }, () => take(200) - 100),
        trigger: take(RETURN),
        every: take(8, 1),
        threshold: take(90, 10),
      }
    })
    if (
      s.lfos.some(
        (l) =>
          l.shape >= waveNames.length ||
          !hitCounts.includes(l.every) ||
          (l.trigger !== 0 && (!hitSources.includes(l.trigger) || l.shape < 4 || l.free)),
      )
    )
      return null
    function readLink(): Link {
      const b = take(sources.length - 1)
      if (oscIndex(b) >= s.lfos.length) throw Error('Missing LFO')
      return b ? link(b, take(200) - 100, take(), take(), take(2)) : link()
    }
    function read(generator: boolean): Block {
      const tag = take(255)
      // Only Field and Wave reserve the high bit for extended controls.
      const low = tag % 32
      const extra = generator && tag >= 128 && (low === 0 || low === 2)
      const id = low + (!extra && tag >= 128 ? 32 : 0)
      if (isSource(id) !== generator) throw Error('Invalid stack')
      const flags = take(generator ? 191 : 207),
        pivot = hasPivot(id) && flags % 16 === 1,
        mode = id === FLIGHT ? flightCodes.indexOf(flags % 16) : pivot ? 0 : flags % 16
      if (!catalog[id] || mode < 0 || mode >= Math.max(1, catalog[id].variants.length))
        throw Error('Invalid variant')
      const b = block(id, mode)
      if (id === FLIGHT && flags >= 16 && flags !== 64) throw Error('Invalid flight')
      if (extra && ((id !== 2 && !isWatercolor(b)) || flags & 48)) throw Error('Invalid source extension')
      b.feed = extra && id === 2 ? take(feeds.length - 1, 4) : (flags >> 4) & 3
      if (flags >= 192) {
        setMask(b, take(maskNames.length - 1, 1))
        if (b.paint) for (let j = 0; j < paintBytes; j++) b.paint[j] = take(255)
      } else b.motion = flags >> 6
      if (id !== FLIGHT && !isPath(b) && b.motion) throw Error('Invalid generator features')
      if (isPath(b) || isParticle(b)) {
        b.trigger = take(RETURN)
        if (b.trigger && !hitSources.includes(b.trigger)) throw Error('Invalid step source')
      }
      b.on = !!(tag & 32)
      b.lock = !!(tag & 64)
      b.routes = b.routes.map((r, i) => {
        if (isWatercolor(b) && !extra && i >= 12) return r
        if (hasPivot(id) && !pivot && (i === 3 || i === 4)) return r
        const v = take(228)
        if (v % 128 > 100) throw Error('Invalid base')
        return {
          base: v % 128,
          ...(v >= 128 ? readLink() : link()),
          secondary: v >= 128 ? readLink() : link(),
        }
      })
      return b
    }
    const stack = () => Array.from({ length: take(MAX_FX) }, () => read(false))
    s.layers = Array.from({ length: take(MAX_LAYERS) }, () => ({
      blend: take(blends.length - 1),
      source: read(true),
      fx: stack(),
    }))
    s.master = stack()
    if (!s.layers.length && s.master.length) return null
    return k === data.length && fits(s, []) && encode(s) === code ? s : null
  } catch {
    return null
  }
}
// The title is optional display text, never part of the scene identity.
// A 48 UTF-16 unit name fits in at most 144 UTF-8 bytes.
export function shareTitle(value: unknown): string {
  if (typeof value !== 'string' || value.length > 48) return ''
  return value.replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, '').trim()
}
export function titledCode(code: string, name?: string) {
  const title = shareTitle(name)
  if (!title) return code
  const data = btoa(String.fromCharCode(...new TextEncoder().encode(title)))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  // Existing players read everything after the final #. Keep the title
  // inside the fragment so it never goes into requests to the web host.
  return 't1~' + data + '#' + code
}
export function invitation(text: string, now = Date.now()): { scene: Scene; start: number; title?: string } | null {
  // Some link handlers escape the second # but leave the first one intact.
  const parts = text.trim().replace(/%23(?=m6~)/i, '#').split('#')
  let str = parts.pop()!
  try {
    str = decodeURIComponent(str)
  } catch {
    return null
  }
  const [code, ...options] = str.split('!')
  // Keep the scene and countdown from v0.19.0 links, ignoring their song hint.
  if (options[0] === 'f') options.shift()
  const [stamp, ...rest] = options
  if (rest.length || (stamp !== undefined && !/^\d{13}$/.test(stamp))) return null
  const scene = decode(code)
  if (!scene) return null
  const start = Number(stamp) || 0
  const result = { scene, start: start > now - 600000 && start <= now + 600000 ? start : 0 }
  const tag = parts.pop()
  if (tag && /^t1~[a-zA-Z0-9_-]{1,192}$/.test(tag)) {
    try {
      const bytes = atob(tag.slice(3).replaceAll('-', '+').replaceAll('_', '/'))
      const title = shareTitle(new TextDecoder('utf-8', { fatal: true })
        .decode(Uint8Array.from(bytes, c => c.charCodeAt(0))))
      if (title) return { ...result, title }
    } catch { /* A damaged title can still have a perfectly good scene. */ }
  }
  return result
}

export function removeLFO(s: Scene, i: number) {
  if (!s.lfos[i] || s.lfos.length === 1) return false
  for (const b of blocks(s)) {
    const inactive = Object.values(b.otherMasks ?? {}).flatMap(m => m.routes)
    for (const r of [...b.routes, ...inactive]) {
      for (const slot of [r, r.secondary]) {
        const n = oscIndex(slot.band)
        if (n === i) Object.assign(slot, link())
        else if (n > i) slot.band = lfoID(n - 1)
      }
    }
  }
  s.lfos.splice(i, 1)
  return true
}

export const usesParts = (b: Block) =>
  b.on &&
  ((b.id === 2 && b.feed >= 4) ||
    isPart(b.trigger) ||
    b.routes.some((r) => isPart(r.band) || isPart(r.secondary.band)))
