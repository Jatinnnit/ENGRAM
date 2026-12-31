import type { Incident, Attempt } from './incidents'

export type Run={time:number,duration:number,exitCode:number,error:string,commit:string,runtime:string,changedPaths:string[],diagnosticHash?:string}
export type Investigation={id:string,repo:string,repoId:string,command:string,status:'failed'|'candidate',runs:Run[],total:number}
export type Feed={items:Investigation[],total:number,skipped:number}
export const emptyFeed:Feed={items:[],total:0,skipped:0}

export async function commandFeed(signal:AbortSignal):Promise<Feed>{
  const response=await fetch('/command-runs/',{headers:{'X-Engram-Request':'1'},signal,cache:'no-store'})
  if(!response.ok) throw Error('Run history unavailable')
  return response.json()
}

export async function removeRuns(id:string){
  const result=await fetch('/command-runs/'+encodeURIComponent(id),{method:'DELETE',headers:{'X-Engram-Request':'1'}})
  if(!result.ok) throw Error('Could not delete local command history.')
}

export function changes(run:Run){
  const files=run.changedPaths
  const names=files.slice(0,6).join(', ').slice(0,1400)
  return files.length?'Changed '+names+(files.length>6?' and '+(files.length-6)+' more':''):'No file change detected'
}

export function priorFix(item:Investigation,rows:Incident[]) {
  const hash=item.runs.at(-1)?.diagnosticHash
  if(!hash || item.status!=='failed') return
  return rows.find(row=>row.project===item.repoId && row.fix && row.diagnosticHash===hash)
}

export function fromRun(item:Investigation,confirmed:boolean,paths?:string[]):Incident {
  const last=item.runs.at(-1)!
  const failure=item.status==='candidate'?item.runs.at(-2)!:last
  const selected=paths?last.changedPaths.filter(path=>paths.includes(path)):last.changedPaths
  const solved=item.status==='candidate' && last.exitCode===0 && confirmed && selected.length>0
  const attempts:Attempt[]=item.runs.map((run,i)=>({
    change:i?changes(run):'Initial run of '+item.command,
    result:run.exitCode?run.error+' · Exit '+run.exitCode:item.command+' passed · Exit 0',
    outcome:run.exitCode?'failed':solved?'resolved':'unverified'
  }))
  return {id:crypto.randomUUID(),runId:item.id,project:item.repoId,commit:last.commit,runtime:last.runtime,diagnosticHash:failure.diagnosticHash,
    title:(item.repo+' · '+item.command).slice(0,160),error:failure.error,context:'Recorded by engram run · '+item.repo,
    attempts,fix:solved?changes({...last,changedPaths:selected}):'',verification:solved?item.command+' passed after the change. Confirmed by the developer.':'',
    tags:[],time:last.time}
}

export function staleReason(row:Incident,items:Investigation[]){
  const recent=items.flatMap(item=>item.repoId===row.project?item.runs:[]).sort((a,b)=>b.time-a.time)[0]
  if(!recent || recent.time<=row.time) return ''
  const diff=[]
  if(row.commit && recent.commit && row.commit!==recent.commit) diff.push('Git commit')
  if(row.runtime && row.runtime!==recent.runtime) diff.push('Node version')
  return diff.length?diff.join(' and ')+' changed since this case. Recheck the fix.':''
}
