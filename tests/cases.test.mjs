import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { caseFeed } from '../bin/case-feed.mjs'
import { demoIncidents, localRows, mergeCases } from '../src/services/incidents.ts'

const [first,second]=localRows(demoIncidents)

test('migration keeps independent edits, retries safely and rejects overflow',()=>{
  const edited={...first,title:'Another client'}
  const merged=mergeCases([first],[edited,second])
  assert.equal(merged.length,3)
  assert.equal(new Set(merged.map(row=>row.id)).size,3)
  assert.deepEqual(mergeCases(merged,[edited,second]),merged)
  const full=Array.from({length:100},(_,i)=>({...first,id:String(i)}))
  assert.throws(()=>mergeCases(full,[second]),/100/)
})

async function call(body,headers={}) {
  const request=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[])
  request.method=body?'PUT':'GET'
  request.url='/'
  request.headers={host:'127.0.0.1:8765',origin:'http://127.0.0.1:8765',
    'sec-fetch-site':'same-origin','x-engram-request':'1','content-type':'application/json',...headers}
  const response={
    setHeader(){},
    writeHead(status){this.status=status;return this},
    end(body){this.data=body && JSON.parse(body)}
  }
  await caseFeed(request,response)
  return response
}

test('shared case storage guards access and rejects stale writes, including clear',async t=>{
  const root=await mkdtemp(join(tmpdir(),'engram-cases-'))
  const previous=process.env.ENGRAM_DATA
  process.env.ENGRAM_DATA=root
  t.after(async()=>{
    if(previous===undefined) delete process.env.ENGRAM_DATA
    else process.env.ENGRAM_DATA=previous
    await rm(root,{recursive:true,force:true})
  })
  const initial={revision:'0',rows:[]}
  assert.deepEqual((await call()).data,initial)
  assert.equal((await call(null,{'sec-fetch-site':'cross-site'})).status,403)
  assert.equal((await call(initial,{origin:undefined})).status,403)
  assert.equal((await call({revision:'0',rows:[first,first]})).status,400)
  const results=await Promise.all([first,second].map(item=>call({revision:'0',rows:[{...item,extra:'private'}]})))
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const saved=results.find(r=>r.status===200).data
  assert.deepEqual((await call()).data,saved)
  assert.equal((await call(null,{'x-case-revision':saved.revision})).status,204)
  assert.equal(saved.rows[0].extra,undefined)
  assert.equal((await call(initial)).status,409)
  const cleared=await call({revision:saved.revision,rows:[]})
  assert.deepEqual(cleared.data.rows,[])
  assert.equal((await call(saved)).status,409)
  const file=join(root,'engram-cases.json')
  await writeFile(file,'broken')
  assert.equal((await call(initial)).status,500)
  assert.equal(await readFile(file,'utf8'),'broken')
})
