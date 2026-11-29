# UX expert run, 2026-11-29, part 3: Paper across the app, the phone and keyboard columns, and folder sync

Build: commit `ae2ca4f`, production build already served at `http://localhost:4203` (Library staged, e2e seam on).
Nothing was built. Part-way through, the session's worker restarted that server from the same `dist/`; every script launches its own empty profile anyway, so nothing measured depends on it. The gap-filling after the restart: the 360 sweep, phone dialogs, the selector, Structure and Map-tools keyboard checks. Scripts and screenshots are in
`/tmp/claude-0/-home-user-PlotWeave/0059390a-1dc2-55c6-9e96-a775864ab3c7/scratchpad/ux4c/`, called "scratch/" below.

This run covers the three gaps the 2026-11-23 run left:

1. **Paper everywhere.** Every rail screen and the main dialogs on a laptop in Paper, with text contrast measured.
2. **The phone and keyboard columns** for every rail screen.
3. **Folder sync**, driven for the first time.

**Sizes.**

- **Laptop:** 1280×800, and 1440×900 where stated.
- **Phone:** Playwright's iPhone 13 descriptor in Chromium: touch, `isMobile`. `matchMedia('(pointer: coarse)')` and
  `(hover: none)` both measured true. The viewport was set to 390×844 and to 320×640.

**Books.** *Dracula* is the large world: 27 chapters, 84 scenes and 25 characters. *Strange Case of Dr Jekyll and
Mr Hyde* is the small one, used for sync. *Middlemarch* is not in this Library: `__pwlibrary.install('Middlemarch')`
throws *No library book titled "Middlemarch"*.

**Theme.**

- **Paper on a world:** I set `world.theme = 'theme-paper'` through `__pwdb`, which the app applies as its own
  world theme does.
- **Paper as the app theme:** I set it through Settings → Theme → *App theme*, to cover the world selector and the
  Library.
- **Dark comparison:** the app default, Dark Slate.

**Contrast.** Computed colours, normalised through a canvas, using the method in `e2e/helpers/ink.ts`. One extension
(`scratch/lib.mjs`, `INK`): a translucent ground is composited over the first opaque ancestor rather than skipped.
Non-text figures (control borders, focus rings) come from `scratch/nontext.mjs` and `scratch/focus.mjs`.

Every figure below was printed by a script in scratch/. Where I worked a figure out from a token rather than
measuring it in place, I say so.

---

## What I covered

### Coverage ledger

| | means |
|---|---|
| ✓ | checked |
| ◐ | partly; what was left is in the notes |
| ✗ | not checked |
| n/a | the check does not apply |
| **m** | measured by script: overflow, clipping and target sizes, but I did not look at the screenshot |
| **s** | I also looked at the screenshot |

