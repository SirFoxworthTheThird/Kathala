# #808: automatic pull, and a merge against the last copy both held

**Issue:** #808, *Desktop ↔ Phone Sync (2/5): auto-pull & conflict-free auto-merge engine*. Depends on #807.

**Code:**
- `src/lib/mergeFields.ts` (`mergeAgainst`, `MergeBase`);
- `src/lib/exportImport.ts` (`SyncBase`, `readAncestor`, the merge's per-table bases);
- `src/lib/folderSync.ts` (the `ancestors` store);
- `src/lib/folderSyncState.ts` (`planSyncAction`, rev-based state);
- `src/features/worlds/folderSyncRunner.ts` (the plan-driven look, the pull, the lock);
- `src/features/worlds/useAutoFolderSync.ts` (the triggers and the typing guard).

**Status:** built and tested. Two of the owner's decisions, taken after the measurements below, change the issue's plan.

## Re-measured first

On the current `development`, with the merge as it was (`changedBy`, comparing a record's `updatedAt` with this device's last sync time):

1. **A slow clock loses work silently.**
   - **Setup:** device A saves at T. Device B, whose clock runs 60 s slow, changes a character's description 10 s later, stamped T − 50 s. A renames the same character.
   - **Result:** when A loads B's copy, the preview says 0 changed and 0 conflicts, and the merge keeps A's record whole. B's description is gone.
   - **Why it matters for #808:** an automatic merge would make this happen with nobody looking.
2. **Edits to different fields of one record were asked about as both.** With the clocks in step, the same two edits (the name here, the description there) were listed as *changed in both copies* — name **and** description. A record changed on both sides was merged field by field with no idea which side changed which field.
3. **Every merge empties Undo.** A merge writes through the import path, which resets the journal (`markJournalDiscontinuity`). Measured: 1 operation before the merge, 0 after.

**The owner's decisions:**
- **Compare against the last copy both held.** For 1 and 2, keep that copy per world and compare each field with it (a three-way merge), rather than per-record version counters, which would still ask about different fields of one record.
- **Pull only; merges ask.** For 3, take a newer copy on its own only where this device has no edits since the two last agreed. Where both moved, never merge on its own: auto-save keeps writing a conflict copy, and **Load** asks — now only about fields both changed. This drops the issue's *disjoint offline edits auto-merge silently*: they converge through Load, with nothing to choose.

## What changed

**The ancestor.** The `pw-folder-sync` database goes to version 2, adding an `ancestors` store beside `bindings`; each store is made only where missing. It keeps, per world, the last copy this device and the folder both held, with its pictures left out (#807 keeps those under `blobs/`).
- **Set:** on a save (what was written), on a load (the file as read), and on choosing a folder that already holds this device's copy.
- **Forgotten:** on choosing an empty folder or one holding a different copy, on saving beside another world's file, on a book's folder passing to its series, and on Disconnect.
- **After a merge that kept work of this device's,** the ancestor is still the folder's file: it is the last copy both held, and what this device kept is a change since it.

**The merge** (`mergeAgainst`). Each field is compared with the ancestor's record:
- **One side changed it:** that side's value is taken.
- **Both changed it to the same:** no conflict.
- **Both changed it differently:** a conflict, settled by the preference as before.
- **Set fields:** what either side added is in, and what either took out is out.
- **A field this record has never had here** (a default an import fills in) is taken as the other side has it, as the two-way merge always did.
- **A record the ancestor does not hold, or no ancestor at all:** the merge falls back to the time-based rule, unchanged. Every caller passes the ancestor: the Load panel, and the automatic pull.

**The plan** (`planSyncAction`, pure). From the folder's state:
- **in sync** → nothing;
- **never synced / local ahead** → push;
- **remote ahead** → pull if allowed, else wait;
- **conflict** → conflict copy, always.

**The look** (`autoSaveToFolder`).
- **One per world at a time:** a second look while one runs returns `busy`.
- **A refused write** (`SyncRevConflict`, another device writing in between) is planned again from a fresh look, once. A second refusal writes a conflict copy.
- **The pull is a merge against the ancestor,** and waits, changing nothing, where it can't be sure it's safe:
  - no ancestor;
  - pictures not yet arrived;
  - the preview finds anything to ask about.

**The triggers** (`useAutoFolderSync`):
- **When:** the world opens; the page is shown again (`visibilitychange`); the window gets focus; it comes back online. The existing 30 s after an edit stays, and only ever pushes.
- **When a pull may not happen:** while anything typed is owed to the store (`unsavedRescue`), or a field, text area or editable element has focus. A pull put off for that is tried again 20 s later.

**Opaque revs in the state.** A binding keeps the place's rev as last written or read (`lastPushedRev`). Where the place's rev is not a time (not a folder), whether the file moved is read from the rev, exactly. A folder still compares times, with their tolerance.

## Tests

**Unit**
- `threeWayMerge.test.ts`:
  - the slow-clock case, first shown losing B's work with the time alone, then keeping both against the ancestor;
  - only a field both changed is offered;
  - one side's change taken whatever the preference;
  - sets merged as sets;
  - the fallback for a record the ancestor lacks;
  - `mergeAgainst` on its own.
- `folderSyncState.test.ts`: `planSyncAction`, and rev-based state, including a rev changed with no change of time and a time changed with no change of rev.
- `folderSyncRoundTrip.test.ts`, over a folder and an in-memory place, each simulated device keeping its own ancestor and binding:
  - a device with no edits takes the newer copy, and both read in sync;
  - nothing is taken while writing, and it is taken at the next look;
  - nothing is taken without an ancestor;
  - **disjoint offline edits:** a conflict copy, nothing taken on its own, Load asking nothing, and convergence;
  - **the same field edited on both:** a conflict copy holding this device's value, the folder's file holding the other's, and Load asking about that field alone.
- `folderBinding.test.ts`: the world's own record now merges two fields changed apart, and still asks about one changed on both.

**Browser** — `e2e/folderAutoSync.spec.ts`:
- **Coming back pulls.** Showing the page again takes the newer copy without Load. Until then the panel says *Newer copy in folder*.
- **Writing holds it off.** Nothing is taken with a field focused or prose owed, and it is taken once neither holds.
- **Both moved: nothing automatic.** With edits on both sides, nothing is merged on its own, and Load doesn't list a name and a description changed apart. A description changed on both is asked about, with both values.

**Mutants:** see the PR.

## Found in review

The owner's review of #814 found five gaps, and the Codex review a sixth; each is reproduced in a test and fixed:

1. **An automatic pull could overwrite saved prose.** A scene's text is saved outside the journal (`setSceneText`), so the version sync compares never moved on a prose-only edit. Two consequences:
   - **The edit was never auto-saved:** a prose edit read as *Up to date* — true before #808 too.
   - **A later pull could replace it.** The preview also left prose out, and the merge took the newer text whatever Load chose.

   **Now:**
   - the version includes how many scene texts there are and when the latest was written, and auto-save watches them;
   - the preview lists prose both copies changed, as *Prose · the scene's title*;
   - Load's choice decides it.

   Writing logs, sprints and scene revisions are still outside the journal and the version: they are a record of the writing, not the book.
2. **A pull recorded the version it read after, not the one it loaded.** If another device wrote between the read and the record, the newer file looked agreed. The read copy now carries its version through the preview and the apply, for automatic pulls and Load.
3. **Another world's file could be pulled.** A valid `.pwk` of another world in the bound file's place was imported, creating that world here. The world's id is checked before anything is applied, as a series' already was. The store, the binding and the ancestor stay as they were.
4. **A field taken out here was put back.** In a sparse person record, a facet removed here (`isAlive`) came back from the ancestor when the other side changed something else. The ancestor is now read as the folder held it, without an import's defaults, so a field it had and this copy lacks is a removal. That removal stands unless the other side changed the field too, which is a conflict.
6. **An edit made while a pull read the folder was merged over** (the Codex review). The pull decided at its look, then read the file and its pictures. An edit made meanwhile was merged with the folder's copy, emptying its Undo. The version and the typing guard are now checked again just before the merge. A change in either puts the pull off. The merge reads and writes the store as one import, so what could still land in between is narrowed to that import's own reads.
5. **An edit made during an upload was counted as written.** The version was read after the file was written. It is now read before the world is collected for the file. This predates #808.

### The second review

The owner's second review found four more gaps in prose, each reproduced over both places and fixed:

7. **A prose edit stamped by a clock running behind didn't reach the folder.** The prose mark (row count and latest time) didn't move when an edit was stamped before another scene's latest time. Every write to `sceneTexts` now moves a per-world prose revision on this device (`proseRevision`, a Dexie hook that also catches clears, splits and imports). That revision went into the sync version, so no clock decided it. The third review replaced it with a fingerprint of the prose (11 below).
8. **The word count could come from the rejected draft.** It was merged as a field of its own. It's now recomputed from whichever text the merge keeps.
9. **Two first drafts of one scene were both kept, and never asked about.** Each device's first save mints its own row id. Prose is now matched by scene (`eventId`) in both the preview and the merge, keeping this device's row id, so the two drafts are a conflict and either choice leaves one row.
10. **A cleared scene came back.** Clearing deletes the row, and prose leaves no tombstone. Against the ancestor, a row the other copy lacks and this copy has unchanged was cleared there, and is now deleted here. One this copy rewrote meanwhile is a conflict, and the choice decides it. The reverse case, cleared here and rewritten there, is a conflict too.

### The third review

Three more, each reproduced over both places and fixed:

11. **A failed counter write hid an edit.** If `localStorage` refused the prose revision (`QuotaExceededError`), the prose was saved but sync read *Up to date*. The counter is gone. The sync version now carries a fingerprint of the prose itself: each scene's id and text, in scene order, hashed (FNV-1a, two seeds). It moves exactly when the prose differs, whatever wrote it, and no clock or second store can miss it. Reading every scene's text costs what auto-save's own watch already pays on each change.
12. **Two first drafts slipped past when one clock ran behind.** Where the last copy both held has no prose for the scene, both copies added theirs. They are now compared as two changes, and drafts that differ are asked about, whatever the clocks say.
13. **Settled first drafts were sent back and forth.** Each copy kept its own row id for the scene, so the two never compared the same, and each pull wrote the folder again. A prose row matched by scene now takes the other copy's id, deleting the row under the old one. Both copies converge on one id, and the next check reads *in sync*.

## Not done, and why

- **No automatic merge where both moved** — the owner's choice, so Undo is never emptied over work this device hasn't synced.
- **Undo is still emptied by any pull,** automatic or by Load, as it was by Load. Keeping it across a merge needs the journal to stay valid over records a merge rewrote. That's a change of its own.
- **No message after an automatic pull** beyond the panel and top bar saying *Up to date*: the app has no toast or notice system.
- **The ancestor is the whole world's file, without pictures:** about 1.2 MB for *Dracula*, measured on #807's listed file. Nothing smaller would let a merge compare every field.
