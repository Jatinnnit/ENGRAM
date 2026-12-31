import type { Preferences, Session } from '../types'
import { COMPANIONS, type CompanionId } from './companions'

const validCompanions = new Set<string>(['none', ...COMPANIONS.map(c => c.id)])

export function valid(url: string) {
  try {
    const u = new URL(url)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password
  } catch {
    return false
  }
}

export function parse(raw: string): Session[] {
  const rows = JSON.parse(raw)
  if (!Array.isArray(rows)) throw Error('Expected a list of workspaces.')
  return rows.map(r => {
    if (!r || typeof r.title !== 'string' || typeof r.note !== 'string' ||
        (r.next !== undefined && typeof r.next !== 'string') ||
        !Array.isArray(r.urls) || (!r.urls.length && !r.img) ||
        (r.ocr !== undefined && (typeof r.ocr !== 'string' || (r.ocr && !r.img))) ||
        (r.tags !== undefined && (!Array.isArray(r.tags) || !r.tags.every((tag:unknown)=>typeof tag==='string'))) ||
        !r.urls.every((url: unknown) => typeof url === 'string' && valid(url)) ||
        !Number.isFinite(r.time) || !Number.isFinite(new Date(r.time).getTime()) ||
        (r.img != null && r.img !== '' && (typeof r.img !== 'string' || r.img.length>11184835 || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(r.img)))) {
      throw Error('Invalid workspace')
    }
    const {title, note, next, time, ocr, tags} = r
    return {title, note, next, time, ocr, tags, urls: [...new Set<string>(r.urls)], img: r.img || ''}
  }).sort((a,b) => b.time - a.time)
}

const prefKey = 'engram.preferences'
const guideKey = 'engram.guideDismissed'
export const storage = {
  read() {
    try {
      const raw = localStorage.getItem('engram')
      return {rows: parse(raw ?? '[]'), raw, blocked: false}
    } catch {
      return {rows: [], raw: null, blocked: true}
    }
  },
  save(rows: Session[], previous: string | null) {
    if (localStorage.getItem('engram') !== previous) throw Error('Library changed. Reload before saving.')
    const raw = JSON.stringify(rows)
    localStorage.setItem('engram', raw)
    return raw
  },
  clear() {
    localStorage.removeItem('engram')
    localStorage.removeItem(prefKey)
    localStorage.removeItem(guideKey)
  },
  preferences(): Preferences {
    try {
      const p = JSON.parse(localStorage.getItem(prefKey) ?? '{}')
      const companion = (typeof p.companion === 'string' && validCompanions.has(p.companion)
        ? p.companion
        : 'ember-spirit') as CompanionId
      return {
        name: typeof p.name === 'string' ? p.name : '',
        view: p.view === 'list' ? 'list' : 'grid',
        reduced: p.reduced === true,
        companion,
        companionName: typeof p.companionName === 'string' ? p.companionName : '',
        companionPlacement: p.companionPlacement === 'corner' ? 'corner' : 'sidebar',
        companionTips: p.companionTips !== false,
        companionDesktop: p.companionDesktop !== false,
      }
    } catch {
      return {name: '', view: 'grid', reduced: false, companion: 'ember-spirit', companionName: '', companionPlacement: 'sidebar', companionTips: true, companionDesktop: true}
    }
  },
  setPreferences(p: Preferences) {
    localStorage.setItem(prefKey, JSON.stringify(p))
  },
  guideDismissed() {
    try { return localStorage.getItem(guideKey)==='1' } catch { return false }
  },
  dismissGuide() {
    try { localStorage.setItem(guideKey,'1') } catch { /* Dismiss for the current visit. */ }
  },
  bytes() {
    try {
      return 2 * ['engram', prefKey].reduce((n,k) => {
        const value = localStorage.getItem(k)
        return n + (value ? k.length + value.length : 0)
      }, 0)
    } catch {
      return null
    }
  }
}
