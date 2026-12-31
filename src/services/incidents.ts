import { describeError, compareErrors } from './fingerprint.ts'
export { fingerprint } from './fingerprint.ts'

export interface Attempt {
  change: string
  result: string
  outcome: 'failed' | 'unverified' | 'resolved'
}

interface Evidence {
  title: string
  error: string
  context: string
  attempts: Attempt[]
  fix: string
  verification: string
  tags: string[]
}

export interface Incident extends Evidence {
  id: string
  time: number
  sessionId?: string
  imported?: boolean
  commit?: string
  runtime?: string
  project?: string
  runId?: string
  diagnosticHash?: string
}

const hour = 3600000
const now = Date.now()
export const demoIncidents: Incident[] = [
  {
    id:'demo-jwt', time:now - hour, title:'Checkout rejected an expired token',
    error:'POST /api/checkout 401 Unauthorized: JWT expired',
    context:'After a long idle period the checkout client reused its original access token.',
    attempts:[
      {change:'Retry the same request',result:'The same token returned 401 again.',outcome:'failed'},
      {change:'Refresh the access token before submitting',result:'Checkout accepted the new token.',outcome:'resolved'}
    ],
    fix:'Refresh expired access tokens before checkout.',
    verification:'An idle-session test created one order and returned 201.', tags:['auth','JWT','checkout']
  },
  {
    id:'demo-cookie', sessionId:'demo', time:now - 5*hour, title:'Missing session cookie on sign-in',
    error:'GET /auth/callback HTTP 401 Unauthorized. Session cookie missing.',
    context:'The cross-site sign-in redirect used a top-level GET. The session cookie had SameSite=Strict.',
    attempts:[
      {change:'Clear browser cookies and sign in again',result:'The callback still returned 401.',outcome:'failed'},
      {change:'Check the cookie path',result:'Path already covered the callback.',outcome:'failed'},
      {change:'Use SameSite=Lax on the login cookie',result:'The callback included the session cookie.',outcome:'resolved'}
    ],
    fix:'For this top-level GET redirect, use SameSite=Lax and retain Secure, HttpOnly and state validation.',
    verification:'Fresh sign-in reached the dashboard. The callback returned 302 and an invalid state was rejected.',
    tags:['auth','cookies','redirect']
  },
  {
    id:'demo-db', time:now - 27*hour, title:'Postgres unavailable in the API container',
    error:'Connection refused on localhost:5432',
    context:'The API and PostgreSQL run in separate Compose services.',
    attempts:[
      {change:'Restart PostgreSQL',result:'Database healthy, API still refused connections.',outcome:'failed'},
      {change:'Set the host to the Compose service name',result:'The API connected to db:5432.',outcome:'resolved'}
    ],
    fix:'Set PGHOST to db in the API container.',verification:'SELECT 1 succeeded from the API container.',
    tags:['PostgreSQL','Docker']
  },
  {
    id:'demo-python', time:now - 50*hour, title:'Notebook used the wrong interpreter',
    error:'ModuleNotFoundError: No module named pandas',
    context:'The notebook kernel pointed at system Python instead of the project environment.',
    attempts:[
      {change:'Install dependencies in the project environment',result:'pandas was already installed there.',outcome:'failed'},
      {change:'Select the project kernel',result:'Import succeeded after restarting the kernel.',outcome:'resolved'}
    ],
    fix:'Select the project virtual environment as the notebook kernel.',
    verification:'A clean kernel imported pandas and read the fixture CSV.', tags:['Python','Jupyter']
  }
]

export interface IncidentMatch {
  incident: Incident
  kind: 'strong' | 'caution'
  reason: string
}

export function matchIncidents(text: string, rows: Incident[], digest?:string): IncidentMatch[] {
  const query = describeError(text)
  const matches: IncidentMatch[] = []
  for (const incident of rows) {
    if (incident.diagnosticHash) {
      if(digest===incident.diagnosticHash) matches.push({incident,kind:'strong',reason:'The normalized diagnostic matches the recorded command failure.'})
      continue
    }
    const match = compareErrors(query, describeError(incident.error))
    if (match) matches.push({incident,...match})
  }
  return matches.sort((a,b) => Number(b.kind==='strong') - Number(a.kind==='strong') || b.incident.time-a.incident.time)
}

export function hasSecret(text: string) {
  return /data:image\/|-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:bearer|basic)\s+[\w+./=-]{6,}|(?:password|passwd|api[_-]?key|secret|token|authorization|cookie)["']?\s*[:=]\s*["']?[^\s"']+|\b(?:sk-|gh[pousr]_|github_pat_|AKIA|eyJ)[\w.-]{12,}|:\/\/[^/\s]+:[^/\s]+@/i.test(text)
}

