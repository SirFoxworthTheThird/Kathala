# OneDrive: keep a world in a personal OneDrive

**Asked for by the owner** after the OneDrive experiment ([onedrive-experiment.md](onedrive-experiment.md)), as a daily-sign-in option for personal Microsoft accounts. It's built on #807 (the transport), #808 (automatic sync, the three-way merge) and #810 (Dropbox, whose sign-in it now shares).

**Code:**
- `src/lib/oauth.ts`: the shared sign-in, taken out of `dropbox.ts`;
- `src/lib/onedrive.ts`: sign-in and tokens;
- `src/lib/transports/onedrive.ts`: the transport, the guard check, and the worlds in the folder;
- `src/lib/signInReturn.ts`: the return, for either cloud;
- `src/features/worlds/CloudAccountGroup.tsx`, `CloudSyncPanel.tsx`, `OpenFromOneDriveDialog.tsx`, `OpenFromDropboxDialog.tsx` (now `OpenFromCloudDialog`), `WorldSelectorView.tsx`.

**Status:** built and tested against a OneDrive held in memory, in unit tests and in Chromium. **Not yet run against Microsoft:** that needs an app registration by the owner (below), and the experiment's six checks (its *Conclusion*) are the first things to run with it.

## Before it can be used

Microsoft only lets a registered app connect. The owner registers one in Microsoft Entra (free):
- **Supported account types:** *Personal Microsoft accounts only*. The app folder exists for personal accounts only, and the sign-in uses the `consumers` authority.
- **Platform:** *Single-page application*. Only that platform's code may be redeemed from a page. The redirect URIs are the published app's address, with its trailing `/`, and `http://localhost:5173/` for development.
- **API permissions (delegated):** `Files.ReadWrite.AppFolder`, `offline_access`, `openid` and `profile`.
- **Name:** *Kathala*, since the app folder is named after the app: `Apps/Kathala`.
- **Build:** the client id goes into the build as `VITE_ONEDRIVE_CLIENT_ID`. It is public, like Dropbox's key.
  - **The dev site** takes it from the repository variable `ONEDRIVE_CLIENT_ID` (`deploy-dev.yml`). The shared-origin caution in `docs/records/810-dropbox.md` holds here too.
  - **The released site** takes it from Netlify's environment.

With no client id, OneDrive isn't shown anywhere. Browser tests set one at run time in an e2e build only (`kathala-e2e-onedrive-client-id`).

## What it is built on

**Measured** by the experiment, in Chromium with fake credentials:
- Microsoft's token endpoint and Graph's `approot` calls let a page in, with `If-Match` allowed and `ETag` exposed.
- The token endpoint takes the PKCE grant with no secret, as far as it judged the request at all (it refused the fake code first).

**From Microsoft's documentation, not measured:**
- **The sign-in lasts a day.** A browser app's refresh token lasts about a day from signing in, and a refresh doesn't extend it. Refresh tokens rotate.
- **The app folder** is for personal accounts only.
- **`If-Match` on a simple upload** isn't in the published contract.
- **Content** is read from `@microsoft.graph.downloadUrl`, on another host.

So the design takes each of those as it stands, and says or checks what it can't change:
- **The day.** A refused refresh forgets the account, as a revoked Dropbox connection does. Backup then pauses visibly, on the chip and in the panel, with *Connect OneDrive*. The panel, the dialog and the guide say *about a day* before anyone relies on it.
- **Rotation.** Each refresh's new refresh token is kept, as Microsoft asks (it asks that the old one be discarded; whether it also stops honouring it is not promised). The fake spends the old one, so a client that kept it is caught.
- **The undocumented guard.** `checkOneDrive` tries it both ways before a world is kept in OneDrive: a stale `If-Match` must be refused, a current one let through, and `conflictBehavior=fail` refused where a file is there. A OneDrive that writes over a newer copy is not kept in, and the panel says why.
- **The download host.** It gets no token, as Microsoft asks. Its CORS is the one thing the experiment could not reach, so a failure there says so plainly.