| Screen | Paper laptop (text contrast) | Paper non-text (borders, focus rings) | Phone 390 | Phone 320 (and 360: **m** on every rail screen) | 44px where promised | Keyboard: Tab walk and focus ring | Keyboard: reach every action | Escape / dialogs by keyboard | SR snapshot | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| World selector (app theme Paper) | ✓ (0 under AA) | ✓ | ✗ | ✗ | ✗ | ✓ 14 stops, every ring ≥3.86 | ✓ | n/a | ✗ | Selector is outside the rail. Phone not checked here; part 1 of 2026-11-23 did 390/360/320 |
| Library dialog (Paper) | ✓ (0 under AA) | ✓ (search box 1.39) | m (fits; ✕ 44) | m (fits; ✕ 44) | ✓ | ✗ | ✗ | ✗ | ✗ | Earlier runs covered its keyboard |
| Dashboard | ✓ | ✓ | m | m | ✓ | ✓ 45 stops | ✓ | n/a | ✗ | |
| Manuscript (book, Page) | ✓ | ✓ | m | m | ✓ | ✓ | ✓ (binder is a roving tree) | ✓ Export, Drafts, Find & replace | ✗ | |
| Manuscript at a chapter | ✓ | ✓ | m | s | ✓ | ✓ | ✓ | ✓ | ✗ | |
| Calendar | ✓ | ✓ | m | s | ✓ | ✓ | ✓ | ◐ chip → panel loses focus | ✗ | |
| Structure | ✓ | ✓ | m | m | ✓ | ✓ | ✓ | ✓ template picker: Enter opens, ↓ moves, Escape closes and returns focus | ◐ picker named *Structure template Three-Act* | |
| Characters roster | ✓ | ✓ | m | m | ✓ | ✓ | ✓ | ✓ Add Character, Generate | ✗ | |
| Character detail (all tabs on Paper) | ✓ | ✓ | m | s | ✓ | ✓ | ✓ | n/a | ✗ | |
| Maps | ✓ | ✓ | s | s | ✓ | ✓ | ✓ | ✓ *Map tools* menu: ↓ opens on its first item, ↓ moves, Escape closes and returns focus. ◐ location panel | ✓ filter bar | |
| Items, item detail | ✓ | ✓ | s | s | ✓ | ✓ | ✓ | ✓ Add Item | ✗ | |
| Relationships | ✓ | ✓ | m | s | ✓ | ✓ | n/a (graph is out of the Tab order by design) | ✓ New Relationship | ✗ | |
| Family | ✓ | ✓ | m | m | ✓ | ✓ | ✓ | n/a | ✗ | |
| Arc | ✓ | ✓ | m | s | ✓ | ✓ | ✓ (roving grid) | n/a | ✗ | |
| Lore, lore page | ✓ | ✓ | m | m | ✓ | ✓ | ✓ | ◐ *New page* drops focus | ✗ | |
| Factions, faction panel | ✓ | ✓ | m | m | ✓ | ✓ | ✓ | ◐ panel never takes focus | ✗ | |
| Knowledge, fact panel | ✓ | ✓ | m | s | ✓ | ✓ | ✓ | ◐ New Fact inline | ✗ | |
| Research | ✓ | ✓ | m | m | ✓ | ✓ | ✓ | ✓ Add research | ✗ | |
| Settings (all sections) | ✓ | ✓ | m | s (Cloud Sync) | ✓ | ✓ | ✓ | ✓ Disconnect confirm | ✓ Cloud Sync | |
| Search palette | ✓ | ✓ | m (full width) | m | n/a | ✓ | ✓ | ◐ Escape loses focus | ✗ | |
| Help | ✓ | ✓ | m (✕ 16×16, UX-6-18) | ✗ | ✗ (not promised) | ✓ | ✓ | ✓ | ✗ | |
| Writer's Brief | ✓ | ✓ | m (✕ 44) | m (✕ 44) | ✓ | ✗ (focus never enters) | ✗ | ✗ (UX-6-12) | ✗ | |
| Continuity Checker | ✓ | ✓ | m (✕ 16×16, UX-6-18) | ✗ | ✗ (not promised) | ✓ | ✓ | ◐ Escape loses focus | ✗ | |
| Recent changes | ✓ | ✓ | m (✕ 44) | ✗ | ✓ | ✗ (focus never enters) | ✗ | ✗ (UX-6-12) | ✗ | |
| **Cloud Sync** (bound, every state) | ✓ | ✓ | n/a: no phone has the picker | s (unsupported path, 390 and 320) | ✓ | ✓ | ✓ | ✗ Load preview fails (UX-6-2) | ✓ | |
| **Load preview** | ✓ (Paper; OS light and OS dark) | ✓ | n/a | n/a | n/a | ✗ (UX-6-2) | ✗ | ✗ | ✓ | |

**Not covered in this part:**

- **Light-theme states other than Paper**, and dark themes other than Dark Slate. Exceptions: Gothic, Cosy and Noir
  tokens were measured by `scratch/tokens.mjs`.
- **Phone at 360.** Measured by script on every rail screen, but I did not look at the screenshots.
- **Phone dialogs at 320.** Only Search, the Brief and the Library were measured.
- **The Add Character dialog on a phone:** it fits at 390 (358×394), but its ✕ was not measured.
- **Empty states and reading mode on Paper.**
- **Series folder sync.**

---

## Findings

Ranked by what each costs the person using the app. The ids are `UX-6-n`, since part 1 of this run uses `UX-4-n`.

### UX-6-1 — high — Choosing a folder that already holds this world overwrites the other device's newer copy

**Where.** Settings → Cloud Sync (guide: *Cloud Sync*).

**What I did.** 1280×800, Paper, *Jekyll and Hyde* (`scratch/sync5.mjs`, step h).

1. Bound a folder, saved, then pressed **Disconnect**. The file stays, as the confirm promises.
2. Rewrote the file as another device would: changed `world.description` to `OTHER DEVICE WORK` and changed a
   character's description.
3. Pressed **Choose sync folder…** on the same folder.
4. Added one revision task.
5. Waited 36 seconds.

**What I expected.** The guide says *"Kathala never overwrites the folder's copy behind your back."* This is the
ordinary way to set up a second machine: the world is on both, and the second machine chooses the shared Dropbox
folder.

**What happened.**

- **The panel said something false.** It read *"Not saved yet — This world has not been written to the folder
  yet"*, with a plain **Save**, not *Save over*, and the file sitting right there.
- **Auto-save then wrote over the folder's file.** Afterwards it held `world.description = "A London lawyer,
  troubled by a…"` (this device's) and the character's local text. The other device's edits are gone.
- **The chip said it was safe:** *Backed up just now*.
- **No conflict copy was made.**

**Mechanism.**

- `handleChooseFolder` (`CloudSyncPanel.tsx`) saves a binding with `lastSyncedAt: 0` and no `lastSyncedSeq`.
- So `resolveFolderSyncState` returns `'never-synced'`, whatever the folder holds: `folderSyncState.ts`,
  *"if (lastSyncedSeq === undefined …) return 'never-synced'"*.
- `canAutoPush('never-synced')` is true, so `autoSaveToFolder` calls `pushWorldToFolder` 30 seconds after the next
  edit.

Nobody ever reads the existing file before that first write.

