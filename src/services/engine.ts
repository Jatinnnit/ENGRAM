import type { Session } from '../types'

export interface Health {
  ocr: boolean
  semantic: 'ready' | 'loading' | 'downloading' | 'unavailable'
}
export interface Match {
  id: string
  reason: string
  source: string
  excerpt: string
}

export const localDev = import.meta.env.DEV && location.origin === 'http://127.0.0.1:8765'

// The same browser snapshot gets the same import IDs if a response is lost.
export async function migrationRows(rows:Session[], raw:string|null) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw ?? '[]'))
  const prefix = [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('')
  return rows.map((row,i)=>({
    ...row,
    id:prefix.slice(0,8)+'-'+prefix.slice(8,12)+'-8'+prefix.slice(13,16)+'-8'+prefix.slice(17,20)+'-'+i.toString(16).padStart(12,'0')
  }))
}

export async function call<T>(path:string, body?:unknown, method=body?'POST':'GET', signal?:AbortSignal):Promise<T> {
  if (!localDev) throw Error('Browser-only mode')
  const response = await fetch('/engine/'+path,{
    method, keepalive:path.endsWith('/stop'), headers:{'X-Engram-Request':'1','Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(90000)]) : AbortSignal.timeout(method==='GET'?5000:90000)
  })
  const data = await response.json().catch(()=>null)
  if (!response.ok || !data) throw Error(data?.detail || 'Local memory engine unavailable.')
  return data
}

function input({id,title,note,next,time,urls,img,ocr,tags}:Session) {
  return {id,title,note,next,time,urls,img,ocr,tags}
}

export const engine = {
  health:()=>call<Health>('health'),
  list:()=>call<{rows:Session[],demo:Session[]}>('memories'),
  save:(row:Session)=>call<Session[]>('memories',input(row)),
  import:(rows:Session[])=>call<Session[]>('import',{rows:rows.map(input)}),
  remove:(id:string)=>call<Session[]>('memories/'+id,undefined,'DELETE'),
  clear:()=>call<Session[]>('memories',undefined,'DELETE'),
  ocr:(img:string,signal:AbortSignal)=>call<{text:string,ms:number}>('ocr',{img},'POST',signal),
  search:(query:string,demo:boolean,signal:AbortSignal)=>call<Match[]>('search',{query,demo},'POST',signal),
  related:(id:string,demo:boolean)=>call<Pick<Match,'id'|'reason'>[]>('related/'+id+'?demo='+demo)
}

export async function validateImage(file:Blob) {
  if (!['image/png','image/jpeg'].includes(file.type) || file.size>8*1024*1024) throw Error('Use a PNG or JPEG up to 8 MiB.')
  const bytes = new Uint8Array(await file.slice(0,8).arrayBuffer())
  const signature = file.type==='image/png' ? [137,80,78,71,13,10,26,10] : [255,216,255]
  if (!signature.every((n,i)=>bytes[i]===n)) throw Error('Invalid image signature.')
  const bitmap = await createImageBitmap(file)
  if (bitmap.width*bitmap.height>16000000 || Math.max(bitmap.width,bitmap.height)>8192) {
    bitmap.close()
    throw Error('Maximum size is 16 megapixels and 8192 px per side.')
  }
  return bitmap
}

export async function readImage(file:File) {
  (await validateImage(file)).close()
  return new Promise<string>((resolve,reject)=>{
    const reader = new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(Error('Could not read image.'))
    reader.readAsDataURL(file)
  })
}
