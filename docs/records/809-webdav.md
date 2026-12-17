# #809: A WebDAV server of your own

**Issue:** #809, *Desktop ↔ Phone Sync (3/5): WebDAV remote sync transport & mobile Sync UI*. It's built on #807 (the transport), #808 (automatic sync, the three-way merge) and #810 (Dropbox, which settled how a binding names its place and how an account is kept).

**Code:**
- `src/lib/webdav.ts`: the account, Test connection, the errors, the multistatus reader.
- `src/lib/transports/webdav.ts`: the transport, and the worlds in a folder.
- `src/lib/syncPlaces.ts`: a binding's place may be `'webdav'`.
- `src/features/worlds/WebdavServer.tsx`: the panel's group and the form.
- `src/features/worlds/OpenFromServerDialog.tsx`, `CloudSyncPanel.tsx`, `WorldSelectorView.tsx`.

**Status:** built and tested against a WebDAV server held in memory, in unit tests, and in Chromium over real HTTPS with real CORS. **Not yet run against a real server** (below).

## What the owner decided

Asked before building, because the CORS experiment on #809 changed what the issue could be:
- **Where:** in the browser, as an opt-in for a server of the reader's own. Not in the desktop app, which keeps a folder, a mounted server among them. Making WebDAV requests from Electron's main process (no CORS there) was the alternative; it was not taken.
- **Pictures:** always synced, as for folders and Dropbox: each goes once to `blobs/`, and only when new. The issue's *Sync images* toggle (*Always / Wi-Fi only / Text only*) is left out. Wi-Fi can't be detected on iPhone Safari or Firefox, and a text-only copy leaves the other device without pictures.
- **The password:** kept on the device beside the Dropbox account, with the panel saying so and asking for an app password the reader can revoke.

## What was measured

