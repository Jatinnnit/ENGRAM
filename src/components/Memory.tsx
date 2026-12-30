import { ArrowUpRight, BookOpen, Box, Code2, Database, Globe, LayoutGrid, Terminal, Trash2, type LucideIcon } from 'lucide-react'
import type { Library, Session } from '../types'
import { count, domains, stamp, terms } from '../utils/memory'

const sites: Record<string, [LucideIcon,string]> = {
  'developer.mozilla.org': [Terminal,'#b79aff'],
  'react.dev': [Code2,'#65c9fa'],
  'scikit-learn.org': [Box,'#f5b56f'],
  'www.postgresql.org': [Database,'#70dfb9'],
  'vite.dev': [BookOpen,'#e7b0ec']
}
export function Site({host,large=false}:{host:string,large?:boolean}) {
  const [Icon,color] = Object.hasOwn(sites,host) ? sites[host] : [Globe,'#a1a1aa']
  return <span title={host} className={large?'site large':'site'} style={{color,background:color+'19'}}><Icon size={large?20:14}/></span>
}

export function Resources({row}:{row:Session}) {
  return <div className="flex items-center gap-2 text-xs muted">
    <div className="flex gap-1">{domains([row]).slice(0,3).map(host=><Site key={host} host={host}/>)}</div>
    <span className="truncate">{domains([row]).join(' · ')}</span>
    <span className="whitespace-nowrap">· {count(row.urls.length,'resource')}</span>
  </div>
}

export function Highlight({value,query}:{value:string,query:string}) {
  const words = terms(query)
  if (!words.length) return value
  const lower = value.toLowerCase()
  const parts = []
  let cursor = 0
  while (cursor < value.length) {
    let start = value.length, length = 0
    for (const word of words) {
      const index = lower.indexOf(word,cursor)
      if (index >= 0 && index < start) {
        start = index
        length = word.length
      }
    }
    parts.push(value.slice(cursor,start))
    if (!length) break
    parts.push(<mark key={start}>{value.slice(start,start+length)}</mark>)
    cursor = start+length
  }
  return <>{parts}</>
}

export function Card({row,library,query=''}:{row:Session,library:Library,query?:string}) {
  const host = domains([row])[0]
  return <article className="card">
    {row.img && <img className="preview" src={row.img} alt="Saved snapshot"/>}
    <div className="flex items-center gap-3">
      <Site host={host} large/>
      <span className="muted text-xs">{stamp(row.time)}</span>
      {!library.sample && <button className="icon ml-auto" aria-label="Delete workspace" onClick={()=>library.remove(row)}><Trash2 size={16}/></button>}
      <ArrowUpRight className={library.sample?'ml-auto muted':'muted'} size={17}/>
    </div>
    <div className="card-copy">
      <h2><button className="card-link" onClick={()=>library.review(row)}><Highlight value={row.title} query={query}/></button></h2>
      <p className="line-clamp-2"><Highlight value={row.note || row.next || ''} query={query}/></p>
    </div>
    <Resources row={row}/>
  </article>
}

export function Empty({children}:{children:React.ReactNode}) {
  return <div className="empty"><LayoutGrid size={30}/>{children}</div>
}
