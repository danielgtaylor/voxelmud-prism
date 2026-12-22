import { build } from 'esbuild'
export default {
  plugins: [
    {
      name: 'prism-worklet',
      resolveId(id) {
        if (id === 'virtual:worklet') return '\0prism-worklet'
      },
      async load(id) {
        if (id !== '\0prism-worklet') return
        this.addWatchFile('src/features.ts')
        this.addWatchFile('src/worklet.js')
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
