import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { copyFileSync } from 'node:fs'

export default defineConfig(({mode}) => ({
  base: './',
  server: { host: '127.0.0.1', port: 8765, strictPort: true },
  build: { outDir: mode === 'extension' ? 'dist-extension' : 'dist' },
  plugins: [react(), tailwind(), {
    name: 'extension-files',
    apply: 'build',
    writeBundle() {
      if (mode === 'extension') {
        for (const file of ['manifest.json', 'open.js']) copyFileSync(file, 'dist-extension/' + file)
      }
    }
  }]
}))
