import { useEffect, useState } from 'react'
import { diagnosticDigest } from '../services/fingerprint'

export function useDiagnostic(text:string) {
  const [result,setResult]=useState<{text:string,hash:string}>()
  useEffect(()=>{
    let active=true
    if(text.trim()) void diagnosticDigest(text).then(hash=>{
      if(active && hash) setResult({text,hash})
    }).catch(()=>{})
    return ()=>{active=false}
  },[text])
  return result?.text===text?result.hash:undefined
}
