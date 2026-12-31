import { useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { Empty } from '../components/Memory'
import type { Library } from '../types'
import { labels, network, step, type Vertex, type Point } from './graphLayout'
import './network.css'

const colors = {'Workspace':'#FF9C78','Website':'#34d399','Shared resource':'#72baff'}
const overview={x:0,y:0,zoom:1,animate:true}
function magnify(view:typeof overview, factor:number,x=0,y=0) {
  const zoom=Math.min(5,Math.max(.5,Math.round(view.zoom*factor*100)/100))
  return {zoom,x:x+(view.x-x)*zoom/view.zoom,y:y+(view.y-y)*zoom/view.zoom,animate:false}
}

export function Graph({library}:{library:Library}) {
  if (!library.rows.length) return <Empty><h2>Save a workspace to see its connections</h2><button className="primary" onClick={()=>library.edit()}>Save workspace</button></Empty>
  return <WorkspaceGraph library={library}/>
}

type Gesture = Point & {pointer:number,origin:typeof overview,moved:boolean,node?:Vertex,start:Point}

function WorkspaceGraph({library}:{library:Library}) {
  const svg=useRef<SVGSVGElement>(null)
  const drag=useRef<Gesture|null>(null)
  const suppress=useRef(false)
  const frame=useRef(0)
  const [{width,height},resize]=useState({width:700,height:500})
  const [revision,rebuild]=useState(0)
  const [,redraw]=useState(0)
  const [id,setId]=useState<string>()
  const [hover,highlight]=useState<string>()
  const [view,setView]=useState(overview)
  const graph=useMemo(()=>network(library.rows,width,height),[library.rows,width,height,revision])
  const {nodes,edges,fit}=graph
  const selected=nodes.find(n=>n.id===id)
  const target=nodes.find(n=>n.id===hover)??selected
  const active=new Set([target,...(target?.links??[])])
  const scale=fit*view.zoom
  const measure=useMemo(()=>{
    const context=document.createElement('canvas').getContext('2d')!
    const cache=new Map<string,number>()
    context.font='500 12px "Inter Variable", system-ui, sans-serif'
    return (s:string)=>{
      if(!cache.has(s)) cache.set(s,context.measureText(s).width)
      return cache.get(s)!
    }
  },[graph])
  const points=nodes.map(node=>({
    node,x:node.x*scale+view.x,y:node.y*scale+view.y,
    r:node===selected?11:Math.min(10,5+Math.sqrt(node.links.length)*1.6)
  }))
  const visible=points.filter(p=>Math.abs(p.x)<width/2+16 && Math.abs(p.y)<height/2+16)
  const priority=(node:Vertex)=>node===target?3:node===selected?2:node.kind==='Workspace'?1:0
  const captions=labels(visible.filter(p=>!target||active.has(p.node)||p.node===selected)
    .sort((a,b)=>priority(b.node)-priority(a.node)||b.node.links.length-a.node.links.length),width,height,measure)

  function stop(){
    cancelAnimationFrame(frame.current)
    drag.current=null
  }
  function reset(){
    stop()
    setId(undefined)
    highlight(undefined)
    setView(overview)
    rebuild(v=>v+1)
  }
  function focus(n:Vertex){
    stop()
    const zoom=Math.max(2,view.zoom)
    if(!svg.current?.contains(document.activeElement)) svg.current?.focus({preventScroll:true})
    highlight(undefined)
    setId(n.id)
    setView({x:-n.x*fit*zoom,y:-n.y*fit*zoom,zoom,animate:true})
  }
  function settle(pinned:Vertex) {
    cancelAnimationFrame(frame.current)
    let remaining=60
    function tick(){
      step(graph,pinned)
      redraw(v=>v+1)
      if(--remaining) frame.current=requestAnimationFrame(tick)
    }
    tick()
  }
  useEffect(()=>{
    if(selected) setView(v=>({...v,x:-selected.x*fit*v.zoom,y:-selected.y*fit*v.zoom,animate:false}))
    return stop
  },[graph])
  useEffect(()=>{
    const canvas=svg.current!
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      if(width && height) resize({width,height})
    })
    observer.observe(canvas)
    function wheel(e:WheelEvent){
      if(e.ctrlKey || e.metaKey || drag.current) return
      const rect=canvas.getBoundingClientRect()
      const factor=Math.exp(-Math.max(-200,Math.min(200,e.deltaY*(e.deltaMode===1?16:1)))*.002)
      e.preventDefault()
      setView(v=>magnify(v,factor,e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2))
    }
    canvas.addEventListener('wheel',wheel,{passive:false})
    return ()=>{observer.disconnect(); canvas.removeEventListener('wheel',wheel)}
  },[])
  return <div onKeyDown={e=>{if(e.key==='Escape')reset()}}>
    <h1>Memory Graph</h1>
    <div className="filters graph-filters">
      <div className="graph-legend flex items-center gap-4 flex-wrap">{Object.entries(colors).map(([kind,color])=><span className="legend" key={kind}><i style={{background:color}}/>{kind}</span>)}</div>
      <div className="graph-zoom flex items-center">
        <button className="icon" aria-label="Zoom out" disabled={view.zoom<=.5} onClick={()=>setView(v=>magnify(v,1/1.2))}><Minus size={16}/></button>
        <output className="graph-scale">{Math.round(view.zoom*100)}%</output>
        <button className="icon" aria-label="Zoom in" disabled={view.zoom>=5} onClick={()=>setView(v=>magnify(v,1.2))}><Plus size={16}/></button>
        <button className="icon" aria-label="Reset view" title="Reset view (Esc)" onClick={reset}><RotateCcw size={16}/></button>
      </div>
    </div>
    <div className="graph workspace-network">
      <svg ref={svg} tabIndex={-1} aria-label="Workspace connections" viewBox={[-width/2,-height/2,width,height].join(' ')}
        onPointerDown={e=>{
          if(!e.isPrimary || e.button!==0) return
          stop()
          suppress.current=false
          const element=(e.target as Element).closest<SVGGElement>('[data-node]')
          const node=element?nodes[Number(element.dataset.node)]:undefined
          const capture=element??e.currentTarget
          capture.focus({preventScroll:true})
          capture.setPointerCapture(e.pointerId)
          drag.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,origin:view,moved:false,node,start:{x:node?.x??0,y:node?.y??0}}
        }}
        onPointerMove={e=>{
          const d=drag.current
          if(!d || d.pointer!==e.pointerId) return
          const dx=e.clientX-d.x,dy=e.clientY-d.y
          if(!d.moved && Math.hypot(dx,dy)<4) return
          d.moved=true
          if(d.node){
            d.node.x=d.start.x+dx/scale
            d.node.y=d.start.y+dy/scale
            highlight(d.node.id)
            settle(d.node)
          } else setView({...d.origin,x:d.origin.x+dx,y:d.origin.y+dy,animate:false})
        }}
        onPointerUp={e=>{
          const d=drag.current
          if(d?.pointer!==e.pointerId) return
          suppress.current=d.moved
          if(!d.node && !d.moved) reset()
        }}
        onLostPointerCapture={()=>{drag.current=null;highlight(undefined)}}>
        <g className={view.animate?'graph-camera':''} transform={'translate('+view.x+' '+view.y+') scale('+view.zoom+')'}>
          {edges.map(([a,b],i)=>{
            const lit=a===target||b===target
            return <line key={i} x1={a.x*fit} y1={a.y*fit} x2={b.x*fit} y2={b.y*fit}
              vectorEffect="non-scaling-stroke" stroke={lit?'#ff996f':'#777774'} opacity={lit ? 1 : target ? .18 : .7}/>
          })}
          {points.map(({node:n,r})=><g key={n.id} data-node={n.id} role="button" tabIndex={0} aria-label={n.label} aria-pressed={n===selected}
            transform={'translate('+n.x*fit+' '+n.y*fit+')'}
            onPointerEnter={()=>{if(!drag.current) highlight(n.id)}}
            onPointerLeave={()=>{if(!drag.current) highlight(undefined)}}
            onClick={e=>{if(!suppress.current || e.detail===0)focus(n)}}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();focus(n)}}}
            opacity={!target||active.has(n)||n===selected?1:.3}>
            <title>{n.label}</title>
            <circle r={16/view.zoom} fill="transparent" stroke={n===selected?colors[n.kind]:'none'} vectorEffect="non-scaling-stroke"/>
            <circle r={r/view.zoom} fill={colors[n.kind]} stroke="#191821" vectorEffect="non-scaling-stroke"/>
          </g>)}
          <g aria-hidden="true" transform={'scale('+1/view.zoom+') translate(' + -view.x+' '+ -view.y+')'}>
            {captions.map(({node,text,box})=><text key={node.id} x={box.x} y={box.y} textAnchor="middle" dominantBaseline="central"
              fill={node===target?colors[node.kind]:'#e3e2df'}>{text}</text>)}
          </g>
        </g>
      </svg>
      <section className="stack box" aria-live="polite">
        {selected?<><div><small>{selected.kind}</small><h2>{selected.label}</h2></div>
          <button className="text-btn" onClick={reset}>Show full graph</button>
          {selected.kind==='Workspace' && <button className="secondary" onClick={()=>library.review(selected.rows[0])}>Resume workspace</button>}
          <div><small>Connections · {selected.links.length}</small>
            {selected.links.map(n=><button key={n.id} className="graph-link" onClick={()=>focus(n)}><i style={{background:colors[n.kind]}}/>{n.label}</button>)}
          </div>
        </>:<><h2>Explore connections</h2><p>Click a node to zoom in. Drag a node to pull its connections along. Drag the background to pan or scroll to zoom around the pointer.</p><p>Click empty space or press Esc to return to the full graph.</p></>}
      </section>
    </div>
  </div>
}
