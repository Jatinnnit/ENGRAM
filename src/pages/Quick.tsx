import { useEffect, useRef, useState } from 'react'
import { Camera, ArrowUpRight, X, Fingerprint, Bookmark } from 'lucide-react'
import { useCases } from '../hooks/useCases'
import { useDiagnostic } from '../hooks/useDiagnostic'
import { matchIncidents } from '../services/incidents'
import { capture } from '../services/browser'
import { engine } from '../services/engine'
import './quick.css'

declare global {
  interface Window {
    engramDesktop?: {
      onQuickOpen(fn:(text:string)=>void):()=>void
      dismissQuick():void
      showDashboard():void
      openExternal(url:string):Promise<boolean>
    }
  }
}
export function Quick(){
  const api=window.engramDesktop!
  const [sample,setSample]=useState(false)
  const rows=useCases(sample)
  const [text,edit]=useState('')
  const [image,picture]=useState('')
  const [note,write]=useState('')
  const [busy,setBusy]=useState(false)
  const [message,status]=useState('')
  const input=useRef<HTMLTextAreaElement>(null)
  const hash=useDiagnostic(text)
  const match=text.trim() && rows?matchIncidents(text,rows,hash)[0]:undefined
  useEffect(()=>api.onQuickOpen(value=>{
    edit(value);picture('');write('');status('');setSample(false)
    input.current?.focus()
  }),[api])
  async function snap(){
    setSample(false);setBusy(true);status('')
    try{
      const img=await capture(new AbortController().signal)
      picture(img)
      const result=await engine.ocr(img,new AbortController().signal)
      edit(result.text.slice(0,16000))
    }catch{status('Capture or OCR unavailable. Check the local engine or select a window again.')}
    finally{setBusy(false)}
  }
  async function save(){
    setBusy(true)
    try{
      await engine.save({title:note.trim()||'Quick capture',note:'',urls:[],time:Date.now(),img:image,ocr:text})
      status('Workspace saved on this device.');picture('');edit('');write('')
    }catch{status('Could not save. Make sure the local engine is running.')}
    finally{setBusy(false)}
  }
  return <div className="quick-desk">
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
      {image && <div className="quick-review"><img src={image} alt="Review this capture before saving"/><input placeholder="Where did you stop?" maxLength={500} value={note} onChange={e=>write(e.target.value)}/><button className="primary" disabled={busy} onClick={save}><Bookmark size={15}/>Save</button></div>}
      {message && <p role="status">{message}</p>}
    </div>
    <div className="quick-actions"><button className="secondary" disabled={busy} onClick={snap}><Camera size={16}/>Capture window</button>
      <button className="primary" onClick={()=>api.showDashboard()}>Dashboard <ArrowUpRight size={16}/></button></div>
  </div>
}