**Who it costs.** Everyone using sync across two machines: the case the feature exists for. The loss is silent.

### UX-6-2 — high — The Load preview is a dead end: too tall to close on a laptop, and not a dialog

**Where.** Settings → Cloud Sync → **Load** (guide: *Cloud Sync*, *Smart merge*).

**What I did.**

- **Mouse:** *Dracula* at 1280×800. Save, then Load with nothing changed (`scratch/sync8.mjs`).
- **Keyboard:** *Jekyll* at 1280×800 (`scratch/sync2.mjs`, step D). Focused **Load**, pressed Enter, then Tab six
  times, then Escape.

**What I expected.** A dialog that fits the screen or scrolls, takes focus, keeps Tab inside it, closes on Escape,
and always offers **Cancel**.

**What happened.**

- **It does not fit, and it cannot be scrolled.** The panel is 914px tall in an 800px window: its top is at −57 and
  its bottom at 857. The title *Load from folder* is above the screen; **Replace all** and **Cancel** start at y=804,
  below it.
  - The overlay is `fixed inset-0 flex items-center` with `overflow: visible`, so it does not scroll. A mouse wheel
    over it left the top at −57.
  - So a mouse user cannot cancel. The only button on screen that acts is **Smart merge**.
  - At 1440×900 Cancel just fits (y 854–886).
  - Screenshot: `scratch/sync-16-Dracula-noop-preview.png`.
- **It is not a dialog.**
  - `document.querySelectorAll('[role=dialog]')` counted 0.
  - Focus was not inside it after opening.
  - Tab went *Change folder → Disconnect → Export a .pwk copy…*, all on the page behind, before reaching *Most
    recent*.
  - **Escape did nothing**: *"after Escape, preview still open? true"*.
  - Snapshot: the dialog's `ariaSnapshot()` starts at `heading "Load from folder"`, with no dialog role and no name.

**Mechanism.** `LoadPreviewDialog.tsx` is a hand-made `<div className="fixed inset-0 z-50 …">`. It has no `role`,
no focus handling, no Escape handler and no `max-h`/`overflow-auto`, where every other dialog in the app uses
`components/ui/dialog.tsx`.

**Who it costs.**

- Mouse users on a 1280×800 laptop, whenever a world has a few conflicts. Six rows were enough.
- Keyboard and screen-reader users, everywhere.

### UX-6-3 — high (Paper) — Continuity Checker warnings at 1.30:1, and dark-theme palette colours across the app on Paper

**Where.** Continuity Checker, plus every screen with a red, green, amber, indigo or sky 300/400 text (guide: *World
settings → Theme*, *"If you would rather write on a light desk, pick Paper"*).

**What I did.** Opened each screen and dialog on *Dracula* with the world on Paper at 1280×800, and measured every
text node (`scratch/paper.mjs`, `scratch/dialogs.mjs`, `scratch/sync2.mjs`, `scratch/sync4.mjs`).

**What I expected.** AA (4.5:1) text on Paper. Part 6 fixed exactly this for the dashboard's amber-500 (UX-2-10).

