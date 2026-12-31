import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { localRows } from '../src/services/incidents.ts'

const origin='http://127.0.0.1:8765'
const limit=16*1024*1024
let writes=Promise.resolve()

function validate(data) {
  if(typeof data.revision!=='string') throw Error()
  const rows=localRows(data.rows)
  if(new Set(rows.map(row=>row.id)).size!==rows.length) throw Error()
  return {revision:data.revision,rows}
}

async function read(file) {
  try {return validate(JSON.parse(await readFile(file,'utf8')))}
  catch(error) {
    if(error.code==='ENOENT') return {revision:'0',rows:[]}
    throw error
  }
}

export async function caseFeed(req,res) {
  res.setHeader('Cache-Control','no-store')
  const headers=req.headers
  if(headers.host!=='127.0.0.1:8765' || headers['sec-fetch-site']!=='same-origin' ||
    headers['x-engram-request']!=='1' || (headers.origin && headers.origin!==origin))
    return res.writeHead(403).end()
  if(req.url!=='/') return res.writeHead(404).end()
  const root=process.env.ENGRAM_DATA || join(process.env.LOCALAPPDATA || join(homedir(),'.local','share'),'ENGRAM')
  const file=join(root,'engram-cases.json')
  const send=data=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data))
  try {
    if(req.method==='GET') {
      const current=await read(file)
      if(headers['x-case-revision']===current.revision) return res.writeHead(204).end()
      return send(current)
    }
    if(req.method!=='PUT') return res.writeHead(405).end()
    if(headers.origin!==origin || headers['content-type']!=='application/json') return res.writeHead(403).end()
    const chunks=[]
    let bytes=0
    for await(const chunk of req) {
      bytes+=chunk.length
      if(bytes>limit) return res.writeHead(413).end()
      chunks.push(chunk)
    }
    let data
    try {data=validate(JSON.parse(Buffer.concat(chunks).toString()))}
    catch {return res.writeHead(400).end()}
    // The single loopback server serializes compare-and-swap across all clients.
    const operation=writes.then(async()=>{
      if((await read(file)).revision!==data.revision) return res.writeHead(409).end()
      data.revision=randomUUID()
      const temp=file+'.'+data.revision
      await mkdir(root,{recursive:true,mode:0o700})
      try {
        await writeFile(temp,JSON.stringify(data),{flag:'wx',mode:0o600,flush:true})
        await rename(temp,file)
      } finally {await rm(temp,{force:true})}
      send(data)
    })
    writes=operation.catch(()=>{})
    await operation
  } catch {res.writeHead(500).end()}
}
