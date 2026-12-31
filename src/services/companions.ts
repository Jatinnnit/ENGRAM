import { useSyncExternalStore } from 'react'

export type CompanionId =
  | 'none'
  | 'duck-amber'
  | 'duck-mallard'
  | 'duck-white'
  | 'cat-miso'
  | 'cat-tuxedo'
  | 'cat-calico'
  | 'ember-flame'
  | 'ember-spirit'

export type CompanionMood = 'idle' | 'focus' | 'match' | 'ambiguous' | 'resolved'
export type CompanionPlacement = 'sidebar' | 'corner'

export interface CompanionSpec {
  id: Exclude<CompanionId, 'none'>
  label: string
  group: 'Duck' | 'Cat' | 'Ember'
  defaultName: string
  src: string
}

export const COMPANIONS: CompanionSpec[] = [
  { id: 'ember-spirit', label: 'Ember Spirit', group: 'Ember', defaultName: 'Ember', src: './companions/ember-spirit.png' },
  { id: 'ember-flame', label: 'Pixel Flame', group: 'Ember', defaultName: 'Cinder', src: './companions/ember-flame.png' },
  { id: 'cat-miso', label: 'Miso Tabby', group: 'Cat', defaultName: 'Miso', src: './companions/cat-miso.png' },
  { id: 'cat-tuxedo', label: 'Void Tuxedo', group: 'Cat', defaultName: 'Salem', src: './companions/cat-tuxedo.png' },
  { id: 'cat-calico', label: 'Calico Cat', group: 'Cat', defaultName: 'Biscuit', src: './companions/cat-calico.png' },
  { id: 'duck-amber', label: 'Amber Duck', group: 'Duck', defaultName: 'Quack', src: './companions/duck-amber.png' },
  { id: 'duck-mallard', label: 'Mallard Duck', group: 'Duck', defaultName: 'Drake', src: './companions/duck-mallard.png' },
  { id: 'duck-white', label: 'Cozy White Duck', group: 'Duck', defaultName: 'Waddles', src: './companions/duck-white.png' },
]

export const MOOD_FRAME: Record<CompanionMood, number> = {
  idle: 0,
  focus: 1,
  match: 2,
  ambiguous: 3,
  resolved: 4,
}

export const MOOD_LABEL: Record<CompanionMood, string> = {
  idle: 'Idle',
  focus: 'Focus',
  match: 'Match found',
  ambiguous: 'Unclear match',
  resolved: 'Saved',
}

export function findCompanion(id: CompanionId) {
  return id === 'none' ? undefined : COMPANIONS.find(c => c.id === id)
}

interface CompanionSignal {
  mood: CompanionMood
  hint: string
  seq: number
}

let current: CompanionSignal = { mood: 'idle', hint: '', seq: 0 }
let clearTimer: number | undefined
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function signalCompanion(mood: CompanionMood, hint = '', durationMs = 0) {
  window.clearTimeout(clearTimer)
  clearTimer = undefined
  if (current.mood === mood && current.hint === hint && !durationMs) return
  current = { mood, hint, seq: current.seq + 1 }
  window.engramDesktop?.sendPetMood?.(mood)
  emit()
  if (durationMs > 0) {
    clearTimer = window.setTimeout(() => {
      current = { mood: 'idle', hint: '', seq: current.seq + 1 }
      window.engramDesktop?.sendPetMood?.('idle')
      emit()
    }, durationMs)
  }
}

export function clearCompanionSignal() {
  if (current.mood === 'idle' && !current.hint) return
  window.clearTimeout(clearTimer)
  clearTimer = undefined
  current = { mood: 'idle', hint: '', seq: current.seq + 1 }
  window.engramDesktop?.sendPetMood?.('idle')
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useCompanionSignal() {
  return useSyncExternalStore(subscribe, () => current)
}
