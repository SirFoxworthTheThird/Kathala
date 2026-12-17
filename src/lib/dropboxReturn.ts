import { finishDropboxSignIn, noteDropbox, takeDropboxReturn } from './dropbox'

/*
  Back from Dropbox (#810). Imported first in `main.tsx`, ahead of the app:
  the router reads the address when its module loads, so the code has to be
  off the address, and the reader's place put back, before that — taken later,
  the app opened at the start rather than where the reader was. The code is
  exchanged meanwhile.

  A sign-in that comes back without connecting — declined, refused, or not one
  this device started — is said where the reader looks next, the Cloud Sync
  panel or Open from Dropbox (`takeDropboxNotice`). It used to go only to the
  console, so a declined sign-in came back to a page that looked as though
  nothing had happened (#815 review).
*/
const returned = takeDropboxReturn()
if (returned && 'code' in returned) {
  void finishDropboxSignIn(returned.code, returned.verifier).catch((err: Error) => noteDropbox(err.message))
} else if (returned) {
  noteDropbox(returned.error)
}
