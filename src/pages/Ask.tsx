import { useState } from 'react'
import { Link } from 'react-router-dom'
import { focusApi, demo } from '../services/focus'
import { day, stamp } from '../utils/memory'
import type { Session, FocusSession } from '../types'
import type { Match } from '../services/engine'

type Evidence = {
  id:string
  time:number
  title:string
  text:string
  errors:string[]
  excerpt?:string
  next?:string
  session?:string
  row?:Session
}

const normalizeSignIn = (text:string) => text.toLowerCase().replace(/\bsign(?:ed|ing)?[\s-]+in\b|\blog[\s-]*in\b/g,'login')

export function recallRows(workspaces:Session[],sessions:FocusSession[]) {
  const rows:Evidence[] = workspaces.map((row,i)=>({
    id:row.id??'browser:'+i,time:row.time,title:row.title,text:[row.note,row.ocr,...row.urls].join('\n'),
    next:row.next,row,errors:row.errors??[...row.note.matchAll(/HTTP\s*(?:401|404|500)[^\n]*/gi)].map(m=>m[0])
  }))
  for (const s of sessions.filter(s=>s.status==='saved')) {
    s.frames.forEach((frame,i)=>rows.push({id:frame.id,time:frame.time,title:s.title,text:frame.ocr,errors:frame.errors,
      next:i===s.frames.length-1?s.next:undefined,session:s.id}))
    if (!s.frames.length) rows.push({id:s.id,time:s.end??s.start,title:s.title,text:s.note,errors:[],next:s.next,session:s.id})
  }
  return rows.sort((a,b)=>b.time-a.time)
}

export function interpret(query:string,rows:Evidence[],hits:Match[],now=Date.now()) {
  const q=query.toLowerCase()
  const relation=q.match(/\b(before|after|previous|next)\b/)?.[0]
  const resume=/\b(resume|next (?:step|action)|continue)\b/.test(q)
  const errors=/\b(errors?|exceptions?|failures?)\b/.test(q)
  const recent=/\b(?:recent|last|latest) (?:focus )?session\b/.test(q)
  const latest=rows.find(r=>r.session)?.session
  const timeFiltered=rows.filter(r=>{
    if (recent && (!latest || r.session!==latest)) return false
    if (/\btoday\b/.test(q)) return day(r.time)===day(now)
    if (/\byesterday\b/.test(q)) {
      const date=new Date(now)
      date.setDate(date.getDate()-1)
      return day(r.time)===day(date.getTime())
    }
    if (/\blast hour\b/.test(q)) return r.time>=now-3600000 && r.time<=now
    return true
  })
  const topic=normalizeSignIn(q).replace(/\b(?:what|where|which|did|was|were|do|i|my|me|the|a|an|to|on|in|of|for|show|find|happened|having trouble|encounter|encountered|working|research|today|yesterday|last hour|(?:recent|last|latest) (?:focus )?session|before|after|previous|next|step|action|task|should|resume|continue|errors?|exceptions?|failures?|related|memories|memory)\b/g,' ').replace(/[?!.,]/g,' ').trim()
  const candidates=timeFiltered.filter(r=>!errors||r.errors.length)
  const words=topic.split(/\s+/)
  const exact=(r:Evidence)=>{
    const text=normalizeSignIn([r.title,r.text,r.next].join(' '))
    return words.every(w=>text.includes(w))
  }
  const ranked=candidates.filter(r=>!topic || hits.some(h=>h.id===r.id) || exact(r))
  if (topic) ranked.sort((a,b)=>{
    const score=(r:Evidence)=>{const i=hits.findIndex(h=>h.id===r.id);return i<0?Infinity:i}
    return Number(exact(b))-Number(exact(a)) || score(a)-score(b)
  })
  if (resume) return {rows:ranked.filter(r=>r.next).slice(0,3),label:'Saved next actions'}
  if (relation) {
    const anchor=ranked[0]
    const index=timeFiltered.indexOf(anchor)
    const adjacent=anchor && timeFiltered[index+(['before','previous'].includes(relation)?1:-1)]
    return {rows:adjacent?[adjacent,anchor]:[],label:'Memory '+relation+' the reference · reference shown second'}
  }
  return {rows:ranked.slice(0,10),label:errors?'Detected error evidence':'Matching memories'}
}

