import {
  block,
  newLink,
  BOUNCE,
  catalog,
  name,
  type Block,
  type Scene,
  FLIGHT,
  maskNames,
  sources,
  waveNames,
  feeds,
  blends,
  blocks,
  hiddenControl,
  isParticle,
  isPath,
  fixedCubeControl,
} from './rack.ts'

// One vocabulary for the chooser, the library and the printable tool guide.
// Describe the visible result first, then a useful experiment.
const descriptions: Record<string, string> = {
  Plasma: 'Broad streams of color flow into one another. Try Swell on Bend.',
  Marble: 'Fine mineral veins catch the light. Raise Detail for closer ridges.',
  Ink: 'Dye keeps flowing after a sound. Fill adds ink and Stir pushes it through the pool.',
  Aurora: 'Light curtains dance over distant hills and water. Let a voice change Bend.',
  Mist: 'Layers of fog fold into each other. Try a slow LFO on Detail.',
  Geode: 'A repeating crystal grows facets inside facets. Bend turns the folds.',
  Globe: 'A sphere of beads follows the spectrum. Turn Tilt to see the far side.',
  Pendulum: 'Swing the beads into sweeping arcs. Try a long trail with Feedback.',
  Torus: 'Drag to tilt a ring of beads. Link Twist to the bass.',
  Galaxy: 'Spiral arms of stars react to different frequencies. Try a slow change in Density.',
  Skyline: 'One frequency lifts each tower. Drag to raise a wave of buildings.',
  Ridgelines: 'Layers of mountains follow the waveform. Try a voice on the Sun.',
  Tracks: 'Beads slide along rails. Use a Stepper on Switch to change their path.',
  Mosaic: 'A wall of colored glass catches the beat. Raise Bevel to lift the edges.',
  Arc: 'Lightning jumps across a gap. Let claps grow more Forks.',
  Watercolor: 'Five brushes fling wet pigment. Tilt steers the drips and Water wakes the dry paint.',
  Grid: 'Follow lit lanes into a tunnel. Bend twists the lanes and Drift moves the vanishing point.',
  Stars: 'Layers of tiny lights fly past. Raise Detail for a denser sky.',
  Prism: 'A spinning crystal folds light around its center. Try sharp hits on Detail.',
  Jelly: 'Soft reflective blobs stretch and merge. Try pulling one across the picture.',
  Orbits: 'Rippling rings travel outward. Use Drift to move the center.',
  Shards: 'Faceted sparks turn as they fly past. Try a little angular Smear.',
  Lanterns: 'Floating lights each follow a band of sound. Try linking Count to Swell.',
  Petals: 'A spray of petals blooms with the spectrum. Spread opens the flower.',
  Sparks: 'Scatter bright marks across the frame. Try Feed and Decay on Feedback for tails.',
  Weave: 'Crossing strands braid bands of sound. Link Twist to a drum.',
  Streamers: 'A fleet of curved threads trails through space. Spread separates their paths.',
  Fountain: 'Frequency bands throw long arcs into the air. Try bass on Spread.',
  Fireworks: 'Hits burst into shells of sparks. Set Stream to zero for bursts alone.',
  Riptide: 'The waveform sprays particles in two directions. Rotate Angle to redirect them.',
  Cyclone: 'Two streams spiral toward the middle. Let a sustained note change Curl.',
  Pinballs: 'Watch particles bounce off walls and a hidden ball. Try changing Gravity.',
  Line: 'Trace the sound across the screen. Choose a single instrument under Draw from.',
  Circle: 'Wrap the wave or spectrum around a ring. Raise Gain to grow spikes.',
  Ribbon: 'A glowing strip thickens around the wave. Try vocals as the input.',
  Dots: 'Sample the wave as a row of lights. Turn up Width for taller dots.',
  Bars: 'Columns grow from the baseline. Try the bass spectrum or a drum waveform.',
  Fill: 'Fill the area from the baseline to the trace. Try using the result as a Mask layer.',
  Spiral: 'Wind the signal around a moving spiral. Try a small Repeat and a strong Gain.',
  'Scope XY': 'Plot the signal against a delayed copy. Choose Left or Right for a stereo scope.',
  Silk: 'Three fabric ribbons flutter with the waveform. Fold changes the shape.',
  Halo: 'Waveform braids circle a crown of spectrum spikes. Raise Spokes for finer strands.',
  Knot: 'A pen draws a looping knot. Try Step to move one pose per hit.',
  Comet: 'One pen follows a curling tail. Coast lets strong hits carry it farther.',
  Sway: 'A pen weaves across the stage. Choose a sound to bend the line.',
  Terrain: 'Each new trace becomes a mountain ridge. Raise Crossbars to connect the ridges.',
  'Glyph rain': 'Recent sound becomes falling letters or digits. Try drum hits on Value.',
  'Type wave': 'Write the sound in letters or digits. Try “Make a big meter” for one large number.',
  Cubes: 'Drag to steer between blocks. Fixed holds them still while the music drives the lights.',
  Clouds: 'Drag to part the mist or link Clearing to a voice to open a path.',
  Basalt: 'A canyon of rock columns grows with the spectrum. Raise Height for taller peaks.',
  Veils: 'The waveform wrinkles sheets of light. Try a slow LFO on Clearing.',

  Transform: 'Move, turn or zoom the picture. Try a slow LFO on X.',
  Swirl: 'Twist around a point. Link Center X to a slow LFO to move the swirl.',
  Kaleidoscope: 'Fold the picture into a rosette. Drag sideways to turn the slice or up to move its center.',
  Tile: 'Repeat a grid of copies. Reflect makes neighboring edges meet.',
  Tunnel: 'Drag to steer through the passage. Try Bends to turn corners or Vault for ribs.',
  Ripple: 'Send a continuous train of waves from a point. Use Shockwave for separate hits.',
  Liquid: 'Bend the picture in smooth waves. Try a low Speed for a slow underwater sway.',
  Lens: 'Magnify or pinch around a point. Bulge at 50% is neutral.',
  Displace: 'Use the actual wave or spectrum to bend the image. Rotate Angle to aim the bend.',
  Feedback: 'Bring back the last frame. Decay sets trail length and Flow curls the trails around edges.',
  Color: 'Shift every hue together. Move Cycle away from 50% to keep the colors turning.',
  Posterize: 'Reduce the picture to steps of color. Lower Levels for bolder bands.',
  Invert: 'Reverse the colors. Try applying it only inside a painted mask.',
  Bloom: 'Spread soft light from bright marks. Threshold chooses what glows.',
  'RGB split': 'Separate red and blue fringes. Use Radial to pull them away from the center.',
  Blur: 'Soften fine marks and edges. Put it before Feedback for soft trails.',
  Vignette: 'Darken the outer corners to draw attention inward. Radius changes the opening.',
  Mirror: 'Reflect a side of the picture. Offset moves the seam and Both folds two axes.',
  Pixelate: 'Group pixels into square blocks. Try a sharp hit on Block size.',
  Rays: 'Stretch light outward from a point. Move Center X and Y to aim the rays.',
  Threshold: 'Keep only the brightest areas. Raise Softness for a gentler cutoff.',
  Palette: 'Map brightness to the scene colors. Try Offset to move through the swatches.',
  Smear: 'Drag streaks along one direction. Angle steers the motion blur.',
  Vortex: 'Break up the image with turbulent eddies. Try it before Feedback to fray the trails.',
  Contour: 'Keep outlines where brightness changes. Try it before Bloom.',
  Shockwave: 'Launch one expanding front per hit. Try Star and use Send wave to test.',
  Relief: 'Light the slopes of the picture like an engraving. Angle moves the lamp.',
  Scan: 'Carry a thin strip of the image through time. Slice chooses which strip to remember.',
  Refraction:
    'Use the picture to bend itself. Glass follows edges, Current follows color and Prism splits light.',
  Echo: 'Overlay a turned copy of this same frame. Try Difference to keep only the mismatches.',
  'Edge light':
    'Neon traces both sides of a line. Halo lights the outside and Etch keeps the bright side.',
  Infinity: 'Nest shrinking copies around a point. Speed at 50% holds the zoom.',
  Glaze: 'Turn bright ridges into a reflective surface. Gloss sharpens the highlights.',
  Culture: 'Bright marks seed a living pattern. Try a thin line on a dark background.',
  Print: 'Turn light into dots, lines or hatching. Paper gives the print a light background.',
  Water: 'Run a pool over the image. Splash drops a pebble and Wake follows changes underneath.',
}
export const describe = (b: Block) => descriptions[name(b)]