- **The CORS experiment** (2026-12-16, recorded on #809). Of the ten hosted WebDAV services reached, only Infomaniak let a browser page in; stock Nextcloud didn't either. So the panel says who WebDAV is for, and Test connection says plainly when a server refuses the page.
- **Playwright doesn't hold a fulfilled response to CORS.** The first spec served the fake through `page.route`. A server sending no CORS headers at all was let in, so the test of a refusing server passed for the wrong reason. The spec now runs a real HTTPS server on a port of its own, where Chromium checks every preflight.
- **The app's Content-Security-Policy connects to `https:` only.** The first real server was `http://` and was refused before a byte was sent (`connect-src 'self' https:`). So an `http://` address is refused in the form, with the reason. The spec's server is HTTPS with a certificate made for the run.
- **Real servers' behaviour, taken from the standards and not measured here.** This environment can't run a real server: there's no Docker, no Nextcloud and no Apache.
  - `If-Match` on `PUT` and `GET` (RFC 9110);
  - `If-None-Match: *` for a new file;
  - `PROPFIND` and `MKCOL` (RFC 4918);
  - a `PUT` into a missing folder refused with 409.
  - Test connection checks the one most likely to differ, `If-Match` on `PUT`, on the reader's own server.

## What changed

**The transport.**
- **`PROPFIND` for each file's ETag and date.** A page reads a cross-origin `ETag` header only where the server exposes it, and a server set up only to let the page in may not. `PROPFIND`'s body has no such rule.
- **A read is a `GET` with `If-Match` at the ETag the listing gave.** So the text and the version recorded for it are the same; a file written between the two is read again.
- **A write is a `PUT` with `If-Match`, or `If-None-Match: *` for a new file.** The server refuses it (412) atomically.
- **The version a write made:**
  - the `PUT`'s `ETag`, where the page may read it;
  - otherwise the listing's, but only where it is the size just written. Another device's write in between would otherwise be recorded as this device's, and its work never read.
  - Unsure, it is left empty, which reads as changed and is looked at again.
- **`blobs/`** is made once with `MKCOL`, since a `PUT` doesn't make the folders above it.

**The account and Test connection.**
- **The account:** address, username, password, kept in the folder-sync database's `accounts` store.
- **Test connection** checks the folder is there and is a folder, the password is taken, a write is taken, and `If-Match` is kept to. It writes `.kathala-check`, then writes it again at a stale version, which must be refused, and at the current one, which must not.
- **Errors** are sorted by what the reader can do about them:
  - auth refused;
  - the page not let in, or the server down (a page can't tell those apart);
  - offline;
  - no folder;
  - a file, not a folder;
  - no `If-Match`;
  - not `https://`.

**Bindings.**
- A binding's place may be `'webdav'`, with its folder's address.
- A world kept on one server reads as not reachable once another server is set up here, rather than being written to a server it was never kept on.
- **`PlaceRefused`:** a refused password (`WebdavRefused`), like a refused Dropbox connection (`DropboxSignedOut`, now its subclass), reads as *Backup paused*.

**Screens.**
- **Cloud Sync** has a *WebDAV server* group:
  - unset, it says who it is for and offers *Set up a server…*;
  - set up, *Keep on this server* and *Forget server*;
  - kept on another server, it offers to connect to that one.
- **The form** has *Folder address*, *Username* and *App password*, a line saying the password is kept on this device, and *Test connection*, *Connect* and *Cancel*.
- ***Backup paused*** says Kathala cannot sign in to this world's server. Its button, *Enter the password again*, opens the form with the address and username filled in. The chip says the same.
- **The world list** offers *Open from a WebDAV server*. On a device with no world it sets the server up in the dialog, then lists the worlds and opens one. A series stays on the world list, as with Dropbox.
- **Help** and the guide name Dropbox and WebDAV. The guide lists the CORS headers a server's owner sends, and has a screenshot, `docs/images/170-sync-webdav.png`.

## Tests

**Unit**
- **`syncTransport.test.ts`:** the shared contract now runs over WebDAV too, against `src/test/fakeWebdav.ts`. That is a WebDAV server in memory with strong ETags, the two conditions, Basic auth, 409 for a missing folder and 405 for a folder made twice.
- **`webdavTransport.test.ts`:**
  - writing only at the expected ETag, and not over an existing file when one is expected absent;
  - the rev from the listing where the `PUT` doesn't say it, but not another device's written in between;
  - `MKCOL` once;
  - names that aren't ASCII;
  - a read at the listed ETag, read again where the file changed;
  - a refused password as `PlaceRefused`;
  - a page not let in, and offline;
  - the worlds listed;
  - a multistatus read from `200` propstats only;
  - the address rules;
  - Test connection passing, and failing each way;
  - the account kept, said and forgotten;
  - never in the desktop app.
- **`syncPlaces.test.ts`:** a WebDAV place reached only while its own server is set up here, and named by it.
- **`backupStanding.test.ts`:** the chip's words for a server.

**Browser** — `e2e/webdavSync.spec.ts`, a desktop and a 390px phone, each its own browser, against one HTTPS server:
- **Desktop and phone.**
  - The desktop sets the server up from the panel (Test connection, Connect), keeps the world there and saves it, its picture under `blobs/`.
  - The phone, with no folder picker and no world, sets the server up from *Open from a WebDAV server* and opens the world, with its picture, *Up to date*.
  - The desktop saves an edit; the phone takes it on coming back.
  - **Both edit, different fields:** the phone's work goes to a conflict copy, and *Load* merges the two without a question. The merge reaches the server and the desktop.
  - **Both edit, the same field:** *Load* shows both values, and *Use theirs* takes the desktop's.
- **A server without CORS:** the form says so, and nothing is kept.
- **A password changed on the server:** *Backup paused* on the chip and in the panel. *Enter the password again* opens the form filled in, and *Up to date* follows.

**Mutants:** 19, all killed in the end (`scripts/agents/mutate.mjs`).
- **Unit:** 14, among them:
  - no `If-Match` or `If-None-Match`;
  - a read not at the listed ETag;
  - the listing's rev taken without the size check;
  - no `MKCOL`, or one every time;
  - a refused password not a `PlaceRefused`;
  - a page not let in read as offline;
  - `http://` allowed;
  - Test connection not checking `If-Match`, or not checking for a file;
  - side copies listed;
  - 404 propstats read;
  - another server's password used.
- **Browser:** 5:
  - the standing not told of the server;
  - the folder's words on *Backup paused*;
  - its button not opening the form;
  - Open binding to the wrong place;
  - Connect not testing first.
- **The first run:** six were rewritten because they did not compile, which proves nothing. One of those, *404 propstats read*, then survived: the test's 404 had only an empty `getlastmodified`, which an empty value cannot change. It now has an empty `getcontentlength` too, which, read, is a picture of size 0, written again on every save.

## Not done, and why

- **A run against a real server** (Nextcloud with WebAppPassword, Apache `mod_dav`, Infomaniak). None can be run in this environment. Test connection is the check a reader runs on their own server.
- **Safari and Firefox.** Only Chromium is here. The CORS experiment noted Infomaniak's `Access-Control-Allow-Headers: *` worked in Chromium, which the standard doesn't promise; the guide asks a server's owner to name `Authorization`.
- **The *Sync images* toggle and the issue's IndexedDB upgrade.** The first was left out by the owner's choice (above). The second was overtaken: #810's database version 3 already has the `accounts` store.
- **WebDAV in the desktop app.** Not taken (above).

## Review (#816)

A second agent reviewed the PR at `216ef4a` and asked for changes. Each finding, and what was done; every fix has a test that fails without it.

1. **A WebDAV-bound world that joined a series lost its server's address** (high). `loadSyncBinding` gives a book's binding to its series and copied `place` and `handle`, not `url`. So the series reached nothing, read *Backup paused* for good, and no password could bring it back. It copies `url` now (`seriesFolderSync.test.ts`).
2. **A 403 was read as a wrong password** (medium). A read-only share paused the world with *Enter the password again*; re-entering it passed Test connection, and the world paused again. Now only a 401 is `WebdavRefused`. A 403 is `WebdavForbidden`, also a `PlaceRefused`, worded as the folder's sharing, with no password button.
   - **Found while fixing it:** a look only reads, and a read-only folder answers every read. So the standing never saw the refused save and said *Saving* for ever. A save's refusal is now kept for the standing (`noteSaveOutcome`), and cleared by a save that goes through or by an account changing.
3. **One version's ETag in two forms read as two versions** (medium, real servers not verified). The rev was recorded from the PUT's `ETag` header and compared later with the listing's. `W/"x"` against `"x"` sent every later edit to a conflict copy. Now:
   - the rev is the listing's, in one strong form (`strongTag`), and the header only confirms it;
   - Test connection waits out a tag a server says weakly just after a write (Apache, for a second);
   - a read refused at its listed tag waits a little more each time.
4. **A phone with no world could not change or forget its server** (medium). *Open from a WebDAV server* now has *Change server…* and *Forget server*, and asks for a refused password again with the rest filled in.
5. **Test connection did not try `If-None-Match: *` or a `GET` with `If-Match`.** It now tries both, each refused where it should be and let through where it should be.
6. **The guide claimed exposing `ETag` saved a request**, which it never did. The row is gone.
7. **A raw `%` in one name lost the whole listing.** Names are decoded where they can be.
8. **Wording and consistency:**
   - a world kept on another server says so, with *Connect to this world's server*, rather than asking for a password;
   - the form says that connecting to another server pauses the worlds kept on the first;
   - the chip on a browser with no folder picker names a WebDAV server;
   - *Enter the password again* puts the cursor at the password;
   - the form's status line is there before it has anything to say, so it is announced;
   - an address written another way (the host's case, escapes, no trailing slash) is the same server (`sameFolder`).

**Still unverified, on a real server:**
- Apache's weak tags right after a write (now waited for);
- two writes of the same size within one second on a server whose ETag is the time and size, which `If-Match` cannot tell apart. Test connection cannot detect the second.
- **Not done:** the panel's own status line, for a world kept nowhere yet, is still drawn only when it has something to say; specs assert its absence.

**Tests added:**
- **Unit:**
  - the series keeps the address;
  - 403 on a write and in Test connection;
  - the rev under a weak header and a weak listing;
  - the read's waits;
  - Test connection's `If-None-Match`, `GET` `If-Match` and weak-tag waits;
  - a raw `%`;
  - `sameFolder`;
  - an equivalent address reached;
  - the chip's three reasons, and WebDAV named for a browser with no picker.
- **Browser** (`e2e/webdavSync.spec.ts`):
  - a world on one server with another set up, and connecting back;
  - a folder that refuses writes, and its pause cleared by a save that goes through;
  - *Open from a WebDAV server* asking for a refused password again, then changing and forgetting the server.

**Mutants:** 18 against the review fixes, all killed in the end; four were rewritten first because they did not compile.
- **Unit:**
  - the series dropping the address;
  - a 403 read as a password;
  - the rev taken from the header;
  - a weak tag kept weak;
  - no wait between reads;
  - Test connection without the `If-None-Match`, `GET` or weak-tag checks;
  - a raw `%` throwing;
  - addresses compared exactly;
  - the chip's reasons;
  - WebDAV unnamed for a browser with no picker.
- **Browser:**
  - a refused save not kept;
  - a forbidden folder offering a password;
  - another server read as a password;
  - a refusal outliving a new account;
  - the dialog not asking for a refused password;
  - the cursor not at the password.
