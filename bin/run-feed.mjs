import { readdir, readFile, lstat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { runsDir } from './run-state.mjs'

const pattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.json$/
async function files() {
  try {
    if (!(await lstat(runsDir)).isDirectory()) throw Error('Invalid runs directory')
    return (await readdir(runsDir)).filter(name=>pattern.test(name))
  } catch (e) {
    if(e.code==='ENOENT') return []
    throw e
  }
}
async function read(name) {
  const file=join(runsDir,name)
  const stat=await lstat(file)
  if (!stat.isFile() || stat.size>2**21) return
  const value=JSON.parse(await readFile(file,'utf8'))
  if(value.version!==1 || value.id+'.json'!==name || !value.runs?.length) return
  const {id,repo,repoId,command,status,runs}=value
  if(![repo,repoId,command].every(s=>typeof s==='string') || !['failed','candidate'].includes(status)) return
  // Do not expose hashes, raw output, arguments or filesystem roots to the page.
  const history=runs.slice(-30).map(({time,duration,exitCode,error,commit,runtime,changedPaths,diagnosticHash})=>{
    if(![time,duration,exitCode].every(Number.isFinite) ||
      ![error,commit,runtime,...changedPaths].every(s=>typeof s==='string')) throw Error()
    return {time,duration,exitCode,error,commit,runtime,changedPaths:changedPaths.slice(0,100),
      diagnosticHash:/^[0-9a-f]{64}$/.test(diagnosticHash)?diagnosticHash:undefined}
  })
  if(status==='candidate' && (history.length<2 || history.at(-1).exitCode!==0)) return
  return {id,repo,repoId,command,status,runs:history,total:runs.length}
}

export async function runFeed(req,res) {
  const origin='http://127.0.0.1:8765'
  res.setHeader('Cache-Control','no-store')
  if (req.headers.host!=='127.0.0.1:8765' || req.headers['sec-fetch-site']!=='same-origin' ||
      req.headers['x-engram-request']!=='1' || (req.headers.origin && req.headers.origin!==origin)) {
    res.writeHead(403).end()
    return
  }
  try {
    if(req.method==='GET' && req.url==='/'){
      const names=await files()
      const items=[]
      let skipped=0
      for (const name of names) {
        const item=await read(name).catch(()=>null)
        if(item) items.push(item)
        else skipped++
      }
      items.sort((a,b)=>b.runs.at(-1).time-a.runs.at(-1).time)
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({items:items.slice(0,50),total:names.length,skipped}))
    } else if(req.method==='DELETE' && req.headers.origin===origin) {
      const id=req.url.slice(1)
      if(id!=='all' && !pattern.test(id+'.json')) return res.writeHead(400).end()
      for(const name of await files()) {
        if(id==='all'||name===id+'.json') await unlink(join(runsDir,name))
      }
      res.writeHead(204).end()
    } else res.writeHead(405).end()
  } catch { res.writeHead(500).end() }
}