export function family(b: Block) {
  const m = b.mode
  if (b.id === 0) return m < 6 ? 'Textures' : m < 10 ? 'Point clouds' : m < 15 ? 'Scenes' : 'Paint'
  if (b.id === 1) return m < 6 ? 'Shapes' : m < 9 ? 'Brushes' : m < 12 ? 'Threads' : 'Particles'
  if (b.id === 2)
    return m < 8
      ? 'Traces'
      : m < 10
        ? 'Fabric & light'
        : m < 13
          ? 'Pens'
          : m === 13
            ? 'Landscape'
            : 'Type'
  return catalog[b.id].group === 'Source' ? 'Flight' : catalog[b.id].group
}

// Search the rack itself. A preset that uses a vocal waveform or a star
// shockwave should be findable without knowing its display name.
export function keywords(s: Scene) {
  const terms: string[] = []
  const input = (id: number) => {
    if (id) terms.push(sources[id])
    if (id >= 20 && id < 28) {
      const l = s.lfos[id - 20]
      terms.push(waveNames[l.shape], sources[l.trigger])
    }
  }
  for (const b of blocks(s)) {
    const d = catalog[b.id]
    terms.push(d.name, family(b), name(b), d.variants[b.mode] ?? '')
    if (b.mask) terms.push('mask', maskNames[b.mask])
    if (b.id === 2) terms.push(feeds[b.feed])
    if (b.id === FLIGHT && !b.mode) terms.push(b.motion ? 'fixed' : 'moving')
    if (isParticle(b)) terms.push(['streaks', 'bubbles', 'stars', 'foil'][b.feed])
    if (isParticle(b) || (isPath(b) && b.motion === 2)) input(b.trigger)
    b.routes.forEach((r, i) => {
      if (hiddenControl(b, i) || fixedCubeControl(b, i)) return
      input(r.band)
      input(r.secondary.band)
    })
  }
  for (const l of s.layers.slice(1)) terms.push(blends[l.blend])
  return terms.join(' ').toLowerCase()
}

