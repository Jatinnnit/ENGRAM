import { useState, type ReactNode } from 'react'
import { Download, EyeOff, ShieldCheck, Upload } from 'lucide-react'
import { parse, storage } from '../services/storage'
import { focusApi } from '../services/focus'
import { stamp } from '../utils/memory'
import { Select } from '../components/Select'
import { CompanionSprite } from '../components/Companion'
import {
  COMPANIONS,
  findCompanion,
  MOOD_LABEL,
  signalCompanion,
  type CompanionId,
  type CompanionMood,
  type CompanionPlacement,
} from '../services/companions'
import type { FocusSession, Library, Preferences, Session } from '../types'
import './layoutPages.css'

export function Privacy({library,personal,importRows,clear,blocked,migrate,focusSessions,focusRestored,
  browserBytes,exportRows,migrateLegacy,clearAssets}:{
  library:Library,personal:Session[],importRows:(rows:Session[])=>void,clear:()=>void,blocked:boolean,
  migrate?:()=>void,focusSessions:FocusSession[],focusRestored:(session:FocusSession)=>void,
  browserBytes?:number,exportRows?:()=>Promise<Session[]>,migrateLegacy?:()=>void,clearAssets?:()=>Promise<void>
}) {
  const [message,setMessage] = useState('')
  const [focusBusy,setFocusBusy] = useState(false)
  const [focusStatus,setFocusStatus] = useState('')
  const [focusError,setFocusError] = useState('')
  const legacyBytes=storage.bytes()
  const bytes = library.connected ? JSON.stringify(personal).length : legacyBytes===null?null:legacyBytes+(browserBytes??0)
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
      if (file.size>64*1024*1024) throw Error('Use a workspace JSON file of 64 MiB or less.')
      const rows = parse(await file.text())
      if (!rows.length) return setMessage('The file contains no sessions.')
      if (confirm('Add '+rows.length+' workspaces to your personal library? Existing sessions will be kept.')) importRows(rows)
    } catch {
      setMessage('Invalid workspace file. Choose an ENGRAM JSON export.')
    }
  }
  async function exportWorkspaces() {
    try {
      const data=exportRows?await exportRows():personal
      downloadFile('engram-sessions.json',new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    } catch { setMessage('Could not export the browser library.') }
  }
  return <>
    <h1>Privacy</h1>
    <div className="page-grid privacy-grid">
      <section className="box stack page-card">
        <h2 className="flex gap-2 items-center"><ShieldCheck size={20}/>Local storage</h2>
        <p className="privacy-meta">{bytes===null?'Usage unavailable':(bytes/1024).toFixed(1)+' KiB estimated usage'} · {personal.length} personal workspaces</p>
        <p>{library.connected?'The local engine stores workspaces and screenshots in %LOCALAPPDATA%\\ENGRAM. Preferences stay in your browser.':'Notes, URLs, snapshots and preferences live in this browser profile. The extension and each website have separate storage. Clearing site data removes the browser library. Large snapshots can fill the browser quota.'} Personal data and exports are unencrypted.</p>
        <div className="page-card-actions">
          {migrate && <button className="primary" disabled={blocked} onClick={migrate}>Move browser sessions to local engine</button>}
          {migrateLegacy && <button className="secondary" disabled={blocked} onClick={migrateLegacy}>Move older browser records to IndexedDB</button>}
          <button className="secondary" disabled={blocked} onClick={()=>void exportWorkspaces()}><Download size={16}/>Export JSON</button>
          <button className="secondary" disabled={blocked} onClick={()=>document.getElementById('import')?.click()}><Upload size={16}/>Import JSON</button>
          <input hidden type="file" id="import" accept=".json,application/json" onChange={e=>{
            const file = e.target.files?.[0]
            e.target.value = ''
            if(file) upload(file)
          }}/>
        </div>
        <div className="privacy-storage-footer">
          <p>The local dashboard and desktop app share personal debug cases and command history. The hosted demo and extension have separate browser libraries. Clearing local data removes shared cases and command histories across projects. Export reviewed cases in Debug Memory first.</p>
          <button className="danger" disabled={focusBusy} onClick={clear}>Clear all personal data</button>
        </div>
        {message && <p role="alert">{message}</p>}
      </section>

      <div className="privacy-col">
        {clearAssets && <section className="box stack page-col-card">
          <h2>On-device AI downloads</h2>
          <p>Remove cached MiniLM weights and OCR language data. Your saved workspaces stay available.</p>
          <button className="secondary" disabled={focusBusy} onClick={()=>void transferFocus(async()=>{
            await clearAssets()
            return 'Downloaded model and language data cleared.'
          })}>Remove downloaded AI assets</button>
          {focusStatus.startsWith('Downloaded') && <p role="status">{focusStatus}</p>}
        </section>}
        <section className="box stack page-col-card">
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
      </div>

      <section className="box stack page-card">
        <h2>Screen capture</h2>
        <p>Choose Capture one frame while saving a workspace, then select a safe tab or window in the browser chooser. Sharing stops after one frame. Remove the preview before saving to discard it. Check your browser and OS screen sharing settings if capture fails.</p>
      </section>

      <section className="box stack page-card">
        <h2>Personal workspaces</h2>
        {personal.length===0 && <p>Your personal library is empty.</p>}
        {personal.length>0 && <div className="privacy-workspaces">
          {personal.map((r,i)=><div className="privacy-workspace-row" key={i}><div>{r.title}<p className="muted text-xs">{stamp(r.time)}</p></div><button className="danger" onClick={()=>library.remove(r)}>Delete</button></div>)}
        </div>}
      </section>
    </div>
  </>
}

