# Settings, reorganised: the plan

**Asked:** the owner asked whether the settings are laid out well. The answer was that each section is well made, and
the page as a whole is not. This plan is for the page as a whole. It changes where settings are and what they are
called, and does not change what any setting does.

## Measured

On `development` at `ded2656`, in a production build at 1280×900, on a new world with nothing in it, with no Dropbox
or OneDrive app key configured (`WorldSettingsView.tsx`, `CloudSyncPanel.tsx`, `SettingsIndex.tsx`).

- **One page of up to fifteen sections**, 4,095px tall for an empty world, in this order:
  1. World
  2. Reading mode
  3. Pictures
  4. Theme
  5. Travel Modes
  6. Custom fields
  7. Continuity
  8. Manuscript
  9. Prose checks
  10. When the story begins (*Timelines* where there are several)
  11. Calendar
  12. Spelling on this device
  13. Share
  14. DB Health
  15. Cloud Sync

  The empty world showed thirteen: section 10 appears once the world has a timeline, and section 12 only in the
  desktop app.
- **Three different scopes share the page, and nothing on it says which a setting has.**
  - **This book:** name, description, cover, reading mode, travel modes, continuity, word target and deadline, prose
    checks, timelines, calendar, the book's theme.
  - **The series:** custom fields, which are the series' in a series, as their blurb says.
  - **Every book:** the app theme, a box inside the book's Theme section.
  - **This device:** spelling languages; the pictures kept in this browser; the Dropbox, OneDrive and WebDAV accounts,
    which are connected once per device, and are shown inside each book's Cloud Sync.
- **Settings for every book can only be reached from inside a book.** The world list has no settings: to change the
  app theme, a writer opens a book first.
- **Backup is last.** Cloud Sync is the last section. Two places send a writer straight to it, with router state
  `{ section: 'settings-cloud-sync' }`:
  - the backup chip in the top bar (`FolderSyncIndicator.tsx`);
  - the dashboard's two backup suggestions (`suggestionRules.ts`).

  `WorldSettingsView` re-scrolls for up to two seconds to land there, because the page is still growing when the first
  scroll runs. The Prose pass and the Speech pass link to Prose checks the same way.
- **Exports are in two places:** *Export as HTML* under **Share**, *Export a .pwk copy…* at the foot of **Cloud
  Sync**.
- **Names:**
  - **DB Health**, whose one button is *Scan for orphans*;
  - **Continuity** holds one field, *Stale snapshot threshold*;
  - **Travel Modes** is in title case, where every other section is in sentence case.
- **The section index takes three rows** of buttons at 1280px wide, about 110px, and stays pinned while the page
  scrolls. On a phone it is one row that scrolls sideways, and *Collapse all* sits over its last button. That phone
  screenshot was taken without a world loaded; it is measured again in Part 1.
- **The browser tests:** 60 spec files open Settings, most of them to find one section by its heading or id.
  `settingsIndex.spec.ts` and `settingsFold.spec.ts` are about the index and the folding.
- **The guide:** *World settings & export* (`docs/GUIDE.md`) lists the sections in their current order. DB Health and
  Cloud Sync have their own subsections, and Calendar and Custom fields have their own chapters.

Not measured yet (Part 1):
- a real book from the Library;
- a book in a series;
- reading mode;
- the desktop app;
- Dropbox and OneDrive offered;
- a phone with a world open.

## Decisions

D-1 and D-7 are settled by the owner. The rest are proposed, for the owner to settle.

- **D-1: groups, each its own page** (settled: the owner chose separate pages over one page with group headings). Settings becomes five short pages, with a list of them beside the page on a
  laptop. On a phone the list is a screen of its own, and choosing a group opens it, as a phone's own settings do.
  - The address says the group: `/worlds/:id/settings/:group`. `/worlds/:id/settings` opens the first group on a
    laptop and the list on a phone.
  - The groups:

    | Group | Holds |
    |---|---|
    | **This book** | Name, description, cover; Manuscript (word target, deadline); When the story begins / Timelines; Calendar; Reading mode |
    | **Story tools** | Custom fields; Travel modes; Continuity; Prose checks |
    | **Backup & sharing** | Cloud Sync, first; then both exports together; then Pictures |
    | **Look** | This book's theme |
    | **Repair** | What DB Health does now |

  - A group with nothing to show is not listed. In reading mode that leaves **This book**, holding Reading mode and
    Earlier books, and **Look**.
