const { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut,
  ipcMain, Menu, nativeImage, screen, session, shell, Tray } = require('electron')
const path = require('node:path')
const origin = 'http://127.0.0.1:8765'
let dashboard, quick, tray, quitting = false

function trusted(url) {
  return typeof url === 'string' && url.startsWith(origin + '/') && URL.canParse(url)
}

async function external(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false
  try {
    await shell.openExternal(new URL(url).href)
    return true
  } catch {
    return false
  }
}

// Draw ENGRAM's stacked orange chevrons as a native BGRA tray bitmap.
function icon() {
  const pixels = Buffer.alloc(32 * 32 * 4)
  for (let x = 2; x < 30; x++) {
    const dy = Math.round(Math.abs(x - 15.5) * .55)
    for (const y of [1 + dy, 16 - dy, 22 - dy, 28 - dy]) {
      for (let i = 0; i < 4; i++) pixels.writeUInt32LE(0xffff7038, ((y+i)*32+x)*4)
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: 32, height: 32 })
}

function createWindow(popup) {
  const win = new BrowserWindow({
    show: false, title: 'ENGRAM', icon: icon(), backgroundColor: '#181818',
    ...(popup ? { width: 640, height: 480, frame: false, alwaysOnTop: true, skipTaskbar: true }
      : { width: 1200, height: 820 }),
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  win.removeMenu()
  win.on('close', event => {
    if (!quitting) {
      event.preventDefault()
      win.hide()
    }
  })
  const contents = win.webContents
  contents.setWindowOpenHandler(({url}) => {
    void external(url)
    return { action: 'deny' }
  })
  contents.on('will-frame-navigate', event => {
    if (!event.isMainFrame || !trusted(event.url)) {
      event.preventDefault()
      if (event.isMainFrame) void external(event.url)
    }
  })
  contents.on('will-redirect', event => {
    if (!event.isMainFrame || !trusted(event.url)) event.preventDefault()
  })
  if (popup) contents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      win.hide()
    }
  })
  win.loadURL(origin + (popup ? '/#/quick' : '/')).catch(error => {
    if (quitting || error.code === 'ERR_ABORTED') return
    dialog.showErrorBox('ENGRAM could not start', 'Check that the local server is running at ' + origin)
    app.quit()
  })
  return win
}

function showDashboard() {
  quick?.hide()
  if (dashboard.isMinimized()) dashboard.restore()
  dashboard.show()
  dashboard.focus()
}

function toggleDashboard() {
  if (dashboard.isVisible() && !dashboard.isMinimized()) dashboard.hide()
  else showDashboard()
}

function openQuick(fromClipboard = false) {
  if (!quick) quick = createWindow(true)
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const width = Math.min(area.width, 640), height = Math.min(area.height, 480)
  quick.setBounds({ width, height, x: area.x + Math.floor((area.width-width)/2),
    y: area.y + Math.floor((area.height-height)/3) })
  quick.show()
  quick.focus()
  const contents = quick.webContents
  const text = fromClipboard ? clipboard.readText().slice(0, 16000) : ''
  const send = () => {
    if (trusted(contents.getURL())) contents.send('quick-open', text)
  }
  if (contents.isLoadingMainFrame()) contents.once('did-finish-load', send)
  else send()
}

// Keep the native prompt usable with many open windows. Cancel is always the default.
async function chooseSource(request) {
  if (!request.userGesture || !request.videoRequested || !trusted(request.frame?.url)) return
  const owner = [dashboard, quick].find(win => win?.webContents.mainFrame === request.frame)
  if (!owner?.isFocused()) return
  const sources = await desktopCapturer.getSources({ types: ['screen','window'], thumbnailSize: {width:0,height:0} })
  for (let start = 0; start < sources.length; start += 4) {
    const page = sources.slice(start, start + 4)
    const buttons = ['Cancel', ...page.map(source => source.name.slice(0, 65))]
    if (start + 4 < sources.length) buttons.push('More windows…')
    const {response} = await dialog.showMessageBox(owner, {
      title: 'ENGRAM', message: 'Choose a screen or window to share with ENGRAM',
      buttons, defaultId: 0, cancelId: 0,
    })
    if (!response || !owner.isVisible() || owner.webContents.mainFrame !== request.frame) return
    if (response <= page.length) return page[response - 1]
  }
}

function start() {
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    chooseSource(request).then(source => callback(source ? {video: source} : {}), () => callback({}))
  })
  dashboard = createWindow(false)
  dashboard.once('ready-to-show', showDashboard)
  const allowed = event => [dashboard, quick].some(win => win && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && trusted(event.senderFrame?.url))
  ipcMain.on('dismiss-quick', event => {
    if (allowed(event) && event.sender === quick?.webContents) quick.hide()
  })
  ipcMain.on('show-dashboard', event => { if (allowed(event)) showDashboard() })
  ipcMain.handle('open-external', (event, url) => allowed(event) && external(url))

  tray = new Tray(icon())
  tray.setToolTip('ENGRAM')
  tray.on('click', toggleDashboard)
  const actions = [
    ['Quick capture', 'Ctrl+Shift+E', () => openQuick()],
    ['Debug clipboard error', 'Ctrl+Shift+D', () => openQuick(true)],
  ].map(([title, shortcut, click]) => {
    let registered = false
    try { registered = globalShortcut.register(shortcut, click) } catch {}
    return {label: title + ' (' + shortcut + (registered ? ')' : ' unavailable)'), click}
  })
  tray.setContextMenu(Menu.buildFromTemplate([
    {label: 'Show / hide dashboard', click: toggleDashboard}, ...actions,
    {type: 'separator'}, {label: 'Quit ENGRAM', click: () => app.quit()},
  ]))
  app.on('activate', showDashboard)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (dashboard) showDashboard() })
  app.on('before-quit', () => { quitting = true })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    tray?.destroy()
  })
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('ENGRAM could not start', error.message)
    app.quit()
  })
}
