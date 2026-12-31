import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Camera, Copy, Pencil, Play, Trash2, X } from 'lucide-react'
import { capture, extension, resume } from '../services/browser'
import { valid } from '../services/storage'
import { readImage } from '../services/engine'
import type { Intelligence } from '../services/intelligence'
import type { Library, Session } from '../types'
import { domain, stamp } from '../utils/memory'
import { Site } from './Memory'

export function Panel({title,close,children}:{title:string,close:()=>void,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog = ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} aria-labelledby="heading" onCancel={close}>
    <div className="panel-head"><h2 id="heading">{title}</h2><button aria-label="Close" className="icon" onClick={close}><X size={20}/></button></div>
    <div className="panel-body">{children}</div>
  </dialog>
}

export function Editor({row,save,analyze,pending}:{row?:Session,save:(row:Session)=>void,analyze?:Intelligence['ocr'],pending:boolean}) {
  const [img,setImg] = useState(row?.img || '')
  const [ocr,setOcr] = useState(row?.ocr || '')
  const [title,setTitle] = useState(row?.title || '')
  const [suggested,setSuggested] = useState(false)
  const [progress,setProgress] = useState('')
  const [retry,setRetry] = useState(false)
  const [busy,setBusy] = useState(false)
  const [tabs,setTabs] = useState<chrome.tabs.Tab[]>([])
  const [error,setError] = useState('')
  const titleInput = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  async function picture(file?:File, repeat=false) {
    if (busy || pending) return
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setError('')
    setRetry(false)
    setProgress(repeat?'Reading screenshot…':file?'Validating image…':'Waiting for capture…')
    let processing = false
    try {
      const image = repeat?img:file?await readImage(file):await capture(request.signal)
      setImg(image)
      if (!repeat) setOcr('')
      if (!analyze) return
      processing = true
      setProgress('Reading screenshot locally…')
      const text = await analyze(image,request.signal,setProgress)
      request.signal.throwIfAborted()
      setOcr(text)
      if (!text) {
        setError('No text recognized. Try a clearer screenshot or save the image.')
        setRetry(true)
      } else if (!titleInput.current?.value.trim() || (suggested && titleInput.current.value===title)) {
        setTitle(text.split('\n')[0].slice(0,100))
        setSuggested(true)
      }
    } catch (e) {
      setError(file || processing ? String(e) : 'Capture cancelled or unavailable. You can still save links.')
      if (processing) setRetry(true)
    } finally {
      setProgress('')
      setBusy(false)
    }
  }
  function removeImage() {
    setImg('')
    setOcr('')
    setError('')
    setRetry(false)
    if (suggested) setTitle('')
    setSuggested(false)
  }
  async function importTabs() {
    try {
      setTabs((await chrome.tabs.query({currentWindow:true})).filter(t=>t.url && valid(t.url)))
    } catch {
      setError('Could not list tabs. Paste links below.')
    }
  }
  return <form className="stack" onPaste={e=>{
    const file = Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'))
    if (file) {e.preventDefault();picture(file)}
  }} onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault()
    const file=e.dataTransfer.files[0]
    if (file) picture(file)
  }} onSubmit={e=>{
    e.preventDefault()
    if (busy || pending) return
    const data = new FormData(e.currentTarget)
    const title = String(data.get('title')).trim()
    const links = String(data.get('urls')).split(/\s+/).filter(Boolean)
    const urls = [...new Set([...links,...data.getAll('tab').map(String)])]
    if (!title || (!img && !urls.length) || !urls.every(valid)) return setError('Enter a task and add a screenshot or valid HTTP(S) links without credentials.')
    const tags = String(data.get('tags')).split(',').map(t=>t.trim()).filter(Boolean)
    save({id:row?.id,title,urls,img,ocr,tags,time:Date.now(),note:String(data.get('note')).trim(),next:String(data.get('next')).trim()})
  }}>
    <label>{suggested?'Suggested title · editable':'Task'}<input ref={titleInput} name="title" autoFocus value={title} maxLength={500} onChange={e=>{setTitle(e.target.value);setSuggested(false)}} placeholder="Debug the login error"/></label>
    <div className="drop-zone stack">
      {img && <img src={img} alt="Snapshot preview"/>}
      <button type="button" className="secondary" disabled={busy || pending} onClick={()=>img?removeImage():picture()}><Camera size={16}/>{img?'Remove snapshot':'Capture one frame'}</button>
      <label className="upload">Upload PNG or JPEG · drop or paste an image
        <input type="file" disabled={busy || pending} accept="image/png,image/jpeg" onChange={e=>{
          const file=e.target.files?.[0]
          e.target.value=''
          if (file) picture(file)
        }}/>
      </label>
      {progress && <p role="status">{progress}</p>}
      {img && !analyze && <p>Browser-only mode · Save the image with a title.</p>}
      {ocr && <label>Extracted text · review before saving<textarea value={ocr} maxLength={50000} onChange={e=>setOcr(e.target.value)}/></label>}
      {analyze && img && !busy && (retry || !ocr) && <button type="button" onClick={()=>picture(undefined,true)}>{retry?'Retry OCR':'Extract screenshot text'}</button>}
    </div>
    <label>Where did you stop?<textarea name="note" defaultValue={row?.note} placeholder="What did you try?"/></label>
    <label>Next step<input name="next" defaultValue={row?.next} placeholder="What comes next?"/></label>
    {extension && <button type="button" className="secondary" onClick={importTabs}>List tabs to choose from</button>}
    {tabs.map(t=><label className="flex gap-2" key={t.id}><input type="checkbox" name="tab" value={t.url}/>{t.title} · {domain(t.url!)}</label>)}
    <label>Page links · one per line<textarea name="urls" defaultValue={row?.urls.join('\n')} placeholder="https://example.org"/></label>
    <label>Tags · comma separated<input name="tags" defaultValue={row?.tags?.join(', ')}/></label>
    <p className="muted text-sm">Check links for private tokens. Screenshots stay on this device.</p>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy || pending}>{pending?'Saving…':row?'Save changes':'Save workspace'}</button>
  </form>
}

