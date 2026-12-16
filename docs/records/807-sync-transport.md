# #807: a sync transport, and pictures kept beside the synced file

**Issue:** #807, *Desktop ↔ Phone Sync (1/5): SyncTransport abstraction & split JSON / blob sync*.
**Code:**
- `src/lib/syncTransport.ts` (the contract);
- `src/lib/transports/folder.ts` (the folder on this machine);
- `src/lib/blobSync.ts` (the manifest, the diff, putting pictures back);
- `src/features/worlds/folderSyncRunner.ts` (the runner, now over the contract).

**Status:** built and tested. Folder sync writes the new layout. No new place (WebDAV, Dropbox, Drive) exists yet; those are #809–#811.

## Re-measured first

**What a save wrote.** Folder sync wrote `exportSyncData`, the same inline `.pwk` a backup is, on every save, auto-save included. Every uploaded picture was in it as base64.

**The Library cannot show this.** All 59 books have pictures, but every one is a *link* (`url`): 0 bytes of base64 in any book. So the measure is a Library book with uploaded pictures added.
- **Book:** *Dracula*.
- **Pictures added:** one 3,000,000-byte map and twelve 120,000-byte portraits, random bytes (4,440,000 bytes in all).
- **How:** saved through the real panel in Chromium, then a typo fixed and saved again.

| | Bytes written per save |
|---|---|
| Before: the inline `.pwk` (the copy kept before a replace is still this file) | 7,165,498, every save |
| Now, the first save | the `.pwk`, 1,246,277, and 13 files under `blobs/`, 4,440,000 |
| Now, a typo fixed | the `.pwk` alone, 1,246,277; no picture file's `lastModified` moved |

**What the measuring showed beyond the issue.**
- **The format is a change the owner had to agree to, and did.** A `.pwk` that lists its pictures is not a whole copy on its own. An older Kathala reading it would import a world with empty pictures, and its Replace would delete this device's. So `EXPORT_VERSION` goes to 25, and an older Kathala refuses the file instead. Export is unchanged and stays the one-file copy.
- **The copy kept before a replace has to stay whole.** It exists to be imported by hand with **Import World**, which cannot read the folder's `blobs/`. Written in the new layout, a picture only this device had — exactly what a replace removes — would not come back with it. Side copies (that one and conflict copies) are therefore written inline, as before.
- **A picture's bytes do not survive `fake-indexeddb`** (a Blob reads back as `{}`). So the trip through the app is held in a Playwright spec, and the unit tests hold the pure parts with real Blobs.

## What changed

**The contract** (`SyncTransport`):
- `readMeta`, `readText`;
- `writeText`, with an optional `expectedRev`;
- `writeSideFile`;
- `listBlobs`, `readBlob`, `writeBlob`.

A file's meta is the place's own timestamp and rev, never this device's clock.

**The folder transport.** It wraps the `FileSystemDirectoryHandle` that bindings already keep, so the `pw-folder-sync` store is unchanged.
- Its rev is `lastModified`. A rev is opaque and compared exactly: a server's will be an ETag.
- It cannot write a file only if it is unchanged, or only if it is absent, in one step. The condition is checked just before the write, which narrows the race and does not close it.
- It makes the `blobs` folder only to write a picture, and lists each picture with its size.

**The synced copy** (`serializeWorldForRemoteSync`, `serializeSeriesForRemoteSync`):
- Each uploaded picture is listed as `{ id, worldId, mimeType, sha256, createdAt }`, with no `dataBase64`. Its bytes go under `blobs/<sha256>`.
- A linked picture keeps its URL.
- Two pictures with the same bytes are one file.

**Writing.**
- The runner writes the pictures the place does not hold whole (`diffBlobs(...).toUpload`) before the file that lists them. A picture counts as held only at its full size. A write cut off part-way leaves the name with fewer bytes or none, and is written again.
- Auto-save passes what its look found:
  - the file's rev as the place gave it (`expectedRev`);
  - or, where there was no file, `expectAbsent`.

  When another device writes in between, the write is refused, and this device's work goes to a conflict copy, as it does for a conflict seen up front.
