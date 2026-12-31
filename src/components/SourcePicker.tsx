import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, Monitor, Search, X } from 'lucide-react'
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
      onPetMood?(fn: (mood: import('../services/companions').CompanionMood) => void): () => void
      selectCaptureSource(requestId: string, sourceId: string | null): void
      dismissQuick(): void
      showDashboard(): void
      openQuick?(): void
      startPetDrag?(): void
      endPetDrag?(allowClick: boolean): void
      setPetVisible?(visible: boolean): void
      sendPetMood?(mood: import('../services/companions').CompanionMood): void
      showPetMenu?(): void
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

  function renderLabel(item: CaptureSourceItem) {
    const showSub = item.title && item.title.toLowerCase() !== item.appName.toLowerCase()
    return <span className="picker-name">
      <strong>{item.appName}</strong>
      {showSub ? <span>{' - ' + item.title}</span> : null}
    </span>
  }

  function renderIcon(item: CaptureSourceItem) {
    if (item.appIcon) return <img src={item.appIcon} alt="" className="picker-icon" />
    return item.kind === 'screen'
      ? <Monitor size={14} className="picker-icon-fallback" />
      : <AppWindow size={14} className="picker-icon-fallback" />
  }

  return <div className="picker-backdrop" role="dialog" aria-modal="true" aria-label="Choose a screen or window to capture" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <div className="picker-modal">
      <div className="picker-head">
        <h2>Choose a screen or window</h2>
        <button type="button" className="icon" aria-label="Cancel capture" onClick={close}><X size={17} /></button>
      </div>

      <div className="picker-search-wrap">
        <div className="picker-search">
          <Search size={15} />
          <input ref={searchRef} value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter by app or window title" aria-label="Filter screens and windows" />
          {filter && <button type="button" className="picker-clear" aria-label="Clear filter" onClick={() => { setFilter(''); searchRef.current?.focus() }}><X size={14} /></button>}
        </div>
      </div>

      <div className="picker-body">
        {screens.length > 0 && <section className="picker-group">
          <h3>Screens</h3>
          <div className="picker-screens">
            {screens.map(item => <button key={item.id} type="button" className="picker-screen-row" onClick={() => pick(item.id)} title={item.displayName}>
              <div className="picker-screen-thumb">
                {item.thumbnail ? <img src={item.thumbnail} alt="" /> : <Monitor size={18} />}
              </div>
              <div className="picker-screen-copy">
                <div className="picker-meta">
                  {renderIcon(item)}
                  <div className="picker-screen-text">
                    {renderLabel(item)}
                    <small>Full desktop display</small>
                  </div>
                </div>
              </div>
            </button>)}
          </div>
        </section>}

        {windows.length > 0 && <section className="picker-group">
          <h3>Windows</h3>
          <div className="picker-grid">
            {windows.map(item => <button key={item.id} type="button" className="picker-item" onClick={() => pick(item.id)} title={item.displayName}>
              <div className="picker-thumb">
                {item.thumbnail ? <img src={item.thumbnail} alt="" /> : <AppWindow size={22} />}
              </div>
              <div className="picker-meta">
                {renderIcon(item)}
                {renderLabel(item)}
              </div>
            </button>)}
          </div>
        </section>}

        {!filtered.length && <p className="picker-empty">No screens or windows match “{filter}”.</p>}
      </div>

      <div className="picker-foot">
        <span className="picker-count">{filtered.length} {filtered.length === 1 ? 'source' : 'sources'}</span>
        <div className="picker-foot-actions">
          <kbd>Esc</kbd>
          <button type="button" className="secondary" onClick={close}>Cancel</button>
        </div>
      </div>
    </div>
  </div>
}
