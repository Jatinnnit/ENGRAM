import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, FolderOpen, House, Menu, MessageSquareText, Network, Plus, Search, Settings2, ShieldCheck, Timer, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Home } from './pages/Home'
import { Browse, Timeline } from './pages/Browse'
import { Privacy, Settings } from './pages/Preferences'
import { Graph } from './pages/Graph'
import { Panel, Editor, Recovery } from './components/Workspace'
import { ocrSamples, samples } from './services/samples'
import { storage } from './services/storage'
import { extension } from './services/browser'
import { engine, migrationRows } from './services/engine'
import { useEngine } from './hooks/useEngine'
import { useFocus } from './hooks/useFocus'
import { Focus, Indicator } from './pages/Focus'
import { Ask } from './pages/Ask'
import type { Library, Session } from './types'

const pages = [
  ['/', 'Home', House], ['/search','Search', Search], ['/timeline','Timeline',CalendarDays],
  ['/workspaces','Workspaces',FolderOpen], ['/graph','Memory Graph',Network],
  ['/focus','Focus Sessions',Timer], ['/ask','Ask ENGRAM',MessageSquareText],
  ['/privacy','Privacy',ShieldCheck], ['/settings','Settings',Settings2]
] as const

type Dialog = {kind:'edit'|'review',row?:Session}

export function App() {
  const [store,setStore] = useState(storage.read)
  const {health,remote,checking,update} = useEngine()
  const local = !!remote && !store.blocked && !store.rows.length
  const [pending,setPending] = useState(false)
  const personal = local ? remote.rows : store.rows
  const [prefs,setPrefs] = useState(storage.preferences)
  const [sample,setSample] = useState(!store.rows.length)
  useEffect(()=>{
    if (local && remote.rows.length) setSample(false)
  },[local])
  const [dialog,setDialog] = useState<Dialog>()
  const [collapsed,setCollapsed] = useState(false)
  const [mobile,setMobile] = useState(false)
  const [error,setError] = useState('')
  const reduced = useReducedMotion() || prefs.reduced
  const navigate = useNavigate()
  const available = local && !!health?.ocr
  const recorder = useFocus(local,available,id=>navigate('/focus?id='+id))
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
    }
    window.addEventListener('storage',refresh)
    return ()=>window.removeEventListener('storage',refresh)
  },[])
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
    else commit(store.rows.filter(r=>r!==row))
  }
  async function save(row:Session) {
    if (dialog?.row && !!dialog.row.id!==local) return alert('Storage changed. Reopen the workspace before editing.')
    const saved = local ? await send(()=>engine.save(row)) : commit([row,...store.rows.filter(r=>r!==dialog?.row)])
    if (saved) {
      setSample(false)
      navigate('/workspaces')
    }
  }
  async function migrate() {
    if (!confirm('Move '+store.rows.length+' browser workspaces to the local engine? The browser copies will be removed after the import succeeds.')) return
    if (await send(async()=>engine.import(await migrationRows(store.rows,store.raw)))) {
      if (commit([])) setSample(false)
    }
  }
  async function clear() {
    if (recorder.active || recorder.starting) return alert('Stop screen sharing before clearing your library.')
    const data = local ? 'workspaces, focus sessions, screenshots and preferences' : 'workspaces, screenshots and preferences'
    if (!confirm('Permanently clear personal '+data+' in the active library?')) return
    if (local && !await send(()=>engine.clear())) return
    recorder.setSessions([])
    try {
      storage.clear()
      setStore(storage.read())
      setPrefs(storage.preferences())
      setSample(false)
    } catch {
      setError('Could not clear browser storage.')
    }
  }
  const demoRows = new Map(ocrSamples.map(row=>[row.id,row]))
  for (const row of remote?.demo??[]) demoRows.set(row.id,row)
  const library:Library = {
    sample, rows:sample?[...demoRows.values(),...samples].sort((a,b)=>b.time-a.time):personal, remove,
    connected:local, semantic:local && health?.semantic==='ready',
    review:row=>setDialog({kind:'review',row}),
    edit:row=>setDialog({kind:'edit',row})
  }
  function nav(items:typeof pages[number][]) {
    return items.map(([path,label,Icon])=><NavLink to={path} key={path} title={label} aria-label={label} onClick={()=>setMobile(false)}>
      <Icon size={19}/><span>{label}</span>
    </NavLink>)
  }
  return <div className={'shell'+(collapsed?' compact':'')+(mobile?' mobile':'')+(reduced?' reduced':'')}>
    {mobile && <button aria-label="Dismiss menu" className="shade" onClick={()=>setMobile(false)}/>}
    <aside>
      <div className="brand"><img src="./engram.svg" alt="ENGRAM"/><span>ENGRAM</span>
        <button className="icon desktop" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<ChevronRight size={16}/>:<ChevronLeft size={16}/>}</button>
        <button className="icon mobile-only" aria-label="Close menu" onClick={()=>setMobile(false)}><X size={18}/></button>
      </div>
      <nav>{nav(pages.slice(0,7))}</nav>
      <nav className="mt-auto">{nav(pages.slice(7))}</nav>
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
          <button className="primary" disabled={checking || pending} aria-label="Save workspace" onClick={()=>library.edit()}><Plus size={17}/><span>Save workspace</span></button>
        </div>
      </header>
      <main>
        {recorder.error && <p role="alert">{recorder.error}</p>}
        {store.blocked && <p role="alert" className="warning">Saved sessions could not be read. Your original data is intact. Saving is paused. <NavLink to="/privacy">Manage storage</NavLink></p>}
        {error && <p role="alert">{error}</p>}
        {remote && store.rows.length>0 && <p className="warning">Browser library active. <NavLink to="/privacy">Move sessions to the local engine</NavLink></p>}
        {pending && <p role="status">Saving to the local engine…</p>}
        <motion.div key={page+sample} initial={reduced?false:{opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:reduced?0:.16}}>
          {page==='/' && <Home name={prefs.name} library={library} search={search}/>}
          {(page==='/search'||page==='/workspaces') && <Browse library={library} query={query} search={search} view={prefs.view} workspace={page==='/workspaces'}/>}
          {page==='/timeline' && <Timeline library={library}/>}
          {page==='/graph' && <Graph library={library} key={String(sample)}/>}
          {page==='/focus' && <Focus recorder={recorder} library={library} personal={personal} available={available}/>}
          {page==='/ask' && <Ask library={library} sessions={recorder.sessions}/>}
          {page==='/privacy' && <Privacy library={library} personal={personal} focusSessions={recorder.sessions} focusRestored={recorder.update} blocked={store.blocked || pending} migrate={remote && store.rows.length?migrate:undefined} clear={clear} importRows={async rows=>{
            if (local ? await send(()=>engine.import(rows)) : commit([...rows,...store.rows].sort((a,b)=>b.time-a.time))) setSample(false)
          }}/>}
          {page==='/settings' && <Settings prefs={prefs} save={p=>{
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
      {dialog.kind==='edit'?<Editor row={dialog.row} save={save} connected={local} pending={pending}/>:<Recovery key={dialog.row!.id??dialog.row!.time} row={dialog.row!} library={library}/>}
    </Panel>}
  </div>
}
