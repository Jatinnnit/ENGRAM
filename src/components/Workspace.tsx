import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Camera, Copy, Pencil, Play, Trash2, X } from 'lucide-react'
import { capture, extension, resume } from '../services/browser'
import { valid } from '../services/storage'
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

export function Editor({row,save}:{row?:Session,save:(row:Session)=>void}) {
  const [img,setImg] = useState(row?.img || '')
  const [busy,setBusy] = useState(false)
  const [tabs,setTabs] = useState<chrome.tabs.Tab[]>([])
  const [error,setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  async function snap() {
    if (img) return setImg('')
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setError('')
    try {
      setImg(await capture(request.signal))
    } catch {
      setError('Capture cancelled or unavailable. You can still save links.')
    } finally {
      setBusy(false)
    }
  }
  async function importTabs() {
    try {
      setTabs((await chrome.tabs.query({currentWindow:true})).filter(t=>t.url && valid(t.url)))
    } catch {
      setError('Could not list tabs. Paste links below.')
    }
  }
  return <form className="stack" onSubmit={e=>{
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const title = String(data.get('title')).trim()
    const links = String(data.get('urls')).split(/\s+/).filter(Boolean)
    const urls = [...new Set([...links,...data.getAll('tab').map(String)])]
    if (!title || !urls.length || !urls.every(valid)) return setError('Enter a task and at least one valid HTTP or HTTPS link without embedded credentials.')
    save({title,urls,img,time:Date.now(),note:String(data.get('note')).trim(),next:String(data.get('next')).trim()})
  }}>
    <label>Task<input name="title" autoFocus defaultValue={row?.title} placeholder="Debug the login error"/></label>
    <label>Where did you stop?<textarea name="note" defaultValue={row?.note} placeholder="What did you try?"/></label>
    <label>Next step<input name="next" defaultValue={row?.next} placeholder="What comes next?"/></label>
    {extension && <button type="button" className="secondary" onClick={importTabs}>List tabs to choose from</button>}
    {tabs.map(t=><label className="flex gap-2" key={t.id}><input type="checkbox" name="tab" value={t.url}/>{t.title} · {domain(t.url!)}</label>)}
    <label>Page links · one per line<textarea name="urls" defaultValue={row?.urls.join('\n')} placeholder="https://example.org"/></label>
    <p className="muted text-sm">Check links for private tokens. Screenshots stay in this browser.</p>
    {img && <img src={img} alt="Snapshot preview"/>}
    <button type="button" className="secondary" disabled={busy} onClick={snap}><Camera size={16}/>{img?'Remove snapshot':busy?'Waiting for capture…':'Capture one frame'}</button>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{row?'Save changes':'Save workspace'}</button>
  </form>
}

export function Recovery({row,library}:{row:Session,library:Library}) {
  const [selected,setSelected] = useState(row.urls)
  const [status,setStatus] = useState('')
  return <div className="stack">
    <div><small>What you were working on</small><h3>{row.title}</h3><span className="muted">{stamp(row.time)}</span></div>
    <div><small>Where you stopped</small><p>{row.note || 'No stopping point saved.'}</p></div>
    <div><small>What to do next</small><p>{row.next || 'No next step saved.'}</p></div>
    {row.img && <img src={row.img} alt="Saved snapshot"/>}
    <div><small>Resources to reopen</small>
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
    <button className="primary" disabled={!selected.length} onClick={()=>resume(selected).then(setStatus).catch(()=>setStatus('Some tabs could not open. Use the individual links.'))}><Play size={16}/>Open selected tabs ({selected.length})</button>
    <p role="status">{status}</p>
    {!library.sample && <div className="flex gap-3"><button className="secondary" onClick={()=>library.edit(row)}><Pencil size={16}/>Edit workspace</button><button className="danger" onClick={()=>library.remove(row)}><Trash2 size={16}/>Delete</button></div>}
  </div>
}
