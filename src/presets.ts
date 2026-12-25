import {
  fresh,
  FLIGHT,
  linkBrushes,
  block,
  layer as L,
  route,
  BOUNCE as beat,
  setMask,
  DRIVE as drive,
  BUILD as build,
  RETURN as back,
  type Block,
  type Layer,
} from './rack.ts'

// Each study is a regular editable scene. The cue appears when listening
// to the room and in the preview reel. The audio is never part of a code.
const bass = 1,
  mid = 2,
  high = 3,
  level = 4,
  kick = 5,
  snap = 6,
  tick = 7,
  hit = 8,
  swell = 10,
  bright = 11,
  voice = 12,
  noise = 13,
  pitch = 14,
  change = 15,
  chord = 18,
  air = 19,
  a = 20,
  b = 21,
  touchX = 28,
  touchY = 29,
  touch = 30,
  vocals = 33,
  drums = 34,
  low = 35,
  guitar = 36,
  word = 37,
  drumHit = 38,
  bassHit = 39,
  pick = 40,
  note = 41,
  hat = 42,
  strings = 44,
  keys = 45,
  keyHit = 46,
  shine = 47

type Patch = [control: number, source: number, amount: number, release?: number, rise?: number]
// Subtract half the contact level so the middle of a drag keeps the resting
// value. Both links rise and fall in 70 ms to stay centered through release.
function centered(control: number, axis: typeof touchX | typeof touchY, span: number): Patch[] {
  return [
    [control, axis, span, 3, 16],
    [control, touch, -span / 2, 3, 16],
  ]
}
function card(id: number, mode: number, values: number[], ...links: Patch[]) {
  const item = block(id, mode, values)
  for (const p of links) route(item, ...p)
  return item
}
const fx = (id: number, v: number[], ...links: Patch[]) => card(id, 0, v, ...links)
const field = (mode: number, v: number[], ...links: Patch[]) => card(0, mode, v, ...links)
const shape = (mode: number, v: number[], ...links: Patch[]) => card(1, mode, v, ...links)
function trace(mode: number, feed: number, v: number[], ...links: Patch[]) {
  const item = card(2, mode, v, ...links)
  item.feed = feed
  return item
}
const bloom = (depth: number, reach = 38) =>
  fx(16, [depth, reach, 29], [0, tick, 13, 5, 2], [1, hit, 33, 6, 2])
const corners = (depth: number) => fx(19, [depth, 46])
const ring = (source: number, power: number, front = 0, x = 50, y = 50) =>
  card(28, front, [0, power, 64, 47, 26, x, y, 58, 3, 50], [0, source, 100, 0, 0])
const trail = (decay: number, zoom: number, spin: number, feed = 85, curl = 0, ...links: Patch[]) =>
  fx(12, [decay, zoom, spin, curl, feed], ...links)
