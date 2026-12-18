# The newcomer's page

**Asked:** the owner asked whether someone arriving with no idea what Kathala is should meet a presentation. The answer
was yes, as the world list's own first screen rather than a separate site, and the owner approved a mock-up of it.

## Measured

On `development` at `6f48e49`, in a production build, with an empty database:

- **At 1280 and 1440 wide** the page showed the header's two groups of entry points, then "No worlds yet" with one
  sentence on how to start. The Library column was already open on the right: `resolveLibraryRailOpen` opens it for
  anyone with no worlds, from 1024px up. The mock-up had not allowed for it.
- **At 390 wide** the same sentence, with no Library column.
- Neither said what the app is for.

Two things the mock-up said turned out not to be in the book:

- **What Jonathan carries.** Dracula places its items *at* places — the crucifix at Bistritz, the journal in his room
  — and none is in his hands. So the demonstration shows where he is and his state, both copied word for word from
  the book's records, and not what he carries.
- **"Chapter 1 of 27"** came from the mock-up's own text. The page says only "Chapter 1".

## Changed

- `src/features/worlds/NewcomerWelcome.tsx` replaces the empty state in `WorldSelectorView`. It is drawn only once
  the worlds have loaded, so someone who has worlds does not see it flash past.
- **One action, Open Dracula.** It downloads the book through the same `downloadLibraryWorld` call the Library makes,
  and opens it. When the book cannot be fetched, it says why and can be tried again. Its counts beside it come from
  the Library's index, not from the page.
- **It repeats none of the header's entry points.** New World and the Library are named in prose. When the Library
  column is open, the text points to it on the right.
- **The demonstration** is four of Jonathan Harker's scenes, in `src/lib/newcomer.ts`.
- **The sync sentence** names only the places this copy offers: a folder, Dropbox, OneDrive or a server. It uses the
  same checks as the Backup page (`isFolderSyncSupported` and the three clouds' own). A browser always offers a
  server, so the card can be left out only in the desktop app, and only where it has no folder access. That case
  is in `syncLine`'s tests, not in a spec.

## Checks

- **`src/lib/__tests__/newcomer.test.ts`** holds each demonstration line to `dracula.pwk` where the Library is to hand
  (`KATHALA_LIBRARY`): the scene's chapter and title, the place's name and the state.
- **`e2e/newcomer.spec.ts`** checks five things:
  - the demonstration follows the chapter picked;
  - Open Dracula opens the book, and the page is gone afterwards;
  - nobody with a world sees the page during load. This test also checks the page *is* seen with none, so its
    silence means something;
  - a failed download says so;
  - it fits a 390px phone with Open Dracula on the first screen.
- **Updated specs.** `selectorGroups`, `worlds`, `libraryRail` and `onboardingFocus` waited for "No worlds yet", and
  now wait for the headline. `selectorGroups` now names the page's own controls exactly and still holds every entry
  point to one control.
- **Mutants, all caught:**
  - drawing the page before the worlds load;
  - not opening the book;
  - chapter buttons that do nothing;
  - no error shown;
  - a demonstration fixed at 26rem wide;
  - Dropbox named where it is not offered.
