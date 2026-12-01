/*
  What the desktop app does when the page opens a window (UX-P0-1).

  Every address used to go to the system: right for a web link, which belongs in
  the writer's browser, and wrong for a research PDF. The page opens one as a
  `blob:` address, which names bytes held inside this app and nowhere else, so
  the system was handed an address it could not open and nothing appeared. A
  `blob:` address is opened here, in a window of the app's own, where the
  bytes are; everything else goes to the system as before.

  The window shows a file, and has no bridge to the main process: a window
  opened this way is not given the page's preload, which
  `e2e/desktop/researchPdf.desktop.ts` reads from the window itself. Saying
  `preload: undefined` here changed nothing, and was taken out when a mutant
  that removed it survived.
*/

const FILE_WINDOW = {
  width: 1000,
  height: 860,
  autoHideMenuBar: true,
  backgroundColor: '#525659',
  webPreferences: {
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  },
}

/**
 * The handler's answer for `url`: `allow`, with the window's options, for an
 * address only this app can open; otherwise `deny`, and `external` says the
 * system should open it.
 */
function windowOpenFor(url) {
  if (/^blob:/i.test(String(url))) return { action: 'allow', overrideBrowserWindowOptions: FILE_WINDOW }
  return { action: 'deny', external: true }
}

/** Give `win` the rule, opening what goes to the system through `openExternal`. */
function attachWindowOpen(win, openExternal) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    const answer = windowOpenFor(url)
    if (answer.external) {
      void openExternal(url)
      return { action: 'deny' }
    }
    return answer
  })
}

module.exports = { windowOpenFor, attachWindowOpen, FILE_WINDOW }
