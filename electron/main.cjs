const { app, BrowserWindow, shell, ipcMain, dialog, safeStorage, Menu, session } = require('electron')
const path = require('path')
const fs = require('fs')
const { makeSecrets } = require('./secrets.cjs')
const { attachSpelling } = require('./spellMenu.cjs')
const { attachWindowOpen } = require('./windowOpen.cjs')

// Spelling (issue #705): set up once the app is ready, and given to each window as it is made.
let spelling = null

const isDev = !app.isPackaged

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    icon: path.join(__dirname, isDev ? '../public/favicon.png' : '../dist/favicon.png'),
    title: 'Kathala',
    show: false,
    backgroundColor: '#1a2535',
  })

  /*
    The HTML `<title>` is written for a search result and a shared link — "where
    stories take shape across time and worlds" — and a desktop window wants the
    app's name. Electron lets the page title win the moment it loads, so
    without this the title bar and the taskbar read the whole tagline. The
    `title` option above is the one that should hold.

    Kept honest by `src/lib/__tests__/indexHtml.test.ts`, which knows about
    both halves.
  */
  win.on('page-title-updated', (event) => event.preventDefault())

  win.once('ready-to-show', () => win.show())

  // A right-click menu that can act on the spell checker's underline (issue #705, D-5).
  spelling?.menuFor(win)

  // Web links open in the system browser; a research PDF, which only this app can open, in a window of its own (UX-P0-1).
  attachWindowOpen(win, (url) => shell.openExternal(url))

  if (isDev) {
    win.loadURL('http://localhost:5173')
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

ipcMain.handle('dialog:open-files', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Kathala Files', extensions: ['pwk', 'pwb'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  const files = await Promise.all(
    result.filePaths.map(async (p) => ({
      name: path.basename(p),
      content: await fs.promises.readFile(p, 'utf-8'),
    }))
  )
  return files
})

app.whenReady().then(() => {
  // The audit's API keys, in the system keychain: see `secrets.cjs`. After `ready`, which `safeStorage` needs.
  const secrets = makeSecrets({ safeStorage, fs, dir: path.join(app.getPath('userData'), 'secrets') })
  ipcMain.handle('ai-key:available', () => secrets.available())
  ipcMain.handle('ai-key:get', (_event, provider) => secrets.get(provider))
  ipcMain.handle('ai-key:set', (_event, provider, value) => secrets.set(provider, value))
  ipcMain.handle('ai-key:clear', (_event, provider) => secrets.clear(provider))

  // Spelling: the languages, the world's names in the dictionary, and the right-click menu. See `spellMenu.cjs`.
  spelling = attachSpelling({
    session: session.defaultSession, ipcMain, Menu, fs,
    dir: app.getPath('userData'), locale: app.getLocale(), platform: process.platform,
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
