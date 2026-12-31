import { useEffect, useRef, useState } from 'react'
import { findCompanion, type CompanionMood } from '../services/companions'
import { storage } from '../services/storage'
import { CompanionSprite } from '../components/Companion'

export function Pet() {
  const api = window.engramDesktop!
  const [prefs, setPrefs] = useState(storage.preferences)
  const [mood, setMood] = useState<CompanionMood>('idle')
  const drag = useRef<{ startX: number; startY: number; moved: boolean } | null>(null)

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
        paddingBottom: 10,
        background: 'transparent',
        userSelect: 'none',
        cursor: 'grab',
      }}
      title={`${label} — click for Quick Access, drag to move`}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { startX: e.screenX, startY: e.screenY, moved: false }
      }}
      onPointerMove={e => {
        if (!drag.current) return
        const dx = e.screenX - drag.current.startX
        const dy = e.screenY - drag.current.startY
        if (!drag.current.moved && Math.hypot(dx, dy) < 4) return
        drag.current.moved = true
        drag.current.startX = e.screenX
        drag.current.startY = e.screenY
        api.movePet?.(dx, dy)
      }}
      onPointerUp={e => {
        if (!drag.current) return
        const moved = drag.current.moved
        drag.current = null
        e.currentTarget.releasePointerCapture(e.pointerId)
        if (!moved) api.openQuick?.()
      }}
      onContextMenu={e => {
        e.preventDefault()
        api.showPetMenu?.()
      }}
    >
      <div style={{ filter: 'drop-shadow(0 8px 16px rgba(0, 0, 0, 0.55))' }}>
        <CompanionSprite key={mood} id={spec.id} mood={mood} size={108} />
      </div>
    </div>
  )
}
