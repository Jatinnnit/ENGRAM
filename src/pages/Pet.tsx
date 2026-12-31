import { useCallback, useEffect, useRef, useState } from 'react'
import { findCompanion, type CompanionMood } from '../services/companions'
import { storage } from '../services/storage'
import { CompanionSprite } from '../components/Companion'

export function Pet() {
  const api = window.engramDesktop!
  const [prefs, setPrefs] = useState(storage.preferences)
  const [mood, setMood] = useState<CompanionMood>('idle')
  const [dragging, setDragging] = useState(false)
  const activeDrag = useRef(false)

  useEffect(() => {
    const prevRoot = document.documentElement.style.background
    const prevBody = document.body.style.background
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
    document.body.style.overflow = 'hidden'
    document.body.style.margin = '0'
    return () => {
      document.documentElement.style.background = prevRoot
      document.body.style.background = prevBody
    }
  }, [])

  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === null || e.key === 'engram.preferences') setPrefs(storage.preferences())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  useEffect(() => api.onPetMood?.(next => setMood(next)), [api])

  const finishDrag = useCallback((allowClick: boolean) => {
    if (!activeDrag.current) return
    activeDrag.current = false
    setDragging(false)
    api.endPetDrag?.(allowClick)
  }, [api])

  useEffect(() => {
    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 0) finishDrag(true)
    }
    const onPointerCancel = () => finishDrag(false)
    const onPointerMove = (e: PointerEvent) => {
      if (activeDrag.current && (e.buttons & 1) === 0) finishDrag(false)
    }
    const onBlur = () => finishDrag(false)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('blur', onBlur)
      if (activeDrag.current) api.endPetDrag?.(false)
    }
  }, [api, finishDrag])

  const spec = findCompanion(prefs.companion ?? 'ember-spirit')
  if (!spec || prefs.companionDesktop === false) return null

  const label = (prefs.companionName ?? '').trim() || spec.defaultName

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'grid',
        placeItems: 'end center',
        paddingBottom: 12,
        background: 'transparent',
        userSelect: 'none',
        cursor: dragging ? 'grabbing' : 'grab',
      }}
      title={`${label} — click for Quick Access, drag to move, right-click for menu`}
      onDragStart={e => e.preventDefault()}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault()
        activeDrag.current = true
        setDragging(true)
        api.startPetDrag?.()
      }}
      onContextMenu={e => {
        e.preventDefault()
        finishDrag(false)
        api.showPetMenu?.()
      }}
    >
      <div style={{ filter: 'drop-shadow(0 6px 12px rgba(0, 0, 0, 0.5))', pointerEvents: 'none' }}>
        <CompanionSprite key={mood} id={spec.id} mood={mood} size={100} />
      </div>
    </div>
  )
}
