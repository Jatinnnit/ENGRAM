import { call, localDev, type Match } from './engine'
import type { FocusSession } from '../types'
import fixtures from './demoFocus.json'

const start = Date.now()-120000
export const demo:FocusSession = {
  id:'demo', title:'Authentication and cookies', note:'Developer sign-in investigation',
  start,end:start+75000,duration:5,interval:15,examined:fixtures.length,skipped:0,
  frames:fixtures.map(f=>({...f,id:'demo:'+f.id,time:start+f.offset})),
  next:'Inspect the cookie on the callback in DevTools.',
  urls:['https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/401',
    'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie'],
  status:'saved',demo:true
}

export type Config = Pick<FocusSession,'title'|'note'|'duration'|'interval'>

async function backupRequest(path:string, file?:File) {
  if (!localDev) throw Error('Local engine unavailable.')
  const response = await fetch('/engine/focus/'+path,{
    method:file?'POST':'GET', body:file,
    headers:{'X-Engram-Request':'1',...(file?{'Content-Type':'application/zip'}:{})},
    signal:AbortSignal.timeout(300000)
  })
  if (!response.ok) {
    const error = await response.json().catch(()=>null)
    throw Error(error?.detail || 'Could not transfer the Focus Session backup.')
  }
  return response
}

export const focusApi = {
  list:()=>call<FocusSession[]>('focus'),
  start:(config:Config)=>call<FocusSession>('focus',config),
  frame:(id:string,img:string,signal:AbortSignal)=>call<FocusSession>('focus/'+id+'/frame',{img,time:Date.now()},'POST',signal),
  stop:(id:string)=>call<FocusSession>('focus/'+id+'/stop',{}),
  retain:(id:string,next:string,urls:string[])=>call<FocusSession>('focus/'+id+'/retain',{next,urls}),
  remove:(id:string)=>call<FocusSession[]>('focus/'+id,undefined,'DELETE'),
  removeFrame:(id:string,frame:string)=>call<FocusSession>('focus/'+id+'/'+frame,undefined,'DELETE'),
  related:(id:string)=>call<Pick<Match,'id'|'reason'>[]>('focus/'+id+'/related'),
  recall:(query:string,demo:boolean)=>call<Match[]>('recall',{query,demo}),
  async backup(id:string) {
    return (await backupRequest(id+'/backup')).blob()
  },
  async restore(file:File):Promise<{session:FocusSession,imported:boolean}> {
    return (await backupRequest('backup',file)).json()
  },
  async image(id:string,thumb:boolean,signal:AbortSignal) {
    if (id.startsWith('demo:')) return './demo/'+id.slice(5)+(thumb?'-thumb':'')+'.jpg'
    if (!localDev) throw Error('Local engine unavailable')
    const response = await fetch('/engine/capture/'+id+'?thumb='+thumb,{headers:{'X-Engram-Request':'1'},signal})
    if (!response.ok) throw Error('Screenshot unavailable')
    return URL.createObjectURL(await response.blob())
  }
}

export function elapsed(ms:number) {
  const seconds = Math.max(0,Math.floor(ms/1000))
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
}
