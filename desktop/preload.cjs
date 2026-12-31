const { contextBridge, ipcRenderer } = require('electron')

if (process.isMainFrame && location.origin === 'http://127.0.0.1:8765') {
  let pending
  const listeners = new Set()
  ipcRenderer.on('quick-open', (_, text) => {
    pending = listeners.size ? undefined : text
    for (const listener of listeners) listener(text)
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
    dismissQuick: () => ipcRenderer.send('dismiss-quick'),
    showDashboard: () => ipcRenderer.send('show-dashboard'),
    openExternal: url => ipcRenderer.invoke('open-external', url),
  })
}
