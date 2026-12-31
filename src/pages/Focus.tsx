import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Circle, Pause, Play, Square, Trash2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Panel } from '../components/Workspace'
import { Select } from '../components/Select'
import { Comparison } from '../components/InvestigationViews'
import { focusApi, elapsed, demo } from '../services/focus'
import { valid } from '../services/storage'
import { clock, stamp } from '../utils/memory'
import type { FocusSession, Frame, Library, Session } from '../types'
import type { useFocus } from '../hooks/useFocus'
import './layoutPages.css'

type Recorder = ReturnType<typeof useFocus>

export function Indicator({recorder:r}:{recorder:Recorder}) {
  const s = r.active
  if (!s) return null
  const time = r.clock-s.start
  return <div className="recording" aria-label="Focus session controls">
    <strong><Circle size={11} fill="currentColor"/>{r.paused?'Paused':'Recording'}</strong>
    <span>{elapsed(time)} elapsed · {elapsed(s.duration*60000-time)} left</span>
    <span>{s.frames.length} saved · {s.skipped} skipped</span>
    <button onClick={()=>r.pause(!r.paused)}>{r.paused?<Play size={15}/>:<Pause size={15}/>}{r.paused?'Resume':'Pause'}</button>
    <button onClick={()=>r.finish()}><Square size={14}/>Stop</button>
    <button onClick={()=>r.finish(true)}>Discard session</button>
  </div>
}

function Setup({recorder:r,close}:{recorder:Recorder,close:()=>void}) {
  return <Panel title="Start Focus Session" close={close}>
    <form className="stack" onSubmit={e=>{
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      const title = String(data.get('title')).trim()
      if (!title) return
      close()
      r.start({title,note:String(data.get('note')),duration:Number(data.get('duration')),interval:Number(data.get('interval'))})
    }}>
      <label>Session title<input name="title" autoFocus required maxLength={200} pattern=".*\S.*"/></label>
      <label>Task description · optional<textarea name="note" maxLength={4000}/></label>
      <label>Duration<Select fullWidth ariaLabel="Duration" name="duration" defaultValue="5" options={[5,15,30,60].map(m=>({value:String(m),label:`${m} minutes`}))}/></label>
      <label>Capture interval<Select fullWidth ariaLabel="Capture interval" name="interval" defaultValue="15" options={[10,15,30].map(s=>({value:String(s),label:`${s} seconds`}))}/></label>
      <p>Choose one tab or window in the browser prompt. ENGRAM checks for changes and processes screenshots locally. Sensitive content visible in that source may be saved. Audio is off.</p>
      <p>Pause stops new screenshots while sharing stays open. Stop ends sharing and lets you review captures before retaining them.</p>
      <div className="flex gap-3"><button className="primary">Start</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
    </form>
  </Panel>
}

function Picture({frame,thumb=false}:{frame:Frame,thumb?:boolean}) {
  const [src,setSrc] = useState('')
  const [failed,setFailed] = useState(false)
  const ref=useRef<HTMLImageElement>(null)
  useEffect(()=>{
    const controller=new AbortController()
    let url=''
    function load() {
      focusApi.image(frame.id,thumb,controller.signal).then(value=>{
        if (controller.signal.aborted) {
          if (value.startsWith('blob:')) URL.revokeObjectURL(value)
          return
        }
        url=value
        setSrc(value)
      }).catch(()=>{if (!controller.signal.aborted) setFailed(true)})
    }
    const observer=new IntersectionObserver(entries=>{
      if (entries.some(e=>e.isIntersecting)) {
        observer.disconnect()
        load()
      }
    })
    if (thumb && ref.current) observer.observe(ref.current)
    else load()
    return ()=>{
      observer.disconnect()
      controller.abort()
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    }
  },[frame.id,thumb])
  if (failed) return <span>Screenshot unavailable</span>
  return <img ref={ref} loading={thumb?'lazy':'eager'} src={src||undefined} alt={thumb?'':'Screenshot at '+clock(frame.time)}/>
}

