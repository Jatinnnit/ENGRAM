import { useState, type ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, CalendarDays, Clock3, Globe, Layers3, Play, Search, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, Empty, Resources } from '../components/Memory'
import { day, domains, stamp } from '../utils/memory'
import { storage } from '../services/storage'
import { ErrorDesk } from '../components/ErrorDesk'
import type { Library, Session } from '../types'

function Activity({rows}:{rows:Session[]}) {
  const days = Array.from({length:7},(_,i)=>{
    const date = new Date()
    date.setDate(date.getDate()-6+i)
    return {label:date.toLocaleDateString('en-US',{weekday:'short'}), value: rows.filter(r=>day(r.time)===day(date.getTime())).length}
  })
  const peak = Math.max(1,...days.map(d=>d.value))
  return <div className="stats">
    {([[Layers3,'Saved memories',rows.length],[Globe,'Unique websites',domains(rows).length],[CalendarDays,'Activity today',days[6].value]] as const).map(([Icon,label,value])=>
      <div key={String(label)} className="stat"><span className="stat-icon"><Icon size={19}/></span><div><span className="muted">{String(label)}</span><strong>{String(value)}</strong></div></div>
    )}
    <div className="activity"><span className="muted">Last 7 days</span><div className="bars">
      {days.map(d=><div key={d.label} title={d.label+' · '+d.value+' memories'}><i style={{height:Math.max(3,d.value/peak*32)}}/>{d.label.slice(0,1)}</div>)}
    </div></div>
  </div>
}

export function Home({library,name,search,intelligenceSetup,personal}:{library:Library,name:string,search:(q:string)=>void,intelligenceSetup?:ReactNode,personal:()=>void}) {
  const {rows,review,edit} = library
  const [guideDismissed,setGuideDismissed] = useState(storage.guideDismissed)
  const latest = rows[0]
  const demoEvidence = library.sample && rows.find(row=>row.title==='Authentication failure' && row.img)
  const demoWorkspace = library.sample && rows.find(row=>row.title==='Debug the login error')
  const hour = new Date().getHours()
  return <div className="home-flow">
    <h1>Good {hour<12?'morning':hour<17?'afternoon':'evening'}{name?', '+name:''}</h1>
    <ErrorDesk sample={library.sample} personal={personal}/>
    <div className="search home-search">
      <Search size={22}/>
      <input aria-label="Search memories" placeholder="Search memories, tasks, or websites…" onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') search('')}}/>
      <kbd>Ctrl K</kbd>
    </div>
    <div className="suggestions"><span>Try</span>{['login error','machine learning','project gallery'].map(q=><button key={q} onClick={()=>search(q)}>{q}</button>)}</div>
    {intelligenceSetup}
    {demoEvidence && demoWorkspace && !guideDismissed && <section className="box stack" aria-labelledby="demo-guide">
      <div className="flex items-center justify-between gap-3">
        <h2 id="demo-guide">Try the ENGRAM demo</h2>
        <button className="icon" aria-label="Dismiss demo guide" onClick={()=>{storage.dismissGuide();setGuideDismissed(true)}}><X size={18}/></button>
      </div>
      <p>{library.semantic?'Browse synthetic examples with local semantic search.':'Browse synthetic examples with precomputed OCR and keyword search.'}</p>
      <div className="flex flex-wrap gap-2">
        <button className="secondary" onClick={()=>search('database connection')}>Find a forgotten memory</button>
        <button className="secondary" onClick={()=>review(demoEvidence)}>Inspect screenshot evidence</button>
        <Link className="secondary" to="/focus?id=demo">Replay a Focus Session</Link>
        <Link className="secondary" to="/ask">Ask ENGRAM</Link>
        <button className="secondary" onClick={()=>review(demoWorkspace)}>Review and resume a workspace</button>
      </div>
    </section>}
    <h2 className="section-title">Continue where you left off</h2>
    {latest ? <section className="hero">
      <div className="hero-copy">
        <div className="flex items-center gap-2 text-xs muted"><Clock3 size={14}/>{stamp(latest.time)}</div>
        <h3>{latest.title}</h3>
        <p className="line-clamp-2">{latest.note || latest.ocr || 'No stopping point saved.'}</p>
        {latest.next && <div className="next"><ArrowRight size={16}/><span className="line-clamp-2">{latest.next}</span></div>}
        <Resources row={latest}/>
        <div className="hero-actions">
          <button className="primary" onClick={()=>review(latest)}><Play size={16} fill="currentColor"/>Resume workspace</button>
          <button className="secondary" onClick={()=>review(latest)}>View details<ArrowUpRight size={16}/></button>
        </div>
      </div>
      <div className="hero-evidence">
        {latest.img?<img src={latest.img} alt="Latest workspace screenshot"/>:<>
          <strong>Saved resources</strong>
          {latest.urls.slice(0,3).map(url=><a key={url} href={url} rel="noreferrer" target="_blank">{new URL(url).hostname} · {new URL(url).pathname.split('/').pop() || 'Home'}</a>)}
        </>}
      </div>
    </section> : <Empty><h2>Your personal library is empty</h2><button className="primary" onClick={()=>edit()}>Save a workspace</button></Empty>}
    <Activity rows={rows}/>
    {rows.length>1 && <>
      <div className="section-title"><h2>Recent memories</h2><Link to="/workspaces">View all <ArrowRight size={15}/></Link></div>
      <div className="cards">{rows.slice(1,7).map((row,i)=><Card key={i} row={row} library={library}/>)}</div>
    </>}
  </div>
}
