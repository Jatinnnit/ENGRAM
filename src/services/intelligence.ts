import type { Session } from '../types'
import { engine, type Match } from './engine'
import { focusApi } from './focus'
import { browserMemory, type BrowserRecord } from './browserMemory'
import { assets, model, modelCache, ocrCache } from './browserAssets'
import { createEmbeddingWorker } from './embeddingClient'

type Related = Pick<Match,'id'|'reason'>
export interface Intelligence {
  mode:'python'|'browser'|'keyword'
  search(query:string,rows:Session[],demo:boolean,signal?:AbortSignal):Promise<Match[]>
  recall(query:string,rows:Session[],demo:boolean):Promise<Match[]>
  related(row:Session,rows:Session[],demo:boolean):Promise<Related[]>
  ocr?(image:string,signal:AbortSignal,progress:(message:string)=>void):Promise<string>
}

export const keyword: Intelligence = {
  mode:'keyword', search:async()=>[], recall:async()=>[], related:async()=>[]
}

export const python: Intelligence = {
  mode:'python',
  search:(query,_rows,demo,signal)=>engine.search(query,demo,signal??new AbortController().signal),
  recall:(query,_rows,demo)=>focusApi.recall(query,demo),
  related:(row,_rows,demo)=>row.id?engine.related(row.id,demo):Promise.resolve([]),
  ocr:async(image,signal)=>(await engine.ocr(image,signal)).text
}

export type ModelStatus = {state:'idle'|'downloading'|'loading'|'ready'|'failed',loaded?:number}
type WorkerResult = {id:number,vectors?:Float32Array[],error?:string,embeddingMs?:number} & Partial<ModelStatus>
type Part = {source:string,text:string}
type Indexed = {parts:Part[],vectors:Float32Array[]}
const stopWords=new Set('where was i having trouble with the my a an is to in find show me unable issue what did it were of for on studying'.split(' '))
const errors=/\b(?:HTTP\s*[1-5]\d\d(?!\d)|(?:401|403|404|500|502|503)\b|[a-z]*Error:|[A-Za-z]*Exception:|ECONNREFUSED|connection refused|no module named)[^\r\n]*/gi

export function detectedErrors(row:Session) {
  return [...new Set([row.note,row.ocr??''].join('\n').match(errors)??[])].slice(0,10).map(text=>text.slice(0,240))
}

function chunks(row:Session):Part[] {
  const sections=[['Task',row.title],['Notes',row.note],['Next step',row.next??''],
    ['Tags',row.tags?.join(' ')??''],['Screenshot text',row.ocr??''],
    ...row.urls.map(url=>{const parsed=new URL(url);return ['Website',parsed.hostname+' '+parsed.pathname.replaceAll('/',' ')]})]
  return sections.flatMap(([source,text])=>{
    const words=text.match(/\S{1,120}/gu)??[]
    const parts:Part[]=[]
    for (let start=0;start<words.length;start+=48) parts.push({source,text:words.slice(start,start+64).join(' ')})
    return parts
  })
}

function cosine(a:Float32Array,b:Float32Array) {
  let score=0
  for (let i=0;i<a.length;i++) score+=a[i]*b[i]
  return score
}

export class BrowserIntelligence implements Intelligence {
  readonly mode='browser'
  private worker?:Worker
  private sequence=0
  private pending=new Map<number,(result:WorkerResult)=>void>()
  private indexed=new Map<string,Promise<Indexed>>()
  private records=new Map<string,BrowserRecord>()
  private status:ModelStatus={state:'idle'}
  private listeners=new Set<()=>void>()

  snapshot=()=>this.status
  subscribe=(listener:()=>void)=>{
    this.listeners.add(listener)
    return ()=>{this.listeners.delete(listener)}
  }

  private report(status:ModelStatus) {
    this.status=status
    this.listeners.forEach(listener=>listener())
  }

  private stopWorker() {
    this.worker?.terminate()
    this.worker=undefined
    for (const [id,finish] of this.pending) finish({id,error:'Browser inference was interrupted.'})
    this.pending.clear()
    this.indexed.clear()
  }

