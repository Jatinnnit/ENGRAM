import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Fingerprint } from 'lucide-react'
import { DebugMemory, Recurrence } from './pages/DebugMemory'
import { useCases, clearCases } from './hooks/useCases'
import { loadIncidents } from './services/incidents'
import { removeRuns } from './services/commandRuns'
import { localDev } from './services/engine'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, FolderOpen, House, Menu, MessageSquareText, Network, Plus, Search, Settings2, ShieldCheck, Timer, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Home } from './pages/Home'
import { Browse, Timeline } from './pages/Browse'
import { Privacy, Settings } from './pages/Preferences'
import { Graph } from './pages/Graph'
import { Panel, Editor, Recovery } from './components/Workspace'
import { SourcePicker } from './components/SourcePicker'
import { Companion } from './components/Companion'
import { signalCompanion } from './services/companions'
import { ocrSamples, samples } from './services/samples'
import { storage } from './services/storage'
import { extension } from './services/browser'
import { engine, migrationRows } from './services/engine'
import { useEngine } from './hooks/useEngine'
import { useFocus } from './hooks/useFocus'
import { useBrowserMemory } from './hooks/useBrowserMemory'
import { browserMemory } from './services/browserMemory'
import { BrowserIntelligence, keyword, python } from './services/intelligence'
import { hasCachedWeights, model } from './services/browserAssets'
import { Focus, Indicator } from './pages/Focus'
import { Ask } from './pages/Ask'
import type { Library, Session } from './types'

const pages = [
  ['/', 'Home', House], ['/debug','Debug Memory',Fingerprint], ['/search','Search', Search], ['/timeline','Timeline',CalendarDays],
  ['/workspaces','Workspaces',FolderOpen], ['/graph','Memory Graph',Network],
  ['/focus','Focus Sessions',Timer], ['/ask','Ask ENGRAM',MessageSquareText],
  ['/privacy','Privacy',ShieldCheck], ['/settings','Settings',Settings2]
] as const

type Dialog = {kind:'edit'|'review',row?:Session}

