import { useEffect, useRef, useState } from 'react'
import { browserMemory, type BrowserRecord } from '../services/browserMemory'
import { detectedErrors } from '../services/intelligence'
import type { Session } from '../types'

export function useBrowserMemory(enabled:boolean) {
  const [records,setRecords]=useState<BrowserRecord[]>([])
  const [rows,setRows]=useState<Session[]>([])
  const [state,setState]=useState<'loading'|'ready'|'failed'>(()=>enabled?'loading':'ready')
  const views=useRef(new Map<string,Session>())
  const channel=useRef<BroadcastChannel>(undefined)
  const generation=useRef(0)

  function dispose(row:Session) {
    if (row.img) URL.revokeObjectURL(row.img)
    if (row.thumbnail) URL.revokeObjectURL(row.thumbnail)
  }

  async function refresh(notify=false) {
    const current=++generation.current
    try {
      const stored=await browserMemory.list()
      if (current!==generation.current) return
      const next=new Map<string,Session>()
      for (const record of stored) {
        const view=views.current.get(record.revision)??{...record.row,revision:record.revision,
          img:record.screenshot?URL.createObjectURL(record.screenshot):undefined,
          thumbnail:record.thumbnail?URL.createObjectURL(record.thumbnail):undefined,
          errors:detectedErrors(record.row)}
        next.set(record.revision,view)
      }
      for (const [revision,view] of views.current) if (!next.has(revision)) dispose(view)
      views.current=next
      setRecords(stored)
      setRows([...next.values()])
      setState('ready')
      if (notify) channel.current?.postMessage('changed')
    } catch (error) {
      if (current===generation.current) setState('failed')
      throw error
    }
  }

  useEffect(()=>{
    if (!enabled) return
    setState('loading')
    if (typeof BroadcastChannel!=='undefined') {
      channel.current=new BroadcastChannel('engram-workspaces')
      channel.current.onmessage=()=>{void refresh().catch(()=>{})}
    }
    void refresh().catch(()=>{})
    return ()=>{
      generation.current++
      channel.current?.close()
      for (const view of views.current.values()) dispose(view)
      views.current.clear()
    }
  },[enabled])

  return {rows,records,state,refresh}
}
