import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagnosticDigest } from '../src/services/fingerprint.ts'
import { matchIncidents, exportCapsule, saveIncidents, loadIncidents } from '../src/services/incidents.ts'
import { fromRun, staleReason, priorFix } from '../src/services/commandRuns.ts'

const cli = fileURLToPath(new URL('../bin/engram.mjs',import.meta.url))

function project(t) {
  const temp = mkdtempDisposableSync(join(tmpdir(),'engram-cli-'))
  t.after(()=>temp.remove())
  const cwd = join(temp.path,'project')
  mkdirSync(cwd)
  const data = join(temp.path,'store')
  const options = {cwd,encoding:'utf8',timeout:30000,env:{...process.env,ENGRAM_DATA:data,npm_config_update_notifier:'false',npm_config_offline:'true'}}
  const git = (...args)=>{
    const result = spawnSync('git',['-c','user.name=Fixture','-c','user.email=test@example.org','-c','commit.gpgSign=false',...args],options)
    assert.equal(result.status,0,result.stderr)
  }
  git('init','-q')
  return {
    alternate:node=>spawnSync(node,[cli,'run','npm','test'],{...options,env:{...options.env,PATH:dirname(node)+';'+process.env.PATH}}),
    call:(...args)=>spawnSync(process.execPath,[cli,...args],options),
    write:(name,value)=>writeFileSync(join(cwd,name),value),
    commit:()=>{git('add','.');git('commit','-qm','fixture')},
    directory:join(data,'runs'), cwd
  }
}

test('npm test preserves output and records the next pass as a candidate across commits',async t=>{
  const {call,write,commit,directory} = project(t)
  write('package.json',JSON.stringify({scripts:{test:'node test.cjs'}}))
  write('test.cjs','console.log("visible");console.error("TypeError: password=private-value");process.exit(7)')
  commit()
  write('extra.txt','never record file contents')
  const run = ()=>call('run','npm','test')
  const failure = run()
  assert.equal(failure.status,7,failure.stderr)
  assert.match(failure.stdout,/visible/)
  assert.match(failure.stderr,/private-value/)
  const [name] = readdirSync(directory)
  const read = ()=>JSON.parse(readFileSync(join(directory,name),'utf8'))
  assert.equal(read().status,'failed')
  assert.equal(read().runs[0].error,'TypeError')
  assert.equal(read().runs[0].files[0].hash.length,64)
  write('test.cjs','console.log("green")')
  commit()
  const pass = run()
  assert.equal(pass.status,0,pass.stderr)
  assert.match(pass.stdout,/green/)
  const row = read()
  assert.equal(row.command,'npm test')
  assert.equal(row.status,'candidate')
  assert.deepEqual(row.runs.map(r=>r.exitCode),[7,0])
  assert.ok(row.runs[1].changedPaths.includes('test.cjs'))
  assert.ok(row.runs[1].duration>0)
  assert.doesNotMatch(JSON.stringify(row),/private-value|never record/)
  const candidate=fromRun(row,false)
  assert.equal(candidate.fix,'')
  const confirmed=fromRun(row,true)
  const storage=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}})
  saveIncidents(false,[confirmed])
  const text='TypeError: password=private-value'
  const hash=await diagnosticDigest(text)
  assert.equal(hash.length,64)
  assert.equal(matchIncidents(text,loadIncidents(false),hash)[0].kind,'strong')
  assert.deepEqual(matchIncidents('TypeError: other failure',[confirmed],await diagnosticDigest('TypeError: other failure')),[])
  assert.ok(!exportCapsule(confirmed).includes(hash))
  assert.match(staleReason(confirmed,[{...row,runs:[{...row.runs[1],time:confirmed.time+1,runtime:'v99'}]}]),/Node version/)
  assert.equal(run().status,0)
  assert.deepEqual(readdirSync(directory),[name])
  assert.equal(read().runs.length,2)
  const previous=process.env.ENGRAM_DATA
  process.env.ENGRAM_DATA=dirname(directory)
  const {runFeed}=await import('../bin/run-feed.mjs')
  assert.equal((await import('../bin/run-state.mjs')).runsDir,directory)
  if(previous===undefined) delete process.env.ENGRAM_DATA
  else process.env.ENGRAM_DATA=previous
  const request=async(method,url,origin='http://127.0.0.1:8765')=>{
    const res={setHeader(){},writeHead(status){this.status=status;return this},end(body){this.body=body}}
    await runFeed({method,url,headers:{host:'127.0.0.1:8765',origin,'sec-fetch-site':'same-origin','x-engram-request':'1'}},res)
    return res
  }
  assert.equal((await request('GET','/','https://example.com')).status,403)
  const response=await request('GET','/')
  assert.equal(response.status,200)
  assert.doesNotMatch(response.body,/private-value|commandId|"files"/)
  assert.equal(fromRun(JSON.parse(response.body).items[0],true).diagnosticHash,hash)
  assert.equal((await request('DELETE','/'+row.id)).status,204)
  assert.equal(JSON.parse((await request('GET','/')).body).total,0)
})