function validate(condition: unknown, message = 'Invalid incident format.'): asserts condition {
  if (!condition) throw new Error(message)
}

function record(value: unknown): asserts value is Record<string, unknown> {
  validate(value && typeof value === 'object' && !Array.isArray(value))
}

function field(value: unknown, required = false) {
  validate(typeof value === 'string' && value.length <= 2000 && (!required || value.trim()),
    'Check required fields and the 2,000 character limit per field.')
  return value
}

// Explicitly project both levels so local references and extra capture data never travel.
function evidence(value: unknown): Evidence {
  record(value)
  validate(Array.isArray(value.attempts) && value.attempts.length <= 30, 'Expected up to 30 attempts.')
  validate(Array.isArray(value.tags) && value.tags.length <= 20, 'Expected up to 20 tags.')
  const attempts = value.attempts.map((item: unknown): Attempt => {
    record(item)
    const {outcome} = item
    validate(outcome === 'failed' || outcome === 'unverified' || outcome === 'resolved')
    return {change:field(item.change,true), result:field(item.result), outcome}
  })
  return {
    title:field(value.title,true), error:field(value.error,true), context:field(value.context),
    attempts, fix:field(value.fix), verification:field(value.verification), tags:value.tags.map(tag => field(tag))
  }
}

function checkSize(json: string) {
  validate(new TextEncoder().encode(json).byteLength <= 65536,'Capsules are limited to 64 KiB.')
}

function checkShared(data: Evidence) {
  const values = [data.title,data.error,data.context,data.fix,data.verification,...data.tags,
    ...data.attempts.flatMap(a => [a.change,a.result])]
  validate(!values.some(hasSecret),'Remove possible secrets or embedded images before sharing.')
}

export function exportCapsule(row: Incident, attempts: Attempt[] = row.attempts) {
  const data = evidence({...row,attempts})
  checkShared(data)
  const json = JSON.stringify({version:1,...data},null,2)
  checkSize(json)
  return json
}

export function importCapsule(json: string): Incident {
  checkSize(json)
  let parsed: unknown
  try { parsed = JSON.parse(json) } catch { throw new Error('Invalid capsule JSON.') }
  record(parsed)
  validate(parsed.version === 1,'Unsupported capsule version.')
  const data = evidence(parsed)
  checkShared(data)
  return {...data,id:crypto.randomUUID(),time:Date.now(),imported:true}
}

function storageKey(demo: boolean) {
  return 'engram.incidents.v1.' + (demo ? 'demo' : 'personal')
}

export function localRows(rows: unknown): Incident[] {
  validate(Array.isArray(rows) && rows.length <= 100,'Keep up to 100 incidents per library.')
  return rows.map((row: unknown) => {
    record(row)
    validate(typeof row.time === 'number' && Number.isFinite(row.time))
    return {...evidence(row),id:field(row.id,true),time:row.time,
      ...(row.commit !== undefined ? {commit:field(row.commit)} : {}),
      ...(row.runtime !== undefined ? {runtime:field(row.runtime)} : {}),
      ...(row.project !== undefined ? {project:field(row.project)} : {}),
      ...(row.runId !== undefined ? {runId:field(row.runId)} : {}),
      ...(row.diagnosticHash !== undefined ? {diagnosticHash:field(row.diagnosticHash)} : {}),
      ...(row.sessionId ? {sessionId:field(row.sessionId,true)} : {}),
      ...(row.imported === true ? {imported:true} : {})}
  })
}

// Preserve both versions of a case edited independently before the first sync.
// Deterministic IDs also make a retry after a lost response idempotent.
export function mergeCases(shared: Incident[], legacy: Incident[]) {
  const merged = new Map(shared.map(row => [row.id,row]))
  for (const row of legacy) {
    let id=row.id
    for(let n=1;merged.has(id);n++) {
      if(JSON.stringify(merged.get(id))===JSON.stringify({...row,id})) break
      id=row.id.slice(0,1980)+'-local-'+n
    }
    if(!merged.has(id)) merged.set(id,{...row,id})
  }
  return localRows([...merged.values()].sort((a,b)=>b.time-a.time))
}

export function loadIncidents(demo: boolean): Incident[] {
  const stored = localStorage.getItem(storageKey(demo))
  return localRows(stored === null ? (demo ? demoIncidents : []) : JSON.parse(stored))
}

export function saveIncidents(demo: boolean, rows: Incident[]) {
  localStorage.setItem(storageKey(demo),JSON.stringify(localRows(rows)))
}

export function clearIncidents(demo: boolean) {
  localStorage.removeItem(storageKey(demo))
  if(!demo) for(const key of Object.keys(localStorage)) if(key.startsWith('engram.rejected.')) localStorage.removeItem(key)
}

