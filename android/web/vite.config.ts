import { glassProfile } from '../../glisse-optics'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  envDir: fileURLToPath(new URL('../../', import.meta.url)),
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  define: glassProfile(false), plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL('../app/build/web', import.meta.url)),
    emptyOutDir: true,
    commonjsOptions: { include: [/node_modules/, /electron[\\/](core|library-source|plot-lookup|library-sync|playback-choice|vibix-snapshot)\.cjs$/] },
  },
})
