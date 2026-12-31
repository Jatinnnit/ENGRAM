const { contextBridge, ipcRenderer } = require('electron')

if (process.isMainFrame && location.origin === 'http://127.0.0.1:8765') {
  let pending
  let pendingPicker
  const listeners = new Set()
  const pickerListeners = new Set()
  ipcRenderer.on('quick-open', (_, text) => {
    pending = listeners.size ? undefined : text
    for (const listener of listeners) listener(text)
  })
  ipcRenderer.on('capture-picker-open', (_, payload) => {
    pendingPicker = pickerListeners.size ? undefined : payload
    for (const listener of pickerListeners) listener(payload)
  })
  contextBridge.exposeInMainWorld('engramDesktop', {
    onQuickOpen(listener) {
      listeners.add(listener)
      if (pending !== undefined) {
        const text = pending
        pending = undefined
        listener(text)
      }
      return () => { listeners.delete(listener) }
    },
    onCapturePicker(listener) {
      pickerListeners.add(listener)
      if (pendingPicker !== undefined) {
        const payload = pendingPicker
        pendingPicker = undefined
        listener(payload)
      }
      return () => { pickerListeners.delete(listener) }
    },
    selectCaptureSource: (requestId, sourceId) => ipcRenderer.send('capture-picker-select', requestId, sourceId),
    dismissQuick: () => ipcRenderer.send('dismiss-quick'),
    showDashboard: () => ipcRenderer.send('show-dashboard'),
    openExternal: url => ipcRenderer.invoke('open-external', url),
  })
}
