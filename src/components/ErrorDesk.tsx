import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, Fingerprint, Terminal, Trash2 } from 'lucide-react'
import { useCases, saveCases } from '../hooks/useCases'
import { fingerprint, matchIncidents, type Incident } from '../services/incidents'
import { localDev } from '../services/engine'
import { commandFeed, emptyFeed, fromRun, changes, priorFix, removeRuns, staleReason, type Investigation } from '../services/commandRuns'
import './errorDesk.css'
import { useDiagnostic } from '../hooks/useDiagnostic'
import { clearCompanionSignal, signalCompanion } from '../services/companions'

const examples=[
  ['Missing cookie','[12:30:05] GET /auth/callback HTTP 401 Unauthorized. Session cookie missing.'],
  ['Expired token','HTTP 401 Unauthorized: JWT expired'],
  ['Ambiguous','HTTP 401 Unauthorized'],
  ['Unknown error','TypeError: cart.render is not a function']
]

export function ErrorDesk({sample,personal}:{sample:boolean,personal:()=>void}){
  const [text,setText]=useState('')
  const [feed,setFeed]=useState(emptyFeed)
  const [error,setError]=useState('')
  const [offline,setOffline]=useState(false)
  const [version,refresh]=useState(0)
  const [expanded,setExpanded]=useState(false)
  const rows=useCases(sample)
  useEffect(()=>{
    const changed=()=>refresh(v=>v+1)
    window.addEventListener('storage',changed)
    if(!localDev) return ()=>window.removeEventListener('storage',changed)
    const c=new AbortController()
    let timer:number
    async function poll(){
      try{
        if(!document.hidden){
          const result=await commandFeed(c.signal)
          if(!c.signal.aborted){setFeed(result);setOffline(false)}
        }
      }catch{if(!c.signal.aborted)setOffline(true)}
      finally{if(!c.signal.aborted)timer=window.setTimeout(poll,5000)}
    }
    void poll()
    return ()=>{c.abort();clearTimeout(timer);window.removeEventListener('storage',changed)}
  },[version])
  const items=sample?[]:feed.items
  const digest=useDiagnostic(text)
  const matches=useMemo(()=>text.trim() && rows?matchIncidents(text,rows,digest):[],[text,rows,digest])
  const best=matches.find(m=>m.kind==='strong')?.incident
  const current=best && staleReason(best,items)
  useEffect(()=>{
    if (!text.trim() || !rows) { clearCompanionSignal(); return }
    if (best) signalCompanion('match', `Match: ${best.title}`)
    else if (matches.length) signalCompanion('ambiguous', matches[0].reason)
    else signalCompanion('ambiguous', 'No reliable match yet')
  },[text,rows,best,matches])
  const saved=new Map(rows?.filter(row=>row.runId).map(row=>[row.runId,row]))
  async function accept(item:Investigation,paths:string[]){
    try{
      if(!rows || sample) throw Error("Personal cases unavailable.")
      const all=rows
      if(all.some(row=>row.runId===item.id)) throw Error('Already recorded. Refresh this page.')
      await saveCases(false,[fromRun(item,true,paths),...all],all)
      signalCompanion('resolved', 'Candidate fix confirmed', 3600)
      setError('')
      refresh(v=>v+1)
    }catch(e){setError(String(e))}
  }
  async function forget(item:Investigation){
    if(!confirm('Delete this command history? Separately saved cases will stay in Debug Memory.')) return
    try{await removeRuns(item.id);refresh(v=>v+1)}catch(e){setError(String(e))}
  }
  return <div className="desk">
    <div className="desk-bar"><h2><Fingerprint size={21}/>Seen this error before?</h2><Link to="/debug">Debug Memory <ArrowUpRight size={15}/></Link></div>
    <textarea aria-label="Paste an error" rows={3} maxLength={8000} spellCheck={false} value={text} onChange={e=>setText(e.target.value)}
      placeholder="Paste a stack trace or error message…"/>
    <div className="desk-bar">
      {sample && examples.map(([label,value])=><button className="desk-chip" key={label} aria-pressed={text===value} onClick={()=>setText(value)}>{label}</button>)}
      {text && <button className="desk-chip" onClick={()=>setText('')}>Clear</button>}
      <span className="desk-local">Compared locally · {sample?'Demo':'Personal'}</span>
    </div>
    {!rows && <p role="alert">Waiting for debug cases.</p>}
    {rows && text.trim() && <div aria-live="polite" className="desk-answer">
      <small>Fingerprint</small><code>{fingerprint(text).slice(0,240)||'No diagnostic text'}</code>
      {best?<><div className="desk-bar"><strong>{best.title}</strong><Link to={'/debug?id='+encodeURIComponent(best.id)}>Review case <ArrowUpRight size={15}/></Link></div>
        <p>{matches[0].reason}</p>
        {current && <p className="desk-warn">{current}</p>}
        <div className="desk-outcomes">
          <div><small>Failed attempts</small>{best.attempts.some(a=>a.outcome==='failed')?best.attempts.filter(a=>a.outcome==='failed').map((a,i)=><p key={i}>{a.change}</p>):<p>None recorded</p>}</div>
          <div><small>Recorded fix</small><p>{best.fix||'No confirmed fix yet'}</p><p>{best.verification}</p></div>
        </div>
      </>:<><strong>No reliable match</strong><p>{matches[0]?.reason||'No matching signature in this library.'}</p></>}
      {matches.slice(best?1:0,4).map(m=><Link className="desk-alt" key={m.incident.id} to={'/debug?id='+encodeURIComponent(m.incident.id)}>{m.incident.title} · {m.reason}</Link>)}
    </div>}
    <div className="desk-runs">
      <div className="desk-bar"><Terminal size={16}/><code>engram run npm test</code>
        {sample && feed.total>0?<button className="text-btn" onClick={personal}>Review personal runs ({feed.total})</button>:
         <span>{!localDev?'Use the local app for command history':offline?'History unavailable':sample?'Switch to Personal for local runs':'Local command history'}</span>}
      </div>
      {!sample && !!feed.skipped && <p>{feed.skipped} unreadable records skipped.</p>}
      {items.slice(0,expanded?50:3).map(item=>{
        const prior=priorFix(item,rows??[])
        return <RunCard key={item.id+item.status} item={item} prior={prior} saved={saved.get(item.id)} accept={paths=>accept(item,paths)} forget={()=>forget(item)} stale={staleReason(prior??fromRun(item,false),items)}/>
      })}
      {items.length>3 && <button className="text-btn" onClick={()=>setExpanded(!expanded)}>{expanded?'Show less':'Show latest '+items.length}</button>}
      {error && <p role="alert">{error}</p>}
    </div>
  </div>
}