const prism = (power: number) => fx(17, [power, 41, 84], [0, tick, 13, 5, 2])
const glowRay = (amount: number) => fx(22, [amount, 42, 50, 50], [1, kick, 48, 6, 2])
type Rhythm = { source: number; steps?: number[]; every?: number; glide?: number }
function scene(
  name: string,
  cue: string,
  seed: number,
  colors: string,
  layers: Layer[],
  master: Block[],
  rhythm?: Rhythm,
) {
  const s = fresh(layers, master, 0, seed)
  s.custom = colors.split(' ')
  Object.assign(s.lfos[1], { free: true, rate: 11, phase: seed % 100 })
  if (rhythm)
    Object.assign(s.lfos[0], {
      shape: rhythm.steps ? 5 : 4,
      trigger: rhythm.source,
      steps: rhythm.steps ?? s.lfos[0].steps,
      every: rhythm.every ?? 1,
      smooth: rhythm.glide ?? 12,
      seed,
      depth: 100,
    })
  return { name, cue, scene: s }
}
const originals = [
  scene(
    'Hyperbloom',
    'Clap to accelerate through the arches',
    17,
    '090723 6220ec 00c8ff fd4c68 ffd475',
    [
      L(
        shape(
          9,
          [53, 14, 36, 43, 39, 0, 85, 50, 50, 50, 83, 58],
          [0, beat, 21, 6, 1],
          [4, b, 29],
          [1, mid, 47],
          [5, pitch, 14],
          [3, strings, 28, 11, 3],
          [11, vocals, 35, 26, 8],
          [4, touchX, 46, 4, 9],
        ),
        [trail(42, 61, 49, 94, 4, [2, snap, 13], [3, pick, 42, 8, 1])],
      ),
      // Synth notes leave rows of pin lights on the moving arches.
      L(
        trace(
          3,
          12,
          [66, 22, 38, 39, 15, 23, 0, 50, 55, 50, 93, 26],
          [6, keys, 61, 10, 1],
          [2, keyHit, 53, 5, 0],
          [6, touch, 54, 9, 4],
        ),
        [],
        1,
      ),
    ],
    [
      card(
        7,
        5,
        [52, 12, 57, 50, 50, 22, 64, 61, 51],
        [1, beat, 90, 6, 1],
        [2, b, 12],
        [0, kick, 23],
        [8, mid, 16],
        [1, touchY, 36, 10, 12],
      ),
      glowRay(14),
      prism(7),
      bloom(24),
      corners(33),
    ],
  ),
  scene(
    'Liquid gold',
    'Bass rolls the ink. Claps sweep light across it.',
    31,
    '011427 00414a 04ab9e d37827 ffe8a4',
    [
      L(
        field(
          2,
          [61, 9, 64, 25, 44, 0, 100, 50, 50, 50, 96, 18],
          [11, beat, 78, 7, 2],
          [1, bass, 26],
          [1, low, 22],
          [3, voice, 47],
          [2, chord, 23],
        ),
        [
          card(
            31,
            1,
            [22, 65, 50, 12, 82],
            [0, beat, 34, 7],
            [2, b, 27],
            [3, strings, 37],
            [3, touchX, 66, 4, 9],
            [0, touch, 38, 9, 4],
          ),
          card(12, 3, [57, 49, 50, 28, 98, 50, 50, 14, 25], [3, swell, 44], [2, a, 6]),
        ],
      ),
    ],
    [
      card(
        35,
        0,
        [48, 43, 50, 34, 46, 75],
        [2, snap, 29, 13],
        [3, pitch, 36],
        [1, high, 22],
        [4, pick, 51, 8, 0],
        [0, touchY, 48, 4, 9],
      ),
      bloom(11),
      corners(44),
    ],
  ),
  scene(
    'Silkworm',
    'Hum to open the loops. Clap to tie a knot.',
    8,
    '110348 009bbb 14edc7 ffa126 fff1cd',
    [
      L(shape(1, [54, 8, 8, 7, 13, 22, 28], [2, tick, 46])),
      L(
        shape(
          9,
          [48, 18, 22, 44, 34, 0, 100, 50, 50, 64, 93, 62],
          [0, beat, 21, 8, 1],
          [1, swell, 55],
          [4, a, 35],
          [11, voice, 47],
          [9, b, 12],
          [2, touchY, 47, 4, 9],
        ),
        [
          trail(37, 48, 54, 96, 8, [1, mid, 22], [3, touch, 32, 9, 4]),
          card(32, 1, [54, 53, 51, 87, 50, 50, 44], [6, noise, 54], ...centered(1, touchX, 54)),
        ],
        1,
      ),
    ],
    [bloom(43), corners(35)],
    { source: beat, glide: 34 },
  ),
  scene(
    'Petri dish',
    'Loud sounds seed coral that keeps growing',
    41,
    '070a1f 381876 02c39b ebff64 f66b5d',
    [
      L(
        shape(
          7,
          [31, 18, 36, 55, 32, 4, 85, 50, 50, 50, 94, 62],
          [0, beat, 28, 7],
          [4, bright, 37],
          [1, level, 41],
          [3, low, 36],
          [11, bassHit, -56, 9, 0],
          ...centered(7, touchX, 88),
          ...centered(8, touchY, -88),
        ),
        [
          card(
            36,
            0,
            [44, 91, 21, 0, 19, 96],
            [0, beat, 26, 6, 1],
            [3, mid, 42],
            [2, b, 26],
            [4, drumHit, 48, 6, 0],
            [4, touch, 47, 9, 4],
          ),
        ],
      ),
    ],
    [card(35, 2, [38, 17, 46, 35, 31, 23], [2, a, 26], [5, high, 42]), ring(kick, 46), bloom(16)],
  ),
  scene(
    'Midnight sun',
    'Sing to lift the aurora over the water',
    56,
    '0d1244 255fa1 00cd9a 96ffd4 ffa787',
    [
      L(
        field(
          3,
          [48, 12, 52, 16, 38, 0, 100, 50, 50, 50],
          [3, beat, 58, 12],
          [1, swell, 38],
          [4, vocals, 52],
          [5, pitch, 14],
        ),
        [fx(8, [1, 42, 14, 50, 75, 59], [0, kick, 20])],
      ),
      L(
        trace(
          9,
          0,
          [19, 12, 22, 28, 20, 5, 59, 50, 38, 50],
          [0, bass, 14],
          [2, high, 44],
          [6, voice, 39],
          ...centered(7, touchX, 84),
          ...centered(8, touchY, -66),
          [0, touch, 22, 9, 4],
        ),
        [glowRay(19)],
        1,
      ),
      L(shape(1, [72, 7, 23, 18, 19, 0, 38], [2, tick, 28], [6, word, 54])),
    ],
    [bloom(21), corners(41)],
  ),
  scene(
    'Paper dolls',
    'Clap once for each new pose',
    7,
    '320741 b01b67 fd593d fbc447 fff5d6',
    [
      L(
        trace(
          10,
          1,
          [45, 4, 15, 56, 46, 0, 93, 50, 50, 50, 52, 43],
          [1, beat, 93, 0, 0],
          [2, tick, 32],
          [4, a, 28],
          [5, b, 18],
        ),
        [
          trail(58, 79, 49, 87, 13, [2, mid, 8], [3, touch, 36, 9, 4]),
          card(20, 2, [50, 42], [1, a, 14], ...centered(0, touchX, 64)),
        ],
      ),
      L(
        shape(
          6,
          [58, 11, 26, 46, 52, 0, 55, 50, 50, 50, 88, 53],
          [1, tick, 54],
          [0, beat, 19, 7],
          [6, bright, 39],
        ),
        [],
        1,
      ),
    ],
    [
      fx(5, [24, 49, 51], [0, a, 19], [1, beat, 13, 7], [0, touchY, 41, 4, 9]),
      card(33, 1, [38, 21, 34, 66, 41], [0, snap, 57]),
      bloom(18),
    ],
    { source: beat, steps: [-65, 10, -30, 44, 87, -8, 23, -88] },
  ),
  scene(
    'Red giant',
    'Low hits send a burst out from the core',
    23,
    '24031b ac053e ff4712 ffaa32 fff7b5',
    [
      L(
        trace(
          9,
          0,
          [39, 9, 18, 32, 28, 0, 47],
          [0, beat, 28, 7],
          [2, mid, 32],
          [3, swell, 25],
          [4, touchX, 62, 4, 9],
          [6, touch, 45, 9, 4],
        ),
        [trail(45, 88, 52, 63, 5, [1, kick, 12], [2, b, 6])],
      ),
      L(
        shape(
          8,
          [39, 37, 36, 63, 32, 2, 81, 50, 50, 50, 95, 5],
          [0, snap, 32],
          [1, high, 56],
          [3, beat, 35],
          [11, touchY, 78, 4, 9],
        ),
        [],
        1,
      ),
    ],
    [
      ring(beat, 88),
      fx(22, [37, 41, 50, 50], [1, kick, 51, 6, 1], [0, mid, 20]),
      card(31, 2, [13, 29, 55, 82, 64], [0, high, 28]),
      bloom(15),
      corners(51),
    ],
  ),
  scene(
    'Sunken city',
    'Each bass note raises a new skyline',
    12,
    '080629 4c23a8 e32d68 f77936 fcf4c0',
    [
      L(field(4, [58, 8, 24, 13, 34, 0, 44], [3, bass, 34], [6, keys, 44, 18, 5]), [
        fx(25, [53, 50, 94], [1, touch, 19, 9, 4]),
      ]),
      L(
        trace(
          1,
          1,
          [22, 7, 28, 22, 9, 0, 95, 50, 33, 50, 72, 53],
          [0, kick, 12],
          [2, noise, 44],
          [3, keys, 44],
          ...centered(7, touchX, 86),
        ),
        [bloom(38)],
      ),
      L(
        trace(
          13,
          1,
          [53, 17, 25, 24, 36, 10, 100, 50, 54, 50, 96, 34],
          [1, beat, 61, 6],
          [3, low, 53],
          [2, bassHit, 37, 5, 0],
          [4, hat, 37],
          [8, beat, -14, 9, 2],
          [9, b, 3],
          [5, shine, 19],
          [3, touchY, 54, 4, 9],
        ),
        [fx(14, [26, 44])],
      ),
    ],
    [prism(3), bloom(21), corners(52)],
  ),
  scene(
    'Cipher',
    'Clap to race through the code',
    6,
    '02102c 064b5b 00d0a7 97fe6c fdffb7',
    [
      L(
        trace(
          14,
          1,
          [82, 25, 49, 83, 4, 1, 100, 50, 50, 50, 100, 31],
          [1, snap, 47],
          [4, mid, 45],
          [2, beat, 47, 6],
          [10, a, 86],
          [3, hat, 17],
          [2, keys, 26],
          [5, note, 16, 21, 11],
          [0, touchY, -46, 4, 9],
          [1, touch, 42, 9, 4],
        ),
        [
          card(20, 0, [50, 50], ...centered(0, touchX, 46)),
          card(33, 1, [32, 25, 54, 19, 28], [3, drumHit, 48, 5, 1]),
        ],
      ),
    ],
    [
      card(7, 2, [38, 7, 50, 50, 50, 0, 3, 0, 50], [1, beat, 85, 8], [2, b, 3], [8, a, 17]),
      glowRay(29),
      bloom(52),
    ],
    { source: beat, steps: [0, -100, 0, 0, -80, 0, -100, 0], every: 2 },
  ),
  scene(
    'Cut paper',
    'Claps fold the painting into a new silhouette',
    27,
    '0c1036 1936dc fb2e2f fe7945 fef2d2',
    [
      L(
        field(
          2,
          [53, 16, 32, 22, 54, 0, 100, 50, 50, 50, 94, 11],
          [11, beat, 82, 6],
          [1, mid, 31],
          [4, b, 24],
        ),
        [
          card(
            30,
            0,
            [14, 50, 20, 40, 65],
            [0, beat, 71, 7, 1],
            [1, a, 19],
            [2, voice, 33],
            ...centered(3, touchX, 74),
            [4, touch, -43, 9, 4],
          ),
          fx(27, [14, 65, 53], [1, kick, 29], [0, touchY, 48, 4, 9]),
        ],
      ),
    ],
    [
      card(20, 0, [51, 44], [0, a, 12], [1, snap, 7]),
      fx(4, [62, 68, 50], [0, beat, 21, 7]),
      fx(24, [6, 56, 93], [0, pitch, 13]),
      fx(14, [12, 84]),
    ],
    { source: beat, glide: 26 },
  ),

  scene(
    'Firebirds',
    'Drum hits launch sparks. Bass spreads their wings.',
    63,
    '45071d bc1b20 fa5815 ffa827 ffeab1',
    [
      L(
        shape(
          11,
          [62, 35, 62, 48, 68, 0, 90, 50, 57, 50, 89, 64],
          [1, beat, 64, 7, 1],
          [4, a, 35],
          [11, bass, 33],
          [0, swell, 11],
          [11, touchY, -55, 4, 9],
        ),
        [
          trail(59, 48, 50, 95, 12, [2, tick, 4], [1, snap, 15]),
          card(20, 1, [50, 45], [1, mid, 7], ...centered(0, touchX, 46)),
        ],
      ),
      L(
        shape(
          6,
          [16, 21, 34, 63, 64, 7, 65, 50, 50, 50, 74, 8],
          [0, kick, 31],
          [1, tick, 56],
          [11, touch, 66, 9, 4],
        ),
        [fx(25, [8, 72, 46])],
        1,
      ),
    ],
    [card(31, 2, [16, 35, 59, 47, 69], [0, hit, 15]), bloom(34), corners(45)],
    { source: beat, every: 2, glide: 40 },
  ),
  scene(
    'Escher',
    'Every second hit twists the repeating tiles',
    76,
    '091123 1b5cc8 6ff7ec f3ce80 ed4c29',
    [
      L(shape(2, [63, 9, 48, 34, 55, 0, 96], [3, a, 23], [1, mid, 27], [0, kick, 17]), [
        fx(6, [19, 16, 48], [2, keys, 38, 15, 6]),
        fx(23, [18, 31, 38]),
        card(35, 1, [42, 26, 71, 29, 48, 48], [2, b, 34], [4, keyHit, 45, 8, 0], [0, shine, 35]),
      ]),
    ],
    [
      card(
        34,
        1,
        [54, 53, 52, 9, 50, 50, 61, 100],
        [1, beat, 41, 7],
        [2, a, 9],
        [3, chord, 24],
        ...centered(4, touchX, 74),
        ...centered(5, touchY, -74),
        [3, touch, 34, 9, 4],
      ),
      prism(6),
      bloom(18),
      corners(30),
    ],
    { source: beat, every: 2, glide: 45 },
  ),
  scene(
    'Heartbeat',
    'A clap fans out into electric ripples',
    14,
    '061030 1123ba 0081ff 1cff94 c5ffeb',
    [
      L(
        trace(
          0,
          2,
          [56, 7, 3, 49, 2, 4, 76, 50, 50, 50, 82, 32],
          [2, tick, 21],
          [8, beat, -18, 9, 0],
          [3, level, 40],
          [5, voice, 22],
          [4, touchY, 34, 4, 9],
        ),
        [
          trail(63, 76, 50, 83, 3, [2, b, 3], [1, beat, 22, 7]),
          card(20, 2, [50, 50], ...centered(0, touchX, 50)),
          fx(4, [50, 76, 50], [0, beat, 21, 8]),
        ],
      ),
      L(
        trace(
          0,
          0,
          [65, 11, 8, 47, 0, 51, 97, 50, 50, 50, 87, 19],
          [3, voice, 46],
          [0, bass, 22],
          [2, snap, 36],
          [8, beat, 18, 9, 0],
        ),
        [],
        1,
      ),
      // Keep the singer's line between the two full-mix echoes.
      L(
        trace(
          0,
          8,
          [68, 13, 19, 71, 0, 23, 0, 50, 50, 50, 96, 7],
          [6, vocals, 96, 19, 3],
          [2, word, 45, 6, 0],
          [5, note, 39],
          [6, touch, 68, 9, 4],
        ),
        [],
        1,
      ),
    ],
    [ring(hit, 52, 1), card(33, 1, [32, 28, 26, 36, 44], [2, pitch, 45]), bloom(25)],
  ),
  scene(
    'Jawbreaker',
    'Low notes squeeze the glass. High notes split it.',
    35,
    '3929ad fa227b ff864d f3f497 25fff2',
    [
      L(field(4, [51, 14, 56, 41, 43, 28, 33], [3, level, 49], [5, a, 37]), [fx(18, [49, 85])]),
      L(
        shape(
          3,
          [42, 26, 55, 47, 28, 3, 77],
          [0, beat, 23, 7],
          [1, voice, 48],
          [4, bass, 65],
          [5, pitch, 44],
          [3, touch, 39, 9, 4],
        ),
        [
          card(32, 2, [34, 62, 53, 32, 44, 58, 69], [0, tick, 21], [4, b, 35], [3, touchX, 60, 4, 9]),
          card(31, 2, [23, 27, 57, 100, 85], [0, high, 23]),
        ],
      ),
      L(
        shape(
          6,
          [46, 18, 16, 58, 62, 65, 47, 50, 50, 50, 100, 38],
          [0, mid, 24],
          [1, snap, 51],
          [11, touchY, 56, 4, 9],
        ),
        [],
        1,
      ),
    ],
    [ring(beat, 69), bloom(9), corners(38)],
    { source: kick, glide: 53 },
  ),
  scene(
    'Pinball',
    'A clap ricochets through the tiles',
    69,
    '23184f 9452ed f43953 ff8b33 c7f5ef',
    [
      L(
        trace(
          11,
          1,
          [67, 9, 23, 28, 73, 0, 100, 50, 50, 50, 50, 42],
          [1, beat, 84, 0, 0],
          [2, tick, 55],
          [5, a, 31],
          [4, guitar, -46],
          [3, strings, 48],
        ),
        [
          card(12, 3, [61, 55, 49, 29, 88, 50, 50, 36, 17], [3, swell, 37], [3, touch, 39, 9, 4]),
          fx(6, [25, 24, 42], [2, a, 39], [1, touchY, 33, 7, 16]),
        ],
      ),
    ],
    [
      card(34, 2, [66, 53, 50, 0, 50, 50, 55, 95], [1, kick, 39], [2, a, 13], [3, touchX, 53, 4, 9]),
      ring(snap, 73, 3),
      card(33, 0, [58, 44, 60, 63, 51], [2, b, 22], [0, pick, 42, 6, 0]),
      bloom(22),
    ],
    { source: beat, steps: [0, 71, -13, -80, 54, 0, -45, 98] },
  ),
  scene(
    'Subway',
    'A clap sends a ripple down the tracks',
    42,
    '08103c 0d3577 18b1d7 f96831 ffd28a',
    [
      L(
        trace(
          4,
          1,
          [66, 23, 23, 41, 28, 12, 82, 50, 48, 50, 83, 42],
          [2, high, 48],
          [3, low, 53],
          [5, drums, 22],
        ),
        [card(20, 2, [50, 41]), trail(43, 56, 50, 76, 0, [2, bassHit, 14])],
      ),
      L(
        trace(
          15,
          5,
          [46, 26, 5, 55, 0, 74, 73, 50, 50, 50, 13, 39],
          [4, drumHit, 79],
          [2, hat, 36],
          [6, drums, 25],
        ),
        [],
        0,
      ),
      // Only the bass stem paints this reflected lower rail.
      L(
        trace(
          2,
          6,
          [66, 21, 8, 57, 9, 27, 0, 50, 65, 50, 39, 29],
          [2, bassHit, 54, 5, 0],
          [6, low, 62],
          [6, touch, 48, 9, 4],
        ),
        [card(20, 2, [50, 50])],
        1,
      ),
    ],
    [
      card(
        7,
        4,
        [59, 5, 50, 50, 50, 32, 71, 57, 50],
        [1, beat, 92, 4, 0],
        [2, b, 8],
        [0, low, 18],
        [8, a, 14],
        [2, touchX, 32, 4, 9],
        [1, touchY, 51, 4, 9],
      ),
      fx(22, [5, 39, 50, 50], [0, beat, 31, 4, 1], [1, kick, 47]),
      ring(beat, 63, 7),
      bloom(22),
      corners(36),
    ],
  ),
  scene(
    'Ice garden',
    'A new crystal grows out of each drum hit',
    3,
    '061331 173791 079bde 62dbfa f8fff2',
    [
      L(
        shape(
          6,
          [35, 16, 33, 62, 17, 0, 76, 50, 50, 50, 71, 44],
          [0, beat, 30, 7],
          [1, high, 39],
          [3, a, 23],
          [11, drums, -32],
        ),
        [
          card(
            36,
            2,
            [49, 86, 17, 15, 27, 94],
            [0, kick, 22, 6],
            [4, drumHit, 58, 9, 0],
            [2, level, 47],
            [3, bright, 19],
          ),
          fx(5, [29, 48, 49], [1, b, 19], [0, touchY, 32, 4, 9]),
        ],
      ),
    ],
    [
      card(
        34,
        0,
        [62, 52, 54, 2, 50, 50, 68, 63],
        [1, snap, 42],
        [3, bass, 15],
        ...centered(2, touchX, 62),
        [7, touch, 31, 9, 4],
      ),
      card(35, 2, [44, 35, 35, 47, 45, 53], [2, beat, 21, 9], [4, hat, 38]),
      bloom(18),
      corners(38),
    ],
  ),
  scene(
    'Quartet',
    'Bass, drums, keys and voice each draw a layer',
    32,
    '210730 3235cd 00dad6 fc426d ffa324',
    [
      L(
        trace(
          6,
          6,
          [47, 12, 14, 47, 4, 0, 91, 50, 50, 50, 91, 32],
          [0, low, 32],
          [1, bassHit, 62],
          [2, beat, 43, 7],
        ),
        [fx(4, [58, 74, 51], [0, low, 26], [0, touchX, -47, 4, 9])],
      ),
      L(
        trace(
          3,
          5,
          [61, 13, 17, 47, 4, 59, 95],
          [2, drumHit, 59],
          [3, drums, 32],
          [5, hat, 21],
          [4, touch, 31, 9, 4],
        ),
        [card(30, 2, [14, 54, 3, 43, 9], [0, drumHit, 79])],
        1,
      ),
      L(
        trace(7, 13, [75, 19, 6, 70, 10, 84, 43], [0, keys, 16], [3, shine, 32], [2, keyHit, 48]),
        [trail(57, 65, 47, 85, 6, [2, strings, 11])],
        1,
      ),
      L(
        trace(2, 8, [64, 12, 18, 57, 0, 45, 23], [6, vocals, 88], [2, word, 55], [5, note, 35]),
        [fx(5, [6, 50, 51], [1, voice, 23], [0, touchY, 37, 4, 9])],
        0,
      ),
    ],
    [ring(drumHit, 57), bloom(21), fx(19, [30, 41], [0, guitar, 61], [1, pick, 33])],
  ),
  scene(
    'Spellbound',
    'Clap four times to spell M E L T',
    47,
    '090d65 166ced 2ffaff ff3b68 ffd38a',
    [
      L(
        trace(
          14,
          1,
          [45, 19, 32, 79, 0, 15, 49, 50, 50, 50, 92, 23],
          [1, snap, 53],
          [4, mid, 38],
          [2, keys, 46],
          [6, keyHit, 48, 9, 0],
        ),
        [fx(25, [7, 76, 64], [0, shine, 39])],
      ),
      L(
        trace(
          15,
          0,
          [100, 15, 0, 0, 48, 0, 100, 50, 50, 50, 50, 0],
          [4, a, 100, 0, 0],
          [5, beat, 43, 6, 1],
          ...centered(10, touchX, 92),
          [4, touchY, 39, 6, 21],
        ),
        [trail(13, 92, 50, 98, 0, [2, kick, 8], [0, touch, 20, 9, 4])],
        1,
      ),
    ],
    [fx(17, [3, 52, 84], [0, beat, 16, 4, 1]), bloom(35), corners(28)],
    { source: beat, steps: [0, -31, -4, 27, 0, -31, -4, 27], glide: 0 },
  ),
  scene(
    'Starling',
    'Whistle to gather the flock. Clap to scatter it.',
    88,
    '031338 0956c4 793af9 ff2e89 ffeb78',
    [
      L(
        shape(
          10,
          [53, 26, 65, 48, 40, 5, 100, 50, 50, 50, 95, 54],
          [0, beat, 29, 7, 1],
          [4, a, 39],
          [11, voice, -42],
          [11, vocals, -24],
          [3, guitar, 46],
          [1, level, 63],
          [9, b, 26],
        ),
        [card(12, 3, [48, 47, 51, 29, 82, 50, 50, 23, 42], [1, kick, 29], [3, noise, 54])],
      ),
      L(
        shape(
          8,
          [22, 23, 23, 56, 13, 28, 41, 50, 50, 50, 97, 56],
          [6, tick, 39],
          [0, air, 38],
          [2, pick, 61, 8, 1],
          [6, touch, 44, 9, 4],
        ),
        [],
        1,
      ),
    ],
    [
      fx(26, [12, 44, 54], [0, voice, 42], ...centered(2, touchX, 78), [0, touchY, 57, 4, 9]),
      bloom(48),
      fx(19, [31, 62], [0, bass, 24]),
    ],
    { source: beat, glide: 29 },
  ),
  scene(
    'Geode',
    'A clap fractures the crystal',
    33,
    '10092e 422593 49cfd6 f4b252 ffdadd',
    [
      L(
        field(
          5,
          [54, 8, 58, 30, 24, 0, 94],
          [0, beat, 19, 9],
          [1, bass, 32],
          [3, a, 21],
          [4, mid, 37],
          ...centered(9, touchX, 36),
          [2, touchY, 38, 4, 9],
        ),
        [card(31, 2, [18, 27, 54, 46, 67], [0, tick, 19], [2, b, 26], [0, touch, 52, 9, 4])],
      ),
    ],
    [card(35, 0, [36, 21, 69, 75, 28, 36], [2, change, 25]), ring(kick, 55, 7), bloom(15), corners(44)],
    { source: beat, every: 2, glide: 47 },
  ),
  scene(
    'Risograph',
    'Sing a line across the moving print',
    28,
    '1c1837 fc3f54 f29e56 fff7bb 06878e',
    [
      L(field(1, [61, 4, 13, 23, 27, 0, 95], [3, a, 13], [4, voice, 41], [1, swell, 48]), [
        fx(9, [4, 23, 8], [0, beat, 29, 8]),
        fx(14, [6, 88]),
      ]),
      L(
        trace(2, 0, [61, 19, 22, 52, 0, 32, 100], [2, snap, 55], [3, vocals, 43], [9, b, 14]),
        [trail(57, 69, 54, 87, 16, [1, level, 28])],
        5,
      ),
    ],
    [
      fx(24, [8, 35, 76], [0, pitch, 14], [0, touch, 33, 9, 4]),
      card(37, 2, [31, 57, 46, 91, 78], [2, beat, 25, 7], [0, noise, 24], ...centered(1, touchX, 84), [
        3,
        touchY,
        -66,
        4,
        9,
      ]),
    ],
    { source: snap, glide: 40 },
  ),
  scene(
    'Phantom',
    'A sharp sound pulls the silk into another orbit',
    71,
    '03142c 1e71b7 0adfcb bcff49 ffffe1',
    [
      L(
        trace(
          8,
          0,
          [59, 9, 28, 47, 31, 0, 94],
          [1, level, 33],
          [2, tick, 38],
          [4, snap, 41],
          [0, beat, 17, 7],
          [9, a, 29],
        ),
        [card(12, 3, [69, 53, 56, 47, 89, 50, 50, 38, 37], [1, kick, 36], [2, b, 9])],
      ),
    ],
    [
      card(
        32,
        1,
        [45, 57, 52, 100, 50, 48, 62],
        [0, beat, 31, 8],
        [1, mid, 27],
        ...centered(4, touchX, 84),
        ...centered(5, touchY, -84),
      ),
      fx(29, [28, 19, 12, 46], [2, pitch, 45], [0, touch, 51, 9, 4]),
      bloom(16),
      corners(31),
    ],
    { source: beat, glide: 27 },
  ),
  scene(
    'Slipstream',
    'Clap to fall between the ribbons',
    73,
    '0c032d 2243fb f51685 fdb358 ccf5fc',
    [
      L(
        field(
          2,
          [53, 12, 37, 48, 37, 0, 80, 50, 50, 50, 82, 21],
          [11, beat, 79, 7],
          [4, mid, 39],
          [3, high, 30],
          [5, note, 19, 27, 8],
          [1, vocals, 45],
        ),
        [card(33, 2, [37, 25, 37, 75, 68], [2, chord, 42])],
      ),
      L(
        trace(
          4,
          1,
          [46, 14, 9, 29, 2, 8, 76],
          [2, tick, 31],
          [3, bass, 39],
          [2, drumHit, 55, 5, 1],
          [5, hat, 34],
          [4, touch, 41, 9, 4],
        ),
        [trail(42, 68, 53, 85, 0, [3, drums, 54, 12, 1])],
        1,
      ),
    ],
    [
      card(
        7,
        3,
        [36, 12, 61, 50, 50, 8, 13, 58, 54],
        [1, beat, 81, 6, 1],
        [2, a, 12],
        [6, snap, 35],
        [6, touchX, 47, 4, 9],
        [0, touchY, 51, 4, 9],
      ),
      fx(22, [19, 36, 50, 50], [0, kick, 28]),
      prism(8),
      corners(33),
    ],
    { source: beat, every: 2, glide: 59 },
  ),
  scene(
    'Night swim',
    'Notes split the current into whirlpools',
    45,
    '021338 04285f 045e98 00d5ae b5ffb6',
    [
      L(field(0, [57, 11, 47, 39, 37, 0, 82], [1, beat, 64, 7], [3, voice, 31], [4, b, 31]), [
        card(31, 0, [38, 61, 22, 28, 89], [0, bass, 31], [2, a, 37], [3, touch, 51, 9, 4]),
        card(12, 3, [75, 48, 49, 72, 91, 50, 49, 54, 24], [1, kick, 22], [3, bright, 28]),
      ]),
      L(
        shape(
          6,
          [36, 19, 29, 48, 22, 0, 59, 50, 50, 50, 100, 24],
          [0, high, 21],
          [1, snap, 48],
          [11, touchY, 68, 4, 9],
        ),
        [],
        0,
      ),
    ],
    [
      fx(4, [62, 76, 51], [0, beat, 31, 7], [0, touchX, -56, 4, 9]),
      ring(snap, 62, 0, 35, 42),
      card(35, 2, [51, 29, 64, 71, 49, 67], [2, level, 23]),
      bloom(9),
    ],
  ),
  scene(
    'Heat haze',
    'The ink bends a grid when the bass drops',
    81,
    '09071d 063d9b 10e3df f77433 ffeecd',
    [
      L(
        shape(
          0,
          [53, 18, 48, 17, 32, 5, 100],
          [1, beat, 70, 6, 1],
          [2, a, 10],
          [3, high, 51],
          [5, strings, 26],
        ),
        [
          fx(
            10,
            [65, 77, 50, 50],
            [0, kick, 32],
            ...centered(2, touchX, 84),
            ...centered(3, touchY, -84),
            [1, touch, -47, 9, 4],
          ),
        ],
      ),
      L(
        field(
          2,
          [58, 7, 51, 26, 52, 0, 16, 50, 50, 50, 92, 18],
          [6, bass, 41],
          [6, low, 43],
          [1, bassHit, 64, 8, 1],
          [11, beat, 81, 7],
          [3, b, 26],
        ),
        [fx(18, [31, 92])],
        8,
      ),
    ],
    [fx(22, [13, 33, 50, 50], [0, hit, 22, 6]), prism(7), bloom(38)],
    { source: beat, every: 2, glide: 22 },
  ),
  scene(
    'Time machine',
    'Clap to jump into the next pixel ring',
    53,
    '071035 6832f2 ed336e e78344 fff592',
    [
      L(
        shape(
          4,
          [61, 18, 28, 25, 32, 4, 100],
          [1, beat, 76, 5],
          [3, a, 32],
          [2, voice, 23],
          [5, keys, 14, 24, 9],
        ),
        [
          trail(38, 75, 50, 84, 2, [2, b, 9], [0, touch, 32, 9, 4]),
          fx(13, [0, 62, 45, 50], [0, mid, 13]),
          fx(21, [18, 89], [0, snap, 23, 6], [1, keyHit, -49, 5, 0], [0, touchX, 48, 4, 9]),
        ],
      ),
      L(
        shape(
          5,
          [42, 14, 25, 37, 27, 11, 64],
          [1, tick, 56],
          [0, beat, 31, 8],
          [6, hat, 35],
          [3, drums, 26],
        ),
        [],
        7,
      ),
    ],
    [
      card(
        7,
        1,
        [41, 8, 55, 50, 50, 0, 35, 49, 48],
        [1, beat, 85, 6],
        [2, a, 9],
        [1, touchY, 57, 4, 9],
      ),
      bloom(32),
    ],
    { source: beat, glide: 55 },
  ),
  scene(
    'Cathedral',
    'Claps turn the stained glass. Notes cut new panes.',
    62,
    '090358 2026ce 04af90 ee4c35 ffd751',
    [
      L(field(1, [46, 7, 43, 42, 25, 0, 100], [3, high, 30], [4, voice, 50]), [
        fx(14, [10, 82]),
        fx(24, [14, 72, 73], [0, bass, 13]),
      ]),
      L(
        field(
          13,
          [69, 16, 77, 12, 54, 0, 18, 50, 50, 50, 96, 64],
          [6, keys, 56, 17, 2],
          [3, beat, 64, 10, 0],
          [11, shine, 32],
          [3, touchY, 58, 4, 9],
          [6, touch, 54, 9, 4],
        ),
        [],
        7,
      ),
      L(
        shape(5, [64, 11, 12, 37, 22, 0, 96], [1, tick, 35], [0, beat, 31, 6]),
        [fx(23, [15, 21, 94])],
        2,
      ),
      L(
        trace(5, 1, [65, 11, 19, 39, 24, 51, 28], [3, mid, 57], [6, level, 27]),
        [fx(3, [56, 45, 50, 48], [1, a, 19])],
        4,
      ),
    ],
    [
      fx(5, [46, 50, 50], [1, a, 28], [2, b, 3], [0, touchX, -37, 4, 9]),
      card(33, 2, [68, 32, 62, 26, 57], [3, b, 18], [0, keyHit, 31, 8, 0]),
      bloom(40),
      corners(44),
    ],
    { source: beat, every: 2, glide: 36 },
  ),
  scene(
    'High tide',
    'The pen draws currents in a sea of sound',
    65,
    '09033a 097796 2dcdd3 ecff9c fff7db',
    [
      L(field(4, [46, 7, 26, 22, 27, 0, 44], [1, high, 33], [3, bass, 29]), [
        card(11, 1, [16, 26, 50, 41], [0, beat, 41, 7]),
      ]),
      L(
        trace(
          12,
          0,
          [62, 5, 14, 32, 43, 21, 98, 50, 50, 50, 84, 42],
          [1, beat, 88, 0, 1],
          [4, a, 38],
          [3, swell, 48],
          [2, tick, 37],
          [2, touchY, 36, 4, 9],
        ),
        [
          card(
            12,
            3,
            [55, 53, 50, 64, 70, 50, 51, 31, 23],
            [2, b, 4],
            [1, kick, 8],
            ...centered(5, touchX, 26),
            [7, touch, 53, 9, 4],
          ),
        ],
        7,
      ),
    ],
    [
      fx(3, [54, 50, 50, 48], [1, a, 4], [2, mid, 9]),
      card(35, 0, [34, 41, 58, 55, 31, 37], [2, snap, 33]),
      bloom(21),
    ],
    { source: beat, glide: 31 },
  ),
  scene(
    'Negative space',
    'A bassline cuts a moving stencil out of the ink',
    19,
    '13061a 500a40 ef2030 fe4330 ffefcf',
    [
      L(
        field(
          2,
          [48, 12, 62, 52, 39, 0, 100, 50, 50, 50, 98, 14],
          [11, beat, 82, 7],
          [1, high, 37],
          [3, b, 26],
        ),
        [fx(23, [22, 32, 56], [0, touchY, 37, 4, 9])],
      ),
      L(
        trace(
          5,
          1,
          [57, 8, 16, 56, 23, 48, 68, 50, 58, 50, 100, 42],
          [3, bass, 43],
          [8, beat, -35, 8],
          [9, a, 9],
        ),
        [card(20, 1, [50, 48], ...centered(1, touchX, 68))],
        6,
      ),
    ],
    [
      fx(15, [100], [0, touch, -56, 16, 46]),
      fx(24, [0, 74, 100], [0, tick, 12]),
      fx(14, [4, 93]),
      card(37, 1, [38, 58, 36, 96, 34], [1, a, 13]),
    ],
    { source: beat, glide: 19 },
  ),
]

