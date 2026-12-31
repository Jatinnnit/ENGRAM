import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import './select.css'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
  icon?: ReactNode
  dividerAfter?: boolean
}

interface SelectProps {
  options: SelectOption[]
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  name?: string
  ariaLabel?: string
  placeholder?: string
  emptyLabel?: string
  fullWidth?: boolean
  align?: 'start' | 'end'
  className?: string
}

export function Select({
  options,
  value,
  defaultValue,
  onChange,
  name,
  ariaLabel,
  placeholder = 'Select…',
  emptyLabel,
  fullWidth = false,
  align = 'start',
  className = '',
}: SelectProps) {
  const controlled = value !== undefined
  const [inner, setInner] = useState(defaultValue ?? options.find(o => !o.disabled)?.value ?? '')
  const current = controlled ? value : inner
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const hiddenRef = useRef<HTMLInputElement>(null)
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([])

  const selected = options.find(o => o.value === current)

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

  function choose(next: string) {
    if (!controlled) setInner(next)
    if (hiddenRef.current) {
      hiddenRef.current.value = next
      hiddenRef.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
    onChange?.(next)
    setOpen(false)
  }

  function moveFocus(direction: 1 | -1) {
    const enabled = options
      .map((opt, idx) => ({ opt, idx }))
      .filter(({ opt }) => !opt.disabled)
    if (!enabled.length) return
    const activeIndex = enabled.findIndex(({ idx }) => optionRefs.current[idx] === document.activeElement)
    const nextPos = activeIndex < 0
      ? (direction === 1 ? 0 : enabled.length - 1)
      : (activeIndex + direction + enabled.length) % enabled.length
    optionRefs.current[enabled[nextPos].idx]?.focus()
  }

  return <div
    ref={rootRef}
    className={`ui-select${fullWidth ? ' full' : ''}${className ? ' ' + className : ''}`}
    onKeyDown={e => {
      if (!open) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          setOpen(true)
        }
        return
      }
      if (e.key === 'ArrowDown') { e.preventDefault(); moveFocus(1) }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveFocus(-1) }
    }}
  >
    {name && <input ref={hiddenRef} type="hidden" name={name} value={current} readOnly />}
    <button
      type="button"
      className="ui-select-trigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={ariaLabel}
      onClick={() => setOpen(v => !v)}
    >
      <span className="ui-select-value">
        {selected?.icon && <span className="ui-select-icon">{selected.icon}</span>}
        <span className="ui-select-text">{selected ? selected.label : placeholder}</span>
      </span>
      <ChevronDown size={15} className={open ? 'ui-select-chevron open' : 'ui-select-chevron'} />
    </button>

    {open && <div className={`ui-select-menu${align === 'end' ? ' align-end' : ''}`} role="listbox" aria-label={ariaLabel}>
      {options.map((opt, idx) => {
        const active = opt.value === current
        return <div key={opt.value + ':' + idx}>
          <button
            ref={el => { optionRefs.current[idx] = el }}
            type="button"
            role="option"
            disabled={opt.disabled}
            aria-selected={active}
            className="ui-select-option"
            onClick={() => choose(opt.value)}
          >
            {opt.icon && <span className="ui-select-icon">{opt.icon}</span>}
            <span className="ui-select-option-text">{opt.label}</span>
            {active && <Check size={14} className="ui-select-check" />}
          </button>
          {opt.dividerAfter && <div className="ui-select-divider" />}
        </div>
      })}
      {emptyLabel && <p className="ui-select-empty">{emptyLabel}</p>}
    </div>}
  </div>
}
