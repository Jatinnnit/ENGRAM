import { useRef, useState } from 'react'
import { CircleCheck, CircleHelp, CircleX, History, Network, TriangleAlert, Wrench } from 'lucide-react'
import type { Incident } from '../services/incidents'
import { Select } from './Select'
import './investigation.css'

const outcomes = {
  failed: {label:'Failed', Icon:CircleX},
  unverified: {label:'Unverified', Icon:CircleHelp},
  resolved: {label:'Resolved', Icon:CircleCheck},
}

export function MemoryGraph({incidents,onSelect}:{incidents:Incident[],onSelect:(id:string)=>void}) {
  const [focus,setFocus]=useState<{id:string,path?:number}>()
  const top=useRef<HTMLElement>(null)
  function show(id?:string,path?:number){
    setFocus(id?{id,path}:undefined)
    top.current?.focus({preventScroll:true})
    top.current?.scrollIntoView({block:'start'})
  }
  return <section className="investigation" ref={top} tabIndex={-1} onKeyDown={e=>{if(e.key==='Escape')show()}}>
    <h2><Network size={19}/>Memory Graph</h2>
    {!incidents.length ? <p>Save an incident to see its attempts and results here.</p> :
      <p>Select a node to focus its branch. Press Esc for the full graph.</p>}
    {focus && <div className="dm-buttons">
      <button className="secondary" onClick={()=>show()}>Show full graph</button>
      {focus.path!==undefined && <button className="secondary" onClick={()=>show(focus.id)}>All attempts</button>}
      <button className="primary" onClick={()=>onSelect(focus.id)}>Open case</button>
    </div>}
    {incidents.filter(row=>!focus||focus.id===row.id).map(row=>{
      const open = ()=>show(row.id)
      return <article className={'iv-map'+(focus?' iv-focused':'')} key={row.id}>
        <button className="iv-node iv-error" onClick={focus && focus.path===undefined?()=>onSelect(row.id):open}>
          <span><TriangleAlert size={15}/>{row.title}</span>{row.error || 'No error recorded'}
        </button>
        <div className="iv-branches">
          {row.attempts.map(({change,result,outcome},i)=>{
            if(focus?.path!==undefined && focus.path!==i) return null
            const open=()=>show(row.id,i)
            const {label,Icon} = outcomes[outcome]
            return <div className="iv-path" key={i}>
              <button className="iv-node" onClick={open}>
                <span><Wrench size={14}/>Attempt {i+1}</span>{change}
              </button>
              <button className={'iv-node iv-'+outcome} onClick={open}>
                <span><Icon size={15}/>{label}</span>{result || 'No result recorded'}
              </button>
            </div>
          })}
          {(row.fix || row.verification) && (focus?.path===undefined || focus.path===-1) && <div className="iv-path">
            <button className="iv-node" onClick={()=>show(row.id,-1)}><span>Saved fix</span>{row.fix || 'No fix recorded'}</button>
            <button className="iv-node" onClick={()=>show(row.id,-1)}><span>Verification</span>{row.verification || 'No verification recorded'}</button>
          </div>}
          {!row.attempts.length && !row.fix && !row.verification && <p>No attempts recorded.</p>}
        </div>
      </article>
    })}
  </section>
}

type Moment = {label:string,change:string,message:string}
export function Comparison({moments}:{moments:Moment[]}) {
  const [start,setStart] = useState(0)
  const [end,setEnd] = useState<number>()
  const last = moments.length-1
  const left = Math.min(start,last-1)
  const right = Math.min(end ?? last,last)
  function panel(before:boolean) {
    const index = before ? left : right
    const current = moments[index]
    const other = moments[before ? right : left]
    const shared = new Set(other.message.split(/\s+/))
    return <div className="iv-moment">
      <label>{before ? 'From' : 'To'}
        <Select
          ariaLabel={before ? 'From moment' : 'To moment'}
          align={before ? 'start' : 'end'}
          value={String(index)}
          onChange={v=>(before ? setStart : setEnd)(Number(v))}
          options={moments.map(({label},i)=>({value:String(i),label,disabled:before ? i>=right : i<=left}))}
        />
      </label>
      {current.change && <p>{current.change}</p>}
      <pre>{current.message ? current.message.split(/(\s+)/).map((word,i)=>
        !word.trim() || shared.has(word) ? word : <mark key={i}>{word}</mark>
      ) : 'No message recorded'}</pre>
    </div>
  }
  return <>
    <p aria-live="polite">{moments[left].message === moments[right].message ?
      'Both moments have the same recorded message.' : 'Highlights show words found in only one message.'}</p>
    <div className="iv-compare">{panel(true)}{panel(false)}</div>
  </>
}

export function TimeMachine({incident}:{incident:Incident}) {
  const moments = [
    ...(incident.error ? [{label:'Initial error',change:'',message:incident.error}] : []),
    ...incident.attempts.map((a,i)=>({
      label:'Attempt '+(i+1)+' · '+outcomes[a.outcome].label,change:a.change,message:a.result
    })),
    ...(incident.verification ? [{label:'Verification',change:incident.fix,message:incident.verification}] : [])
  ]
  return <section className="investigation">
    <h2><History size={19}/>Debugging Time Machine</h2>
    {moments.length<2 ? <p>Record an error and an attempt to compare messages.</p> :
      <Comparison key={incident.id} moments={moments}/>}
  </section>
}