// The last sliders in an effect are its mask. Link indices here are
// relative to the mask, so the same shape works over any effect.
function area(item: Block, kind: number, amount: number, feather: number, ...links: Patch[]) {
  const start = item.routes.length
  setMask(item, kind)
  item.routes[start].base = amount
  item.routes[start + 1].base = feather
  for (const [i, ...args] of links) route(item, start + i, ...args)
  return item
}
function stamp(item: Block, draw: (x: number, y: number) => boolean) {
  for (let j = 0; j < 24; j++)
    for (let i = 0; i < 32; i++) {
      if (draw((i - 15.5) / 10, (11.5 - j) / 10)) item.paint![4 * j + (i >> 3)] |= 1 << (i & 7)
    }
  return item
}
function material(b: Block, style: number) {
  b.feed = style
  return b
}
function emitter(kind: number, on: number, values: number[], ...links: Patch[]) {
  const b = shape(kind, values, ...links)
  b.trigger = on
  return b
}
const afterHours = [
  scene(
    'Sky parade',
    'Clap to launch fireworks. Sing to stir the sparks.',
    77,
    '1f1397 1fabf2 ff3161 ffa127 fff6c2',
    [
      L(field(3, [54, 7, 37, 17, 32, 73, 31, 50, 50, 50], [3, swell, 61], [6, build, 42])),
      L(
        emitter(
          12,
          beat,
          [40, 58, 31, 35, 12, 0, 90, 50, 42, 50, 87, 72],
          [0, beat, 25, 6, 1],
          [1, high, 21],
          [7, a, 36],
          [8, b, 15],
          [4, voice, 62],
          [5, pitch, 18],
          [5, touchX, 48, 4, 9],
          [11, touchY, -61, 4, 9],
          [2, touch, 44, 5, 2],
        ),
        [trail(41, 50, 50, 98, 0, [1, mid, 5])],
        1,
      ),
      L(shape(1, [53, 9, 32, 21, 17, 0, 29], [6, tick, 49]), [], 7),
    ],
    [area(fx(22, [19, 28, 50, 46], [0, kick, 27], [2, a, 35]), 1, 23, 38), bloom(38), corners(33)],
    { source: beat, steps: [0, -62, 55, -9, -95, 76, -41, 98], glide: 32 },
  ),
  scene(
    'Event horizon',
    'Bass feeds the spiral. A clap opens a window.',
    39,
    '131050 4345f7 07d8fd f74d17 ffe987',
    [
      L(
        field(5, [68, 3, 38, 43, 32, 4, 45], [6, drive, 22], [3, b, 17], [4, keys, 57], [1, shine, 36]),
        [fx(4, [73, 64, 48])],
      ),
      L(
        emitter(
          14,
          beat,
          [33, 44, 69, 72, 49, 0, 85, 50, 50, 50, 73, 50],
          [1, low, 51],
          [4, beat, 43, 7],
          [0, high, 14],
          [5, build, 28],
          ...centered(7, touchX, 68),
          ...centered(8, touchY, -68),
        ),
        [trail(43, 45, 53, 78, 5, [2, voice, 7])],
        1,
      ),
      L(
        trace(
          1,
          1,
          [23, 9, 16, 16, 18, 57, 94],
          [0, beat, 18, 7],
          [2, mid, 34],
          [2, word, 49, 8, 1],
          [3, vocals, 64, 22, 4],
          [0, touch, 26, 9, 4],
        ),
        [],
        7,
      ),
    ],
    [
      area(
        card(7, 5, [45, 6, 58, 50, 50, 12, 62, 41, 48], [1, beat, 89, 5], [2, a, 11]),
        5,
        19,
        14,
        [0, beat, 25, 7],
        [0, drive, 7],
      ),
      ring(kick, 58),
      glowRay(16),
      bloom(21),
      corners(39),
    ],
    { source: beat, every: 2, glide: 57 },
  ),
  scene(
    'Undertow',
    'Sing to lift a wave of blue fire',
    49,
    '060c47 1151e9 00bfed 18ffbc ddfca4',
    [
      L(
        emitter(
          13,
          beat,
          [41, 42, 87, 59, 67, 0, 100, 50, 55, 50, 81, 48],
          [1, level, 52],
          [4, a, 32],
          [0, tick, 21],
          [11, b, 16],
          [5, chord, 32],
          [8, vocals, -26, 20, 4],
          [2, word, -59, 7, 1],
          ...centered(9, touchX, 38),
          [11, touchY, -45, 4, 9],
        ),
        [
          card(
            12,
            3,
            [62, 54, 50, 42, 88, 50, 50, 18, 31],
            [3, beat, 46, 8],
            [2, mid, 5],
            [7, touch, 46, 9, 4],
          ),
        ],
      ),
      L(
        trace(
          0,
          0,
          [58, 11, 6, 34, 0, 7, 54, 50, 53, 50, 95, 25],
          [3, voice, 29],
          [6, snap, 39],
          [2, word, 51],
          [8, vocals, -26, 20, 4],
        ),
        [],
        1,
      ),
    ],
    [
      area(fx(9, [22, 52, 27], [0, bright, 32]), 2, 26, 46),
      area(card(35, 2, [45, 39, 50, 11, 55, 39], [2, build, 37]), 4, 24, 29),
      bloom(28),
      corners(39),
    ],
    { source: beat, every: 2, glide: 53 },
  ),
  scene(
    'Love letter',
    'A heart beats under the paint. Try drawing yours.',
    25,
    '1e0733 6e0abb c42a56 f45e26 fff0ac',
    [
      L(
        field(
          2,
          [55, 9, 38, 19, 41, 0, 100, 50, 50, 50, 99, 20],
          [11, beat, 80, 7],
          [3, voice, 55],
          [1, bass, 23],
        ),
        [card(31, 1, [20, 52, 44, 12, 77], [0, high, 33], ...centered(2, touchX, 70))],
      ),
      L(
        shape(
          8,
          [22, 31, 35, 56, 35, 2, 45, 50, 50, 50, 86, 58],
          [1, tick, 62],
          [6, mid, 47],
          [0, touchY, 63, 4, 9],
          [6, touch, 49, 9, 4],
        ),
        [],
        1,
      ),
    ],
    [
      stamp(
        area(fx(15, [100]), 7, 42, 41, [0, beat, 15, 8], [0, drive, 4]),
        (x, y) => (x * x + y * y - 0.72) ** 3 - x * x * y ** 3 < 0,
      ),
      card(33, 1, [37, 43, 54, 46, 29], [2, b, 32]),
      bloom(15),
      corners(42),
    ],
  ),
  scene(
    'Bumper cars',
    'Each clap shoots marbles into an invisible pinball table',
    55,
    '250569 0c35f1 e92c4e fbaa11 d7fc7e',
    [
      L(shape(4, [48, 9, 29, 43, 14, 57, 33], [1, beat, 49, 6], [3, change, 54]), [
        fx(10, [68, 45, 50, 50]),
      ]),
      L(
        emitter(
          15,
          beat,
          [47, 61, 27, 56, 14, 0, 82, 50, 83, 50, 44, 67],
          [0, snap, 18],
          [4, voice, 55],
          [5, tick, 27],
          [7, a, 39],
          [11, b, 35],
          ...centered(9, touchX, 48),
          [1, touchY, 36, 4, 9],
          [2, touch, 44, 9, 4],
        ),
        [trail(35, 50, 50, 88, 5, [2, mid, 4])],
        1,
      ),
    ],
    [area(fx(5, [23, 52, 51], [1, a, 29]), 6, 37, 7, [0, beat, 26, 6]), ring(kick, 56, 3), bloom(36)],
    { source: beat, glide: 42 },
  ),
  scene(
    'Spore print',
    'Clap to scatter seeds. Watch the spaces fill in.',
    84,
    '260216 ad1647 e99923 bdf838 fdf7ab',
    [
      L(
        emitter(
          12,
          beat,
          [48, 48, 34, 43, 29, 0, 100, 50, 50, 50, 61, 56],
          [7, b, 29],
          [8, a, 24],
          [4, mid, 52],
          [1, high, 41],
        ),
        [
          card(
            36,
            1,
            [54, 92, 27, 5, 38, 78],
            [0, beat, 38, 6],
            [2, drive, 45],
            [3, bass, 51],
            [2, touchY, 52, 4, 9],
            [4, touch, 41, 9, 4],
          ),
          card(20, 0, [50, 50], [1, voice, 13], ...centered(0, touchX, 60)),
        ],
      ),
    ],
    [
      fx(3, [50, 50, 50, 50], [0, beat, 11, 4, 0]),
      ring(beat, 52, 4),
      area(card(35, 1, [33, 41, 45, 49, 71, 52], [2, beat, 37, 7]), 3, 39, 42, [0, high, 21]),
      bloom(23),
      corners(43),
    ],
    { source: beat, glide: 41 },
  ),
  scene(
    'Storm eye',
    'The eye widens as the music builds',
    72,
    '0a062f 11399b 6f2fcf fb4159 fcb331',
    [
      L(
        field(
          2,
          [56, 6, 63, 22, 39, 60, 100, 50, 50, 50, 84, 11],
          [11, beat, 82, 6],
          [1, drive, 46],
          [5, build, 38],
          [3, vocals, 39, 23, 6],
        ),
        [fx(4, [73, 65, 50], [2, b, 4], ...centered(3, touchX, 90), ...centered(4, touchY, -90))],
      ),
      L(
        emitter(
          14,
          back,
          [35, 51, 19, 59, 56, 7, 82, 50, 50, 50, 99, 50],
          [2, drive, 58],
          [0, beat, 27, 6],
          [4, swell, 32],
          [1, low, 46],
          [5, bassHit, 35, 9, 0],
        ),
        [],
        7,
      ),
    ],
    [
      area(
        card(
          34,
          2,
          [72, 51, 53, 19, 50, 50, 58, 98],
          [1, beat, 47, 6],
          [2, a, 17],
          [3, touch, 48, 9, 4],
        ),
        6,
        49,
        12,
        [0, drive, -34],
        [0, build, 32],
      ),
      area(fx(5, [36, 52, 50], [1, a, 21]), 5, 13, 9, [0, drive, 47], [0, build, 22]),
      ring(back, 86),
      prism(4),
      bloom(19),
      corners(29),
    ],
    { source: back, glide: 65 },
  ),
  scene(
    'Laser tag',
    'Every beat cuts a new path through the shutters',
    43,
    '0d0234 5643e3 15d7e1 f94295 ffeed2',
    [
      L(trace(3, 1, [73, 11, 31, 63, 5, 8, 100], [2, high, 48], [3, a, 22], [5, keys, 33]), [
        trail(62, 68, 47, 98, 6, [1, beat, 27, 7], [2, b, 6], [3, touch, 38, 9, 4]),
        fx(6, [15, 12, 44]),
      ]),
      L(
        trace(
          10,
          0,
          [51, 13, 18, 53, 43, 0, 86, 50, 50, 50, 74, 23],
          [1, beat, 84, 1, 1],
          [4, pitch, 46],
          [2, drumHit, 52, 7, 1],
          [5, hat, 18],
          ...centered(9, touchX, 56),
        ),
        [fx(25, [8, 54, 64], [0, guitar, 43, 8, 2], [0, touchY, 34, 4, 9])],
        1,
      ),
    ],
    [
      stamp(
        area(
          card(7, 2, [47, 5, 57, 50, 50, 3, 11, 0, 50], [1, beat, 87, 6], [8, b, 6]),
          7,
          54,
          13,
          [2, a, 14],
          [0, drive, 5],
        ),
        (x, y) => Math.floor(4 * x + y) % 2 === 0,
      ),
      glowRay(22),
      bloom(29),
    ],
    { source: beat, steps: [0, 66, -28, 88, -90, 55, -44, 10], glide: 15 },
  ),
  scene(
    'Moon jelly',
    'Sing to move the lens through a cloud of lights',
    22,
    '141365 0d8fc1 88f5bf f235aa ffb589',
    [
      L(
        emitter(
          13,
          beat,
          [49, 39, 73, 81, 58, 42, 98, 50, 54, 55, 84, 44],
          [1, beat, 51, 6],
          [9, b, 29],
          [5, high, 47],
          [4, touch, 39, 9, 4],
        ),
        [fx(18, [33, 61])],
      ),
      L(
        shape(
          3,
          [31, 11, 32, 36, 29, 12, 100],
          [0, beat, 18, 7],
          [7, a, 29],
          [8, b, 17],
          [4, voice, 56],
          [3, touchX, 56, 4, 9],
        ),
        [fx(18, [14, 89])],
        8,
      ),
      L(
        trace(
          9,
          0,
          [28, 9, 12, 35, 17, 34, 83],
          [0, beat, 22, 7],
          [7, a, 29],
          [8, b, 17],
          [2, tick, 39],
          [2, touchY, 51, 4, 9],
        ),
        [],
        1,
      ),
    ],
    [
      area(
        fx(10, [88, 41, 50, 50], [2, a, 29], [3, b, 17]),
        5,
        39,
        23,
        [2, a, 29],
        [3, b, 17],
        [0, swell, 29],
      ),
      bloom(32),
      corners(40),
    ],
    { source: beat, glide: 85 },
  ),
  scene(
    'Slip gates',
    'Ride a twisting tunnel through a wall of light',
    19,
    '091147 10539c 04dcb9 d3d740 f96737',
    [
      L(
        shape(
          9,
          [54, 14, 46, 43, 48, 0, 94, 50, 50, 50, 92, 74],
          [1, high, 43],
          [4, b, 29],
          [0, mid, 29],
          [3, guitar, 15],
          [11, pick, -42, 9, 1],
          [2, touchY, 32, 4, 9],
        ),
        [trail(35, 61, 50, 85)],
      ),
      L(
        emitter(
          12,
          beat,
          [44, 65, 23, 49, 12, 25, 91, 50, 50, 50, 67, 50],
          [1, level, 27],
          [0, tick, 18],
          [10, drums, 18],
          [5, hat, 31],
          [2, touch, 43, 9, 4],
        ),
        [],
        1,
      ),
    ],
    [
      card(
        7,
        3,
        [47, 11, 58, 50, 50, 7, 14, 44, 47],
        [1, beat, 88, 6],
        [2, a, 15],
        [2, touchX, 32, 4, 9],
      ),
      area(fx(21, [30, 100]), 6, 36, 11, [0, beat, 40, 7], [2, b, 15]),
      area(card(35, 0, [43, 37, 57, 43, 47, 52], [2, voice, 29]), 1, 33, 27),
      prism(8),
      bloom(21),
    ],
    { source: beat, every: 2, glide: 63 },
  ),
  scene(
    'Pearl dive',
    'Clap to blow bubbles out of the waveform',
    70,
    '030f39 0753b0 19ffdc 9e8cfe ffd0a1',
    [
      L(field(0, [55, 8, 12, 18, 12, 0, 54], [1, swell, 26], [4, voice, 27]), [fx(18, [62, 90])]),
      L(
        material(
          emitter(
            13,
            beat,
            [72, 21, 34, 67, 19, 0, 100, 50, 88, 50, 19, 22],
            [0, beat, 22, 7],
            [1, level, 37],
            [4, mid, 38],
            [5, pitch, 35],
            [11, b, 10],
            [10, word, 69, 8, 0],
            [2, vocals, 49],
            [8, beat, -15, 10, 1],
            [11, touchY, -22, 4, 9],
            [2, touch, 42, 9, 4],
          ),
          1,
        ),
        [],
        1,
      ),
      L(
        trace(
          2,
          0,
          [64, 6, 9, 38, 0, 71, 52, 50, 84, 50, 87, 27],
          [3, bass, 34],
          [6, tick, 34],
          [8, beat, -15, 10, 1],
          [2, note, 40],
        ),
        [trail(38, 55, 50)],
        7,
      ),
    ],
    [
      area(card(31, 2, [13, 22, 51, 100, 64], [0, high, 18], ...centered(2, touchX, 54)), 1, 34, 46),
      ring(snap, 46, 0, 58, 81),
      bloom(30),
      corners(33),
    ],
  ),
  scene(
    'Party cannon',
    'Your clap launches a shower of foil',
    61,
    '2210a9 0de1d9 f83076 f59228 ffea96',
    [
      L(shape(2, [47, 7, 65, 16, 24, 0, 24], [3, beat, 51, 7], [6, drive, 18]), [
        fx(6, [23, 19, 32]),
        fx(18, [51, 69]),
      ]),
      L(
        material(
          emitter(
            15,
            beat,
            [66, 74, 27, 61, 24, 0, 100, 50, 85, 50, 48, 82],
            [7, a, 39],
            [4, air, 62],
            [0, beat, 21, 5],
            [1, bass, 26],
            [11, b, 16],
            ...centered(9, touchX, 44),
            [11, touchY, -72, 4, 9],
            [2, touch, 58, 4, 1],
          ),
          3,
        ),
        [],
        7,
      ),
    ],
    [
      area(fx(22, [22, 38, 50, 74], [0, kick, 28]), 2, 21, 35),
      card(33, 1, [23, 14, 34, 39, 12], [3, tick, 46]),
      corners(28),
    ],
    { source: beat, steps: [-91, 91, -34, 34, 0, -81, 81, 0], glide: 31 },
  ),
  scene(
    'Stardust',
    'Each note pulls a new constellation into orbit',
    67,
    '051239 2f1498 228bfd ec6579 fcebbb',
    [
      L(field(4, [39, 7, 51, 16, 23, 0, 52], [3, level, 34], [6, build, 39]), [
        fx(4, [88, 41, 50], [2, b, 3]),
      ]),
      L(
        material(
          emitter(
            14,
            beat,
            [56, 53, 51, 83, 38, 0, 100, 50, 50, 50, 57, 50],
            [0, beat, 39, 6],
            [1, bright, 42],
            [4, a, 28],
            [5, pitch, 26],
          ),
          2,
        ),
        [trail(38, 50, 49, 96, 0, [2, tick, 4])],
        1,
      ),
    ],
    [
      area(
        fx(
          10,
          [82, 29, 50, 50],
          [0, bass, -26],
          ...centered(2, touchX, 92),
          ...centered(3, touchY, -92),
          [1, touch, 43, 9, 4],
        ),
        3,
        39,
        41,
      ),
      glowRay(14),
      prism(5),
      bloom(31),
      corners(51),
    ],
    { source: beat, every: 2, glide: 59 },
  ),
  scene(
    'Sound barrier',
    'Sing to pull the lights over the mountains',
    4,
    '0d071f 700f85 f63f68 fd9d25 fcf8bc',
    [
      L(
        field(
          3,
          [52, 12, 29, 11, 36, 40, 62, 50, 50, 50],
          [3, drive, 59],
          [1, swell, 33],
          [4, pitch, 33],
          [5, note, 19, 19, 7],
        ),
      ),
      L(
        material(
          emitter(
            13,
            beat,
            [63, 17, 46, 61, 23, 0, 100, 50, 37, 50, 43, 34],
            [0, tick, 22],
            [1, voice, 71],
            [4, mid, 52],
            [5, b, 24],
            [8, vocals, -29, 22, 6],
            [10, word, 54, 9, 0],
          ),
          2,
        ),
        [fx(25, [7, 71, 54])],
        1,
      ),
      L(
        trace(
          13,
          0,
          [54, 16, 19, 20, 26, 5, 100, 50, 54, 50, 97, 67],
          [1, beat, 63, 5],
          [3, bass, 32],
          [3, low, 46],
          [2, drumHit, 58, 5, 0],
          [8, beat, -12, 7, 1],
          [9, b, 6],
          [4, high, 51],
          [9, touchX, 24, 4, 9],
          [8, touchY, -35, 4, 9],
          [4, touch, 53, 9, 4],
        ),
        [area(fx(14, [11, 81]), 4, 14, 33)],
        7,
      ),
    ],
    [bloom(29), corners(34)],
  ),
  scene(
    'Koi pond',
    'A clap sends ripples through a school of glowing scales',
    86,
    '041337 036573 66dc92 fa5424 fce390',
    [
      L(
        field(
          2,
          [62, 6, 42, 18, 32, 0, 76, 50, 50, 50, 97, 15],
          [11, beat, 79, 5],
          [1, drive, 41],
          [3, chord, 48],
        ),
        [fx(18, [21, 68])],
      ),
      L(
        material(
          emitter(
            14,
            beat,
            [55, 31, 35, 67, 46, 26, 91, 50, 50, 50, 32, 50],
            [0, level, 23],
            [4, mid, 51],
            [7, b, 17],
            [8, a, 24],
            [1, high, 47],
            [0, touchY, 37, 4, 9],
          ),
          3,
        ),
        [card(12, 3, [56, 50, 50, 36, 84, 50, 50, 17, 43], [2, bright, 7])],
        5,
      ),
      L(
        material(
          emitter(
            13,
            snap,
            [44, 28, 13, 66, 24, 9, 79, 50, 68, 50, 6, 26],
            [0, swell, 21],
            [4, tick, 38],
            ...centered(9, touchX, 42),
            [2, touch, 58, 9, 4],
          ),
          1,
        ),
        [],
        7,
      ),
    ],
    [
      fx(10, [50, 64, 50, 50], [0, beat, 30, 4, 0], [2, b, 23], [3, a, 18]),
      ring(beat, 91),
      area(card(35, 2, [62, 36, 53, 11, 36, 62], [2, snap, 29]), 3, 31, 37, [0, level, 26]),
      bloom(13),
      corners(53),
    ],
    { source: beat, every: 4, glide: 98 },
  ),
]

