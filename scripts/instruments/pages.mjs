import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { studies, premieres, lessons } from '../../src/presets.ts'
import { encode } from '../../src/rack.ts'
const dir = 'scripts/instruments/'
const { outputFiles } = await build({
  entryPoints: [dir + 'lab.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2022',
  loader: { '.txt': 'text', '.wav': 'base64' },
  write: false,
})
const credits = ['instruments-credit', 'rift-license']
  .map((key) => read('media/' + key + '.txt', 'utf8'))
  .join('\n')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
write(
  'build/Stem-Lab.html',
  read(dir + 'lab.html', 'utf8')
    .replace('CREDITS', () => credits)
    .replace('/*BUNDLE*/', () => outputFiles[0].text),
)
for (const name of [
  'Hyperbloom',
  'Quartet',
  'Petri dish',
  'Liquid gold',
  'Sunken city',
  'Silkworm',
  'Sky parade',
  'Storm eye',
  'Event horizon',
  'Love letter',
  'Wet paint',
  ...lessons.map(({ name }) => name),
  ...premieres.map(({ name }) => name),
]) {
  const code = encode(studies.find((t) => t.name === name).scene) + (name === 'Storm eye' ? '!f' : '')
  const filename = name.replaceAll(' ', '-')
  write('build/' + filename + '.txt', code)
  write(
    'build/' + filename + '.html',
    read('build/Prism.html', 'utf8').replace(
      '<html lang="en">',
      '<html lang="en" data-invite="' + code + '">',
    ),
  )
}
if (process.argv.includes('--report')) {
  const fresh = ['old-', ''].map((key) =>
    JSON.parse(read('build/v10/' + key + 'fresh-768.json', 'utf8')).map(({ name, timing }) => ({
      name,
      ...timing.natural,
    })),
  )
  const results = JSON.parse(read('build/v10/compare-768.json', 'utf8'))
    .filter((row) => row.set === 'SiSEC')
    .map(({ name, timing }) => ({ name, timing }))
  if (results.length !== 3 || !results.every((row) => row.timing.natural))
    throw Error('Run the full 16 ms evaluation first')
  const scores = Object.fromEntries(
    ['Quick', 'Detail'].map((mode) => [
      mode,
      ['previous-', 'current-'].map(
        (key) => JSON.parse(read('build/v10/' + key + mode + '.json', 'utf8')).report,
      ),
    ]),
  )
  write(
    'build/Listening.html',
    read(dir + 'report.html', 'utf8')
      .replace('/*FRESH*/null', () => JSON.stringify(fresh))
      .replace('/*CHALLENGE*/null', () => JSON.stringify(scores))
      .replace('/*STARTS*/null', () => JSON.stringify(results))
      .replace('/*DATA*/null', () => read('build/v10/curves.json', 'utf8')),
  )
}