- **D-2: settings for every book have their own place, reached from the world list too.** They become **App
  settings**: the app theme, and spelling languages in the desktop app.
  - From a book, it is the last entry in the list, set apart and marked *For every book on this device*.
  - From the world list, it is a button in the header.
  - The book's **Look** page keeps a line: *Inherit app theme uses the app theme, set in App settings*, linking there.
- **D-3: each page says once what it applies to**, in a line under its title: *This book*, *This book and its series*
  (for Custom fields in a series), *Every book on this device*. A setting's scope is then never a surprise, and no
  section needs to say it again.
- **D-4: backup comes first where it is reached.** The backup chip and the backup suggestions open **Backup &
  sharing**, which has Cloud Sync at the top.
  - The re-scrolling in `WorldSettingsView` goes, because nothing is below a long page any more.
  - An old link that names a section (`state.section`) still works: each section id maps to its group, and the page
    scrolls to the section where the group is long enough to need it. Prose checks is the one current case.
- **D-5: the names a writer would use.**
  - **DB Health** becomes **Repair**, and *Scan for orphans* becomes *Look for broken records*. The blurb keeps what
    it says now, which is accurate.
  - *Stale snapshot threshold* becomes *Warn when a character's state is not said for N scenes*. Its section stays
    **Continuity**, under Story tools.
  - **Travel Modes** becomes **Travel modes**.
- **D-6: no index bar and no folding.** Each page is short enough to read whole, so the pinned index and *Collapse
  all* have nothing left to do.
  - Part 1 checks this rather than assuming it. If a group still runs past two screens on a real book (Calendar or
    Custom fields are the likely ones), that group keeps folding for its own sections.
  - The stored fold state (`settingsSections.ts`) is then removed, or kept for that group alone.

- **D-7: the cloud accounts are managed in App settings** (settled: the owner chose to move them). Dropbox, OneDrive
  and a WebDAV server are connected once per device, so they are kept with the device's other settings.
  - **App settings, *Accounts on this device*:** one group per cloud.
    - It shows whether the cloud is connected, and as whom: *OneDrive: connected as Ana*, or the server's address.
    - It offers Connect; Sign out (for a WebDAV server, Change and Forget server).
    - It shows how many books on this device are kept there, so that signing out says what it pauses: *Signing out
      pauses the backup of 3 books kept in Dropbox*.
  - **A book's Cloud Sync chooses where this book is kept**, and nothing else.
    - Each connected account is offered as *Keep in Dropbox*, *Keep in OneDrive*, or *Keep on this server*, with the
      choose-a-folder option beside them, as now.
    - Where no account is connected, one line points to App settings: *Connect Dropbox, OneDrive or your own server in
      App settings*.
    - A book whose account was signed out (*Backup paused*) keeps its one repair button, *Connect Dropbox again*, in
      place. The trouble is shown on that book, and sending the writer elsewhere to fix it would be a step backwards.
      Sign-out and Forget server are no longer in the book.
  - **Open from Dropbox, OneDrive or a server** on the world list keep connecting inline, as now. They are already on
    the world list, and connecting is the first step of opening.
  - **A sign-in returns to the page it started from.** `startSignIn` keeps `location.hash` as `back`. A sign-in begun
    in App settings therefore comes back to App settings, whether it was reached from a book or from the world list.
    Part 4 checks this with a test rather than relying on reading the code.

## Parts

Each part ships as its own pull request into `development`, following `ship-change`:
1. measure first;
2. write tests that fail without the change;
3. run mutants;
4. update the guide and its screenshots;
5. run every suite at the commit shipped.

### Part 1: measure

