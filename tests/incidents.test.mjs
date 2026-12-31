import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  demoIncidents, matchIncidents, loadIncidents, saveIncidents, clearIncidents,
  exportCapsule, importCapsule
} from '../src/services/incidents.ts'

const [jwt, cookie] = demoIncidents

test('OCR callback route distinguishes two 401s', () => {
  const found = matchIncidents('Network inspector\nGET /auth/callback\nHTTP401Unauthorized', demoIncidents)
  assert.deepEqual(found.map(m => [m.incident.id,m.kind]), [[cookie.id,'strong'],[jwt.id,'caution']])
  assert.equal(matchIncidents('HTTP 401: Unauthorized. Session cookie missing!',demoIncidents)[0].incident.id,cookie.id)
  assert.equal(matchIncidents('HTTP 401: JWT expired',demoIncidents)[0].incident.id,jwt.id)
  assert.equal(matchIncidents('GET /auth/callback HTTP 401 JWT expired',[cookie])[0].kind,'caution')
  assert.deepEqual(matchIncidents('HTTP 403 Forbidden',demoIncidents),[])
})

test('matching generic HTTP text alone always returns caution', () => {
  for (const error of ['401', 'HTTP 401 Unauthorized', 'HTTP401Unauthorized', '401: Unauthorized']) {
    assert.equal(matchIncidents(cookie.error,[{...jwt,error}])[0].kind,'caution')
  }
  assert.deepEqual(matchIncidents('HTTP401Unauthorized',demoIncidents).map(m => m.kind),['caution','caution'])
})

test('non-HTTP errors match normalized signatures', () => {
  assert.equal(matchIncidents("ModuleNotFoundError: No module named 'pandas'",demoIncidents)[0].kind,'strong')
  assert.deepEqual(matchIncidents('ModuleNotFoundError: No module named numpy',demoIncidents),[])
})

test('selective capsule projects only shared text and assigns fresh provenance', () => {
  const attempt = cookie.attempts[1]
  const json = exportCapsule({...cookie,img:'private',urls:['private']},[{...attempt,frameId:'private'}])
  assert.doesNotMatch(json,/private|sessionId|demo-cookie|Clear browser cookies/)
  const imported = importCapsule(JSON.stringify({...JSON.parse(json),sessionId:'other',id:cookie.id}))
  assert.deepEqual(imported.attempts,[attempt])
  assert.equal(imported.imported,true)
  assert.equal(imported.sessionId,undefined)
  assert.notEqual(imported.id,cookie.id)
  for (const row of demoIncidents) assert.deepEqual(importCapsule(exportCapsule(row)).attempts,row.attempts)
})

test('reject invalid, oversized and sensitive capsules before sharing or importing', () => {
  const data = JSON.parse(exportCapsule(jwt))
  for (const invalid of [{version:0},{tags:[3]}, {attempts:[{...jwt.attempts[0],outcome:'unknown'}]},
    {error:''}, {context:'password=example'}, {title:'data:image/jpeg;base64,abc'}]) {
    assert.throws(() => importCapsule(JSON.stringify({...data,...invalid})))
  }
  assert.throws(() => importCapsule('é'.repeat(33000)),/64 KiB/)
  assert.throws(() => importCapsule('{'))
  assert.throws(() => exportCapsule({...jwt,verification:'Bearer abc123456'}))
})

test('isolated storage, empty demo, reset and failed writes', () => {
  const db = new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(key,value) => db.set(key,value),getItem:key => db.get(key) ?? null,removeItem:key => db.delete(key)
  }})
  assert.deepEqual(loadIncidents(false),[])
  saveIncidents(true,[])
  const metadata = {commit:'33ca922',runtime:'node24',project:'private',runId:'run-1'}
  const local = {...cookie,...metadata}
  saveIncidents(false,[local])
  assert.deepEqual(loadIncidents(false),[local])
  for (const key of Object.keys(metadata)) {
    assert.throws(() => saveIncidents(false,[{...local,[key]:42}]))
    assert.equal(key in JSON.parse(exportCapsule(local)),false)
  }
  saveIncidents(false,[cookie])
  assert.deepEqual(loadIncidents(true),[])
  assert.throws(() => saveIncidents(false,Array(101).fill(jwt)))
  clearIncidents(true)
  assert.deepEqual(loadIncidents(true),demoIncidents)
  assert.deepEqual(loadIncidents(false),[cookie])
  clearIncidents(false)
  assert.deepEqual(loadIncidents(false),[])
})
