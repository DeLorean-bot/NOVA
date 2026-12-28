import { glassProfile } from './glisse-optics'
import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import react from '@vitejs/plugin-react'

// The opaque sandbox can't read file:// scripts. Bundle only these two scripts
// into its document, keeping network permissions separate from the app.
function tvDocument() {
  const code = ['node_modules/hls.js/dist/hls.light.min.js', 'electron/tv.js']
    .map(file => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/<\/script/gi, '<\\/script'))
  const hashes = code.map(source => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'")
  return readFileSync('electron/tv.html', 'utf8')
    .replace("script-src 'self'", 'script-src ' + hashes.join(' '))
    .replace(/<script src=.*<\/script>/, () => code.map(source => '<script>' + source + '</script>').join(''))
}

export default defineConfig({ base: './', define: glassProfile(true), plugins: [react(), {
  name: 'nova-tv',
  configureServer(server) {
    server.middlewares.use('/tv.html', (_, res) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(tvDocument())
    })
  },
  generateBundle() {
    this.emitFile({ type:'asset', fileName:'tv.html', source:tvDocument() })
  }
}], server: { port: 5173, strictPort: true } })
