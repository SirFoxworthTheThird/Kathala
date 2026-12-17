import { ONEDRIVE_ACCOUNT_EVENT, loadOneDriveAccount, startOneDriveSignIn, takeOneDriveNotice } from '@/lib/onedrive'
import { checkOneDrive, listOneDriveWorlds, onedriveTransport } from '@/lib/transports/onedrive'
import { OpenFromCloudDialog, openKept, type CloudToOpen } from './OpenFromDropboxDialog'

/**
 * A world kept in a personal OneDrive, opened on a device that does not have
 * it yet — Open from Dropbox's dialog, over OneDrive. Its connection ends
 * about a day after it is made, which it says before connecting.
 */

const ONEDRIVE_TO_OPEN: CloudToOpen = {
  name: 'OneDrive',
  load: loadOneDriveAccount,
  event: ONEDRIVE_ACCOUNT_EVENT,
  takeNotice: takeOneDriveNotice,
  signIn: startOneDriveSignIn,
  list: () => listOneDriveWorlds(),
  /*
    The guard check before anything is kept, as Keep in OneDrive runs it: a
    world can reach Apps/Kathala without Keep — the OneDrive desktop app, a
    folder pointed there — and a phone that opened it would otherwise save
    behind a guard nobody had tried (#817 review). And kept in this account's
    OneDrive, so another signed in later reads as paused, not as this world's.
  */
  open: async (name) => {
    const account = await loadOneDriveAccount()
    await checkOneDrive()
    return openKept(name, onedriveTransport(), { place: 'onedrive', account: account?.user, accountName: account?.name })
  },
  note: 'A personal Microsoft account. Microsoft keeps a browser connected for about a day; after that, backup pauses until you connect again.',
}

export function OpenFromOneDriveDialog(props: { open: boolean; onOpenChange: (open: boolean) => void; onOpened: (worldId: string) => void }) {
  return <OpenFromCloudDialog cloud={ONEDRIVE_TO_OPEN} {...props} />
}
