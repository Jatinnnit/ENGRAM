import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { request } from 'node:http'
import type { Plugin } from 'vite'

// Only the loopback dev server can attach the local API token.
function engine(): Plugin {
  return {
    name: 'local-engine',
    configureServer(server) {
      server.middlewares.use('/engine', (req, res) => {
        const origin = 'http://127.0.0.1:8765'
        if (req.headers.host !== '127.0.0.1:8765' || req.headers['sec-fetch-site'] !== 'same-origin' ||
            req.headers['x-engram-request'] !== '1' || (req.headers.origin && req.headers.origin !== origin)) {
          res.writeHead(403).end()
          return
        }
        let token: string
        try {
          const root = process.env.ENGRAM_DATA || join(process.env.LOCALAPPDATA!, 'ENGRAM')
          token = readFileSync(join(root, 'engine.token'), 'ascii').trim()
        } catch {
          res.writeHead(503).end()
          return
        }
        const proxy = request({
          hostname:'127.0.0.1', port:8766, path:req.url, method:req.method,
          headers:{origin, 'x-engram-token':token,
            'content-type':req.method==='POST' && req.url==='/focus/backup'
              ? req.headers['content-type'] ?? 'application/octet-stream' : 'application/json',
            'content-length':req.headers['content-length'] || '0'}
        }, response=>{
          res.writeHead(response.statusCode!, {'content-type':response.headers['content-type'] ?? 'application/json','cache-control':'no-store'})
          response.pipe(res)
        })
        proxy.on('error',()=>res.writeHead(503).end())
        req.pipe(proxy)
      })
    }
  }
}

export default defineConfig(({mode}) => ({
  base: './',
  server: { host: '127.0.0.1', port: 8765, strictPort: true, cors: false,
    watch:{ignored:['**/backend/.venv/**','**/test-results/**','**/backend/__pycache__/**']}, fs:{
    deny:['.env','.env.*','*.{crt,pem,token,db,sqlite,sqlite3,sqlite3-journal}','engram-focus-*.zip','engram-sessions*.json','**/.git/**','**/screenshots/**','**/.venv/**','**/focus/**','**/test-results/**']
  } },
  build: { outDir: mode === 'extension' ? 'dist-extension' : 'dist' },
  plugins: [engine(), react(), tailwind(), {
    name: 'extension-files',
    apply: 'build',
    writeBundle() {
      if (mode === 'extension') {
        for (const file of ['manifest.json', 'open.js']) copyFileSync(file, 'dist-extension/' + file)
      }
    }
  }]
}))
