import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, CheckCircle2, CircleHelp, CircleX, Download, Fingerprint, Network, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { demo } from '../services/focus'
import { casesShared, saveCases, useCases } from '../hooks/useCases'
import { matchIncidents, demoIncidents, type Incident } from '../services/incidents'
import { clearCompanionSignal, signalCompanion } from '../services/companions'
import type { FocusSession } from '../types'
import { Capsule } from '../components/Capsule'
import { MemoryGraph, TimeMachine } from '../components/InvestigationViews'
import { CaseEditor } from './CaseEditor'
import './debug.css'
import { useDiagnostic } from '../hooks/useDiagnostic'

export function Recurrence({session,open}:{session:FocusSession,open:(id:string)=>void}) {
  const [dismissed,dismiss]=useState('')
  const frame=session.frames.at(-1)
  const digest=useDiagnostic(frame?.ocr??'')
  const rows=useCases(false)
  const match=useMemo(()=>{
    if(!frame?.ocr) return
    if(rows) return matchIncidents(frame.ocr,rows,digest)[0]
  },[frame,digest,rows])
  if(!match || dismissed===match.incident.id) return null
  return <div className="debug-entry" role="status">
    <span><strong>{match.kind==='strong'?'Déjà Vu · Similar error':'Same status · Check the cause'} · {match.incident.title}</strong>
      <span>{match.reason}</span></span>
    <button className="secondary" onClick={()=>open(match.incident.id)}>Review case</button>
    <button className="icon" aria-label="Dismiss for this session" onClick={()=>dismiss(match.incident.id)}><X size={16}/></button>
  </div>
}

