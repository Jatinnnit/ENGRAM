import { useState } from 'react'
import { Download, FileJson, ShieldCheck, Upload } from 'lucide-react'
import { exportCapsule, hasSecret, importCapsule, type Incident } from '../services/incidents'
import { Panel } from './Workspace'
import './Capsule.css'

type Props = {
  incident?: Incident
  onImport: (incident: Incident) => Promise<void>
  onClose: () => void
}

function Field({label,value,edit}:{label:string,value:string,edit?:(text:string)=>void}) {
  if (!edit) return value ? <div><small>{label}</small><p>{value}</p></div> : null
  const sensitive = hasSecret(value)
  return <label>{label}
    <textarea rows={1} value={value} maxLength={2000} spellCheck={false}
      aria-invalid={sensitive} onChange={e=>edit(e.target.value)}/>
    {sensitive && <span role="alert">Remove sensitive content before sharing.</span>}
  </label>
}

function download(json:string) {
  const url = URL.createObjectURL(new Blob([json],{type:'application/json'}))
  const link = document.createElement('a')
  link.href = url
  link.download = 'engram-capsule.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export function Capsule({incident,onImport,onClose}:Props) {
  const [draft,setDraft] = useState(incident)
  const [tags,setTags] = useState(incident?.tags.join(', ') ?? '')
  const [included,setIncluded] = useState(incident?.attempts.map(()=>true) ?? [])
  const [error,setError] = useState('')
  const [reading,setReading] = useState(false)

  async function read(file?:File) {
    setDraft(undefined)
    setError('')
    if (!file) return
    setReading(true)
    try {
      if (file.size > 65536) throw new Error('Choose a capsule up to 64 KiB.')
      const row = importCapsule(await file.text())
      setDraft(row)
      setTags(row.tags.join(', '))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file.')
    } finally {
      setReading(false)
    }
  }

  let json = '', problem = ''
  const omitFix = incident?.attempts.some((attempt,i)=>attempt.outcome==='resolved' && !included[i])
  if (incident && draft) {
    try {
      json = exportCapsule({...draft,...(omitFix?{fix:'',verification:''}:{}),tags:tags.split(',').map(t=>t.trim()).filter(Boolean)},
        draft.attempts.filter((_,i)=>included[i]))
    } catch (e) {
      problem = e instanceof Error ? e.message : 'Check the selected fields.'
    }
  }

  function field(label:string,key:'title'|'error'|'context'|'fix'|'verification') {
    if (!draft) return null
    return <Field label={label} value={draft[key]}
      edit={incident ? value=>setDraft({...draft,[key]:value}) : undefined}/>
  }

  return <Panel title={incident?'Export Memory Capsule':'Import Memory Capsule'} close={onClose}>
    <div className="capsule stack">
      <div className="capsule-info">
        <ShieldCheck size={20}/>
        <p>{incident
          ? 'Edit this copy to remove private details. Screenshots, session IDs and timestamps stay out of the JSON. The original stays unchanged.'
          : 'Review the file before saving a new incident. Treat imported fixes as suggestions and check commands before running them.'}</p>
      </div>
      {!incident && <label>Choose a capsule · JSON up to 64 KiB
        <input type="file" accept=".json,application/json" disabled={reading}
          onChange={e=>void read(e.target.files?.[0])}/>
      </label>}
      {reading && <p role="status">Reading capsule…</p>}
      {draft && <>
        {!incident && <h2 role="status">Import preview</h2>}
        {field('Title','title')}
        {field('Error','error')}
        {field('Context','context')}
        {!!draft.attempts.length && <div className="capsule-attempts">
          <h2>Attempts {incident && <span className="muted">{included.filter(Boolean).length} of {included.length} selected</span>}</h2>
          {draft.attempts.map((attempt,i)=>{
            const active = !incident || included[i]
            const update = (key:'change'|'result',value:string)=>setDraft({...draft,
              attempts:draft.attempts.map((a,j)=>i===j?{...a,[key]:value}:a)})
            return <div key={i} className="capsule-entry stack" role="group" aria-label={'Attempt '+(i+1)}>
              <label>
                {incident && <input type="checkbox" checked={active}
                  onChange={()=>setIncluded(included.map((checked,j)=>i===j?!checked:checked))}/>}
                Attempt {i+1} · {attempt.outcome}
              </label>
              {active && <>
                <Field label="Change" value={attempt.change} edit={incident?v=>update('change',v):undefined}/>
                <Field label="Result" value={attempt.result} edit={incident?v=>update('result',v):undefined}/>
              </>}
            </div>
          })}
        </div>}
        {omitFix ? <p>Fix and verification omitted because a resolved attempt is excluded.</p> :
          <>{field('Fix','fix')}{field('Verification','verification')}</>}
        <Field label={incident?'Tags (comma-separated)':'Tags'} value={tags} edit={incident?setTags:undefined}/>
        {json && <details>
          <summary><FileJson size={16}/> Preview JSON</summary>
          <pre>{json}</pre>
        </details>}
      </>}
      <div className="capsule-actions">
        {(problem || error) && <p role="alert">{problem || error}</p>}
        <button className="secondary" onClick={onClose}>Cancel</button>
        {incident
          ? <button className="primary" disabled={!json} onClick={()=>{download(json); onClose()}}>
              <Download size={16}/> Download JSON</button>
          : <button className="primary" disabled={!draft || reading} onClick={async()=>{
              if(!draft) return
              setReading(true)
              try {await onImport(draft)} catch(e){setError(String(e));setReading(false)}
            }}>
              <Upload size={16}/> Import capsule</button>}
      </div>
    </div>
  </Panel>
}