## What changed

**Sign-in, shared** (`src/lib/oauth.ts`), all taken out of `dropbox.ts`:
- the PKCE redirect and what the return needs;
- the return, routed to the cloud whose sign-in left its state;
- the notices;
- the account store;
- the single shared refresh, written only over the account it was made for, which now keeps a rotated refresh token.

Dropbox keeps every export it had. Its tests pass unchanged; one browser spec changed (below).

**OneDrive's sign-in** (`src/lib/onedrive.ts`):
- the `consumers` authority, with scopes `openid profile offline_access Files.ReadWrite.AppFolder`;
- the account's name read from the ID token, so there is no Graph `User.Read` scope;
- `signedInAt` kept;
- *Sign out* forgets the tokens here. A browser app has no endpoint to revoke them, and the refresh token ends within a day in any case.

**The transport** (`src/lib/transports/onedrive.ts`):
- **Addressing:** items by path under `/me/drive/special/approot`, and a rev is the item's `eTag`.
- **Writes:** a write at a rev is `PUT …/content` with `If-Match`, refused with 412. A write only where there is no file adds `conflictBehavior=fail`, refused with 409.
- **Reads:** content comes from the download URL with no token. The item is then looked at again, and a file changed meanwhile is read again, so the text and its rev agree.
- **Pictures:** `blobs/` is made once. Listings page through `@odata.nextLink`.

**Screens:**
- **Cloud Sync:** a shared `CloudAccountGroup` for Dropbox and OneDrive (Connect, Keep in, Sign out of). OneDrive's says the connection lasts about a day. *Backup paused* and the chip name the ended connection and *Connect OneDrive*. The blurb names every place offered.
- **The world list:** *Open from OneDrive*, sharing Open from Dropbox's dialog (`OpenFromCloudDialog`).
- **Help** and the guide, with a screenshot, `docs/images/171-sync-onedrive.png`.

**Found on the way:** two cloud specs, Dropbox's and WebDAV's, checked the conflict copy as soon as *Saved to a conflict copy* showed. The label can show before the copy's upload lands. Dropbox's failed once that way under the load of three specs at a time, and passed alone. Both now wait for the copy.

## Tests

**Unit**
- **`syncTransport.test.ts`:** the shared contract now runs over OneDrive too, against `src/test/fakeOneDrive.ts`.
  - **The fake is strict on sign-in:** it checks the PKCE verifier and redirect, gives a refresh token only for `offline_access`, rotates refresh tokens, and ends them a day after signing in (AADSTS700084).
  - **And on files:** it refuses a stale `If-Match` (412), refuses `conflictBehavior=fail` where a file is there (409), and refuses an upload into a missing folder. Content comes from a separate download host.
- **`onedriveAuth.test.ts`:**
  - offered only with a key, and never in the desktop app;
  - the scopes;
  - a return routed by its state, between the two clouds;
  - a declined return said;
  - a return no sign-in here started, dropped;
  - the exchange with its verifier, a wrong verifier refused with Microsoft's reason, and the name read;
  - rotation kept;
  - a day on: the account forgotten, and `hasAccess` false;
  - renewals not announced;
  - the ID token read;
  - sign-out.
- **`onedriveTransport.test.ts`:**
  - a refused token refreshed once, then signed out;
  - the conditional writes;
  - `blobs/` made once;
  - names that aren't ASCII;
  - no token sent to the download host;
  - a file changed while read, read again;
  - a download host that refuses the page, said;
  - picture paging;
  - the guard check both ways;
  - the worlds listed, with the 401 retry.
- **`syncPlaces.test.ts`, `backupStanding.test.ts`:** the place, and the chip's words.

**Browser** — `e2e/onedriveSync.spec.ts`:
- **Connect and keep:**
  - the redirect there and back;
  - the *about a day* note shown before connecting;
  - Keep in OneDrive after the guard check;
  - Save, with the picture under `blobs/`.
