import { useState } from 'react'
import { Download, ShieldCheck, Upload } from 'lucide-react'
import { parse, storage } from '../services/storage'
import { focusApi } from '../services/focus'
import { stamp } from '../utils/memory'
import type { FocusSession, Library, Preferences, Session } from '../types'

export function Privacy({library,personal,importRows,clear,blocked,migrate,focusSessions,focusRestored}:{library:Library,personal:Session[],importRows:(rows:Session[])=>void,clear:()=>void,blocked:boolean,migrate?:()=>void,focusSessions:FocusSession[],focusRestored:(session:FocusSession)=>void}) {
  const [message,setMessage] = useState('')
  const [focusBusy,setFocusBusy] = useState(false)
  const [focusStatus,setFocusStatus] = useState('')
  const [focusError,setFocusError] = useState('')
  const bytes = library.connected ? JSON.stringify(personal).length : storage.bytes()
  const completed = focusSessions.filter(session=>session.status!=='active')
  function downloadFile(name:string, data:Blob) {
    const link = document.createElement('a')
    link.download = name
    link.href = URL.createObjectURL(data)
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  async function transferFocus(operation:()=>Promise<string>) {
    setFocusBusy(true)
    setFocusError('')
    setFocusStatus('')
    try { setFocusStatus(await operation()) }
    catch (error) { setFocusError(error instanceof Error?error.message:String(error)) }
    finally { setFocusBusy(false) }
  }
  function restoreFocus(file:File) {
    if (!confirm('Restore this Focus Session to your personal local library? Existing sessions will be kept.')) return
    void transferFocus(async()=>{
      const {session,imported} = await focusApi.restore(file)
      if (imported) focusRestored(session)
      return imported?'Focus Session restored.':'This Focus Session is already in your library.'
    })
  }
  async function upload(file:File) {
    try {
      const rows = parse(await file.text())
      if (!rows.length) return setMessage('The file contains no sessions.')
      if (confirm('Add '+rows.length+' workspaces to your personal library? Existing sessions will be kept.')) importRows(rows)
    } catch {
      setMessage('Invalid workspace file. Choose an ENGRAM JSON export.')
    }
  }
  return <>
    <h1>Privacy</h1>
    <section className="box stack">
      <h2 className="flex gap-2"><ShieldCheck size={20}/>Local storage</h2>
      <p>{bytes===null?'Usage unavailable':(bytes/1024).toFixed(1)+' KiB estimated usage'} · {personal.length} personal workspaces</p>
      <p>{library.connected?'The local engine stores workspaces and screenshots in %LOCALAPPDATA%\\ENGRAM. Preferences stay in your browser.':'Notes, URLs, snapshots and preferences live in this browser profile. The extension and each website have separate storage. Clearing site data removes the browser library. Large snapshots can fill the browser quota.'} Personal data and exports are unencrypted.</p>
      {migrate && <button className="primary" disabled={blocked} onClick={migrate}>Move browser sessions to local engine</button>}
      <div className="flex flex-wrap gap-3">
        <button className="secondary" disabled={blocked} onClick={()=>downloadFile('engram-sessions.json',new Blob([JSON.stringify(personal,null,2)],{type:'application/json'}))}><Download size={16}/>Export JSON</button>
        <button className="secondary" disabled={blocked} onClick={()=>document.getElementById('import')?.click()}><Upload size={16}/>Import JSON</button>
        <input hidden type="file" id="import" accept=".json,application/json" onChange={e=>{
          const file = e.target.files?.[0]
          e.target.value = ''
          if(file) upload(file)
        }}/>
        <button className="danger" disabled={focusBusy} onClick={clear}>Clear all personal data</button>
      </div>
      {message && <p role="alert">{message}</p>}
    </section>
    <section className="box stack">
      <h2>Focus Session backups</h2>
      {library.connected?<>
        <p>Each ZIP contains one completed session, its screenshots and extracted text. Keep backups private.</p>
        <label>Restore Focus Session backup
          <input type="file" accept=".zip,application/zip" disabled={blocked||focusBusy} onChange={e=>{
            const file=e.target.files?.[0]
            e.target.value=''
            if (file) restoreFocus(file)
          }}/>
        </label>
        {!completed.length && <p>No completed Focus Sessions to back up.</p>}
        {completed.map(session=><div className="flex flex-wrap items-center justify-between gap-3" key={session.id}>
          <span>{session.title} · {stamp(session.start)}</span>
          <button className="secondary" disabled={blocked||focusBusy} aria-label={'Export '+session.title+' ZIP'} onClick={()=>void transferFocus(async()=>{
            downloadFile('engram-focus-'+session.id+'.zip',await focusApi.backup(session.id))
            return 'Focus Session backup downloaded.'
          })}><Download size={16}/>Export ZIP</button>
        </div>)}
      </>:<p>Connect the local engine to back up or restore Focus Sessions.</p>}
      {(focusBusy || focusStatus) && <p role="status">{focusBusy?'Transferring Focus Session backup…':focusStatus}</p>}
      {focusError && <p role="alert">{focusError}</p>}
    </section>
    <section className="box stack"><h2>Screen capture</h2><p>Choose Capture one frame while saving a workspace, then select a safe tab or window in the browser chooser. Sharing stops after one frame. Remove the preview before saving to discard it. Check your browser and OS screen sharing settings if capture fails.</p></section>
    <section className="box stack"><h2>Personal workspaces</h2>
      {personal.length===0 && <p>Your personal library is empty.</p>}
      {personal.map((r,i)=><div className="flex items-center justify-between gap-3" key={i}><div>{r.title}<p className="muted text-xs">{stamp(r.time)}</p></div><button className="danger" onClick={()=>library.remove(r)}>Delete</button></div>)}
    </section>
  </>
}

export function Settings({prefs,save}:{prefs:Preferences,save:(p:Preferences)=>boolean}) {
  const [saved,setSaved] = useState(false)
  return <>
    <h1>Settings</h1>
    <form className="box stack" onChange={()=>setSaved(false)} onSubmit={e=>{
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      setSaved(save({name:String(data.get('name')).trim(),view:data.get('view')==='list'?'list':'grid',reduced:data.has('reduced')}))
    }}>
      <label>Display name<input name="name" maxLength={60} defaultValue={prefs.name} placeholder="Optional"/></label>
      <label>Default library view<select name="view" defaultValue={prefs.view}><option value="grid">Grid</option><option value="list">List</option></select></label>
      <label className="flex gap-3 items-center"><input type="checkbox" name="reduced" defaultChecked={prefs.reduced}/>Reduce motion</label>
      <button className="primary">Save preferences</button>
      {saved && <p role="status">Preferences saved locally.</p>}
    </form>
  </>
}
