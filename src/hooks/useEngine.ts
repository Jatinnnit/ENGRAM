import { useEffect, useState } from 'react'
import { engine, localDev, type Health } from '../services/engine'
import type { Session } from '../types'

export function useEngine() {
  const [health,setHealth] = useState<Health>()
  const [remote,setRemote] = useState<{rows:Session[],demo:Session[]}>()
  const [checking,setChecking] = useState(localDev)
  useEffect(()=>{
    if (!localDev) return
    let stopped = false
    let timer:ReturnType<typeof setTimeout>
    let previous = ''
    async function poll() {
      try {
        const status = await engine.health()
        const key = JSON.stringify(status)
        if (previous!==key) {
          const books = await engine.list()
          if (stopped) return
          setRemote(books)
          previous = key
        }
        if (!stopped) setHealth(status)
      } catch {
        previous = ''
        if (!stopped) {
          setRemote(undefined)
          setHealth(undefined)
        }
      } finally {
        if (!stopped) {
          setChecking(false)
          timer = setTimeout(poll,previous.includes('ready')?15000:2500)
        }
      }
    }
    const refresh=()=>{void engine.list().then(books=>{if(!stopped)setRemote(books)}).catch(()=>{})}
    window.addEventListener('focus',refresh)
    poll()
    return ()=>{stopped=true;clearTimeout(timer);window.removeEventListener('focus',refresh)}
  },[])
  function update(rows:Session[]) {
    setRemote(current=>current && {...current,rows})
  }
  return {health,remote,checking,update}
}