- **A day on:**
  - the next look is refused;
  - *Backup paused* on the chip and in the panel, with OneDrive's words;
  - *Connect OneDrive*, then *Up to date* again.
- **A OneDrive that writes over a newer copy:** not kept in, and said; with one that doesn't, the same press keeps it.
- **Open from OneDrive:** on a device that has lost the world, it comes back with its picture, kept there, *Up to date*, with nothing sent back.

**Mutants:** 21, all killed in the end (`scripts/agents/mutate.mjs`).
- **Unit:** 15:
  - a rotated refresh token not kept;
  - a refused refresh not forgetting the account;
  - a return sent to the first cloud with a pending sign-in;
  - no `offline_access`, or the whole-drive scope;
  - no name;
  - no `If-Match`, or no `conflictBehavior=fail`;
  - the token sent to the download host;
  - no read again;
  - no `blobs/`;
  - the guard check skipping the stale write;
  - side copies listed;
  - a OneDrive place reached with a Dropbox account;
  - the chip's folder words.
- **Browser:** 6:
  - Keep in OneDrive without the check;
  - a OneDrive return exchanged as Dropbox's;
  - Dropbox's words on *Backup paused*;
  - the standing not told of the account;
  - the *about a day* note gone;
  - Open from OneDrive binding to Dropbox.
- **The first run:** one browser mutant did not compile and was rewritten. One survived: the standing not listening for OneDrive's account. The exchange had always landed before the page's first look. The reconnect in the *a day on* test now holds the exchange three seconds, so the account arrives after that look and must be told; the mutant is killed.

## Not done, and why