export function Recovery({row,library}:{row:Session,library:Library}) {
  const [selected,setSelected] = useState(row.urls)
  const [status,setStatus] = useState('')
  const [related,setRelated] = useState<{id:string,reason:string}[]>([])
  useEffect(()=>{
    let current=true
    library.intelligence.related(row,library.rows,library.sample).then(result=>{if (current) setRelated(result)}).catch(()=>{if (current) setRelated([])})
    return ()=>{current=false}
  },[row,library.intelligence,library.sample])
  const links = library.rows.filter(r=>r!==row && r.urls.some(u=>row.urls.includes(u)))
  const others = [...new Set([...related.flatMap(item=>library.rows.filter(r=>r.id===item.id)),...links])].slice(0,3)
  return <div className="stack">
    <div><small>What you were working on</small><h3>{row.title}</h3><span className="muted">Last saved · {stamp(row.time)}</span></div>
    <div><small>Where you stopped</small><p>{row.note || 'No stopping point saved.'}</p></div>
    <div><small>What to do next</small><p>{row.next || 'No next step saved.'}</p></div>
    {row.img && <img src={row.img} alt="Saved snapshot"/>}
    {row.ocr && <div><small>{row.precomputed?'Precomputed OCR · Synthetic demo':'Extracted screenshot text'}</small><p>{row.ocr}</p></div>}
    {!!row.errors?.length && <div><small>Detected errors</small>{row.errors.map(error=><p key={error}>{error}</p>)}</div>}
    {!!row.tags?.length && <p>Tags · {row.tags.join(', ')}</p>}
    <div><small>Resources to reopen</small>
      {!row.urls.length && <p>This memory contains a screenshot only.</p>}
      {row.urls.map(url=><div key={url} className="resource">
        <input type="checkbox" aria-label={'Reopen '+url} checked={selected.includes(url)} onChange={e=>setSelected(e.target.checked?[...selected,url]:selected.filter(u=>u!==url))}/>
        <Site host={domain(url)}/>
        <a href={url} target="_blank" rel="noreferrer">{url}<ArrowUpRight size={14}/></a>
        <button className="icon" aria-label={'Copy '+url} onClick={async()=>{
          try {
            await navigator.clipboard.writeText(url)
            setStatus('Link copied.')
          } catch {
            setStatus('Select the link text to copy it manually.')
          }
        }}><Copy size={16}/></button>
      </div>)}
    </div>
    {!!row.urls.length && <button className="primary" disabled={!selected.length} onClick={()=>resume(selected).then(setStatus).catch(()=>setStatus('Some tabs could not open. Use the individual links.'))}><Play size={16}/>Resume workspace · {selected.length} tabs</button>}
    <p role="status">{status}</p>
    {!library.sample && <div className="flex gap-3"><button className="secondary" onClick={()=>library.edit(row)}><Pencil size={16}/>Edit workspace</button><button className="danger" onClick={()=>library.remove(row)}><Trash2 size={16}/>Delete</button></div>}
    {!!others.length && <div><small>Related memories</small>{others.map((r,i)=><button className="secondary" key={i} onClick={()=>library.review(r)}>{r.title} · {related.find(item=>item.id===r.id)?.reason || 'Shared link'}</button>)}</div>}
  </div>
}
