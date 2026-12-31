import { openDB, type DBSchema } from 'idb'
import type { Session } from '../types'
import { validateImage } from './engine'

export interface BrowserRecord {
  id: string
  revision: string
  fingerprint: string
  row: Omit<Session, 'img' | 'thumbnail'>
  screenshot?: Blob
  thumbnail?: Blob
  index?: {model:string, vectors:Float32Array[]}
}

interface MemoryDB extends DBSchema {
  workspaces: {key:string, value:BrowserRecord, indexes:{fingerprint:string}}
}

let connection: ReturnType<typeof connect> | undefined
function connect() {
  return openDB<MemoryDB>('engram-personal', 1, {
    upgrade(db) { db.createObjectStore('workspaces',{keyPath:'id'}).createIndex('fingerprint','fingerprint') },
    blocking() { void connection?.then(db=>db.close()); connection=undefined },
    terminated() { connection=undefined }
  })
}

function database() {
  return connection ??= connect().catch(error=>{ connection=undefined; throw error })
}

async function digest(value:BufferSource) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',value)), n=>n.toString(16).padStart(2,'0')).join('')
}

async function prepare(input:Session, id=crypto.randomUUID() as string):Promise<BrowserRecord> {
  const {title,note,time,urls,next='',ocr='',tags=[]}=input
  let screenshot:Blob|undefined
  let thumbnail:Blob|undefined
  if (input.img) {
    if (!/^(?:blob:|data:image\/(?:png|jpeg);base64,)/.test(input.img)) throw Error('Invalid screenshot.')
    screenshot = await (await fetch(input.img)).blob()
    const bitmap = await validateImage(screenshot)
    try {
      const scale=Math.min(1,320/Math.max(bitmap.width,bitmap.height))
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(bitmap.width*scale))
      canvas.height=Math.max(1,Math.round(bitmap.height*scale))
      canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height)
      thumbnail=await new Promise<Blob|undefined>(resolve=>canvas.toBlob(blob=>resolve(blob??undefined),'image/jpeg',.8))
    } finally { bitmap.close() }
  }
  const row={id,title,note,time,urls,next,ocr,tags}
  const fingerprint=await digest(new TextEncoder().encode(JSON.stringify([
    title,note,time,urls,next,ocr,tags,screenshot?await digest(await screenshot.arrayBuffer()):''
  ])))
  return {id,revision:crypto.randomUUID(),fingerprint,row,screenshot,thumbnail}
}

function dataUrl(blob:Blob) {
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export const browserMemory = {
  async list() { return (await (await database()).getAll('workspaces')).sort((a,b)=>b.row.time-a.row.time) },
  async save(row:Session) {
    const record=await prepare(row,row.id)
    const tx=(await database()).transaction('workspaces','readwrite')
    if (row.id && !await tx.store.get(row.id)) {
      await tx.done
      throw Error('This workspace was removed. Reopen the library before editing.')
    }
    await tx.store.put(record)
    await tx.done
  },
  async import(rows:Session[]) {
    const prepared:BrowserRecord[]=[]
    for (const row of rows) prepared.push(await prepare(row))
    const db=await database()
    const tx=db.transaction('workspaces','readwrite')
    for (const record of prepared) {
      if (!await tx.store.index('fingerprint').getKey(record.fingerprint)) await tx.store.add(record)
    }
    await tx.done
    const verify=db.transaction('workspaces','readonly')
    for (const record of prepared) {
      if (!await verify.store.index('fingerprint').getKey(record.fingerprint)) throw Error('Could not verify browser storage.')
    }
    await verify.done
  },
  async remove(id:string) { await (await database()).delete('workspaces',id) },
  async removeMigrated(records:BrowserRecord[]) {
    const tx=(await database()).transaction('workspaces','readwrite')
    for (const record of records) {
      const current=await tx.store.get(record.id)
      if (current && current.revision!==record.revision) {
        await tx.done
        throw Error('Browser records changed during migration. The browser copies were kept.')
      }
    }
    for (const record of records) await tx.store.delete(record.id)
    await tx.done
  },
  async clear() { await (await database()).clear('workspaces') },
  async export() {
    const rows:Session[]=[]
    for (const record of await browserMemory.list()) {
      rows.push({...record.row,img:record.screenshot?await dataUrl(record.screenshot):undefined})
    }
    return rows
  },
  async index(record:BrowserRecord, index:NonNullable<BrowserRecord['index']>) {
    const tx=(await database()).transaction('workspaces','readwrite')
    const current=await tx.store.get(record.id)
    if (current?.revision===record.revision) await tx.store.put({...current,index})
    await tx.done
  },
  bytes(records:BrowserRecord[]) {
    return records.reduce((size,record)=>size+(record.screenshot?.size??0)+(record.thumbnail?.size??0)+
      new Blob([JSON.stringify(record.row)]).size+(record.index?.vectors.reduce((sum,vector)=>sum+vector.byteLength,0)??0),0)
  }
}
