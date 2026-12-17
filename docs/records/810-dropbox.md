# #810: Dropbox

**Issue:** #810, *Desktop ↔ Phone Sync (4/5): Dropbox App Folder PKCE OAuth transport*. It's built on #807 (the transport) and #808 (automatic sync, the three-way merge). The issue said it depended on #809 (WebDAV); the owner chose to take Dropbox first, after the CORS experiment recorded on #809.

**Code:**
- `src/lib/dropbox.ts` (sign-in, tokens);
- `src/lib/dropboxReturn.ts` (the return, taken before the router loads);
- `src/lib/transports/dropbox.ts` (the transport, listing worlds);
- `src/lib/syncPlaces.ts` (what a binding's place is);
- `src/features/worlds/CloudSyncPanel.tsx`, `OpenFromDropboxDialog.tsx`, `WorldSelectorView.tsx`.

**Status:** built and tested against Dropbox's API held in memory, in unit tests and in Chromium. **Not yet run against the real Dropbox:** that needs a Dropbox app registered by the owner (below).

## Before it can be used

Dropbox only lets a registered app connect. The owner creates one at dropbox.com/developers:
- **Access:** "App folder", named Kathala, so files land in `/Apps/Kathala/`.
- **Permissions:** `files.metadata.read`, `files.content.read` and `files.content.write`.
- **Redirect URIs:** the published app's address, with its trailing `/`, and `http://localhost:5173/` for development. The app sends the page's address without `index.html`, so a page opened as `…/index.html` still matches `…/`.
- **Permissions, again:** Sign out revokes the tokens (`auth/token/revoke`), which needs no extra scope.
- **Build:** the app key goes into the build as `VITE_DROPBOX_CLIENT_ID`. The key is public by design under PKCE; there is no secret.
  - **The released site** (Netlify) takes it from Netlify's environment settings.
  - **The dev site** (GitHub Pages, `deploy-dev.yml`) takes it from the repository variable `DROPBOX_CLIENT_ID`; left unset, it offers no Dropbox.
- **Where to turn it on:** an origin of its own. The tokens are kept in IndexedDB, which any page of the same origin can read. The Netlify site has its own; the GitHub Pages site shares `<owner>.github.io` with every other Pages project of the account, any of which could read the refresh token. So set the Pages variable only if no other Pages project there is untrusted, or give the dev site a custom domain first.

Until then Dropbox is not shown anywhere: no key, no Dropbox. Browser tests set a key at run time in an e2e build only (`kathala-e2e-dropbox-client-id`), so only their spec sees Dropbox.

## What was measured

The cloud session's network does not reach Dropbox, so nothing here was run against the real service. Four things are taken from Dropbox's documentation and its official JavaScript SDK, not from a measurement, and are the first to check once an app key exists:
- PKCE without a client secret, and refresh tokens for `token_access_type=offline`;
- CORS on `api.dropboxapi.com` and `content.dropboxapi.com`;
- `Dropbox-API-Result` readable from a browser;
- the `update` upload mode refusing a stale rev with `path/conflict`.

The CORS experiment on #809 measured that Google's endpoints answer a browser page. Dropbox's were not in it.

## What changed

**Sign-in** (`dropbox.ts`):
- **The flow:** OAuth 2.0 with PKCE (S256) as a redirect, which works in an installed app on a phone where popups don't. The verifier, the state and the reader's place are kept in `sessionStorage` across the round trip.
- **The return:** `dropboxReturn.ts` is imported first in `main.tsx`. The router reads the address when its module loads, so the code must come off the address before then — a first version did it later, and the app opened at the world list instead of where the reader was (caught by the spec).
- **Tokens:** kept in the folder-sync database, in a new `accounts` store (v3). An expired access token is refreshed with the refresh token; a refused refresh means *connect again* (`DropboxSignedOut`).
- **Where it's offered:** only with an app key, and never in the desktop app, which keeps a folder — `~/Dropbox/Apps/Kathala` included — and can't be returned to by a web redirect.

**The transport** (`transports/dropbox.ts`): the `SyncTransport` contract over Dropbox's HTTP API, with paths relative to the app folder.
- `readMeta` → `files/get_metadata`; `readText` and `readBlob` → `files/download` (the metadata from `Dropbox-API-Result`).
- `writeText` → `files/upload`, in `update` mode at the expected rev (atomic, unlike a folder), `add` where the file must be absent, otherwise `overwrite`; `path/conflict` → `SyncRevConflict`.
- `listBlobs` → `files/list_folder` on `blobs/`, following `has_more`.
- A 401 is refreshed once and retried.
- `Dropbox-API-Arg` is escaped to ASCII, as Dropbox asks.

**Bindings to a place.** `FolderBinding.place` is `'dropbox'`, or absent for a folder. The handle is now optional.
- `syncPlaces.ts` answers how a place is reached, whether it may be reached now, how to ask, and what to call it. The runner, the standing poll and the panel ask it rather than the folder handle.
- Everything #807 and #808 built works over Dropbox unchanged: pictures under `blobs/`, the ancestor, automatic pull, conflict copies, Load.

**Screens:**
- **Cloud Sync** offers *Connect Dropbox*. Then: *Dropbox: connected as …*, *Keep in Dropbox* (read first, as a chosen folder is) and *Sign out of Dropbox* (named *Disconnect Dropbox* until the review: beside a kept world's own *Disconnect*, two Disconnects meant two things). A lost connection is *Backup paused*, with *Connect Dropbox* in place of *Grant access*.
- **The world list** offers *Open from Dropbox*: the worlds in `Apps/Kathala`, newest first, without side copies.
  - **Opening one** brings it in with its pictures and keeps it there, recorded as a load is, so it reads *Up to date* at once. A first version compared the file with the import, which fills in defaults the file doesn't carry, and read *Newer copy in folder* (caught by the spec).
  - **A world already here** isn't brought in over itself; it's opened.

## Tests

**Unit**
- **`syncTransport.test.ts`:** the shared contract now runs over Dropbox too, against `src/test/fakeDropbox.ts` (Dropbox's API in memory, with revs, conflicts, pages and 401s).
- **`dropboxTransport.test.ts`:**
  - a refused token refreshed once and retried, and refused again → signed out;
  - a write at a stale rev refused with nothing written;
  - a name that isn't ASCII escaped and read back;
  - pictures listed across pages;
  - the worlds listed newest first, side copies left out.
- **`dropboxAuth.test.ts`:**
  - RFC 7636's own S256 example;
  - offered only with a key and never in the desktop app;
  - the return taken off the address and the reader's place put back, but not for another tab's state, and a refusal said;
  - the code exchanged with its verifier, and the account and its name kept;
  - tokens kept, refreshed when run out or refused, and *signed out* when the refresh is refused.

**Browser** — `e2e/dropboxSync.spec.ts`, Dropbox's endpoints intercepted and answered by the same fake:
- **Connect and keep:** the redirect there and back, then *Keep in Dropbox* and Save; the world in `Thaw.pwk`, its picture under `blobs/`, and the code exchanged with a PKCE verifier.
- **Coming back:** another device's newer copy taken when the app is shown again. With edits on both, this device's work goes to a conflict copy in Dropbox, and the other device's file is left.
- **Open from Dropbox:** on a device that has lost the world, it comes back with its picture, kept in Dropbox, *Up to date*.

**Mutants:** see the PR.

## Not done, and why

- **Run against the real Dropbox.** That needs the owner's app key (above).
- **Uploads over 150 MB.** Dropbox wants an upload session for those; one `.pwk` with pictures kept apart is far smaller (1.2 MB for *Dracula*).
- **Signing in from an app installed to an iPhone's home screen.** The return is now kept in `localStorage` as well as `sessionStorage`, for a return into another browsing context. Whether iOS brings the reader back into the installed app at all is for a device to show, once there is an app key.

## Review (#815)

A second agent reviewed the PR at `29c1f47` and asked for changes. Each finding, what it was and what was done. Every fix has a test that fails without it (mutants below).

1. **A revoked connection stopped backup without a word** (high). Access to Dropbox was read as "an account is saved here", and a refresh Dropbox refused threw but kept the account. So the standing read failed, the chip went away, the panel offered nothing, and auto-save failed silently. Now a refused refresh forgets the account, so everything reads it as gone. The standing reads a `DropboxSignedOut` as *Backup paused* too, and looks again whenever the account changes. Chip and panel say *no longer connected to Dropbox … Connect Dropbox*, not the folder's *Grant access*.
2. **A refresh in flight undid a sign-out or a new sign-in** (medium). It saved the account it had read before the network wait. Now the account is written only if it is still the one the refresh was made for, read and written in one transaction. Calls that find the token run out together share one refresh (three made three before). Sign out also revokes the tokens at Dropbox, best effort.
3. **The panel's messages were drawn only for a kept world** (medium). A failed *Keep in Dropbox* or sign-out said nothing. The status line now shows for a world kept nowhere yet.
4. **Sign out could not be reached once a world was kept in Dropbox** (medium). On a phone, after *Open from Dropbox*, that was every world. The account is now shown wherever it is connected.
5. **Nothing checked the PKCE verifier against its challenge** (test gap). The fake now issues a code at the authorize step for the challenge and address asked with, and exchanges it only for that verifier and that address. A mutant that sends the wrong challenge passed before; it is killed now.
6. **The fake ignored `strict_conflict`** (test gap). It now behaves as Dropbox documents. Without `strict_conflict`, an update of a file deleted since is written again, and identical content at a stale rev is no conflict; with `autorename`, a conflict is renamed. Two transport tests need the strict mode.
7. **Open from Dropbox of a series went to the series' own id** (low-medium), which opened the shared cast and maps as a book with no chapters. It now leaves the reader on the world list, as Import does.
8. **A download without a readable `Dropbox-API-Result` read as no version** (suspected). Every copy would have carried no rev, and a newer file elsewhere never read as changed. Such a download is now refused.
9. **Sign-in from an installed iOS app may not come back** (suspected). See *Not done*. The return is also kept in `localStorage`, and is stale after 15 minutes.
10. **Tokens on a shared GitHub Pages origin** (suspected). See *Before it can be used*.

**The smaller points:**
- **The app key in the build.** The dev build now passes it from a repository variable.
- **`…/index.html`.** It gives the same redirect address as `…/`.
- **A return this device did not start** is taken off the address too, and said.
- **A declined or failed sign-in** is said in the panel or the dialog, where it used to go only to the console.
- **The Disconnect confirm** is worded for Dropbox.
- **The series notice** shows on a phone.
- **The dialog's comment** no longer claims a binding it does not make.
- **Conflicted copies.** The Dropbox desktop app's own are left out of *Open from Dropbox*.
- **`listDropboxWorlds`.** Its paging and its 401 retry are tested.
- **Reconnecting.** It reads *Up to date* at once, not at the next 20-second look.

**Found while fixing:**
- **The save-beside offer on a phone.** It was drawn only where there is a folder picker, so on a phone *Keep in Dropbox* into a Dropbox already holding another world under the name did nothing visible. It is drawn wherever the offer stands now.
- **A vacuous browser check.** Its *Up to date* also matched the phone blurb's "up to date on every device", so it moved on before the save. It is exact now.
- **A renewal loop.** Where Dropbox renews a token and still refuses it, the account stays, and the standing reads the refusal itself as *Backup paused*. The first mutant run showed that branch untested. The test written for it found the looks never settled: a renewal announced an account change, every reader looked again, and each look renewed again, so the chip kept saying *Backed up*. A renewal of the same account is not announced now. A failed automatic sync also tells the standing at once, not at its next 20-second look.

**Tests added:**
- **`dropboxAuth.test.ts`:**
  - the wrong verifier and the wrong address refused;
  - a refused refresh forgetting the account;
  - a sign-out and a new sign-in each made while a refresh waits;
  - one refresh for three calls;
  - revoke on sign-out, offline included;
  - the return from `localStorage`, stale, unmatched, said once;
  - `index.html`.
- **`dropboxTransport.test.ts`:** the two strict conflicts, a download without its rev, desktop conflicted copies, listing pages and the 401 retry.
- **`backupStanding.test.ts`:** the chip's words for Dropbox.
- **`e2e/dropboxSync.spec.ts`:**
  - revoked and connected again, on the same world;
  - signed out of before and after keeping;
  - a declined sign-in;
  - the save-beside offer with no folder picker;
  - a series opened from Dropbox, on a browser with no picker.
  - a connection that renews and still is refused, settling on *Backup paused*.

**Mutants:** 27 run against the review fixes, all killed in the end.
- **Unit:** 13, among them the refused refresh kept, the refresh writing over a newer account, no single flight, no revoke, a renewal announced, strict mode dropped, a rev-less download trusted, and the `localStorage` and staleness rules.
- **Browser:** 14, among them the wrong PKCE challenge (passed before the fake checked it), the status drawn only for a kept world, the account only for an unbound one, the offer and the series notice only with a picker, a series navigated to, a sign-in failure only in the console, the standing not told, and the Dropbox wording.
- **One survived the first run:** the standing reading `DropboxSignedOut` as *paused*, since clearing the account covered the same ground. It is killed by the renewal test above.

