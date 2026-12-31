import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Bookmark, ClipboardList, Play, Settings2 } from 'lucide-react'
import {
  findCompanion,
  MOOD_FRAME,
  MOOD_LABEL,
  useCompanionSignal,
  type CompanionId,
  type CompanionMood,
  type CompanionPlacement,
} from '../services/companions'
import type { Session } from '../types'
import './companion.css'

export function CompanionSprite({
  id,
  mood,
  size = 44,
  className = '',
}: {
  id: Exclude<CompanionId, 'none'>
  mood: CompanionMood
  size?: number
  className?: string
}) {
  const spec = findCompanion(id)
  if (!spec) return null
  const frame = MOOD_FRAME[mood]
  return (
    <span
      className={`companion-sprite mood-${mood}${className ? ' ' + className : ''}`}
      style={{
        width: size,
        height: size,
        backgroundImage: `url(${spec.src})`,
        backgroundPositionX: `${frame * 25}%`,
      }}
      aria-hidden="true"
    />
  )
}

export function Companion({
  id,
  customName,
  placement,
  showTips,
  focusLabel,
  latest,
  onResume,
  onSave,
  onCheckClipboard,
  onCustomize,
}: {
  id: CompanionId
  customName?: string
  placement: CompanionPlacement
  showTips: boolean
  focusLabel?: string
  latest?: Session
  onResume: (row: Session) => void
  onSave: () => void
  onCheckClipboard: () => void
  onCustomize: () => void
}) {
  const spec = findCompanion(id)
  const signal = useCompanionSignal()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [dismissedSeq, setDismissedSeq] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  if (!spec) return null

  const mood: CompanionMood = signal.mood !== 'idle' ? signal.mood : focusLabel ? 'focus' : 'idle'
  const displayName = (customName ?? '').trim() || spec.defaultName
  const statusLine = signal.hint || focusLabel || (latest ? `Ready: ${latest.title}` : 'Ctrl+K to search memories')
  const showWhisper = showTips && !open && placement === 'corner' && signal.hint && dismissedSeq !== signal.seq

  const popover = open && (
    <div className={`companion-popover place-${placement}`} role="dialog" aria-label={`${displayName} quick actions`}>
      <div className="companion-pop-head">
        <CompanionSprite id={spec.id} mood={mood} size={36} />
        <div className="companion-pop-meta">
          <strong>{displayName}</strong>
          <span className={`companion-state state-${mood}`}>{MOOD_LABEL[mood]}</span>
        </div>
      </div>
      <p className="companion-pop-hint">{statusLine}</p>
      <div className="companion-pop-actions">
        <button type="button" onClick={() => { setOpen(false); onCheckClipboard() }}>
          <ClipboardList size={14} />
          <span>Check clipboard error</span>
          {window.engramDesktop && <kbd>Ctrl+Shift+D</kbd>}
        </button>
        {latest && (
          <button type="button" onClick={() => { setOpen(false); onResume(latest) }}>
            <Play size={14} />
            <span>Resume last workspace</span>
          </button>
        )}
        <button type="button" onClick={() => { setOpen(false); onSave() }}>
          <Bookmark size={14} />
          <span>Save workspace</span>
        </button>
        <button type="button" onClick={() => { setOpen(false); onCustomize() }}>
          <Settings2 size={14} />
          <span>Customize companion</span>
        </button>
      </div>
    </div>
  )

  if (placement === 'corner') {
    return (
      <div className="companion-corner" ref={rootRef}>
        {popover}
        {showWhisper && (
          <button
            type="button"
            className="companion-whisper"
            onClick={() => { setDismissedSeq(signal.seq); setOpen(true) }}
          >
            {signal.hint}
          </button>
        )}
        <button
          type="button"
          className={`companion-fab mood-ring-${mood}`}
          aria-expanded={open}
          aria-label={`${displayName} · ${MOOD_LABEL[mood]}. Open quick actions`}
          title={`${displayName} · ${statusLine}`}
          onClick={() => { setDismissedSeq(signal.seq); setOpen(v => !v) }}
        >
          <CompanionSprite key={mood + ':' + signal.seq} id={spec.id} mood={mood} size={46} />
        </button>
      </div>
    )
  }

  return (
    <div className="companion-dock" ref={rootRef}>
      {popover}
      <button
        type="button"
        className={`companion-dock-btn mood-ring-${mood}`}
        aria-expanded={open}
        aria-label={`${displayName} · ${MOOD_LABEL[mood]}. Open quick actions`}
        title={`${displayName} · ${statusLine}`}
        onClick={() => setOpen(v => !v)}
      >
        <CompanionSprite key={mood + ':' + signal.seq} id={spec.id} mood={mood} size={36} />
        <span className="companion-dock-copy">
          <strong>{displayName}</strong>
          <small>{showTips ? statusLine : MOOD_LABEL[mood]}</small>
        </span>
      </button>
    </div>
  )
}