// One small, editable suggestion per effect. Keep automatic links away
// from abrupt counts, full-screen inversions and camera rotation.
const starts: Record<string, [knob: number, signal: number, depth: number]> = {
  Transform: [0, BOUNCE, 10],
  Swirl: [0, 1, 20],
  Kaleidoscope: [1, 10, 9],
  Tile: [2, BOUNCE, 20],
  Tunnel: [1, BOUNCE, 55],
  Ripple: [0, 8, 37],
  Liquid: [0, 2, 36],
  Lens: [0, BOUNCE, 19],
  Displace: [0, 1, 33],
  Feedback: [1, BOUNCE, 18],
  Color: [1, 10, 34],
  Posterize: [0, 1, -16],
  Invert: [0, 10, -36],
  Bloom: [0, BOUNCE, 27],
  'RGB split': [0, 7, 22],
  Blur: [0, 10, 26],
  Vignette: [1, 4, 36],
  Mirror: [1, 10, 13],
  Pixelate: [0, 6, 22],
  Rays: [1, BOUNCE, 28],
  Threshold: [0, 4, -23],
  Palette: [0, 10, 24],
  Smear: [0, 6, 34],
  Vortex: [0, 1, 32],
  Contour: [1, 7, 38],
  Shockwave: [0, BOUNCE, 100],
  Relief: [0, BOUNCE, 35],
  Scan: [0, BOUNCE, 58],
  Refraction: [0, BOUNCE, 39],
  Echo: [0, BOUNCE, 23],
  'Edge light': [0, BOUNCE, 32],
  Infinity: [1, BOUNCE, 35],
  Glaze: [2, BOUNCE, 20],
  Culture: [0, BOUNCE, 42],
  Print: [2, BOUNCE, 24],
  Water: [0, BOUNCE, 100],
}
export const quickPicks = [7, 5, 12, 28, 16, 30, 31, 38, 34]
export function starterEffect(id: number, from?: Block) {
  const b = block(id)
  const [i, input, amount] = starts[name(b)]
  Object.assign(b.routes[i], newLink(input, amount))
  if (!from) return b
  // Match the controls before adding the mask. A mask threshold and a
  // bloom threshold describe different parts of the image.
  const labels = catalog[from.id].labels
  b.routes = b.routes.map((r, i) => {
    const index = labels.indexOf(catalog[id].labels[i])
    return index < 0 ? r : structuredClone(from.routes[index])
  })
  if (from.mask) {
    b.mask = from.mask
    b.routes.push(...structuredClone(from.routes.slice(labels.length)))
    if (from.paint) b.paint = from.paint.slice()
  }
  if (from.otherMasks) b.otherMasks = structuredClone(from.otherMasks)
  b.on = from.on
  b.lock = from.lock
  if ((id === 8 && from.id === 28) || (id === 28 && from.id === 8)) b.mode = from.mode
  return b
}
