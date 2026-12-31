import { useEffect, useMemo, useRef, useState } from 'react'
import { Monitor, Search, AppWindow, X } from 'lucide-react'
import './sourcePicker.css'

export interface CaptureSourceItem {
  id: string
  kind: 'screen' | 'window'
  appName: string
  title: string
  displayName: string
  thumbnail: string
  appIcon: string
}

export interface CapturePickerPayload {
  requestId: string
  sources: CaptureSourceItem[]
}

declare global {
  interface Window {
    engramDesktop?: {
      onQuickOpen(fn: (text: string) => void): () => void
      onCapturePicker(fn: (payload: CapturePickerPayload) => void): () => void
      selectCaptureSource(requestId: string, sourceId: string | null): void
      dismissQuick(): void
      showDashboard(): void
      openExternal(url: string): Promise<boolean>
    }
  }
}

export function SourcePicker() {
  const api = window.engramDesktop
  const [payload, setPayload] = useState<CapturePickerPayload>()
  const [filter, setFilter] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!api?.onCapturePicker) return
    return api.onCapturePicker(next => {
      setFilter('')
      setPayload(next)
      requestAnimationFrame(() => searchRef.current?.focus())
    })
  }, [api])

  useEffect(() => {
    if (!payload) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  function close() {
    if (!payload || !api) return
    api.selectCaptureSource(payload.requestId, null)
    setPayload(undefined)
  }

  function pick(id: string) {
    if (!payload || !api) return
    api.selectCaptureSource(payload.requestId, id)
    setPayload(undefined)
  }

  const query = filter.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!payload) return []
    if (!query) return payload.sources
    return payload.sources.filter(item =>
      item.displayName.toLowerCase().includes(query) ||
      item.appName.toLowerCase().includes(query) ||
      item.title.toLowerCase().includes(query)
    )
  }, [payload, query])

  if (!payload) return null
  const screens = filtered.filter(item => item.kind === 'screen')
  const windows = filtered.filter(item => item.kind === 'window')

  function renderGroup(label: string, items: CaptureSourceItem[]) {
    if (!items.length) return null
    return <section className="picker-group">
      <h3>{label}</h3>
      <div className="picker-grid">
        {items.map(item => <button key={item.id} type="button" className="picker-item" onClick={() => pick(item.id)} title={item.displayName}>
          <div className="picker-thumb">
            {item.thumbnail ? <img src={item.thumbnail} alt="" /> : item.kind === 'screen' ? <Monitor size={24} /> : <AppWindow size={24} />}
          </div>
          <div className="picker-meta">
            {item.appIcon ? <img src={item.appIcon} alt="" className="picker-icon" /> : item.kind === 'screen' ? <Monitor size={14} className="picker-icon-fallback" /> : <AppWindow size={14} className="picker-icon-fallback" />}
            <span className="picker-name"><strong>{item.appName}</strong>{item.title && item.title.toLowerCase() !== item.appName.toLowerCase() ? <span>{' - ' + item.title}</span> : null}</span>
          </div>
        </button>)}
      </div>
    </section>
  }

  return <div className="picker-backdrop" role="dialog" aria-modal="true" aria-label="Choose a screen or window to capture" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <div className="picker-modal">
      <div className="picker-head">
        <h2>Choose a screen or window</h2>
        <button type="button" className="icon" aria-label="Cancel capture" onClick={close}><X size={18} /></button>
      </div>
      <div className="picker-search">
        <Search size={15} />
        <input ref={searchRef} value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter by app or window title…" aria-label="Filter screens and windows" />
      </div>
      <div className="picker-body">
        {renderGroup('Screens', screens)}
        {renderGroup('Windows', windows)}
        {!filtered.length && <p className="picker-empty">No screens or windows match “{filter}”.</p>}
      </div>
      <div className="picker-foot">
        <span>{filtered.length} {filtered.length === 1 ? 'source' : 'sources'}</span>
        <button type="button" className="secondary" onClick={close}>Cancel</button>
      </div>
    </div>
  </div>
}
