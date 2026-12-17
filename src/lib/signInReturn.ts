import { dropboxAvailable, finishDropboxSignIn, noteDropbox } from './dropbox'
import { finishOneDriveSignIn, noteOneDrive, onedriveAvailable } from './onedrive'
import { takeSignInReturn } from './oauth'

/*
  Back from signing in to a cloud — Dropbox (#810) or OneDrive. Imported first
  in `main.tsx`, ahead of the app: the router reads the address when its
  module loads, so the code has to be off the address, and the reader's place
  put back, before that — taken later, the app opened at the start rather than
  where the reader was. The code is exchanged meanwhile, with the cloud whose
  sign-in left the state it came back with.

  A sign-in that comes back without connecting — declined, refused, or not one
  this device started — is said where the reader looks next, the Cloud Sync
  panel or Open from Dropbox / OneDrive (`takeSignInNotice`). It used to go only
  to the console, so a declined sign-in came back to a page that looked as
  though nothing had happened (#815 review). One left too long is still the
  cloud's that started it (#817 review); one this device did not start belongs
  to no cloud, and is said by each cloud offered here.
*/
const returned = takeSignInReturn()
/** Said to the cloud it was from; one from no cloud's sign-in, to each cloud this copy of Kathala offers. */
const note = (provider: 'dropbox' | 'onedrive' | undefined, text: string) => {
  if (provider === 'dropbox' || (!provider && dropboxAvailable())) noteDropbox(text)
  if (provider === 'onedrive' || (!provider && onedriveAvailable())) noteOneDrive(text)
}
if (returned && 'code' in returned) {
  const finish = returned.provider === 'onedrive' ? finishOneDriveSignIn : finishDropboxSignIn
  void finish(returned.code, returned.verifier).catch((err: Error) => note(returned.provider, err.message))
} else if (returned) {
  note(returned.provider, returned.error)
}
