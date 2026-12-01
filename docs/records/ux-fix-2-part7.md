# Second UX fixes, Part 7: maps, family and research behaviours

Part 7 of `ux-expert-fixes-plan-2.md`.

**Findings:** UX-5-5, UX-5-6, UX-5-12, UX-5-16, UX-5-17, UX-4-10 (D-7), UX-4-14 and UX-4-19. Also two found by
Part 0: UX-P0-1 (the desktop app cannot open a research PDF) and UX-P0-2 (the Page ignores a chapter address it did
not make).

## Re-measured first

Each mechanism in the findings was confirmed in the code at `5aee635` before anything changed. Each is also held by a
test that fails without its fix (*Mutants*, below).

| Finding | Mechanism, confirmed |
|---|---|
| UX-5-5 | `RouteDetailPanel` kept name, type and notes in state, and wrote them only in `handleSave`. The region panel was the same. |
| UX-5-6 | **On the map** listed `allLayers.filter(isTreeVisible)`, which keeps only a building's representative floor. Floors share the building's `name`. |
| UX-5-12 | The Escape that cleared `measureResult` was attached only while `canvasClickMode` was true. The result sat at `z-[600]`, over the drawing HUD's `z-[580]`. |
| UX-5-16 | The Map Layers row was current only for `layer.id === activeLayerId`. The top bar's crumb said `mapLayer.name`. |
| UX-5-17 | The route and region confirms said *cannot be undone*. `deleteMapRoute` and `deleteMapRegion` go through `journalDelete`. |
| UX-4-10 | The rule change wrote `{ rule }` only, and `successionLine` for `byHand` reads `s.line`, which was empty. |
| UX-4-14 | The Family section's pickers, **Add to the line…** and **Attach research you have…** had no `filterPlaceholder`. |

Two were measured in a browser, because the code alone did not explain them.

**UX-P0-2.** Measured on a production build of *Dracula*, on the Page at chapter 1:

| Act | Address | Heading at the top, before |
|---|---|---|
| Typed chapter 11's address | chapter 11 | *Jonathan Harker's Journal* (chapter 1) |
| Back | chapter 1 | chapter 1 |
| Forward | chapter 11 | chapter 1 |
| The binder, chapter 14 | chapter 14 | *Mina Harker's Journal* (chapter 14) |
| Back | chapter 11 | *Lucy Westenra's Diary* (chapter 11) |

Back after the binder worked, and Back after a typed address did not. That pointed to the cause:
- An entry made by typing has no history state, and React Router keys every such entry `default`.
- The first page loaded is keyed `default` too.
- The Page's arrival effect listened for `location.key` alone, so it never heard the change.

The second cause came from the code: an entry the Page had moved by itself (`followPage`, `replace` with `fromPage`)
was still read as the Page's own move when Back or Forward returned to it.

**UX-P0-1.** Run in Electron under Xvfb, with the system's `openExternal` recorded. The app handed every address the
page opened to the system, including the PDF's `blob:` address, which only the app can open.

## What changed

| Finding | Now | Test |
|---|---|---|
| UX-5-5 | The route and region panels have no **Save changes**. A field is written as it loses focus, a choice at once, and what is still held when the panel closes or turns to another record is written then (`useStagedEdits`). An emptied name is not written. | `mapBehaviours.spec.ts`: ✕, the row and Tab-then-Escape each keep the notes; a kind is written at once; an emptied name keeps the old one. `useStagedEdits.test.tsx` |
| UX-5-6 | **On the map** offers every floor, bottom to top, each as *Castle · First floor* (`placeTargets`, `layerTitle`). | `mapBehaviours.spec.ts`: the Great Hall moved to the First floor; `mapLevels.test.ts` |
| UX-5-16 | The building's row in Map Layers is current on any of its floors (`isSameBuilding`). The top bar's crumb reads *Castle · First floor*. | `mapBehaviours.spec.ts`, `mapLevels.test.ts` |
| UX-5-12 | A finished measurement goes with Escape. Starting a route or a region takes it away. When a panel is open as well, the first Escape takes the measurement only. Its ✕ is named *Clear the measurement*. | `mapBehaviours.spec.ts` |
| UX-5-17 | The route and region confirms, in their panels and on their rows, say *Undo brings it back*. So does a timeline relationship's, whose delete is journalled too. | `mapBehaviours.spec.ts`; `undoableDeleteWords.test.ts`, which also holds the map's *cannot be undone*, since that delete is not journalled |
| UX-4-10, D-7 | Turning a succession to *Chosen by hand* starts the line as *Eldest first* had it (`handLineFrom`). A hand line already made is kept when the rule is turned away and back. | `familyResearchGaps.spec.ts`, `family.test.ts` |
| UX-4-14 | The Family pickers for who and when, **Add to the line…**, the succession's founder, and **Attach research you have…** filter. *Kind*, with three entries, does not. | `familyResearchGaps.spec.ts` |
| UX-P0-2 | The Page's arrival listens for the path as well as the key, and a `fromPage` entry is passed over only as the Page makes it, not on Back or Forward. | `pageFollowsAddress.spec.ts`: typed, Back, Forward; and Back into a chapter the page moved to |
| UX-P0-1 | The desktop app opens a `blob:` address in a window of its own, sandboxed, which gets no bridge to the main process. Anything else still goes to the system (`electron/windowOpen.cjs`). | `e2e/desktop/researchPdf.desktop.ts`: the PDF window's document is `application/pdf`, nothing goes to the system, and the window has no `electronAPI`; a link goes to the system and opens no window. `electronWindowOpen.test.ts` |

