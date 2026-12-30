import type { Session } from '../types'

export const domain = (url: string) => new URL(url).hostname
export const domains = (rows: Session[]) => [...new Set(rows.flatMap(r => r.urls.map(domain)))]
export const day = (time: number) => {
  const d = new Date(time)
  return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(v => String(v).padStart(2,'0')).join('-')
}
export const clock = (time: number) => new Date(time).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit'})
export const stamp = (time: number) => {
  const date = new Date(time)
  const label = day(time) === day(Date.now()) ? 'Today' : date.toLocaleDateString('en-US',{month:'short', day:'numeric',year:date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'})
  return label + ' · ' + clock(time)
}
export const terms = (query: string) => query.toLowerCase().trim().split(/\s+/).filter(Boolean)
export function matches(r: Session, query: string) {
  const haystack = [r.title, r.note, r.next, r.ocr, ...r.urls, ...r.tags??[]].join(' ').toLowerCase()
  return terms(query).every(w => haystack.includes(w))
}
export const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