- **A run against Microsoft:** it needs the owner's registration, and the experiment's six checks come first with it.
- **Silent renewal** in a hidden frame (MSAL's way): it needs third-party cookies, which Safari and phones block. The connection is renewed by signing in again, which every browser can do.
- **Work and school accounts:** the app folder is for personal accounts only, and the whole-drive scope would reach every file a person has.
- **Uploads over 250 MB:** Graph wants an upload session for those, on another host. A `.pwk` with its pictures kept apart is far smaller.

## Review (#817)

A second agent reviewed the PR at `768e095` and found no data loss against the fake. It asked for two fixes and listed the rest. Each was done, with a test that fails without it.

1. **Open from OneDrive kept a world there without the guard check** (medium). Only *Keep in OneDrive* ran `checkOneDrive`. A world can reach `Apps/Kathala` without Keep, through the OneDrive desktop app or a folder pointed there, and a phone that opened it saved behind a guard nobody had tried. Open runs the check too now.
2. **A stale Dropbox sign-in was reported as "OneDrive did not connect"** (low-medium). A sign-in left more than 15 minutes matched no cloud, so both were told, and OneDrive's notice showed last. Now:
   - the state is matched against stale sign-ins too, and the cloud that started it is told it *took too long*;
   - a return that no cloud's sign-in started is told only to the clouds this copy of Kathala offers.
3. **Two of the guard check's three steps were untested.** The fake can now refuse every `If-Match`, or ignore `conflictBehavior=fail`, and each step has its own message. The current-version step used to say "did not refuse a write over a newer copy", which was wrong for its case.
4. **Small paths without a test.** These now have tests:
   - a real base64url ID token;
   - the empty-rev fallback;
   - a download address that has nothing (read again);
   - an app folder not there yet;
   - `blobs/` made again after a failed first attempt.
5. **The record overstated rotation.** Microsoft asks that the old refresh token be discarded; whether it stops honouring it is not promised. The fake spending it is stricter than Microsoft, on purpose, and the record, the test and the fake now say so.
6. ***Backup paused* always blamed Microsoft's day**, even after the reader signed out. A sign-out here is now remembered until the next sign-in, and is said as such.
7. **`takeDropboxReturn` took OneDrive's returns too.** It is gone; the Dropbox tests use the shared return.

**Suspected, and done.** Signing in as another Microsoft account used to point every OneDrive world at that account's folder, where an older copy could be pulled in. Now:
- the account's `sub`, from the ID token, is kept on the account and on each binding (and carried to a series);
- a world is reached only through its own account, and another account connected here reads as *Backup paused*, kept in the first account's OneDrive;
- nothing is read from or written to the other account's.

**Suspected, and done in part.** Graph asking to slow down (429, 503) is waited for once, for its `Retry-After`, up to ten seconds.

**Suspected, for the real checks** with the owner's registration, added to the experiment's six:
- whether an item's `eTag` changes after an upload, or with a metadata change (compare at 0 s, 30 s and 2 min after a PUT). If it does, saves after it read as conflicts.
- what `If-Match` on a missing file does on Graph: 412, 404, or a create.

**Tests added:**
- **Unit:**
  - the stale return said to its own cloud;
  - the account's `sub` kept, and the sign-out remembered;
  - a world reached only through its own account, with nothing sent to another's;
  - a series carrying the account;
  - each guard step;
  - the throttling wait;
  - the small paths above;
  - the chip's three reasons.
- **Browser:**
  - another account connected: paused, said by name, nothing sent, and carried on with its own;
  - a sign-out said as one;
  - Open from OneDrive refusing a OneDrive that would write over a newer copy, then opening once it would not.

**Mutants:** 19 against the review fixes, all killed in the end; one was rewritten first because it did not compile.
- **Unit:**
  - a stale return matching no cloud, or exchanged;
  - each guard step gone;
  - no throttling wait;
  - a raw base64 decode;
  - the empty-rev fallback made unconditional;
  - a download 404 failing;
  - a missing folder's list throwing;
  - `blobs/` failing for good;
  - no `sub` kept;
  - a sign-out not remembered;
  - any account reaching a world, and the transport ignoring the account;
  - a series dropping the account;
  - the chip's sign-out words.
- **Browser:**
  - Open without the guard;
  - Keep without the account;
  - another account read as Microsoft's day.


## Found on a real OneDrive

The owner registered the app and tried it on the dev site. On a phone, Keep in OneDrive worked; on a desktop, it failed with *"OneDrive could not write the file (404: itemNotFound)"*.

**The cause:** Microsoft makes the app folder, `Apps/Kathala`, when it is first looked at, and refuses a write into it before then. On the desktop, Keep in OneDrive was the account's first act. It went straight to the guard check's first write, a `PUT` into a folder that did not exist yet. On the phone something had looked at the folder first. Open from OneDrive lists it, which is likely; this is inferred from the report and not traced.

**The fix:** the transport asks for the app folder (`GET …/special/approot`) once, before its first write. An account that will not have one is told what to do. The fake now refuses a write into an app folder that hasn't been looked at, so the unit and browser tests start from a new account's OneDrive. With the fix taken out, the new tests and most of the existing OneDrive tests fail with the same 404.

**Next, on the same desktop:** the 404 was gone, and Keep in OneDrive failed at its first picture with *"OneDrive could not make the pictures folder (400: invalidRequest)."* The world's file had been written, and the pictures folder had not been made.

**The cause:** the folder was made with `POST …/special/approot/children`. That address reads, lists and writes files, but OneDrive refused to make a folder through it. Microsoft documents making a folder through a parent's id (`POST /me/drive/items/{id}/children`), not through the `special` alias.

**The fix:** the app folder is already fetched once before the first write, so the transport now keeps its `id` and makes `blobs/` with `POST …/items/{id}/children`. The fake refuses a folder made through `special/approot` with the same 400, and answers the app folder by its id. With the fix taken out, five tests fail: the two new ones and three existing pictures-folder tests. As with the 404, this is measured from the owner's report, not on a OneDrive from here, since this environment can't reach Microsoft's sign-in.
