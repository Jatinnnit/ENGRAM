const { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut,
  ipcMain, Menu, nativeImage, screen, session, shell, Tray } = require('electron')
const { execFile } = require('node:child_process')
const path = require('node:path')
const crypto = require('node:crypto')
const origin = 'http://127.0.0.1:8765'
let dashboard, quick, pet, tray, pendingPick = null, petDrag = null, quitting = false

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
    show: false, title: 'ENGRAM', icon: icon(), backgroundColor: '#141414',
    ...(popup ? { width: 640, height: 480, frame: false, alwaysOnTop: true, skipTaskbar: true }
      : {
          width: 1240, height: 840, minWidth: 760, minHeight: 540,
          ...(process.platform === 'win32'
            ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#141414', symbolColor: '#A6A5A1', height: 67 } }
            : {}),
        }),
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  win.removeMenu()
  win.on('close', event => {
    cancelPick(win)
    if (!quitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.on('hide', () => cancelPick(win))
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
      if (pendingPick?.owner === win) return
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

function cancelPick(owner) {
  if (!pendingPick || (owner && pendingPick.owner !== owner)) return
  const pick = pendingPick
  pendingPick = null
  pick.resolve(undefined)
}

function resolveWindowApps(hwnds) {
  if (process.platform !== 'win32' || !hwnds.length) return Promise.resolve({})
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class EngramWin { [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid); }'
$map = @{}
foreach ($raw in ($env:ENGRAM_HWNDS -split ',')) {
  $h = 0L
  if (-not [long]::TryParse($raw, [ref]$h) -or $h -eq 0) { continue }
  $procId = [uint32]0
  [void][EngramWin]::GetWindowThreadProcessId([IntPtr]$h, [ref]$procId)
  if ($procId -eq 0) { continue }
  $p = Get-Process -Id $procId
  if (-not $p) { continue }
  $name = $p.ProcessName
  try {
    $info = $p.MainModule.FileVersionInfo
    if ($info.FileDescription) { $name = $info.FileDescription }
    elseif ($info.ProductName) { $name = $info.ProductName }
  } catch {}
  $map[$raw] = [string]$name
}
$map | ConvertTo-Json -Compress
`
  return new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, ENGRAM_HWNDS: hwnds.join(',') },
      timeout: 4000, windowsHide: true, maxBuffer: 1024 * 1024,
    }, (error, stdout) => {
      if (error || !stdout.trim()) return resolve({})
      try { resolve(JSON.parse(stdout.trim()) || {}) } catch { resolve({}) }
    })
  })
}

function cleanAppName(raw, title) {
  const name = String(raw || '').trim()
    .replace(/\.Root$/i, '')
    .replace(/\.exe$/i, '')
  if (!name) return ''
  if (/^electron$/i.test(name) && title.startsWith('ENGRAM')) return 'ENGRAM'
  if (/^Windows Explorer$/i.test(name)) return 'File Explorer'
  return name
}

function formatSource(source, appMap) {
  const isScreen = source.id.startsWith('screen:')
  const title = source.name.trim()
  if (isScreen) {
    return { kind: 'screen', appName: 'Display', title: title || 'Entire screen', displayName: title || 'Entire screen' }
  }
  const match = source.id.match(/^window:(\d+):/)
  const hwnd = match?.[1] ?? ''
  const appName = cleanAppName(appMap[hwnd], title)
  let subtitle = title
  if (appName && subtitle.toLowerCase().endsWith(' - ' + appName.toLowerCase())) {
    subtitle = subtitle.slice(0, -(appName.length + 3)).trim()
  }
  if (appName && subtitle.toLowerCase().startsWith(appName.toLowerCase() + ' - ')) {
    subtitle = subtitle.slice(appName.length + 3).trim()
  }
  const displayName = !appName ? title :
    !subtitle || subtitle.toLowerCase() === appName.toLowerCase() ? appName :
    `${appName} - ${subtitle}`
  return { kind: 'window', appName: appName || 'Window', title: subtitle || title, displayName }
}

// Show an app-styled source picker inside the requesting ENGRAM window.
async function chooseSource(request) {
  if (!request.userGesture || !request.videoRequested || !trusted(request.frame?.url)) return
  const owner = [dashboard, quick].find(win => win?.webContents.mainFrame === request.frame)
  if (!owner?.isVisible()) return
  cancelPick()
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: true,
  })
  const hwnds = [...new Set(sources.map(s => s.id.match(/^window:(\d+):/)?.[1]).filter(Boolean))]
  const appMap = await resolveWindowApps(hwnds)
  const items = sources.map(source => {
    const info = formatSource(source, appMap)
    const iconData = source.appIcon && !source.appIcon.isEmpty() ? source.appIcon.toDataURL() : ''
    const thumbData = source.thumbnail && !source.thumbnail.isEmpty() ? source.thumbnail.toDataURL() : ''
    return { id: source.id, ...info, thumbnail: thumbData, appIcon: iconData }
  }).sort((a, b) => (a.kind === b.kind ? a.displayName.localeCompare(b.displayName) : a.kind === 'screen' ? -1 : 1))
  const byId = new Map(sources.map(source => [source.id, source]))
  const requestId = crypto.randomUUID()
  return new Promise(resolve => {
    pendingPick = { requestId, owner, byId, resolve }
    owner.webContents.send('capture-picker-open', { requestId, sources: items })
  })
}

const PET_SIZE = 128

function clampPetToWorkArea(x, y) {
  const area = screen.getDisplayNearestPoint({
    x: Math.round(x + PET_SIZE / 2),
    y: Math.round(y + PET_SIZE / 2),
  }).workArea
  const minX = area.x
  const maxX = Math.max(minX, area.x + area.width - PET_SIZE)
  const minY = area.y
  const maxY = Math.max(minY, area.y + area.height - PET_SIZE)
  return [
    Math.min(Math.max(Math.round(x), minX), maxX),
    Math.min(Math.max(Math.round(y), minY), maxY),
  ]
}

function movePetBounds(win, x, y) {
  const [cx, cy] = clampPetToWorkArea(x, y)
  win.setBounds({ x: cx, y: cy, width: PET_SIZE, height: PET_SIZE })
  return [cx, cy]
}

function resetPetPosition() {
  if (!pet) return
  const area = screen.getPrimaryDisplay().workArea
  movePetBounds(pet, area.x + area.width - PET_SIZE - 24, area.y + area.height - PET_SIZE - 4)
}

function stopPetDrag(allowClick = false) {
  if (!petDrag) return
  const drag = petDrag
  petDrag = null
  if (drag.timer) clearInterval(drag.timer)
  if (allowClick && !drag.moved) openQuick()
}

function startPetDrag() {
  if (!pet) return
  stopPetDrag(false)
  const cursor = screen.getCursorScreenPoint()
  const { x: wx, y: wy } = pet.getBounds()
  const ox = cursor.x - wx
  const oy = cursor.y - wy
  let lastX = wx
  let lastY = wy
  const drag = {
    startX: cursor.x,
    startY: cursor.y,
    moved: false,
    timer: setInterval(() => {
      if (!pet || pet.isDestroyed() || petDrag !== drag) { stopPetDrag(false); return }
      const pt = screen.getCursorScreenPoint()
      if (!drag.moved && Math.hypot(pt.x - drag.startX, pt.y - drag.startY) >= 5) {
        drag.moved = true
      }
      if (!drag.moved) return
      const [nx, ny] = clampPetToWorkArea(pt.x - ox, pt.y - oy)
      if (nx !== lastX || ny !== lastY) {
        lastX = nx
        lastY = ny
        pet.setBounds({ x: nx, y: ny, width: PET_SIZE, height: PET_SIZE })
      }
    }, 16),
  }
  petDrag = drag
}

function createPetWindow() {
  const area = screen.getPrimaryDisplay().workArea
  const [cx, cy] = clampPetToWorkArea(area.x + area.width - PET_SIZE - 24, area.y + area.height - PET_SIZE - 4)
  const win = new BrowserWindow({
    show: false, title: 'ENGRAM Buddy', width: PET_SIZE, height: PET_SIZE, x: cx, y: cy,
    frame: false, transparent: true, backgroundColor: '#00000000',
    alwaysOnTop: true, skipTaskbar: true, resizable: false, maximizable: false,
    minimizable: false, fullscreenable: false, hasShadow: false,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  win.setAlwaysOnTop(true, 'floating')
  win.removeMenu()
  win.on('blur', () => stopPetDrag(false))
  win.on('hide', () => stopPetDrag(false))
  win.on('close', event => {
    stopPetDrag(false)
    if (!quitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.loadURL(origin + '/#/pet').catch(() => {})
  return win
}

function showPet(visible) {
  if (!visible) { stopPetDrag(false); pet?.hide(); return }
  if (!pet) {
    pet = createPetWindow()
    pet.once('ready-to-show', () => pet?.showInactive())
  } else {
    const { x, y } = pet.getBounds()
    movePetBounds(pet, x, y)
    pet.showInactive()
  }
}

function start() {
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    chooseSource(request).then(
      source => { try { callback(source ? { video: source } : {}) } catch {} },
      () => { try { callback({}) } catch {} }
    )
  })
  dashboard = createWindow(false)
  dashboard.once('ready-to-show', () => {
    showDashboard()
    dashboard.webContents.executeJavaScript(`(() => {
      try {
        const p = JSON.parse(localStorage.getItem('engram.preferences') || '{}');
        return p.companion !== 'none' && p.companionDesktop !== false;
      } catch { return true; }
    })()`).then(visible => { if (visible) showPet(true) }).catch(() => showPet(true))
  })
  const allowed = event => [dashboard, quick, pet].some(win => win && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && trusted(event.senderFrame?.url))
  ipcMain.on('dismiss-quick', event => {
    if (allowed(event) && event.sender === quick?.webContents) quick.hide()
  })
  ipcMain.on('show-dashboard', event => { if (allowed(event)) showDashboard() })
  ipcMain.on('open-quick', event => { if (allowed(event)) openQuick() })
  ipcMain.on('pet-drag-start', event => {
    if (allowed(event) && event.sender === pet?.webContents) startPetDrag()
  })
  ipcMain.on('pet-drag-end', (event, allowClick) => {
    if (allowed(event) && event.sender === pet?.webContents) stopPetDrag(Boolean(allowClick))
  })
  ipcMain.on('set-pet-visible', (event, visible) => {
    if (allowed(event)) showPet(Boolean(visible))
  })
  ipcMain.on('send-pet-mood', (event, mood) => {
    if (!allowed(event) || !pet || typeof mood !== 'string') return
    if (trusted(pet.webContents.getURL())) pet.webContents.send('pet-mood', mood)
  })
  ipcMain.on('show-pet-menu', event => {
    if (!allowed(event) || !pet) return
    stopPetDrag(false)
    Menu.buildFromTemplate([
      { label: 'Quick Access (Ctrl+Shift+E)', click: () => openQuick() },
      { label: 'Check clipboard (Ctrl+Shift+D)', click: () => openQuick(true) },
      { label: 'Show dashboard', click: showDashboard },
      { type: 'separator' },
      { label: 'Reset buddy position', click: resetPetPosition },
      { label: 'Hide desktop buddy', click: () => pet?.hide() },
    ]).popup({ window: pet })
  })
  ipcMain.on('capture-picker-select', (event, requestId, sourceId) => {
    if (!allowed(event) || !pendingPick || pendingPick.requestId !== requestId) return
    if (event.sender !== pendingPick.owner.webContents) return
    const pick = pendingPick
    pendingPick = null
    const source = typeof sourceId === 'string' ? pick.byId.get(sourceId) : undefined
    pick.resolve(pick.owner.isVisible() ? source : undefined)
  })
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
    {label: 'Show / hide desktop buddy', click: () => showPet(!(pet?.isVisible()))},
    {type: 'separator'}, {label: 'Quit ENGRAM', click: () => app.quit()},
  ]))
  app.on('activate', showDashboard)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (dashboard) showDashboard() })
  app.on('before-quit', () => { quitting = true; stopPetDrag(false) })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    tray?.destroy()
  })
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('ENGRAM could not start', error.message)
    app.quit()
  })
}