**What happened.** On `rgb(253,253,251)` (Paper's card) unless another ground is given:

| Where | Text | Colour seen | Ratio |
|---|---|---|---|
| Continuity Checker, every warning's title (*"Arthur Holmwood learns …"*), 12px | amber-300 on its amber-tinted card `rgb(252,242,226)` | `rgb(255,210,48)` | **1.30** |
| Continuity Checker header, *53 warnings*, 12px | amber-400 on `rgb(253,233,201)` | `rgb(255,185,0)` | **1.45** |
| Cloud Sync panel, *Newer copy in folder* (the state that needs you) | amber-400 on `rgb(245,233,215)` | | **1.44** |
| The top-bar backup chip, *Newer copy in folder* (at 1440) | amber-400 | | **1.69** |
| Factions cards, *1 allied* / *1 hostile*, 10px | emerald-400 / red-400 | | **1.75** / **2.84** |
| Lore cards, *From ch. 1*, 10px | indigo-300 on `rgb(230,229,252)` | | **1.62** |
| Writer's Brief: *WANT*, faction tag, *NEW* | blue-400, a faction's colour, indigo-400 | | **2.36**, **2.13**, **2.25** |
| Character Goals tab, *Want* | blue-400 on `rgb(232,241,251)` | | **2.23** |
| Characters roster, a dead character's *deceased* | red-400 × the card's `opacity-60` | | **1.90** (dark theme 2.85) |
| Load preview, *+1 new* | green-500 on `rgb(245,243,239)` | | **2.00** |
| Structure, *Act 1* / *Act 3* labels and chips, 9–11px | fixed `hsl(200,70%,55%)` / `hsl(15,75%,58%)` (`storyBeats.ts beatActColor`) | | **2.49** / **2.96** (Act 2 is 3.82; on the dark theme 4.31) |

**Measured from tokens on Paper's card** (`scratch/tokens.mjs`): red-300 1.88, amber-400 1.69, emerald-400 1.90,
green-400 1.75, blue-400 2.59, sky-300 1.64, yellow-400 1.55, orange-400 2.33. The same colours are 5.4–11.6:1 on
Dark Slate, Gothic and Cosy.

**Mechanism.**

- Text colours are written as Tailwind palette classes tuned for a dark ground, with no Paper override. `index.css`
  maps none of them.
- I count 182 uses of `text-{red,green,emerald,amber,yellow,sky,blue,indigo,violet,purple,rose,orange,…}-{200,300,400}`
  in 60 `.tsx` files. Some are icons, where 3:1 applies.
- UX-2-10's fix moved amber-**500** to the `--warning` token and stopped there. The Checker's own titles are
  `text-amber-300` / `text-red-300` (`ContinuityChecker.tsx:122`). `FolderSyncIndicator` and `CloudSyncPanel` use
  `text-amber-400`.

**A closed fix that held only narrowly.** UX-2-10 is closed, and its own instance passes (`--warning` measures
4.96). But the class of fault it named is open on the screen the guide sends you to for continuity: the Checker's
warnings are the least legible text in the app on Paper.

**Who it costs.** Everyone on Paper. Paper is the guide's answer for anyone who needs a light page.

### UX-6-4 — med-high — **Replace all** replaces with one click, no confirm and no undo

**Where.** The Load preview (guide: *Replace all overwrites the local world*).

**What I did.** *Jekyll*, conflict state, with one local revision task the folder did not have (`scratch/sync3.mjs`,
step 4). Pressed **Replace all**.

**What happened.**

- No confirm appeared: 0 dialogs.
- The task went: 1 → 0.
- The Undo button then read *"Nothing to undo — importing or generating starts a fresh history"*.

**Why it is costly.**

- In the conflict state the local work survives only in the conflict copy, as of the last auto-save. Anything after
  that is gone.
- In the *Unsaved changes* state, **Load** is still enabled, and **Replace all** loses everything since the last
  save, with no copy anywhere.
- The button sits beside **Cancel**, filled red, and does not say what it replaces.

This is the only destructive act in the app I found that neither confirms nor undoes: D-8 / UX-3-22 made deletes
speak with one voice.

**Mechanism.** `onReplace={() => handleApplyLoad('replace')}` goes straight to `applyWorldImport(…, 'replace')`,
which resets the journal.

**Who it costs.** Everyone who uses Load.

### UX-6-5 — medium — Disconnect's confirm button says **Delete**, under a sentence saying nothing is deleted

**Where.** Cloud Sync → **Disconnect**.

**What happened.** The snapshot reads: `dialog "Disconnect folder sync?"`, then *"…The file in the folder is not
deleted…"*, then `button "Cancel"`, `button "Delete"`, `button "Close"`. Screenshot:
`scratch/sync-14-disconnect-confirm.png`.

A writer about to unbind their backup is asked to press a red **Delete**, and the most cautious ones will not.
Escape on this confirm works properly: it closes the confirm only and returns focus to **Disconnect**.

**Mechanism.** `ConfirmDialog`'s `confirmLabel` defaults to `'Delete'` (`ConfirmDialog.tsx:19`), and
`CloudSyncPanel` does not pass one.

**Who it costs.** Everyone, and a screen reader hears exactly "Delete".

### UX-6-6 — medium — Edits to the world itself never reach the folder, while the chip says *Backed up*

**Where.** Settings (Theme, and by mechanism name, description, cover, calendar, targets), together with Cloud Sync.

**What I did.** *Jekyll*, bound and up to date (`scratch/sync5.mjs`, step i). Picked the **Noir** theme card. The
database showed `theme: 'theme-noir'`. Waited 36 seconds.

**What happened.**

- The file still had `world.theme = 'theme-paper'`.
- The panel said *Up to date: the folder holds the same version as this device*.
- The chip said *Backed up just now*.

The edit reaches the folder only when some unrelated journalled edit happens to trigger a save.

**Mechanism.**

- Folder state compares journal sequence numbers (`syncVersion` → `latestSeq`).
- `updateWorld` (`useWorlds.ts:75`) writes `db.worlds` directly, outside `withJournal`, and `'world'` is not an
  `OperationEntity`.
- So `useAutoFolderSync` fires, but `autoSaveToFolder` reads `in-sync` and returns.

**Not measured individually:** the world's name, description, cover and calendar. They go through the same
`updateWorld`.

**Who it costs.** Anyone whose last act before a disk or browser loss was a world setting. The chip tells them it
is safe.

### UX-6-7 — medium — The sync panel and the chip each tell their own time

**What I did and saw** (`scratch/sync1.mjs`, `scratch/sync5.mjs`):

- **The panel is frozen while it is open.**
  - With the panel open, another device wrote the file. 22 seconds later the chip said *Newer copy in folder*, and
    the panel beside it still said *Up to date — The folder holds the same version as this device*
    (`scratch/sync-15-chip-vs-panel.png`).
  - With folder permission lost, the chip said *Backup paused* and the panel said *Up to date*. The panel has no
    "lost access" state at all.
- **One refused permission disables Save and Load until a reload.**
  - After the permission request is refused, the panel says *"Folder access denied — click "Change folder" to
    re-select it"*.
  - **Save** and **Load** are then both `disabled`: `isDisabled()` gave true and true.
  - Only reloading the page re-enabled them.
  - Mechanism: `syncState` is set to `'error'`, and both buttons are `disabled={syncState !== 'idle'}`.
- **The chip lags every action by up to 20 seconds.**
  - Right after a successful **Save** the chip still said *Not backed up*, with the tooltip *"This world exists only
    in this browser"*. It changed after about 20 seconds.
  - After **Disconnect** it went on saying *Backed up just now*.
  - Mechanism: `FolderSyncIndicator` polls every `POLL_MS = 20_000`, and Save, Load and Disconnect do not tell it.

**Who it costs.** Everyone. It is exactly the moment someone glances at the chip to check that they are safe.

### UX-6-8 — medium — The Load preview reports changes and conflicts that do not exist

**What I did.** Saved, then immediately pressed **Load** with nothing changed anywhere (`scratch/sync4.mjs` step a,
and `scratch/sync7.mjs`).

**What happened.**

- **On *Jekyll*:** *Characters ~1 updated*, then *Changed in both copies — Character · Edward Hyde — Revealed As:
  Yours `[object Object]` / Theirs · kept `[object Object]`*.
- **On *Dracula*:** *~4 updated*, with six such rows: *Name Changes* and *Aliases From* for Arthur, Dracula, Lucy and
  Mina, every value shown as `[object Object]`.
- **One-sided changes are labelled "Changed in both copies".** When the other device changed one character's
  description and this device did not, the row still sat under that heading (`scratch/sync2.mjs`).
- **Bookkeeping is offered as a choice.** *Version: Yours 1 / Theirs 2* appeared as its own conflict to decide.
- **The note under Smart merge never changes.** *"Keeps your newer local edits"* stays the same after choosing
  **Use theirs**.

**Mechanism.** `mergeRecords` (`mergeFields.ts`) compares with `sameScalar`, which is `===`. That comparison is
false for any object, or array of objects, after a JSON round trip. There is no base copy, so a field that differs
is called "changed in both". `version` is not excluded the way `updatedAt` is. `show()` in `LoadPreviewDialog`
renders an object as `String(value)`.

**Who it costs.** Everyone who loads. The three choices are meaningless when the list is noise, and the noise is
exactly what makes the preview too tall (UX-6-2).

### UX-6-9 — medium — Some colours follow the computer's light/dark setting, not the theme

**What I did.** Opened the Load preview on Paper twice: once with the browser's colour scheme light, once dark.

**What happened.** *"Changed in both copies"* measured `rgb(225,113,0)` at **2.87:1** with the OS light, and
`rgb(255,185,0)` at **1.54:1** with the OS dark. Same theme, same file.

**Mechanism.** Tailwind v4's `dark:` variant is `prefers-color-scheme`, and `index.css` declares no
`@custom-variant dark`. There are 16 lines with `dark:` (17 utilities) in `NotesPanel`, `Readers`, `ChangesDialog`,
`BringInEdits`, `LoadPreviewDialog`, `DraftsDialog` and `FindReplaceDialog`.

The guide says *"Kathala does not follow your system's light/dark setting on its own"*. These do.

**Figures from tokens** (`scratch/tokens2.mjs`). Both halves fail somewhere:

- **On Dark Slate with the OS light:**
  - emerald-700 is 3.12:1;
  - sky-700 (*⇄ Moved* in Changes) is 2.86:1;
  - red-600 (a note's Delete) is 3.51:1.
- **On Paper with the OS dark:** amber-400 is 1.69:1 and emerald-400 is 1.90:1.
- **On Paper with the OS light:** amber-600 is 3.14:1, still under AA at 11px.

**Who it costs.** Everyone whose operating system's appearance does not match their theme: a dark theme on a light
Windows, or Paper on a dark Mac.

### UX-6-10 — medium — On the chapter bar, every chapter after the cursor is 1.8:1, in every theme

**Where.** The chapter bar, on every screen.

**What I did.** Measured the bar's labels on *Dracula* with the cursor at Ch. 1 and at Ch. 11.

**What happened.** Each later chapter's *"12 · Dr Seward's Diary"* label, at 8.96px, measures **1.77:1** on Paper
and **1.80:1** on Dark Slate. With the cursor at Ch. 1, which is where a world opens, that is every chapter but one:
`scratch/bar-paper.png`, at 2×.

**Mechanism.** `TimelineScrubber.tsx:48`: `opacity = … (!isActive && !isPast) ? 0.42 : 1` on the whole segment.
UX-1-18 took away the number's extra 0.6 fade and left this one.

In reading mode, the gate already hides unreached titles. In writing mode these are live, clickable labels.

**Who it costs.** Everyone, on every screen. It is worst for low vision.

### UX-6-11 — medium — Phones: on Maps the chapter bar's scene steppers cannot be tapped

**What I did.** iPhone 13 touch emulation at 390 and 320 (`scratch/bar2.mjs`, `scratch/bar3.mjs`).

**What happened.**

- **Maps, 390.** *Previous scene in this chapter* and *Next scene in this chapter* sit at x 347–391. *Later
  chapters* sits at x 353–397, on top of them. `elementFromPoint` at either stepper's centre returns *Later
  chapters*, and a tap on *Next scene* left the cursor on `dracula-event-1`.
- **Maps, 320.** Play, speed, compare, clear and hide take x 6–230. The scene's name is cut ("Eastward by F") and
  neither stepper nor any chapter is on screen at all. Screenshot: `scratch/bar-320-maps.png`.
- **Maps, 360.** The same steppers sit at x 347–391 and *Later chapters* at x 353–397, past a 360px screen, inside the bar's `overflow: hidden`. Neither can be reached.
- **Every other screen, 390 and 320.** The track shows at most one partial chapter. The top bar's cursor steppers
  still work, so the cursor can still be moved.

**Mechanism.** The bar's left cluster is fixed-width, at 44px per button. On Maps it gains Play and Speed, and the
track and its scroll buttons get what is left.

**Who it costs.** Phone users on Maps: the screen whose story playback the bar drives.

### UX-6-12 — medium — The Writer's Brief and Recent changes say they are modal but never take focus

**What I did.** 1280×800, keyboard only (`scratch/kbdlg2.mjs`). Focused the top-bar button, pressed Enter, then Tab.

**What happened.**

- **Writer's Brief.**
  - `role="dialog" aria-modal="true"`, and focus stayed on the opener.
  - Tab went *Continuity Checker → Help → Dashboard → Manuscript …*: the page behind a backdrop that dims it.
  - Escape closed it, and focus went to whatever Tab had reached (*Maps*).
- **Recent changes:** the same, going *Search → Writer's Brief → … → Manuscript*.
- **Search palette and Continuity Checker** do take focus. Escape then leaves focus on `<body>` instead of the
  opener.

**Mechanism.** `useFocusTrap` (`src/lib/useFocusTrap.ts`) only wraps Tab at the edges when focus is already inside.
It never moves focus in. The Brief relies on it alone.

**Not as recorded.** Part 3 of the 2026-11-23 run said *"the Brief and the Checker … move focus into themselves"*.
For the Brief I measured that it does not. Help, which UX-3-14 fixed to be "a dialog, as the Brief is", does take
focus: *Close help*.

**Who it costs.**

- Keyboard users.
- Screen-reader users, who are told the page is inert while focus is on it.

### UX-6-13 — low-medium — Text fields are outlined at 1.3–1.4:1

**What happened.** Every search box (Characters, Items, Lore, Factions, Knowledge, Research, the Library), the Add
dialogs' fields, the chapter panel's *Word goal* and the dashboard's *A new task*: the border measures **1.30–1.39:1**
against its ground on Paper, and **1.34:1** on Dark Slate. Most have no fill difference either (1.00–1.06). A field
is identified only by its placeholder.

**Mechanism.** The `--input` and `--border` tokens: Paper `38 18% 84%`, Dark Slate 1.34. Gothic is 1.50, Noir 1.58,
Cosy 1.67.

**Who it costs.** Low-vision users, against WCAG 1.4.11.

### UX-6-14 — low-medium — The chosen dramatic tension is white on yellow

**What happened.** The pressed tension level (scene panel) is `#fff` on `var(--tension-n)`, at 10px:

| Theme | Level 1 | Level 2 | Level 3 | Level 4 | Level 5 |
|---|---|---|---|---|---|
| Dark Slate | 3.81 | 1.76 | 1.78 | 1.71 | 4.70 |
| Paper | 7.40 | 3.80 | 3.84 | 3.68 | 8.67 |
| Cosy (every level) | ≈2 | ≈2 | ≈2 | ≈2 | ≈2 |

**Mechanism.** `SceneFields.tsx` `TensionField`: `color: '#fff'` is hard-coded. The status pills beside it use a
per-theme `--status-ink` and pass (5.7–10.5).

**Who it costs.** Everyone who rates tension, worst on the default theme.

### UX-6-15 — low-medium — The map's filter toggles have no on/off for a screen reader, and "off" looks disabled

**What happened.**

- **No state.** `ariaSnapshot` of the filter bar: `button "Characters"`, `button "Trails"`, `button "Labels"`,
  `button "Journeys"`, `button "Locations"`. There is no `[pressed]` on any of them, though three are on and one is
  off.
- **"Off" is drawn as disabled.** An off toggle is drawn `opacity-50`: *Journeys* measures 2.07:1 on Paper and
  2.64:1 on Dark Slate, though it is enabled.
- **The Load preview has the same gap.** *Most recent / Keep mine / Use theirs* mark the choice by fill only, with
  no `aria-pressed`.

**Mechanism.** `MapFilterBar.tsx:66–67` (`inactiveBtn … opacity-50`), and no `aria-pressed`.

**Who it costs.** Screen-reader users; low-vision users.

### UX-6-16 — low — Narrow phones: controls clipped or covered

- **Arc at 320 and 360.** The toolbar's last button, **PNG**, runs from x=306 to 364, past a 320px and a 360px screen, inside an
  `overflow: hidden` row. It cannot be reached (`scratch/ph320-arc.png`).
- **Relationships at 320 and 360.** The floating *Factions* toggle (x 222–305 at 320, 262–345 at 360) covers the
  right of **Generate with AI** (x 155–286), whose label reads "Genera…" (`scratch/ph320-relationships.png`).
  At 390 they do not overlap.
- **Character detail at 320.** *Never on stage* wraps a word to a line beside its checkbox (cosmetic).

### UX-6-17 — low — De-emphasis below AA in the Arc and the roster

- **Arc.** A carried-forward cell (`opacity-50`) measures 2.0:1 on Paper and 2.7:1 on Dark Slate. A dead and
  carried cell measures 1.4:1 on Paper, for text such as *"Dies as a human and begins the transition…"*. The
  chapter subtitles are `opacity-75`, 3.26:1 on Paper.
- **Roster.** A dead character's card is `opacity-60`: name 2.48:1 on Paper.
- **Why low.** The dimming is deliberate (ARC-2), and an `sr-only` *Carried forward* is present. Filed because the
  carried text is still information a person reads.

### UX-6-18 — low — Small touch targets the app does not promise to enlarge

Measured on touch at 390 (`scratch/phone.mjs`).

**Where the app promises 44px, it delivers.** Every control with a `pointer-coarse:` class or `.pw-tap` measured at
least 44px. The script's "promised but smaller" list was empty on all 17 routes.

**Not enlarged:**

| Control | Size on touch |
|---|---|
| Dashboard, each plot thread's and motif's *Attach scenes* and *Delete thread* | 14×14, 26px apart |
| The backup suggestion's *Choose a folder* / *Export a copy* | 83×16 |
| Calendar scene chips | 34×19 |
| A character's *Open in the family tree* | 127×16 |
| Settings, Prose checks number fields | 64×22 |
| **Help's ✕** (*Close help*) and **the Continuity Checker's ✕**, at 390 | **16×16**, with no `::after` and no `pw-tap`. The Brief's, Recent changes' and every shared dialog's ✕ are 28×28 with a 44×44 overlay (`scratch/close.mjs`, `scratch/close-Help.png`). On a phone, with no Escape key, the ✕ is how you leave Help |

### UX-6-19 — low — Sync wording and smaller behaviour

- **The panel's blurb contradicts auto-save.** It says *"Kathala only reads or writes when you tell it to"*.
  Auto-save writes 30 seconds after an edit; I measured it (*Saving — last just now*, then a new file time). The
  blurb also opens the panel on phones, where it then says the browser cannot do it.
- **The suggestion outlives what it asked for.** The no-picker suggestion *"Keep a copy of this world somewhere
  safe"* is still on the dashboard straight after its own *Export a copy* downloaded the `.pwk`. Its condition
  ignores `lastExported`.
- **Choosing a folder drops focus.** It replaces the button and leaves focus on `<body>`.
- **New lore pages and calendar chips drop focus too.** *New page* (Lore) opens the new page with focus on `<body>`,
  not the title. A calendar chip opened by Enter shows *The open chapter* and leaves focus on `<body>`.

---

## The guide out of step

| Id | Guide says | App does | Which is wrong |
|---|---|---|---|
| G-1 | *Cloud Sync*: "Kathala never overwrites the folder's copy behind your back." | It does, on the first binding to a folder that already holds the world (UX-6-1). | The app. |
| G-2 | *Cloud Sync*, state table: **Both changed**, "see below". | Panel: *Saved to a conflict copy*. Chip: *Conflict copy saved*. A fifth state, *Not saved yet*, is not in the table. | The guide: its table should use the app's words and list *Not saved yet*. |
| G-3 | "If Kathala has lost permission … the indicator says **Reconnect folder** — … until you re-grant access from World Settings." | The chip says **Backup paused**. The panel shows *Up to date* and has no re-grant control: **Save** asks for permission again, and a refusal disables Save and Load until a reload (UX-6-7). | Both. The guide's label is stale, and the panel does not offer what the guide sends you there for. |
| G-4 | "Where both copies changed one, Kathala shows you the two versions side by side." | It shows every differing field, one-sided ones and unchanged objects included (UX-6-8). | The app. |
| G-5 | "**Disconnect** removes the binding without deleting the file." | True, but its confirm button is **Delete** (UX-6-5). | The app. |
| G-6 | *Theme*: "Kathala does not follow your system's light/dark setting on its own." | 17 `dark:` utilities do (UX-6-9). | The app. |
| G-7 | *Theme*, Paper: "the pacing curve, the status pills, your cast, the dashboard's warnings and a delete's red darkened to read on a pale page". | True of those. The Checker, Factions, Lore, Brief, Structure acts and the sync warnings are not darkened (UX-6-3). | The app. The sentence is accurate but reads as "Paper is safe". |
| G-8 | The panel's own text: "Kathala only reads or writes when you tell it to." | Auto-save, which the guide describes correctly. | The app's text. |

---

## What I only suspect

- **The Page may not follow a chapter address reached by a hash change.** Going from `#/…/manuscript` to
  `#/…/manuscript/dracula-chapter-11` by `page.goto` showed the chapter panel for Ch. 11 over a Page scrolled to Ch.
  1's *Eastward by Rail*, at both 1280 and 320. Loaded directly, the same address opens at *Bersicker Escapes*. I did
  not try the in-app route, a binder click; that would settle whether a person meets this.
- **Permission loss in a real browser.** I made `queryPermission` return `'prompt'` and `requestPermission` return
  `'denied'`/`'granted'` with a wrapper. Whether Chrome actually drops permission between sessions, and how its prompt
  reads from the **Save** gesture, needs a real Chrome profile and a restart.
- **The theme cards' focus ring.** The Tab walk measured 2.91:1 on Settings' theme cards. That was taken 60ms after
  Tab, during the card's `transition-all`. The class is `ring-2` in `--ring`, 5.2:1 on Paper, so I believe it passes
  and have not filed it.

---

## Folder sync: what was substituted, and what is still unverified

**Substituted**, in an init script (`scratch/synclib.mjs`, `PICKER`):

- **`window.showDirectoryPicker`** returns `navigator.storage.getDirectory()` → `getDirectoryHandle('KathalaSync',
  {create: true})`: an origin-private (OPFS) directory, named *KathalaSync* in the panel. Headless Chromium has
  `showDirectoryPicker` natively but no one to answer it.
- **`FileSystemHandle.prototype.queryPermission` / `requestPermission`** are wrapped so that a `localStorage` flag can
  make them answer `'prompt'` and `'denied'`/`'granted'`. Otherwise they are the real OPFS answers, which are
  `granted`.
- **"Another device"** is a page script that reads the `.pwk` from OPFS, edits the JSON, waits 2s so that
  `lastModified` moves past the 1.5s tolerance, and writes it back with `createWritable`.
- **"No picker"** (the phone and Brave path) is `delete window.showDirectoryPicker`.

**Exercised for real** (the app's own code against a real `FileSystemDirectoryHandle`):

- Choose, then Save: 147ms on *Jekyll*, 264ms on *Dracula*; the file is 336 KB.
- Auto-save after a journalled edit, with the chip at *Saving — last just now* and then *Backed up just now*.
- Remote-ahead detection, and the Load preview.
- Smart merge: it brought in a new character and the remote description.
- A conflict copy written beside the folder's file: `Strange_Case_of_Dr_Jekyll_and_Mr_Hyde (conflict copy
  2026-11-29 1932).pwk`, with the original untouched.
- Replace all; the Disconnect confirm; *Backup paused*.
- Export, and *Copy exported*. On the phone path the export downloaded and the suggestion stayed.
- The dashboard suggestion showing, and going once a folder is bound.

**Unverified on a real folder:**

- **The picker itself:** its dialog, its "allow edit" prompt, and choosing a folder inside a Dropbox, OneDrive or
  Drive client.
- **Permission across a browser restart.**
- **Timestamps:** whether a sync client rounds `lastModified` or rewrites the file, and so triggers *Newer copy in
  folder* falsely, or masks a real change inside the 1.5s tolerance.
- **The conflict copy in a client,** and a client's own conflicted-copy files beside it.
- **Writes on a slow disk or network drive,** or while a client holds the file.
- **The Electron build.**
- **Series files (#698).**

---

## What worked

- **Paper is mostly clean.** The world selector and the Library on an app-wide Paper, Settings in full (every
  section), Help, Search, Recent changes, Export, Find & replace, Drafts, every character-detail tab, item detail,
  Calendar, Family, Knowledge, Research, the Cards view and Writing progress all measured **0 texts under AA**, apart
  from the shared chapter bar (UX-6-10). UX-2-10's `--warning` (4.96:1), UX-2-26's tab counts and UX-3-6's
  relationship canvas all held.
- **Focus is visible on Paper everywhere I tabbed.** That is 17 routes × 45 Tab stops. Each measured ring or outline
  was ≥5:1 against its ground; `--ring` is 5.2–5.5:1 on Paper.
- **Every action on the rail screens is reachable from the keyboard.** The only pointer-only targets were the
  binder (a roving tree), the Arc grid (a roving grid) and the relationship graph (out of the Tab order by design, as
  the guide says).
- **These dialogs behave:** Add Character, Add Item, New Relationship, Add research, Export, Drafts, Find & replace,
  Generate with AI and Help each take focus, keep all 25 Tab presses inside, close on Escape and return focus to
  their opener.
- **The touch promise holds.** No control marked for 44px measured under it, and no rail screen scrolls sideways at
  390 or 320.
- **Sync's conflict-copy design does what it says.** When both sides changed, the folder's file was left alone and
  this device's work went to a dated side file. The chip said *Conflict copy saved*, with the guide's explanation in
  its tooltip. Saves are fast, and the no-picker path on a phone ends in a working `.pwk` download.
