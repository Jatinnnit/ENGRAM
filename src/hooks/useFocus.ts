import { useEffect, useRef, useState } from 'react'
import { focusApi, type Config } from '../services/focus'
import type { FocusSession } from '../types'

type Run = {
  controller: AbortController
  stream?: MediaStream
  session?: FocusSession
  timer?: number
  paused: boolean
  pending: boolean
}

export function useFocus(connected:boolean, available:boolean, review:(id:string)=>void) {
  const [sessions,setSessions] = useState<FocusSession[]>([])
  const [active,setActive] = useState<FocusSession>()
  const [paused,setPaused] = useState(false)
  const [starting,setStarting] = useState(false)
  const [clock,setClock] = useState(0)
  const [error,setError] = useState('')
  const run = useRef<Run | undefined>(undefined)
  function update(session:FocusSession) {
    setSessions(list=>[session,...list.filter(s=>s.id!==session.id)])
  }
  useEffect(()=>{
    let cancelled = false
    if (connected) focusApi.list().then(rows=>{if(!cancelled) setSessions(rows)}).catch(()=>{if(!cancelled) setError('Could not load focus sessions.')})
    else {
      setSessions([])
      if (run.current) finish(false,'Engine disconnected. Capture stopped.')
    }
    return ()=>{cancelled=true}
  },[connected])

  function release(current:Run) {
    run.current=undefined
    current.controller.abort()
    clearInterval(current.timer)
    current.stream?.getTracks().forEach(t=>t.stop())
    setActive(undefined)
    setPaused(false)
    setStarting(false)
  }
  useEffect(()=>{
    function close() {
      const current = run.current
      if (!current) return
      release(current)
      if (current.session) void focusApi.stop(current.session.id).catch(()=>{})
    }
    window.addEventListener('pagehide',close)
    return ()=>{window.removeEventListener('pagehide',close);close()}
  },[])

  async function finish(discard=false,message='') {
    const current = run.current
    if (!current) return
    if (discard && !confirm('Discard this session and all its captures?')) return
    release(current)
    setError(message)
    if (!current.session) return
    const id = current.session.id
    try {
      if (discard) setSessions(await focusApi.remove(id))
      else {
        update(await focusApi.stop(id))
        review(id)
      }
    } catch {
      setError('Capture stopped. Reconnect to review or discard the session.')
    }
  }
  function pause(value:boolean) {
    const current=run.current
    if (!current) return
    current.paused=value
    setPaused(value)
  }
  async function start(config:Config) {
    if (!available || run.current) return
    const current:Run = {controller:new AbortController(), paused:false, pending:false}
    run.current=current
    setStarting(true)
    setError('')
    const {signal}=current.controller
    try {
      const stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'browser'},audio:false})
      if (signal.aborted) {
        stream.getTracks().forEach(t=>t.stop())
        return
      }
      current.stream=stream
      const track=stream.getVideoTracks()[0]
      track.onended=()=>{if (run.current===current) finish()}
      const video=document.createElement('video')
      video.muted=true
      video.srcObject=stream
      signal.addEventListener('abort',()=>{video.srcObject=null})
      await video.play()
      if (track.readyState==='ended') throw Error('Screen sharing ended.')
      signal.throwIfAborted()
      const session=await focusApi.start(config)
      if (signal.aborted) {
        await focusApi.stop(session.id)
        return
      }
      current.session=session
      setStarting(false)
      setActive(session)
      setClock(session.start)
      const canvas=document.createElement('canvas')
      const context=canvas.getContext('2d')!
      let due=session.start
      async function tick() {
        const time=Date.now()
        setClock(time)
        if (time>=session.start+config.duration*60000) return finish()
        if (current.paused || current.pending || time<due) return
        due=time+config.interval*1000
        current.pending=true
        try {
          const scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight))
          canvas.width=Math.max(1,Math.round(video.videoWidth*scale))
          canvas.height=Math.max(1,Math.round(video.videoHeight*scale))
          context.drawImage(video,0,0,canvas.width,canvas.height)
          const result=await focusApi.frame(session.id,canvas.toDataURL('image/jpeg',.86),signal)
          if (!signal.aborted) setActive(result)
        } catch (e) {
          if (!signal.aborted) finish(false,'Capture stopped. '+String(e))
        } finally {
          current.pending=false
        }
      }
      current.timer=window.setInterval(tick,500)
      await tick()
    } catch (e) {
      if (!signal.aborted) finish(false,current.stream?String(e):'Screen sharing cancelled or unavailable.')
    }
  }
  return {sessions,setSessions,update,active,clock,starting,paused,error,start,finish,pause}
}
