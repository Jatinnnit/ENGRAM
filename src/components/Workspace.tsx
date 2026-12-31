import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, ArrowRight, ArrowUpRight, Camera, ChevronDown, ChevronRight, Clock3, Copy, FileText, Pencil, Play, Trash2, X } from 'lucide-react'
import { capture, extension, resume } from '../services/browser'
import { valid } from '../services/storage'
import { readImage } from '../services/engine'
import type { Intelligence } from '../services/intelligence'
import type { Library, Session } from '../types'
import { domain, stamp } from '../utils/memory'
import { Site } from './Memory'
import './recovery.css'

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
  async function copyText(value:string, label:string) {
    try {
      await navigator.clipboard.writeText(value)
      setStatus(label)
    } catch {
      setStatus('Select the text to copy it manually.')
    }
  }
  function linkParts(url:string) {
    try {
      const parsed = new URL(url)
      const path = (parsed.pathname === '/' ? '' : parsed.pathname) + parsed.search
      return { host: parsed.hostname.replace(/^www\./,''), path: path || 'Home' }
    } catch {
      return { host: url, path: '' }
    }
  }
  const hasNotes = Boolean(row.note || row.next)
  return <div className="recovery">
    <div className="recovery-header">
      <h3>{row.title}</h3>
      <div className="recovery-meta">
        <span className="recovery-time"><Clock3 size={13}/>{stamp(row.time)}</span>
        {!!row.tags?.length && <div className="recovery-tags">{row.tags.map(tag=><span className="recovery-tag" key={tag}>{tag}</span>)}</div>}
      </div>
    </div>

    {row.next && <div className="recovery-next">
      <ArrowRight size={15}/>
      <div className="recovery-next-copy"><span>Next step</span><p>{row.next}</p></div>
    </div>}

    {row.note && <section className="recovery-section">
      <p className="recovery-label">Where you stopped</p>
      <p className="recovery-note">{row.note}</p>
    </section>}

    {!hasNotes && !row.img && <p className="recovery-empty-note">No stopping point or next step saved yet.</p>}

    {!!row.errors?.length && <section className="recovery-errors" aria-label="Detected errors">
      <div className="recovery-errors-head">
        <span className="recovery-errors-title"><AlertCircle size={14}/>Detected {row.errors.length===1?'error':'errors'}</span>
        <button type="button" className="recovery-copy-btn" onClick={()=>copyText(row.errors!.join('\n'), 'Error copied.')}><Copy size={12}/>Copy</button>
      </div>
      <div className="recovery-errors-list">{row.errors.map(error=><code key={error}>{error}</code>)}</div>
    </section>}

    {(row.img || row.ocr) && <section className="recovery-media">
      {row.img && <div className="recovery-frame"><img src={row.img} alt="Saved snapshot"/></div>}
      {row.ocr && <details className="recovery-ocr" open={!row.img}>
        <summary>
          <span className="recovery-ocr-summary-left">
            <FileText size={14}/>
            <span>{row.precomputed?'Extracted text · Demo OCR':'Extracted screenshot text'}</span>
          </span>
          <ChevronDown size={15} className="recovery-ocr-chevron"/>
        </summary>
        <div className="recovery-ocr-body">
          <pre>{row.ocr}</pre>
          <button type="button" className="recovery-copy-btn" onClick={()=>copyText(row.ocr!, 'Extracted text copied.')}><Copy size={12}/>Copy text</button>
        </div>
      </details>}
    </section>}

    <section className="recovery-section">
      <div className="recovery-label-row">
        <p className="recovery-label">Resources</p>
        {!!row.urls.length && <span className="recovery-count">{selected.length} of {row.urls.length} selected</span>}
      </div>
      {!row.urls.length ? <div className="recovery-empty-row">Screenshot only · no links attached</div> : <div className="recovery-resources">
        {row.urls.map(url=>{
          const {host, path} = linkParts(url)
          return <div key={url} className="resource">
            <input type="checkbox" aria-label={'Reopen '+url} checked={selected.includes(url)} onChange={e=>setSelected(e.target.checked?[...selected,url]:selected.filter(u=>u!==url))}/>
            <Site host={domain(url)}/>
            <div className="recovery-link-wrap">
              <a href={url} target="_blank" rel="noreferrer" title={url}>
                <span className="recovery-link-host">{host}</span>
                <ArrowUpRight size={13}/>
              </a>
              <span className="recovery-link-path" title={url}>{path}</span>
            </div>
            <button type="button" className="icon" aria-label={'Copy '+url} onClick={()=>copyText(url, 'Link copied.')}><Copy size={15}/></button>
          </div>
        })}
      </div>}
    </section>

    {!!others.length && <section className="recovery-section">
      <p className="recovery-label">Related memories</p>
      <div className="recovery-related">
        {others.map((r,i)=><button type="button" className="recovery-related-item" key={i} onClick={()=>library.review(r)}>
          <div className="recovery-related-copy">
            <strong>{r.title}</strong>
            <span>{related.find(item=>item.id===r.id)?.reason || 'Shared link'}</span>
          </div>
          <ChevronRight size={15}/>
        </button>)}
      </div>
    </section>}

    {(!!row.urls.length || !library.sample || !!status) && <div className="recovery-actions">
      {!!row.urls.length && <button className="primary" disabled={!selected.length} onClick={()=>resume(selected).then(setStatus).catch(()=>setStatus('Some tabs could not open. Use the individual links.'))}><Play size={15}/>Resume workspace · {selected.length} {selected.length===1?'tab':'tabs'}</button>}
      {!library.sample && <div className="recovery-manage">
        <button className="secondary" onClick={()=>library.edit(row)}><Pencil size={15}/>Edit workspace</button>
        <button className="danger" onClick={()=>library.remove(row)}><Trash2 size={15}/>Delete</button>
      </div>}
      {status && <p className="recovery-status" role="status">{status}</p>}
    </div>}
  </div>
}