function Summary({session:s,library}:{session:FocusSession,library:Library}) {
  const [related,setRelated]=useState<string[]>([])
  useEffect(()=>{
    if (!s.demo && s.status==='saved') focusApi.related(s.id).then(items=>setRelated(items.map(i=>i.id))).catch(()=>setRelated([]))
  },[s.id,s.status])
  const words = new Map<string,number>()
  for (const frame of s.frames) {
    for (const word of frame.ocr.toLowerCase().match(/[a-z]{4,}/g)??[]) {
      if (!['that','with','from','this','your','have','will','developerworkspace','syntheticdemo','synthetic','demo'].includes(word)) words.set(word,(words.get(word)??0)+1)
    }
  }
  const terms = [...words].sort((a,b)=>b[1]-a[1]).slice(0,6)
  const links=library.rows.filter(row=>related.includes(row.id??'') || row.urls.some(u=>s.urls.includes(u)))
  return <section className="box stack">
    <h2>Session summary</h2>
    <p>{elapsed((s.end??Date.now())-s.start)} elapsed · {s.frames.length} retained captures · {s.frames.flatMap(f=>f.errors).length} error markers</p>
    {s.frames.filter(f=>f.errors.length).map(f=><Link key={f.id} className="text-btn" to={'/focus?id='+s.id+'&frame='+f.id}>{clock(f.time)} · {f.errors.join(' · ')}</Link>)}
    {!s.demo && <p>{s.examined} frames examined · {s.skipped} duplicates skipped · {s.frames.reduce((n,f)=>n+f.ms,0)} ms OCR · {(s.frames.reduce((n,f)=>n+f.bytes,0)/1024).toFixed(1)} KiB stored</p>}
    {!!terms.length && <p>Frequent terms · {terms.map(([word,n])=>word+' × '+n).join(' · ')}</p>}
    {s.frames.length>0 && <div><small>Most recent capture · {stamp(s.frames.at(-1)!.time)}</small><p>{s.frames.at(-1)!.ocr.slice(0,280)||'No text detected.'}</p></div>}
    {s.next && <div><small>Saved next action</small><p>{s.next}</p></div>}
    {s.urls.map(url=><a className="text-btn" key={url} href={url} target="_blank" rel="noreferrer">{url}</a>)}
    {!!links.length && <div><small>Related workspaces</small>{links.slice(0,3).map((r,i)=><button className="secondary" key={i} onClick={()=>library.review(r)}>{r.title}</button>)}</div>}
  </section>
}

function Replay({session:s,recorder:r,library}:{session:FocusSession,recorder:Recorder,library:Library}) {
  const [params,setParams]=useSearchParams()
  const [query,setQuery]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const frames=s.frames
  const index=Math.max(0,frames.findIndex(f=>f.id===params.get('frame')))
  const frame=frames[index]
  function seek(i:number) {
    if (frames[i]) setParams({id:s.id,frame:frames[i].id},{replace:true})
  }
  useEffect(()=>{
    const strip = document.querySelector<HTMLElement>('.filmstrip')
    const current = strip?.querySelector<HTMLElement>('[aria-current=true]')
    if (strip && current) strip.scrollLeft = current.offsetLeft - (strip.clientWidth-current.clientWidth)/2
  },[index])
  const term=query.trim().toLowerCase().replace(/\s+/g,'')
  const matches=frames.filter(f=>term && (f.ocr+' '+f.errors.join(' ')).toLowerCase().replace(/\s+/g,'').includes(term))
  async function change(operation:()=>Promise<FocusSession>) {
    setBusy(true)
    try {r.update(await operation());setError('')} catch(e){setError(String(e))} finally{setBusy(false)}
  }
  return <div className="replay" onKeyDown={e=>{
    if ((e.target as Element).closest('input,textarea,select')) return
    if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault()
      seek(index+(e.key==='ArrowLeft'?-1:1))
    }
  }} tabIndex={0}>
    <button className="text-btn" onClick={()=>setParams({})}><ChevronLeft size={16}/>All focus sessions</button>
    <h1>{s.title}</h1>
    <p>{s.note && s.note+' · '}{stamp(s.start)} · {s.demo?'Synthetic demo · Read-only · Precomputed OCR':s.status==='review'?'Review before saving':'Saved session'}</p>
    {frame && <>
      <div className="replay-grid">
        <div className="viewer"><Picture key={frame.id} frame={frame}/></div>
        <div className="box stack evidence">
          <small>Extracted text · {clock(frame.time)}</small>
          <p>{frame.ocr||'No text detected.'}</p>
          {frame.errors.map(e=><p key={e} role="alert">{e}</p>)}
          {!!frame.ocr && (!!s.demo===library.sample
            ? <Link className="secondary" to={'/debug?'+new URLSearchParams({session:s.id,frame:frame.id})}>Check in Debug Memory</Link>
            : <p>Switch to {s.demo?'demo':'personal'} mode to check this capture in Debug Memory.</p>)}
          {!s.demo && <button className="danger" disabled={busy} onClick={()=>{if(confirm('Delete this capture and its extracted text?')) change(()=>focusApi.removeFrame(s.id,frame.id))}}>Delete capture</button>}
        </div>
      </div>
      <div className="transport">
        <button className="icon" aria-label="Previous capture" disabled={!index} onClick={()=>seek(index-1)}><ChevronLeft/></button>
        <span>{index+1} / {frames.length}</span>
        <input aria-label="Seek capture" type="range" min="0" max={frames.length-1} value={index} onChange={e=>seek(Number(e.target.value))}/>
        <span>{elapsed(frame.time-s.start)}</span>
        <button className="icon" aria-label="Next capture" disabled={index===frames.length-1} onClick={()=>seek(index+1)}><ChevronRight/></button>
      </div>
      <div className="filmstrip">{frames.map((f,i)=><button key={f.id} aria-current={i===index} onClick={()=>seek(i)}>
        <Picture frame={f} thumb/><span>{elapsed(f.time-s.start)} · {clock(f.time)} {f.errors.length>0 && <b>· Error</b>}</span>
      </button>)}</div>
      <div className="search"><input aria-label="Search within session" placeholder="Search captured text…" value={query} onChange={e=>setQuery(e.target.value)}/></div>
      <div className="filters">{(query.trim()?matches:frames.filter(f=>f.errors.length)).map(f=><button key={f.id} className="secondary" onClick={()=>seek(frames.indexOf(f))}>{clock(f.time)} · {f.errors[0]||'Text match'}</button>)}
        {query.trim() && !matches.length && <p>No matching captures.</p>}
      </div>
    </>}
    {!frame && <p>No captures retained.</p>}
    {frames.length>1 && <details className="investigation mb-5">
      <summary className="cursor-pointer">Debugging Time Machine · Compare captured text</summary>
      <Comparison key={frames.length} moments={frames.map((f,i)=>({
        label:'Capture '+(i+1)+' · '+clock(f.time),change:f.errors.join(' · '),message:f.ocr
      }))}/>
    </details>}
    {error && <p role="alert">{error}</p>}
    <div className={s.demo?'':'replay-grid'}>
      <Summary session={s} library={library}/>
      {!s.demo && <form className="box stack" onSubmit={e=>{
        e.preventDefault()
        const data=new FormData(e.currentTarget)
        const urls=String(data.get('urls')).split(/\s+/).filter(Boolean)
        if (!urls.every(valid)) return setError('Use HTTP or HTTPS links without credentials.')
        change(()=>focusApi.retain(s.id,String(data.get('next')),urls))
      }}>
        <label>Next action<input name="next" defaultValue={s.next}/></label>
        <label>Approved resources · one URL per line<textarea name="urls" defaultValue={s.urls.join('\n')}/></label>
        <button disabled={busy} className="primary">{s.status==='saved'?'Save changes':'Retain session'}</button>
        <button type="button" className="danger" disabled={busy} onClick={async()=>{
          if (!confirm('Delete the entire session and all captures?')) return
          try {r.setSessions(await focusApi.remove(s.id));setParams({})} catch(e){setError(String(e))}
        }}><Trash2 size={15}/>Delete session</button>
      </form>}
    </div>
  </div>
}