type Mode='new'|'edit'|'add'|'export'|'import'
export function DebugMemory({sample,sessions}:{sample:boolean,sessions:FocusSession[]}) {
  const [params,setParams]=useSearchParams()
  const current=useCases(sample)
  const [editor,setEditor]=useState<{mode:Mode,base:Incident[]}>()
  const mode=editor?.mode
  const rows=editor?.base??current
  function setMode(mode?:Mode) {setEditor(mode && rows?{mode,base:rows}:undefined)}
  const [message,setMessage]=useState('')
  const [query,setQuery]=useState<string>()
  const [graph,setGraph]=useState(false)
  const source=(sample?[demo]:sessions).find(s=>s.id===params.get('session'))
  const frame=source?.frames.find(f=>f.id===params.get('frame'))
  const text=query??frame?.ocr??params.get('q')??''
  const digest=useDiagnostic(text)
  const liveMatches=useMemo(()=>rows&&text.trim()?matchIncidents(text,rows,digest):[],[rows,text,digest])
  useEffect(()=>{
    if(!rows || !text.trim()){clearCompanionSignal();return}
    const strong=liveMatches.find(m=>m.kind==='strong')
    if(strong) signalCompanion('match',`Match: ${strong.incident.title}`)
    else signalCompanion('ambiguous',liveMatches[0]?.reason??'No reliable match yet')
  },[rows,text,liveMatches])
  if(!rows) return <p role="alert">Waiting for debug cases. Check local storage if this persists.</p>
  const matches=liveMatches
  const selected=rows.find(r=>r.id===params.get('id'))??matches[0]?.incident??rows[0]
  const linked=(sample?[demo]:sessions).find(s=>s.id===selected?.sessionId)
  function select(id:string) {
    setParams(frame?{id,session:source!.id,frame:frame.id}:{id},{replace:true})
    setGraph(false)
    setMessage('')
  }
  async function commit(next:Incident[]) {
    await saveCases(sample,next,rows!)
    setMode(undefined)
  }
  async function save(item:Incident) {
    await commit([item,...rows!.filter(r=>r.id!==item.id)])
    signalCompanion('resolved', item.fix ? `Fix saved · ${item.title}` : `Saved · ${item.title}`, 3600)
    setParams({id:item.id},{replace:true})
    setGraph(false)
    setMessage('')
    setQuery('')
  }
  function check(value:string) {
    setQuery(value)
    setGraph(false)
    setParams({},{replace:true})
  }
  const newCase:Incident={id:'',title:source?.title??'',context:'',error:text.slice(0,2000),attempts:[],fix:'',verification:'',tags:[],time:0,sessionId:source?.id}
  return <div className="dm">
    <div className="dm-row dm-top">
      <div><h1>Debug Memory</h1><p>{sample?'Demo cases · Changes stay separate from your personal library.':casesShared()?'Personal cases · Shared with ENGRAM on this device.':'Personal cases · Saved in this browser.'}</p></div>
      <div className="dm-buttons">
        <button className="secondary" onClick={()=>setMode('import')}><Upload size={16}/>Import capsule</button>
        <button className="primary" onClick={()=>setMode('new')}><Plus size={16}/>New case</button>
      </div>
    </div>
    <section className="dm-check">
      <h2><Fingerprint size={21}/>Déjà Vu</h2>
      <p>Paste an error to compare it with past investigations.</p>
      <textarea aria-label="Check an error" value={text} maxLength={8000} onChange={e=>check(e.target.value)} placeholder="HTTP 401 Unauthorized · Session cookie missing…"/>
      <div className="dm-buttons">
        {sample && <><span className="muted">Try</span>
          {([
            ['Missing cookie','HTTP 401 Unauthorized. Session cookie missing.'],
            ['Expired token','HTTP 401 Unauthorized: JWT expired'],
            ['Status only','HTTP 401 Unauthorized']
          ] as const).map(([label,value])=><button key={label} aria-pressed={text===value} onClick={()=>check(value)}>{label}</button>)}</>}
        {!!text && <button onClick={()=>check('')}>Clear</button>}
      </div>
      {text.trim() && <div className="dm-results" aria-live="polite">
        {!matches.some(m=>m.kind==='strong') && <p>No reliable match. Start a new case to record what you try.</p>}
        {matches.map(({incident:r,kind,reason})=><button key={r.id} onClick={()=>{select(r.id);document.getElementById('case-file')?.scrollIntoView({block:'start'})}}>
          <span><b className={kind}>{kind==='strong'?'Similar error':'Check cause'}</b> {r.title}<small>{reason}</small></span><ArrowRight size={16}/>
        </button>)}
        <button className="text-btn" onClick={()=>setMode('new')}>Start a case with this error <Plus size={15}/></button>
      </div>}
    </section>
    {message && <p role="alert">{message}</p>}
    <div className="dm-row dm-tabs">
      <h2>Investigations <span>{rows.length}</span></h2>
      <div className="dm-buttons">
        {sample && <button className="text-btn" onClick={async()=>{
          if(confirm('Replace demo cases with the original examples?')) try{await commit(demoIncidents);check('')}catch(err){setMessage(String(err))}
        }}>Reset demo cases</button>}
        <button className="secondary" aria-pressed={graph} onClick={()=>setGraph(!graph)}><Network size={16}/>{graph?'Case list':'View graph'}</button>
      </div>
    </div>
    {graph?<MemoryGraph incidents={rows} onSelect={select}/>:!selected?<section className="dm-empty"><h2>No cases yet</h2><p>Record your first error or import a teammate’s capsule. During a Focus Session, ENGRAM checks new captures against personal cases.</p></section>:
      <div className="dm-layout">
        <div className="dm-list">{rows.map(row=><button key={row.id} aria-pressed={row.id===selected.id} onClick={()=>select(row.id)}>
          <strong>{row.title}</strong><span>{row.imported?'Imported · ':''}{row.attempts.length} attempts · {row.fix?'Fix recorded':'Open'}</span>
        </button>)}</div>
        <div className="dm-body" id="case-file">
          <section className="dm-details">
            <div className="dm-row"><h2>{selected.title}</h2>
              <div className="dm-buttons">
                <button className="icon" aria-label="Edit case" onClick={()=>setMode('edit')}><Pencil size={16}/></button>
                <button className="icon" aria-label="Delete case" onClick={async()=>{
                  if(confirm('Delete this case and its attempts?')) try{await commit(rows.filter(r=>r.id!==selected.id));check('')}catch(err){setMessage(String(err))}
                }}><Trash2 size={16}/></button>
              </div>
            </div>
            <code>{selected.error}</code>
            {selected.runtime && <p>Node {selected.runtime} · {selected.commit?.slice(0,9)||'No commit'}</p>}
            <p>{selected.context}</p>
            {linked && <Link className="text-btn" to={'/focus?id='+encodeURIComponent(linked.id)}>Open Focus evidence <ArrowRight size={14}/></Link>}
            {selected.imported && <p>Imported account of a fix. Verify it in your own environment.</p>}
            {selected.attempts.map((a,i)=>{
              const Icon=a.outcome==='failed'?CircleX:a.outcome==='resolved'?CheckCircle2:CircleHelp
              return <div key={i} className={'dm-attempt '+a.outcome}><Icon size={18}/><div><small>{i+1} · {a.outcome}</small><strong>{a.change}</strong><p>{a.result}</p></div></div>
            })}
            {selected.fix && <div className="dm-fix"><strong>Recorded fix</strong><p>{selected.fix}</p>{selected.verification && <p>Verification · {selected.verification}</p>}</div>}
            <div className="dm-buttons">
              <button className="primary" disabled={selected.attempts.length>=30} onClick={()=>setMode('add')}><Plus size={16}/>Log attempt</button>
              <button className="secondary" onClick={()=>setMode('export')}><Download size={16}/>Export capsule</button>
            </div>
          </section>
          <TimeMachine key={selected.id+':'+selected.time} incident={selected}/>
        </div>
      </div>}
    {(mode==='edit'||mode==='new'||mode==='add') && <CaseEditor row={mode==='new'?newCase:selected} sample={sample} add={mode==='add'} close={()=>setMode(undefined)} save={save}/>}
    {(mode==='export'||mode==='import') && <Capsule incident={mode==='export'?selected:undefined} onClose={()=>setMode(undefined)} onImport={save}/>}
  </div>
}