  private request(texts?:string[]):Promise<Float32Array[]> {
    if (!this.worker) {
      const worker=createEmbeddingWorker()
      worker.onmessage=(event:MessageEvent<WorkerResult>)=>{
        const result=event.data
        if (result.state) this.report({state:result.state,loaded:result.loaded})
        else this.pending.get(result.id)?.(result)
      }
      worker.onerror=()=>{
        this.stopWorker()
        this.report({state:'failed'})
      }
      this.worker=worker
    }
    const id=++this.sequence
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{
        this.stopWorker()
        this.report({state:'failed'})
      },180000)
      this.pending.set(id,result=>{
        clearTimeout(timeout)
        this.pending.delete(id)
        if (result.embeddingMs!==undefined) {
          performance.clearMeasures('engram-embedding')
          performance.measure('engram-embedding',{start:performance.now()-result.embeddingMs,duration:result.embeddingMs})
        }
        if (result.vectors) resolve(result.vectors)
        else reject(Error(result.error))
      })
      this.worker!.postMessage({id,base:assets(),texts})
    })
  }

  async enable() {
    if (['downloading','loading','ready'].includes(this.status.state)) return
    this.report({state:'loading'})
    let worker:Worker|undefined
    try {
      const start=performance.now()
      const loading=this.request()
      worker=this.worker
      await loading
      if (worker!==this.worker) return
      performance.clearMeasures('engram-model-load')
      performance.measure('engram-model-load',{start,end:performance.now()})
      this.report({state:'ready'})
    } catch {
      if (worker && worker!==this.worker) return
      this.stopWorker()
      this.report({state:'failed'})
    }
  }

  async clearAssets() {
    this.stopWorker()
    this.report({state:'idle'})
    if (globalThis.caches) await caches.delete(modelCache)
    await new Promise<void>((resolve,reject)=>{
      // Tesseract uses its own IndexedDB cache. Remove only ENGRAM's English data.
      const request=indexedDB.open('keyval-store')
      request.onupgradeneeded=()=>request.result.createObjectStore('keyval')
      request.onerror=()=>reject(request.error)
      request.onsuccess=()=>{
        const db=request.result
        if (!db.objectStoreNames.contains('keyval')) { db.close();resolve();return }
        const tx=db.transaction('keyval','readwrite')
        tx.objectStore('keyval').delete(ocrCache+'/eng.traineddata')
        tx.oncomplete=()=>{db.close();resolve()}
        tx.onabort=()=>{db.close();reject(tx.error)}
      }
    })
  }

  setRecords(records:BrowserRecord[]) {
    const next=new Map(records.map(record=>[record.id,record]))
    for (const previous of this.records.values()) {
      if (next.get(previous.id)?.revision!==previous.revision) this.indexed.delete(previous.revision)
    }
    this.records=next
  }

  ocr:NonNullable<Intelligence['ocr']> = async(image,signal,progress)=>{
    const {recognize}=await import('./browserOcr')
    return recognize(image,signal,progress)
  }

  private index(row:Session,demo:boolean) {
    const record=!demo && row.id?this.records.get(row.id):undefined
    const key=record?.revision??(demo && row.id?'demo:'+row.id:undefined)
    const existing=key && this.indexed.get(key)
    if (existing) return existing
    const task=(async()=>{
      const parts=chunks(row)
      if (record?.index?.model===model.key && record.index.vectors.length===parts.length) {
        return {parts,vectors:record.index.vectors}
      }
      const vectors=parts.length?await this.request(parts.map(part=>part.text)):[]
      if (record) await browserMemory.index(record,{model:model.key,vectors}).catch(()=>{})
      return {parts,vectors}
    })()
    if (key) {
      this.indexed.set(key,task)
      void task.catch(()=>{if (this.indexed.get(key)===task) this.indexed.delete(key)})
    }
    return task
  }

  async indexPersonal(rows:Session[], signal:AbortSignal) {
    for (const row of rows) {
      if (signal.aborted || this.status.state!=='ready') return
      await this.index(row,false)
    }
  }

  async search(query:string,rows:Session[],demo:boolean,signal?:AbortSignal) {
    const clean=query.trim().slice(0,1000)
    const words=[...new Set(clean.toLowerCase().match(/[\p{L}\p{N}_]+/gu)??[])].filter(word=>!stopWords.has(word))
    if (!words.length) return []
    const codes=clean.toLowerCase().match(/\b(?:[1-5]\d\d|[a-z]+error|econnrefused)\b/g)??[]
    const [vector]=await this.request([clean])
    const hits:{code:boolean,score:number,match:Match}[]=[]
    for (const [position,row] of rows.entries()) {
      signal?.throwIfAborted()
      const {parts,vectors}=await this.index(row,demo)
      const text=parts.map(part=>part.text.toLowerCase()).join(' ')
      const terms=words.filter(word=>text.includes(word))
      const exact=terms.length===words.length
      const code=codes.some(token=>new RegExp(/^\d/.test(token)?'(?<!\\d)'+token+'(?!\\d)':'\\b'+token+'\\b').test(text))
      let similarity=-1
      let best=0
      vectors.forEach((candidate,i)=>{
        const score=cosine(vector,candidate)
        if (score>similarity) {similarity=score;best=i}
      })
      if (!exact && !code && similarity<.37) continue
      if (exact || code) {
        let most=-1
        parts.forEach((part,i)=>{
          const count=terms.filter(term=>part.text.toLowerCase().includes(term)).length
          if (count>most) {most=count;best=i}
        })
      }
      const part=parts[best]
      if (!part) continue
      hits.push({code,score:similarity+.25*terms.length/words.length+.35*Number(exact),match:{
        id:row.id??'browser:'+position, reason:code?'Error code':exact?'Keywords':'Semantic match',
        source:part.source,excerpt:part.text.slice(0,220)
      }})
    }
    return hits.sort((a,b)=>Number(b.code)-Number(a.code)||b.score-a.score).map(hit=>hit.match)
  }

  recall(query:string,rows:Session[],demo:boolean) { return this.search(query,rows,demo) }

  async related(row:Session,rows:Session[],demo:boolean) {
    const target=await this.index(row,demo)
    const matches:{score:number,match:Related}[]=[]
    for (const [position,other] of rows.entries()) {
      if (other===row || (row.id && row.id===other.id)) continue
      const shared=other.urls.some(url=>row.urls.includes(url))
      const candidate=await this.index(other,demo)
      let score=-1
      for (const first of target.vectors) for (const second of candidate.vectors) score=Math.max(score,cosine(first,second))
      if (shared || score>=.52) matches.push({score:score+(shared?2:0),match:{id:other.id??'browser:'+position,reason:shared?'Shared link':'Similar content'}})
    }
    return matches.sort((a,b)=>b.score-a.score).slice(0,3).map(result=>result.match)
  }
}
