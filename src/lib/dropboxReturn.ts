import { finishDropboxSignIn, takeDropboxReturn } from './dropbox'

/*
  Back from Dropbox (#810). Imported first in `main.tsx`, ahead of the app:
  the router reads the address when its module loads, so the code has to be
  off the address, and the reader's place put back, before that — taken later,
  the app opened at the start rather than where the reader was. The code is
  exchanged meanwhile.
*/
const returned = takeDropboxReturn()
if (returned && 'code' in returned) {
  void finishDropboxSignIn(returned.code, returned.verifier).catch((err) => console.error('Connecting Dropbox failed', err))
} else if (returned) {
  console.error('Dropbox did not connect:', returned.error)
}
