import { writeWorker } from '../vmkit/tools/offline.mjs'
import { singleEntry, inlinePage } from '../vmkit/tools/standalone.mjs'
import { build } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const { output } = await build({
  base: './',
  build: {
    write: false,
    assetsInlineLimit: 3_000_000,
    target: 'es2022',
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const notices = [
  'media/space-grotesk-license.txt',
  'media/rift-license.txt',
  'media/instruments-credit.txt',
  'node_modules/lucide/LICENSE',
]
  .map((p) => readFileSync(p, 'utf8'))
  .join('\n\n')
const html = inlinePage(singleEntry(output), {
  portable: true,
  before: '<pre hidden>' + notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre>',
})
if (!html.includes('id="portable"') || !html.includes('<html lang="en">'))
  throw Error('Portable template missing')
mkdirSync('build', { recursive: true })
writeFileSync('build/Prism.html', html)
writeFileSync('build/Notices.txt', notices)

// The installed site is opt-in. Standalone HTML and the native app remain
// completely self-contained, including when re-exported by the hosted site.
const site = 'build/web/'
mkdirSync(site, { recursive: true })
const installed = html.replace(
  '</head>',
  `<link rel="apple-touch-icon" href="./prism.png">
<link rel="icon" href="./prism.png">
<link rel="manifest" href="./manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('./offline.js').catch(()=>{})</script></head>`,
)
const manifest = JSON.stringify(
  {
    name: 'VoxelMud Prism',
    short_name: 'Prism',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#090912',
    theme_color: '#090912',
    icons: [{ src: './prism.png', sizes: '1024x1024', type: 'image/png' }],
  },
  null,
  2,
)
const png = readFileSync('media/prism.png')
writeFileSync(site + 'index.html', installed)
writeFileSync(site + 'prism.png', png)
writeFileSync(site + 'manifest.webmanifest', manifest)
writeWorker(site, {
  prefix: 'voxelmud-prism-', separator: '@',
  files: ['index.html', 'manifest.webmanifest', 'prism.png'],
})
