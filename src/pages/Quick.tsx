import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bookmark, Camera, Check, ChevronDown, Fingerprint, FolderOpen, Plus, X } from 'lucide-react'
import { useCases } from '../hooks/useCases'
import { useDiagnostic } from '../hooks/useDiagnostic'
import { matchIncidents } from '../services/incidents'
import { capture } from '../services/browser'
import { engine } from '../services/engine'
import { browserMemory } from '../services/browserMemory'
import { storage } from '../services/storage'
import { SourcePicker } from '../components/SourcePicker'
import type { Session } from '../types'
import './quick.css'

const NEW_WORKSPACE = '__new__'

function WorkspaceSelect({
  value,
  workspaces,
  onChange,
}: {
  value: string
  workspaces: Session[]
  onChange: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const selected = value === NEW_WORKSPACE
    ? undefined
    : workspaces.find((w, i) => (w.id ?? 'legacy:' + i) === value)

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  return <div className="quick-select" ref={rootRef}>
    <button
      type="button"
      className="quick-select-trigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label="Target workspace"
      onClick={() => setOpen(v => !v)}
    >
      <span className="quick-select-label">
        {selected ? <FolderOpen size={14} /> : <Plus size={14} />}
        <span>{selected ? selected.title : 'Create new workspace'}</span>
      </span>
      <ChevronDown size={15} className={open ? 'quick-chevron open' : 'quick-chevron'} />
    </button>

    {open && <div className="quick-select-menu" role="listbox" aria-label="Choose workspace">
      <button
        type="button"
        role="option"
        aria-selected={value === NEW_WORKSPACE}
        className="quick-select-option"
        onClick={() => { onChange(NEW_WORKSPACE); setOpen(false) }}
      >
        <Plus size={14} />
        <span className="quick-select-option-text">Create new workspace</span>
        {value === NEW_WORKSPACE && <Check size={14} className="quick-select-check" />}
      </button>

      <div className="quick-select-divider" />

      {workspaces.length ? workspaces.map((w, i) => {
        const id = w.id ?? 'legacy:' + i
        const active = value === id
        return <button
          key={id}
          type="button"
          role="option"
          aria-selected={active}
          className="quick-select-option"
          onClick={() => { onChange(id); setOpen(false) }}
        >
          <FolderOpen size={14} />
          <span className="quick-select-option-text">{w.title}</span>
          {active && <Check size={14} className="quick-select-check" />}
        </button>
      }) : <p className="quick-select-empty">No personal workspaces saved yet</p>}
    </div>}
  </div>
}

export function Quick(){
  const api=window.engramDesktop!
  const [sample,setSample]=useState(false)
  const rows=useCases(sample)
  const [text,edit]=useState('')
  const [image,picture]=useState('')
  const [note,write]=useState('')
  const [title,setTitle]=useState('')
  const [targetId,setTargetId]=useState(NEW_WORKSPACE)
  const [workspaces,setWorkspaces]=useState<Session[]>([])
  const [useEngine,setUseEngine]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,status]=useState('')
  const input=useRef<HTMLTextAreaElement>(null)
  const savePanel=useRef<HTMLDivElement>(null)
  const hash=useDiagnostic(text)
  const match=text.trim() && rows?matchIncidents(text,rows,hash)[0]:undefined

  const loadWorkspaces = useCallback(async () => {
    try {
      const remote = await engine.list()
      setUseEngine(true)
      setWorkspaces(remote.rows)
      return
    } catch {
      setUseEngine(false)
    }
    try {
      const records = await browserMemory.list()
      const legacy = storage.read().rows
      const items: Session[] = [
        ...records.map(record => ({ ...record.row, revision: record.revision })),
        ...legacy,
      ].sort((a, b) => b.time - a.time)
      setWorkspaces(items)
    } catch {
      setWorkspaces(storage.read().rows)
    }
  }, [])

  useEffect(() => { void loadWorkspaces() }, [loadWorkspaces])

  useEffect(()=>api.onQuickOpen(value=>{
    edit(value);picture('');write('');setTitle('');setTargetId(NEW_WORKSPACE);status('');setSample(false)
    void loadWorkspaces()
    input.current?.focus()
  }),[api,loadWorkspaces])

  useEffect(() => {
    if (image) savePanel.current?.scrollIntoView({ block: 'nearest' })
  }, [image])

  async function snap(){
    setSample(false);setBusy(true);status('')
    let img=''
    try{
      img=await capture(new AbortController().signal)
      picture(img)
      void loadWorkspaces()
    }catch{
      status('Capture cancelled or unavailable.')
      setBusy(false)
      return
    }
    try{
      const result=await engine.ocr(img,new AbortController().signal)
      if(result.text) {
        edit(result.text.slice(0,16000))
        if(!title.trim()) setTitle(result.text.split('\n')[0].slice(0,80))
      }
    }catch{
      status('Captured. Local OCR is offline — you can still save to a workspace.')
    }finally{
      setBusy(false)
    }
  }

  async function save(){
    if(!image || busy) return
    setBusy(true);status('')
    const trimmedNote=note.trim()
    const trimmedOcr=text.trim()
    const existing=targetId===NEW_WORKSPACE?undefined:workspaces.find((w,i)=>(w.id??'legacy:'+i)===targetId)
    try{
      const entry:Session = existing ? {
        ...existing,
        time:Date.now(),
        img:image,
        note:[existing.note,trimmedNote].filter(Boolean).join('\n\n'),
        ocr:[existing.ocr,trimmedOcr].filter(Boolean).join('\n\n').slice(0,50000),
      } : {
        title:title.trim()||trimmedNote.slice(0,80)||'Quick capture',
        note:trimmedNote,
        urls:[],
        time:Date.now(),
        img:image,
        ocr:trimmedOcr.slice(0,50000),
      }
      if(useEngine){
        await engine.save(entry)
      }else if(existing && !existing.revision){
        const current=storage.read()
        if(current.blocked) throw Error('Saved browser storage could not be read.')
        const next=[entry,...current.rows.filter(r=>r!==existing)]
        storage.save(next,current.raw)
      }else{
        await browserMemory.save(entry)
        try{
          localStorage.setItem('engram.browser.updated',String(Date.now()))
          if(typeof BroadcastChannel!=='undefined'){
            const ch=new BroadcastChannel('engram-workspaces')
            ch.postMessage('changed')
            ch.close()
          }
        }catch{}
      }
      status(existing?`Saved capture to “${existing.title}”.`:`Created workspace “${entry.title}”.`)
      picture('');edit('');write('');setTitle('');setTargetId(NEW_WORKSPACE)
      await loadWorkspaces()
    }catch(error){
      status(error instanceof Error?error.message:'Could not save capture.')
    }finally{
      setBusy(false)
    }
  }

  return <div className="quick-desk">
    <SourcePicker/>
    <div className="quick-bar"><img src="./engram.svg" alt=""/>ENGRAM <span>Quick access</span>
      <button className="icon ml-auto" aria-label="Close quick access" onClick={()=>api.dismissQuick()}><X size={17}/></button></div>
    <div className="quick-content">
      <div className="flex items-center justify-between"><h2 className="flex items-center gap-2"><Fingerprint size={19}/>Check a past fix</h2>
        {!image && <button className="mode" disabled={busy} onClick={()=>{
          edit(sample?'':'HTTP 401 Unauthorized. Session cookie missing.')
          setSample(!sample)
        }}>{sample?'Back to personal':'Try demo error'}</button>}
      </div>
      <textarea ref={input} aria-label="Error to check" maxLength={16000} placeholder="Paste an error or capture a window…" value={text} onChange={e=>edit(e.target.value)}/>
      <div role="status">
      {match?.kind==='strong'?<><strong>{match.incident.title}</strong><p>{match.reason}</p>
        {match.incident.attempts.filter(a=>a.outcome==='failed').slice(-2).map((a,i)=><p key={i}>Failed · {a.change}</p>)}
        <p className="quick-fix">{match.incident.fix||'No fix recorded yet.'}</p><p>{match.incident.verification}</p></>:
        <p>{!rows?'Connecting to personal cases…':text.trim()?'No reliable match. '+(match?.reason??''):rows.length+' personal cases · Ctrl + Shift + D checks copied text.'}</p>}
      </div>
      {image && <div className="quick-save-panel" ref={savePanel}>
        <div className="quick-save-top">
          <img src={image} alt="Review this capture before saving"/>
          <div className="quick-save-fields">
            <div className="quick-field">
              <span className="quick-field-label">Save to</span>
              <WorkspaceSelect value={targetId} workspaces={workspaces} onChange={setTargetId}/>
            </div>
            {targetId===NEW_WORKSPACE && <input aria-label="New workspace title" placeholder="Workspace title (optional)" maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/>}
            <input aria-label="Where did you stop?" placeholder={targetId===NEW_WORKSPACE?'Where did you stop?':'Add a note to this workspace (optional)'} maxLength={500} value={note} onChange={e=>write(e.target.value)}/>
          </div>
        </div>
        <div className="quick-save-foot">
          <span>Saves to {useEngine?'local engine':'browser library (IndexedDB)'}{!workspaces.length && targetId===NEW_WORKSPACE?' · First personal workspace':''}</span>
          <div className="flex gap-2">
            <button type="button" className="secondary" disabled={busy} onClick={()=>{picture('');status('')}}>Discard</button>
            <button type="button" className="primary" disabled={busy} onClick={save}><Bookmark size={15}/>{targetId===NEW_WORKSPACE?'Save new':'Update workspace'}</button>
          </div>
        </div>
      </div>}
      {message && <p className="quick-status" role="status">{message}</p>}
    </div>
    <div className="quick-actions"><button className="secondary" disabled={busy} onClick={snap}><Camera size={16}/>Capture window</button>
      <button className="primary" onClick={()=>api.showDashboard()}>Dashboard <ArrowUpRight size={16}/></button></div>
  </div>
}
