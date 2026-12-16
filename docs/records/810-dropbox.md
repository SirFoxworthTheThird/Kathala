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
- **Redirect URIs:** the published app's address (the GitHub Pages URL, with its trailing `/`) and `http://localhost:5173/` for development.
- **Build:** the app key goes into the build as `VITE_DROPBOX_CLIENT_ID`. The key is public by design under PKCE; there is no secret.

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
- **Cloud Sync** offers *Connect Dropbox*. Then: *Dropbox: connected as …*, *Keep in Dropbox* (read first, as a chosen folder is) and *Disconnect Dropbox*. A lost connection is *Backup paused*, with *Connect Dropbox* in place of *Grant access*.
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
- **Showing why a connection failed.** A failed exchange is written to the console, and the panel goes on offering *Connect Dropbox*.
