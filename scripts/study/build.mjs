// Standalone research page. Reuse the actual renderer and analysis graph.
// No third-party presets, images or runtime downloads.
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import vite from '../../vite.config.js'

const bundle = await build({
  entryPoints: ['scripts/study/motion.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  loader: { '.wgsl': 'text', '.wav': 'dataurl', '.mp3': 'dataurl' },
  minify: true,
  plugins: [
    {
      name: 'prism-audio',
      setup(b) {
        b.onResolve({ filter: /^virtual:worklet$/ }, () => ({ path: 'audio', namespace: 'virtual' }))
        b.onLoad({ filter: /.*/, namespace: 'virtual' }, async () => ({
          contents: await vite.plugins[0].load.call({ addWatchFile() {} }, '\0prism-worklet'),
        }))
      },
    },
  ],
})
const notices = ['space-grotesk', 'rift']
  .map((name) => readFileSync('media/' + name + '-license.txt', 'utf8'))
  .join('\n')
const html = readFileSync('scripts/study/index.html', 'utf8')
  .replace('FONT_DATA', () => readFileSync('media/space-grotesk.woff2', 'base64'))
  .replace('SCRIPT_DATA', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script'))
  .replace('NOTICES', () => notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
mkdirSync('build', { recursive: true })
writeFileSync('build/Motion-study.html', html)
