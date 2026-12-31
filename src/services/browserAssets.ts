export const model = {
  repository:'Xenova/all-MiniLM-L6-v2',
  revision:'751bff37182d3f1213fa05d7196b954e230abad9',
  bytes:22972370,
  dimensions:384,
  key:'Xenova/all-MiniLM-L6-v2@751bff37182d3f1213fa05d7196b954e230abad9:q8:chunks-v1'
}

export const modelCache = 'engram-minilm-v1'
export const ocrCache = 'engram-ocr-v1'
export const weightUrl='https://huggingface.co/'+model.repository+'/resolve/'+model.revision+'/onnx/model_quantized.onnx'

export async function hasCachedWeights() {
  return typeof caches!=='undefined' && !!await caches.match(weightUrl,{cacheName:modelCache})
}

export function assets() {
  return new URL('./intelligence/',document.baseURI).href
}
