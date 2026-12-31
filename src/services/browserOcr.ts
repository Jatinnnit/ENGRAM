import { assets, ocrCache } from './browserAssets'

export async function recognize(image:string, signal:AbortSignal, progress:(message:string)=>void) {
  const {createWorker}=await import('tesseract.js')
  signal.throwIfAborted()
  const base=assets()
  let rejectFailure:(error:Error)=>void
  const failed=new Promise<never>((_,reject)=>{rejectFailure=reject})
  const started=createWorker('eng',1,{
    workerPath:base+'ocr-worker.min.js',workerBlobURL:false,
    corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,
    cachePath:ocrCache,
    logger:event=>progress(event.status+' · '+Math.round(event.progress*100)+'%'),
    errorHandler:()=>rejectFailure(Error('Browser OCR could not load or read this image.'))
  })
  const terminate=()=>{void started.then(worker=>worker.terminate()).catch(()=>{})}
  const abort=()=>{rejectFailure(signal.reason);terminate()}
  signal.addEventListener('abort',abort,{once:true})
  const timeout=setTimeout(()=>rejectFailure(Error('Browser OCR timed out.')),90000)
  try {
    return await Promise.race([failed,started.then(async worker=>{
      const result=await worker.recognize(image)
      return result.data.text.trim().slice(0,50000)
    })])
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort',abort)
    terminate()
  }
}