export function Focus({recorder:r,library,personal,available}:{recorder:Recorder,library:Library,personal:Session[],available:boolean}) {
  const [setup,setSetup]=useState(false)
  const [params,setParams]=useSearchParams()
  const sessions=[demo,...r.sessions]
  const selected=sessions.find(s=>s.id===params.get('id'))
  if (selected && selected.status!=='active') {
    const rows=selected.demo?(library.sample?library.rows:[]):personal
    return <Replay key={selected.id} session={selected} recorder={r} library={{...library,rows}}/>
  }
  return <>
    <div className="focus-head">
      <h1>Focus Sessions</h1>
      <div className="focus-head-actions">
        {!available && <p>Start the local engine with OCR to capture a session.</p>}
        {r.starting && <button className="secondary" onClick={()=>r.finish()}>Cancel browser sharing request</button>}
        <button className="primary" disabled={!available||!!r.active||r.starting} onClick={()=>setSetup(true)}>Start Focus Session</button>
      </div>
    </div>
    <div className="focus-list">
      {sessions.map(s=><section className="box focus-card" key={s.id}>
        <div className="focus-card-copy">
          <h2>{s.title}</h2>
          <p>{s.demo?'Synthetic demo · Read-only':s.status==='review'?'Awaiting review':s.status==='active'?'Active':'Saved'} · {s.frames.length} screenshots · {stamp(s.start)}</p>
        </div>
        {s.status!=='active'?<button className="secondary" onClick={()=>setParams({id:s.id})}>{s.status==='review'?'Review captures':'Replay session'}</button>:
          !r.active && <button className="secondary" onClick={()=>focusApi.stop(s.id).then(r.update)}>End session and review</button>}
      </section>)}
    </div>
    {setup && <Setup recorder={r} close={()=>setSetup(false)}/>}
  </>
}