test('real regression, unrelated edit, secret, different error, skipped test and optional alternate runtime',t=>{
  const {call,alternate,write,commit,directory}=project(t)
  const bug='module.exports = cart => cart.items.map(x=>x.price)'
  const testCode='const prices=require("./cart"); require("node:assert").deepStrictEqual(prices({}),[])'
  const secret='ERR_PRIVATE_CANARY'
  write('package.json',JSON.stringify({scripts:{test:'node check.cjs'}}))
  write('cart.js',bug)
  write('check.cjs','console.error("API_KEY='+secret+'");'+testCode)
  commit()
  function run(exit,node){
    const r=node?alternate(node):call('run','npm','test')
    assert.equal(r.status,exit,r.stderr)
    const id=r.stderr.match(/\[ENGRAM\] (?:failed|candidate) ([a-f0-9-]+)/)[1]
    const raw=readFileSync(join(directory,id+'.json'),'utf8')
    assert.ok(!raw.includes(secret))
    return JSON.parse(raw)
  }
  run(1)
  write('cart.js','module.exports = cart => (cart.items || []).map(x=>x.price)')
  write('notes.md','unrelated note')
  const pass=run(0)
  assert.deepEqual(pass.runs.at(-1).changedPaths,['cart.js','notes.md'])
  const saved=fromRun(pass,true,['cart.js'])
  assert.equal(saved.fix,'Changed cart.js')
  assert.ok(!exportCapsule(saved).includes(secret))
  write('cart.js',bug)
  const again=run(1,process.env.ENGRAM_TEST_NODE)
  assert.equal(priorFix(again,[saved]),saved)
  if(process.env.ENGRAM_TEST_NODE) assert.match(staleReason(saved,[again]),/Node version/)
  write('cart.js','module.exports = cart => cart.billing.reduce(()=>0)')
  assert.equal(priorFix(run(1),[saved]),undefined)
  write('check.cjs','// test skipped')
  assert.equal(fromRun(run(0),false).fix,'')
})

test('shell metacharacters stay literal and arguments stay private',t=>{
  const {call,directory} = project(t)
  const result = call('run',process.execPath,'-e','console.log(process.argv[1]);process.exit(2)','private & echo 1')
  assert.equal(result.status,2,result.stderr)
  assert.match(result.stdout,/private & echo 1/)
  assert.doesNotMatch(readFileSync(join(directory,readdirSync(directory)[0]),'utf8'),/private|console.log/)
})

test('share rejects detected credentials and copies only reviewed capsule fields',t=>{
  const {call,write,cwd} = project(t)
  const row = {version:1,title:'Test',error:'TypeError',fix:'',context:'',verification:'',tags:[],attempts:[],sessionId:'private'}
  const share = ()=>call('share','review.json')
  write('review.json',JSON.stringify({...row,context:'token=private'}))
  assert.equal(share().status,1)
  write('review.json',JSON.stringify(row))
  const result = share()
  assert.equal(result.status,0,result.stderr)
  const dir = join(cwd,'.engram','capsules')
  assert.equal(readdirSync(dir).length,1)
  assert.doesNotMatch(readFileSync(join(dir,readdirSync(dir)[0]),'utf8'),/private/)
})