// Inspired by motion studies of the Cream of the Crop collection.
// Water strikes the layer at a point. Wake lets the moving picture disturb it too.
const water = (finish: number, v: number[], ...links: Patch[]) =>
  card(38, finish, v, [0, beat, 100, 3, 0], ...links)
const ripples = [
  scene(
    'Blue marble',
    'Clap to blow the globe apart. Hum to bend the rings.',
    36,
    '131570 0632e1 08e9f9 fc852e ffffc5',
    [
      L(field(3, [52, 9, 26, 29, 23, 0, 39], [3, swell, 46], [1, high, 41]), [fx(18, [38, 95])]),
      L(
        field(
          6,
          [39, 39, 49, 51, 21, 0, 94, 50, 50, 50, 58, 28],
          [0, beat, 21, 6, 0],
          [1, tick, 54],
          [4, voice, 66],
          [3, b, 17],
          [11, bass, 15],
          [4, touchX, 56, 4, 9],
          [2, touchY, 43, 4, 9],
          [11, touch, 32, 9, 4],
        ),
        [trail(18, 49, 52, 91)],
        1,
      ),
      L(trace(9, 1, [32, 7, 9, 37, 10, 12, 49], [0, beat, 16, 8], [3, mid, 42], [6, air, 47]), [], 7),
    ],
    [area(fx(22, [9, 53, 50, 54], [0, high, 23]), 1, 24, 14), ring(snap, 58), bloom(17), corners(39)],
  ),
  scene(
    'Quicksilver',
    'Each clap drops a pebble. Try a rolling drumbeat.',
    58,
    '10112c 00396b 62a896 ffa257 fff2d2',
    [
      L(field(1, [63, 9, 43, 34, 19, 1, 69], [3, mid, 55], [5, b, 11]), [
        fx(18, [49, 70]),
        fx(23, [17, 43, 71], [0, bright, 17]),
      ]),
      L(shape(6, [45, 16, 17, 42, 34, 0, 52], [1, voice, 65], [6, hit, 41]), [], 7),
    ],
    [
      water(
        1,
        [0, 85, 19, 71, 63, 97, 50, 50, 43, 14],
        [6, a, 39],
        [7, b, 29],
        [8, bass, 29],
        [3, beat, 28, 6, 0],
        [8, touchX, 48, 4, 9],
        [1, touchY, -56, 4, 9],
        [9, touch, 57, 9, 4],
      ),
      fx(10, [48, 78, 50, 50], [0, beat, 31, 5, 0], [2, a, 39], [3, b, 29]),
      area(card(31, 2, [18, 25, 75, 87, 46], [0, high, 18]), 4, 18, 42),
      fx(13, [0, 64, 42, 50]),
      bloom(19),
      corners(44),
    ],
    { source: beat, glide: 30 },
  ),
  scene(
    'Light harp',
    'Sing to bend the strings. Clap to swing the entire rack.',
    71,
    '39045c fc2368 fc9045 b6ff7d 32e3ff',
    [
      L(
        field(
          7,
          [53, 29, 32, 55, 42, 0, 100, 50, 49, 50, 40, 31],
          [3, beat, 24, 6, 0],
          [1, level, 43],
          [4, voice, 51],
          [9, b, 6],
          [11, keys, 32],
          [5, drumHit, 21, 5],
        ),
        [trail(14, 48, 50, 96, 3, [1, mid, 8])],
      ),
      L(
        trace(
          0,
          0,
          [60, 4, 7, 36, 8, 0, 31, 50, 76, 50, 95, 43],
          [3, mid, 41],
          [6, snap, 58],
          [6, touch, 56, 9, 4],
        ),
        [
          card(30, 0, [71, 75, 12, 53, 33], [0, beat, 22], ...centered(3, touchX, 70), [
            1,
            touchY,
            -64,
            4,
            9,
          ]),
        ],
        1,
      ),
    ],
    [
      fx(3, [46, 50, 50, 50], [0, kick, 16, 5, 0]),
      area(card(32, 2, [58, 50, 50, 64, 50, 50, 63], [1, a, 10]), 2, 16, 27),
      prism(7),
      bloom(46),
      corners(37),
    ],
    { source: snap, glide: 63 },
  ),
  scene(
    'Foxfire',
    'Clap to unfold a pair of fiery wings.',
    91,
    '1f053d 7c0437 fe3910 ffb00c fffff6',
    [
      L(
        material(
          emitter(
            12,
            beat,
            [43, 48, 41, 42, 37, 0, 100, 33, 55, 50, 87, 47],
            [7, a, 20],
            [8, b, 26],
            [1, bass, 43],
            [9, bright, 37],
            [4, touchY, 56, 4, 9],
          ),
          0,
        ),
        [
          card(
            12,
            3,
            [69, 71, 46, 51, 97, 43, 51, 36, 61],
            [1, snap, 32],
            [3, level, 26],
            [7, touch, 44, 9, 4],
          ),
          card(20, 0, [50, 50], ...centered(0, touchX, 60)),
        ],
      ),
      L(
        trace(12, 0, [42, 0, 14, 36, 31, 8, 74], [1, beat, 95, 1, 0], [4, voice, 64]),
        [card(20, 0, [50, 50])],
        7,
      ),
    ],
    [
      fx(3, [48, 50, 50, 50], [0, beat, 19, 6, 0]),
      card(33, 0, [41, 37, 21, 74, 61], [2, high, 53]),
      area(fx(26, [17, 27, 25], [0, voice, 31]), 3, 27, 37),
      bloom(29),
      corners(41),
    ],
    { source: beat, glide: 46 },
  ),
  scene(
    'Candy coil',
    'The low notes tie a knot. High sounds pull it apart.',
    54,
    '18056e e32ead fe745f f7ca60 1de5e6',
    [
      L(
        field(
          8,
          [43, 49, 38, 56, 29, 0, 100, 50, 50, 50, 64, 40],
          [4, bass, 66],
          [0, beat, 21, 7, 0],
          [1, tick, 45],
          [9, a, 21],
          [3, b, 14],
          [11, low, 16],
          [5, pick, 24, 7, 0],
          [4, touchY, 49, 4, 9],
        ),
        [trail(27, 44, 59, 91, 8, [3, tick, 27], [0, touch, 39, 9, 4])],
      ),
      L(
        trace(
          6,
          1,
          [39, 38, 8, 41, 11, 1, 38],
          [0, level, 34],
          [6, high, 51],
          [2, strings, 31],
          [3, guitar, 42],
        ),
        [],
        1,
      ),
    ],
    [
      card(
        34,
        0,
        [73, 60, 54, 4, 50, 50, 68, 53],
        [1, kick, 39, 4],
        [7, build, 32],
        [3, touchX, 57, 4, 9],
      ),
      area(card(35, 0, [53, 27, 43, 26, 57, 44], [2, voice, 41]), 1, 22, 31),
      glowRay(13),
      bloom(24),
    ],
    { source: beat, every: 2, glide: 90 },
  ),
  scene(
    'Flashbulb',
    'Each clap stamps the next frame of a moving comic.',
    29,
    '0a072b 3821b5 ff074b ffb916 fff792',
    [
      L(
        shape(
          3,
          [77, 16, 47, 46, 56, 4, 100],
          [3, voice, 42],
          [1, mid, 66],
          [4, beat, 44, 7],
          [7, a, 19],
          [8, b, 17],
        ),
        [fx(29, [58, 66, 56, 57])],
      ),
      L(
        trace(4, 1, [63, 13, 32, 56, 0, 0, 68, 50, 75], [1, tick, 77], [6, level, 28]),
        [fx(11, [13, 21, 51, 47])],
        5,
      ),
    ],
    [
      card(6, 1, [14, 23, 26], [2, a, 24]),
      fx(3, [52, 50, 50, 50], [0, beat, 18, 7, 0], [1, b, 6]),
      fx(24, [6, 61, 91], [0, high, 15]),
      fx(14, [6, 88], [0, touch, 29, 9, 4]),
      card(37, 0, [42, 59, 29, 4, 71], [0, high, 34], [2, beat, 34, 6], ...centered(1, touchX, 80), [
        0,
        touchY,
        49,
        4,
        9,
      ]),
      area(fx(15, [100]), 5, 13, 6, [2, a, 37], [3, b, 26], [0, swell, 23]),
      corners(22),
    ],
    { source: beat, steps: [-76, 65, 87, -5, 29, -91, 0, 85], glide: 15 },
  ),
  scene(
    'Oil slick',
    'Whistle to tint the surface. A clap sends waves across it.',
    81,
    '14053b 16329d 1cf2b4 fb30a8 ffe395',
    [
      L(
        field(
          2,
          [59, 9, 27, 27, 22, 0, 69, 50, 50, 50, 89, 12],
          [11, kick, 79],
          [5, pitch, 39],
          [3, mid, 31],
        ),
      ),
      L(
        trace(1, 0, [36, 19, 23, 31, 21, 0, 100], [0, beat, 22, 6, 0], [4, bright, 56], [3, voice, 56]),
        [area(fx(9, [28, 19, 51]), 1, 29, 31)],
        1,
      ),
    ],
    [
      water(2, [0, 71, 33, 83, 79, 95, 50, 50, 46, 74], [6, b, 33], [7, a, 33], [8, level, 37]),
      fx(
        10,
        [46, 64, 50, 50],
        [0, beat, 23, 6, 0],
        ...centered(2, touchX, 94),
        ...centered(3, touchY, -94),
        [0, touch, 41, 6, 11],
      ),
      bloom(15),
      corners(54),
    ],
    { source: beat, every: 2, glide: 79 },
  ),
  scene(
    'Star drive',
    'Push a spiral galaxy through a curving tunnel.',
    63,
    '27014d 2a38da 559bfa eb6f3b fff4a4',
    [
      L(
        field(
          9,
          [55, 12, 53, 51, 63, 0, 100, 50, 50, 50, 42, 39],
          [0, beat, 23, 5, 0],
          [3, b, 19],
          [1, bass, 71],
          [4, swell, 25],
          [11, tick, 29],
          [5, keys, 23, 26, 7],
          [10, low, 56],
        ),
        [trail(34, 73, 47, 96, 7, [2, mid, 13], [1, bassHit, 26, 8, 1], [0, touch, 33, 9, 4])],
      ),
      L(shape(0, [42, 15, 43, 27, 23, 27, 34], [3, high, 56], [6, kick, 37], [6, hat, 34]), [], 7),
      L(
        trace(
          0,
          5,
          [52, 21, 12, 74, 17, 63, 0, 50, 52, 50, 86, 22],
          [6, drums, 53, 6, 1],
          [2, drumHit, 54, 5, 0],
        ),
        [],
        1,
      ),
    ],
    [
      area(
        card(
          7,
          4,
          [62, 5, 58, 50, 50, 12, 79, 86, 52],
          [1, beat, 91, 4],
          [2, a, 13],
          [8, b, 12],
          [5, touchX, 31, 4, 9],
          [1, touchY, 58, 8, 18],
        ),
        6,
        39,
        19,
        [0, beat, -36, 5, 0],
      ),
      card(30, 2, [21, 28, 11, 54, 81], [0, high, 59]),
      prism(6),
      bloom(32),
    ],
    { source: beat, every: 4, glide: 78 },
  ),
  scene(
    'Night garden',
    'Snap to open the petals. Low notes grow new veins.',
    9,
    '020532 0a504f 10eb88 d8d272 ff56a4',
    [
      L(
        shape(
          7,
          [54, 35, 49, 41, 35, 5, 92],
          [3, voice, 44],
          [7, b, 23],
          [4, beat, 43, 7],
          [11, low, -41],
          [11, touchY, 51, 4, 9],
        ),
        [
          card(
            36,
            2,
            [75, 83, 36, 14, 68, 87],
            [2, mid, 51],
            [0, snap, 23],
            [4, bassHit, 17, 9, 0],
            [3, touch, 32, 9, 4],
          ),
          fx(27, [27, 55, 35]),
        ],
      ),
      L(
        trace(11, 1, [47, 21, 18, 42, 39, 7, 97], [1, beat, 76, 2], [2, tick, 45], [4, guitar, 53]),
        [trail(63, 58, 49, 98, 12, [1, high, 19])],
        7,
      ),
    ],
    [
      fx(5, [20, 53, 51], [1, a, 17], [0, touchX, 38, 4, 9]),
      fx(4, [48, 56, 50], [0, beat, 27, 7, 1]),
      area(card(35, 2, [54, 24, 51, 51, 61, 66], [2, bass, 35]), 1, 26, 31),
      bloom(18),
      corners(45),
    ],
    { source: snap, glide: 67 },
  ),
  scene(
    'Deep end',
    'A bass hit pulls the floor out from under the water.',
    49,
    '060425 103265 01adaf f26351 f5df86',
    [
      L(field(5, [62, 9, 31, 33, 41, 68, 81], [4, high, 48], [1, drive, 22], [2, low, 12, 16, 6])),
      L(
        material(
          emitter(
            15,
            snap,
            [67, 49, 27, 61, 14, 0, 100, 50, 78, 50, 24, 77],
            [7, a, 27],
            [4, mid, 42],
            [11, touchY, -69, 4, 9],
          ),
          1,
        ),
        [],
        1,
      ),
    ],
    [
      water(
        0,
        [0, 95, 23, 96, 71, 100, 50, 50, 61, 53],
        [6, a, 28],
        [7, b, 31],
        [4, shine, 17],
        [9, keys, 25, 17, 4],
      ),
      card(7, 1, [64, 12, 54, 50, 50, 9, 24, 37, 53], [1, beat, 85, 5], [2, b, 18]),
      area(fx(8, [17, 22, 53, 50, 50, 34, 51, 50], [0, bass, 43], [1, touchX, 57, 4, 9]), 6, 38, 21, [
        0,
        beat,
        36,
        6,
        0,
      ]),
      fx(25, [5, 42, 43], [0, snap, 31]),
      fx(24, [0, 38, 91], [0, pitch, 19], [1, beat, 29, 6]),
      area(fx(21, [12, 91], [0, snap, 31], [0, touch, 28, 9, 4]), 2, 29, 39),
      fx(23, [17, 39, 74]),
      glowRay(18),
      bloom(21),
      corners(47),
    ],
    { source: beat, glide: 58 },
  ),
]
// Offbeat. Each Field has a direct frequency or waveform response as
// well as the ordinary editable links, so it also works by itself.
export const offbeat = [
  scene(
    'Block party',
    'Clap to raise the skyline. Drums switch on the windows.',
    24,
    '0c0731 352592 009fda f3346b ffc54a',
    [
      L(
        field(
          10,
          [61, 12, 22, 26, 63, 0, 100, 50, 50, 50, 84, 26],
          [1, drive, 51],
          [2, beat, 54, 9, 1],
          [4, b, 26],
          [11, drums, 65, 9, 1],
          [5, keys, 6, 44, 19],
          [3, low, 26],
          [3, touchX, 48, 4, 9],
          [2, touchY, 58, 4, 9],
          [11, touch, 46, 9, 4],
        ),
      ),
    ],
    [area(fx(22, [2, 27, 50, 50], [0, keyHit, 26, 8, 0]), 1, 42, 22), bloom(12, 19), corners(32)],
  ),
  scene(
    'Long shadows',
    'Hum to lift the sun. Clap to throw the hills into relief.',
    71,
    '181336 4c2347 b93c41 ff8834 ffe1a2',
    [
      L(
        field(
          11,
          [50, 27, 27, 27, 51, 0, 100, 50, 50, 50, 87, 46],
          [1, drive, 44],
          [2, voice, 36, 26, 6],
          [2, beat, 26, 12, 2],
          [3, beat, 52, 12, 1],
          [11, vocals, 10, 33, 12],
          [4, low, 37],
          [4, touchX, 47, 4, 9],
          [3, touchY, 51, 4, 9],
          [11, touch, -18, 12, 27],
        ),
      ),
    ],
    [area(fx(25, [4, 51, 17], [0, pick, 37], [2, guitar, 33]), 1, 67, 17), corners(14)],
  ),
  scene(
    'Switchboard',
    'Make the beads jump. Each beat switches the tracks.',
    82,
    '052436 00d8c7 ff3e12 ffac11 fff7e5',
    [
      L(
        field(
          12,
          [59, 26, 24, 50, 48, 0, 100, 50, 50, 50, 72, 52],
          [2, beat, 64, 10, 1],
          [3, a, 46],
          [1, bass, 46],
          [11, snap, 44, 6, 0],
          [4, keys, 44],
          [9, b, 5],
          [3, touchX, -47, 4, 9],
          [4, touchY, 44, 4, 9],
          [11, touch, 44, 9, 4],
        ),
      ),
    ],
    [fx(10, [48, 66, 50, 50], [0, drumHit, 13, 7, 1], [2, b, 18]), corners(12)],
    { source: beat, steps: [-72, -14, 67, 28, 96, -41, 29, -95], glide: 22 },
  ),
  scene(
    'Glassworks',
    'Each note lights a different pane. Sing to soften the glass.',
    65,
    '110927 15319c 06ac92 e32b6b ffc138',
    [
      L(
        field(
          13,
          [53, 26, 53, 19, 37, 0, 100, 50, 50, 50, 87, 36],
          [0, beat, 5, 11, 2],
          [1, drive, 46],
          [2, high, -39],
          [3, beat, 54, 9, 1],
          [4, vocals, 58],
          [11, shine, 62],
          [2, touchX, -48, 4, 9],
          [11, touchY, 56, 4, 9],
        ),
      ),
    ],
    [
      fx(9, [2, 34, 23], [0, voice, 46, 17, 5], [0, touch, 19, 9, 4]),
      ring(bassHit, 54, 0, 42, 61),
      area(fx(22, [6, 31, 46, 38], [0, keys, 38]), 1, 36, 24),
      bloom(15),
      corners(47),
    ],
  ),
  scene(
    'Live wire',
    'Clap to pull the ends apart. Sing to draw lightning.',
    51,
    '150242 4d0aff 3285ff 16fdaa f72ba7',
    [
      L(
        field(
          14,
          [50, 27, 29, 36, 82, 0, 100, 50, 50, 50, 83, 35],
          [2, beat, 68, 8, 0],
          [3, beat, 47, 11, 2],
          [4, vocals, 38],
          [11, high, 61],
          [1, guitar, 57],
          [9, b, 7],
          [5, keys, 18, 24, 9],
          [3, touchX, 51, 4, 9],
          [2, touchY, 52, 4, 9],
        ),
      ),
      L(
        material(
          emitter(
            12,
            snap,
            [45, 54, 0, 39, 28, 0, 77, 50, 50, 50, 34, 42],
            [7, a, 21],
            [8, b, 11],
            [10, drumHit, 54],
            [2, touch, 54, 9, 4],
          ),
          3,
        ),
        [],
        1,
      ),
    ],
    [area(fx(17, [6, 42, 46], [0, pick, 44]), 4, 21, 31), bloom(27, 33), corners(33)],
    { source: snap, glide: 25 },
  ),
  scene(
    'Wet paint',
    'Watch yellow drums and blue bass mix into green. Sing to soak the page.',
    38,
    'f21b57 ffe019 1d49dc 009e87 9723ca',
    [
      L(
        linkBrushes(
          field(
            15,
            [50, 32, 0, 12, 50, 0, 100, 50, 50, 50, 54, 42, 50, 39, 0, 52],
            [2, beat, 65, 4, 0],
            [2, hit, 28, 4, 0],
            [3, vocals, 46, 18, 2],
            [3, voice, 32, 9, 1],
            [4, bassHit, 63, 14, 0],
            [4, pick, -63, 13, 0],
            [12, drumHit, 61, 8, 1],
            [12, keys, -48, 12, 3],
            [13, bassHit, 53, 7, 0],
            [13, word, 39, 6, 1],
            [14, beat, 74, 5, 0],
            [14, high, 33, 4, 1],
            [15, hat, 41, 6, 2],
            [11, drive, 27],
            [1, bright, 19],
            [5, touchX, 67, 4, 9],
            [15, touchY, 43, 4, 9],
            [10, touch, -48, 19, 4],
          ),
        ),
      ),
    ],
    [corners(9)],
  ),
]
// The path and ride controls are shared. The three shape controls
// change with the scenery, and every link remains editable in Make.
const fly = (mode: number, values: number[], ...links: Patch[]) =>
  L(card(FLIGHT, mode, values, ...links))
