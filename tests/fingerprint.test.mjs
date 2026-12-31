import test from 'node:test'
import assert from 'node:assert/strict'
import { demoIncidents, fingerprint, matchIncidents } from '../src/services/incidents.ts'

const [checkout,auth,postgres,notebook]=demoIncidents
const custom = (id,error) => ({...auth,id,error})
const library = [...demoIncidents,
  custom('null',"TypeError: Cannot read properties of null (reading 'checkout')"),
  custom('ref','ReferenceError: invoice is not defined'),
  custom('array','RangeError: Invalid array length'),
  custom('uri','URIError: URI malformed'),
  custom('url','TypeError: Invalid URL'),
  custom('json',"SyntaxError: Expected property name or '}' in JSON at position 5 (line 2 column 8)"),
  custom('conf',"Error: ENOENT: no such file or directory, open '/home/alice/repo/config.json'"),
  custom('port','Error: listen EADDRINUSE: address already in use :::3000'),
  custom('ts',"src/view.ts(5,9): error TS2322: Type 'number' is not assignable to type 'string'."),
  custom('upload','PUT /files/127 HTTP 403 Forbidden: write scope missing'),
  custom('duplicate','error: duplicate key value violates unique constraint "orders_pkey"'),
  custom('size','RangeError [ERR_OUT_OF_RANGE]: The value of "size" is out of range. It must be >= 0 && <= 9007199254740991. Received -1')
]

// The runtime creates the full stacks in memory. No disk or network calls.
function capture(fn) {
  try {fn()} catch (error) {return error.stack}
  assert.fail('Expected a local exception')
}

const generated = [
  ['null', capture(()=>null.checkout)],
  ['ref', capture(()=>invoice.total)],
  ['array', capture(()=>new Array(-1))],
  ['uri', capture(()=>decodeURIComponent('%'))],
  ['url', capture(()=>new URL('bad'))],
  ['json', capture(()=>JSON.parse('{'))],
  ['size', capture(()=>Buffer.alloc(-1))],
  [null, capture(()=>null.shipping)],
  [null, capture(()=>undefined.checkout)],
  [null, capture(()=>payment.total)],
  [null, capture(()=>new RegExp('['))],
  [null, capture(()=>JSON.parse('['))],
  [null, capture(()=>Object.keys(null))]
]

const synthetic = [
  [auth.id, 'GET /auth/callback\nHTTP401Unauthorized'],
  [auth.id, 'HTTP/1.1 401 Unauthorized. Session cookie missing.'],
  [auth.id, 'Login failed\nHTTP 401 Unauthorized\nSession cookie missing'],
  [checkout.id, 'POST /api/checkout?cart=419 HTTP 401 JWT expired'],
  [checkout.id, 'HTTP401Unauthorized: JWT expired'],
  [postgres.id,'Connection refused on localhost:5432\nCould not connect to the database server.'],
  [notebook.id,"Traceback (most recent call last):\n  File \"/home/project/app.py\", line 10\nModuleNotFoundError: No module named 'pandas'"],
  ['conf',"Error: ENOENT: no such file or directory, open 'C:\\Users\\bob\\repo\\config.json'"],
  ['port','2026-03-01T13:29:11.003Z [error] Error: listen EADDRINUSE: address already in use :::3000'],
  ['ref','[12:30:00] \x1b[31mReferenceError: invoice is not defined\x1b[0m\n    at app (/home/b/src/start.js:22:33)'],
  ['upload','PUT /files/893 HTTP 403 Forbidden: write scope missing'],
  ['duplicate','trace_id=3456 error: duplicate key value violates unique constraint "orders_pkey"'],
  ['ts',"src/view.ts(91,8): error TS2322: Type 'number' is not assignable to type 'string'."],
  [null,'HTTP 401 Unauthorized'],
  [null,'HTTP401Unauthorized: JWT revoked'],
  [null,'GET /auth/callback HTTP 401 Unauthorized: JWT expired'],
  [null,'GET /auth/callback HTTP 401 Unauthorized\nSignature mismatch'],
  [null,'POST /auth/callback 401 Unauthorized. Session cookie missing.'],
  [null,'GET /auth/callback HTTP 401 Unauthorized. Session cookie not missing.'],
  [null,'GET /auth/callback HTTP 401 Unauthorized. Session cookie missing.\nHTTP 403 Forbidden'],
  [null,'POST /api/checkout 403 JWT expired'],
  [null,'PUT /files/302 HTTP 403 Forbidden: quota exceeded'],
  [null,'HTTP 404 Not Found'],
  [null,'Connection refused on localhost:6379'],
  [null,'Connection timeout on localhost:5432'],
  [null,"ModuleNotFoundError: No module named 'numpy'"],
  [null,"Error: EACCES: permission denied, open '/var/app/config.json'"],
  [null,"Error: ENOENT: no such file or directory, open '/tmp/manifest.json'"],
  [null,'Error: listen EADDRINUSE: address already in use :::3001'],
  [null,'error: duplicate key value violates unique constraint "users_pkey"'],
  [null,"src/view.ts(5,9): error TS2345: Type 'number' is not assignable to type 'string'."],
  [null,'RangeError: Invalid string length'],
  [null,'TypeError: URI malformed'],
  [null,'Deployment complete in 401 ms']
]

test('labeled recurrence benchmark', t => {
  let correct=0,wrong=0,missed=0,abstained=0
  for (const [index,[expected,text]] of [...generated,...synthetic].entries()) {
    const strong=matchIncidents(text,library).filter(match=>match.kind==='strong')
    const actual=strong.map(m=>m.incident.id)
    if (expected && actual.length===1 && actual[0]===expected) correct++
    else if (!expected && !actual.length) abstained++
    else {
      if (actual.length) wrong++
      if (expected) missed++
      t.diagnostic(JSON.stringify({index,expected,actual,key:fingerprint(text)}))
    }
  }
  t.diagnostic(JSON.stringify({generated:generated.length,synthetic:synthetic.length,correct,wrong,missed,abstained}))
  assert.equal(wrong,0)
  assert.equal(missed,0)
})

test('generic CLI summaries cannot confirm recurrence even when identical',()=>{
  for (const error of ['TypeError','AssertionError · ERR_ASSERTION','Command failed (exit 1)',
    'TypeError · Cannot read properties of undefined','TS2322','Cannot find module · MODULE_NOT_FOUND',
    'ECONNREFUSED','ENOENT · permission denied','ReferenceError · is not defined']) {
    assert.deepEqual(matchIncidents(error,[custom('cli',error)]),[],error)
  }
})

test('fingerprints remove volatile source details but retain distinguishing facts',()=>{
  assert.equal(fingerprint('Error: crash at /home/me/a.ts:51:1'), fingerprint('Error: crash at C:\\Users\\dev\\a.ts:7:9'))
  assert.equal(fingerprint('TypeError: undefined 27b72ba1-9512-470d-b1d1-a8a23dd6689f'), fingerprint('TypeError: undefined 0df6b65c-163f-426a-9928-71cc3ad489fe'))
  assert.notEqual(fingerprint('TypeError: denied'),fingerprint('SyntaxError: denied'))
  assert.notEqual(fingerprint('Error: EACCES'),fingerprint('Error: ENOENT'))
  assert.notEqual(fingerprint('Error: listen :3000'),fingerprint('Error: listen :3001'))
  assert.equal(matchIncidents('TypeError',[custom('incomplete','TypeError')]).length,0)
})
