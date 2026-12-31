import { useSyncExternalStore } from 'react'
import { localDev } from '../services/engine'
import { clearIncidents, loadIncidents, localRows, mergeCases, saveIncidents, type Incident } from '../services/incidents'

type Snapshot={revision:string,rows:Incident[]}
const conflict='Cases changed elsewhere. Close this editor and reopen the case before saving.'
const legacyKey='engram.incidents.v1.personal'

function browserRows(sample:boolean) {
  try {return loadIncidents(sample)} catch {return null}
}

let personal=localDev?null:browserRows(false)
let demo=browserRows(true)
let revision=''
let offline=false
let pending=Promise.resolve()
function serialize(operation:()=>Promise<void>) {
  const result=pending.then(operation)
  pending=result.catch(()=>{})
  return result
}

async function request(data?:Snapshot):Promise<Snapshot> {
  const response=await fetch('/debug-cases/',{
    method:data?'PUT':'GET',headers:{'x-engram-request':'1','Content-Type':'application/json','x-case-revision':revision},
    body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(8000)
  })
  if(!data && response.status===204 && personal && revision) return {revision,rows:personal}
  if(response.status===409) throw Error(conflict)
  if(response.status===413) throw Error('The shared library exceeds 16 MiB.')
  if(!response.ok) throw Error('Could not access shared cases.')
  const value=await response.json()
  if(typeof value.revision!=='string') throw Error('Invalid shared cases.')
  return {revision:value.revision,rows:localRows(value.rows)}
}

const listeners=new Set<()=>void>()
function notify() {for(const listener of listeners) listener()}
function publish(snapshot:Snapshot) {
  if(snapshot.revision===revision && !offline) return
  offline=false
  personal=snapshot.rows
  revision=snapshot.revision
  notify()
}

async function refresh() {
  if(!localDev) return
  try {
    let current=await request()
    const raw=localStorage.getItem(legacyKey)
    if(raw!==null) {
      const merged=mergeCases(current.rows,localRows(JSON.parse(raw)))
      if(merged.length!==current.rows.length) {
        current=await request({revision:current.revision,rows:merged})
        if(JSON.stringify(merged)!==JSON.stringify(current.rows)) throw Error('Migration failed')
      }
      if(localStorage.getItem(legacyKey)!==raw) throw Error(conflict)
      localStorage.removeItem(legacyKey)
    }
    publish(current)
  } catch {
    // Never replace a previously loaded shared library with an empty offline copy.
    if(!revision) {
      offline=true
      personal=browserRows(false)
      notify()
    }
  }
}

let timer:number
let polling=false
function poll() {
  // A dashboard can start in the tray. Load once before pausing background refresh.
  if(!localDev || (document.hidden && personal!==null) || polling) return
  polling=true
  void serialize(refresh).finally(()=>{polling=false})
}
function storageChanged(event:StorageEvent) {
  if(event.key && !event.key.startsWith('engram.incidents.v1.')) return
  if(event.key!==legacyKey) demo=browserRows(true)
  if((!event.key || event.key===legacyKey) && (!localDev || offline)) personal=browserRows(false)
  notify()
  poll()
}
function subscribe(listener:()=>void) {
  listeners.add(listener)
  if(listeners.size===1) {
    window.addEventListener('storage',storageChanged)
    if(localDev) {
      window.addEventListener('focus',poll)
      document.addEventListener('visibilitychange',poll)
      timer=window.setInterval(poll,4000)
      poll()
    }
  }
  return ()=>{
    listeners.delete(listener)
    if(!listeners.size) {
      window.removeEventListener('storage',storageChanged)
      window.removeEventListener('focus',poll)
      document.removeEventListener('visibilitychange',poll)
      clearInterval(timer)
    }
  }
}
export function useCases(sample:boolean) {
  return useSyncExternalStore(subscribe,()=>sample?demo:personal)
}
export function casesShared() {return localDev && !offline}

export function saveCases(sample:boolean,next:Incident[],base:Incident[]) {
  return serialize(async()=>{
    if(base!==(sample?demo:personal)) throw Error(conflict)
    if(!sample && casesShared()) {
      try {publish(await request({revision,rows:localRows(next)}))}
      catch(error) {poll();throw error}
    } else {
      if(JSON.stringify(loadIncidents(sample))!==JSON.stringify(base)) throw Error(conflict)
      saveIncidents(sample,next)
      if(sample) demo=loadIncidents(true)
      else personal=loadIncidents(false)
      notify()
    }
  })
}

export function clearCases() {
  const expected=revision
  return serialize(async()=>{
    if(localDev) {
      if(!expected || expected!==revision) throw Error('Check the local server before clearing cases.')
      publish(await request({revision:expected,rows:[]}))
    } else personal=[]
    clearIncidents(false)
    notify()
  })
}
