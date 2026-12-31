import { useState } from 'react'
import { casesShared } from '../hooks/useCases'
import { Plus, Trash2 } from 'lucide-react'
import { Panel } from '../components/Workspace'
import { Select } from '../components/Select'
import type { Incident, Attempt } from '../services/incidents'

const blank = ():Attempt=>({change:'',result:'',outcome:'unverified'})

export function CaseEditor({row,add,close,save,sample}:{row:Incident,add:boolean,close:()=>void,save:(item:Incident)=>Promise<void>,sample:boolean}) {
  const [saving,setSaving]=useState(false)
  const [steps,setSteps]=useState(add?[...row.attempts,blank()]:row.attempts)
  const [error,setError]=useState('')
  function update(index:number, value:Partial<Attempt>) {
    setSteps(steps.map((step,i)=>i===index?{...step,...value}:step))
  }
  return <Panel title={add?'Log an attempt':row.id?'Edit case':'New debugging case'} close={close}>
    <form className="stack" onSubmit={async e=>{
      e.preventDefault()
      const fields=new FormData(e.currentTarget)
      const field=(name:string)=>String(fields.get(name)??'').trim()
      const attempts=steps.map(step=>({...step,change:step.change.trim(),result:step.result.trim()}))
      const resolved=[...attempts].reverse().find(step=>step.outcome==='resolved')
      const sameFix=resolved ? row.attempts.some(step=>step.outcome==='resolved' && step.change===resolved.change && step.result===resolved.result)
        : !row.attempts.some(step=>step.outcome==='resolved')
      if(!field('title') || !field('error') || attempts.some(step=>!step.change || !step.result)) {
        setError('Enter a title, error and both parts of each attempt.')
        return
      }
      try {
        setSaving(true)
        await save({...row,id:row.id||crypto.randomUUID(),title:field('title'),error:field('error'),context:field('context'),attempts,
          diagnosticHash:field('error')===row.error?row.diagnosticHash:undefined,
          fix:sameFix?row.fix:resolved?.change??'',verification:sameFix?row.verification:resolved?.result??'',time:Date.now()})
      } catch(err){setError(String(err));setSaving(false)}
    }}>
      <p>{sample?'Demo library · Changes stay in this browser.':casesShared()?'Personal library · Stored unencrypted on this device.':'Personal library · Stored unencrypted in this browser.'} Remove passwords, tokens and sensitive details.</p>
      <label>Case title<input name="title" required defaultValue={row.title} maxLength={160} placeholder="Sign-in fails after redirect"/></label>
      <label>Error message<textarea required name="error" maxLength={2000} defaultValue={row.error} placeholder="Paste the error and any identifying details"/></label>
      <label>Context (optional)<textarea name="context" maxLength={2000} defaultValue={row.context} placeholder="Where did this happen?"/></label>
      {steps.map((step,i)=><fieldset className="dm-step stack" key={i}>
        <div className="dm-row"><strong>Attempt {i+1}</strong>
          <button type="button" className="icon" aria-label={'Remove attempt '+(i+1)} onClick={()=>setSteps(steps.filter((_,j)=>i!==j))}><Trash2 size={16}/></button></div>
        <label>What changed?<input required maxLength={2000} autoFocus={add && i===steps.length-1} value={step.change} onChange={e=>update(i,{change:e.target.value})}/></label>
        <label>Outcome<Select
          fullWidth
          ariaLabel="Outcome"
          value={step.outcome}
          onChange={v=>update(i,{outcome:v as Attempt['outcome']})}
          options={[{value:'unverified',label:'Unverified'},{value:'failed',label:'Failed'},{value:'resolved',label:'Resolved'}]}
        /></label>
        <label>{step.outcome==='resolved'?'How did you verify the fix?':'Observed result'}<textarea required maxLength={2000} value={step.result} onChange={e=>update(i,{result:e.target.value})}/></label>
      </fieldset>)}
      {steps.length<30 && <button type="button" className="secondary" onClick={()=>setSteps([...steps,blank()])}><Plus size={16}/>Add attempt</button>}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={saving}>Save case</button>
    </form>
  </Panel>
}