- Before any code, measure the height of each group's content on the following, at 1280×900 and on a phone (390×844):
  - two Library books, one large (*The Count of Monte Cristo*) and one with a calendar;
  - a book in a series;
  - reading mode;
  - Dropbox and OneDrive offered (the e2e client-id keys);
  - the desktop app.
- Record the numbers here, and settle D-6 from them.
- Count how the 60 specs reach Settings. The count shows whether one helper can carry most of them: `openSettings(page,
  sectionId)`, which goes to the group a section is in.

### Part 2: groups and their pages

- **Routes:** `settings/:group`, the side list on a laptop, the list screen on a phone, and a group's page.
- **Moves:** sections move into their groups as they are, with no change to any section's contents.
- **Old links:** `state.section` maps to its group (D-4), and the two-second re-scroll is removed.
- **Index and folding:** removed or kept, per D-6.
- **Browser specs:** the 60 move to `openSettings`. `settingsIndex` and `settingsFold` are rewritten for the list and
  the pages.
- **New e2e:**
  - every group opens from the list, on a laptop and a phone;
  - the backup chip lands on Cloud Sync, on screen, with no scrolling;
  - an old section link lands on its section;
  - reading mode lists only its groups, and the writer's groups are absent. Pair that absence with a presence: the
    same groups are listed once reading mode is off.
- **Guide:** *World settings & export* is rewritten as a group-by-group tour, with a screenshot of the list and of
  one page on a laptop and a phone.

### Part 3: App settings

- **Where:** App settings is reached from the world list's header and from the end of a book's list (D-2).
- **What it holds:** the app theme box moves out of the book's theme section, and spelling languages move there.
- **Scope lines:** each page's line is added (D-3).
- **Unit test:** the scope line of each group comes from a single table, so a new section's scope is chosen, not left
  out.
- **e2e:**
  - the app theme set from the world list is the theme an inheriting book shows;
  - the book's Look page links to App settings.
- **Guide:** the theme section and the desktop app's spelling section say where the settings are now.

### Part 4: the cloud accounts in App settings

Done after Part 3, which makes App settings, and before Part 5's renames, because those touch the same specs.

- **Moves:**
  - `CloudAccountGroup`'s Connect and Sign out move to *Accounts on this device* in App settings.
  - The WebDAV server's set-up, Change and Forget (`WebdavServer.tsx`) move with them.
  - The book's Cloud Sync keeps only Keep in…, and its repair button for a paused book (D-7).
- **The count of books kept in each place** is read from the bindings on this device. A unit test covers a count that
  includes a series' books once, as a series is kept as one file.
- **e2e:**
  - connect and sign out of Dropbox and OneDrive from App settings, reached from the world list and from a book;
  - the sign-in comes back to App settings;
  - a book then offers Keep in…;
  - signing out says how many books it pauses, and those books read *Backup paused*;
  - a paused book's repair button still connects in place;
  - a book with nothing connected points to App settings. Pair that absence with a presence: the same book offers Keep
    in… once an account is connected.
- **Specs that sign out or forget a server inside a book** (six lookups, in the Dropbox, OneDrive and WebDAV specs)
  move to App settings.
- **Guide:** the Cloud Sync section's Dropbox, OneDrive and WebDAV parts say that accounts are connected in App
  settings, with a new screenshot of *Accounts on this device*.
- **Record:** this part writes what the panel did before and after, since `onedrive-sync.md`, `809-webdav.md` and the
  Dropbox record describe it as it is now.

### Part 5: names

- **What changes:** the D-5 renames, and Export as HTML moves beside the .pwk export under Backup & sharing.
- **Before naming:** grep for each new name first, per `CLAUDE.md`. A *Repair* button elsewhere in the app would make
  unscoped lookups ambiguous across a navigation.
- **Tests:** specs that look up the old names are updated in the same commit.
- **Guide:** *DB Health* becomes *Repair*, and its subsection and table-of-contents entry change with it.

## Open questions for the owner

Settled:
- separate pages, not one grouped page (D-1);
- the cloud accounts move to App settings (D-7).

1. **Should Look stay its own group** for a single setting, or join **This book**? It is its own group above because
   in reading mode it is one of the two things a reader may change, and a group of its own keeps it findable there.