function RunCard({item,saved,prior,accept,forget,stale}:{item:Investigation,saved?:Incident,prior?:Incident,accept:(paths:string[])=>void,forget:()=>void,stale:string}){
  const last=item.runs.at(-1)!
  const candidate=item.status==='candidate'
  const [paths,choose]=useState<string[]>([])
  const key='engram.rejected.'+item.id
  const [rejected,reject]=useState(()=>{try{return !!localStorage.getItem(key)}catch{return false}})
  function toggle(){
    try{if(rejected) localStorage.removeItem(key);else localStorage.setItem(key,'1');reject(!rejected)}
    catch{alert('Could not update this decision in browser storage.')}
  }
  return <div className="run-card">
    <div className="desk-bar"><strong>{item.repo} · {item.command}</strong><span>{new Date(last.time).toLocaleString()}</span>
      <button className="icon" aria-label={'Remove history for '+item.repo} onClick={forget}><Trash2 size={15}/></button></div>
    <p>{(candidate?item.runs.at(-2)!:last).error} → {saved?'Confirmed':rejected?'Rejected · No fix saved':candidate?'Passed · Candidate fix':'Failing'}</p>
    {prior && <div className="dm-fix"><strong>Same diagnostic in this project</strong><p>{prior.fix}</p><Link className="text-btn" to={'/debug?id='+prior.id}>Review previous fix</Link></div>}
    <details><summary>Review {item.total} runs {item.total>30?'(latest 30)':''}</summary>
      {item.runs.map((run,i)=><div key={i} className="run-line"><b>{run.exitCode?'Exit '+run.exitCode:'Passed'}</b> · {run.duration} ms · Node {run.runtime} · {run.commit.slice(0,9)||'No commit'}
        <p>{run.error}</p>{i>0 && <p>{changes(run)}</p>}</div>)}
    </details>
    {stale && <p className="desk-warn">{stale}</p>}
    {saved?<Link className="text-btn" to={'/debug?id='+saved.id}>View saved case</Link>:rejected?<button className="text-btn" onClick={toggle}>Reconsider</button>:candidate && <>
      <p>Did the failing test actually run and pass? Select only files that fixed it. Reject skipped or deleted tests.</p>
      {last.changedPaths.map(path=><label className="flex gap-2 my-2 items-center" key={path}><input type="checkbox" checked={paths.includes(path)} onChange={e=>choose(e.target.checked?[...paths,path]:paths.filter(p=>p!==path))}/>{path}</label>)}
      {!last.changedPaths.length && <p>No file changes detected. Check for flaky tests or environment changes.</p>}
      <div className="dm-buttons"><button className="secondary" disabled={!paths.length} onClick={()=>accept(paths)}><Check size={15}/>Confirm selected fix</button><button className="text-btn" onClick={toggle}>Reject candidate</button></div>
    </>}
  </div>
}
