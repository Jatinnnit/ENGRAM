export const extension = !!globalThis.chrome?.tabs?.query

export async function capture(signal: AbortSignal) {
  const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
  const stop = () => stream.getTracks().forEach(track=>track.stop())
  const video = document.createElement('video')
  const timeout = setTimeout(stop, 10000)
  signal.addEventListener('abort',stop)
  try {
    signal.throwIfAborted()
    video.srcObject = stream
    await video.play()
    signal.throwIfAborted()
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(video.videoWidth,1280)
    canvas.height = video.videoHeight*canvas.width/video.videoWidth
    canvas.getContext('2d')!.drawImage(video,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/jpeg',.75)
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort',stop)
    stop()
    video.srcObject = null
  }
}

export async function resume(urls:string[]) {
  if(window.engramDesktop){
    const results=await Promise.all(urls.map(url=>window.engramDesktop!.openExternal(url)))
    return results.every(Boolean)?'Selected links opened.':'Some links could not be opened.'
  }
  if (extension) {
    await Promise.all(urls.map(url=>chrome.tabs.create({url,active:false})))
    return 'Selected tabs opened.'
  }
  let blocked = 0
  for (const url of urls) {
    const tab = window.open('','_blank')
    if (!tab) {
      blocked++
      continue
    }
    tab.opener = null
    tab.location.replace(url)
  }
  return blocked ? 'Your browser blocked some tabs. Open the links individually below.' : 'Selected tabs opened.'
}