export function Settings({prefs,save,intelligenceSetup}:{prefs:Preferences,save:(p:Preferences)=>boolean,intelligenceSetup?:ReactNode}) {
  const [saved,setSaved] = useState(false)
  const [previewMood,setPreviewMood] = useState<CompanionMood>('idle')
  const companionId: CompanionId = prefs.companion ?? 'ember-spirit'
  const selectedSpec = findCompanion(companionId)
  const placement: CompanionPlacement = prefs.companionPlacement ?? 'sidebar'
  const tips = prefs.companionTips !== false

  function updateCompanion(patch: Partial<Preferences>, triggerMood?: CompanionMood, hint?: string) {
    const next: Preferences = { ...prefs, ...patch }
    save(next)
    if (triggerMood) signalCompanion(triggerMood, hint ?? '', triggerMood === 'resolved' ? 3000 : 2500)
  }

  return <>
    <h1>Settings</h1>
    <div className={intelligenceSetup?'page-grid settings-grid':'page-grid'}>
      <form className="box stack page-card" onChange={()=>setSaved(false)} onSubmit={e=>{
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        setSaved(save({
          ...prefs,
          name:String(data.get('name')).trim(),
          view:data.get('view')==='list'?'list':'grid',
          reduced:data.has('reduced'),
        }))
      }}>
        <label>Display name<input name="name" maxLength={60} defaultValue={prefs.name} placeholder="Optional"/></label>
        <label>Default library view<Select fullWidth ariaLabel="Default library view" name="view" defaultValue={prefs.view} options={[{value:'grid',label:'Grid'},{value:'list',label:'List'}]}/></label>
        <label className="flex gap-3 items-center"><input type="checkbox" name="reduced" defaultChecked={prefs.reduced}/>Reduce motion</label>
        <button className="primary">Save preferences</button>
        {saved && <p role="status">Preferences saved locally.</p>}
      </form>
      {intelligenceSetup}
    </div>

    <section className="box stack page-col-card companion-settings" aria-labelledby="companion-heading">
      <div className="companion-picker-head">
        <div>
          <h2 id="companion-heading">Companion</h2>
          <p>Reacts live to Focus Sessions, error matches, and saved fixes. Click it anytime for quick actions.</p>
        </div>
        {selectedSpec && (
          <div className="companion-mood-bar" aria-label="Preview companion reaction">
            {(['idle','focus','match','ambiguous','resolved'] as CompanionMood[]).map(mood => (
              <button
                key={mood}
                type="button"
                className="companion-mood-btn"
                aria-pressed={previewMood === mood}
                onClick={() => {
                  setPreviewMood(mood)
                  signalCompanion(mood, mood === 'idle' ? '' : `Preview · ${MOOD_LABEL[mood]}`, 0)
                }}
              >
                {MOOD_LABEL[mood]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="companion-roster" role="group" aria-label="Choose a companion">
        <button
          type="button"
          className="companion-choice"
          aria-pressed={companionId === 'none'}
          onClick={() => {
            updateCompanion({ companion: 'none' })
            window.engramDesktop?.setPetVisible?.(false)
          }}
        >
          <div className="companion-choice-stage"><EyeOff size={20} /></div>
          <strong>Off</strong>
          <span>Hidden</span>
        </button>
        {COMPANIONS.map(spec => {
          const active = companionId === spec.id
          return (
            <button
              key={spec.id}
              type="button"
              className="companion-choice"
              aria-pressed={active}
              onClick={() => {
                updateCompanion(
                  { companion: spec.id, companionName: spec.defaultName },
                  previewMood === 'idle' ? 'resolved' : previewMood,
                  `${spec.defaultName} is ready`
                )
                if (prefs.companionDesktop !== false) window.engramDesktop?.setPetVisible?.(true)
              }}
            >
              <div className="companion-choice-stage">
                <CompanionSprite id={spec.id} mood={active ? previewMood : 'idle'} size={68} />
              </div>
              <strong>{spec.label}</strong>
              <span>{spec.group}</span>
            </button>
          )
        })}
      </div>

      {selectedSpec && (
        <div className="companion-options-row">
          <label>
            Companion name
            <input
              type="text"
              maxLength={24}
              value={prefs.companionName ?? selectedSpec.defaultName}
              placeholder={selectedSpec.defaultName}
              onChange={e => updateCompanion({ companionName: e.target.value })}
            />
          </label>
          <label>
            Placement
            <Select
              fullWidth
              ariaLabel="Companion placement"
              value={placement}
              onChange={v => updateCompanion({ companionPlacement: v === 'corner' ? 'corner' : 'sidebar' })}
              options={[
                { value: 'sidebar', label: 'Sidebar dock' },
                { value: 'corner', label: 'Bottom-right corner' },
              ]}
            />
          </label>
          <label className="companion-check">
            <input
              type="checkbox"
              checked={tips}
              onChange={e => updateCompanion({ companionTips: e.target.checked })}
            />
            Show short tips
          </label>
          {window.engramDesktop && (
            <label className="companion-check">
              <input
                type="checkbox"
                checked={prefs.companionDesktop !== false}
                onChange={e => {
                  updateCompanion({ companionDesktop: e.target.checked })
                  window.engramDesktop?.setPetVisible?.(e.target.checked && companionId !== 'none')
                }}
              />
              Float on Windows desktop
            </label>
          )}
        </div>
      )}
    </section>
  </>
}