- **Save** stays unconditional.

**Loading** (`readSyncCopy` → `hydrateSyncFile`).
- **Where the bytes come from:** each listed picture is taken from this device when the same id holds the same bytes. Otherwise it is read from the place and checked against its hash.
- **The result is the inline file the import has always read,** so merge, preview and `sameWorldFile` see no difference.
- **When pictures are missing:** if any is neither here nor readable there (a cloud client still writing), nothing is loaded, and the panel says how many have not arrived.
- **Choosing a folder** compares the put-back copy, so a copy whose pictures have not all arrived is *Newer copy in folder*, never *Up to date*.

**Importing a listed file by hand** (it has no `blobs/` beside it) keeps this device's picture of each listed id, writes nothing for one it lacks, and still replaces everything else as a backup's import does.

## Tests

**Unit**
- `syncTransport.test.ts`: the contract over the folder transport and an in-memory place (`src/test/memoryTransport.ts`), plus that the folder makes `blobs/` only to write.
- `blobSync.test.ts`:
  - the SHA-256 vector;
  - the manifest;
  - `diffBlobs`;
  - the round trip back to a backup's entries;
  - local vs remote bytes;
  - a wrong-hash and a missing picture refused;
  - a listed file imported alone.
- `autoSaveRace.test.ts`:
  - another device writing between auto-save's check and its write makes a conflict copy and leaves its file, both where the file was there and where it was missing;
  - the same steps with no write in between save, so the test cannot pass by never saving;
  - the in-memory place's revs are opaque (`etag-N`), so a timestamp passed as a rev is refused there.
- `folderSyncRoundTrip.test.ts` and `folderBinding.test.ts` now run every case twice: over a folder on disk (`src/test/fakeFolder.ts` through `folderTransport`) and over the in-memory place. `folderSyncState.test.ts` is pure and needs no transport. `seriesFolderSync.test.ts` is unchanged and passes over the folder transport.

**Browser** — `e2e/folderSyncPictures.spec.ts`, in Chromium:
- **Kept once, and Load puts it back.** The picture is listed by hash and kept whole under `blobs/`. A typo saved rewrites the `.pwk` and not the picture. Load brings back a picture this device lost, byte for byte.
- **The way back is whole.** The copy kept before a replace carries the picture inline, while the folder's file lists it.
- **A picture a cut-off write left short is written again.** Save writes it whole, and Load restores it.
- **A missing picture blocks the load.** A copy whose picture has not arrived is refused with the message, and no dialog opens.

**Mutants:** see the PR.

## Found in review

The owner's review of #813 found three gaps, each reproduced and now tested:
- **Short picture files.** A picture file left short by an aborted write was taken as written. The `.pwk` then listed a picture nobody could read.
- **A missing file wasn't guarded.** Auto-save wrote over another device's copy that arrived while the file was missing: `never-synced` sent no condition.
- **The version token was a timestamp.** Auto-save sent a timestamp as the rev, which a place whose rev is an ETag would refuse even for an unchanged file. The in-memory place used the timestamp as its rev too, which hid this.

## Not done, and why

- **Pictures nothing lists any more stay in `blobs/`.** A folder can hold several worlds (*save beside it*) and a series. Deleting a picture file needs to know no copy in the folder names it, and a cloud client may be mid-sync. A later change can sweep with that knowledge.
- **Version-based change detection is not here.** It belongs to #808, where auto-merge would otherwise trust clocks. `expectedRev` is the first use of a place's own version, for the write race only.
- **The order "pictures before the file" is not tested.** It holds in `writeWorld`, but a test of it needs picture bytes in the store, which `fake-indexeddb` loses, and a browser cannot observe the order of two writes to OPFS.
- **No new place.** WebDAV, Dropbox and Drive implement the same contract in #809–#811. The experiments recorded on #809 and #811 bear on which comes first.
