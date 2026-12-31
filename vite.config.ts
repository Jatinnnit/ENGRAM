import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { copyFileSync, createReadStream, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { caseFeed } from './bin/case-feed.mjs'
import { runFeed } from './bin/run-feed.mjs'
import { request } from 'node:http'
import type { Plugin } from 'vite'

const browserAssets = new Map([
  ['ort-wasm-simd-threaded.mjs','onnxruntime-web/dist/ort-wasm-simd-threaded.mjs'],
  ['ort-wasm-simd-threaded.wasm','onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'],
  ['ocr-worker.min.js','tesseract.js/dist/worker.min.js'],
  ['tesseract-core-lstm.wasm.js','tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['eng.traineddata.gz','@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'],
  ['onnxruntime-LICENSE','../docs/licenses/onnxruntime.txt'],
  ['onnxruntime-NOTICES','../docs/licenses/onnxruntime-third-party.txt'],
  ['tessdata-LICENSE','../docs/licenses/tessdata-best.txt'],
  ['transformers-LICENSE','@huggingface/transformers/LICENSE'],
  ['tesseract-core-LICENSE','tesseract.js-core/LICENSE'],
  ['tesseract-LICENSE','tesseract.js/LICENSE.md']
])

function intelligenceAssets():Plugin {
  return {
    name:'intelligence-assets',
    configureServer(server) {
      server.middlewares.use('/intelligence',(request,response,next)=>{
        const name=request.url?.slice(1)??''
        const source=browserAssets.get(name)
        if (!source) return next()
        response.setHeader('Content-Type',name.endsWith('.wasm')?'application/wasm':
          /\.m?js$/.test(name)?'text/javascript':'application/octet-stream')
        createReadStream(join('node_modules',source)).pipe(response)
      })
    },
    generateBundle() {
      for (const [name,source] of browserAssets) {
        this.emitFile({type:'asset',fileName:'intelligence/'+name,source:readFileSync(join('node_modules',source))})
      }
    }
  }
}

// Only the loopback dev server can attach the local API token.
function engine(): Plugin {
  return {
    name: 'local-engine',
    configureServer(server) {
      server.middlewares.use('/command-runs',runFeed)
      server.middlewares.use('/debug-cases',caseFeed)
      server.middlewares.use('/engine', (req, res) => {
        const origin = 'http://127.0.0.1:8765'
        if (req.headers.host !== '127.0.0.1:8765' || req.headers['sec-fetch-site'] !== 'same-origin' ||
            req.headers['x-engram-request'] !== '1' || (req.headers.origin && req.headers.origin !== origin)) {
          res.writeHead(403).end()
          return
        }
        let token: string
        try {
          const root = process.env.ENGRAM_DATA || join(process.env.LOCALAPPDATA || join(homedir(),'.local','share'), 'ENGRAM')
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
    watch:{ignored:['**/dist*/**','**/backend/.venv/**','**/test-results/**','**/backend/__pycache__/**']}, fs:{
    deny:['engram-cases*.json*','.env','.env.*','*.{crt,pem,token,db,sqlite,sqlite3,sqlite3-journal}','engram-focus-*.zip','engram-sessions*.json','**/.git/**','**/screenshots/**','**/.venv/**','**/focus/**','**/test-results/**']
  } },
  build: { outDir: mode === 'extension' ? 'dist-extension' : 'dist' },
  optimizeDeps:{entries:['index.html']},
  worker:{format:'es'},
  plugins: [engine(), react(), tailwind(), ...(mode==='extension'?[]:[intelligenceAssets()]), {
    name: 'extension-files',
    apply: 'build',
    enforce:'pre',
    resolveId(id) {
      if (mode==='extension' && id==='./embeddingClient') return '\0extension-embedding'
      if (mode==='extension' && id==='./browserOcr') return '\0extension-ocr'
    },
    load(id) {
      if (id==='\0extension-embedding') return 'export function createEmbeddingWorker(){throw Error("Browser AI requires the ENGRAM web app.")}'
      if (id==='\0extension-ocr') return 'export function recognize(){throw Error("Browser OCR requires the ENGRAM web app.")}'
    },
    writeBundle() {
      if (mode === 'extension') {
        for (const file of ['manifest.json', 'open.js']) copyFileSync(file, 'dist-extension/' + file)
      }
    }
  }]
}))
