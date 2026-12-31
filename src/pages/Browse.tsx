import { useState, useEffect } from 'react'
import type { Match } from '../services/engine'
import { ChevronLeft, ChevronRight, Grid2X2, List, Search } from 'lucide-react'
import { Card, Empty } from '../components/Memory'
import { Select } from '../components/Select'
import { clock, day, domains, matches } from '../utils/memory'
import type { Library, Preferences, Session } from '../types'

function DomainFilter({rows,value,change}:{rows:Session[],value:string,change:(v:string)=>void}) {
  return <Select
    ariaLabel="Domain"
    value={value}
    onChange={change}
    options={[{value:'',label:'All domains'},...domains(rows).sort().map(host=>({value:host,label:host}))]}
  />
}
export function Browse({library,query,search,view,workspace}:{library:Library,query:string,search:(q:string)=>void,view:Preferences['view'],workspace:boolean}) {
  const [layout,setLayout] = useState(view)
  const [oldest,setOldest] = useState(false)
  const [date,setDate] = useState('')
  const [host,setHost] = useState('')
  const [results,setResults] = useState<{query:string,hits?:Match[]}>()
  const [sort,setSort] = useState('relevance')
  const active = library.intelligence.mode!=='keyword' && !!query.trim()
  useEffect(()=>{
    setResults(undefined)
    if (!active) return
    const controller = new AbortController()
    const timer = setTimeout(()=>{
      library.intelligence.search(query,library.rows,library.sample,controller.signal).then(hits=>{
        if (!controller.signal.aborted) setResults({query,hits})
      }).catch(()=>{
        if (!controller.signal.aborted) setResults({query})
      })
    },250)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[query,active,library.sample,library.semantic,library.intelligence,library.rows])
  const response = active && results?.query===query ? results : undefined
  const loading = active && !response
  const hits = response?.hits
  const byId = new Map(library.rows.map((r,i)=>[r.id??'browser:'+i,r]))
  const indexed = new Set(hits?.map(hit=>hit.id))
  const filtered = hits ? [...hits.flatMap(h=>byId.get(h.id)??[]),...library.rows.filter((r,i)=>
    (!r.id || r.precomputed) && !indexed.has(r.id??'browser:'+i) && matches(r,query))] : library.rows.filter(r=>matches(r,query))
  const rows = filtered.filter(r=>(!date || day(r.time)===date) && (!host || domains([r]).includes(host)))
  if (active && sort!=='relevance') rows.sort((a,b)=>sort==='old'?a.time-b.time:b.time-a.time)
  else if (oldest && !active) rows.reverse()
  function reset() {
    search('')
    setHost('')
    setDate('')
    setOldest(false)
    setSort('relevance')
  }
  return <>
    <h1>{workspace?'Workspaces':'Search memories'}</h1>
    <div className="search"><Search size={20}/><input autoFocus={!workspace} aria-label="Search memories" value={query} placeholder="Search by keyword, task or website…" onChange={e=>search(e.target.value)}/><kbd>Ctrl K</kbd></div>
    <div className="filters">
      <input type="date" aria-label="Filter by date" value={date} onChange={e=>setDate(e.target.value)}/>
      <DomainFilter rows={library.rows} value={host} change={setHost}/>
      <Select
        ariaLabel="Sort"
        value={active?sort:oldest?'old':'new'}
        onChange={v=>{setSort(v);setOldest(v==='old')}}
        options={[
          ...(active?[{value:'relevance',label:'Relevance'}]:[]),
          {value:'new',label:'Newest first'},
          {value:'old',label:'Oldest first'},
        ]}
      />
      <button className="text-btn" onClick={reset}>Clear filters</button>
      <div className="flex ml-auto">
        <button className="icon" aria-label="Grid view" aria-pressed={layout==='grid'} onClick={()=>setLayout('grid')}><Grid2X2 size={17}/></button>
        <button className="icon" aria-label="List view" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}><List size={18}/></button>
      </div>
    </div>
    <p className="muted mb-4" role="status">{loading?'Searching local index…':`${rows.length} ${rows.length===1?'workspace':'workspaces'} · ${hits && library.semantic?'Semantic + keyword search':response && !hits?'Local search unavailable · Keyword search':'Keyword search'}`}</p>
    {rows.length ? <div className={'cards '+layout}>{rows.map((row,i)=><Card key={row.id??i} library={library} row={row} query={query} match={hits?.find(h=>h.id===(row.id??'browser:'+library.rows.indexOf(row)))}/>)}</div> :
      <Empty>{loading?<h2>Looking for matching memories</h2>:query||host||date?<><h2>No matching sessions</h2><button className="secondary" onClick={reset}>Clear search and filters</button></>:<><h2>No workspaces yet</h2><button className="primary" onClick={()=>library.edit()}>Save a workspace</button></>}</Empty>}
  </>
}

export function Timeline({library}:{library:Library}) {
  const [date,setDate] = useState(day(Date.now()))
  const [host,setHost] = useState('')
  const rows = library.rows.filter(r=>day(r.time)===date && (!host || domains([r]).includes(host)))
  const groups = new Map<number,Session[]>()
  for (const row of rows) {
    const hour = new Date(row.time).getHours()
    if (!groups.has(hour)) groups.set(hour,[])
    groups.get(hour)!.push(row)
  }
  function shift(n:number) {
    const d = new Date(date+'T12:00:00')
    d.setDate(d.getDate()+n)
    setDate(day(d.getTime()))
  }
  return <>
    <h1>Timeline</h1>
    <div className="filters">
      <button className="icon" aria-label="Previous day" onClick={()=>shift(-1)}><ChevronLeft size={18}/></button>
      <input type="date" aria-label="Timeline date" value={date} onChange={e=>setDate(e.target.value || day(Date.now()))}/>
      <button className="icon" aria-label="Next day" onClick={()=>shift(1)}><ChevronRight size={18}/></button>
      <button className="secondary" onClick={()=>setDate(day(Date.now()))}>Today</button>
      <DomainFilter rows={library.rows} value={host} change={setHost}/>
    </div>
    {[...groups].map(([hour,group])=><section className="hour" key={hour}>
      <h2>{clock(new Date(date+'T12:00:00').setHours(hour,0))}</h2>
      <div className="cards">{group.map((row,i)=><Card key={i} row={row} library={library}/>)}</div>
    </section>)}
    {!rows.length && <Empty><h2>No activity for this date</h2><button className="secondary" onClick={()=>{setDate(day(Date.now()));setHost('')}}>Show today</button></Empty>}
  </>
}
