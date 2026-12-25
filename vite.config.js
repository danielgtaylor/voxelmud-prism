import { build } from 'esbuild'
import { resolve } from 'node:path'
export default {
  plugins: [
    {
      name: 'prism-worklet',
      resolveId(id) {
        if (id === 'virtual:worklet') return '\0prism-worklet'
      },
      async load(id) {
        if (id !== '\0prism-worklet') return
        // Vite resolves relative watch paths as imports of this virtual
        // module in development, where there is no containing directory.
        for (const input of ['src/features.ts', 'src/partials.ts', 'src/worklet.js'])
          this.addWatchFile(resolve(input))
        const result = await build({
          entryPoints: ['src/worklet.js'],
          bundle: true,
          minify: true,
          write: false,
          format: 'esm',
          target: 'es2022',
        })
        return 'export default ' + JSON.stringify(result.outputFiles[0].text)
      },
    },
  ],
}