### UX-4-19, each placed

| Gap | Now | Test |
|---|---|---|
| A succession cannot be renamed, nor its founder changed | A pencil on the card opens *What is inherited* and *Founder*. An empty name is refused with why. Focus goes in, and back to the pencil. | `familyResearchGaps.spec.ts` |
| An item imported without its file cannot be given it back | **Choose the file…** beside *File not in this copy*. The file is stored under a new id, and the item keeps its note and attachments. Journalled, so Undo puts the item back. | `familyResearchGaps.spec.ts`; `research.test.ts` (store), including the refusal and Undo |
| Add research shows the last kind pressed, with focus on *File* | Focus opens on the kind pressed. | `familyResearchGaps.spec.ts`: *File* the first time, *Clipping* after one |
| A leap entry's 0 snaps to 1 when typed before it is chosen | An entry outside the months keeps a 0. Until the rule adds to it, it counts as a day (as `commonLength` reads it) and says so. A month proper still has at least 1. | `familyResearchGaps.spec.ts` |
| The *Earth* preset is *Enable calendar* again | Taken out of the presets. The guide never listed it. | `calendarPresets.test.ts`, `familyResearchGaps.spec.ts` |
| A large family is a field of specks | Where fitting would go below 0.6, the tree opens at 0.6 on the person it is around. At that zoom a name, 14px on its card, is 8.4px. A family that fits above it is fitted as before. | `familyResearchGaps.spec.ts`: 101 people at ≥ 0.6 with the focus in view, and the Earnshaws all in view |
| A clipping's search result repeats its title | Under a clipping titled by its own first line, the result shows the words after that line (`researchDetail`). | `familyResearchGaps.spec.ts`, `research.test.ts` |

### Things found on the way

- **`MapBreadcrumb` is never rendered.** UX-5-16's *breadcrumb* is the top bar's crumb, so the floor went there. The
  unused component was left as it was.
- **The arrival offset.** A chapter arrived at puts its heading 23px above the scroller's top edge, in *Dracula* and
  in the spec's book alike. `pageFollowsAddress.spec.ts` allows −40 to 80.
- **The desktop app's specs** need Electron and a display, which the browser suite has neither of. They have their own
  config, `playwright.desktop.config.ts`, and script, `npm run test:e2e:desktop`, run under `xvfb-run`. The app runs
  unpackaged, which loads the dev address, so the config serves the built bundle there.

## The guide

- **Maps:**
  - **On the map** offers floors;
  - route and region deletes say Undo brings them back;
  - a finished measurement goes with Escape and when drawing starts;
  - routes and regions have nothing to save;
  - which floor is open shows in three places.
- **Family:**
  - the pickers filter;
  - a large tree opens readable;
  - *Chosen by hand* starts from the eldest-first line;
  - the pencil renames a succession.
- **Research:**
  - Add research opens on the last kind;
  - Attach filters;
  - a PDF in the desktop app;
  - **Choose the file…**;
  - a clipping's result.
- **Calendar:** a 0 on a day outside the months.
- **The Page:** the address, Back and Forward take the page there.

## Mutants

RESULTS

## Checks at the commit shipped

CHECKS
