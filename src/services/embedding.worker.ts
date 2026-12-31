import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers'
import { model, modelCache, hasCachedWeights } from './browserAssets'

type Request = {id:number,base:string,texts?:string[]}
let extractor:FeatureExtractionPipeline|undefined
let queue=Promise.resolve()

async function process(request:Request) {
  const {id,base,texts}=request
  try {
    if (!extractor) {
      env.allowLocalModels=false
      env.useBrowserCache=false
      const wasm=env.backends.onnx.wasm!
      wasm.numThreads=1
      wasm.proxy=false
      wasm.wasmPaths={mjs:base+'ort-wasm-simd-threaded.mjs',wasm:base+'ort-wasm-simd-threaded.wasm'}
      let weightsCached=false
      try {
        const cache=await caches.open(modelCache)
        env.customCache=cache
        env.useCustomCache=true
        weightsCached=await hasCachedWeights()
      } catch {
        env.useCustomCache=false
      }
      postMessage({id,state:weightsCached?'loading':'downloading'})
      extractor=await pipeline('feature-extraction',model.repository,{
        device:'wasm',dtype:'q8',revision:model.revision,
        progress_callback:event=>{
          if (!weightsCached && event.status==='progress' && event.file==='onnx/model_quantized.onnx') {
            postMessage({id,state:'downloading',loaded:event.loaded})
          }
          if (event.status==='done' && event.file==='onnx/model_quantized.onnx') postMessage({id,state:'loading'})
        }
      })
    }
    const vectors:Float32Array[]=[]
    const start=performance.now()
    if (texts) {
      for (let start=0;start<texts.length;start+=8) {
        const result=await extractor(texts.slice(start,start+8),{pooling:'mean',normalize:true})
        if (result.dims[1]!==model.dimensions) throw Error('Unexpected MiniLM dimensions.')
        const data=result.data as Float32Array
        for (let offset=0;offset<data.length;offset+=model.dimensions) vectors.push(data.slice(offset,offset+model.dimensions))
      }
    }
    postMessage({id,vectors,embeddingMs:texts?performance.now()-start:undefined},{transfer:vectors.map(vector=>vector.buffer)})
  } catch {
    postMessage({id,error:'Browser semantic processing failed. Try again or use keyword search.'})
  }
}

self.addEventListener('message',(event:MessageEvent<Request>)=>{
  queue=queue.then(()=>process(event.data))
})