export function App() {
  const personalCases=useCases(false)
  const [store,setStore] = useState(storage.read)
  const [browserAI] = useState(()=>new BrowserIntelligence())
  const aiStatus=useSyncExternalStore(browserAI.subscribe,browserAI.snapshot)
  const [cached,setCached]=useState(false)
  const [browserOptIn,setBrowserOptIn]=useState(false)
  const [ocrStatus,setOcrStatus]=useState('On demand')
  const useIndexedDB=!extension && (import.meta.env.PROD || browserOptIn || Boolean(window.engramDesktop))
  const browser=useBrowserMemory(useIndexedDB)
  useEffect(()=>{
    if (!extension && aiStatus.state==='idle') void hasCachedWeights().then(setCached).catch(()=>setCached(false))
  },[aiStatus.state])
  const browserLoading=useIndexedDB && browser.state==='loading'
  const {health,remote,checking,update} = useEngine()
  const browserRows=useMemo(()=>[...browser.rows,...store.rows].sort((a,b)=>b.time-a.time),[browser.rows,store.rows])
  const local = !!remote && !store.blocked && !browserRows.length && !browserLoading && browser.state!=='failed'
  const [pending,setPending] = useState(false)
  const personal = local ? remote.rows : browserRows
  const [prefs,setPrefs] = useState(storage.preferences)
  const [sample,setSample] = useState(()=>{
    try { return !store.rows.length && !loadIncidents(false).length } catch { return false }
  })
  useEffect(()=>{
    if (personalCases?.length || browser.rows.length || (local && remote.rows.length)) setSample(false)
  },[local,browser.rows.length,personalCases?.length,remote?.rows.length])
  useEffect(()=>{
    browserAI.setRecords(browser.records)
    if (aiStatus.state!=='ready') return
    const controller=new AbortController()
    void browserAI.indexPersonal(browser.rows,controller.signal).catch(()=>{})
    return ()=>controller.abort()
  },[browser.records,browser.rows,aiStatus.state,browserAI])
  const [dialog,setDialog] = useState<Dialog>()
  const [collapsed,setCollapsed] = useState(false)
  const [mobile,setMobile] = useState(false)
  const [error,setError] = useState('')
  const reduced = useReducedMotion() || prefs.reduced
  const navigate = useNavigate()
  const available = local && !!health?.ocr
  const recorder = useFocus(local,available,id=>{setSample(false);navigate('/focus?id='+id)})
  const location = useLocation()
  const [page,title] = pages.find(p=>p[0]===location.pathname) ?? pages[0]
  const query = new URLSearchParams(location.search).get('q') ?? ''
  function search(q:string) {
    navigate({pathname:page==='/workspaces'?page:'/search',search:q?'?'+new URLSearchParams({q}):''},{replace:page==='/search'||page==='/workspaces'})
  }
  useEffect(()=>{
    setMobile(false)
    setDialog(undefined)
    window.scrollTo(0,0)
  },[page])
  useEffect(()=>{
    const refresh = (event:StorageEvent) => {
      if (event.key===null || event.key==='engram') {
        setStore(storage.read())
        setDialog(undefined)
      }
      if (event.key===null || event.key==='engram.preferences') setPrefs(storage.preferences())
      if (event.key==='engram.browser.updated') {
        if (useIndexedDB) void browser.refresh(true)
        else setBrowserOptIn(true)
      }
    }
    window.addEventListener('storage',refresh)
    return ()=>window.removeEventListener('storage',refresh)
  },[useIndexedDB,browser.refresh])
  useEffect(()=>{
    function shortcut(e:KeyboardEvent) {
      if (e.key==='Escape') setMobile(false)
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase()!=='k' || dialog) return
      e.preventDefault()
      setMobile(false)
      if (page!=='/search') navigate('/search')
      else document.querySelector<HTMLInputElement>('input[aria-label="Search memories"]')?.focus()
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[dialog,page,navigate])
  function commit(rows:Session[]) {
    if (store.blocked) return alert('Saved sessions could not be read. Review storage in Privacy before saving.')
    try {
      const raw = storage.save(rows,store.raw)
      setStore({raw,rows,blocked:false})
      setDialog(undefined)
      return true
    } catch (e) {
      alert(e instanceof DOMException ? 'Storage full or unavailable. Remove the screenshot or delete an older session.' : String(e))
      return false
    }
  }
  async function send(operation:()=>Promise<Session[]>) {
    if (pending) return false
    setPending(true)
    try {
      update(await operation())
      setDialog(undefined)
      return true
    } catch (error) {
      alert(String(error))
      return false
    } finally {
      setPending(false)
    }
  }
  function remove(row:Session) {
    if (!confirm('Permanently delete “'+row.title+'” and its screenshot?')) return
    if (local && row.id) send(()=>engine.remove(row.id!))
    else if (row.revision && row.id) void writeBrowser(()=>browserMemory.remove(row.id!))
    else commit(store.rows.filter(r=>r!==row))
  }
  async function writeBrowser(operation:()=>Promise<void>) {
    if (pending || browser.state!=='ready') return false
    setPending(true)
    try {
      await operation()
      await browser.refresh(true)
      setDialog(undefined)
      return true
    } catch (error) {
      alert(error instanceof DOMException?'Browser storage is full or unavailable. Your existing library is intact.':String(error))
      return false
    } finally { setPending(false) }
  }
  async function save(row:Session) {
    const original=dialog?.row
    if (original && Boolean(original.id && !original.revision)!==local) return alert('Storage changed. Reopen the workspace before editing.')
    const saved = local ? await send(()=>engine.save(row)) :
      useIndexedDB && (!original || original.revision) ? await writeBrowser(()=>browserMemory.save(row)) :
        commit([row,...store.rows.filter(r=>r!==original)])
    if (saved) {
      setSample(false)
      signalCompanion('resolved', `Saved “${row.title}”`, 3600)
      navigate('/workspaces')
    }
  }
  async function migrate() {
    if (!confirm('Move '+browserRows.length+' browser workspaces to the local engine? The browser copies will be removed after the import succeeds.')) return
    if (await send(async()=>{
      const saved=useIndexedDB?await browserMemory.export():[]
      const legacy=await migrationRows(store.rows,store.raw)
      return engine.import([...saved,...legacy])
    })) {
      if (useIndexedDB) {
        const removed=await writeBrowser(async()=>{
          if (localStorage.getItem('engram')!==store.raw) throw Error('Browser library changed. Review it before retrying.')
          await browserMemory.removeMigrated(browser.records)
        })
        if (!removed) return
      }
      if (commit([])) setSample(false)
    }
  }
  async function migrateLegacy() {
    if (!confirm('Move existing browser workspaces into IndexedDB? The old copies are removed after verification.')) return
    if (await writeBrowser(async()=>{
      await browserMemory.import(store.rows)
      if (localStorage.getItem('engram')!==store.raw) throw Error('The older library changed. The original copies were kept.')
      localStorage.removeItem('engram')
    })) setStore(storage.read())
  }
  async function clear() {
    if (recorder.active || recorder.starting) return alert('Stop screen sharing before clearing your library.')
    const data = local ? 'workspaces, focus sessions, screenshots and preferences' : 'workspaces, screenshots and preferences'
    if (!confirm('Permanently clear personal '+data+' in the active library, personal debug cases in the active store'+(localDev?' and local ENGRAM command histories across projects':'')+'?')) return
    if (local && !await send(()=>engine.clear())) return
    recorder.setSessions([])
    try {
      if (!local && useIndexedDB) {
        await browserMemory.clear()
        await browser.refresh(true)
      }
      await clearCases()
      if(localDev) await removeRuns('all')
      storage.clear()
      setStore(storage.read())
      setPrefs(storage.preferences())
      setSample(false)
    } catch {
      setError('Some data could not be cleared. Check the local server and browser storage.')
    }
  }
  const demoRows=useMemo(()=>{
    const rows=new Map(ocrSamples.map(row=>[row.id,row]))
    for (const row of remote?.demo??[]) rows.set(row.id,row)
    return [...rows.values(),...samples].sort((a,b)=>b.time-a.time)
  },[remote?.demo])
  const browserSemantic=aiStatus.state==='ready'
  const intelligence=local?python:browserSemantic?browserAI:keyword
  const browserOcr=!local && useIndexedDB && typeof Worker!=='undefined' && typeof WebAssembly!=='undefined'
  const analyze=local?python.ocr:browserOcr?async(...args:Parameters<NonNullable<typeof python.ocr>>)=>{
    setOcrStatus('Processing')
    try {
      const result=await browserAI.ocr(...args)
      setOcrStatus('Ready')
      return result
    } catch(error) {
      setOcrStatus(args[1].aborted?'On demand':'Failed')
      throw error
    }
  }:undefined
  const library:Library = {
    sample, rows:sample?demoRows:personal, remove,
    connected:local, semantic:local ? health?.semantic==='ready' : browserSemantic, intelligence,
    review:row=>setDialog({kind:'review',row}),
    edit:row=>{
      if (row && useIndexedDB && !local && !row.revision) {
        alert('Move older browser records to IndexedDB in Privacy before editing this workspace.')
        return
      }
      setDialog({kind:'edit',row})
    }
  }
  const intelligenceSetup=!local && !extension && <section className="box stack page-card" aria-label="On-device AI">
    <h2>On-device AI</h2>
    <p>Semantic search downloads about 23 MB of model weights plus the browser runtime. OCR loads when you try a screenshot. Processing stays on this device.</p>
    <p role="status">Semantic search · {{idle:(cached?'Downloaded':'Not downloaded')+' · Keyword fallback',loading:'Loading',downloading:'Downloading'+(aiStatus.loaded!==undefined?' '+Math.min(100,Math.round(aiStatus.loaded/model.bytes*100))+'%':''),ready:'Ready',failed:'Failed · Keyword fallback'}[aiStatus.state]} · OCR {ocrStatus}</p>
    <div className="flex flex-wrap gap-2">
      <button className="secondary" disabled={['loading','downloading','ready'].includes(aiStatus.state)} onClick={()=>{setBrowserOptIn(true);void browserAI.enable()}}>{aiStatus.state==='failed'?'Retry on-device AI':'Enable on-device AI'}</button>
      <button className="secondary" disabled={browserLoading} onClick={()=>{setBrowserOptIn(true);library.edit()}}>Try with your screenshot</button>
    </div>
  </section>
  function nav(items:typeof pages[number][]) {
    return items.map(([path,label,Icon])=><NavLink to={path} key={path} title={label} aria-label={label} onClick={()=>setMobile(false)}>
      <Icon size={19}/><span>{label}</span>
    </NavLink>)
  }
  return <div className={'shell'+(collapsed?' compact':'')+(mobile?' mobile':'')+(reduced?' reduced':'')+(window.engramDesktop?' desktop-app':'')+((prefs.companionPlacement==='corner' && prefs.companion!=='none')?' has-corner-companion':'')}>
    <SourcePicker/>
    {mobile && <button aria-label="Dismiss menu" className="shade" onClick={()=>setMobile(false)}/>}
    <aside>
      <div className="brand"><img src="./engram.svg" alt="ENGRAM"/><span>ENGRAM</span>
        <button className="icon desktop" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<ChevronRight size={16}/>:<ChevronLeft size={16}/>}</button>
        <button className="icon mobile-only" aria-label="Close menu" onClick={()=>setMobile(false)}><X size={18}/></button>
      </div>
      <nav>{nav(pages.slice(0,-2))}</nav>
      <nav className="mt-auto">{nav(pages.slice(-2))}</nav>
      {(prefs.companionPlacement ?? 'sidebar') === 'sidebar' && (
        <Companion
          id={prefs.companion ?? 'ember-spirit'}
          customName={prefs.companionName}
          placement="sidebar"
          showTips={prefs.companionTips !== false}
          focusLabel={recorder.active ? (recorder.paused ? 'Focus paused' : `Focus · ${Math.max(1, Math.ceil((recorder.active.duration * 60000 - (recorder.clock - recorder.active.start)) / 60000))}m left`) : undefined}
          latest={library.rows[0]}
          onResume={row => library.review(row)}
          onSave={() => library.edit()}
          onCheckClipboard={async () => {
            try {
              const clip = (await navigator.clipboard.readText()).trim()
              if (clip) {
                navigate('/debug?q=' + encodeURIComponent(clip.slice(0, 1500)))
                return
              }
            } catch {}
            navigate('/debug')
          }}
          onCustomize={() => navigate('/settings')}
        />
      )}
      <div className="local" title={extension?'Extension storage':'Browser storage'}>
        <i className={store.blocked?'problem':''}/><span>{store.blocked?'Storage error':local?'Local engine connected':'Browser-only mode'}</span>
      </div>
      {local && <div className="engine-status">{health?.ocr?'OCR available':health?.semantic==='loading'?'OCR starting':'OCR unavailable'} · {health?.semantic==='ready'?'Semantic ready':health?.semantic==='downloading'?'Model downloading':health?.semantic==='loading'?'Model loading':'Keyword search'}</div>}
    </aside>
    <div className="content">
      <Indicator recorder={recorder}/>
      <header>
        <button className="icon mobile-only" aria-label="Open menu" onClick={()=>setMobile(true)}><Menu size={20}/></button>
        <strong>{title}</strong>
        <div className="ml-auto flex items-center gap-3">
          <button className="mode" aria-label={sample?'Demo mode. Switch to personal library':'Personal library. Switch to demo mode'} onClick={()=>{setSample(!sample);navigate(page)}}><i/>{sample?'Demo mode':'Personal'}<ChevronRight size={14}/></button>
          <button className="shortcut" aria-label="Global search" onClick={()=>{navigate('/search');document.querySelector<HTMLInputElement>('input[aria-label="Search memories"]')?.focus()}}><Search size={16}/><kbd>Ctrl K</kbd></button>
          <button className="primary" disabled={checking || pending || browserLoading} aria-label="Save workspace" onClick={()=>library.edit()}><Plus size={17}/><span>Save workspace</span></button>
        </div>
      </header>
      <main>
        {recorder.active && <Recurrence session={recorder.active} open={id=>{setSample(false);navigate('/debug?id='+encodeURIComponent(id))}}/>}
        {recorder.error && <p role="alert">{recorder.error}</p>}
        {store.blocked && <p role="alert" className="warning">Saved sessions could not be read. Your original data is intact. Saving is paused. <NavLink to="/privacy">Manage storage</NavLink></p>}
        {error && <p role="alert">{error}</p>}
        {remote && browserRows.length>0 && <p className="warning">Browser library active. <NavLink to="/privacy">Move sessions to the local engine</NavLink></p>}
        {browser.state==='failed' && <p role="alert">Browser storage is unavailable. Check your browser settings before saving.</p>}
        {pending && <p role="status">{local?'Saving to the local engine…':'Updating browser storage…'}</p>}
        <motion.div key={page+sample} initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:reduced?0:.22,ease:[0.22,1,0.36,1]}}>
          {page==='/' && <Home name={prefs.name} library={library} search={search} intelligenceSetup={intelligenceSetup} personal={()=>setSample(false)}/>}
          {page==='/debug' && <DebugMemory sample={sample} sessions={recorder.sessions}/>}
          {(page==='/search'||page==='/workspaces') && <Browse library={library} query={query} search={search} view={prefs.view} workspace={page==='/workspaces'}/>}
          {page==='/timeline' && <Timeline library={library}/>}
          {page==='/graph' && <Graph library={library} key={String(sample)}/>}
          {page==='/focus' && <Focus recorder={recorder} library={library} personal={personal} available={available}/>}
          {page==='/ask' && <Ask library={library} sessions={recorder.sessions}/>}
          {page==='/privacy' && <Privacy library={library} personal={personal} focusSessions={recorder.sessions} focusRestored={recorder.update} blocked={store.blocked || pending || browserLoading} migrate={remote && browserRows.length?migrate:undefined} clear={clear} importRows={async rows=>{
            if (local ? await send(()=>engine.import(rows)) : useIndexedDB ? await writeBrowser(()=>browserMemory.import(rows)) : commit([...rows,...store.rows].sort((a,b)=>b.time-a.time))) setSample(false)
          }} browserBytes={useIndexedDB&&!local?browserMemory.bytes(browser.records):undefined} exportRows={useIndexedDB&&!local?async()=>[...await browserMemory.export(),...store.rows]:undefined}
          migrateLegacy={useIndexedDB&&store.rows.length&&!local?migrateLegacy:undefined} clearAssets={!local&&!extension?async()=>{
            await browserAI.clearAssets()
            setCached(false)
            setOcrStatus('On demand')
          }:undefined}/>}
          {page==='/settings' && <Settings intelligenceSetup={intelligenceSetup} prefs={prefs} save={p=>{
            try {
              storage.setPreferences(p)
              setPrefs(p)
              return true
            } catch {
              setError('Could not save preferences.')
              return false
            }
          }}/>}
        </motion.div>
      </main>
    </div>
    {dialog && <Panel key={dialog.kind} title={dialog.kind==='review'?'Resume your workspace':dialog.row?'Edit workspace':'Save workspace'} close={()=>setDialog(undefined)}>
      {dialog.kind==='edit'?<Editor row={dialog.row} save={save} analyze={analyze} pending={pending || browserLoading}/>:<Recovery key={dialog.row!.id??dialog.row!.time} row={dialog.row!} library={library}/>}
    </Panel>}
    {(prefs.companionPlacement ?? 'sidebar') === 'corner' && (
      <Companion
        id={prefs.companion ?? 'ember-spirit'}
        customName={prefs.companionName}
        placement="corner"
        showTips={prefs.companionTips !== false}
        focusLabel={recorder.active ? (recorder.paused ? 'Focus paused' : `Focus · ${Math.max(1, Math.ceil((recorder.active.duration * 60000 - (recorder.clock - recorder.active.start)) / 60000))}m left`) : undefined}
        latest={library.rows[0]}
        onResume={row => library.review(row)}
        onSave={() => library.edit()}
        onCheckClipboard={async () => {
          try {
            const clip = (await navigator.clipboard.readText()).trim()
            if (clip) {
              navigate('/debug?q=' + encodeURIComponent(clip.slice(0, 1500)))
              return
            }
          } catch {}
          navigate('/debug')
        }}
        onCustomize={() => navigate('/settings')}
      />
    )}
  </div>
}