const fixedCubes = (values: number[], ...links: Patch[]) => {
  const layer = fly(0, values, ...links)
  layer.source.motion = 1
  return layer
}
export const premieres = [
  scene(
    'Copper maze',
    'Fly through a still lattice. Drums light the edges and beats push you forward.',
    29,
    '092844 26708c 6c959c d59668 ffd89b',
    [
      fixedCubes(
        [46, 43, 78, 65, 21, 0, 100, 50, 50, 50, 64, 87, 65, 76, 24, 65],
        [1, beat, 41, 6, 0],
        [5, word, 12],
        [14, drumHit, 54, 4, 0],
        [14, high, 21],
        [15, swell, 20],
        [5, touchX, 25, 4, 9],
        [0, touchY, 34, 9, 25],
        [15, touch, -56, 12, 22],
      ),
    ],
    [bloom(29, 37), corners(27)],
  ),
  scene(
    'Prism weather',
    'Sing to pull color through the clouds. Each beat lights their edges.',
    51,
    '110d42 4a3af5 e31f90 ff7521 fff88c',
    [
      fly(
        1,
        [51, 33, 30, 63, 49, 0, 100, 50, 50, 50, 67, 53, 58, 83, 21, 41],
        [1, beat, 54, 5, 1],
        [2, bass, 29],
        [3, strings, 33],
        [4, vocals, 45, 16, 2],
        [5, word, 16],
        [5, b, 11],
        [14, beat, 66, 5, 0],
        [15, keys, 43],
        [3, touchX, -49, 4, 9],
        [4, touchY, 42, 9, 17],
        [15, touch, -28, 11, 15],
      ),
    ],
    [bloom(24, 38), corners(23)],
  ),
  scene(
    'Giant steps',
    'A canyon made of sound. Bass lifts the stone and drums light the seams.',
    83,
    '131336 2b416a 238982 ff8743 ffe69d',
    [
      fly(
        2,
        [57, 49, 53, 32, 28, 0, 100, 50, 50, 51, 70, 45, 22, 92, 23, 28],
        [1, beat, 42, 7, 0],
        [2, low, 48],
        [3, hat, 51],
        [4, vocals, 37],
        [14, drumHit, 71, 6, 1],
        [15, bright, 26],
        ...centered(9, touchX, 20),
        [4, touchY, 48, 4, 9],
        [0, touch, -21, 12, 28],
      ),
    ],
    [bloom(20, 52), corners(25)],
  ),
  scene(
    'Ghost tide',
    'Drift through cool vapor. The voice stirs the mist and synths part it.',
    13,
    '040d21 084568 16b4c1 e1fff4 f090d9',
    [
      fly(
        1,
        [66, 21, 44, 15, 26, 0, 100, 50, 50, 49, 52, 68, 91, 69, 22, 59],
        [1, drive, 39],
        [2, vocals, 35],
        [3, beat, 48, 9, 1],
        [4, keys, 62],
        [5, b, 7],
        [14, high, 45, 3, 1],
        [14, hit, 31],
        [5, touchX, 37, 4, 9],
        [2, touchY, -38, 9, 14],
        [3, touch, 44, 10, 22],
      ),
    ],
    [bloom(18, 54), corners(31)],
  ),
  scene(
    'Signal silk',
    'Watch a voice wrinkle the curtains. The drums light up each fold.',
    21,
    'f42c58 ff9124 691dff 00d2e3 fb2c87',
    [
      fly(
        3,
        [47, 34, 36, 45, 51, 0, 100, 50, 50, 50, 70, 49, 53, 88, 25, 56],
        [1, beat, 36, 8, 0],
        [2, vocals, 38],
        [3, high, 37],
        [4, b, 24],
        [14, drumHit, 56, 5, 1],
        [14, word, 34],
        [3, touchX, 41, 4, 9],
        [4, touchY, -42, 4, 9],
        [0, touch, 24, 14, 26],
      ),
    ],
    [bloom(16, 58), corners(39)],
  ),
  scene(
    'Breakaway',
    'The beat scatters a matrix of glass bricks. Bass pulls them together.',
    9,
    '0c0420 31135e dc286d 3c7ddd 63feee',
    [
      fly(
        0,
        [58, 61, 22, 14, 76, 0, 100, 50, 50, 50, 37, 91, 51, 95, 29, 17],
        [1, kick, 36, 6, 1],
        [2, low, 61],
        [3, hat, 63, 4, 0],
        [4, beat, 23, 9, 1],
        [5, keys, 18],
        [14, snap, 68, 5, 1],
        [14, beat, 27],
        [4, touchX, -62, 7, 20],
        [2, touchY, 54, 7, 20],
        [3, touch, 43, 9, 4],
      ),
    ],
    [bloom(32, 38), prism(9), corners(37)],
  ),
]
// The first effect in each of these one-layer presets is the experiment.
// Cues and lesson text are library metadata, never extra scene state.
export const lessons = [
  {
    ...scene(
      'Time loom',
      'Watch each new slice of silk push the older colors to the right.',
      46,
      '210a61 12c3e6 ffba58 ef1867 52009d',
      [
        L(
          trace(
            8,
            0,
            [66, 52, 48, 34, 48, 0, 100, 50, 50, 54, 100, 32],
            [3, bass, 58],
            [4, swell, 40],
            [5, a, 59],
            [2, high, 37],
          ),
          [
            card(
              30,
              1,
              [35, 50, 11, 46, 7],
              [0, beat, 52, 9, 1],
              [2, mid, 33],
              [3, b, 26],
              ...centered(1, touchX, 84),
              [2, touchY, 48, 4, 9],
            ),
            card(32, 0, [62, 60, 51, 98, 50, 50, 52], [1, kick, 9, 6, 1], [6, touch, 31, 9, 4]),
            fx(4, [66, 36, 50], [0, swell, 19], [3, b, 16], [4, bass, 12]),
          ],
        ),
      ],
      [bloom(26), corners(35)],
      { source: snap, steps: [0, 63, 12, 85, 35, 100, 50, 22], glide: 22 },
    ),
    tip: 'Scan remembers a slice of Silk. Switch Columns to Rings and watch where the next beat goes.',
  },
  {
    ...scene(
      'Star struck',
      'Clap to send a five-pointed ripple through the rings.',
      57,
      '4e2187 b90a69 ff552c fbd069 fff9d9',
      [
        L(
          shape(
            4,
            [52, 24, 18, 37, 9, 0, 100, 50, 50, 50],
            [2, swell, 28],
            [3, mid, 52],
            [1, bass, 53],
            [5, b, 25],
            [4, touchX, 74, 4, 9],
            [2, touchY, 36, 4, 9],
          ),
          [
            card(
              28,
              5,
              [0, 72, 68, 55, 76, 50, 50, 74, 2, 50],
              [0, beat, 100, 0, 0],
              [9, a, 33],
              [0, touch, 54, 1, 0],
            ),
            fx(33, [47, 31, 46, 56, 20], [2, bright, 44], [0, high, 39]),
          ],
        ),
      ],
      [bloom(30, 52), corners(40)],
      { source: beat, steps: [0, 42, 85, 50, 100, 29, 75, 10], glide: 7 },
    ),
    tip: 'Tap Send wave to launch a star. Change it to a triangle and try again.',
  },
  {
    ...scene(
      'Ghost garden',
      'A voice opens the petals. Bass leaves a spiral of afterimages.',
      71,
      '162494 04deac f9e655 01b9ed 7c20ce',
      [
        L(
          trace(
            9,
            8,
            [46, 39, 58, 31, 36, 0, 100, 62, 50, 50, 98, 22],
            [0, beat, 19, 8, 0],
            [3, vocals, 75],
            [4, high, 52],
            [5, b, 31],
            [2, mid, 51],
          ),
          [
            card(
              12,
              2,
              [42, 87, 68, 13, 62],
              [1, bass, -56],
              [2, a, 29],
              [4, hit, 48, 5, 1],
              [3, touchY, 44, 4, 9],
              [0, touch, 26, 9, 4],
            ),
            fx(5, [23, 57, 52], [1, b, 5], [3, swell, 6], [0, touchX, 46, 4, 9]),
          ],
        ),
      ],
      [fx(33, [77, 35, 41, 52, 41], [2, bright, 48], [0, beat, 16]), bloom(43), corners(36)],
      { source: kick, steps: [-85, 70, -32, 93, -60, 100, -72, 50], glide: 23 },
    ),
    tip: 'Feedback keeps old petals. Lower Decay to shorten the trail, then raise it to paint with light.',
  },
]
// The first preset also opens on a fresh launch.
export const studies = [
  originals[0], // Hyperbloom
  afterHours[0],
  ...premieres,
  ...lessons,
  ...offbeat,
  ...ripples,
  ...afterHours.slice(1),
  ...originals.slice(1),
]