export function Ask({library,sessions}:{library:import('../types').Library,sessions:FocusSession[]}) {
  const [query,setQuery]=useState('')
  const [result,setResult]=useState<ReturnType<typeof interpret>>()
  const [busy,setBusy]=useState(false)
  const [fallback,setFallback]=useState(false)
  const rows=recallRows(library.rows,library.sample?[demo]:sessions)
  async function ask(value:string) {
    if (!value.trim()||busy) return
    setQuery(value)
    setBusy(true)
    setFallback(!library.semantic)
    let hits:Match[]=[]
    if (library.intelligence.mode!=='keyword') {
      try {hits=await library.intelligence.recall(value,library.rows,library.sample)}
      catch {setFallback(true)}
    }
    const found=interpret(value,rows,hits)
    if (/\brelated\b/i.test(value) && found.rows.length) {
      const anchor=found.rows[0]
      const urls=anchor.row?.urls ?? (anchor.session==='demo'?demo:sessions.find(s=>s.id===anchor.session))?.urls ?? []
      let links:string[]=[]
      if (anchor.row) {
        links=await library.intelligence.related(anchor.row,library.rows,library.sample).then(items=>items.map(i=>i.id)).catch(()=>[])
      } else if (library.connected && anchor.session && anchor.session!=='demo') {
        links=await focusApi.related(anchor.session).then(items=>items.map(i=>i.id)).catch(()=>[])
      }
      const related=rows.filter(r=>r!==anchor && (links.includes(r.id)||r.row?.urls.some(u=>urls.includes(u))))
      setResult({label:'Related workspaces · reference shown first',rows:related.length?[anchor,...related.slice(0,3)]:[]})
    } else setResult({...found,rows:found.rows.map(row=>({...row,excerpt:hits.find(hit=>hit.id===row.id)?.excerpt}))})
    setBusy(false)
  }
  return <>
    <h1>Ask ENGRAM</h1>
    <p>Search saved evidence by topic, time, errors or next action. {library.sample?'Demo library':'Personal library'} · {fallback||!library.semantic?'Keyword search':'Local semantic search'}</p>
    {library.sample && <p>{library.semantic?'The synthetic replay uses bundled screenshots and precomputed OCR.':'Synthetic screenshots use precomputed OCR. Keyword search runs in this browser.'}</p>}
    <form className="filters" onSubmit={e=>{e.preventDefault();ask(query)}}>
      <div className="search flex-1 min-w-0"><input maxLength={1000} aria-label="Ask ENGRAM" value={query} onChange={e=>setQuery(e.target.value)} placeholder="What errors did I encounter today?"/></div>
      <button className="primary" disabled={busy||!query.trim()}>{busy?'Searching…':'Find evidence'}</button>
    </form>
    <div className="suggestions">{['What errors did I encounter today?',library.sample?'What happened before the database error?':'What happened before HTTP 401 in my last session?','Which task should I resume?','Show me my machine learning research.'].map(q=><button key={q} disabled={busy} onClick={()=>ask(q)}>{q}</button>)}</div>
    {result && <h2 className="mb-4">{result.rows.length?result.label:'Insufficient saved evidence for this question.'}</h2>}
    {result?.rows.map(r=><section className="box stack" key={r.id}>
      <small>{stamp(r.time)} · {r.session?'Focus capture':'Workspace'}</small>
      <h2>{r.title}</h2>
      {r.errors.length>0 && <p role="alert">{r.errors.join('\n')}</p>}
      <p>{r.excerpt??r.text.slice(0,360)}</p>
      {r.next && <p>Saved next action · {r.next}</p>}
      {r.row?<button className="secondary" onClick={()=>library.review(r.row!)}>Review workspace and related memories</button>:
        <Link className="text-btn" to={'/focus?id='+r.session+(r.id===r.session?'':'&frame='+r.id)}>{r.id===r.session?'View focus session':'View capture in replay'}</Link>}
    </section>)}
  </>
}
