import { useMemo, useRef, useState } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { Empty } from '../components/Memory'
import type { Library, Session } from '../types'
import { domain, domains } from '../utils/memory'

type Node = {id:string, label:string, kind:'Workspace'|'Website'|'Shared resource', rows:Session[], x:number,y:number}
const colors = {'Workspace':'#FF9C78','Website':'#34d399','Shared resource':'#72baff'}

function layout(rows:Session[]) {
  const sites = domains(rows)
  const shared = [...new Set(rows.flatMap(r=>r.urls))].filter(url=>rows.filter(r=>r.urls.includes(url)).length>1)
  const nodes:Node[] = []
  const outer = Math.max(210,rows.length*16,sites.length*20)
  function place(id:string,label:string,kind:Node['kind'],linked:Session[],angle:number,radius:number) {
    nodes.push({id,label,kind,rows:linked,x:Math.cos(angle)*radius,y:Math.sin(angle)*radius})
  }
  const site = (r:Session)=>r.urls.length?domain(r.urls[0]):''
  const sorted = [...rows].sort((a,b)=>site(a).localeCompare(site(b)))
  sorted.forEach((r,i)=>place('w'+i,r.title,'Workspace',[r],i*2*Math.PI/rows.length,outer))
  sites.forEach(host=>{
    const linked = sorted.filter(r=>domains([r]).includes(host))
    const angle = sites.indexOf(host)*2*Math.PI/sites.length
    place('site:'+host,host,'Website',linked,angle,outer*.64)
  })
  shared.forEach((url,i)=>place(url,url,'Shared resource',rows.filter(r=>r.urls.includes(url)),i*2*Math.PI/shared.length,outer*.29))
  const edges = nodes.flatMap(n=>n.kind==='Workspace'?[]:nodes.filter(w=>w.kind==='Workspace' && n.rows.includes(w.rows[0])).map(w=>[n,w]))
  return {nodes,edges,outer}
}

export function Graph({library}:{library:Library}) {
  const {nodes,edges,outer} = useMemo(()=>layout(library.rows),[library.rows])
  const [selected,setSelected] = useState<Node>()
  const [zoom,setZoom] = useState(1)
  const [offset,setOffset] = useState({x:0,y:0})
  const drag = useRef<{x:number,y:number}|null>(null)
  const size = outer*2+170
  const active = new Set([selected,...edges.filter(pair=>selected && pair.includes(selected)).flat()])
  function scale(delta:number) {
    setZoom(z=>Math.max(.4,Math.min(4,z+delta)))
  }
  if (!nodes.length) return <Empty><h2>Save a workspace to see its connections</h2><button className="primary" onClick={()=>library.edit()}>Save workspace</button></Empty>
  return <>
    <h1>Memory Graph</h1>
    <div className="filters">
      {Object.entries(colors).map(([kind,color])=><span className="legend" key={kind}><i style={{background:color}}/>{kind}</span>)}
      <div className="flex ml-auto">
        <button className="icon" aria-label="Zoom out" onClick={()=>scale(-.2)}><Minus size={16}/></button>
        <button className="icon" aria-label="Zoom in" onClick={()=>scale(.2)}><Plus size={16}/></button>
        <button className="icon" aria-label="Reset view" onClick={()=>{setSelected(undefined);setOffset({x:0,y:0});setZoom(1)}}><RotateCcw size={16}/></button>
      </div>
    </div>
    <div className="graph">
      <svg viewBox={[-size/2,-size/2,size,size].join(' ')} onPointerDown={e=>{
        if ((e.target as Element).closest('[role=button]')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current={x:e.clientX,y:e.clientY}
      }} onPointerMove={e=>{
        if (!drag.current) return
        const ratio = size/Math.min(e.currentTarget.clientWidth,e.currentTarget.clientHeight)
        setOffset({x:offset.x+(e.clientX-drag.current.x)*ratio,y:offset.y+(e.clientY-drag.current.y)*ratio})
        drag.current={x:e.clientX,y:e.clientY}
      }} onLostPointerCapture={()=>{drag.current=null}}>
        <g transform={`translate(${offset.x} ${offset.y}) scale(${zoom})`}>
          {edges.map(([a,b],i)=><line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={selected && [a,b].includes(selected)?'#ff936d':'#684737'} opacity={selected && ![a,b].includes(selected) ? .2 : 1}/>)}
          {nodes.map(n=><g key={n.id} role="button" tabIndex={0} aria-label={n.label} aria-pressed={n===selected} transform={`translate(${n.x} ${n.y})`} onClick={()=>setSelected(n)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(n)}}} opacity={!selected||active.has(n)?1:.25}>
            <title>{n.label}</title><circle r={17} fill="transparent"/>
            <circle r={n===selected?12:8} fill={colors[n.kind]} stroke="#191821" strokeWidth={2}/>
            <text y={25} textAnchor="middle" fill="#efeff4" fontSize={11}>{n.kind==='Shared resource'?domain(n.label):n.label.slice(0,22)}</text>
          </g>)}
        </g>
      </svg>
      <section className="stack box">
        {selected?<><small>{selected.kind}</small><h2>{selected.label}</h2>{selected.rows.map((r,i)=><button key={i} className="secondary" onClick={()=>library.review(r)}>{selected.kind==='Workspace'?'Resume workspace':r.title}</button>)}</>:<p>Select a node to explore its connections. Drag the background to pan.</p>}
      </section>
    </div>
  </>
}
