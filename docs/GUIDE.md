# Kathala — User Guide

**Kathala** is a local-first story bible — *where stories take shape across
time and worlds*. It tracks your characters, timeline, maps, items,
relationships, lore, and continuity as your story evolves, stitches your scene
prose into a manuscript, can build a whole world from a draft or an AI
assistant, and can carry a series forward into a sequel. It also reads: open a
book from the Library and the bible unlocks a chapter at a time, so nothing on
screen is ahead of where you are. All of it is stored privately in your browser
(IndexedDB), with no account and no backend. You can run it in the browser,
install it straight from your browser for standalone offline use, or run it as
a desktop app.

This guide walks through every part of the app. The screenshots are taken from
books in the **Library** — the shelf of worlds built from published novels,
opened from the world selector — so you can download the same book and follow
along on the same screen.

### What leaves your device

Your story never does. Worlds, scenes, images and every edit live in your
browser's own storage, and nothing is uploaded, synced or backed up anywhere —
which is also why exporting is worth doing.

That has one consequence worth saying plainly: **clearing your browser's site
data deletes your book.** So Kathala tells you where the only copy stands. Beside
the world's name in the top bar is a small backup chip — *Not backed up* until
you have chosen somewhere to keep a copy, and *Backed up 4m ago* once you have.
Export a `.pwk` copy by hand and, with no folder chosen, it says when: *Copy
exported 2h ago*, since that is a copy as the world was then, and what you
write after it is only in this browser.
Clicking it opens [Cloud Sync](#cloud-sync), where you
choose the folder — or, in a browser without the folder picker, export a copy
instead. The chip needs room: on a laptop narrower than about 1280 pixels it is
an icon whose name says the same words, and on a phone the top bar gives its
space to the time cursor, so there the standing is in **Settings → Cloud Sync**. Once a world has its first scene, the dashboard offers the same thing
once, and you can dismiss it for good if you keep your own backups. In a browser
without the folder picker, where it offers to export a copy, it goes once you
have.

**The app itself loads nothing from anywhere but itself.** No fonts, no scripts,
no stylesheets — so opening it offline behaves exactly as opening it online
does, and it paints without waiting on anyone. (It used to fetch a webfont from
Google Fonts on every page load, for a typeface it never actually used.) The
desktop build and the browser build behave the same way. The one thing neither
carries inside itself is the Library, noted below.

**Pictures are the exception, and they are ordinary web requests that carry
nothing about your work.** A picture in Kathala is either a file you uploaded
— which lives in your browser's storage like everything else — or a **link** to
one somewhere on the web. A linked picture is fetched from wherever it lives,
each time it is shown, by your browser. Two things are linked:

**You can take a copy.** World settings → **Pictures** says how many of this
world's pictures are links and how many sites they come from, and offers to save
them into this browser. Afterwards they behave like an uploaded file: they work
offline, they travel in a `.pwk`/`.pwb` export, and they do not stop working if
the site takes them down. It is offered rather than done for you — linking is
what keeps a library download a few hundred kilobytes instead of tens of
megabytes, and the choice belongs to whoever is about to get on a plane.

Not every site allows it. A picture is *shown* by your browser without needing
permission, but *copying* one needs the site to allow it, and plenty do not.
Those are named in the summary afterwards, stay as links, and go on appearing
when you are online. Bear in mind, too, that linking to somebody's picture and
copying it into a file you then export are different acts, and only you know
what you are allowed to reuse.

- **Library cover images**, when you open the Library and scroll to a card.
- **The Library itself.** The books no longer travel inside Kathala. They live
  in their own place — `kathala-library.netlify.app` — so a new one appears in
  the Library without waiting for a new version of the app. Opening the Library,
  downloading a book, and showing a book's pictures all ask that site for files;
  it is run by this project and is told nothing about your worlds.

  **The desktop app still works without a connection.** It carries the
  catalogue and the books it was built with, and asks the site first so you see
  anything published since. With no connection you get the shelf it shipped
  with, and can download and read any book on it; only the pictures inside a
  book need the network, and **World settings → Pictures** keeps those too.
  In the browser, the Library with no connection says it cannot be reached; a
  book you already have as a `.pwk` file still opens from **Import World**.
- **Pictures inside the library worlds themselves.** These are linked rather
  than bundled: character portraits, location and item pictures, map images,
  faction and world covers. Across the shipped library that is just under
  1,700 images from around sixty different sites — Wikimedia Commons and
  Project Gutenberg for well over half of them, and a long tail of others. So
  opening a downloaded book contacts those sites for as long as the pictures are
  still there. A link that has since gone dead never breaks the screen: a map
  says so in [a bar above it](#maps) and keeps drawing your locations, routes
  and regions, and every other picture falls back to its icon.

**Anything you link yourself is your own responsibility.** Wherever the app
offers **link by URL** — a map image, a location or item picture, a portrait, a
cover — Kathala stores the address you gave it and fetches it when the picture
is shown. It does not check, host, cache or vouch for what is at the other end.
Whether you may use that image, whether the site is happy to serve it to you,
and what that site sees when your browser asks for it are between you and them.
If you would rather nothing left your device at all, **upload** the file instead
of linking it — an uploaded picture is stored locally and is never fetched.

A link is kept even when the picture **cannot be loaded at the moment you add
it** — a site that is down, or a network that cannot reach it. The link box says
so, and the picture shows its placeholder until it can be fetched; if it never
appears, check the address. **Maps are the exception**: a map's pixels are its
coordinates, so it needs the picture's size, and a map image can only be linked
once it loads. Otherwise save the image and upload the file.

---

## Table of contents

1. [Core concept: the time cursor](#core-concept-the-time-cursor)
2. [Getting started — the world selector](#getting-started--the-world-selector)
    - [Installing Kathala in your browser](#installing-kathala-in-your-browser)
3. [The library](#the-library)
4. [Import a manuscript](#import-a-manuscript)
    - [From a Word draft](#from-a-word-draft)
5. [Generate a world from AI](#generate-a-world-from-ai)
6. [Start a sequel](#start-a-sequel)
    - [A series](#a-series)
    - [Join a series](#join-a-series)
7. [The world dashboard](#the-world-dashboard)
    - [Writing progress](#writing-progress)
    - [Writing sprints](#writing-sprints)
8. [Manuscript: chapters & scenes](#manuscript-chapters--scenes)
    - [One book, one numbering](#one-book-one-numbering)
    - [Eras: what carries from one timeline to another](#eras-what-carries-from-one-timeline-to-another)
9. [Writing on one page](#writing-on-one-page)
    - [Spelling](#spelling)
10. [Reading the book](#reading-the-book)
    - [Read aloud](#read-aloud)
11. [Opening a chapter](#opening-a-chapter)
    - [The scene header](#the-scene-header)
12. [The book: goals, reading and export](#the-book-goals-reading-and-export)
    - [Notes on the prose](#notes-on-the-prose)
    - [Drafts of the book](#drafts-of-the-book)
    - [An editor's changes, through Word](#an-editors-changes-through-word)
    - [Revision tasks](#revision-tasks)
    - [The prose pass](#the-prose-pass)
    - [Notes from beta readers](#notes-from-beta-readers)
13. [Characters](#characters)
14. [Cast Balance](#cast-balance)
15. [Plot Threads](#plot-threads)
16. [Motifs & Themes](#motifs--themes)
17. [Structure board](#structure-board)
18. [Maps](#maps)
19. [Items](#items)
20. [Custom fields](#custom-fields)
21. [Research](#research)
22. [Relationships](#relationships)
23. [Family tree](#family-tree)
24. [Character Arc grid](#character-arc-grid)
    - [Story time](#story-time)
25. [Lore](#lore)
26. [Factions](#factions)
27. [Knowledge](#knowledge)
28. [Search](#search)
29. [Undo, redo & recent changes](#undo-redo--recent-changes)
30. [Writer's Brief](#writers-brief)
31. [Calendar & character ages](#calendar--character-ages)
32. [Continuity Checker](#continuity-checker)
33. [World settings & export](#world-settings--export)
34. [Help](#help)
35. [Keyboard, screen readers and touch](#keyboard-screen-readers-and-touch)

---

## Core concept: the time cursor

Everything in Kathala is read *relative to a scene*. Scenes are the true units
of story time; chapters group those scenes for structure and reading order. The
pill next to the world name — labelled **All chapters** until you choose a moment
— and the scene bar along the bottom are two views of the same **time cursor**.
Use either one to move scene by scene. The whole app then answers *"what is true
at this exact moment?"*: where each character is, what they're carrying, who's
alive, which locations are destroyed, and how relationships stand.

State changes are stored as explicit **snapshots** tied to scenes. When an entity
has no snapshot at the selected scene, Kathala carries forward its most recent
state from earlier in that timeline. This is a delta model: record only what
changes rather than entering every character, item, location, and relationship
again at every scene. Nothing is copied when a scene or chapter is made: a new
one simply reads back to the last state recorded before it.

On **All chapters** the answer is the book's end: each character, item and
place as the last scene that records them leaves them, in the book's order —
not whichever record was edited most recently. Touching up a dead character's
earlier scene does not bring them back to life on the dashboard.

Changing the cursor never edits the story; it only changes the moment you're
viewing. You'll see the cursor on nearly every screen in this guide.

On a phone the pill keeps the **chapter number** and drops what it can afford to
— the scene title, and the clock icon beside it — because the number is the part
that still reads at that size. The full label is in the pill's tooltip, and on
the timeline it opens. The **X** that jumps back to *All chapters* appears from
390px up; below that, step back with the arrow or use the timeline.

The bar is there wherever the cursor means something — the Manuscript, the
Structure board, the Arc grid, the Calendar, the Lore roster and the Maps. It's left off the world dashboard and Settings, which
have no single moment in them, and off the lore page editor, which is a
full-height writing surface.

Each chapter on the bar is a rail with a tick for each scene. The chapters the
cursor has passed are filled along their rail, and the one it is in is filled up
to its scene; those still to come have an empty rail and grey ticks. Their titles
are in the same ink as the rest, so the chapters ahead stay as readable as the
ones behind. An empty chapter, which cannot be chosen, is faded.

When you want the height back — on a map, or while writing — the **chevron at
the end of the bar's controls** rolls it up into a thin strip. The strip still
says which chapter and scene the cursor is on; click anywhere along it to bring
the bar back. It stays rolled up until you open it again, across screens and
between sessions.

![The chapter bar rolled up to a strip](images/62-bar-rolled-up.png)

---

## Getting started — the world selector

The first screen lists your worlds. The ways in are grouped by what you already
have:

- **Start something new** — **New World** for a blank story bible, or **Generate
  World from AI** to build one from a description.
- **Bring something in** — the **Library** of worlds built from published books,
  **Import World** for an existing `.pwk` file, or **Import Manuscript** to build
  a world from a draft. Where Kathala is set up for Dropbox, **Open from Dropbox**
  brings in a world you keep there — on a phone, say — and keeps it there from
  then on (see [Cloud Sync](#cloud-sync)). A series comes in whole, every book
  in it, and you stay on the world list, where its books now are. **Open from a
  WebDAV server** does the same for a server of your own, and sets the server up
  first on a device that has none; **Open from OneDrive**, where Kathala is set
  up for it, for a personal OneDrive.

Most books keep their maps and cover art on the web rather than inside the file,
so the card says **Pictures load from the web** — the book itself works offline,
and its maps will not draw without a connection. A few say **Embedded images**
instead: those carry their pictures with them, they come down with the book
rather than as a second download, and the size on the **Download** button is the
whole of what will be fetched — which for those is megabytes rather than
kilobytes. (For a world whose pictures are links, you can take a copy afterwards
from **World settings → Pictures**.)

**Import World** asks which files to choose before opening the picker: a `.pwk`
export on its own, or — if you exported with split files — the `.pwk` and its
`.pwb` images file together.

Importing a world you already have **replaces it**, which is what you want when
you are restoring a backup and emphatically not what you want when you pick the
wrong file. So it asks first, naming the world it would overwrite: *Replace your
copy of "Highbarrow"?* Backing out changes nothing. Only the world in the file is
affected either way — your other worlds are untouched.

With nothing on the shelf yet, the page says what Kathala is for, and offers one
book to try it on. **Open Dracula** downloads *Dracula* from the Library and
opens it at its first scene — a finished world, with its chapters, cast and
places already mapped. Beside it, a small look at what that means: pick a
chapter, and Jonathan Harker's place and state change to what the book says at
that point. Below are the things worth knowing before you start: there is no
account, your books stay on this device, and — where this copy of Kathala offers
it — a book can be kept in a folder or an account and opened on another device.

Writing your own? **New World** at the top of the screen starts one from
scratch, and the **Library** has the other books. The page names them rather
than repeating buttons already on screen. It is shown only while there are no
worlds; once you have one, the shelf below takes its place.

![The world list with no worlds yet](images/01-home-empty.png)

Once you have worlds, each appears as a card with its name, date, and
description. Click a card to open it; the ⋯ menu on each card exports or deletes
that world.

Books you are reading are kept on their own shelf. As soon as one world is in
[reading mode](#reading-alongside-a-book), the selector splits into **Your
worlds** — the ones you are writing, where the *Start from scratch* tile lives
(it opens the same dialog as **New World** at the top of the screen) — and
**Reading** below it, so a shelf of downloaded books never buries your own work.
Turning reading mode off in a world's settings moves it back up to *Your
worlds*, since at that point you are editing it rather than reading it. With
nothing in reading mode there is only one list and no headings at all.

**Once a book has your place in it, its shelf comes first.** Downloaded and
never opened, it stays below — but the moment a book knows which chapter you are
on, it is what you came back for, and on a phone that is the difference between
your book being on screen and being a scroll away. Your drafts are still there,
directly beneath.

Each card carries the world's name, a date, its description, and how much is in
it — chapters and cast — so you can tell two drafts apart without opening either.

**The date says which kind it is.** A world you have worked in reads *Edited 26
Aug 2026*; one nothing has happened to since you made it reads *Created*. That
is not a guess: Kathala keeps a journal of every edit you make (the same one
[undo](#undo-redo--recent-changes) reads), so "last worked on" is a fact it
holds rather than something inferred. Where the journal has nothing to say — an
imported world, or a library book, both of which start a fresh history — the
card says *Created* rather than printing a date it cannot stand behind.

**The world you last worked in is listed first**, which is the same date the
card prints, so the order explains itself. This matters for library books: a
downloaded world keeps the date written into the file it came from — every
shipped book is dated in the past — and has no edit history of its own, so a
book you fetched this morning sits by its own age rather than at the top, and
anything you have actually written in leads.

![World selector with worlds](images/02-home-worlds.png)

### Set up a blank world

When you create a blank world, Kathala opens a four-step setup guide. It helps
you create the first timeline and scene, add a main character, place that
character at the opening moment, and then continue to the Manuscript. Each optional
step has **Skip** so you can leave the guide and build the world in any order.

If you would rather start drafting right away without walking through the setup
steps, click **Start writing** beside **Create and continue** on Step 1 (or on
an empty Manuscript). Kathala creates a timeline, *Chapter 1*, and an opening
scene in one undoable step — using any names you have already typed or falling
back to *Main Timeline* and *Scene 1* — parks the
[time cursor](#core-concept-the-time-cursor) on that scene, marks the guide
done, and drops your caret straight onto the Page. You can rename the timeline,
chapter, or scene whenever you like.

![Step 1 of the blank-world setup guide, with Start writing beside Create and continue](images/163-start-writing.png)

**The guide keeps its place.** Close the tab or reload the page part-way through
and it comes back on the step you were on, with what the earlier steps made
still there. And once you have finished it, skipped it, or used **Start
writing**, it stays gone — it won't reappear on that world.

The four steps are named across the top — *Begin your story*, *Add a character*,
*When we meet them*, *Done* — so you can see what the guide will ask before
you agree to any of it. On a phone only the step you are on is named; the numbers
and ticks still show where you are. Step 1's button reads **Create and continue**:
it makes what you have just named and moves the guide on.

Step 1 asks for two names — the **timeline**, meaning the stretch of time your
story runs over, and the **first scene**, the moment it opens on — and says what
it will build from them: the timeline, a *Chapter 1* inside it, and that scene
inside the chapter. All three can be renamed later — the scene from its own
card, the chapter from **Rename chapter** in its ⋯ menu in the Manuscript, and the
timeline from its tab (which appears once a world has more than one). Kathala then moves the
[time cursor](#core-concept-the-time-cursor) to that scene, so when the guide
hands the app back, everything that answers "what is true right now?" already has
an answer.

Once you are past step 1, each step carries **← Back a step** beside its Skip
link, so you can look at what you have done without leaving the guide. Going
back does not undo anything: a step you have already completed shows what it
made — *your story opens on The wreck* — with a **Continue**, rather than
offering the form a second time and building it twice.

While the guide is on screen it takes the middle of it, and the navigation rail
steps back so the next thing to do is the clearest thing to see. The rail is
dimmed, not disabled: hover it and it returns to full strength, and every screen
on it is one click away throughout. Wandering off to look around is a perfectly
good way to start — the guide is an offer, not a gate.

![Blank-world setup](images/38-onboarding.png)

### Installing Kathala in your browser

If you want Kathala in its own window and dock/home-screen icon without
downloading the desktop installer, install it straight from your browser:

- **Desktop (Chrome, Edge, Brave, Arc):** click the **Install app** icon on the
  right end of the address bar, or open the browser menu and choose **Install
  Kathala**.
- **Android (Chrome, Edge):** tap **Install app** or **Add to Home screen** in
  the browser menu.
- **iPhone & iPad (Safari):** tap the **Share** button and choose **Add to Home
  Screen**.

Once visited once online, Kathala caches its own app shell in your browser so
you can launch and write in your worlds with no connection. Your worlds,
scenes, uploaded images, and any linked pictures you saved via **World settings
→ Pictures** live in IndexedDB and work offline. A few things still need a
network connection:

- **The Library** — downloading a new book requires being online (any `.pwk`
  file already on your device still opens via **Import World**).
- **Linked external pictures** — images linked by URL only appear offline after
  you copy them into the browser via **World settings → Pictures**.
- **AI features** — generating or importing with an AI provider talks to that
  provider's API.
- **On-demand export bundles** — PDF print-export fonts and map image capture
  are kept out of the initial download to keep first load light; using one once
  while online caches it for offline use afterwards.

**Updates arrive on reload.** Whenever a new version of Kathala is deployed,
reloading while online opens the new version immediately and refreshes the
offline cache in the background. If you have another Kathala tab still open on
an older version, its cached files are kept until you reload or close it.

---

## The library

**Library** on the world selector lists worlds built from published
books and downloads them straight into your browser. On a wide screen it docks
as a collapsible column on the right — open by default when you have no worlds
yet so you can browse straight away, and remembering your choice once you fold
it away or reopen it with the **Library** button in the header. On phones and
narrower screens **Library** opens the same catalogue as a dialog. Nothing is
uploaded and no account is needed — a downloaded world is an ordinary world you
own outright, which you can edit, export, or delete like any other.

The shelf is behind two tabs, because the books are two different offers. Each
tab carries its count, so you can see the shape of the catalogue before opening
either.

![The Library](images/64-library.png)

**Books you can read** carry the novel's whole text. Download one and reading
mode gives you the book itself, chapter by chapter, with the world unlocking
beside it as you go. This is the tab the Library opens on.

**Structure only** are worlds without the prose — characters, places,
chronology, relationships and continuity, and no text from the book. Some are
novels still in copyright, where reproducing the text would not be ours to do;
*Journey to the West* is there because it was built as a reference rather than
an edition. They are worth opening to see how a large world is put together,
and the notice on each card says plainly what it does not contain.

![The structure-only tab](images/65-library-structure-only.png)

Within each tab the catalogue is **listed alphabetically**, filed past a leading
*The* or *A* as a shelf would — most of these titles begin with one, so *The
Woman in White* sits under W rather than in a run of fifteen books under T.

**Search** narrows both tabs at once by title (including individual book titles
inside a series) or by author, so "dumas" finds both his, and accents are
ignored: "bronte" finds Brontë. Because a tab hides half the catalogue, a search
that empties the tab you are on will tell you how many books it found on the
other one and offer to take you there — so a book is never simply missing.
**Escape** closes the Library, and closes the replace confirm first if that is
showing.

Each entry shows its cast, chapter and scene counts, and one **Download**
button whose size is everything that comes down with it. Where a multi-book
**series** is published in the Library, its books appear in reading order inside
the card: choose **Download series** to bring in the whole series with its
shared cast and spoiler-safe reading order, or **Book only** beside any title to
download just that single book on its own. If you download one book first and
later choose **Download series**, Kathala confirms before replacing the
standalone copy with the unified series. The card also says how the book's
pictures come: **Pictures load from the web** for most — the maps, portraits and
covers inside the book are links, fetched when they are shown (see
[What leaves your device](#what-leaves-your-device)) — or **Embedded images** for
the few that carry them inside the file, which is why those downloads run to
megabytes.

Each card shows the book's cover. Almost all of them come from the Library's own
site, as the books do; a couple are fetched from the site that published the
cover. Either way, opening the Library asks for an image, and whoever serves it
sees your IP address and that you opened it. Nothing about your worlds is sent,
and nothing is uploaded; it is an ordinary image request, of the kind any web
page makes. Cards load lazily, so only the ones you scroll to are fetched, and a
card whose cover cannot be loaded simply goes without one rather than showing a
broken frame.

### Reading alongside a book

Library worlds arrive in **reading mode**, which is what makes them safe to open
while you are still part-way through the book. A book you have just downloaded
opens at its first moment rather than fully revealed, so nothing is given away
before you have read a word.

**Kathala remembers your place in each book.** Close one, read another, come
back a week later — the cursor is where you left it, and the world card on the
shelf says *"Chapter 5 of 17"* with a progress bar so you can see at a glance
how far into each you are. If you deliberately choose **All chapters**, that is
remembered too: coming back shows you the whole book again rather than quietly
re-hiding it, and the progress bar disappears, because seeing everything is not
a place in the story.

Set the chapter cursor to where you have read up to, and Kathala hides
characters, items and places the story has not introduced yet — everywhere, not
just on one screen. The Characters page in chapter one shows the handful of
people you have actually met, with a note saying how many are still to come, so
a short list reads as deliberate rather than broken. Move the cursor forward and
they appear, in the order the book introduces them.

The same cut-off applies across the app: the timeline stops at your place and
keeps later chapter summaries back, lore pages wait until you have met what they
are about, and a knowledge fact stays hidden until the point the reader is meant
to learn it. A character's page shows where they stand now rather than every
chapter still to come, and the map list holds back the maps for places you have
not been to yet. Subplots and motifs are named for where they end up — *The
Philosopher's Stone Mystery* gives away a book on its own — so they wait for
the first scene that takes them up. **Search** answers on the same terms — it will not find a
character you have not met.

Chapter *titles* stay visible throughout — they are printed on your own book's
contents page, so hiding them would gain nothing. One thing the cut-off cannot
do is edit prose: if a place you *have* reached is described in a sentence that
names one you have not, that sentence is shown as written.

The rest follows the same rule Kathala always follows: everything is shown
relative to the cursor, so you can ask *where is everyone, who knows what, who
has met whom* without being told anything that happens later. Summary figures
that would give the game away — the alive/dead split on the dashboard, for
instance — are simply not shown while reading.

A report can change what the reader knows without putting the absent person
in the scene. When an edition records that somebody has left unseen, their
location becomes **Unknown** until another direct state establishes it. Their
possessions and alive/dead status stay as previously known. Stepping back before
the report restores the earlier location. A known floor also reveals the
building’s shared entrance on its parent map; it does not reveal every other
floor in that building.

Selecting **All chapters** reveals everything. That is a deliberate choice you
make, not the default — and while reading, Kathala asks before doing it,
wherever you do it: the small ✕ beside the cursor, **Reading here** on a
chapter row, or **Clear filter** on the Arc. One stray click on any of them
would otherwise hand you the whole book. Stepping the cursor back never asks:
it only ever un-reveals.

Moving your place *forward* by more than one chapter asks too, on the chapter
bar and on the chapter rows alike — the next chapter is ordinary reading and is
never interrupted.

The choice belongs to the copy you made it on. Download a book again, or import
a fresh `.pwk` of it, and the new copy opens at its first scene the way any
newly arrived book does — so a book you once revealed in full is readable again
without having to remember what you did to it. A reading position you are in
the middle of is never overwritten this way: re-importing a book you are forty
chapters into leaves you forty chapters in.

### Reading the book itself

Most of the Library's books carry their own text — complete public-domain
novels, each one's catalogue entry naming the Project Gutenberg edition it came
from. Those are the ones filed under
**Books you can read**. In reading mode the navigation's **Manuscript** is
called **Book**, and on those it opens on [Read](#reading-the-book): the book,
chapter by chapter, with none of the writing furniture. No Page, no word
counts, no "scenes written" tally — just the prose, with **Cards** beside it for
the book as a list of its scenes. Once you pick one, it opens on the one you
picked. On a book with no text, **Book** is its chapters and scenes.

**A book told in more than one timeline is still one book.** A frame narrative
keeps its frame and its tale on separate timelines — *The Odyssey*'s homecoming,
and the wanderings Odysseus recounts at the Phaeacian court — but you read them
as the book has them, taking turns. So in reading mode there are no timeline
tabs: **Book** is every timeline's chapters in chapter order, the Odyssey's
Books 1 to 24 straight through, in Read, in Cards and in the binder alike. Each
chapter says which timeline it belongs to — a coloured dot and the timeline's
name above its heading in Read, beside its title in Cards, and the dot in the
binder — so you can see where the story steps into the tale and back out.

![The Odyssey in reading mode, read straight through its two timelines](images/75-readers-book.png)

A long book takes a moment to open — *The Count of Monte Cristo* is 459,375
words — and while it does you get the shape of a page and **Opening the book…**,
rather than a screen that looks finished and empty.

**You can see where you are.** Under the title, a slim bar fills as you read,
beside the two things a paperback tells you by being thick on one side: how far
through the whole book you are, and how much of this chapter is left — *42% of
the book · Chapter 47 of 117 · about 18 min left in it*. The minutes are an
estimate at an ordinary reading pace, not a promise.

That readout answers *where you are looking*, which is not always where your
place is. Scroll back to re-read an earlier chapter and it follows you back,
while the cursor — and everything it has unlocked — stays where you had got to.

**You can turn back without losing your place.** **Contents** lists the
chapters you have read — click one and the page goes there, while everything you
have unlocked stays unlocked. Once you have wandered off, **Back to your place**
appears to return you, and stands down again when you are back.

Chapters you have not reached are deliberately not in that list. The whole
book's text is on the page, so you can always *read* on — but a click that
landed ten chapters ahead would unlock ten chapters of cast, places and lore in
one movement, which is the thing reading mode exists to prevent. Going forward
is done by reading.

A link into the book from elsewhere — a scene on the Calendar, a chapter's own
address — follows the same line. One to a chapter you have read opens the
page there, and your place stays where it was. One to a chapter you have not
reached opens the page at your place instead.

**You can set the type.** On the right of that same row: **−** and **+** step
the text through five sizes, **Sans** swaps the world's own face for a plain
one, and **Snug / Relaxed / Airy** set the line spacing — on a phone that last
one becomes a single button naming the current spacing, which cycles as you
press it. It is your preference
rather than the book's — every book you open is set the way you left it — and it
starts at exactly what the screen always used, so nothing changes until you ask.
The draft screen keeps the fixed setting, since that is where line lengths are
judged.

**On a phone, the rows over the book get out of the way.** The reader's row is
one line: **Notes for the author** and **Read aloud** are their icons (hold one
for its name, or for why Read aloud cannot start), then **Contents** and **Aa**.
**Aa** opens the type and how far through the book you are in a row under it —
not over the page, so you can watch the text change as you set it — and closes
them again. Read down, and the layout row and the reader's row slide away,
leaving the prose most of the screen; scroll up a little and they come back. They
stay put while the book moves itself — opening at your place, a jump from
Contents, Read aloud following along — so they only go when you are reading.

![Read on a phone: the reader's row on one line, Aa open over the type and how far through the book](images/152-read-phone.png)

**Your place moves as you read.** Reach a new scene and the cursor follows you,
so the cast, the places, the lore and the maps unlock exactly as far as you have
got, without your having to tell it. Leave the book for another screen, or close
the tab entirely, and **Read** opens again on the page you were on. Two things
it will not do:

- **It never goes backwards.** Turn back to re-read a chapter and nothing you
  have already learned is hidden again. Moving your place back is something you
  do deliberately, with the cursor at the top of the screen.
- **It never overrides *All chapters*.** If you have chosen to see the whole
  book, reading does not quietly close that again.

In a series, **View all chapters** shows the current book’s cast and items, plus
those you already know from earlier books you’ve marked as read.

**You can listen to it.** **Read aloud** in the same row reads the book to you
from the scene on screen, a sentence at a time, each one marked as it is
spoken. Your place moves on as you listen, as it does as you read, and never
past the sentence being spoken. See [Read aloud](#read-aloud).

The seven worlds without text — the in-copyright ones, which carry structural
notes only, and *Journey to the West* — have no **Read** screen, because there
would be nothing on it.

### What reading mode puts away

Reading mode also clears out everything that only makes sense to the person
writing the book, so what is left reads as a companion rather than a workspace
you have wandered into.

The Structure board and [Research](#research), the writer's screens, step
aside, and their addresses close with them: typing one in takes you back to the dashboard rather
than into a screen the book is not yours to edit from. The Manuscript steps
aside too, but on a book that carries its own text it comes back as **Read**
(see below). Undo, redo, Recent
changes, the Writer's Brief and the Continuity Checker leave the top bar (and
Ctrl+Z along with them), and the dashboard drops its continuity card and its
snapshot-coverage figure. No
screen offers to add, generate or delete anything: no **Add Character**, no
**New Page**, no **Generate with AI**, no delete buttons on cards, rows or map
layers, and no **…** menu on a chapter row or a scene card — so there is no
**Rename chapter**, **Delete chapter**, **Move to chapter** or **Delete scene**
to hit by accident in a book you are only reading. The Calendar stops inviting
you to drag a scene onto a different day, and the map's character panel shows
what is recorded rather than offering to change it. A chapter's panel drops its
**Writer's Notes** and **Relationship States** sections when there is nothing in
them — notes that *have* been written are still shown, because they are worth
reading — so a reader is not left opening two empty boxes addressed to somebody
else. The map sidebar stops
offering sections with nothing behind them — **Routes 0** and **Regions 0** were
two things to open and find empty on every visit — while a section that does
hold something stays where it is. The **carried forward** badge leaves the
character cards: it marks state nobody recorded at this exact scene, which is a
question about where to go and edit rather than anything about the story. The
prompts explaining how to author something go with it, so a book with no drafts
to type into no longer suggests typing **@** into one. And on the shelf, a
book's card still gives its length but not the size of its cast, because a count
of everyone in the book gives away as much as a list of them. The chapter bar keeps its
scene steppers. Its **story player** is on the Map and only there (see
[Maps](#maps)) — so it is not sitting on the book offering to walk you
through the ending on a timer — and if you do play the story on the map, pressing
**stop** leaves your place where it carried you rather than clearing it.

**If a scroll skips ahead**, Kathala says so — *"Moved on to chapter 11"* —
with an **Undo** that puts you back where you were, page and place both. Reading
on a scene at a time is never interrupted; this appears only when a drag of the
scrollbar, or a long fling, carries you two or more chapters in one step. A
fling is one move however many steps it scrolls in: the notice names the
chapter your place ended on, and **Undo** takes you back to where it began. It is
a notice rather than the question the chapter rows ask, because there is no
moment to ask you in the middle of reading.

**Telling it how far you have got** is two taps: open **Book** on **Cards** and
press **Read to here** on the chapter you have reached.

When an edition has several volumes in a single world, **Reading volumes** on
the dashboard opens each volume at its first chapter. Use **Next chapter** in
the book to keep reading. At a volume break the button names the next volume.
Your reading position carries across the volumes.

The reading notice on the
dashboard links straight to it. The previous/next steppers in the top bar work
too, but they move a scene at a time, so they are for nudging along rather than
for jumping.

**Your place in the book is yours to move.** While reading, only the controls
that say they move it do: the previous/next moment steppers, **Read to
here** on a chapter row (a writer sees the same control as *View from here*,
because for them it moves a viewfinder rather than a bookmark), and **play**,
which is the same thing on a timer — it walks your place forward a scene at a
time and reveals each one as it arrives, in every bar scope including a merged
view of several timelines. Looking at something — a scene on the Calendar, a
search result, a stop on a character's journey, a row in their history — shows
it to you without quietly relocating your bookmark. Where a control's only job
was moving the cursor, it becomes a label rather than a button, so nothing on
screen looks pressable and does nothing.

**The workbench steps aside too.** The Manuscript's pacing curve and its
plot-thread filter are the author's instruments — the curve plots ratings you
cannot see or set, and a thread's name is the author's shorthand for an arc,
which on a subplot you are seven chapters into is a summary of where it goes. So
neither is offered while reading, and the chapter list starts at the top of the
screen, which matters most on a phone. A character's tabs work the same way: one
with nothing behind it is not offered, because *none* is an answer to a writer
and a dead end to a reader.

**A chapter's one-line summary is shown on a phone**, wrapped onto its own line
under the title rather than dropped for want of room. It is the answer to "what
happened in chapter 3 again?", which is the question the screen exists for.

**The words change with you.** A character page leads with the description
rather than with the colour Kathala draws them in, and the search box offers
to search *this book, as far as you have read* rather than "your world and the
prose you wrote" — which matters, because a word from three chapters ahead
really does return nothing, and the honest reason is not "no results".

**Help knows which of the two you are.** While reading it opens with **Reading a
book** — where your place is kept, how to move it, what the ✕ beside it does, and
what is being held back — and leaves out the sections describing screens reading
mode has taken away.

**Showing the whole book asks first.** The ✕ beside your place — in the top bar,
and in the chapter bar along the bottom, where it is labelled **Clear where you
have read to** — drops back to the full world, every character, place and
subplot the story has not introduced yet. While reading
that undoes the thing reading mode is for, so both of them ask before doing it,
and both offer to step the cursor instead. While writing, where "all chapters"
is just the default view, it stays a single click.

**The chapter bar shows numbers, not titles, for what you have not read.** Along
the bottom of the screen a chapter you have reached carries its title, and one
you have not carries only its number; the scenes inside it are named by their
position — *"Chapter 9, moment 1 — not yet reached"* — rather than by what
happens in them. A chapter title is often the event itself, and dimming one you
can still read is not hiding it.

**Skipping ahead asks first.** Moving your place on into the next chapter, or
back to any chapter, happens the moment you click. Jumping two or more chapters
forward asks — it will show you everyone and everywhere the story introduces in
between. Coming back hides them again; what it cannot do is unshow them.

**A chapter you have not reached yet does not open.** On the timeline its row
does not expand — the scene list inside would name what happens in it — and its
summary stays hidden, as it always has. The chapter's own title stays visible,
because that is printed on your book's contents page.

Opening it directly — from a link, say — puts a panel beside the book saying so,
rather than showing you the scenes, the character states and the summary of a
chapter you are still ten evenings away from — and the same
holds for a character, an item or a lore page you have not met, however you
arrive at it. A chapter you *have* reached opens fully, and the author's notes
on it are shown as writing rather than as a box to type in.

The map is read-only in the same way, including the parts you change by hand
rather than by button: location pins and character pins cannot be dragged to
new positions, characters cannot be dragged onto the map from the sidebar or
placed with the crosshair, and right-clicking the canvas no longer offers to add
a location, label, route or region.

Opening a character or a place on the map **shows** what is recorded at the
current moment — alive or dead, where they are, what they carry, the journey
they made and the author's notes on it — and offers no way to change any of it.
The empty boxes go with the rest: a note nobody wrote is simply absent rather
than an invitation to write one.

You can still pan, zoom, drill into sub-maps, follow journeys and export the map
as a PNG — everything that reads it.

The dashboard becomes a way in rather than a progress report. Recent Scenes,
Scene Status, Writing Progress, Cast Balance, Plot Threads and Motifs all
measure the manuscript rather than the story, so they go, and the tiles stop
talking about *your* cast and *your* catalogue — they count what you have met
so far, chapters as well as scenes. It also says outright that reading mode is on, where you have read up
to, and what that is currently keeping back — *12 characters, 4 places and 2
items you have not met* — with a **Read the book** button when the world carries
its text, a link to set where you have read to, and a link to the setting that
turns reading mode off. It is
the screen the Library lands you on, so it is the one that should not leave you
guessing what changed.

![The dashboard in reading mode](images/61-reading-mode-dashboard.png)

Detail screens show the same information without the editing furniture. A
character's page is read straight through — their description, where they
stand, what they carry, their goals, relationships and factions — with no Edit
button and no form fields. Lore pages render as articles, and the Lore index
drops page menus and categories with no reached pages so unreached headings
cannot give away what is coming. A knowledge fact shows
what it is and who knows it, without the controls that set when the reader is
let in on it. On the map you can still measure distances and export the picture;
you cannot move a marker, relabel it, or replace the image.

**Settings** keeps only what a reader can decide — the theme, and whether to
carry on reading this way. Travel speeds, the continuity threshold, word target
and deadline, the calendar's own definition, folder sync and the HTML export
all describe the draft rather than the story, so they wait. (The HTML export
would write out the whole world regardless of your chapter cursor, so offering
it here would hand you the ending in a file.)

To edit a world anyway, turn reading mode off in **Settings**. It says what that
will do before you press it: the whole world comes back at once, including the
characters, places and subplots you have not read yet, though your place in the
book is kept so turning it back on resumes where you were. Everything comes
back exactly as it was.

The books under **Structure only** carry **no text from the books**: they are
structural references, characters, chapters, scenes, places, relationships and
lore. Those under **Books you can read** carry the whole text as well, from the
Project Gutenberg edition their card names. All of them are unofficial and fan-made, and are not affiliated with or endorsed by the
authors or publishers.

Chapters are named as the book names them, including where the book uses only
numbers or its own divisions — *Chapter IV*, *Letter II*, *First Period — The
Loss of the Diamond: Chapter 1*. Five books number or letter their chapters
without naming them and would be hard to navigate that way: *Jane Eyre*, *The
Iliad*, *The Odyssey*, *The Woman in White* and *Wuthering Heights*. Those carry
descriptive names written for the world, and each says so on its own **Lore**
page, so you can tell an author's title from ours.

### Reading mode on your own world

Reading mode is a per-world setting, so it works on anything — not just library
worlds. Turn it on with **Use reading mode** in **Settings** before handing a
world to a beta reader and they can follow along without the ending being
spoiled by the cast list. The button keeps its name both ways: it shows pressed,
with *Reading mode is on.* beside it, while it is on, and pressing it again turns
it off.

> **Note:** downloading a world you already have **replaces** your copy and
> discards any changes you made in it, so Kathala asks first. Use it
> deliberately when you want the original back.

---

## Import a manuscript

Already have a draft? **Import Manuscript** (on the world selector) turns it into a
new world in one step, so you don't have to re-enter every chapter by hand. It's
the mirror image of the manuscript *export* — bring a draft in, and everything
else (word counts, continuity, pacing, the reading view) works on it immediately.

Choose a Word `.docx`, a `.md` or a `.txt` file (or drop one on the dialog), or
just paste your text. A Word draft is read as Word lays it out, below. Text is
parsed with a few predictable rules:

- **Chapters** — a Markdown `#`/`##` heading, or a line on its own that reads as a
  chapter heading, begins a new chapter: *Chapter 7*, *Chapter Seven*, *Part Two:
  The Sea*, *Prologue*, *Epilogue*. A `Chapter 7: The Reckoning` heading keeps
  *The Reckoning* as the title, and so does the Markdown export's own `Ch. 7 — The
  Reckoning`. A sentence that only *starts* with one of those words — *Part of the
  house was dark, and she went on.* — is prose, not a chapter. And a heading typed
  twice, the second straight under the first with nothing between (*CHAPTER ONE*,
  then *PROLOGUE*), is one chapter, not two.
- **Scene titles** — where the chapters are `#` headings, a `##` heading starts a
  scene with that title: the way the Manuscript's Page writes a book, and the way
  Markdown export does with **Scene titles as ## headings**. So a book exported
  and imported again comes back as the same chapters and scenes. A `##` that
  reads as a chapter (*Chapter 3*, *Part Two*) is still a chapter; and in a file
  with no `#` chapters, `##` headings are chapters, as many manuscripts have them,
  with `###` headings starting titled scenes beneath them (deeper headings, `####`
  and below, stay in the prose).
- **Book title** — if the file opens with a single `#` heading (your title) followed
  by a chapter, that heading becomes the world's name rather than a chapter.
- **Scenes** — a line of only symbols — `* * *`, `***`, `---`, a lone `#` — splits a
  chapter into scenes. Paragraph breaks inside a scene are preserved. Prose before
  the first heading becomes an untitled opening chapter.

A live **preview** shows exactly how it will land — chapter, scene, and word
counts, plus the chapter list — before anything is created. The world name is
prefilled from a detected title (edit it if you like), and **Import** drops you
straight into the new world.

![Import a manuscript](images/22-import-manuscript.png)

Each parsed scene becomes a scene with its prose attached — named by its `##` or
`###` title where it had one, *Scene 1*, *Scene 2* where it did not — so the imported draft
flows straight onto the Manuscript's Page and Read, and reads back as one continuous document.

### From a Word draft

A `.docx` stands in for the text box: the file is named at the top, with **×** to
put it back, and the preview says what came in besides the words and what did not.

![Import a Word draft](images/22b-import-word-draft.png)

- **Chapters and scenes by Word's heading styles**, read by the style's name, so a
  draft written in a French or Portuguese Word (*Titre 1*) reads the same as an
  English one, and so does a style of your own set to an outline level. Under the
  chapters' level, the next heading down titles a scene, including one straight
  under a bare *Chapter One*: it is that chapter's first scene. (Only in a file
  Kathala itself wrote, which it knows by the marks it puts round each scene, is
  the heading under *Chapter One* the chapter's own title.) The preview lists
  each chapter's scene titles, so you can see how it was read before you
  import. A draft with no heading
  styles at all is read by its lines: a chapter heading on a line of its own, or a
  short line at the top of a new page.
- **Parts.** Where the top headings are all *Part …*, *Book …* or *Volume …*,
  the chapters are the headings under them. Kathala has chapters and no parts, so
  each part's name goes in the notes of the chapter it begins (*Begins Part One*).
- **Scene breaks** — a line of symbols, a paragraph in a *Scene Break* style, or
  more empty paragraphs than the draft usually leaves between two of its own.
- **Italics** come in as italics, whether set by hand or by a character style
  such as *Emphasis*. Bold and underlining come in as plain words, and the preview
  says so.
- **Tracked changes** are taken as accepted: the text as Word shows it with *No
  Markup*. The preview counts them.
- **Comments** become notes on the words they were on, with their replies, their
  dates, and whether they were marked done. One on a chapter's heading or on the
  title page is a note on that line, as an editor's are when you
  [bring in their edits](#an-editors-changes-through-word).
- **A title page** — what stands before the first chapter with no paragraph of
  prose in it — is not a chapter. Its title (Word's *Title* style, or its large
  centred line) becomes the world's name; its other lines (contact details, the
  word count, the byline) and a closing *END* are left out and listed in the
  preview.
- **Images, tables, footnotes and endnotes** are left out, and the preview counts
  each.

---

## Generate a world from AI

If your story lives in your head or in a synopsis rather than a finished draft,
**Generate World from AI** builds the whole structure — characters, factions,
relationships, chapters, scenes, and who-knows-what — from a story document, using
any AI assistant (ChatGPT, Claude, Gemini…).

![Generate world from AI](images/23-generate-ai.png)

1. **Copy the prompt** from the dialog and paste it into your AI assistant,
   followed by your story text.
2. The assistant replies with a compact JSON **story spec**.
3. **Paste that JSON** back into the box in the dialog. A live preview shows what
   it found — character, chapter, scene, and faction counts. A ```` ``` ```` code
   fence around the answer is stripped for you, so paste it exactly as given.
4. Click **Import world** and you land in the finished world.

The prompt deliberately asks for a *compact* spec — entities are referenced by
**name** rather than long ids, and a character's state is recorded only when it
**changes** (they appear, move, gain or lose an item, or die). That keeps the
AI's output small, so even a full novel fits in one response without getting cut
off — Kathala expands the compact spec back into the full model on import, so
nothing is lost.

The spec can carry most of what you would otherwise set by hand:

- **Places.** A scene's place and where a character goes become real
  [places](#maps), ready to pin on a map later. Characters stand there until the
  story moves them, and items they pick up are in their hands from that scene on.
- **Family.** Parents (birth, adoptive or step) and partners, drawn in the
  [family tree](#family-tree).
- **Who people turn out to be.** A character revealed as another at a scene,
  names and aliases that change part-way, and off-stage figures such as
  ancestors.
- **Factions.** Members who join and leave at given scenes, and how factions
  stand toward each other.
- **Lore and secrets.** Lore pages linked to the people and places they are
  about, shown from a given scene; secrets with their spoiler words.
- **Custom fields.** The spec can define its own [custom fields](#custom-fields)
  and fill them in.

Each character's state is recorded only where it changes, as if you had entered
it yourself. A place or note you set later at an earlier scene carries forward
until the next change.

> **Tip:** you don't need a polished manuscript. A detailed synopsis, an outline,
> or a wiki-style summary all work — the more detail you give, the richer the
> generated world.

---

## Start a sequel

Writing a series? **Start a sequel** builds book two (or three…) from an existing
world, so you don't rebuild your cast and setting from scratch. Find it on a world
card's menu (the ▾ next to Export) on the world selector.

![Start a sequel](images/25-start-sequel.png)

One dialog lets you choose exactly what carries over — everything is selected by
default, and you tick off what doesn't return. It shows a section only for what
the world has: a world with no factions, items or maps offers its characters
alone.

- **Characters, factions, items, and maps** — pick which come along. Each is
  copied with a fresh identity into the new book (portraits and map images
  included).
- **Relationships continue** — a carried-over relationship starts book two in the
  state it *ended* book one (its final label, sentiment, and strength), and each
  character arrives at their book-one ending status (alive or dead).
- **“Previously…” lore** — optionally turn book one's chapters into a recap: one
  lore page per chapter, grouped in a *Previously — {book one}* category. Your
  existing world-building lore can carry forward too.
- **Seed an opening chapter** — optionally start book two with an opening chapter
  in which every returning character is already placed at their book-one ending
  location and inventory, so continuity is wired from page one.

The sequel is a **copy**: it's a fully independent world, so editing it never
changes the original. Book one's chapters, scenes, and scene prose are *not*
copied — book two is a fresh narrative that begins where the last one left off.

A copy suits a book that should go its own way. For books that keep one cast and
one world, so that a fix made in one is made in all of them, make a
[series](#a-series) instead. A sequel you have already started can still
[join one](#join-a-series).

---

## A series

A **series** is a set of books that share one bible: one cast, one set of items,
places and maps, factions and lore. Correct a character's eyes, a place's history
or a lore page in any book of the series, and every book has the correction at
once. Each book keeps its own story: its timelines, chapters, scenes and prose,
and every state recorded at a scene.

**Make a series** from a book's card on the world selector (the ▾ next to
Export). Name the series, and the book becomes its first: its cast, items, places
and maps, factions and lore, with their pictures, become the series' own. Its
chapters and prose stay with it.

![A series on the world selector](images/25b-series.png)

The series then stands on the shelf as one card, its books listed in reading
order (and moves to the **Reading** shelf automatically when all of its books
are in reading mode). Use the pencil button on the card to rename the series,
add a summary, or upload/link a **cover image** — the cover travels with the
series when you export it. **Add a book** puts a new one at the end, and it
opens with the series' cast, places and lore from its first page. A book's
dashboard says where it stands: *Book 2 of The Salt Books*. Its setup guide does
not ask for a first character: it says *Your series' cast is here — 3
characters* and moves on. A name you type in a book of a series that its cast
already has, by name or alias, is that person — **Add Character** says *Anna
Brisk is already in your series' cast* rather than making a second one.

- **Each book opens where the one before ended.** At book two's first scene,
  everyone is as book one left them: alive or dead, where they were and how they
  travelled, what they carried. So is each item's holder and condition, and each
  place's and region's state. Record a change in book two and it holds from that
  scene on; until then, a correction made in book one shows in book two at once.
  A relationship's state stays in its book, since a new book often opens one
  again. The end of a book is its last scene; in a book of several eras, that
  scene's era. A book of several eras opens on it in each of them, so a frame
  story and the tale inside it both carry on from the book before.
- **The Continuity Checker reads on from the book before.** Someone dead at the end
  of book one and alive in book two is a warning that names book one, unless you
  tick *They came back in this scene* where they return. In a book of several
  eras that is asked once in each era they are alive in.
- **Made in a later book, shared by all.** A character, place or item you create
  while writing book two belongs to the series, so book one's lists show it too.
  Its card there says where it first appears, *First in The Second Road*, so a
  character who arrives in book three does not look like one book one forgot.
- **In this book only.** For someone who belongs to one book alone, tick *In this
  book only* under their name on their page (or under a place's or item's).
  The other books' lists, pickers, maps and search leave them out. It is offered
  only while no other book's scenes have them in them. A name typed in another
  book's scene header still finds them.
- **Deleting** a shared character, item or place says which books have them in
  their scenes, and how many scenes in each, since it takes them from every book:
  *Anna appears in The Salt Road (3 scenes) and The Second Road (1 scene).*
- **Reading a later book.** In reading mode, opening book two or later asks once:
  *Have you read the earlier books?* If you have (the answer offered first),
  everyone and everything they met is shown from this book's first page. If not,
  this book keeps them back until it meets them itself, as a first book does, so
  nothing from the earlier books gives their endings away. Change the answer
  under *Reading mode* in the book's Settings.

  ![Have you read the earlier books?](images/25e-series-reading.png)

- **Undo** takes back a change to the shared cast from the book you made it in,
  and only there: Undo in book two never reaches back to an edit made in book one.
- **Deleting a book** leaves the series and its cast as they were. **Deleting the
  series** (the bin on its card) names its books and removes them all, with the
  cast and world they share.
- **Take a book out of the series** with the arrow that appears beside its name
  when you point at it on the series' card. It becomes a book on its own with its own copy of the cast, items, places
  and maps, factions and lore it shares now, and its scenes and records keep
  pointing at them. From then on, a change to its copy is not made in the series,
  and a change in the series is not made in it. Whatever is kept *in this book
  only* goes with it, and the other books are numbered again. It can join a series
  later.
- **Dissolve series**, on its card, does the same for every book at once and then
  removes the series: nothing in the books is lost, they just stop sharing.
- **Folder sync** keeps the whole series, not one book: choose a folder in any
  book's [Cloud Sync](#cloud-sync) and it holds the series as one file,
  `The_Salt_Books_series.pwk`, with the shared cast and world and every book.
  Every book of the series shows the same folder and the same standing, and an
  edit in any of them is saved to it. A book taken out of the series, or the
  books of a dissolved series, are no longer saved there: choose a folder for each
  to keep it in one.
- **Exporting a book** writes it as a book on its own, with the cast and world it
  reads from the series, so the file opens anywhere as an ordinary world. What is
  kept to another book is left out of it. A book's own file is not brought in
  over a book of a series, or over a series: bring in the series' file instead.
- **Export series**, on the series' card, saves the whole series in one `.pwk`:
  the cast and world the books share, every book, and every picture. Import it
  the usual way. Into a library without the series, it comes in as it was. Over
  the series it is a copy of, you are asked how:
  - **Merge** keeps what you have written here since, takes what the file adds or
    changed later, and deletes here what was deleted there, in the shared cast
    and in each book. A book only here is kept.
  - **Replace** makes the series the file's: its books, cast and world as they
    were saved. A book only here is deleted.

  A book of the file that is in your library on its own, or in another series,
  is not taken over: the import stops and says which.
- **Bringing a book's own file back in**, after taking it out of a series or
  deleting it from one, gives its cast and world their own ids where the series
  still has them. The series keeps its own, and the book comes in on its own.

![Book one's cast, with a character from book two](images/25d-series-first-in.png)

### Join a series

A book you wrote on its own, or a sequel made with *Start a sequel*, can become
the next book of a series: **Join a series** on its card's menu. It is offered
once there is a series on the shelf.

![Join a series](images/25c-join-series.png)

The book has its own copies of people and things the series already has: a
sequel's Anna is a copy of book one's, with nothing to say they are the same
person. So the dialog lists each copy beside the series' record of the same name,
and of the same kind: people, items, maps, places, routes, regions, travel
modes, factions, lore categories and pages. A person is also matched by one of
their other names. Each match is taken unless you say otherwise. Choose *Not a
match* for a namesake who is somebody else.

- **A match** is removed from the book. Every scene, state, note, task and
  dismissed warning that named the copy names the series' record instead, so
  the book's Anna is book one's Anna, and she opens the book as book one left
  her. Where the series' record has left something empty, such as a description
  or a portrait, the copy fills it, and its other names and tags are added. The
  series' own words stand everywhere else.
- **Anything not matched** joins the series as it is, with everyone else listed
  under *Joining as new*.
- **Relationships, memberships and stances** between two matched people or
  factions are the series' own where it has them, and join it where it has not.
- The book goes at the end of the series. Undo cannot take the join back, so
  export the book first if you may want it as it was.

---

## The world dashboard

Opening a world lands you on its dashboard — a bird's-eye view of the whole
project. Stat tiles summarise the timeline, cast, maps, relationships, items,
snapshot coverage, and continuity status. The cast tile's **alive and dead
split is as of the moment you are on**, like everything else in Kathala — move
the cursor back before a death and the count moves with you. Someone the story
has not reached yet counts as their first recorded state says: alive, unless
they are first recorded already dead. Only a character with no state recorded
anywhere is counted by the *alive* box on their own page. The maps tile
counts your top-level maps, and the sub-maps inside them beside that (*1 · 2
sub-maps*). Below them are recent scenes, scene
status, writing progress, and analytics panels (Cast Balance, Plot Threads, and
Motifs & Themes, covered later). Worlds with linked timelines also show a
**Timeline Links** summary.

**Recently edited** lists the five scenes you changed last, each with how long
ago — so the order reads from the rows rather than from the columns they fall
into. Writing a scene's prose on the Page counts as changing it, as much as
editing its details does: a scene you have just written in comes first. The **Snapshot coverage** tile shows how much of the story has state
recorded against it — including scenes whose whole cast carries state forward
from earlier — and opens the [Character Arc grid](#character-arc-grid),
which is where you fill the gaps in.

**Suggested next steps** above the tiles surface Story tools when a draft
reaches the point where they pay off — such as **Calendar** once you record day
counts on scenes, **Structure** once you have three or more chapters, **Arc**
once multi-chapter states are ready to compare, and **Knowledge** once a larger
cast spans several scenes — along with a high-confidence continuity check when a
deceased character appears in a later non-flashback scene's cast (prose mentions
alone are never flagged). Every optional nudge is dismissible and disappears
automatically once acted on.

![World dashboard with contextual Suggested next steps above the tiles and the slim collapsible navigation rail](images/03-dashboard.png)

The tiles are links — click **Manuscript**, **Characters**, **Maps**, or any other
tile to jump straight to that area.

### Getting around

Every screen in a world shares a **left navigation rail**. By default it's a slim
strip of icons to keep your workspace wide; **hover** it to slide out the full
labels, or click the **pin** at the bottom to keep it expanded. The four everyday
screens (**Dashboard**, **Manuscript**, **Characters**, **Maps**) sit at the top,
**Story tools** opens the remaining worldbuilding and analysis screens in a fixed
order (with a pin button beside any tool you want to keep visible while Story tools
is collapsed), and **Settings** stays at the bottom above **Pin open**.

![Pinned navigation rail with Story tools expanded below the four core screens and Settings at the foot](images/37-navigation.png)

On a phone the rail is replaced by a **☰ menu** in the top bar. The top bar
itself keeps the [time cursor](#core-concept-the-time-cursor) and its steppers,
undo, redo and search, and the logo takes you back to the world list. **Recent
changes**, the **Writer's Brief**, the **Continuity Checker** and **Help** are at
the foot of the ☰ menu, under the screens. The world's name is not shown, and
nor is the backup chip: see [What leaves your device](#what-leaves-your-device).
A laptop window narrower than about 1024 pixels is laid out the same way.

**An empty section tells you what to do about it.** Wherever a list or panel has
nothing in it yet, it says what belongs there and offers the way to put it there
— the control itself if the thing can be made from where you are, or a button to
the screen that makes it if it cannot. Empty **Story tools** screens also show a
small schematic preview of how the screen lays out once populated (hidden while
reading, and omitted on a search with no matches). A character with no scenes,
for instance, offers **Open Manuscript**, because a character joins a scene from
the scene. The exception is when the control is already sitting right beside the
empty list: a *+ Add character…* picker under an empty cast says both that it is
empty and what to do, so nothing repeats it.

![An empty Character Arc screen showing its schematic miniature preview and Go to Manuscript call to action](images/164-empty-story-tool-preview.png)

**A greyed-out button tells you why.** Where an action needs more than one thing
before it can run — *Save route* wants a name *and* two points, the relationship
dialog wants two different characters *and* a label — a short line beside it says
what is still missing, all of it: *"Needs a name and two points."* It narrows as
you fill things in and disappears the moment the action is free, so it is never
standing text you have to read twice.

### Writing progress

As you write scene prose — on a scene card, on Page, or in Focus mode — Kathala keeps a lightweight
per-day log of the words you add and the words you cut. The **Writing Progress** panel on the
dashboard turns that into an at-a-glance readout:

- **Total words** across the whole manuscript.
- **Words today** — the net change since midnight (green when you've added),
  with the words **added** and **cut** beside it. Rewriting a sentence adds some
  words and cuts others, so a morning of revision can come to nothing net and
  still show the work.
- **Day streak** — consecutive days on which you added or cut words.
  - **A day of revision counts.** A day you only cut 800 words keeps the streak,
    and so does a day of rewording whose net is nothing. A day with no writing
    at all breaks it.
  - A blank day today doesn't break a run you're still in the middle of.
  - Days logged before Kathala kept added and cut apart count as they did, by
    their net.
- A **daily session goal** — set a per-day word goal and a ring fills as you
  hit it today.
- A **burndown bar** against your book **word target** (set it under
  *Manuscript* in [World settings](#world-settings--export)), showing percent
  complete and words to go.
- A **14-day strip** of daily output so you can see your recent momentum.
- Your **sprints**: today's, and the last 30 days' (below).

What counts as a word added or cut is the words a save changes. Moving words
between scenes — a split, a join — adds and cuts nothing. Find & replace counts
what it puts in and takes out.

![Writing Progress: words today added and cut, a seven-day streak with a day of revision in it, and today's sprints](images/44-writing-goals.png)

### Writing sprints

A **sprint** is writing for a set time and seeing what you wrote in it.

- **Start one** from **Sprint** in the Page's toolbar, or in Focus mode's
  header. Choose **15**, **25** or **45 minutes**, or type a number of minutes
  and press **Start**. The length you chose last is offered next time. On a
  phone, **Sprint** is under **Book tools**, and in Focus mode's header.

  ![The sprint menu on the Page: 15, 25 or 45 minutes, a number of minutes, and the sound at the end](images/150-sprint-start.png)

- **While it runs**, the countdown takes the button's place, beside the text
  and never over it, with **Pause** and **Stop**.
  - Paused, the clock stands still, and words you write then aren't in the
    sprint. **Resume** carries on, and the end moves on by the time you paused.
  - **Stop** ends it early; it is kept with the time it ran, and a notice says
    what it was (*Sprint stopped: 148 words added, 12 cut in 9 minutes.*).
  - Words you have just typed are saved and counted before it pauses or stops.

  ![A sprint running: 24:58 left, with pause and stop, in the Page's toolbar](images/151-sprint-running.png)

- **At the end**, whatever screen you are on, a notice says what it was:
  *Sprint done: 412 words added, 38 cut in 25 minutes.* Words you were typing
  as the time ran out are saved first and counted.
  - The sound at the end is off. Tick **Sound at the end** in the sprint menu
    to hear a short tone; the choice is kept on this device.
- **A reload doesn't lose it.** The countdown carries on where it was, and a
  paused sprint is still paused.
  - Close Kathala mid-sprint and it is ended at its planned end the next time
    you open the world, with the words you wrote before closing, and a notice
    says so.
- **One sprint at a time** in a world. It counts every scene you write in while
  it runs, on any screen.
- The dashboard lists **today's sprints** — when, how long, words added and
  cut — and the **last 30 days**: how many, the minutes, and the words.
- **Finished sprints travel with the world** in an export and in a sync, as
  the log does. A sprint still running stays on the device it runs on.

### Deadline & projection

Give the book a **deadline** (also under *Manuscript* in World settings) and the
panel adds a forecast: the **words/day** you'd need to finish on time, and — from
your recent pace, the last seven days or the days since your log began where
that is fewer — a **projected finish date** with an **on track** / **behind
pace** badge. It's an honest read on whether your current rhythm will get you
there.

The log, target, and deadline all travel with the world through export/import, so
your streak and history survive a backup or a move to another device.

---

## Manuscript: chapters & scenes

The Manuscript is the spine of your story: chapters, each holding an ordered
set of **scenes** (scenes/beats), and the book they make. It is **Manuscript**
in the navigation, and **Book** in reading mode. It was called the Timeline
until the Timeline and the Manuscript became one screen; a link or bookmark
that still says `/timeline` opens the same place here.

**It is one page.** Down the left is the **binder** — every chapter in the
timeline, opened to show its scenes — and beside it is the **book**: every
chapter at once, with the orders, filters and actions described below. There is
no separate chapter screen. Opening a chapter — from the binder, or the open
button on its row — opens it *in the book*: its row opens out and comes to the
top, and the chapter's own panel appears beside the list, as described under
[Opening a chapter](#opening-a-chapter). **Whole book** at the top of the binder,
or the ✕ on the panel, closes it again. A **pacing curve** across the top plots
dramatic tension chapter by chapter once you rate scenes, so you can see the
shape of your story at a glance. Until you have rated something there is no
curve to draw, so the panel is a single line telling you where the ratings live
rather than an empty grid; the plot appears with the first rating. It is drawn
at a fixed width per scene and its panel is only as wide as the curve needs, so
an early draft gets a small chart rather than a small chart in a very large
frame; on a long book the panel takes the full width and the curve scrolls
inside it.

![The Manuscript on Cards](images/04-timeline.png)

- **Narrative vs. Chronological** — toggle between the reading order and the
  in-world order (useful when you use flashbacks or in-world dates). Each scene
  in in-world order shows its date — *11 Firstwatch, 311 AL* — where the world
  has a [calendar](#world-settings--export), and its day count where it has
  none.
- **Cards, Page and Read** — Cards is the book as a list of scene cards, as
  below. **Page** is the same book as one document you write straight through,
  and is where the Manuscript opens until you choose otherwise;
  see [Writing on one page](#writing-on-one-page). **Read** is the book set for
  reading; see [Reading the book](#reading-the-book).
- **Add Chapter**, **New Timeline** (for alternate/parallel timelines), and
  **Generate with AI** all live in the header.
- **Every scene is a card.** Closed, it shows its title, status and tension,
  and who and where it holds. Click it to open it out, and it is the whole
  scene — the draft to write in, the description, the cast, the setting —
  edited in place. **View from here** inside puts the time cursor on that exact
  moment, and the same button on a chapter row puts it on the chapter's first.
  Opening a card does not move the cursor: reading down the timeline would
  otherwise keep changing what every other screen is showing you.
- Each chapter row, and each scene card outside the open chapter, has an
  **open** button that opens its chapter.
- **Add Chapter asks for a number**, and suggests the next free one. Type any
  number you like: a free one is simply used, and 0 makes a prologue. A number
  that is already taken puts the new chapter *there* — the chapter holding it
  moves up one, and so does each after it until a gap. In a book of several
  timelines the numbers are the book's, not the timeline's: the next free one
  is one past the book's last chapter, whichever timeline it is in, and the
  chapters that move up are the book's too (see
  [one book, one numbering](#one-book-one-numbering)). The dialog says which
  ("Chapters 3–7 become 4–8") before you add anything, and one Undo takes all of
  it back. A chapter already made is moved in the [binder](#opening-a-chapter):
  Alt+↑ ↓, or drag it.

  ![Add Chapter says what a taken number moves](images/68-add-chapter-number.png)
- **The ↑ ↓ arrows on a scene move it, including out of its chapter.** At the
  top of a chapter, ↑ moves the scene to the end of the one before; at the
  bottom, ↓ moves it to the start of the one after, and the button says so
  before you press it. Only the very first and very last scenes in the book have
  nowhere to go. This does the same thing as dragging the scene in the binder,
  so either route is fine — the arrows just don't need a mouse.
- **View from here** on a chapter row moves the time cursor to that chapter's
  first moment; it reads **Viewing** while the cursor is inside the chapter, and
  pressing it again goes back to *All chapters*.
- **Every chapter row says how much chapter there is** — *3 scenes · 1,240
  words* — without opening it. A chapter you have outlined but not yet written
  shows only its scene count, and an empty one says *No scenes*. Beside the
  counts, a status pill rolls the chapter's scenes up to the **least advanced**
  of them: four Final scenes and one Idea reads *Idea*, because the chapter is
  not finished until all of it is. Hover the pill and it tells you which of the
  two it means — *Every scene is Final*, or *Least advanced of 5 scenes: Idea*.
- **A scene's ⋯ menu also moves it.** *Move to chapter…* sends the scene to
  another chapter of the same timeline, picking from a filterable list — the
  same act as dragging it in the binder, for when you are already looking at
  the scene. The chapter it is in is not offered, since that
  is not a move.
- **Join with next scene…**, in the same menu, folds the next scene in the
  chapter into this one: its prose goes on the end after a paragraph break, and
  whoever and whatever was in it is in this one. It asks first. The character
  states recorded at the next scene move here with it — where both scenes
  recorded one for the same character, item or place, the later is kept, since
  the joined scene ends where the next one ended — and anything that pointed at
  it, a goal's end, a thread's resolution or a note on its words, points here. **One Undo parts them
  again**, prose and states and all, and so does one Undo of a split. Each keeps
  the scene's text from before in its History too. The last scene of a chapter
  has nothing to join.

  ![Joining a scene onto the one before it: the dialog names both scenes, and says the later state is kept](images/71-join-scene.png)
- **Inside a book, deleting is always one step in.** A chapter row, a scene card, a character's
  header and a lore card each carry a **⋯** menu, and delete lives inside it,
  set apart and in red. Nothing destructive sits in the row beside the everyday
  controls, so there is no trash icon to catch a stray click on the way to
  *open* or *move earlier*. The menu opens by click or by pressing **↓** on it,
  and **Escape** closes it and puts focus back. (A whole world is deleted from
  its card on the Worlds screen, with a small trash icon that shows on hover and
  asks before it acts: see [Keyboard, screen readers and touch](#keyboard-screen-readers-and-touch).)
- Select scenes with their checkboxes; **Shift+click** selects a range. The bulk
  toolbar can move the selection to another chapter, add a tag, or delete it.
- The chapter bar at the bottom of the screen also lets you **play the story**
  (on the Map screen) and **Compare chapters** — a diff of exactly what changed between any two points
  (who moved, gained or lost items, died, or shifted relationships). It appears
  as soon as there are two chapters to compare, and opens with both sides
  already chosen. What it reads is the **state recorded at each chapter's last
  scene** — not the prose: two chapters full of writing but with no character
  states set will tell you there is nothing recorded to compare, rather than
  that they are the same. A changed **status note** is shown in full, the old
  version above the new one, since a note is the one thing in that list long
  enough to need the room. On a phone, the Map screen's bar gives Compare's place
  to the player, so the scene and its steppers stay on screen; Compare is in the
  bar on every other screen.

  ![The Map screen's chapter bar on a phone: the player, the scene and its steppers](images/157-map-bar-phone.png)

![A chapter row's menu](images/58-row-menu.png)

### Writing on one page

**Page**, beside Cards in the Manuscript's header, shows the whole timeline as one
document: each chapter a `#` heading, each scene a `##` heading, and the scene's
prose under it. It is not a copy — it is the same prose the scene cards hold,
and the same titles. Write anywhere in it. What you type is saved to the scene
it sits under a second after you stop typing, or as soon as you click away from
the page — and if the browser tab is closed or reloaded inside that second, what
you typed is kept and written the next time Kathala opens. **Saving…** and
**Saved** beside the page's notices say which it is.
The same goes for what the page does with what you type. A scene heading you
have just made, or pasted, is finished when the page opens again if the tab
went first; a header line you have just left is read then; and a split or a
join is written whole or not at all, so a closed tab never leaves a scene's
words in neither scene, or in both. (A join the tab closed on before it was
written comes back as two scenes, each with its own words.)

**Who, where and what happens, as you write.** Under each scene's title the
page shows its [header](#the-scene-header): a line in square brackets that says
where the scene is, who is in it, and what happens to people, things, places,
names and relationships there — `[#The Black Lamb @@Agnes Merrow ^The Red
Lantern:@Agnes Merrow]` on one line, or a block of labelled lines. Every token
it takes is in [The scene header](#the-scene-header), and **Header cheat
sheet**, beside the Page's key hints, lists them.

**Who is speaking, offered.** When the prose of the scene you are in has
somebody speaking — *said Bruno*, *Bruno replied* — twice or more, and the
header does not name them, the page offers them beneath the header: *Speaking
here, not in the header: @@Bruno Vale*. **Alt+Enter** (or **Add to header**)
puts them on the line as if you had typed them, and the scene's cast is
recorded. **Alt+Shift+Enter** (or **Not here**) sets them aside, and they are
not offered for that scene again on this device. Nothing is written until you
take it. Somebody the scene only talks about — named, never speaking — is not
offered, and nor is anyone already in the cast, mentioned, or on the line. Nor
is somebody named inside another's speech: in *"Pell said it looked like his
aunt," said Tamsin*, Tamsin speaks and Pell is only quoted.

It is right most of the time, not every time. Tried on the Library's books
against the headers their curators wrote, a whole suggestion was right about
four times in five; on the writer runs' own books, 55 times in 56. Places,
things changing hands and deaths are not suggested: tried the same way, they
were wrong too often to offer.

![A scene on the Page, with the one speaking in it offered beneath its header](images/111-header-suggestion.png)

**Giving a fact away early, underlined as you write.** A fact's
[words that give it away](#knowledge), in a scene before the one where the
reader is set to learn it, are underlined in amber as you type them. Hold the
pointer on one to see where the reader learns it: *Gives away "Ilse is the
Opener": the reader learns this in Ch. 19.* In a book braided from timelines,
the reveal can be in another strand's chapter, and the underline names it:
*in Ch. 19, The Mercy*. At the reveal and after, the same words are the book
telling it, and are not underlined. It is the Continuity Checker's own
early-reveal check, run on the scenes in view, so the two always agree.

![A spoiler word underlined on the Page, in another strand’s chapter eight chapters before its reveal](images/112-page-early-reveal.png)

Retitle a chapter or scene by editing its heading — or by selecting its whole
line and typing the new one, `#` marks and all: the chapter or scene keeps its
place, its scenes and everything recorded against it. (Deleting a heading's line
with nothing typed in its place is different: that joins it to the one before,
below.) A last scene with no prose yet has an empty line under its heading, so a
click below it starts the scene rather than lengthening its title.

![The Manuscript's Page: the binder, the book as one document, and the open chapter's panel led by the scene being written](images/72-page-view.png)

- **The binder moves the page.** Pick a scene and the page goes to it, with the
  caret at the start of its prose; pick a chapter and its heading comes to the
  top, with its panel beside the page as on Cards. To add a scene after it, you
  need not go to its end: **Ctrl+Enter** (⌘Enter) does it from anywhere in its
  prose, and the line under the binder's list says so. Open the Manuscript from the
  nav and the page opens at the scene the time cursor is on — which, since the
  cursor follows you as you write, is the one you were last writing in.
- **And the page moves the chapter and the time cursor.** Write, click or step
  (Ctrl+Alt+↓) into another chapter and it becomes the open one: its panel is
  beside the page (on a phone, a tap away in the header) and the address names it. Go into another scene, in the same
  chapter or another, and the time cursor goes there — the top bar and the
  binder show the scene you are in, and so does the chapter's panel: it leads
  with that scene's details (below), and its Character States are marked
  **now** and opened. A scene nobody is in yet is still listed while you are
  in it, saying so. The caret stays where you put it. It moves
  on your way *into* a scene, so a cursor you move elsewhere from the top bar
  stays there while you go on writing in the same scene. Opened at the whole
  book, the page opens no chapter until you go into one.
- **The address takes the page there too.** A chapter's address typed or followed
  from a link, and **Back** and **Forward**, bring that chapter's heading to the
  top, as the binder does — including Back to a chapter the page itself had moved
  to as you wrote.
- **Enter on a heading** goes to the prose under it rather than breaking the
  title in two. On a chapter heading it goes to the chapter's first scene.
- **Ctrl+F** (⌘F on a Mac) searches the whole book. Use it rather than the
  browser's own find: the page only draws the part of the book on screen, so
  the browser cannot see the rest.
- **Type `## ` and a title on a line of its own to split a scene there.** When
  you leave the line — Enter, a click elsewhere — the scene becomes two: the
  prose above the line stays with it, and the prose below goes to a new scene
  with that title, in the same place and with the same people, exactly as
  **Split** does on a card. Pressing Enter at the end of the title puts you at
  the start of the new scene's prose. While you are still on the line nothing
  happens, so `## T` does not make a scene called "T" on the way to "The gate".
- **Type `# ` and a title on a line of its own to start a chapter there.** When
  you leave the line, a new chapter begins at it, straight after the chapter it
  was typed in, and the scenes after it move into it. In a book of several
  timelines, one typed after the last scene of a timeline's last chapter is the
  next chapter of the *book* — numbered after every timeline's chapters, since
  the other timelines' chapters already written come before it. Typed in the middle of a
  scene, the rest of that scene's prose goes on as the new chapter's first
  scene, under the same title, since prose belongs to a scene.
- **Paste a drafted chapter and its headings come with it.** Every pasted line
  that is `## ` and a title, or `# ` and a title, is made a scene or a chapter
  exactly as if you had typed it and left the line — so a chapter written
  elsewhere, with its scene headings, arrives as its scenes, and the headings
  are not counted as words. (A `#` that is not at the start of a line followed
  by a space, like `#nofilter`, stays text.) The page says what the paste made:
  *"The pasted headings made 3 scenes and 1 chapter."* Each is a step of its own
  for **Undo**, as a typed one is, so taking back a paste of three scenes is
  three Undos. On a scene card, which has no headings, pasted `##` lines stay
  text, and the card says that on the Page they would become scenes.
  A pasted scene starts with nothing recorded: not the setting or cast of the
  scene you pasted into, since what you pasted is new writing, not the rest of
  that scene. If a header — a `[ … ]` line or a `Place:` / `Characters:` block —
  sits straight under a pasted `## ` heading, it is the scene's header from the
  moment the scene is made, never part of its prose. It is read once the
  paste's headings are made, as leaving it would read it: the scene is set
  where it says, with whom it says. A long paste's headers take a moment to
  read, one scene at a time; close or reload the page before they are done and
  the rest are read when it opens again. The headers are read in the order they stand on the
  page, so a hand-off in one scene and another in the next end where the second
  puts them. Anything a header names that the world has not got yet is
  kept as typed, with the note above the page offering to create it, beside
  what the paste made. When more than one pasted header waits like that, the
  note names their scenes: *"The headers of "The tower" and "The belfry" were
  not applied, and wait as typed."* Each waiting header is underlined in amber
  on the page — an applied one is not — and the note speaks for one scene at a
  time: make what it names, or put the line right by hand, and it moves on to
  the next scene that waits. **Create all** makes every place, item, fact and
  person the waiting headers name at once, and every header is then read
  again. Its button says what it will make before you click, each person by
  name — *Create Anna Brisk and Bo Tallis, and 2 places* — since a name
  misspelt on a cast would be made a second person: put the spelling right
  first where one is. Once they are applied, the note no longer says the
  headers wait.

  ![Three pasted scenes whose headers name people and places the world has not got: a header underlined, the note on one of them, and Create all naming the two people it will make and counting the places](images/131-waiting-headers.png)

  A header
  pasted as the first lines of a scene that has none yet — typed `## Title`,
  Enter, then the header and prose pasted — is read the same way, and is the
  scene's header rather than its first paragraph.
  Pasted at the very end of a timeline's Page, a `# ` chapter is the next
  chapter of the *book*, numbered after every timeline's chapters, as a typed
  one there is; several in one paste keep their order.
- **Under a chapter heading, type `## ` and a title to give it a scene.** That
  is how a new chapter gets its first one — Enter on the title of a chapter with
  no scenes makes the line to type it on. Nothing but a heading can go there,
  since there is no scene to keep it: anything else is refused, and a `#` left
  on its own is taken away. A paste can go there if it starts with a `## `
  heading — a chapter's body, its first scene's heading first — and its scenes
  are made from it as above.
- **Delete a heading's whole line to join it to what is before it.** A scene
  joins the scene before, with everything recorded at it moved over, as **Join
  with next scene** does on a card; select the line and delete it, or select
  from one scene's prose into the next.
- **Or take a scene title's `##` away** — Backspace at the start of the title,
  or delete the marks — the other way round from typing `## ` to make one. The
  scene joins the scene before in the same way, and its title stays where it
  was as an ordinary line of that scene's prose.
- **A chapter joins the same two ways.** Delete its heading's whole line, or
  take its `#` away. Either way it joins the chapter before: its scenes go to
  the end of that chapter, and its synopsis, notes and word goal are added to
  that chapter's. Taking the `#` away keeps its title where it was, which is
  under the last scene of the chapter before, so it becomes the last line of
  that scene's prose. If the chapter before has no scenes there is nowhere to
  keep the title, so that is refused; delete the whole line instead.
- **Ctrl+Z inside the page takes back your typing since the last chapter or
  scene you made or joined, and then that itself**, whole; Ctrl+Shift+Z puts it
  back. The page shows the change the moment you make it, so you can go
  straight on typing. The top bar's Undo takes these back too, as it does
  everywhere else.
- **Part of a heading is refused**, with the reason above the page: typing
  into its `#` marks, or a line break in its title. So is joining the first chapter, or the
  first scene of a chapter, which have nothing before them, and deleting two
  headings at once.
- A line of prose that already started with `#` — in a book you imported,
  say — stays prose until you edit it.
- **The scene keys work on the page**, as in a scene card's draft, and are named
  above it:
  - **Ctrl+Alt+↓ / ↑** (⌘⌥ on a Mac) goes to the next or previous scene's
    prose, into the next chapter where this one ends. At either end of the
    book the caret stays put.
  - **Ctrl+Enter** (⌘Enter) opens the line for a new scene after the one you
    are in, with the `## ` typed for you. Type its title and press Enter, and
    you are writing in it — and the time cursor and **This scene** go with
    you. On a chapter heading, the line is for the chapter's first scene. A new
    scene starts **empty**: no setting, nobody in it. So its first line can be
    its [header](#the-scene-header), typed as one line —
    `[#The Garden @@Wren Halloway]` — which then says where it is and who is
    there, and is drawn as the block once you leave it.
  - **Ctrl+Shift+Enter** (⌘⇧Enter) opens the same line at the caret, so the
    prose after it goes to the new scene: a split. A split is the same scene
    going on, so the new half starts with the setting, cast, point of view,
    status and tags of the one it came from. Its people are recorded there
    too, where the scene they came from had them: change that scene's place
    afterwards and the new half keeps its own, as its header says. A note on
    words that went with it goes with them. A `## Title` typed at the very end
    of a scene moves no prose, so it makes a new, empty scene, as Ctrl+Enter
    does.

  Leave the line without typing a title and it goes again, with nothing saved.
- **The scene you are in leads the chapter's panel**, under **This scene**,
  so there is no going to Cards to mark a scene final or take somebody out of
  it:
  - its **status**, **dramatic tension** and **point of view**;
  - its **description**, the line that says what happens;
  - its **setting**, the **characters** in it, anybody **on the phone** to it,
    those only **mentioned**, and the **items** — each with a ✕ to take it off
    the scene and a list to add one. The page's `@` and `@@` could only ever add;
  - and under **More about this scene**: its story beat, elapsed time or
    exact day — a date, picked on the calendar, where the book has one, starting
    from the date the scene is on, with its weekday where the calendar has a
    week — flashback, tags, plot threads and motifs — and **New thread for
    this scene** and **New motif for this scene**, which make one and tag it
    here at once, so a subplot named while writing the scene it starts in does
    not cost a trip to the dashboard. Both are there even before the world has
    any threads or motifs.
  - the names the scene's prose uses that it has not recorded, under **Named
    in the text** — click one to record them as mentioned;
  - **History**, when the scene has earlier drafts, to compare or restore
    one;
  - and a **⋯** menu with **Move to chapter…** and **Delete scene**, as on
    its card.

  Each change is saved as you make it and is one step of Undo; a burst of
  typing in the description is one step. Setting and cast are what the header
  line is drawn from, so taking somebody out here takes them off that line,
  and a line edited on the page shows here. It follows the caret into each
  scene, and comes back into view if you had scrolled the panel away. It is
  the Page's: on Cards each scene's card holds the same fields, and it is not
  offered while reading.
- **Focus**, above the page, opens [Focus mode](#focus-mode) on the scene the
  caret is in, or on a chapter's first scene from its heading. It starts from
  what you have typed, even in the second before the page saves it. What you
  write there is on the page when you come back, with the caret in the last
  scene you were in.
- **Changes made elsewhere arrive.** A scene renamed in another tab, or put
  back by the top bar's Undo, shows on the page; anything you have typed on the
  page and not yet saved is kept.
- Page is offered on one timeline in narrative order, and on *All timelines* in
  chapter order. It is not in Chronological order, or in reading mode.
- **On *All timelines*, the whole braided book is one page**, every timeline's
  chapters in reading order, so you can write it as it will be read without
  switching tabs. A chapter heading there carries its timeline as a small menu
  after the title; pick another to give the chapter, and its scenes, to that
  timeline — or put the caret in the chapter and press **Alt+T** to move it to
  the next one, in tab order. Either is one step for undo. A `# Chapter` you
  type there goes straight after the chapter it was typed in, and belongs to
  that chapter's timeline; deleting a chapter's heading joins it to the chapter
  above on the page, whichever timeline that is. Each scene's `When:` is dated
  from its own timeline's start.

  ![The Page on All timelines: each chapter heading names its timeline](images/105-all-timelines-page.png)
- **`@` works on the page** as it does in a scene card's draft: type `@` and a
  name to pick a character, an item or a place, or `@@` to say a character is
  in the room. The name goes into the prose, and the record goes against the
  scene you typed it in. [Opening a chapter](#opening-a-chapter) says what each
  records, and [the scene header](#the-scene-header) how each is made. The
  keys are the card's too: Enter completes a name that exists,
  and only Tab or a click makes a new one.
- **The line saying where and who is there too.** Under each scene's title the
  page shows its [header](#the-scene-header) — the block saying where the
  scene is and who is in it — tinted, as a card's draft does, and drawn from the
  scene's records, so a change made in the cast panel or the setting shows up on
  it. It is not part of the prose, and is never saved, counted or exported as
  prose. Edit a line of it and leave that line, and the scene takes what it
  says; type one as a scene's first lines — or as one line — to give it one;
  delete it to clear your screen, and the scene is left as it was and the
  header comes back. A name this world has not got leaves the cast alone and is
  named above the page, with the line kept as you typed it so the spelling can
  be fixed there — and a place it has not got can be made from that note, as on
  a card. A header kept like that is still there, with its note, after a reload.
  The note is worked out afresh when the page opens, so anything you made in
  the meantime — a place added on Maps, say — is no longer called missing, and
  when it is about a scene other than the one you are in it starts with that
  scene's name: *"In "The bell": Nothing in this world is called…"* A header
line you were still typing when the tab was closed or reloaded is not lost:
closing the tab left it, so it is applied when the page comes back, as leaving
the line would have. `@` in it offers characters, and keeps the `@@`. Nothing can
  be typed above it: it stays first under the title. Words typed on its first
  line, in front of its `[`, become the scene's first paragraph, under it, when
  you leave the line: the header stays a header. A header line you are typing
  is not lost when something else saves meanwhile, such as a chapter you retitled a
  moment before. Joining a scene takes its header with its heading, every line
  of it, rather than leaving it in the prose.

#### Spelling

**Your browser checks the spelling** where you write prose: the Page, Focus mode
and a scene's text box. It underlines a word it doesn't know in red, as it does
everywhere else. It is turned off in the AI audit and the chapter AI dialog,
whose boxes hold prompts and JSON rather than prose.

**Your world's names are a second check.** A browser's dictionary doesn't know
*Teodora* or *Grimward*, so it underlines them, correct or not, and a page has
no way to teach it. Kathala marks a different thing on the Page: a word one or
two letters away from a name your world has. That might be *Teodroa* for
*Teodora*, or *Grimwrad* for *Grimward*. The mark is a blue wavy line, not the
browser's red.

![A misspelt name on the Page: Newcomin marked, and Did you mean Newcomen? offered](images/149-name-spelling.png)

- **Put the caret in the word** and Kathala asks *Did you mean Teodora?*.
  - **Use Teodora** puts the name in its place. So does **Ctrl+.** (⌘. on a Mac).
  - **Not a typo** keeps the word as it is. Kathala remembers that with the world,
    so it travels with the book and isn't marked again.
- **The names** are your characters', with their aliases and earlier names, and
  your places', items' and factions'. A name added while you write counts at once.
- **It is careful about what it marks.** A word is only marked when:
  - it has a capital, as names do;
  - it has at least five letters;
  - it is not an everyday word;
  - it begins with the name's first letter.

  A family's name (*the Barrys*) and a word made from a name (*Alaskan*) are
  left alone, and so is a spelling you use three times or more, which is one
  you mean.
  - Run over the Library's books, it marked about one word in 40,000, and more
    than half of those were the book's own inconsistencies: *Nortier* for
    *Noirtier*, *Daisey* for *Daisy*.
  - A name that is also a word in the Library's own books, such as *Lucy* or
    *Harker*, is not checked, since to the checker it looks like an ordinary
    word.

**In the desktop app** you can act on the red underline too:

- **Right-click a misspelt word** for up to five suggestions, and **Add to
  dictionary**. Cut, Copy, Paste and Select all are in the same menu wherever
  you can type.
- **Your world's names are added to the dictionary** when the world opens, so
  the red underline leaves correct names alone. A name you add while it is open
  is added at once.
  - The dictionary is your computer's, so names you have added stay known in
    every world.
- **Choose the languages** to check in **App settings**, under **Spelling on this
  device**. They are kept on this computer, and start as the system's language.
  On a Mac, the system's own settings choose them.

### Reading the book

**Read**, beside Cards and Page, sets the timeline's prose as a book, with
**In this scene** in the margin — more on it under
[The book](#the-book-goals-reading-and-export).

![The Manuscript's Read: the book set for reading, In this scene beside it, and the open chapter's panel with its word goal](images/73-timeline-read.png)

- **Export**, **Find & replace** and the book's **word goal** sit in the header
  on Page and on Read — one goal for the book, whichever of the two you set it
  on. **Export**, **Find & replace**, **Drafts**, **Bring in edits** and **Bring
  in a reader's notes** are on Cards too, since they are done to the book,
  whichever way you are looking at it; the word goal and the book's word count
  are Page's and Read's. In chronological order, which is not the book's, none
  of them is offered.

  ![Cards, with the book's tools in its header: Find & replace, Export, Drafts, and bringing in an editor's or a reader's file](images/141-cards-book-tools.png)
- **The open chapter's panel has the chapter's word goal**, with its progress,
  saved with the chapter.
- **The binder** brings a chapter or a scene to the top of the book.
- **In reading mode, Read is the book you are reading.** As you read on, your
  place moves with you. Cards is still beside it; Page is not, and neither are
  the author's tools. A world with no prose offers no Read at all.
- **The Manuscript remembers the layout** each world was left on, so stepping
  out to look someone up and coming back lands you in the book again. Until you
  choose one it opens on **Page**, ready to write — or on Cards where there is
  no page yet (no chapters, *All timelines*, Chronological), and for a reader
  of a book with text, on Read.

#### Read aloud

Hearing the prose catches what reading it over does not: a doubled *the*, a
dropped word, a sentence that runs out of breath, a line of dialogue nobody
would say. **Read aloud**, beside *Prose pass* on Read, reads the book to you a
sentence at a time, and marks each sentence on the page as it is spoken. On a
phone it is under **Book tools**, which fold away as it starts, so the sentence
being read is on the screen.

![Read aloud on Jekyll and Hyde: the sentence being spoken marked on the page, and the bar above the book](images/148-read-aloud.png)

- **It starts where you are**: at a sentence you have selected in the book, or
  else at the scene on screen, from its chapter's heading where it is the first.
  It never starts by itself.
- **The bar above the book** has **Previous** and **Next** sentence, **Pause**
  and **Resume**, **Stop**, and which sentence it is on. Starting puts the
  keyboard on **Pause**. **Space** pauses and resumes, also with the keyboard on
  **Read aloud**, and does not scroll the page; typing in a field is left alone.
  Resuming starts the sentence again, so you hear it whole. **Stop** gives the
  keyboard back to **Read aloud**.
- **The page follows.** The sentence being spoken stays in view. The prose
  pass's underlines stay where they are, so you can listen with them on.
- **What it says is what you would read.** Each chapter is announced, *Chapter
  4. The Lizard on the Wall.* A scene break is a pause, and so is a divider like
  `* * *`. Italics marks and footnote markers such as `[1]` are not read out,
  but an editor's words in brackets are. A very long sentence is spoken in
  parts, at its semicolons and commas, and stays marked whole.
- **Voice and speed** are chosen in the bar and kept on this device. The voices
  are your system's, so what is offered depends on it.
- **Nothing leaves your device.** Only voices that speak on your computer are
  offered. A browser's online voices would send the prose to a service to be
  spoken, so they are left out. Where there is no voice to read with, or the
  browser cannot read aloud at all, the button is greyed out and says why: in
  words beside it, and as its tooltip. On a phone's reader row, where the buttons
  are icons alone to leave the prose the screen, the reason is not shown beside
  it; a screen reader still reads it out as the button's description.
- **It stops** when you press Stop, at the end of the book, or when you go to
  Page or another screen. Nothing goes on talking in the background.
- **It is easy alongside a screen reader**: the bar's buttons are named, and the
  sentences are not also announced.

#### On a phone

![The Manuscript's Page on a phone: one row of controls, then the book](images/74-manuscript-phone.png)

- **The header is one row**: the binder, **Cards / Page / Read**, the open
  chapter, **Focus** on Page, and **⋯ Book tools**. Book tools opens the rest
  under the row — the timeline's name, Narrative / Chronological, the word
  count and goal, Find & replace, Export, New Timeline, Generate with AI and
  Add Chapter — and, on Page, **Notes** and **Sprint** — and closes it again.
- **The open chapter's panel is a sheet.** On Page and Read it is not put
  above the book, where it would push the prose you tapped off the screen:
  the chapter's button — *Ch. 3*, say — slides it up over the page, and its ✕
  puts it away again, leaving the chapter open. On Cards it sits under the
  chapter's row, as before.
- **The binder slides in from the left.** Its button is at the start of the
  row; pick a chapter or a scene and it goes, with the page at what you picked.
- **Buttons are a finger wide** on a touch screen: those in the header, and
  Focus, are at least 44 pixels each way, and so are the chapter bar's along
  the bottom, the Read aloud bar's, the ✕ that closes Help and the Continuity
  Checker, and the small buttons on research cards, the family editor, a
  calendar's months and the dashboard's suggestions. A research card's ✕ on
  each place it is attached to is 32, which is what its row of chips holds. Its two scene arrows are stacked, so each is 44 wide and as tall
  as the bar has room for, and the scene's name beside them is narrower so the
  strip of chapters keeps its room.
- **On Cards, the pacing curve and the plot-thread filters fold away** behind
  one **Pacing and plot threads** button, so the chapters come first on the
  screen; tap it to open them. If a thread filter is on, the button says which
  — *showing The Marrow Conspiracy* — so a shorter list is never unexplained.

![Cards on a phone: the pacing curve folded away, the chapters first, and the chapter bar's buttons a finger wide](images/77-cards-phone.png)

- **Scene cards give the title a line of its own**, with the status, tension
  and other badges on the line under it, so a narrow card never loses its
  title to them.

### Multiple timelines and timeline relationships

Creating another timeline adds a tab at the top of the Manuscript. The tabs are
the writer's: in reading mode a world's timelines are read as one book, in
chapter order (see [Reading the book itself](#reading-the-book-itself)). Beside
each timeline's name is what it holds — *2 chapters*, or *2 chapters · Ch.
12–13* where its chapters do not begin at one, which is common in an imported
world or a book kept in two halves. Without the span, a timeline labelled *10
chapters* opening at Ch. 12 reads as eleven chapters gone missing.

**New Timeline** asks for its name first — *The Mercy, 1 BL* — and the new tab
goes after the others. **The tabs are in your order**: drag one to another
place, or focus it and press **Alt+←** / **Alt+→**. Every list of timelines
follows the same order, and one **Undo** takes a move back. A world brought in
from an older file starts in the order its timelines were made. The Manuscript
also remembers which tab you were on, world by world, and opens there again.

The row of tabs is one **Tab** stop: **←** and **→** move to the tab beside
(choosing it), **Home** and **End** to the first and last. The open timeline's
**⋯** beside the tabs has **Rename timeline** and **Delete timeline…**. The
delete says how many chapters and scenes go with it, and **Undo** brings all of
them back, prose and all.

![New Timeline asks for a name before it makes the tab](images/104-new-timeline.png)

Use **Timeline Relationships** to describe how two timelines connect:

- **Frame Narrative** — an outer timeline tells or contains the inner story.
- **Historical Echo** — the same places or patterns recur in different eras.
- **Embedded Fiction** — a story, play, prophecy, or document inside the world
  constitutes another timeline.
- **Alternate** — the timelines branch from similar conditions toward different
  outcomes.

Choose an **Outer / Source** and **Inner / Target** timeline, then add optional
character, location, or document anchors. Frame narratives can also use **sync
points**: pair a scene in the inner story with one in the outer story so playback
keeps the framing moment aligned.

![Timeline relationships](images/39-timeline-relationships.png)

**Frame narratives** get a special bottom cursor: two stacked tracks (outer and
inner). Click either track to make it active; playback follows that track while
keeping the linked one available for context. The outer track is the thinner of
the two, but it is not the poorer one: both read *number · chapter title*, and
both give the full title on hover where it has to be shortened.

Each track has its own **play** button, named for the track it moves — *Play The
Attic*, *Play The Tale* — so the two are not the same control twice. The inner
track is the story; the outer one frames it.

**Sync points** keep the frame in step with the tale. Whenever the cursor lands
on an inner moment that is paired with one in the outer story — by playing, by
clicking the scrubber, or with the previous/next arrows — Kathala moves the
outer moment to match, so the [map](#maps) can show the outer timeline's cast as
**ghost pins** beside the inner one. Between pairings the frame moment *holds*:
the teller stays where they were until the story reaches the next moment that
moves them, rather than the frame's cast blinking out on every unpaired scene.
Before the first pairing there is no frame moment in force.

The pairing works in that direction only, which is what it is for: the frame's
cast is drawn beside the tale while you are reading the tale.

**Paired moments are marked on the bar.** Both ends of a sync point carry a
small dot above their tick, and hovering one says *paired with a moment on the
other track* — so you can see which moments are linked without opening the
relationship editor to read the list.

Every **other multi-timeline world** uses a single-height bottom bar with a
**scope selector** on its left. Choose one timeline to scrub it on its own, or
pick **All · Chapter order** / **All · Chronological** to merge every timeline
into one strip — each chapter run tinted with its timeline's colour, and the
active scene's panel showing which storyline it belongs to. The scope is
remembered between sessions.

**Chapter order** follows chapter numbers across all timelines, so a book
numbered straight through (e.g. book III = ch. 1–11, book IV = ch. 12–21) reads
in order from chapter 1. **Chronological** order instead follows the in-world day
each scene happens.

**Play** works in every scope, always on the map. On a single timeline it's the
usual animated run (characters move along their trails). In a merged view it
plays through the whole sequence and the **map follows each scene's own
timeline** — as the cursor crosses from one storyline into another, the map
switches to that timeline's cast and animates their movement. Chronological order
braids the storylines, so the map alternates between them as their scenes
interleave.

![The multi-timeline bottom bar scope selector](images/49-timeline-bar-scope.png)

#### All timelines — the real sequence across storylines

Each timeline keeps its own in-world clock, and its tab shows only its own
chapters, so switching between tabs never shows how the storylines actually
interleave.
The **All timelines** tab (it appears alongside your timeline tabs once you have
more than one) merges every timeline into a single sequence, with the same two
orders as the bottom bar: **Chapter order** (reading order, following chapter
numbers across all timelines) or **Chronological** (every scene ordered by the
in-world day it happens; each timeline's clock starts at day 0, or at the
**start** you give it in [World settings](#world-settings--export) for
multi-era stories). The toggle
here and the bottom bar's scope selector are one setting — change either and
both follow, and your choice is remembered between sessions. Each row gives the
scene's date where the world has a calendar (its day count where it has none),
and is tagged with a coloured dot, its timeline name, and its chapter, so you can read the
true order of scenes across parallel POVs or braided plots at a glance. Click
any row to move the time cursor to that moment.

![All timelines combined view](images/47-all-timelines.png)

**In chapter order, All timelines is also the book.** A frame narrative, or a
book that cuts between storylines, is one book whose chapters take turns between
its timelines. So in Chapter order the layouts are **Cards** — the list above —
**Page** and **Read**: every timeline's prose in chapter order, each chapter
saying which timeline it is in, with Find & replace, Export (the whole book, in
one file) and the book's word count and goal. On the Page a chapter typed there
takes the timeline of the chapter above it, and its heading's timeline menu
changes it (see [Writing on one page](#writing-on-one-page)). Chronological is
the order things happen rather than the book's, and stays a list.

The binder on this tab lists every chapter, in the same order, each with its
timeline's colour, and **moves a chapter past any other**: Alt+↑ ↓ or a drag
puts it anywhere in the book, the numbers between change, and the chapter keeps
its timeline. A scene stepped past the edge of its chapter goes into the book's
next chapter and becomes that chapter's timeline's. There is no New chapter
here — a chapter belongs to one timeline, so it is added on that timeline's tab,
or typed as `# ` on this tab's Page.

![The Odyssey on All timelines, read in chapter order](images/76-all-timelines-read.png)

#### One book, one numbering

However many timelines feed it, a book is read in one order, so its chapters
are numbered in one order: a chapter's number is its place in the book. A new
chapter — from Add Chapter, the binder, a place's panel on the map, the AI
chapter, or `# ` at the end of a timeline's Page — is offered the number after
the book's last chapter, whichever timeline that is in. A number already taken
in *any* timeline puts the new chapter there and moves the book's chapters after
it up, in every timeline. On a timeline's own tab, moving a chapter with Alt+↑ ↓
or a drag stays within its timeline: it changes places with that timeline's
chapters and takes their numbers, so the other timelines' chapters keep theirs
and a braid stays braided. On **All timelines** it moves past any chapter of any
timeline, taking the book's numbers.

A book whose timelines were each numbered from 1 has chapters that share a
number, and between those the book's order is a guess. The **All timelines** tab
says which numbers are shared and offers **Number the chapters as one book**: it
keeps the order the book reads in now — by number, and where two share one, in
the order of the timeline tabs — and numbers every chapter from the first upwards
with no two the same. The notice says how many chapters it renumbers before you
press it, the character states recorded in them move with them, and one Undo
puts every number back.

![The All timelines tab offering to number a book's chapters as one](images/101-number-as-one-book.png)

#### Eras: what carries from one timeline to another

Every screen that asks *where is she now, what does he hold, is the bridge still
standing* answers with the last thing recorded at or before the cursor. Across
timelines, that depends on when they are.

**Timelines whose in-world days overlap share their people.** Parallel
storylines, or a frame story told while the tale goes on, are one stretch of
time. A character recorded in one is where that record left them when the cursor
moves to the other, as in a book with a single timeline. A timeline's days run
from its first scene to its last, counted from its **start** in [World
settings](#world-settings--export). A timeline with no start and no dated scene
says nothing about when it is, so it shares its people with every other.

**Timelines centuries apart are eras, and people stay in their own.** In a book
braided from 1 BL, 311 AL and 742 AL, nobody from 311 AL is anywhere in 742 AL,
however recently the book last showed them:

- the map lists them under **Not in this era** rather than as unplaced;
- the Writer's Brief leaves them out of the scene's characters;
- the Arc grid leaves their cells in the other eras' columns empty.

**Things and places can cross the centuries, and say so.** A ship, a book or a
city can outlast its people. Where an item or a place has no record yet in the
cursor's era, it shows its last record from an earlier era by in-world time,
labelled as such:

- the Items screen reads *damaged (last known in The Mercy)*;
- a place's panel on the map reads *Last known in The Compact: nothing is
  recorded for it in this era yet.*

Nothing past the cursor in the book is read, so a later chapter of an earlier
era is not carried back into the present one.

Not every item is the same object centuries on: a crate of rations, a uniform.
Open the item, choose **Edit**, and tick **Its condition stays in its era**. A
later era then shows no condition for it until it records one of its own —
*intact* on the map, and nothing on the Items screen. The box is offered only in
a book whose timelines are eras apart.

![An item's edit form in a book of eras, with Its condition stays in its era ticked](images/103-item-stays-in-era.png)

**Writing follows the same rule.** Handing an item over, or putting it down,
takes it from whoever holds it in this scene's era. It writes nothing for its
holder in another era. A state, condition or place's state that repeats one from
another era is still recorded: it says something about this era. The scene
header draws a death or a hand-off here even when another era said the same
before. Nor does Cast Balance count the chapters of another era
as a character's silence. The Continuity Checker dates every scene from its own
timeline's start, and does not read a hand-off into a gap of centuries.

![The map in 742 AL, with the people of the other eras listed apart](images/102-not-in-this-era.png)

**States written into the wrong era are listed for removal.** Before eras,
handing an item over or putting it down took it from its last holder anywhere in
the book, by writing them a state at that scene. In a book braided from eras,
that gave people states centuries from their own. The Continuity Checker lists
any such state under **State recorded in another era**: a state for somebody at
a scene of an era where no scene has them in its cast, its POV, on the phone or
mentioned. **Remove this state** takes it back, and Undo restores it. Someone an
era names at all is left alone, since you may be recording them there on
purpose.

### Opening a chapter

A chapter is opened in the book rather than on a page of its own. Its row opens
out to show its scenes and comes to the top of the list, and **the chapter's
panel** sits beside the list: the chapter's title and synopsis, its **Character
States**, the **Relationship States** at its end, and your **Writer's Notes**.
The relationship states are how each relationship stands at the chapter's last
scene: whatever was last recorded for it there or anywhere before, not only what
was recorded at that one scene — and every relationship begun by then is
listed, one that has never changed showing as it began. The title, synopsis and notes follow the chapter
too: retitle it on the Page, or undo a change, and the panel shows the new
value.
On a narrow screen, where there is no room beside the list, the panel sits just
under the chapter's row instead — and on Page and Read, which have no rows, it
is a sheet you slide up from the header ([On a phone](#on-a-phone)). The ✕ on the panel closes the chapter, and so
does **Whole book** in the binder. The address still names the chapter, so a
link or a bookmark opens the book at it.

Opening a chapter **puts you in it** — the time cursor moves to that chapter's
first scene, so the Writer's Brief, the character states and everything else
per-moment have something to answer about straight away. If your cursor is
already on a scene inside that chapter, it stays where you put it; and while
[reading](#reading-alongside-a-book) nothing moves at all, since there the cursor
is your own place in the book.

**The binder lists the book beside the writing.** It is the Manuscript's left
edge, holding every chapter in this timeline, with the one you are in opened to
show its scenes. With more than one timeline it says which one it is listing:
the one whose tab you picked, which opening a chapter switches to that
chapter's own. Click a scene to go there: its chapter opens, its card opens and
comes to the top, and the time cursor moves to it, so the Character States and
the Writer's Brief follow the scene you are writing rather than wherever the
cursor was left. Click a chapter to open that chapter — or to scroll back to it,
if it is the one already open.

![The binder beside a chapter](images/67-binder.png)

It is built for the keyboard, since that is where your hands are while you write:

| Key | In the binder |
|---|---|
| ↑ ↓ | Move between rows |
| → ← | Open or close a chapter — ← from a scene steps up to its chapter |
| Space | Go to that scene or chapter |
| Enter | **A new scene on the line below** — the first in a chapter, or the next one after a scene. Type its title where it will sit and press Enter; Escape throws it away |
| Delete | Remove the scene. Undo brings it back, and the notice names what went |
| Alt+↑ ↓ | **Move the chapter or scene** one place. A chapter passes its neighbour; a scene takes one step, and at the edge of its chapter crosses into the next one — which opens to show it. Press again to keep going |

**Drag a row to move it further in one go.** A chapter dropped on the top or
bottom half of another goes before or after it; a scene dropped between two
scenes goes there, and a scene dropped on a chapter's row goes to the end of
that chapter. A line shows where it will land before you let go.

![Chapter 3 dragged above chapter 1 in the binder; the list's Add Scene line, open](images/70-binder-move.png)

A chapter's number is its place, so moving a chapter renumbers the ones it
passes: they take the same numbers in their new order, so a gap in the
numbering, or a prologue's 0, stays where it was. The character states
recorded in them move with them, and one Undo puts the whole move back.

**New scene** and **New chapter** under the list do the same with a mouse —
**New scene** adds below the row you are on, or, when the chapter the time
cursor is in is folded shut, after the scene the cursor is on. A new
chapter's number is filled in with the next free one and can be changed, with the
same rule as *Add Chapter*: a taken number puts it there and moves the rest up,
and the line under it says which. A title you have started and then clicked
away from is kept rather than lost, and the click is left to do what you meant.

A new scene is only its title. Say where it happens and who is in it with the
line at the top of its draft, described below — the binder deliberately asks for
nothing else, so making a scene costs a title and nothing more.

**Add Scene** at the foot of an open chapter in the list works the same way: a
line where the scene will sit, for its title and nothing else. Enter makes it
and puts you in its draft; the line's own **Add Scene** button makes it and
leaves it closed at the end of the list; Escape makes nothing.
Its status, its cast and the rest are set on the card, once there is a scene to
set them on.

A chapter is not deleted from the binder: it takes every scene in it, which is
too much to lose to a key. Its row on Cards still does that, with Undo
behind it.

The **binder** button at the start of the header hides it and shows it again,
and remembers which you chose.

**On a phone** there is no room for a column, so the same button slides the
binder in over the book, and choosing a chapter or scene puts it away again —
see [On a phone](#on-a-phone).

While [reading](#reading-alongside-a-book), the binder lists only the chapters
and scenes you have reached, and going to one does not move your place in the
book.

**The chapter's title and synopsis are both edited in place**, at the top of its
panel — click either line and type. Renaming used to live only in the chapter
row's ⋯ menu, which in a long book meant finding the row; both are here now, and
a blank title is refused rather than written.

The synopsis is the one-liner you set when the chapter was made, and it is no
longer set-once: a chapter created by the first-run guide, which never asks for
one, can be given a synopsis here like any other. Both fields auto-save as you
type, one undo step per burst. The synopsis is worth keeping current: it prints in the
[Writer's Brief](#writers-brief), on the chapter row in the timeline, and it is
searchable. While reading, it is shown rather than editable.

An expanded scene card leads with the **scene draft** — the prose itself — and
puts the one-line **Description** below it. **View from here** at its foot
puts the time cursor on it, since opening a card by its title leaves the cursor
where it was. An empty description is a control
rather than a note: click it and the card opens for editing with the field ready.

**You can go from scene to scene without leaving the draft.** In a scene's
prose:

| Key | |
|---|---|
| **Ctrl+Alt+↓** (⌘⌥↓ on a Mac) | The next scene: this one is saved and folds away, the next one opens — in the next chapter, if this was the last scene of its chapter — and the caret is at the start of its prose, just under the line saying who is there |
| **Ctrl+Alt+↑** (⌘⌥↑) | The previous scene, with the caret at the end of it, as if the two were one text |
| **Ctrl+Enter** (⌘Enter) | **A new scene after this one.** Type its title on the line that appears where it will sit and press Enter, and you are in its empty draft; Escape takes you back to where you were |
| **Ctrl+Shift+Enter** (⌘⇧Enter) | **Split the scene here.** Everything after the caret becomes a new scene straight after this one: give it a title, press Enter, and you are writing in it. It starts in the same room with the same people — the line at the top of its draft says so — and the same status, threads and tags |

![Ctrl+Enter in a scene's draft: the new scene's title, typed where it will sit](images/69-scene-keys.png)

The time cursor follows you, as it does from the binder, so the Character
States are the scene you are in. At the first or last scene of the book the
arrows do nothing, and your caret stays put. The keys are named under every
draft, so you need not remember them. While
[reading](#reading-alongside-a-book), the arrows go only through what you have
reached and leave your place in the book alone, and Ctrl+Enter makes nothing.
Under a plot-thread filter Ctrl+Enter makes nothing either, since the new scene
would carry no thread and so would not be shown.

**Type `@` while writing** to name a character, an item or a place. Pick one and
the name goes into the prose — no `@tokens` in your manuscript — and it is
recorded against the scene: a character joins the scene's *mentions*, an item
joins its items, and a place becomes the scene's location if it hasn't got one
already. Every row says which kind of thing it is, since a world can hold a
person and a place of the same name.

**It writes the name you were typing, not the one on the record.** If a
character is filed as *Wren Halloway* and you have given her the alias *Wren*,
typing `@Wren` puts **Wren** in the sentence — because an alias is you saying
what you call her, and a book that never mentions her surname should not have
it pasted in twice a page. Type toward the full name instead and you get the
full name. Whichever you were writing is what you keep. An alias is found by
any word of it, as a name is: `@Snow` finds whoever is called *the Snow Girl*,
and puts in *Snow Girl* after the "the" you have already written; typed from
its start at the beginning of a sentence, `@The Sno` gives *The Snow Girl*.

If nothing answers what you've typed, the last rows offer to **make it**:
*new character*, *new item*, *new place* — click the one you mean, or press
**Tab**, which makes the highlighted row (Enter never makes anything, so a
sentence's last word is not turned into somebody). With nothing else
matching, the first of them is the new character, so Tab on an unknown name
makes a person; arrow down first for an item or a place. The record is created and attached in one step, so a name you invent mid-sentence doesn't cost you the sentence. A new
place is offered whether or not your world has a map: where there is one the pin
lands in the middle of it, ready to be dragged where it belongs — and if the
scene already has a place, on that place's map rather than the world's first —
and where there is none, the place is simply made, to be [put on a map the day
you draw one](#maps). The hint under the box names the sigils, since one nobody
can see is one nobody finds.

**Tab with no list open stays on the Page.** Pressed out of habit to indent a
paragraph, it used to leave the page — into the chapter panel's title, where
the next sentence became the chapter's name. Now it keeps your place and the
line above the page says so: a new paragraph starts after a blank line. To
leave the page from the keyboard, press **Escape**, then **Tab**.

**Somebody you make is asked what else they are called.** A character made this
way has only the name you typed, and the page knows a person by their aliases
too, so once they are made a line under the writing asks for the others —
*Strider is new. Other names they go by:* — on the Page and on a scene card
alike. Type them with commas between, *Aragorn, Elessar*, and **Add names**: from
then on `@Arag` finds Strider, and so does the scene header. It takes nothing
from the sentence you were in the middle of: the caret stays in the prose, and
you can write on and leave the line, or close it with its **×**. Make three
people in one header and they are asked one at a time — *Orsato is new (1 of
3)* — with **Not now, for all 3** beside the first, so the questions never
stack up above the page. The question waits for you across a reload, until you
answer it or close it, or give them other names somewhere else, such as on
their Overview. Their own name,
or one they already have, is not added twice. For a name the book only starts
using later, or one the reader learns at a particular scene, use
[the names editor](#names-that-change-over-the-book) on their Overview.

![Under the Page, the line asking for the other names of somebody just made](images/86-new-character-names.png)

#### The scene header

**The header at the top of a scene says where it happens and who is there.**
It is a block, one labelled line for each kind of thing it records — and since
it has grown a good deal, **Header cheat sheet**, beside the Page's key hints
(on a phone, under **Book tools**) and under a scene card's draft, opens every
line and token it takes, each with an example and what it records, without
leaving the scene:

    [
      Place: #The Kitchen
      Characters: @@Wren Halloway @@Sal'ka
    ]

![The scene header, and the records it is a view of](images/66-scene-header.png)

![The header cheat sheet: every line, each way of writing a token, and the words a colon can carry](images/88-header-cheat-sheet.png)

Type it as the first lines of a scene and Kathala records all of it at once: the
setting, and everyone present. Or type it as one line —
`[#The Kitchen @@Wren Halloway @@Sal'ka]` — which is read the same, and drawn as
the block once you leave it. It is the one way to say a character is in the
room **without their name appearing in the prose** — someone on the stairs,
deliberately unmentioned — which no amount of writing around it could express.

**Scene wrap-up.** On the Page, if you draft a scene of at least 25 words
without adding a header, cast, place, or timing yet, moving the caret into
another scene surfaces a compact **Scene wrap-up** strip above the Page (when
the world has at least one character or place). It never steals focus from the
editor: characters mentioned in the scene's prose float first, you can pick
cast, a place, or timing (`+1 day`, `same day`, `day 3`…) and click **Add to
header** to insert the native scene header block and apply it, or click
**Ignore** (remembered per scene on this device) and keep writing.

![The ignorable Scene wrap-up strip above the Page after leaving a drafted scene, with prose-mentioned characters floated first](images/165-scene-wrap-up.png)

**It also puts them there.** When the header is applied, each of the cast is
recorded at the scene's place, at that scene — which is what the
[map](#maps) and the Writer's Brief read — carrying what they hold from their
state before, as **Place all at …** on the map does. Three are left as they
are: somebody already there by their last record; somebody you have recorded
somewhere else *at this scene*, since that is your word for this scene and the
header's place is only the scene's; and somebody dead by their last record —
`:dead` and `:alive`, below, are how the header speaks of that. Change the
Place line and anybody recorded at the old place at this scene goes with it.

**And how the place is.** `Place: #The Drowned Chapel:ruined` records the
place's status from this scene: one of *active*, *occupied*, *sieged*,
*abandoned*, *ruined*, *destroyed*, *rebuilt* or *unknown*, the statuses its
panel on the map offers. It keeps the notes the place had. Like a fate, it is
drawn only on the scene where it changes; take it off and the place is back to
the status it had before. It is said of the place it is written after, so
setting the scene somewhere else takes it back from the old place. Any other
word after a colon is part of the place's name.

A place that changes in a scene it is not the setting of — a town abandoned
while the scene is at the quay — is set from the place's own panel instead:
with the cursor on that scene, open the place on **Maps** (or under *Not on a
map*) and choose its status under **State at this scene**.

A scene shows only the lines it has: with nobody in it, there is no
Characters line. **The labels are for you to read; a name's sigil says what it
is** — all but `When:`, below, which is read by its label because a date has no
sigil. `@@Marn Holt` typed on the Place line still puts Marn in the scene, and
the block is drawn with him on the Characters line. A name ends at the end of
its line, and a sigil starts a name only at the start of a line or after a
space, so a name with a `#` in the middle of a word is still one name.

**A death, or a return, is said on the Characters line.** `@@Corwen Dask:dead`
records that he dies in this scene: his state here says he is not alive, and
keeps where he was and what he held from the state before. `@@Pell
Okonjo:alive` brings somebody back here — alive, and marked as having come back.
The word is drawn only on the scene where it happens: a scene later he is simply
dead, not `:dead` again. Take the word off and the state at that scene is set
back; take the person off the header altogether and they leave the scene, but
whether they are alive is left as it was.

**A death away from the scene** — somebody who dies elsewhere, and the book
hears of it here — is `@@Jordan Kelly:dead elsewhere`. The death is recorded at
this scene, where Jordan was last (not at the scene's place), and Jordan is on
the scene's **mentioned** list rather than in its cast, since the scene tells of
it. The map and the Writer's Brief show him dead from here, where he was. Take
`elsewhere` off and he is in the room, dead in it; take the whole token off and
the death here is taken back.

**So is a new name, or who somebody turns out to be.** `@@Strider:called
Aragorn` says the book calls him Aragorn from this scene on — the same as a
[name over the book](#names-that-change-over-the-book) on his Overview, set at
this scene. `@@Edward Hyde:is Dr Henry Jekyll` says Hyde is
[revealed to be](#revealed-to-be-someone-else) Jekyll here. Each is drawn on
the scene it is recorded at, and taking the words off takes it back; taking the
person off the line altogether leaves what was recorded of their name alone.
A reveal the rules do not allow — of somebody as themself, as somebody already
revealed as someone else, or of somebody others are revealed to be — is said
in amber, with the reason, and the line is kept as typed to be put right.

**Somebody on the phone is in the scene, but not at its place.** `@@Edmund
Varley:phone` says he is in this scene from elsewhere — on the phone, on a
radio, a letter read aloud (`:remote` says the same). He is not recorded at the
scene's place, so the Continuity Checker does not say he is somewhere he is
not; but he hears what is said, so a fact learned in the scene reaches him and
**Knowledge in the room** counts him. And he is still in it: a dead or unborn
voice on the phone is flagged as a dead or unborn character on stage would be.
Take `:phone` off and he is in the room; take him off the line and he leaves
the scene.

![Edmund on the phone: on the header's Characters line, and under On the phone in the scene panel, with Nell alone in the cast](images/93-on-the-phone.png)

Only `:dead`, `:dead elsewhere`, `:alive`, `:phone`, `:remote`, `:called …` and
`:is …` count — any other colon after a name is part of the name.

**Items have a line of their own.** `^` names an item, and the Items line says
what is in the scene and what changes hands there:

    Items: ^Ash Ledger:@Sabine Varro ^Warden's Pistol:#The Drowned Chapel ^the vial

- `^the vial` — the item is in the scene.
- `^Ash Ledger:@Sabine Varro` — it is Sabine's from this scene. Whoever had it
  has it no longer, here; this is the same hand-off as giving it to her from
  her Current State.
- `^Warden's Pistol:#The Drowned Chapel` — it is put down there, at this
  scene, and is out of whoever's hands it was in.
- `^Ash Ledger:damaged` — its condition from this scene: one of *intact*,
  *damaged*, *destroyed*, *repaired*, *lost*, *found* or *unknown*, the
  conditions the map's Items section offers. It keeps the notes it had. A
  condition goes before where the item goes — `^Ash Ledger:damaged:@Sabine
  Varro` — though written after, it means the same. Any other word after a
  colon is part of the item's name, so `^Letter: to the Abbess` is still one
  item. A *destroyed* or *lost* item is out of whoever's hands it was in from
  this scene, as an item put down is, wherever they are; take the word off,
  or change it, and it is back with them. Given to somebody on the same line,
  `^Ash Ledger:destroyed:@Sabine Varro`, it is destroyed in her hands. Not when *lost* becomes *found*,
  though: a found thing is wherever the line puts it, `^Locket:found:@Tobias`.
  Whereabouts says *lost by* whoever had it. Nobody is given a record for it.
  Of a thing there is [more than one of](#items), it is the share of each
  person in the scene that goes.

A hand-off is drawn on the scene where it happens — the first scene she has
the ledger — and not on every scene after; so is a condition. Take the
`:@Sabine Varro` off and the hand-off is taken back: the ledger leaves her hands
here and goes back to whoever had it before. Take a
`:#place` off and it is picked up again the same way; take a condition off and
the item is back to the condition it had before. An item's name nothing answers
is said in amber and changes nothing, as a misspelt person does — and beside the
note, **Create “…” as an item** makes it, after which the line puts it in the
scene and does what it said of it. The `@` picker
works after the colon, so the person can be picked as you type them.

**A correction reaches the scenes after it.** Who has an item is said once, at
the scene where it changes, and read at every scene after it. A later scene that
recorded Anna — her place, her state — repeats the inventory she had, and that
repeat says nothing about the ledger. Change an earlier header to give it to
Bruno instead, or to burn it, and every scene after reads it so, up to the next
scene that says anything about the ledger: another hand-off, a place it is put, a
condition. That scene, and everything after it, is as you wrote it. The change is
one step for **Undo**.
The header also records each person at its place even when they were there
already, so a header that says *#The Quay* keeps them on the Quay whatever an
earlier scene is later changed to say.

![An Items line naming an item the world has not got, and the button that makes it](images/89-header-new-item.png)

Items change hands the same way from here as from the holders' Current State,
and a hand-off holds past their later records: the [carry forward](#items) note
on Current State is only for a book whose later records said otherwise before
Kathala kept who has what this way.

**So do facts.** `?` names a [fact](#knowledge), and the Facts line says
what is learned in the scene:

    Facts: ?Dask is the Grey Notary:@Sabine Varro ?Dask is the Grey Notary:reader ?The vial is a witness-draught

- `?…:@Sabine Varro` — Sabine learns it here. Name each person who does; the
  same fact can be on the line once for each of them.
- `?…:@Sabine Varro:before` — Sabine knew it before the story began. It is
  filed at the book's first scene, as **Before the story** on the Knowledge
  screen is, and drawn on that scene's header, wherever you typed it; typed in
  a later scene's header, the note above the page says so: *"Known before the
  story: shown on the first scene, Flat 114."* Take it off the first scene's
  line and it is taken back. In a book of several
  [eras](#eras-what-carries-from-one-timeline-to-another), "the story" is the
  era's: it is filed at the first scene of the era you typed it in.
- `?…:reader` — the reader learns it here.
- `?…` alone — the fact becomes true here: anybody who knows it before this
  scene is a continuity error.

Take a token off and what it said is taken back. A fact's title nothing
answers is said in amber, with a button beside it — **Create "…" as a
fact** — as a new place gets one; a misspelt title would otherwise quietly
become a second fact. Making it records the rest of the line, too.

**And relationships.** `~` names two people, and what they are to each other
from this scene:

    Relationships: ~Sabine Varro/Idris Quell:Estranged ~Pell Okonjo/Sabine Varro:ended

- Two people with no [relationship](#relationships) yet get one, beginning
  here, with the words after the colon as its label. Its strength and how they
  feel are left for its own page.
- Two who have one get its state at this scene: the new label, keeping the
  strength, feeling and description of the state before it. `:ended` says it
  is over from here, and keeps the label it ended as — *Estranged, ended* —
  as ending one on the Relationships graph does.
- A relationship is drawn where it begins, and where its state changes —
  nowhere else. A state the same as the one before it changes nothing, so it is
  not drawn again.

Take a state off the line and it is taken back. A relationship that *begins*
here is not undone by clearing its line — ending or deleting one is a decision
about the relationship, made on its page, or with Undo straight after.

**And when.** The `When:` line is the scene's time — the two fields under
**Elapsed Time** in the scene's details, said where the scene is written:

    When: +3 days
    When: 16 October, 2025

- `+3 days` is days since the scene before: `+1 day`, `+3d` and `+2 weeks`
  are read too, and `same day` is none. A week is the book's own — ten days in
  a calendar whose week has ten.
- A date pins the scene to that day: it is said in your book's own calendar,
  so in a book that counts by Shire Reckoning `23 Halimath 1418` and
  `Midyear's Day 1418` are dates, and in one that counts by Earth's they are
  not. Day and month either way round, with or without a comma; a weekday in
  front — `Thursday 16 October` — is checked against the calendar's week. With
  no year it is the first such date on or after the scene before; a date
  earlier than that wants its year written. In a calendar with
  [eras](#calendar--character-ages) the year takes its era — `4 Harvest 19 BBY`
  — and a year written without one is in the era the story is in at the scene
  before.
- `day 412` pins the scene to a day of the story's clock, which is the only
  pin a book with no [calendar](#calendar--character-ages) has.

A pinned scene draws its date, the way the rest of the app writes dates; one
with days since draws those; one with neither draws no line. A date written
over `+3 days` pins the scene and keeps the days since underneath, so taking
the pin off later gives them back; `+3 days` written over a date takes the pin
off. Delete the line and what it drew is taken back. A date the calendar
cannot read — a month it has not got, a day past a month's end, the wrong
weekday — is said in amber with what is wrong, and nothing is written until it
is put right on the line.

The line is only in the block. The one-line form has no labels, and a date has
no sigil to find it by.

![Two scenes' When: lines on the Page: a day after the scene before, and pinned to 16 October 2025](images/98-when-line.png)

![A scene's header with every line: the place, the cast with a death, the items changing hands, what is learned, and a relationship's turn](images/85-header-block.png)

**It is never part of your book.** The header is drawn from the scene's own
records rather than stored in the prose, so it costs you nothing: not a word of
the count, not a line of the manuscript, not a result in search. Change the cast
in the panel beside it, or the Setting chip, or with `@@` while writing, and the
header already says so — there is only one copy of the fact, and this is a view
of it.

The header is tinted, so you can see where it ends and your book begins.

Edit a line of it and the records follow, a moment after you move off that
line. Remove a name and that character leaves the scene; delete the whole header
and nothing changes, because clearing your screen is not the same as emptying
your cast — it reappears where it was once you move on. **Brackets that name
nobody and nowhere are prose**, and so are brackets with a line of prose between
them, so a note to yourself at the top of a draft stays a note.

The picker works inside the brackets, which is the spell-check the line has:
type `@@` and part of a name and it offers the people it could be, keeping the
sigils when it fills one in. It will create somebody from in there too — inside
a header there is nothing else naming a person could mean, so a single `@` is
read the same as two. It works on a line you are still typing, before its `]`
exists: picking a name there closes the line for you, with the caret inside the
`]` so the next name can follow.

Out in the prose, a picked name is followed by a space so you can go on
typing — and a comma, full stop or other closing mark typed straight after it
takes that space's place, so you get "Oren Halloway," rather than
"Oren Halloway ,". Picked over a name already written — select it, type `@`
and the name — no space is added where the text after it already has one, or
starts with a comma or full stop.

If you type a name nothing answers to — a letter out of place, or the comma
most people put between names before they learn the line uses spaces — **the
line is not applied** and says so in amber, with who is in the scene right now
(or where it is still set, for a place). Nobody leaves the room over a typo,
and what you typed stays on the line, so the repair is the one letter rather
than the whole name. A name you *picked* from the list is put in the scene as
you pick it, which is why the note names who is there rather than promising
nothing changed.

**A place nothing answers to can be made there and then.** `[#The Larder]` in a
world with no larder gets the same amber note, and the note carries a button:
**Create "The Larder" as a place**. Press it and the place is made and the scene
is set there. It is a button rather than something the line does by itself
because the likelier reason a place is not found is a typo, and a misspelt
place would otherwise quietly become a second place. A misspelt *person* is
only said — nothing is offered for them — so on a line with both, the place
can be made and the name stays in amber until its letter is fixed. Whatever
else the line names that the world has not got — an item, a fact — stays on the
line and keeps its own button, so the buttons can be pressed in any order.

![A header naming a place the world has not got, and the button that makes it](images/80-header-new-place.png)

A place made this way is put **on no map**, even when your world has one: the
line says where the scene happens, not where the place is drawn. The scene's
people are recorded there as it is made, as they are for a place that already
exists. It waits under
[**Not on a map**](#maps) on the Maps screen until you put it somewhere.

**Two places with one name.** A book can have two kitchens — one in each house,
each on its house's map. When a name on the Place line belongs to more than one
place, the header does not guess:

- **If the scene is already set at one of them, it stays there.** Editing any
  other line of the header leaves the setting alone. (It used to take whichever
  place of that name came first, so adding a person to the Characters line
  could quietly move the scene to the other kitchen.)
- **Otherwise the line is not applied**, and the amber note names the places and
  how to write each — `#The Kitchen (Scaur House)`, the map's name in brackets.
  It has a **Set at "The Kitchen (Scaur House)"** button for each; press one and
  the scene is set there and the line says which. A place with no map is
  written `(no map)`.

The header draws such a place with its map from then on, so the line always
says which one it means. An item put down at a shared name (`^Lamp:#The
Kitchen`) is put down at the scene's own place when that is one of them, and
otherwise gets the same note.

Two places of one name **on the same map** cannot be told apart this way. That
is almost always a mistake, so the note asks for one to be renamed, and Maps
warns about it when a place is named (see [Maps](#maps)).

![A Place line two maps' kitchens answer to, and the buttons that settle which](images/90-header-same-name.png)

**Making what a header names, without leaving the page.** Each kind is made a
different way, because each is a different claim:

- **A person** — the picker on the Characters line offers *new character* for
  a name nobody answers to, by any of their names; **Tab** or a click makes
  them. It offers only people there, since that is the only thing the line can
  hold. A name nobody answers to also gets a button in the note, **Create … as
  a character** — on the Characters line, for a header you pasted or retyped,
  which never had the picker open, and on a Relationships or Facts line, which
  has none. Until they exist the line waits for them, as for an item: nobody on
  it is put in the cast, the people who exist included, so that a misspelt
  name never takes somebody out of the room. Fix the spelling on the line if it
  is a typo; press the button if they are new, and the whole line is applied.
- **A place** — named after `#`, and made with the note's **Create … as a
  place** button, as above.
- **An item** — named after `^`, and made with the note's **Create … as an
  item** button, the same way. (A single `@` in the prose still makes one too:
  the picker offers *new item*, and it joins the scene's items.)

The pickers work while you type a header as **one line**, `[` first, before you
have closed it. A header written as a **block** — `[` on a line of its own — is
prose until its closing `]` is there, so close it first and fill it in after.

#### Writing in a scene's draft

**Type `@@` to say somebody is *in the room*.** A single `@` records a mention
— the name occurs in this scene. Two say the character is present, and they
join the scene's cast, and the Character States panel starts asking what
state they are in. The map and the Writer's Brief show *recorded* states —
the Brief lists everyone whose last recorded state is at or before this scene —
and the scene's header records its cast at its place each time it is applied.
For anything else, answer the panel, or use [**Place them at …**](#maps) on the
map to record the whole cast where the scene is set in one click. It is the one
thing you most often want to state mid-sentence, and it used to cost a trip to
another panel.

Both sigils disappear, the same as one, so your manuscript never carries them.
If the character was recorded as merely mentioned, saying they are present
replaces that rather than sitting beside it — they cannot be both.

Two deliberate limits, both about `@@` **in the prose**. **`@@` offers people
only**, because presence is about people; an item or a place "being present" is
what the single `@` already means. And out here **`@@` never offers to create
anybody**: asserting that somebody is in the room is a claim about a person who
exists, and a new character is still one `@` away — and if you type `@@` for somebody who doesn't exist yet, it
says so rather than going quiet, and points you at the single `@` that would
make them. Kathala never reads your prose to decide any of this — fiction is
full of *"she was not there"* and *"he imagined her at the gate"*, so it is the
keystroke that asserts, never the sentence.

**Enter completes a name; it never invents one.** With the picker open, Enter
takes a row for something that **already exists** — that only types the name you
were already writing. To *create* a character, item or place from the picker,
press **Tab** or click the row: making a record changes your world, and Enter
means "new paragraph" in every prose editor there is. So writing *"…knew every
stone of @Wenmere"* and pressing Enter starts your next paragraph and leaves the
`@Wenmere` you typed as ordinary text, rather than quietly adding a character
called Wenmere to your cast. **Escape** puts the picker away and leaves
everything alone.

**Names with spaces work.** Keep typing past the space and the picker follows
you — *Ysolde Vane*, *Barrow-wight*, *O'Brien* — so the record you make carries
the whole name rather than the first word of it. It knows where a name ends the
way you do: a capitalised word carries on the name, and the first ordinary word
puts the picker away and gives you back the sentence. So `@Ysolde Vane` is
offered as a person to create, while `@Ysolde waited` is just something you
wrote. A lowercase particle is fine when it belongs to someone who already
exists — typing `@Renée de` still finds *Renée de Saint-Méran*.

**A blank line starts a new paragraph — a single Enter does not.** One newline
keeps you in the same paragraph, which is what lets you paste prose from a text
file or a PDF, hard-wrapped at whatever column it came in at, without it
becoming one paragraph per line. The line under the box counts them as you type,
so you can see which you have: press Enter once and it still says *1 paragraph*,
press it twice and it says *2*. The [book](#the-book-goals-reading-and-export), the Word file,
HTML and EPUB all run a single line end into the line before it, with a space;
Markdown and plain text keep your lines as you typed them, as those formats do.

**On the Page, a single Enter is marked.** The Page shows each line on its own,
so a line after one Enter looks like a new paragraph there and is not one
anywhere else. A faint **↵** at the end of the line shows where it will be
joined. The first time you type on after one, a note above the page says so,
and that **Enter** twice, leaving a blank line, makes a paragraph; **Got it**
puts it away, and it is not said again on that device. Verse, its lines
indented, is not marked: its lines are kept.

![The Page: a line after a single Enter, marked where it will be joined, and the note the first one brings](images/140-one-enter.png)

**Verse keeps its lines when you indent them.** A song, a poem or a letter set
line by line would run together under that rule, so a paragraph whose lines
*all* start with a space or two is verse: Read, the HTML export, the Word file
and the EPUB keep each line on its own and set the block in from the margin,
without the first-line indent prose has. Indenting is how the Library's own
books already set their verse, and it shows on the page while you write. A
paragraph with one line indented and the rest not is prose, as is a single
indented line. Markdown exports write verse with a `\` at the end of each line —
Markdown's own line break — and importing that file brings it back as indented
verse.

![Read: a ballad indented in the draft, kept line by line between two paragraphs of prose](images/92-verse.png)

The draft **auto-saves as you write**: a second's pause writes it, and it is
written again when you collapse the card or leave the chapter. The line under
the box says which of the two states you are in — *Saving draft…* while there is
something not yet written, *Draft auto-saved* once there is not — so you can close the
tab on a paused sentence without losing it. Saving repeatedly does not fill
**History** with near-identical versions; those are grouped into one entry per
writing session.

Kathala also reads the draft for **names you have written but not recorded**.
Anyone in the cast whose name appears in the prose, and who is not already on
the scene, is offered as a chip under the box. Clicking it **records them as
mentioned** — which is all the chip observed: the name is in your text. If they
are actually in the room, add them to the cast instead, on the scene card; that
is the larger claim — the Character States panel then asks what state they
are in, and once that is recorded the map and the Brief show them.

The match is on the name as written: the whole name and **each of its words**,
as whole words and case-sensitively — so *Saba Rhee* is found by either name,
and the verb *will* never stands in for a character called *Will*.

Four rules shape what counts as a match.

- **What you wrote in *Also known as* is used first.** If a character's aliases
  say the prose calls Barliman Butterbur *Butterbur*, that is what is looked
  for. Nothing overrides it.
- **A form of address is never treated as the name.** *Mrs Bennet* is looked for
  as **Bennet**, *Dr Henry Jekyll* as **Henry Jekyll**, **Henry** or **Jekyll** —
  otherwise one "Mrs." in a paragraph would offer every Mrs in the book at once.
  A name beginning with *The* — *The Sorting Hat* — is looked for whole, minus
  the article.
- **A name two characters share identifies neither.** *Sarn* finds Teodor Sarn
  while he is the only Sarn; add a second and the surname stops being offered
  for either of them, though both full names still match. The same goes for a
  shared first name — two Johns, and *John* on its own means nobody.

- **A place's or an item's name is not a person's.** *St Agnes* is the drowned
  church, not Agnes Thorne, and *Marrick Hall* is a house: a single word taken
  from a character's name does not count where it sits inside the name of a
  place or an item — written whole or shortened from the end, as *St Agnes* of
  *St Agnes-under-the-Water*. The whole name, and an alias you wrote, still count.

The third rule depends on the rest of your cast, so adding a character can
quieten a nudge elsewhere. If a short name really does mean one particular
person, say so in their **Also known as** — a stated alias is never dropped.

**Edit title & description** opens the card for editing — the title, the
description, and the cast, items, location and tags below them, all committed
together by **Save** (or the ✓ in the header). In the title field, **Enter**
saves and **Escape** backs out, the same two keys that rename a chapter. Moving
to another field does *not* save, because one Save writes the whole card; a
blank title is refused, so pressing Enter over a selected title cannot wipe it.


Opening a chapter shows its scenes in order, each with the characters involved,
location, tags, and draft/written status. The right side holds a live
**Character States** panel, a **Relationship States** summary, and a freeform
**Writer's Notes** field that auto-saves.

**Character States is about the scene.** Each scene lists its own cast and the
state recorded for each of them — and a cast member with nothing recorded yet is
shown as *in the scene, no state recorded*, rather than left out — or, where an
earlier scene's record already puts them somewhere, as *at The Tithe Exchange,
from an earlier scene*, since that is where they are until you record a change.
A header that sets somebody where they already are writes nothing new, and
this is how such a row reads. Everyone else
in the world is folded into a single line at the bottom (*"36 other characters
not in this chapter"*) which you can open when you want it. A chapter with nobody
in it says so instead of showing a blank column.

**And it takes the answer.** Click a *no state recorded* row and a short form
opens in place: **alive or deceased**, **where they are**, and a **note** for
this moment. It arrives filled in from where that character was last recorded —
saying so, so you can tell it apart from something already written here — which
makes confirming that somebody hasn't moved a single click. **Where** is the
exception: somebody in a scene's cast starts *where the scene is set*, since that
is where the scene says they are — and a place from an earlier scene, saved with
one click, would answer the Continuity Checker's question with the wrong place. Saving pins it to
that scene and nothing else.

Those are the three questions worth asking while you're reading down a scene's
cast. Everything else about a character at a moment — what they're carrying, how
they travelled, whether they came back from the dead — lives on **Current
State**, which the form links to as **Full editor**. What the short form doesn't
ask about, it leaves exactly as it was.

**And it takes corrections, not only first answers.** A card for somebody whose
state *is* recorded carries a pencil, which opens the same short form on what is
already written there — including the note, which is kept rather than blanked,
because a note on this scene's own record is something you wrote about this
scene. Putting a character in the wrong room used to mean leaving the chapter
for their page and coming back; it is now the same click as recording them in
the first place.

![An open chapter, with its panel beside the book](images/05-chapter-detail.png)

**A scene card shows what it holds.** A scene can carry a dozen things —
location, tags, characters, mentions, plot threads, motifs, items, POV, elapsed
time, flashback, story beat, dramatic tension — and most scenes carry two or
three. Expanding a card shows the sections it is actually using; the rest
collapse into a single **Add** row of chips at the bottom, each named for the
section it opens. Nothing is buried in a menu and there is no mode to switch:
click **+ Tags** and the Tags section appears, and stays. **+ Flashback** has
nothing to fill in, so it marks the scene a flashback in the one click; the
toggle it leaves says whether it is on, and clicking it again unmarks it. A scene you created a
minute ago shows a description, its prose and the chip row, rather than the whole
ontology at once. Choosing **Edit** opens every section, since that is what you
asked for.

**Generate / Update Chapter with AI.** From a chapter you can hand your scene
text to an AI assistant (via a copy-paste prompt, like the world generator) and
have it fill in the scenes, character states, and a dramatic-**tension** rating
for each scene — the ratings feed the pacing curve in the Manuscript. *Generate*
drafts a new chapter; *Update* re-derives an existing one from its prose. The AI
records a character's state only where it changes. Anything it leaves out, such
as where they are or what they carry, stays as it was.

---

## The book: goals, reading and export

Every scene's prose, stitched into one book in reading order, is the
Manuscript's **Page** layout when you are writing it and its **Read** layout
when you are reading it — see [Writing on one page](#writing-on-one-page) and
[Reading the book](#reading-the-book). This is what both carry.

![The book on the Manuscript's Read](images/24-manuscript.png)

- **Page and Read** — Page shows every scene's title with its prose under it, so
  a scene still to be written is a heading with nothing beneath it yet: the page
  doubles as the list of what is left, and you can write it there. Read hides
  that scaffolding for a clean read-through of the written scenes.
- **Word goals** — set a target for the whole book in the header on Page and
  Read, and one for a chapter in its panel; a progress bar tracks words against
  each. A goal you haven't set reads **none**, and the bar only appears once
  there is a target to measure against. Chapter goals are saved with the
  chapter. Beside the book's goal, the header says how many scenes are written
  and how many words there are.
- **In this scene** — while reading, a panel beside the page shows who is in the
  scene you are looking at, where it happens and what is in it, with their
  pictures. The card names the scene it is describing — *Ch. 3 · Dinah Empties
  the Shore* — and follows the page as you scroll, so you can see it keeping up;
  scroll back and it shows that scene's cast again. With a chapter heading
  where you are looking, it shows the scene that heading begins. **Here** is who is present,
  and **Spoken of** is someone named by them, drawn a little further back so
  which is which reads at a glance. On a wide screen it floats over the page in
  the margin the book keeps for it, so showing and hiding it never moves a line
  of the text you are reading; on anything narrower it rises from the bottom
  when you press the button in the corner. Either way it folds away when you
  want the page to yourself, and Kathala remembers which you chose.
  Someone named in the scene whom you have not met yet is not listed — the same
  rule the rest of reading mode follows.

  **Click a picture** to see it full size; many of these are the book's own
  illustrations, and they are held far larger than the panel shows them.
  **Click the eye** beside a name to open that character's, item's or place's
  page — so *who is this again* is one tap from the prose rather than a trip
  through Characters. Coming back puts you exactly where you were, not at the
  top of the scene and not at the furthest point you had read to.
- **Spoiler pass** — a re-read of your own book as a reader will meet it. Press
  **Spoiler pass** on Read and, in every scene, the
  [words that give away](#knowledge) a fact the reader learns *later* are
  underlined; hover over one to see the fact and the chapter that tells it. A
  word is marked only where it comes before that chapter, so the same name in a
  scene after the reveal is left alone. The card in the margin becomes the pass:
  for the scene you are looking at, what the reader has been **told so far** —
  grouped by era, in a book braided from more than one — and what is **still to
  come**, each with the chapter that tells it. A fact with no words to look for
  is listed, and says so, since nothing in the text can be marked for it. Press
  the button again to put the cast back. It is for the writer: a reader in
  reading mode is not offered it, since it would list everything the book has
  yet to tell them.

  ![The spoiler pass: a word underlined chapters before its fact is told, and what has been told so far, by era](images/108-spoiler-pass.png)
- **Italics** — prose written with underscores around it, `_like this_`, or
  asterisks, `*like this*`, is shown as *italics* rather than as the marks.
  Underscores are how Project Gutenberg marks emphasis, so the Library's books
  use them; asterisks are how most writers type it. Use either while drafting a
  scene, and Read, the HTML export, the Word file and the EPUB all set the
  words in italics. Markdown and plain-text exports keep the marks, because
  that is already how those formats say it. A mark inside a word —
  `snake_case`, `H_2O` — is left alone, and so are asterisks that are not
  wrapped round words: `* * *`, a footnote's `*`, `**`, `f***`. An editor's
  italics come back from Word in the marks the scene uses.
  Italics may run on across a line break, so a verse set in italics line by
  line is italic throughout; a blank line ends them. (For the lines themselves
  to be kept, indent them: see *Verse keeps its lines* above.)
- **Export**, in the Manuscript's header — download or copy the manuscript as
  Markdown, HTML, or plain text (on a phone the six formats sit in two rows of
  three),
  or **compile a finished book file**: **Word (.docx)**, **EPUB** or **PDF**. The book
  formats build a title page (with an optional author), start each chapter on its
  own heading, and separate scenes — EPUB also gets a linked table of contents.
  Both are generated right in the browser, so nothing leaves your device. The
  file is named after **your world** — the book — so exporting *The Ninth Bell*
  gives you `the-ninth-bell.md`. If the world has more than one timeline, the
  timeline's name is added, so the exports don't overwrite each other.

  **Scene titles as ## headings**, on by default and offered for Markdown only,
  writes each scene under its own `## Title` instead of parting them with a
  `* * *`, and leaves a scene with no prose as its heading alone. That is how a
  Markdown export comes back through **Import Manuscript** as the same chapters
  and scenes. Turn it off for a Markdown file meant for readers; Word, EPUB and
  HTML never carry scene titles.

  **Include chapter titles**, on by default, heads each chapter; turned off, the
  chapters run on from one to the next with no heading between them.
  **Chapter headings**, under it for every format but Markdown, says how each chapter is
  headed, and shows each choice on your own book's first chapter: *Ch. 1 — The
  Furnace Goes Cold* as before; *Chapter One*, *Chapter 1* or *1* with the title
  on its own line beneath; the title alone; or *Chapter One* alone.
  The title alone suits a book whose chapters are already called *Chapter I*
  and so on, which would otherwise come out *Ch. 1 — Chapter I*. The choice is
  kept with the book, so the next export starts from it, and an EPUB's contents
  use it on one line (*Chapter One: The Furnace Goes Cold*). Markdown keeps *Ch. 1 — Title*,
  which is what **Import Manuscript** reads back.

  ![The export dialog, EPUB, with its chapter-heading styles open](images/96-chapter-headings.png)

  **Scenes to include** decides how much of the draft goes out. *Every scene* is
  the default and behaves as it always has. *Revised and final* and *Final only*
  send a partial draft without the scenes that aren't ready — for a submission,
  a beta reader, or an agent — using the status you already set on each scene.
  Because the five statuses are a progression, this is one threshold rather than
  a row of tick-boxes, and it applies to all six formats.

  **Only written scenes**, also on by default, leaves out a scene with no prose
  yet, and a chapter left with none goes too; turn it off to include them. It works with **Scenes to include**: a scene
  must pass both.

  **Include world cover** puts the world's cover at the front of a Word, EPUB or
  HTML file. It is on whenever the world has a cover, and not offered for plain
  text, a Word **submission**, or a PDF, whose cover is made apart. A cover in a
  format the file cannot carry goes in as a JPEG.

  The word and scene counts above the buttons describe **the export**, not the
  book: narrow the selection and they fall with it, so the figure you read is
  the one you are about to download.

  **Word, as a book or as a submission.** A Word file is set in named
  paragraph styles — *Normal* for the prose, *Title*, *Byline*, *Heading 1*
  for the line a chapter opens with and *Heading 2* for its title beneath,
  *Scene Break* and *Verse* — so whoever opens it can change how all the
  chapter headings, or all the prose, look by changing one style. Its
  **Layout** is **Book**, the book as it reads, or **Submission**: standard
  manuscript format, as agents and editors ask for it.

  - 12-point Times New Roman or Courier New, double-spaced, one-inch
    margins, on US Letter or A4, with each paragraph's first line set in.
  - A title page with your name and contact details at the top left, the
    word count at the top right — *about 85,000 words*, to the nearest
    thousand, or the nearest hundred under 20,000 — and the title and
    *by* your name in the middle of the page.
  - On every page after it, a header with your surname, the title in
    capitals and the page number: *Varga / THE SALT LEDGER / 12*.
  - Each chapter starts on a new page, a third of the way down; scenes are
    parted by `#`; the last page ends *END*. A submission carries no cover.

  A submission needs the **name on the byline**. A **legal name**, if
  contracts are made out to another, goes first in the contact block;
  **Contact details** are a line each, under your name, which is put above
  them: begin them with your name and it is not printed twice. **Word count on
  the title page** says the length as you would — *about 12,700 words*, or
  just a number — where the rounded count is not what you want an editor to
  read; left empty, it is the count, rounded. These are kept on this device for this
  book, so the next export starts from them, and go into the file you
  download and nowhere else: they are not part of the book, and not in its
  backups, which may be sent to a reader.

  ![Word export as a submission: the layout, and the writer's details for the title page](images/116-submission-export.png)

  **For an editor**, ticked, marks the Word file so that it can come back:
  each scene is bookmarked, and the book as it goes out is saved as a draft,
  *Sent for editing*, with when, to the minute. See [An editor's changes, through
  Word](#an-editors-changes-through-word).

  **PDF, to read, to print, or to submit.** A PDF is made in the app, like the
  other formats, and works offline in the desktop app. Its fonts are part of the
  app and are embedded in every file, so it looks the same on every machine
  and a printer will take it. Its **Layout** is one of three:

  - **Reading copy**, on **A4** or **US Letter**: a title page, each chapter on
    a new page, scene breaks, italics and page numbers. For a beta reader, a
    contest, or reading on paper at home.
  - **Print interior**, the inside of a printed book for a print-on-demand
    service. Choose the **Trim size**: 5 × 8 in, 5.25 × 8 in, 5.5 × 8.5 in,
    6 × 9 in, A5 or B-format (129 × 198 mm). The pages are mirrored, with the
    wider margin at the spine, which widens as the book gets longer. Your name
    runs over the left-hand pages and the title over the right-hand ones, but
    not over a chapter's first page. Every chapter starts on a right-hand page,
    with a blank page before it where one is needed. A **Copyright page** goes
    on the back of the title page, a **Dedication** on a right-hand page of its
    own, and an **About the Author page** at the back. Each is optional. The
    cover is made apart, and there is no bleed.
  - **Submission**: the same standard manuscript format as Word's submission,
    with the same details, set in fonts with the same letter widths as Times
    New Roman and Courier New, so the lines break where Word's would.

  In every layout a paragraph is not split to leave one line alone at the foot
  of a page or the top of the next, wherever that can be avoided, and a chapter
  heading or a scene break is not left at the foot of a page with nothing under
  it. A character none
  of the bundled fonts has is drawn as �, and the dialog says how many there
  were. When the file is saved, the dialog says how many pages it came to.
  The layout and the front and back matter are kept for the next export of the
  same book, on this device.

  ![PDF export, as a print interior: the trim size and the front and back matter](images/117-pdf-export.png)


### Find & replace

The **Find & replace** button (in the Manuscript's header) searches across *every
scene's prose* at once — for renaming a term or fixing a recurring tic without
opening each scene. Type a phrase to see every scene that contains it, with a
match count and a highlighted preview.

![Find & replace](images/36-find-replace.png)

- **Case sensitive** and **whole word** toggles refine the match.
- **Line breaks are kept.** Both boxes take more than one line, typed with
  Enter or pasted, and grow to fit. So a replacement can add a paragraph, and
  a search can find a phrase that runs across a paragraph break.
- **Replace** one scene at a time, or **Replace all** across the manuscript.
- **Character-rename aware** — when your search exactly matches a character's
  name, Kathala offers to rename that character too (its name *and* aliases),
  so the cast list stays in sync with the prose. If the new name is already
  another character's — replacing *Poole* with *Bradshaw* when there is a
  Bradshaw — the offer is unticked and says why: two people with one name could
  not be told apart. The words in the prose are still replaced.

**Replace all** changes every scene at once, in one step: the dialog says
*Replacing…* while it writes and reports what it replaced only when it is done,
with nothing left over for a second press. **Undo** takes the whole replace back
in one step, with any character it renamed. Each scene's text from before it is
also kept in that scene's [history](#scene-history). Replacing one at a time
does the same: a run of replacements in a scene, each within two minutes of the
last, is one version, the text from before the first. A long round of
one-by-one fixes does not push the scene's own writing out of its last twenty.

### Scene history

Every scene keeps a **revision history**. As you revise a scene's prose,
Kathala automatically saves earlier drafts (grouped so a burst of edits becomes
one snapshot, and capped to the most recent 20). Once there are saved versions,
**History (3)** — the number is how many — appears above the scene's draft on its
card in Cards, and on the Page in the open chapter's panel, in the **This scene**
block for the scene the caret is in.

![Scene history](images/34-scene-history.png)

Open it to browse past versions with their timestamp and word count, **diff** any
version against the current prose (added words in green, removed in red), and
**restore** one. Restoring is non-destructive — the current draft is saved as a
new version first, so you can always undo it. The full history travels with the
world through export/import.

### Drafts of the book

A scene's history keeps its own last twenty versions. A **draft** keeps the
whole book at once — every scene's prose, the scenes and the chapters — under a
name, so that when the book comes back from someone you can see what you have
changed since you sent it.

- **Save one.** **Drafts**, in the Manuscript's header, names it — *Draft 2,
  sent to Ana* — and saves the book as it is now. The list says when each was
  saved — *23 Nov 2026, 18:10*, the day first and the clock 24-hour, the way
  every date in Kathala is written, so a sent draft's name and the line under it
  agree — and how long the book was.
- **Compare.** **Compare with now** lists every scene that has changed since
  the draft, with the whole book's words then and now. Choose another draft as
  **To** to compare two drafts. Each scene says what happened to it:
  *Edited*, with the words gained or lost, or *same length*; *Paragraph breaks
  changed* where the words are the same and only the paragraphs run differently;
  *Header line changed* where only a header line at its start did; *Moved*, from another chapter or
  out of its order; *Was* its old title; *Added*; *Removed*; and, for a scene
  split in two or joined to another, which — *Split from "Scene 1"* on the new
  half and *Split: the rest is now "The Count"* on the first, so its shorter
  prose reads as moved, not cut. Choose a scene to see its prose with what
  changed marked, as History shows it: added words underlined, removed ones
  struck through, and each said as *added* or *removed* to a screen reader.
- **Restore a scene.** Comparing with now, **Restore this scene from the
  draft** puts that scene's prose back as the draft had it. What it says now is
  kept in its History first, so you can change your mind. A whole draft is not
  restored at once: everything recorded about the book since would be left
  describing a book that is no longer there.

![A draft compared with the book now: a scene split since, one edited, and the changes in the first](images/117-book-drafts.png)

Drafts are kept on this device, like Undo's history, and are not in a `.pwk`
unless you ask: **Export a .pwk copy…** in World settings offers **Include the
book's drafts** when there are some. A copy with them, imported elsewhere, adds
them to the drafts there; a copy without them removes none.

### Focus mode

Beside the scene draft's heading, the **Focus** button opens a full-screen,
distraction-free writing surface for that scene (on the Manuscript's Page, the
button above the page opens it for the scene the caret is in) — no chrome, just your prose in a centered column. The
caret stays vertically centered as you type (typewriter scrolling), a live
**word count** and **words this session** sit in the slim header, and if you've
set a [daily goal](#writing-progress) a thin bar at the bottom fills toward it.

![Focus mode](images/46-focus-mode.png)

It autosaves as you write (so scene history and the writing log keep working);
press **Esc** or click the ✕ to drop back to the scene, or to the page.

**The scene keys work here too**, so Focus mode is not one scene deep.
**Ctrl+Alt+↓ / ↑** (⌘⌥ on a Mac) goes to the next or previous scene and stays
in Focus mode. **Ctrl+Enter** makes a new scene after this one and
**Ctrl+Shift+Enter** splits this one at the caret: the title is asked for at
the top of the page, and the new scene opens in Focus mode. Escape from the
title goes back to where you were, still in Focus mode. The keys are named in
the header. **@** and **@@** autocomplete work here as they do on the Page
(Escape closes an open suggestion menu before a second Escape leaves Focus
mode).

### Notes on the prose

A note is something said about a passage: a question for later, a line to cut,
a fact to check, praise for something that works. It is pinned to the words it
is about, on the **Page** or on **Read**.

![Two notes on the Page: their words marked, and the Notes panel beside the page](images/115-prose-notes.png)

- **Write one.** Choose some words in a scene's prose and press **Add note**
  above the page, or **Ctrl+Alt+M** (⌘⌥M on a Mac). The **Notes** panel opens
  beside the page with the words you chose. Say what kind of note it is —
  *Note*, *Query*, *Cut*, *Check a fact* or *Praise* — write it, and press
  **Save note**. Leave **Sign as (optional)** blank to sign as *Me*, or enter a
  name if you are an editor working directly in Kathala: your notes and replies
  are then attributed to you as an editor (*Maren Hollis (editor)*), remembered
  on this device, and filterable under **From → Editor**. A note is on a
  scene's prose only: not its title, and not its header.
- **On Read.** Select words inside any paragraph on **Read** to bring up the
  **Add note** bar at the bottom of the book (an ordinary click leaves reading
  uninterrupted), or press **Notes** beside **Prose pass** to open the panel
  beside the formatted book. Pressing **Go to it** scrolls back to the
  annotated paragraph.

  ![Margin notes beside Read: selected prose, editor-signed notes, and the Notes panel](images/162-read-notes.png)
- **See them on the page.** An open note's words are marked, and the mark keeps
  to them while you write around them. Click a mark to open its note in the
  panel. **Notes · 2** above the page (or beside **Prose pass** on Read) says
  how many are open, and opens or closes the panel.
- **On a phone**, **Notes** is under **Book tools** (the **⋯** in the header),
  there being no room above the page, and opens over the page. Choose some
  words, open Notes, and press **Add a note on the chosen words**.
- **On a tablet**, Notes and Research sit beside the page so the prose reflows
  cleanly alongside them instead of being covered.
- **On a laptop**, the panel takes the binder's column while it is open, so the
  page keeps its width; close Notes and the binder is back. Press **Binder** with
  Notes open and the binder comes back in its place, closing Notes. Research
  beside the Page does the same.
- **The panel** lists every note in the book in reading order. **Show** picks
  open, resolved or all; **Chapter** narrows it to one; **From** to who wrote
  them. Each note says its chapter and scene, quotes its words, and has:
  - **Go to it**, which puts you on its words, chosen (or scrolls to its
    paragraph on Read);
  - **Reply**, for an answer kept under the note. Each reply says who made
    it and the day it was made;
  - **Edit** and **Delete**;
  - **Resolve**, which takes its mark off the page and keeps the note under
    *Resolved*, as the record of what was asked and done. **Reopen** puts it
    back. With a reply typed and not yet sent, the button reads **Reply and
    resolve**, and does both; one **Undo** takes back both.

**A note follows its words, not its place on the page.** Add a sentence before
them, split the scene or join it to the next, move it to another chapter, or
Find & replace a name elsewhere, and the note is still on them. Retype a word
inside them and it stays on them too, and says *Its words have been edited
since*; answering, editing or resolving it moves it onto them as they now read.
The note then says *Made on:* and the words it was first made on, so an
editor's *"Three? We only ever meet two"* still reads against the words it
asked about, not the fix that answered it.
Put words into them — *folded small* made *folded small in its scrap of
oilcloth* — and the note is still on them, found by the words either side of
them where those still stand, and says it too has been edited. Rewrite them
altogether, the words either side still standing — *like a pistol shot* made
*like a whip* — and the note goes on the words that took their place, within
the paragraph, and says *Its words have been rewritten since: it is on the words
that took their place*. Rewrite the words either side too, and the note is kept,
**unplaced**: still listed, with
the words it was made on, so a question is not lost because the sentence it
asked about was rewritten. It does not move to a sentence in another scene that
only reads like them: in another scene, a note follows its exact words, as a
split, a join or a passage moved leaves them.

Every change to a note is a step of **Undo**. Notes travel in your `.pwk` and
`.pwb` backups and in folder sync; a scene deleted keeps its notes, unplaced,
and a world deleted takes them with it. A backup with notes in it needs this
version of Kathala to open it: an older one says it cannot read the file rather
than quietly dropping them.

### An editor's changes, through Word

Editors work in Word, with **Track Changes** on and comments in the margin.
Send them a Word file, and their changes come back to you as changes to accept
or reject, and their comments as notes, on the Page.

- **Send it.** **Export**, then **Word**, with **For an editor** ticked. The
  book as it goes out is saved as a draft — *Sent for editing, 9 Nov, 14:05
  (the-salt-ledger.docx)*, with *(2)* after it for a second sent in the same
  minute — and the file carries which draft it was made from.
  The file opens with changes being recorded, in Word and in LibreOffice, so
  the editor's work is tracked from their first edit. It says its title and
  your name in its properties. It sets no language, so it opens in the
  editor's own, with their spelling. They can rename it as they like: it is
  known by what is inside it, not by its name.
  In **Drafts** that draft says *Sent as the-salt-ledger.docx*, and, once the
  edited file is brought in and while its changes wait, *Changes waiting from
  this draft*. Deleting it asks first: edits made in that file with tracking
  off are found against it, and cannot be without it.

  ![Drafts: the one a file went out from, saying so, and that its changes are waiting](images/130-sent-drafts.png)
- **Bring it back.** **Bring in edits…**, beside **Drafts**, takes the edited
  `.docx`. It says how many changes there are, in how many scenes, and from
  whom. Nothing in your prose changes yet. The book as it is now is saved
  first as a draft, *Before Ana's changes*, so you can always compare with it
  or go back. So is the book as the file has it, every change in it taken: *As
  Ana sent it back*, the scenes the file had and nothing else. Compare your
  revision with it to see what you did to the editor's version.
- **On the Page**, each change is marked where it would go: the words it
  takes out struck through in red, what it puts in beside them in green.
  Click one to open it.
- **Changes · 5**, above the book, lists them scene by scene, and within a scene
  in the order you read them, each with a little of the text around it. **Accept** writes it into the scene;
  **Reject** drops it. **Accept all** and **Reject all** do a scene at once, and
  **Go to scene** closes the dialog and puts you on that scene on the Page (useful
  when checking context or making a refused change by hand).
  What a scene said before a change is kept in its History. Each decision is one step
  of **Undo**, which puts the scene back and the change back in the list; an
  **Undo** button also appears in the dialog's header after any Accept or Reject
  so an accidental click can be taken back without leaving the dialog (even after
  clearing the last change). A
  change that only puts italics on or takes them off says *Italics changed*;
  words in italics, in a change or around it, are shown in italics, as the
  Page shows them, not with their `*` marks.
  On a phone a change's words have the row, with **Accept** and **Reject** under
  them.
- **Comments** become notes by the editor, on the words they were made on, in
  the [Notes panel](#notes-on-the-prose), with any replies under them. A
  comment made with nothing selected, which LibreOffice allows, is on the
  word it stands before. One on the title page or a chapter's heading is a
  note too, answered in Notes (below).

![An editor's changes on the Page: words going struck through, words coming in beside them, and the editor's comment as a note](images/118-edit-marks.png)

![Changes from the editor, scene by scene, each to accept or reject](images/119-changes-dialog.png)

**A paragraph broken in two, or two joined**, is one change, like any other.
On the Page, a green **¶** stands where the new paragraph would start (a
**⌒** where two would be joined). In **Changes** it reads **¶ New paragraph**
or **⌒ Paragraphs joined**, between the words either side.

![A paragraph split by the editor: a pilcrow on the Page where the new paragraph would start](images/125-paragraph-split.png)

![The same split in Changes, as a new paragraph between the words either side](images/126-paragraph-split-changes.png)

**A change is one as the editor made it.** Words struck out and words put in
their place — *in his hand* made *under his seal* — are one change to accept
or reject, though a word in them is the same; so are edits made with tracking
off that are only a word apart in one sentence. Changes with the editor's own
unchanged words between them stay apart.

**Changes outside the scenes** — to the title page, or a chapter's heading —
are listed first in **Changes**. They cannot be accepted: the title page and
the headings are made afresh each time the book is exported. Make each by
hand, in the export's details or the chapter's title, and **Dismiss** it.

**A comment on the title page or a chapter's heading is a note** like the
editor's others, in the [Notes panel](#notes-on-the-prose): *The title page*
first of all, *Ch. 2 · its heading* before the notes in that chapter. It shows
the line as the file had it. It is not marked on the Page, which has no title
page and writes its headings another way, so answer it in Notes: **Reply**,
**Resolve**, **Make a task** as with any note. What the dialog says on
bringing the file in counts these apart from the comments on the prose.

![A comment the editor left on a chapter's heading, as a note in Notes: the heading it is on, and the writer's reply](images/134-heading-comment.png)

![Changes with a heading change to make by hand above, and a replacement in a scene as one change](images/129-outside-changes.png)

**A move is one change.** Words the editor moved with tracking on — a
sentence put earlier, a paragraph moved up, even from one scene to another —
are struck through twice where they were and underlined twice where they go,
on the Page. In **Changes** they are one item, **⇄ Moved**, with the words and
where they go from and to. Accepting it takes them out and puts them in at
once; rejecting it leaves them where they were. One half is never made
without the other: a sentence taken out and not put back would be a cut the
editor did not make, and one put in and not taken out would be there twice.

A move is found by its words, whichever side of them the space went: an
editor's file that takes ` The gate's at the cellar end.` out and puts
`The gate's at the cellar end. ` in is one move. **A change the editor made
right beside a move goes with it**: moving words from between two speeches,
quotation marks and all, can leave *coat.I had* where the words were, and the
space the editor then put back is part of the move in **Changes**, made with
it and rejected with it. On its own it could not be made, since *coat.I* is
there only once the move is.

![A sentence moved by the editor: struck through twice where it was, underlined twice where it goes](images/127-moved-sentence.png)

![The move in Changes: one item, its words, and where they go from and to](images/128-moved-changes.png)

**Each change says, before you click, whether it can be made.** One you have
already made by hand — you typed the editor's words in yourself — says
*Already in the scene: it reads this way now*, and its button is **Clear**,
which takes it off the list and leaves the scene as it is. A scene's status
line counts them, and **Accept all** clears them with the rest.

**A change that cannot be made is not made.** It says why, as the list opens,
and **Accept** is greyed out until you make it by hand or reject it:
- its words are no longer where they were, because you have rewritten them
  since. The same words somewhere else in the scene are not taken for them: a
  change to *looked at* in one sentence is never made to the *looked at* in
  another;
- or, made, it would run two sentences together ("time.At the edge"), which
  neither the scene nor the change has.

**Accept all** makes what it can and says how many it could not. With
nothing left that it can make, it has nothing to do, and says so.

![Changes as it opens: one change already made by hand, to clear, and one whose words have been rewritten, its Accept greyed out](images/139-changes-before-the-click.png)

**Edits made with tracking off are found too.** The file opens with tracking
on, but an editor can turn it off.
Because the file says which draft it was made from, anything in it that
differs from that draft without being a tracked change is listed as well,
marked *Made with tracking off*. If that draft is no longer on this device —
the file came back to another computer, or the draft was deleted — only the
tracked changes can be found, and the dialog says so.

**You can keep writing while you decide.** A change is found by its words
and the words around them, not by its place: write elsewhere in the scene, or
retype a word beside it, and the change still goes where it should. If you
have rewritten the very words it changes, or the sentence around them, it
cannot be accepted and says so: make it by hand, or reject it.

**Which scene.** Each scene is found by its bookmark in the file. An
editor's word processor can lose one: LibreOffice drops a scene's bookmark
when its opening words are deleted with tracking off. Then the scene is found
by where it stands, between the scenes either side, if most of its words are
that scene's. Where the scene break went too, its paragraphs are found at
the end of the scene before. Found either way, it is read as if its bookmark
were there, edits made with tracking off included. Otherwise it is found by
its paragraphs, and only its tracked changes are listed. A passage that
matches no scene is listed first in **Changes**: say which scene it is, or
drop its changes.

**Sending the revision back, marked.** Once an editor's file has come back,
**Export** for an editor offers **Show my changes since Ana's file**, ticked.
The file then shows the editor what you did to their version, the way Word
shows anyone's work:
- **your changes** since their file are tracked changes, signed with the
  name in **Author** (*The author* if it is empty), and dated when you last
  wrote the scene they are in. A chapter's heading is dated when you last
  changed the chapter. Their changes you accepted are no change at all;
- **an edit of theirs you declined says so.** A change of yours that puts
  back what the book had before they changed it is signed with a second
  name, *Nell Garrow (edit declined)*. Word and LibreOffice colour changes by
  name and can show one name's alone, so the editor can tell a choice from an
  accident. Putting back only part of an edit, or rewriting it again, is your
  own writing and is signed with your name. A paragraph of theirs you split
  again, or two they split that you joined again, is one change: the
  paragraph break put back, its words written once. When the file comes back,
  both names are yours;
- **they read as changes, not as words.** A paragraph you added is one
  insertion, and a paragraph you only touched is compared with the one it
  was, however many you put in around it. A phrase you rewrote is struck
  once and put in once: *did not know why* made *was not sure why* is that,
  not three words out and three in turn about;
- **a scene you split or joined is marked against the part of theirs it now
  holds.** Split a scene in two, and the half that went to the new scene is
  not struck from the first and put in again in the second: each half shows
  only what you changed in it, and the paragraphs you cut where they were. A
  scene you joined is marked against both of theirs;
- **the book's shape is marked too.** A chapter you put in has its heading put
  in, as a change, and the scene break it took the place of taken out; a
  chapter you took out has its heading taken out. The scene break between a
  split's halves is put in, and the one a join took out is taken out. A chapter
  you renamed, or that has a new number, has its heading's words struck and put
  in. The option says so: *The book's shape is marked too: 1 chapter put in, 1
  scene break put in and 1 taken out*;
- **on a submission, the title page's word count** is a change too, where it
  has changed since their file: the count their file said struck, and the
  count now put in;
- **their comments** go back in the margin, each with your replies under it,
  and resolved where you resolved it. Each is as they wrote it, word for
  word, with the date they made it; your replies carry their own dates. A
  comment whose words you have since rewritten goes on the words that took
  their place, where the words either side still stand, and otherwise at the
  start of its scene (after any paragraphs you put in first there). Either way
  the words it was on are said in a reply under it, *On words since
  rewritten: "…"*. That reply is signed **Kathala**, not you, since you did
  not write it. It carries the comment's own date, so it comes first under the
  comment in every export;
- **a comment on a chapter's heading goes back on that heading**, whatever
  the heading now says, and one on the title page on the line it was made
  on, or on the title if that line is gone. In a file made without chapter
  headings it goes at the start of its chapter's first scene, with *On the
  chapter's heading: "…"* under it, signed Kathala the same way.

Rejecting every change in the file gives the editor back the text they sent,
and accepting every one gives yours, in Word and in LibreOffice. Rejected in
LibreOffice, its chapters and scene breaks are theirs as they sent them too.

The option says how many changes and threads that is. The changes are counted as they would be on the
way in: a rewritten phrase is one, and so are paragraphs added one after
another. The book as it goes is saved as a draft, *Sent marked, 10 Nov, 09:12
(the-salt-ledger.docx)*.

**What became of their changes** is said under it, for your cover note: *Of
Ana's 58 changes: 49 stand, 8 turned back, 1 rewritten since, 1 still waiting.* It is the one
count of them the dialog gives, and the file bears it out: each change turned
back is one change in the file, signed with the second name. It counts their
changes as bringing their file in counted them, and reads each in the book as
it is now:

- **stands**: the book has it as they made it, whether you accepted it or made
  it yourself;
- **turned back**: the book has what it had before, as when you rejected it;
- **rewritten since**: neither. You rejected it and wrote something else
  there, took part of it, or the scene is gone. A change in a scene you have
  since split is read in the half it is in.
- **still waiting**: it is still in **Changes**, undecided. The file marks it as
  the book has it for now, under your name, not as an edit declined, and the
  cover note lists it apart. **Decide in Changes**, beside the figure, takes you
  there.

**Copy for the cover note** puts it on the clipboard, with each of their
changes not taken under it, in the order of their file: its chapter and
scene, and what it did, in their words.

> Of Maren Hollis's 27 changes: 24 stand, 3 turned back.
>
> Turned back, each marked in the file and signed Tamsin Hale (edit declined):
> - Chapter 3, "Coil Lane": cut "then"
> - Chapter 4, "Below the Weed Line": "the gate" made "it"
> - Chapter 5, "Cellar Three": cut "He did not look up."
>
> Every other change of yours stands as you made it.

So the editor knows which of theirs stand without comparing the files: every
one not listed does.

**And a clean copy to read**, under the marked option, is ticked: a second
file comes down beside the marked one, *the-salt-ledger-clean.docx*, with
every change made and no marks, comments or bookmarks. It is for reading the
revision straight through. Their changes go in the marked file: **Bring in
edits** refuses the clean copy, and says which file to bring instead.

![Export for an editor, with the changes since the editor's file to go back marked, how many, and what became of their changes, the copy for the cover note listing those not taken](images/135-marked-back.png)

![A marked file opened in LibreOffice: a word replaced and a paragraph put in, as tracked changes](images/137-marked-in-libreoffice.png)

**When it comes back again,** bring it in as before. Your changes the editor
left are yours, and nothing to decide. Their new changes come in as changes.
A change of yours they turned back comes in as **Turned back**: accept it to
take their words again, or reject it to keep yours. Their replies go under
the notes they answer, rather than coming in as new notes, and a thread they
resolved is resolved.

**What they said in your threads is said too.** *Edits brought in* says, as
well as the changes, *2 replies were added to your notes, and 1 thread was
resolved*. **Show the replies** opens the Page with **Notes** at those threads,
open and resolved alike: a resolved thread is otherwise hidden, under
*Resolved*. Each reply from that file is marked **New**, a thread the file
resolved says *Resolved in this file*, and every reply has its date. **Show
every note** goes back to the whole list.

![Notes open at the threads an edited file answered: the editor's reply marked New and dated, and the thread resolved in that file](images/138-answered-in-file.png)

![A change of the writer's that the editor turned back, to accept or reject](images/136-turned-back.png)

Changes waiting are kept on this device, and are not in a backup. A file made
from another book is refused.

### Revision tasks

A review asks for work: *the chase in chapter 3 runs long*, *Tomas needs a
reason to stay*. **Revisions**, on the world's dashboard, is that work as a
list, counted against the book — *12 of 31 done* — until every task is ticked.

![Revisions on the dashboard: a letter's tasks under its headings, each linked to what it is about](images/120-revisions.png)

- **Add one** in the line at the top of **Revisions**, and press **Enter**.
- **Paste an editorial letter…** splits a letter into tasks. Paste it as it
  came, say whose it is if you like, and press **Split into tasks**:
  - it is cut at each bullet and numbered point, and between paragraphs;
  - a short line over points — *Pacing*, *Characters:*, a numbered *1. THE
    CLOCK* over paragraphs, a question in capitals like *DOES THE CLOCK HOLD?*
    — is their heading, and each task under it keeps it. Where a letter's
    sections are numbered so, a longer one is a heading too, if it is no
    sentence: *1. The scheme: told too often, and never quite pinned down
    (your question 1)*. A sentence that
    introduces bullets (*Three things on the ending:*) heads those bullets
    only; the paragraphs after them are the section's again. If a heading is
    not one, say so with **Not a heading** and it becomes a point; if a point
    is one, **Make a heading** makes it one over the points after it;
  - the greeting, anything above it (a title, a date, who the letter is from),
    the sign-off — *Best wishes*, *With best wishes*, or a longer one like
    *With warm regards, and thanks for a book I was glad to spend a week
    in,* — and the name and signature under it are offered unticked, being
    no work. A line at the letter's end that opens with *With* and ends at a
    comma is the sign-off, whatever the wishes: *With warm good wishes,*;
  - a heading over a sentence that ends in a colon, like *SMALL THINGS I'VE
    CHANGED* over *All tracked, all in the margins:*, stays the section's
    heading, and the sentence heads its bullets;
  - an indented table, like a calendar of dates, is one point, kept as its
    rows, and so is the task made from it;
  - **Merge up** joins a point to the one above, where the editor made two
    points of one; untick a point to leave it out.

  Each point says what it will be linked to: the chapters it names by number
  (*chapter 3*, *ch. 12*, *ch.12*, *Ch3*, *chapters 7–9*) and the characters it
  names. **Add N tasks** adds them all at once, as one step of **Undo**.

  **Each task says which letter it is from**: *From Maren Hollis's letter of
  14 November*. Whose it is and its date are read from the letter's head
  (*Maren Hollis, 14 November*), or its signature, where you leave **Whose
  letter** empty; what you type there is used instead. A second letter from
  the same editor says so — *From Maren Hollis's second letter, of 14
  November* — so that two rounds of tasks can be told apart in the one list.
  The list of points says what the tasks will say, before you add them.

  ![An editor's letter split into points: whose letter its tasks will say they are from, its title and greeting unticked, a question in capitals as the heading over the points after it](images/121-letter-split.png)

- **Each task** can be ticked done, changed (click its words), and deleted.
  Its links are a way there — a chapter opens the book at it, a scene at the
  scene, a character their page — and **Link** adds a chapter, a scene or a
  character; the **×** on a link takes it off. Done tasks are kept, under
  **Show the N done tasks**, as the record of the revision.
- **A chapter's panel** lists the tasks on that chapter or on any of its
  scenes, with how many are done, and adds a task linked to the chapter.
- **From a note or a finding.** **Make a task** on a [note on the
  prose](#notes-on-the-prose), or on anything the [Continuity
  Checker](#continuity-checker) found — an AI audit's findings included — makes
  a task of it, linked to its chapter and scene. The task says where it came
  from, and that is the way back: to the note, open in the Notes panel, or to
  the checker.

Every change to a task is a step of **Undo**. Tasks travel in your `.pwk`
backups and in folder sync, and a merge keeps a task deleted on one device
deleted on the other. A backup with tasks in it needs this version of Kathala
to open it.

### The prose pass

The checks an editor makes on the sentences. **Prose pass**, beside **Spoiler
pass** on the Manuscript's **Read**, underlines what they find in the prose and
lists it beside the page for the scene you are reading. The two passes take
turns: turning one on turns the other off.

![The prose pass: an echo and an adverb on a tag underlined, and listed beside the page](images/122-prose-pass.png)

- **Echoes.** A word said again too soon in the narration — *the lantern … the
  lantern* — or three words said again. How soon is too soon depends on the
  word: a rare word is heard further off than an ordinary one, and the commonest
  words are not counted at all. Not a repeat within one sentence, which is how
  the sentence is built; not in speech, where people answer each other in each
  other's words; not a word the book or the scene is about.
- **Pet words.** The words and phrases writers lean on — *just*, *suddenly*, *a
  little*, *began to*, *her eyes* — that this book uses three times as often as
  books in general do, at least twenty times: its worst five, each underlined
  where it is used. "Books in general" is the Library's English books, 4.7
  million words of them.
- **Sentence rhythm.** Six sentences of narration in a row within three words
  of the same length; and a scene whose sentences are, on average, nearly twice
  as long or as short as the book's.
- **Dialogue tags.** An adverb on a tag — *said softly* — and, where more than
  three quarters of a scene's tags are other than *said* and *asked*, each of
  those.
- **Lengths.** A scene or chapter four times longer or shorter than this
  book's usual.

Each finding beside the page can be **dismissed**, and stays dismissed, or made
into a [note](#notes-on-the-prose) on its words, for the Page. When the scene in
view is clean — or while other scenes still have findings — the card says how
many wait elsewhere in the book and offers **Next scene with findings** to jump
straight to them. The Continuity
Checker counts each chapter's findings alongside a sample of what it found, as a
quiet note, never a warning: none of it is wrong, and much of it is a style.
Following a note switches the Manuscript to **Read** with **Prose pass** active
(and remembers **Read** as the layout until you switch back to **Page** or
**Cards**).

**What is checked, and how strictly**, is in World settings, under **Prose
checks** (the card's **Change what is checked** link opens it directly): each check can be turned off, and every number changed. **Back to the
defaults** puts them back, and **Bring back N dismissed findings** undoes
every dismissal. The defaults were set by running the checks over the Library's
published novels: they find about four things in a 2,500-word scene of one.
The settings and the dismissals travel with the book in its backup.

### Speech pass

**Speech pass**, beside **Prose pass** on Read, reads the dialogue in your
written scenes across quotation marks (`“…”`, `"…"`, `„…“`, `‘…’`), quotation
dashes (`—`, `–`, `―`, and ASCII `--` at paragraph start), guillemets (`«…»`,
`»…«`), and corner brackets (`「…」`, `『…』`), attributing lines from each scene's
cast, character aliases, clause-local narration, colon-introduced beats, and
two-person turn-taking — without requiring manual tagging or English-only rules.

![Speech pass](images/166-speech-pass.png)

- Each attributed line is underlined in its speaker's colour on the page;
  heuristic attributions (turn-taking or colon beats) carry an **Inferred**
  badge, and ambiguous lines in crowded rooms stay **Unattributed** with a
  dashed amber underline so you can assign them with one click.
- Click one speaker chip in the side card to isolate their lines on the page, or
  click a second speaker to focus on a two-character exchange while the rest of
  the scene dims.
- Manual speaker pins (or **Not dialogue** marks for signs and epigraphs) anchor
  to the words themselves, follow scenes across splits and joins, and travel
  with the book in `.pwk` backups. If your book mixes punctuation traditions,
  choose a specific **Dialogue punctuation** style under **World settings →
  Prose checks**.
- In **reading mode**, **Speech** in the reader row toggles those same speaker
  underlines on or off in read-only form — gated to scenes and characters you
  have reached, with no controls to assign or pin speakers. While **Speech** is
  on, speakers are assigned distinct high-contrast colours per scene (so colours
  may shift between scenes as the cast changes), and **In this scene** frames
  each speaking character's portrait in their matching colour as a key (or
  quietly notes when no speakers are named in that scene).

![Reading mode Speech highlights and In this scene colour key](images/168-reading-speech.png)

### Notes from beta readers

Send a beta reader the book as a `.pwk` (**Export a .pwk copy…** in World
settings). They open it in Kathala, turn on **reading mode**, and read it on
**Read**, reacting as they go; their notes come back to you as a small file.

**For the reader:**

- **Notes for the author**, in the row above the book, turns reacting on.
  Choose some words — or tap a paragraph, where choosing words is awkward — and
  a bar offers how they read: **Lost**, **Slow**, **Loved it**, **Didn't believe
  it**, **Where am I?**, with a line to say why if you like.
- **Your notes · 3** lists them, to read over or delete. Give your name and
  press **Send to the author**: it saves a file to send them, and says so —
  the file's name, that it is in your downloads, and that it reaches the author
  when they bring it in. The file holds your notes, each with the few words it
  is on, and how far you have read — not the book.

![A reader’s reaction: words chosen in the book, and how they read](images/123-reader-reaction.png)

**For the writer:**

- **Bring in a reader's notes…**, beside **Bring in edits…**, takes the file.
  Each note is on the words it was made on, on the Page: if you have changed
  them a little since, it is found on them as they are now; rewritten, it is
  kept, unplaced, with the words the reader saw.
- In the **Notes panel**, **From** has each reader by name, as well as every
  reader together; each note says how the reader reacted.
- **Readers · 2** shows who has sent notes, how far each had read, and the
  **reactions map**: chapter by chapter, where each reader stopped (second, so a
  phone shows it before the table scrolls), and how many were lost, slow, loved it,
  did not believe it or did not know where they were; a chapter with none says
  *none* to a screen reader, where the eye sees a dot. Each reader is listed with
  the day they sent their notes. **Whose reactions** narrows it to one reader.
- A second file from the same reader **replaces** their first: they send all
  their notes each time. Bringing a file in is one step of **Undo**. A file of
  notes on another book is refused.

![The reactions map: chapter by chapter, how the readers reacted and where each stopped](images/124-reactions-map.png)

---

## Characters

The Characters roster is your cast list, with portraits and a search box. The
count badge tracks how many characters you're following.

**Adding several at once.** *Add Character* takes a name and a description and
leaves you on the roster, so the list builds up in front of you. Use **Add
another character** to save and keep the dialog open with the cursor back in the
name field — typing a whole cast never needs the mouse. Items work identically
(*Add another item*); the two used to disagree, and the detail page is one click
from any card either way.

Open a character and the header carries who they are — portrait, name, and
**Also known as** if they have other names. When the book calls them something
else at the time cursor, the header says so, and from where: *Aragorn — Called
Strider from Ch. 9*, the chapter the name changes in, wherever the cursor is
after it.
Below it, eight tabs, and each one
that holds a list says how many things are in it, so you can see at a glance
that a character has three relationships and no goals without opening either.
A count of **0** is drawn rather than left off: *none* is an answer.

**Overview** holds the rest of the character's own record — **Born**, their
**Colour** on the map and the Arc grid, and the biography. A birth date is shown
whether or not the world has a [calendar](#calendar--character-ages); with one
it reads as a date, without one it falls back to the raw year, month and day.
Fields you haven't filled in simply aren't listed. Below the biography are
your own [custom fields](#custom-fields), if you have made any for characters.

![A character's tabs and Overview](images/59-character-tabs.png)

#### Names that change over the book

A character can be called different things at different points, and which name
the book uses can be the story: Gandalf the Grey becomes Gandalf the White, and
Strider turns out to be Aragorn. Under the aliases, **Edit** on the Overview has:

- **Names over the book** — *From* a scene, *called* a name. Add one per change:
  Aragorn is *from The Common Room, called Strider* and *from Gandalf's Delayed
  Letter, called Aragorn*. Before the first change, their own name applies.
- **When each alias is learned** — each alias is known from *the start* unless
  you pick the scene it is given at: Elessar, with the gifts of Galadriel.

You keep seeing the character's own name everywhere, with the name the book uses
at the time cursor in the header. A reader in [reading mode](#reading-alongside-a-book) is
shown the name in effect where they are, and only the aliases learned by then —
at Bree, *Strider*, with no Aragorn and no Elessar — on the character's page,
the Characters list, search and every other screen. In the prose every name
counts, so `@`, the scene header and the mention nudges recognise
*Gandalf the White* as Gandalf.

Deleting a scene a name change is at moves the change to the next scene in
reading order, rather than letting it apply from the start; joining scenes
takes it to the scene that stays.

![Editing a character's names over the book](images/78-character-names.png)

#### Revealed to be someone else

Some books keep two people apart until they turn out to be one: Hyde is Jekyll.
They are two characters, and should stay two — until Lanyon watches one become
the other, the book presents two men, with two histories. **Revealed to be**, in
the same editor, joins them from a scene: on Hyde's Overview, *Revealed to be
Dr Henry Jekyll*, *at* Hyde Becomes Jekyll.

**While you write**, the two keep two pages from then on, each naming the
other. Hyde's header reads *Revealed to be Dr Henry Jekyll*, Jekyll's reads
*Also Edward Hyde*, and each name is a link to the other page; you are also told
where (*at Ch. 9*). Search finds both under either name.

**A reader is shown one person from the reveal**, as the book has just made
them. Before the scene there is no trace of it — at the murder of Carew, Jekyll
and Hyde are two strangers, and a search for *Jekyll* finds only Jekyll. From
it, on every screen:

- **Characters** lists one entry, and the count of people met drops by one.
  Hyde's page — from an old link or a bookmark — opens Jekyll's, whose header
  reads *Also Edward Hyde*. Either name finds him in search.
- **Jekyll's page is the whole person's.** Current State shows his own state,
  then Hyde's under *As Edward Hyde*; History lists his records, then Hyde's.
  Appearances, Relationships, Goals, Factions and Lore include Hyde's.
- **A scene's cast** shows one name, even where both men were cast in it.
- **The map** shows one token, at the most recent place either of them was
  recorded.
- **Relations** draws one node; Hyde's bonds join it, and the bond between the
  two halves of the one man is not drawn.
- **Arc** has one row. Where both were recorded at the same scene, the cell
  shows Jekyll's state and a **+1** saying Hyde's was recorded there too.
- **Items, Factions, Knowledge and Lore**: what Hyde held, belonged to, learned
  or was written about is Jekyll's. A fact both of them learned is known once,
  from the first time either did.

![A reader at the reveal: Jekyll's page, also Edward Hyde, with Hyde's state beneath his own](images/84-reader-one-person.png)

The link goes one way, from the one revealed to the one they turn out to be,
and stops there: someone others are revealed to be cannot themselves be revealed
to be someone else, and the editor says so instead of offering the choice.
Deleting the scene moves the reveal to the next one, like a name change;
deleting the person they are revealed to be lets the other go, and one undo
brings both back.

The scene lists here, and for a name change, are as long as the book, so each
opens with a **Filter scenes…** box: type part of a title, or a chapter number,
to narrow eighty scenes to the one you mean.

The two stay two records after the reveal; what a reader is shown is the
grouping, and nothing is merged. So if you record one of them dying, the other's
record says nothing about it until you record that too — and a reader at that
scene sees Jekyll's own state first, with Hyde's beneath it.

![Hyde's page, revealed to be Jekyll, with the reveal in the editor](images/79-revealed-to-be.png)

### Viewing pictures full size

Portraits are kept at up to 2048px but shown small — 48px in a character's
header, smaller still on a card. Click or tap the portrait on a character's page
to open it full size; the small **⋯** on its corner is the menu for changing it.
Press **Esc**, click the space around it, or use the ✕ to
put it away; clicking the picture itself doesn't close it, so you can lean in
without losing your place.

![A portrait opened full size](images/54-image-lightbox.png)

The same works for an item's image on its detail page, for a world's cover on
the dashboard and in [World settings](#world-settings--export), and on a
[map](#maps) for both the portrait at the top of the character panel and the
picture on a location's panel. Pictures inside cards and lists are left alone —
there, a click still takes you to whatever the card is for.

### Generate characters with AI

Building a large cast by hand is slow. **Generate with AI** (next to *Add
Character*) does it for you with any AI assistant. It works the same way as
[Generate a world from AI](#generate-a-world-from-ai), but scoped to one
section and added to the **world you're already in** — no new world is created:

1. Click **Generate with AI** and **Copy prompt**.
2. Paste it into ChatGPT, Claude, Gemini, or similar, then describe your story
   (or just list the characters you want) after the last line.
3. Paste the JSON it returns into the box. A preview tells you how many
   characters it will import. If the assistant wrapped its answer in a
   ```` ``` ```` code fence, paste it anyway — the fence is stripped for you.
4. Click **Add characters**. New names are created; a name that **already
   exists is updated in place** — the fields the AI supplies overwrite the
   current values, while anything it leaves out is untouched. So you can run it
   again to top up your cast *and* to flesh out characters you already made,
   without ever creating duplicates. The result banner reports how many were
   added, updated, and left unchanged.

Beyond names and descriptions, the AI can say:

- a name a character goes by **from a scene on**, and an alias the reader only
  learns at a scene;
- that a character is **revealed as** another;
- that someone is **off stage**, never in a scene, like an ancestor;
- values for your world's own [custom fields](#custom-fields), which the prompt
  lists by name.

Scenes are named by their titles, so add your chapters first. A scene or field
that doesn't match anything is left out.

![Generate characters with AI](images/26-generate-characters.png)

> **Images: upload or link.** For a character's portrait — and likewise for item
> images and maps — you can either **upload** a file or **link an image URL**.
> On a character, both live in the **⋯** menu on the corner of the portrait;
> elsewhere the ⬆ upload and 🔗 link controls sit on the image itself. Linked
> images aren't stored in your browser, so they need an internet connection to
> display and can break if the source goes away; uploads are self-contained.

Opening a character gives you a tabbed profile:

- **Overview** — biography, aliases, portrait, **Colour** (on the map and the Arc grid), and an optional
  birth date when the world has a calendar.
- **Current State** — location, inventory notes, alive status, and travel mode
  *at the current scene*. **Save State** writes it; leaving the tab or the screen
  with changes not yet saved saves them too (it says so while there are any), and
  Undo takes a save back like any other edit. A place the book does not have
  yet is made from the location list's **New place…**.
- **History** — how their state changed scene by scene, including carried-forward
  states.
- **Appearances** — every scene they're in, and every scene that only
  mentions them. The tab counts the scenes they are on stage in, and says the
  mentions apart: *Appearances 0 · 37 mentioned* is somebody talked about and
  never seen. Scenes they are in on the phone are counted apart too, and listed
  under **On the phone in**: *Appearances 0 · 3 on the phone* is a voice the
  reader hears and never sees.
- **Speech** — every spoken line attributed to this character across the book,
  grouped by scene, together with self-relative speech patterns (cadence,
  question and exclamation rates, share of dialogue in their scenes, distinctive
  words compared against the rest of the cast, and similar-rhythm notes — all
  language-agnostic). In Reading mode, it shows only the lines spoken up to your
  reading place.
- **Goals** — their inner life (see below).
- **Relationships**, **Lore**, and **Factions** — their connections and
  affiliations.

A world can reveal a death through a report while the person is absent from
the scene. That report changes the last-known state from the scene where you
learn it. A direct state recorded at that scene or later takes precedence, so
someone who turns out to have survived appears alive when the book shows their
return. Moving the cursor back restores what was known before the correction.

![Character detail](images/07-character-detail.png)

![Character Speech tab](images/167-character-speech.png)

**Recorded state is not an entrance.** *Current State* and a scene's **cast** are
two different records, and both are worth keeping. A saved state says *where this
character is* at that point in the story — which is just as useful for the ones
who are somewhere else, and is what lets the map and the Writer's Brief answer
"where is everyone right now". The cast says *this character is in this scene*.

So a character can have a full **History** and **Appearances 0**: you have said
where they are, but never that they are in the room. Current State says which of
the two this scene has them in — *"Corvin Adze is not in this scene's cast"* —
and offers **Add to this scene's cast** when they aren't in it. Adding them there
is what puts the scene in their Appearances, on the map's scene cast, and in the
chapter's Character States panel.

![Current State says which ledger the scene has them in](images/65-scene-standing.png)

**Editing an earlier scene, and how far it reaches.** State is recorded *per
scene*, and a scene's record says only what changed there: where they went,
that they died, the note you wrote. Everything else is read from the scenes
before it. So going back on a second draft to say *"actually she was in the
vault from chapter one"* reaches every later scene that did not say where she
was — including scenes recorded before you made the change, for something
else — and **stops at the first scene that said something different**, which
is left exactly as you wrote it. There is nothing to carry forward by hand.

Saving Current State with nothing changed still records them at the scene, but
says nothing new about them: a later change to an earlier scene still reaches
past it. A scene whose header places its cast at its setting is different: it
says where they are at that scene, so a change to an earlier scene does not
move them.

**An item given after the later scenes were recorded.** The natural order for a
book already written is to record where everyone is, then hand the items out.
That works: an item given at a scene is theirs at every scene after it until
something else is said about it — another hand-off, a place it is put down, a
condition, or the item taken out of their inventory — and a later record that
lists their whole state without it is not one of those.

A book recorded before Kathala kept who has what this way read such a record as
letting go of the item, so it vanished the scene after it was given; opened now,
those scenes still say so. Current State asks about them for as long as it is
true: at a scene where a character holds an item that their next record does
not, it says *"The brass key is not in Ilse Marrow's next record, at Ch. 2 · The
Docks, nor in the 62 after it through Ch. 20"*, with **Carry The brass key
forward**. That keeps it in their hands through those scenes and **stops at the
first scene where the item is somewhere else** — another character holds it, or
it has been put down at a place — or where they have it already. One step for
undo, like the rest.

Both offers keep to the scene's era. In a book whose timelines are centuries
apart, a record of the same character in another era is a different moment of
their life, not a later decision about this one: neither offer counts it, and
neither writes to it. The count, and the chapter it runs through, are the
records in this era alone.

![Current State: a key held here and missing from the next records, with the offer to carry it forward](images/83-carry-item-forward.png)

**Taking a record back.** Because a record is an assertion about one scene, a
record you didn't mean to make is not harmless — an empty one says *nobody knows
where they are*, and every later scene reads that back through it until a scene
that says otherwise. So Current State says which of the two this scene has:
*"carried forward from an earlier scene"*, or *"recorded at this scene"* with a
**Remove record** beside it. The **History** tab has the same control on every
row, since that tab is the list of records.

Removing one asks first, and the question names the consequence rather than the
row: *"Ossian Marl's state at this scene will go back to being carried forward
from Ch. 1 · The pour. 2 later scenes currently read from this record and will
follow."* That count includes a later scene with a record of its own that says
something else of them — a wound, say — and reads where they are from this one.
Records at later scenes are untouched — this withdraws one assertion, it does
not cascade. Undo takes it back.

**Naming an item you already have.** Inventory offers *Add existing item…*
above *New item name…*. Typing a name the world already has into the second one
no longer makes a second item with the same name: the panel tells you the name
exists and the **+** adds the item you had. If they are already holding it, it
says so and there is nothing to add. Two records with one name would be two
different objects to the item hand-off and to the continuity checker, which is
why this one is worth being careful about; a genuine second object of the same
name can still be made from the Items screen.

### Goals & motivations

The **Goals** tab tracks the inner life behind a character's scenes, along the
four classic axes:

- **Want** — the conscious objective they're chasing.
- **Need** — what they actually require, often at odds with the want.
- **Fear** — what they're avoiding.
- **Flaw** — the trait that keeps getting in their way.

Each goal can be **scoped in time** — *From* a scene *until* another — so a want
they pick up in chapter three and abandon in chapter nine is recorded as exactly
that. Leave either end open for a drive they carry from the start, or to the end.
Goals that aren't held at the current time cursor stay listed, dashed, in the
lighter ink and marked *inactive here*, so the whole arc is visible while you edit. A goal's box
grows to hold all of what is written in it; **Enter** saves it.

![Character goals](images/51-character-goals.png)

Goals surface where you're writing, not just where you set them:

- The **[Writer's Brief](#writers-brief)** lists each present character's active
  goals alongside their location and inventory, so the moment's motivations are
  in front of you.
- The **[Character Arc grid](#character-arc-grid)** has a **Goals** overlay that
  prints them under each character's name, and every row's name carries them as
  a tooltip.

---

## Cast Balance

Found on the dashboard, **Cast Balance** answers *"who is actually carrying this
book?"* Each character gets a word-weighted **screen-time** bar (measured from
your scene prose), a **presence strip** showing which chapters they appear in,
and automatic flags when someone important **drops out for a long stretch** or
goes quiet late in the story. The strip needs a wide screen: below about 768
pixels, on a phone, it is left out, and the bar and the flags stay.

![Cast Balance](images/20-cast-balance.png)

This makes it easy to spot a protagonist who vanishes for ten chapters or a
side character who's quietly taken over.

**The dead are not warned of.** A character who has died is silent afterwards
by definition, so going quiet after their death is not flagged: their row says
*dies in Ch. 4* instead, from the chapter their recorded state turned to
deceased. Somebody who comes back is not counted dead, and a gap *before* the
death is still flagged as one.

**On the phone is said, not counted as on stage.** Somebody who is only ever on
the phone is *never on-stage · on the phone in 3 scenes*, not *never appears*,
and the phone icon beside a row counts those scenes.

---

## Plot Threads

**Plot Threads** track subplots. Define named threads (e.g. *The Ring's Journey*,
*Pursuit of the Nazgûl*), give each a colour, and tag scenes with the threads
they advance. The dashboard widget then draws a **cadence strip** per thread
across your chapters and flags trouble:

- **"goes quiet for N chapters"** — a thread that disappears for a long stretch
  *of its own life*: at least five chapters, and more than a third of the span
  it runs across. Both halves matter. A subplot with a beat every few chapters
  is breathing, not neglected, however long the book — and three quiet chapters
  of a five-chapter thread is not a stretch.
- **"dangling"** — a thread that was raised and then never resolved.

On a wide screen each thread is one row, and every row's strip spans the same
columns, so a chapter lines up down the widget and a rhythm can be read across
threads. Narrower, the strip takes a line of its own under the thread's name,
and a warning a line under that. A screen reader is told the strip in words:
*In 4 of 12 chapters*.

**Say where a subplot lands.** A thread that stops advancing before the end
isn't necessarily a mistake — plenty of subplots resolve in the middle of a
book. Tell Kathala where one lands and it stops calling it dangling: on the
thread's row, **resolved at Ch. N?** says it lands at its last tagged scene
(the Continuity Checker offers the same for a thread it finds dangling). The
row then reads **resolves Ch. N**, and **reopen** beside it takes that back if
you change your mind. This is a fact about your book, not a way of hiding the warning —
which is why a resolved thread that still goes quiet for ten chapters in the
middle is *still* reported for that. It answers what it answers.

![Plot Threads](images/21-plot-threads.png)

Tag a thread onto a scene from the scene's card, or beside the Page; create
threads inline with the **+ New thread** button, or from the scene itself with
**New thread for this scene**, which makes the thread and tags it there in one
step (one Undo takes back both).

![Beside the Page, a thread being made for the scene the caret is in, and the motif field's own button](images/87-new-thread-for-scene.png)

**Or attach scenes from the thread itself.** Each thread row carries a small
link icon — **Attach scenes to this thread** — which opens the world's scenes
grouped by chapter, in the order the timeline reads them. Tick the ones the
thread runs through and save. Re-opening shows what is already attached, so you
can add or remove scenes later without starting again. The same control sits on
every motif row.

### Filtering the timeline to one thread

Once you have threads, the **Manuscript** (on Cards, in Narrative view) shows a filter
row of thread pills above the chapters. Click a thread to focus the timeline on
that subplot: only chapters that advance it are listed, each expanded to show
just the scenes tagged with it, so you can read a subplot end-to-end without the
surrounding story. Click **All threads** to clear the filter.

The row stops at six pills so it cannot grow into the chapters below it; any
beyond that fold behind **+N more**, which unfolds the lot. Whichever thread you
are filtering by stays on the row either way, so the strip always shows what it
is filtering by.

![Filtering the timeline by plot thread](images/48-thread-filter.png)

### A lane per thread in the Arc grid

The [Character Arc grid](#character-arc-grid) has a **Threads** row type: one
lane per thread across your chapters (or scenes), each cell naming the scene
that carries it. Where a lane goes blank, the subplot is off-stage — the fastest
way to see a thread's rhythm across the whole book.

![A lane per plot thread in the Arc grid](images/50-arc-thread-lane.png)

### Threads in the Continuity Checker

The same cadence analysis is reported as findings under **Plot threads** in the
[Continuity Checker](#continuity-checker), so they're actionable rather than
just visible:

- **left dangling** — raised, then quiet for the last three chapters or more.
- **goes quiet mid-story** — a silence of five chapters or more that is also
  more than a third of the thread's own span. It names the quiet chapters
  themselves: *Ch. 8–17, 10 chapters, have no beat on this thread*.
- **has no scenes** — a thread that exists but was never tagged onto a scene.

Each finding links to the chapter where the thread was last (or first) seen, and
can be suppressed with a note like any other continuity issue.

**A dangling thread can be answered rather than suppressed.** The finding offers
**Resolves at Ch. N — "scene title"**, naming the scene it will record: the last
one that advances that thread, which is usually where it lands. Take the offer
and the subplot is marked as resolving there, and the finding goes because it
has been answered. If it really lands somewhere else, say so on the thread's own
row instead. There is deliberately no "fix all" for this one — where a subplot
ends is a decision per subplot, not a batch.

---

## Motifs & Themes

**Motifs & Themes** works exactly like Plot Threads, but for symbolism rather
than plot — recurring images, symbols, and themes such as *mirrors*, *the colour
red*, or *exile*. Define named motifs on the dashboard, give each a colour, and
tag the scenes that carry them — either from the scene card or beside the Page,
or from the motif's own row with **Attach scenes to this motif**, exactly as for
plot threads. **New motif for this scene** makes one from the scene and tags it
there, as for threads.

![Motifs & Themes](images/33-motifs.png)

The dashboard draws a **cadence strip** per motif across your chapters so you can
see its rhythm at a glance, and flags where a motif loses momentum:

- **"vanishes for N chapters"** — a motif that drops out of the middle of the
  book, by the same rule as a thread going quiet: five chapters or more, and
  more than a third of the motif's own span. Three quiet chapters in a long book
  is a motif breathing.
- **"fades out"** — a motif introduced early and then never seen again.

Use it to check that a theme you care about is woven through the whole story,
not just raised once and forgotten.

---

## Structure board

The **Structure** board checks your story against a **beat sheet**. Pick a
template — **Three-Act**, **Save the Cat**, or **Hero's Journey** — and each of
its beats appears as a slot, in order and tinted by act.

![Structure board](images/45-structure.png)

- **Assign a scene** to a beat from its "+ Assign a scene…" picker; the slot then
  shows that scene (click it to jump to the scene in the timeline). The picker
  holds every scene in the book, so it has a **filter box** at the top: type a
  word from the title — or a chapter number and a word, in either order — and
  the list narrows to it.
- A **X / N beats placed** counter tells you how much of the structure is filled,
  so **gaps** — a missing midpoint, no clear climax — stand out.
- A beat is flagged **out of order** when its scene falls earlier in the story
  than a later beat's scene, catching a structure that's been shuffled.
- The beat holding the scene the **time cursor** is on is outlined, so you can
  tell where you are in the shape of the book while you read along the bar.

### How the book divides

Knowing a beat is placed isn't the same as knowing how much of the book it
covers. Above the slots, a band shows **how your chapters actually divide
between the three acts**, with each act's width its share of the book:

![Act proportion on the structure board](images/55-structure-proportion.png)

- An act begins in the chapter after the last beat you placed in the act
  before it — Plot Point 1 ends Act 1, and Plot Point 2 launches Act 3 — or
  at its own first beat, if that shares the chapter. The division is read off
  your own tagging; nothing is assumed.
- The dashed lines mark the conventional **25 / 50 / 25** shape. It's a
  comparison, not a rule; nothing warns you for departing from it. A twelve-
  chapter Act 2 inside a twenty-two chapter book shows up immediately as a band
  far wider than the space between the dashes.
- Each row also carries a **dot on a track**, marking where that beat falls
  along the book. Read down the list they form a profile: two dots pinned to the
  right edge mean a climax and a resolution crammed into the same last chapter.
  The track is a wide-screen view: on a phone, below about 640 pixels, it is
  left out.
- Until you've placed a beat in Act 2 *and* one in Act 3, there's no division to
  draw and the board says so rather than guessing.
- An act ends after its closing beat — Plot Point 1 for Act 1, Plot Point 2 for
  Act 2. Where that beat is not placed yet, the next act is measured from its
  own first beat instead, and the board says so: *Plot Point 2 is not placed
  yet, so the act after it starts at its own first beat.*

Switching templates keeps your tags — a scene tagged with a Three-Act beat simply
won't fill a Save-the-Cat slot until you assign it there, so you can commit to one
framework at a time. (You can also set a scene's beat from its card in the
Manuscript.)

---

## Maps

Kathala renders custom, hand-drawn fantasy maps (pixel-coordinate images, not
geographic tiles). Upload a map image or **link one by URL** in the upload
dialog, place **location markers**, group them into **layers** and **sub-maps**
(drill into a city from the world map), draw **regions** and **routes**, and set
a **map scale** to unlock distance measurement. (A *linked* map may not be
included in *Export map as PNG*, since browsers restrict drawing cross-origin
images to a canvas — uploaded maps always export.)

A place's panel shows its [custom fields](#custom-fields): a settlement's
population, or who rules it at the scene under the cursor.

![Maps](images/08-maps.png)

**A place does not need a map.** It used to: places were pins, so a world with
no map could hold none — a scene had no **Setting** to fill in, a character's
**Current Location** had nothing to offer, and the `@` picker would not make
one. A novel set in a kitchen, an office and her mother's house could record
none of its settings.

So a place can now exist in the story before it exists anywhere on paper. Name
one with `@` while writing and it is simply made; scenes happen there,
characters are there, the Writer's Brief and the Continuity Checker know it.
The pin is something a place **gains**, not something it is.

**Making one when you have no map at all.** The empty Maps screen offers four
ways in, each once and under one name: **Add a place**, **Upload Map**, **Start
a blank map** and **Generate locations with AI**. **Add a place** names one that
is on no map — so a book set in a kitchen and an office can be recorded before
a single picture exists, with **Add another place** to enter several in a row. A place made that way starts with no type, rather than
*City*, a map's word; choose one, or name your own with **Custom**. (The screen
used to say the opposite, and sent people looking for a route that was in front
of them.)
A place can also be made from a scene's [header](#the-scene-header), with
`@` while writing, or from a character's **Current State**: its **Current
Location** offers **New place…** at the end of the list, which names the place
and puts them there — for someone off stage, somewhere the book has not been
yet. A name the book already has picks that place rather than making a second.

![Current State: New place… naming a place the book has not got yet](images/132-current-state-new-place.png)

**Where they wait: Not on a map.** Every place that is on no map is listed under
**Not on a map**, so none is ever lost:

- **With a map open**, it is a section of its own in the map's sidebar, beside
  *Locations* (the places on this map). It opens by itself and is only there
  while something is waiting.
- **In a world with no map yet**, the list sits under the screen's *No maps
  yet* message — every place you have named, since none of them can be on a
  map. Choose one and its panel opens beside the list, to describe it, say who
  is there, or upload a sub-map of it.

![The Maps screen of a world with no map: its places, one of them open](images/81-places-without-a-map.png)

**Putting one on a map, later or never.** Open a place and **On the map**
chooses which map it belongs to — or *Not on a map yet*, which is where it
starts. Pins land at the centre of the map they join, to be dragged where they
belong, and the place leaves the *Not on a map* list for that map's *Locations*.

This is also the only way to move a place from one map to another — useful when
the inn went on the continent and you meant the village. Every floor of a
building is offered, each by its building and floor — *Castle · Ground floor*,
*Castle · First floor* — so a place pinned on the wrong floor, or made before its
floor existed, moves up or down the same way.

![On the map, from a place on a castle's ground floor: each of the castle's four floors offered by name, and the top bar saying which floor is open](images/162-place-on-a-floor.png)

**Two places of one name on one map.** While you name a place, in **Add
Location**, **Add a place** or a place's **Edit**, a line under the name says
so if another place on the same map already has it. It is a warning, not a
refusal: you may be about to rename the other one. A scene header naming
either could not tell them apart. In the *Locations* and *Not on a map* lists,
each such place is marked **same name** until one is renamed. The same name on
two *different* maps is fine, and is not marked; the header tells those apart
by their maps ([The scene header](#the-scene-header)).

Only two things actually need the geography: **travel distance** and the
**region** checks, which measure and cannot measure what is nowhere. Both stay
quiet about an unmapped place rather than guessing, the same way they do about
a map with no scale set.

The map's own controls **float over the canvas** rather than sitting in header
rows above it, so the map itself runs from the top of the view to the chapter
bar. Which layer is open — and its scale — reads from the breadcrumb at the top
of the window (*Kathala / your world / Middle Earth · 1 km = 2 px*), and on a
building with floors, which floor (*The White Rabbit's House · Upper floor*), leaving
the canvas corners free. That needs a wide window: the scale is shown from about
1280 pixels and the layer's name from about 1024. Narrower, hover the layer's
name for its scale, or find it in the map's **⋯** menu as *Recalibrate (…)*; on a
phone the layer's name is in the sidebar drawer. Top-left holds the **Show** chips —
toggles for characters, trails, labels, journeys, and locations (the chevrons
narrow those to particular characters or location types). A chip that is on is
filled and outlined in the accent colour; one that is off is plain, and still
yours to press. *Journeys* starts off. A screen reader hears each as pressed or
not pressed. Top-right holds the
two commands you reach for while working a map, **Location** and **Label**,
plus a **⋯** menu for everything you set up once or use occasionally: map
scale, add level, replace image, export as PNG, and the AI tools.

**A place's type can be your own word.** The six named types — city, town,
dungeon, landmark, building, region — suit a map of a country better than a map
of a ship, a station or an office block. Choosing **Custom** asks what to call
it instead (*docking bay*, *chantry*, *server floor*), and that word is what the
pin and the location panel show. Leave it empty and the place simply shows no
type at all, which is better than showing the word "Custom". The type only
labels; the pin's colour still comes from the six.
 Zoom sits in
the bottom-right corner of the canvas.

![Map tools menu](images/52-map-tools-menu.png)

The left sidebar lists map layers and locations. In the **Map Layers** tree
you can **drag a map onto another** to nest it inside (re-parent it), or drop it
on the *"top level"* zone to un-nest — handy for fixing a sub-map that landed in
the wrong place. This works for any map at any depth; on a touch device,
**press and hold** a map to pick it up first, so a normal swipe still scrolls the
list. To place a character
(selected from a scene in the timeline bar), drag them onto the map — or, on
touch devices, tap the crosshair on their card and then tap a location. Either
way you can aim at a place somebody is **already standing in**: while you are
placing, the location pins come to the front so the people on them don't get in
your way.

When several characters stand in the same place, their pin shows a count;
clicking it lists them, and picking a name opens that character's panel and
journey strip — the same thing clicking a single pin does. Anyone who is really
on a **sub-map** reached through
that pin is named with the map they are on — *Frodo Baggins · in Bag End* — and
a long list scrolls inside the popup rather than running off the top of the map.

The six sections — Map Layers, Characters, Locations, Items, Routes, Regions —
behave as a **panel stack**: their headers stay put and each list scrolls inside
its own section, so opening a long one never pushes the others off the top. Open
as many as you like; every section stays one click away. Any name too long for
its row is available in full by hovering it, and with a moment selected every
character and item row states where it stands — a place name, or *Not placed*,
so a blank line never has to be guessed at.

**The rows are real controls.** Map layers, characters, locations, items, routes
and regions can each be reached with **Tab** and opened with **Enter**, so the
route and region panels — and everything else the sidebar opens — can be worked
without a mouse. On a Map Layers row the **name** is the control that opens that
map; the rest of the row is still the surface you drag to nest one map inside
another, so both work and neither costs the other. (Re-parenting itself is still
a drag: there is no keyboard equivalent for it yet.) The
small delete beside a map, a route or a region appears when you hover the row or
tab onto it — on a map's row it is the next **Tab** stop after the name — and on
a touch screen it is always drawn. Deleting a map asks first, and says it
cannot be undone — which is true of a map, its picture going with it. Deleting
a place, a person, an item, a lore page, a faction or a fact says *Undo brings
it back*, because it does: the toast after it offers **Undo**, and so does the
top bar. So does deleting a route or a region, from its panel or its row: the
top bar's **Undo** brings it back.

With a moment selected, the Characters list splits into **On the map** and
**Not placed**, so the people in the scene you're looking at read as a short
list rather than a handful of rows scattered through the whole cast. Nobody is
hidden — the rest are just below, ready to be placed. Anybody dead by then is
in a third group, **Dead**, with where they were last (*Dead · last at Cobden
Tower*), rather than on the map. Their pin stays where they were, greyed, with
a dagger after the name (*Kieran Doyle †*); a pin several people share counts
the dead apart (*3 characters · 1 dead*), and its list marks them the same way.

![The map at a scene after two deaths: the dead in their own group, a greyed pin with a dagger, and a shared pin counting them apart](images/94-the-dead-on-the-map.png)

**The scene's cast, placed in one go.** Being in a scene's cast says who is in
the room; the map draws *recorded* states. A scene's header records its cast at
its place as it is applied, so what follows is mostly for a cast made some
other way. Where the two differ — the scene is set at the Drowned Bell, three people are in its cast,
and nothing records them there — the Characters section says so above the list,
**In this scene, set at The Drowned Bell, but not recorded there**, with a
button to **Place all 3 at The Drowned Bell**. It records each of them at this
scene, at that place; the rest of their state (what they hold, their notes)
is as it was, read from the scenes before. One Undo takes it back. Somebody dead by their last record is
left out — that is a decision, not a tidy-up. It needs the scene to have a
setting, and is not offered while reading.

![The map's Characters section: three people in the scene's cast, not recorded where it is set, and the button that places them](images/82-map-scene-cast.png)

**If a map opens without its picture**, a bar above the map says so — *"This
map's picture is not here"* — and everything else about the map is where it
was: the Map Layers tree and the other sections beside it, and its locations,
routes and regions drawn in their places on the bare canvas. So a sub-map with
no picture is never a dead end: the map it sits in is a click away in Map
Layers. This happens to worlds taken from the **Library** whose image file did
not arrive — either because it was downloaded before the pictures came with the
book, or because that part of the download failed. Fetch the world again from
the Library, or add a picture of your own with **Add map image** in that bar. A
map that has never had a picture says *"This map has no picture yet"* instead,
with the same way to add one.

**If a map's picture is linked from the web** rather than stored in the world,
a bar above the map says *"This map's picture could not be loaded"* when that
address doesn't answer — most often because you're offline. The map itself
keeps working: your locations, routes and regions are still drawn in their
places, just without the picture behind them, and the sidebar still lists them
all. Worlds from the **Library** link their pictures this way, so their maps
need a connection the first time you open them. Adding a picture of your own
stores it in the world, which keeps it working offline.

### Setting a map's scale

**Set map scale** (in the map tools menu) asks you to click two points and say
how far apart they are. As you type, it tells you what that would make the whole
map across — if your artwork carries its own printed scale bar, that total is the
number to check it against, and it is what catches an order-of-magnitude slip
that "100 km between two points" would not.

A layer with no scale simply has no distances — that is a supported state, and a
better one than a number nobody can back. Two of the bundled Fellowship maps sit
that way on purpose: Rivendell carries no printed bar at all, and the Edoras
plate's bar is labelled in a script we could not read.

**Measure** takes over the canvas while it is armed: clicks place the two points
and nothing else, so a region or marker underneath will not open its panel over
the spot you were aiming at. A screen reader announces the distance when it is
measured. The distance stays at the foot of the map until you press **Escape**
or its **✕**, and goes of itself when you start drawing a route or a region,
whose own bar sits in the same place.

**Clear scale**, in the same menu once a map has a scale, takes it off. It says
so — *"Scale cleared from Middle Earth"* — with **Undo** beside it, and the top
bar's **Undo** brings it back too, as it does a map's other edits.

### Working with the map canvas

- **Right-click** the canvas for quick actions: add a location or annotation, or
  begin a route or region at that point. The **Label** tool does the same from the
  toolbar; select an annotation to change its text, size, colour, or delete it.
- **New route** and **New region**, in the map's **Routes** and **Regions**
  panels, start the same drawing without a right-click, which is the way on a
  phone or tablet. On a phone the map's panels slide away when you start, so the
  map is clear to tap points onto, and the route's bar along the bottom is
  kept small: its name and kind share one line, and it counts the points you
  have placed rather than listing them.

  ![Drawing a route on a phone: the map clear, and the route's bar small along the bottom](images/159-route-phone.png)
- While you're placing or drawing — a location, a label, a route or region's
  vertices, a scale calibration — the floating controls fade and stop taking
  clicks, so the whole canvas underneath them stays reachable. While you're
  drawing a route or a region, character pins, existing regions, routes and
  labels do not open their panels either; clicking a location while drawing a
  route adds it as a named stop rather than opening its panel. Press
  **Escape** to back out of any of these modes.
- Routes can be roads, rivers, trails, sea routes, borders, or custom paths. Open
  a route to edit its name, type and notes; its panel also counts the waypoints,
  separating named locations from free points. The shape itself is drawn on the
  canvas rather than edited in the panel. There is nothing to save: a name or
  notes are kept as you leave the field, a type as you choose it, and whatever
  you were typing when the panel closes — by its **✕**, by its row, by
  **Escape** — is kept too. A name emptied out is not: the route keeps the one it
  had. A region's panel keeps its name, colour, opacity and notes the same way.
- Regions have a fill colour, opacity, notes, and a scene-based condition. They
  can belong to a faction and can link directly to a sub-map. Open a region and
  its panel carries **At this moment** — whether the place is *active, occupied,
  contested, abandoned, destroyed, rebuilt* or *unknown* at the scene on your cursor,
  with a note for that moment beside it. A condition set at one scene holds at
  the scenes after it until one sets another, so the panel and the region's row
  in the sidebar always agree. The region's own **Notes** above are
  separate and do not change with the story; the moment's do. Pick a scene on
  the bar below first — with the cursor on *All chapters* there is no moment for
  a condition to be about, and the panel says so. The Continuity Checker reads
  this: a character travelling through a destroyed or abandoned region is one of
  the things it catches. A region writes its
  name across the middle of the area it covers, so a **location pin of the same
  name standing inside it** shows as a dot rather than a labelled pill — the name
  is already there, and saying it twice only put two labels on top of each other.
  The pin keeps everything else: its position, its click, and its ring if it
  leads to a sub-map. The same goes for a place whose name would sit under the
  pill of the characters standing on the map: it shows as a dot until zooming
  in makes room. The pill of a place's own visitors carries its name.
- **The four detail panels work the same way.** Location, character, route and
  region all open on the right edge, and each names *the thing* in its header —
  the place, the person, the road — with what kind of thing it is beneath (a
  place's own kind as you typed it, with a capital to start), and
  the chapter you are on where that matters. Where a panel can delete what it is
  showing, that control sits alone at the foot of the panel in the quietest
  weight there is: it is the last thing on the panel, never the loudest. The
  relationship, faction and fact panels end the same way. The
  character panel has no delete on purpose — a character outlives every marker
  they stand on, so their panel links to the character screen instead.
- A location's detail panel stores its description, scene-based condition and
  notes, owning faction, characters and items present, an optional linked
  sub-map, and a **picture** of the place. It opens when you pick a place —
  from the sidebar, from search, or by clicking its pin. Moving the time cursor
  along the chapter bar only *pans* the map to wherever that scene happens, so
  reading through a chapter never buries the map under a panel you didn't ask
  for. If the scene happens somewhere on a **sub-map** — inside a building or a
  town you drill into — the map goes there rather than sliding the outer map to
  a spot that isn't on it, and reading mode reveals that sub-map when you reach
  the scene set on it, the same way it reveals the place itself.
- The picture sits at the top of the panel, and is a different thing from the
  other two visuals a location has: the pin's icon says *what kind* of place it
  is, a linked sub-map is a map *of* it you drill into, and the picture is what
  it looks like. **Upload** one or **link** it by URL with the buttons in its
  corner, ✕ to take it away, and click it to open it
  [full size](#viewing-pictures-full-size). The pin itself stays an icon, so a
  city still reads as a city at a glance.
- The **Show** chips can display the selected scene's movement, complete
  character journeys, character labels, locations, and sub-map links. Select one
  character to focus the display.
- **Measure** only appears in the toolbar once the map has a scale — until then
  it sits greyed out in the **⋯** menu, next to the *Set map scale* entry that
  unlocks it.

Click a character pin to open their **journey strip**, a chronological list of
every place they visited. Selecting a stop moves the global cursor to that scene.
It also opens their panel on the right, where the portrait at the top opens
[full size](#viewing-pictures-full-size) like any other.

The two are separate: the strip lies across the bottom of the map and the panel
stands at the right, and on a laptop you may not want both at once. Closing the
strip with its **✕** leaves the panel open, and the panel's **Hide journey /
Show journey** brings it back. Once you have put the strip away it stays away —
clicking the next character opens their panel alone — until you ask for it
again. Closing the panel is what deselects the character and clears both.

At a scene, the panel edits their state there. Its first line says whether they
are alive and what a press does — **Alive — mark as dead**, or **Deceased —
mark as alive** — and a press says what it recorded, with **Undo** beside it.

![The map's ⋯ menu: its scale, Add level, Replace image and Export as PNG, and the AI tools](images/40-map-tools.png)

**Replace image** (in the **⋯** menu) swaps the picture behind the current map without losing any
of its content — handy for upgrading a sketch to a finished map or dropping in a
higher-resolution version. Upload (or link) the new image, and keep *Reposition
existing locations…* checked so every marker, route and region is scaled to the
new image's size and stays in the same relative spot (uncheck it for a same-size
redraw). The map's scale calibration is adjusted to match.

![Replace map image](images/28-replace-map-image.png)

**Levels (floors).** Some places are one footprint stacked into several floors —
a castle with dungeons, a ground floor, upper floors and towers. Choose **Add
level** from the **⋯** menu to give the current map a floor above it: upload that floor's image and
name it (e.g. *First floor*). The map becomes a level group, and a **floor
switcher** appears on the right edge — floors stacked bottom-to-top, the current
one highlighted. Tap a floor to jump to it; your pan and zoom are held so a
stairwell or tower lines up between floors. Each floor is a full map with **its
own locations**, routes and regions, so a marker on the First floor stays on the
First floor. Which floor is open shows in three places: the switcher's
highlight, the building's row in **Map Layers**, which stays current on every
floor of it, and the top bar, which reads *Castle · First floor* rather than the
building's name alone. Add more floors with the **+** on the switcher, **rename** a floor
(double-click it, or the pencil), or remove one with its trash icon. The pencil
and the trash show when you point at a floor, or Tab to them; on a touch screen
they are always shown, a finger's size, so a tap on a floor's name switches
floor rather than landing on its trash. Deleting
the ground floor re-points the place's pin to the next floor so it stays
reachable. Levels differ from sub-maps: sub-maps are places you *drill into*
(Grounds → Castle), while floors are levels of the same place you *flip between* —
and the two compose, so a castle reached from the grounds can itself have floors.

Characters move between floors just by being at a location on a different floor
in the next chapter — no special "stairs" needed. On the parent map a character
on **any** floor shows at the building's pin, and during **playback** the map
follows them: as the story reaches a chapter where a character has crossed to
another floor, it switches to that floor and lands their pin at the right spot.

![A building with floors: the White Rabbit's House on its Upper floor, with the floor switcher at the right, its row current in Map Layers, and the top bar saying which floor](images/29-map-levels.png)

Press **play** in the chapter bar and the map becomes a playback stage: as the
story advances scene by scene, character pins glide between locations along their
routes, so you can watch your cast move through the world. The player — play,
stop and the speed control — appears **on the Map screen only**. The bar itself
is on every screen, but playing the story is a thing the map does, and a
transport control in the Manuscript was driving a stage you
could not see.

**Leaving the map pauses playback** where it has reached. The time cursor stays
on that scene, the top bar's steppers work again, and **play** on the map carries
on from there. Nothing else on screen shows playback or can stop it, so it no
longer runs on behind you.

**If you are reading rather than writing, playback never moves your place.**
**Play** shows the map the story up to where you have read: it starts at the
first scene, walks forward, and stops at your place. **Stop**, or leaving the
map part-way, puts your place back where it was. If you pause and then choose a
scene yourself, that scene is your place from then on. For a writer, **stop**
clears the time cursor back to *all chapters*, which is the reset a viewfinder
wants when you put it down.

With a screen reader, each scene playback reaches is announced as it comes
(*Playing Ch. 3: The Carriage at Borgo Pass*), and so is where it stopped.

**While reading, opening Maps takes you to the scene you are on.** Books keep
their places across several maps — *Alice* has the riverbank on *Wonderland* and
the Pool of Tears on *The Rabbit-Hole and Long Hall* — so arriving on whichever
map you last had open usually means arriving in the wrong place. The map you are
shown is the one your current scene happens on, centred on it, and the layer
picker still works normally once you are there: drill into a sub-map and it
stays where you put it for the rest of the visit. A writer's map is left exactly
where they left it, since arranging markers is work you would not want moved
under you. The story-notes overlay
shows the current chapter, synopsis, and relevant character status notes. For a
frame narrative, the map can display outer-timeline characters as **ghost pins**;
a historical-echo relationship marks shared places with echo rings.

### Starting a map without a picture

You do not need a map to have places — see [**A place does not need a
map**](#maps) above. But if you want pins and have no picture of your world,
**Start a blank map** on the empty Maps screen makes one anyway: a plain grid you
can drop pins on straight away. It behaves like any other map — sub-maps,
floors, routes, regions and playback all work on it — and you can give it a real
image later with **Replace image** in the map toolbar.

With a map in the world, a place named in your prose — `@Ferrow Crossing`,
**new place** — gets a pin too, near the centre of the map for you to drag
where it belongs. A place put on a map from its panel lands the same way. Each
takes the nearest spot no other pin holds, so a second place never hides under
the first.

### Generate locations with AI

Have a world in mind but no places recorded yet? **Generate locations with AI**
(on the empty Maps screen, and as **AI Locations** in the map toolbar’s **⋯** menu)
builds a whole **tree of places** for you — where a blank map gives you somewhere
to put pins, this fills it.
Copy the prompt, describe your world, and paste back a nested JSON tree
(continent → kingdom → city → district). Kathala creates a blank **Locations**
map and drops each place on it as a pin; a place with children becomes a pin that
**drills into a sub-map** holding them, as deep as your tree goes — no map image
required. A multi-storey place (a castle, tower or keep) can use **`levels`**
instead of `children`: the AI lists its floors, each with its own locations, and
Kathala builds them as a [level group](#maps) with a floor switcher — so *Great
Hall* on the ground floor and *Library* on the first floor land on the right
floors automatically.

![Generate locations with AI](images/27-generate-locations.png)

Re-running extends the same Locations map: new places are added, and existing
ones are **matched by name across the whole world** — updated in place and never
duplicated, even if the AI puts a place under a different parent than before. A
place's position in the tree is fixed the first time it's created; new children
still attach under it. So you can build the world out in passes. To help with that, the
prompt **lists the places you already have** (as an indented tree, floors shown
as `[bracketed]` headers) and tells the AI to extend them rather than repeat them
— reuse a place's exact name to nest new children under it, or add floors to a
leveled place by reusing its floor names. You can always upload a real map image later and move the pins
onto it.

---

## Items

Track the objects that matter — weapons, artefacts, documents, consumables — with
thumbnails, categories, and descriptions. Like characters, items have per-scene
**placements** (who holds an item, or where it is, at any point in the story).
An item's picture opens full size the same way a portrait does — see
[Viewing pictures full size](#viewing-pictures-full-size).

With a moment selected, each card also says where that item is — *carried by
Kestrel · Weathertop*, or just the place if nobody is holding it — and shows its
**condition** as a coloured dot. On *All chapters* there is no moment to answer
about, so the line is left off rather than guessed at.

An item's page shows its [custom fields](#custom-fields), and the roster can
filter by one that is a choice, such as a ship's class.

![Items](images/09-items.png)

**Deleting one.** *Delete item* removes the item, its placements and its
per-scene states, and also takes it out of every character's inventory and every
scene's item list — so nothing is left pointing at a record that is gone. Undo
brings the whole lot back.

**Putting one down.** Open the item and use **Where it is** — pick a place, and
that is recorded at the scene the cursor is on. There are two other doors to the
same act, and both are useful when you are already there: a location's panel on
the **Maps** screen lists what is lying there, and a character's **Current
State** holds what they are carrying.

Placing an item at a location takes it out of whoever is
carrying it at that moment — including a character whose last inventory record
is chapters back, which is the ordinary case. Their earlier record stands
untouched; what is written is that the item lies there from the scene you are
on, so the custody chain reads as a hand-off rather than a rewrite of history.
Somebody can pick it up again later: give it to them at that scene, and it is
theirs from there.

**Where it has been.** Open an item and, under **Whereabouts**, it lists its
chain of custody in story order — one row per change, naming the scene, who was
carrying it and where: *Ch. 1 · The letter arrives — carried by Mira Vasse · The
Reed House*, then *Ch. 2 · The seal breaks — carried by Corvin Ashe · Ferrow
Crossing*. A run of scenes where nothing about the item moved is one row rather
than forty, and putting it down shows as *left at* somewhere. It reads what you
have said about the item — each hand-off, each place it was put, each time it
was taken out of somebody's inventory — so nothing extra needs filling in. A
later record that only repeats a person's inventory adds no row. While reading, the list stops where you have.

**A row marked *gap* is not something you wrote.** If an item is taken out of
the inventory of the person carrying it — or, in a book recorded before Kathala
kept who has what this way, a later record of theirs stopped listing it — all
Kathala knows is that they no longer have it: nobody said it was handed over or
put down. That reads as *no longer in Mira's inventory*,
on a dashed row with no fill and the word **gap** in front of it, so it cannot
be mistaken for the rows above and below it, which are yours. It happens most
often in the ordinary order of work — draft the scenes, record where everyone
is, hand out the props afterwards — and it is worth seeing rather than hiding,
because it usually means an inventory is waiting to be filled in.

**What became of it is there too.** A change in the item's condition is a row of
its own — *damaged · carried by Eleanor Vane*, *repaired* — and a destruction
that took it from somebody says so, *destroyed in Ambrose Pell's hands*, rather
than showing as a gap: it left their hands because you said it was destroyed.

**Things there is more than one of.** An item is normally one particular object,
and the [Continuity Checker](#continuity-checker) treats it that way — if two
characters hold it at the same moment, that is a contradiction worth flagging.
Some items are a *kind* of thing instead: lembas, a uniform, arrows, a cloak
every member of the party carries. Open the item, choose **Edit**, and tick
**There is more than one of these**; the checker then stops asking how it can be
in two places at once. Leave it unticked for anything unique — the One Ring
should still raise its hand if it turns up in two pockets.

Who has some of such a thing is said person by person. Giving lembas to Sam
does not take Frodo's away, and taking it out of Sam's inventory leaves Frodo's
where it was; the Items roster names everyone carrying some, and so does the
item's own **Whereabouts** — *carried by Gimli, Legolas, Samwise Gamgee* — with a
place only where they are all in one.

In a book of [eras](#eras-what-carries-from-one-timeline-to-another),
the same form has **Its condition stays in its era**, for an item whose
condition should not carry into a later one.

Like the cast, you can **Generate with AI** from the Items screen: copy the
prompt, describe your story, and paste back the JSON to add a batch of items to
the current world. It follows the same flow as
[generating characters](#generate-characters-with-ai) — new items are created and
items with a matching name are updated in place, so re-running never duplicates.
The AI can also mark an item as a **stock** (rations, arrows) that several
people hold at once, or as one whose condition **stays in its era**, and fill in
your item custom fields.

An item's detail page also lists every lore page linked to it. In a world with
multiple timelines, **Cross-Timeline Appearances** records where an artefact
originates, the timeline in which it is later found or encountered, and optional
encounter notes. An item that travels further is recorded as several hops — a
key made in 1 BL, carried in 311 AL and found in 742 AL is two appearances —
and read as one chain: wherever it has records, in the world's time. The
Continuity Checker reports it only where it turns up in an era earlier than the
first one it comes from (**Item before the era it comes from**), which is an
anachronism. A scene in a parallel storyline of that era is not earlier.

![Cross-timeline item](images/41-item-cross-timeline.png)

---

## Custom fields

Your own fields on characters, places and items: a mage's school, a ship's
class, a suspect's alibi. They are typed, so they can be searched, filtered on
and followed across the book, rather than lost in a description.

**Making them.** Open **World settings → Custom fields**. Each kind —
**Characters**, **Places**, **Items** — has its own list and an **Add field**
button. A field has a name and a type:

| Type | Holds |
| --- | --- |
| Text | one line |
| Long text | as much as you like |
| Number | a number, with a unit if you give one: *souls*, *leagues* |
| Choice | one of the choices you list |
| Several choices | any of them |
| Yes or no | yes or no |
| Link | a character, a place, an item or a faction |
| Date | a date in the world's [calendar](#calendar--character-ages), or an ordinary date where it has none |

Tick **Changes over time** for a field like a rank or a loyalty, which is true
from one scene and not another. Leave it for one like eye colour, which is one
value for good. A value is checked against its field's type as you enter it,
and one that isn't, such as two lines in a one-line field, is refused with why.

Rows can be moved up and down, renamed, and given more choices. Renaming a
choice keeps every value that picked it. Taking a choice out takes it out of
those values too. Once a field holds values, its type and whether it changes
over time stay as they are: a value of one shape is not one of another. An
empty field can be changed freely. **Delete** says first how many values go
with the field — *Its 3 values go with it: 2 on characters and 1 said at
scenes* — and one undo brings back the field and all of them.

**Templates.** **Start from a template** adds a set of fields in one step:

- **Fantasy characters:** *Race*, *Magic*, and *Allegiance*, a link to a faction, over time.
- **Mystery suspects:** *Alibi*, *Motive*, *Means*, and *Suspicion*, over time.
- **Ships**, for items: *Class*, *Crew* in souls, and *Captain*, a link to a character, over time.
- **Settlements**, for places: *Population*, *Ruler*, a link to a character, over time, and *Founded*.

Each is an ordinary field once it is added. A template adds only the names its
kind hasn't got, so adding one twice adds nothing the second time.

![The Custom fields section of World settings](images/142-custom-fields-settings.png)

**Filling them in.** A character's **Overview**, an item's page and a place's
panel on the map each show **Custom fields**. A fixed field is edited where it
stands. A field that changes over time is shown at the scene under the
[time cursor](#core-concept-the-time-cursor), and says where its value comes
from: *said here*, or *since Ch. 3 — The Ford*. Change it, and it changes from
this scene on, until a later scene says something else. Saying something at
an earlier scene doesn't reach a later scene that has its own value.
**Take back** removes what this scene says, so the value before it holds
again. Setting a field to nothing at a scene says it no longer holds from
there. With no scene chosen, the field shows its value at the end of the book.

A value over time carries the way its entity's state does across
[eras](#eras-what-carries-from-one-timeline-to-another): a character's stays
in its era, and a place's and an item's carry into the next, unless the item
is kept in its era.

![Custom fields on a character's page, at the cursor](images/143-custom-fields-character.png)

**Where they show.**

- **[Search](#search)** finds a value as it reads — a choice by its name, a link by
  who it links to — and names the field: *Race: Wood elf*. A value over time is
  searched as it holds at the cursor.
- **The Characters and Items rosters** filter by a choice field: *Race: Elf*,
  *Suspicion: Prime suspect*. A field over time is read at the cursor, so the
  suspects listed are this scene's.
- **The [Character Arc grid](#character-arc-grid)** has a **Fields** view, with a row for
  each person and field over time. A value is bold in the column that says it.
- **The [Writer's Brief](#writers-brief)** lists **Fields at this scene** for the people and
  items in the scene and the place it is set, and marks what **changes here**.

**In a series** the fields are the series', as its cast, places and items are:
a field made in one book is in every book. A value over time belongs to the
book whose scene says it. Each book opens on the values the one before
ended with.

**Reading mode** shows a reader only what the book has shown them. A value
over time is read at their place in the book, a fixed value is on a page the
reader can open only once they have met its owner, and a link to someone they
have not met yet reads *not met yet*. Nothing there can be edited.

The [Continuity Checker](#continuity-checker) does not look at custom fields
yet: what a field means is yours, and it would be guessing.

---

## Research

The sources behind the book — reference pictures, PDFs, web links and
clippings — kept with the scenes, places, characters and items they inform.
Research is the writer's: it is not shown in [reading mode](#what-reading-mode-puts-away).

**The Research screen.** **Research** in the rail lists everything kept, in the
order it was kept, newest last. Moving a picture on a mood board (below) is
the one way to change it, and the list follows; there is no other ordering by
hand. **Add research** takes one of three kinds, and opens on the
kind you used last, with the keyboard there:

- **File** — an image or a PDF, up to 20 MB. It is kept exactly as it came,
  never shrunk or recompressed. Anything else, or anything larger, is refused
  with why.
- **Link** — a web address. Nothing is fetched from it, now or later: it
  opens in a new tab when you open it.
- **Clipping** — words pasted from somewhere, with where they came from: a
  book and page, an archive, an address.

Each has a title (a file's name, a link's site, a clipping's first line, unless
you give one) and a research note. Added from this screen, an item is on the
world as a whole. **Attach to…** on its card puts it on a scene, a place, a
character or an item as well, and the **×** on each chip takes it off again.
Search the list, or filter it by kind (*Images*, *PDFs*, *Links*, *Clippings*)
and by what it is on: one scene or character, any place, the world, or
*Attached to nothing*.

![The Research screen](images/145-research-screen.png)

**Beside the work.** A character's **Overview**, an item's page and a place's
panel on the map each have a **Research** section: what is attached there,
with **Add research** to add straight onto it and **Attach research you
have…** for something already kept, which has a filter at the top for a long
list. On the [Page](#writing-on-one-page),
**Research** beside **Notes** opens the scene the caret is in, in the same
column; on a tablet or a phone both are under **Book tools**. Its pictures make a **mood board** at the top; drag one onto another
to change their order, which is the same order the Research screen shows. From
the keyboard, or without dragging, each picture has an **←** and a **→** in its
corner, shown when you hover it or Tab to it, and always on a touch screen.

![The mood board from the keyboard: the first picture's → in focus, its ← left out as it is already first](images/161-mood-board-keyboard.png) An
image opens full size, a PDF in the browser's own viewer in a new tab, and a
link in a new tab. In the desktop app a PDF opens in a window of the app's own,
and a link in your browser.

![Research beside the Page: the scene's mood board and sources](images/144-research-page.png)

**Taking off.** **Take off** on a card takes it off the scene, place,
character or item you are looking at, and says so — *Took “Tide tables” off
Mira* — with an **Undo**. The research stays, kept on whatever else it is on.

**Deleting.** Deleting a scene, chapter, character, place or item takes it off
the research attached to it; the research stays, and one left on nothing
says *Attached to nothing*. Deleting a research item deletes its file with
it. Undo brings back either.

**Backups.** A [.pwk copy](#cloud-sync) carries research and its files.
**Include research files**, above **Export a .pwk copy…** in World Settings →
Cloud Sync, says how much the files come to, and can be unticked to take the
research without them. It is the one place to choose: the world card's exports
and the sync folder always carry the files (the folder keeps them in its `blobs`
folder, beside its `.pwk`, as it does pictures). Above 200 MB of files it starts
unticked, with a warning, because a copy that large may not open again in a
browser. Loading a copy made without them keeps the files already here, and
an item whose file is in neither says *File not in this copy*, with **Choose the
file…** beside it to give it back: the item keeps its note and everything it is
attached to, and Undo takes the file off again.
[Search](#search) finds research by its title, note, clipping, source and
address. A clipping titled by its own first line shows the words after that
line under its title in a result, not the same line twice.

## Relationships

**Relations** brings together two views of how your cast connects behind the
**Network** and **Family tree** tabs in the header. The **Network** graph
visualises how your cast connects across allies, rivals, family, and lovers:
each edge is labelled and colour-coded, and the graph is fully pannable and
zoomable with a minimap.

Create a relationship with the form or drag from one character node to another.
Relationships may be bidirectional or directed, and carry a label, strength,
sentiment, and description. A new one begins at the scene under the [time
cursor](#core-concept-the-time-cursor) — the dialog says which, and that it will
not appear before it — so move the cursor first to start one elsewhere; with no
scene chosen it holds from the beginning. Once made, its panel's **Started in**
moves its start to any scene. Selecting an edge opens its
editor and an **Evolution** history of every scene-based change. The faction
overlay colours character nodes by their active memberships.

![Relationships graph](images/10-relationships.png)

### Keeping a large cast readable

Characters are placed by **who knows whom**: linked characters are pulled
together, everyone is pushed apart, and the result settles into groups. People
with no relationships at all are gathered into a block below the graph, where
their distance from it says only "unconnected" rather than pretending to mean
something. The arrangement is worked out fresh each time from the same
relationships, so it doesn't shift between visits.

![Focusing the relationship graph on one character](images/56-relationship-focus.png)

**While reading, the graph opens close enough to read.** Fitting a whole cast on
screen is what a writer wants — the shape is the answer — but for a reader with
one question ("how is this person connected to that one?") a graph fitted so far
out that the names are illegible is no answer at all. In reading mode it opens
at the zoom the labels need, showing part of the graph rather than all of it;
pan to reach the rest.

Three controls keep a big cast under control:

- **Tidy up** re-runs the arrangement and discards any cards you dragged by hand.
  Use it after adding a batch of relationships, or when the graph has got away
  from you.
- **Focus on one character** draws only that character's corner of the graph —
  *who they know*, or *and who those know* for a second hop. A counter shows how
  many of the cast are on screen, and the view comes in to fit them. Pick
  **Everyone** to go back. The graph is always fitted into the space below the
  buttons, so none of it starts hidden under them.
- **Edge labels fade out** when you zoom far enough out that they'd be unreadable
  anyway — a large cast fits on screen only at that kind of zoom, and the labels
  pile into a mat that hides the graph beneath. The lines and their sentiment
  colours stay, clicking one still opens the relationship, and a note in the
  corner tells you to zoom in rather than leaving you to think there are none.
  Where no relationship is drawn at the moment you are on, there is no note.

Dragging a card still pins it where you put it, and that position is remembered
until you tidy up.

The **minimap** in the corner draws each character in the colour the graph gives
them — their faction's while that overlay is on — with the part of the graph
you are looking at outlined on it. Drag inside it to pan, or scroll on it to
zoom, so on a cast large enough to need a minimap you can steer from it rather
than only read it.

**Generate with AI** (top-left of the graph) adds relationships in bulk: copy
the prompt, describe your story, and paste the JSON back. Each relationship's two
endpoints reference characters by name — only pairs where **both** already exist
are imported (unknown names are ignored). A new pair is created; a pair that
already has a relationship is updated in place, so you can re-run safely.
A relationship can also say it is **family**: which of the two is the parent
(birth, adoptive or step), or that they are partners (married, partnered or
betrothed). These pairs appear in the [family tree](#family-tree). Siblings
need no entry of their own: give each of them their parent.

Because relationships are **snapshot-aware**, the prompt also captures how a bond
*evolves*: each relationship can carry a list of **changes**, and each change
names an **existing scene** where the state shifts (*allies → rivals →
reconciled*). Those become per-scene snapshots, so as you move the time cursor
the graph shows the relationship as it stood then. Add your timeline scenes
first, since a change whose scene doesn't exist yet is skipped.

Relationships are snapshot-aware too — they can change over the course of the
story (from *rivals* to *reconciled*), and the change is tied to the scene where
it happens.

---

## Family tree

Found under **Relations → Family tree** (or directly from a character's
**Family** section), this view draws who is whose parent, child and partner —
with each character's portrait on their card — as a tree that follows the story:
births, deaths and marriages happen at their scenes, and a succession passes
down the line as people die.

**Saying who is family.** A character's **Overview** has a **Family** section.
**Add a parent**, **Add a partner** and **Add a child** each ask who, of what kind,
and from when. The pickers for who and when have a filter at the top, as every
scene picker does: type *Heath* for Heathcliff, or a word of the scene's title,
rather than scrolling a long cast or eighty-five scenes that all begin *Ch.*:

- A parent is one **by birth**, **adoptive** or a **step-parent**. A child's birth
  scene is the scene a birth parent's link starts at: before it they are *not born
  yet*. Someone with no birth scene, an ancestor or anyone born before the story, is
  always there.
- A partner is **married**, **partners** or **betrothed**, from a scene. With the
  cursor on a later scene, **From this scene…** on the partner's row says what it
  becomes there, *married* after *betrothed*, or that it has **Ended**.
- Children are listed eldest first. The arrows change the order, which is the
  birth order a succession reads.

A pair that already has a relationship, the *father and son* you wrote before, gets
the kinship on that relationship, which keeps its words. A pair without one gets a
relationship of its own, which goes again if the kinship is taken off. Someone made
their own ancestor is refused with the reason: *Mr Earnshaw is one of Hareton's
ancestors, so Hareton cannot be their parent*. Undo takes back any of it.

**Never on stage.** An ancestor who never appears can be ticked **Never on stage**
in the same section. They are then not offered for a scene's cast, or with **@@** on
the Page, and the header's suggestions and [Cast Balance](#cast-balance) leave them
out. **@** still names them as mentioned, and the Characters screen lists them apart,
under *Never on stage*.

**The tree.** **Family** in the rail draws it. **Around them** shows a chosen person
with their ancestors above, descendants below and partners beside, up to six
generations each way. **Whole family** shows everyone joined to them, fitted to the
screen however many they are. **Around them** is fitted too where everyone can be
read; where they are too many for that, it opens at a size a name can be read at, on
the person it is around, with the rest a scroll or a zoom out away. Generations
line up in rows, an adoptive or step-parent's line is dashed, and a partnership is a
line between the two, dashed once it has ended. Everything is as of the scene under
the [time cursor](#core-concept-the-time-cursor): the dead are marked †, and someone
not born yet has a dashed outline, their name in the lighter ink. The arrow on a person folds their descendants away and says
how many, a person's **name** goes to their page, and the pencil opens their **Family** beside
the tree, to change it there. On a wide screen, **Succession** in the header
hides or shows the side panel so the tree can take the full width; on a tablet
or phone (under 1120px) the tree takes the full width and the panel sits below
it, with the succession, and the pencil scrolls down to it.

![The family tree on a phone: the tree has the screen, and its panel is below it](images/158-family-phone.png)

![The family tree: Wuthering Heights at chapter 20, with the Heights passed to Hareton](images/146-family-tree.png)

*The family in this picture was entered for it: the Library's* Wuthering
Heights *comes with its cast and no family recorded, so its tree opens on* No
family recorded *until you add one on a character's page.*

**Succession.** **Add a succession** names what is inherited, *the Heights*, and its
founder. **Eldest first** reads the line from the founder down: each child in birth
order, each followed by their own children before the next sibling. Adopted
children inherit by it and stepchildren don't. **Chosen by hand** is a list you
order. Switching a succession to it starts the list as *Eldest first* had it, to
reorder, rather than empty; and switching back and forth keeps the order you
made. The **pencil** on a succession renames it, or gives it another founder.
**Add to the line…** has the same filter as the family pickers. At the cursor, the first in the line who is born and alive holds it, and those
after are the heirs, so a death moves everyone up. *Eldest son first* isn't offered,
since a character doesn't record whether they are a son: order such a line by hand.

**In reading mode** the tree holds only people the reader has met, links they have
reached and no one not yet born, and a succession counts only those. Nothing can be
changed.

## Character Arc grid

The Arc view is a spreadsheet of your whole cast across story time. Choose
**Characters**, **Factions**, **Threads**, or **Fields** for the rows, and **Chapters** or
**Scenes** for the columns. Character cells show status, location, notes,
inherited state, and an inventory sparkline; faction cells show who belongs at
that moment; thread cells name the scene (or count the beats) that carries each
[plot thread](#plot-threads), so a subplot's rhythm — and its silences — read
straight down the row. **Fields** appears once a person has a value for a
[custom field](#custom-fields) that changes over time: a row per person and
field, each cell the value at that column, bold where the column says it.

In a multi-timeline world, use **All** or a timeline pill to focus the columns.
The search box filters the rows — *Filter characters…*, or threads, factions or
fields when those are the rows — and **Clear filter** beside it empties
the box; the moment you are on is left as it is, for the top bar to change. The **Factions**, **Status**, and
**POV** overlays add membership, scene-status, and point-of-view colour cues.
Click a column to move the time cursor, expand a notes cell for its full text, or
export the complete grid as **PNG**.

**Rows lead with who is actually in the book.** The default order is **Most
seen** — how many scenes a character is the POV of, is involved in, or is named
in, counted once per scene however many of those apply — with **A–Z** beside it
for when you already know whose row you want. If some of your cast have no
recorded state at all, a button offers to **hide** them and says how many: on a
long grid that is usually the difference between a screen of story and a screen
of blanks. Pressing it again brings them back.

**A carried-forward cell looks carried forward.** Where a chapter records no
change, the grid shows the state inherited from earlier, in the lighter ink and
marked with a small clock, while a state recorded in that chapter is in the full
ink. So a run of eleven unchanged chapters reads as one decision holding rather
than eleven decisions taken. A dead character's cells are in the lighter ink
too, and every cell stays readable.

**Click a cell to record what is missing.** The grid stays a readout — you don't
type into it — but every cell is a way *to* the place you'd type. Clicking a cell
puts the time cursor on that scene and opens that character's **Current State**,
so filling a gap the grid just showed you is one click instead of a trip through
three screens. Cells with status notes still expand in place when you click them,
as before. The same is true of the **Character States** in an open chapter's panel:
a cast member reading *"no state recorded — record it"* is a button that takes
you there.

**Columns take the room they have.** A book with a handful of chapters spreads
its columns across the screen rather than crowding into a narrow strip with the
window empty beside it; a long book keeps them compact and scrolls, which is
what you want when there are a hundred of them. Either way a column never gets
narrower than it used to be.

![Character Arc grid](images/11-arc.png)

**From the keyboard.** The grid is a single stop in the tab order — a cast of
forty-five across twenty chapters is over six hundred cells, and giving each its
own stop would mean six hundred presses to cross the screen. Tab into it once,
then move with the keys a spreadsheet already taught you:

| Key | Moves |
| --- | --- |
| Arrows | one cell |
| Home / End | start or end of the row |
| Ctrl+Home / Ctrl+End | first or last cell of the grid |
| PageUp / PageDown | ten rows |
| Enter or Space | does what clicking the cell does — set the time cursor from a column header, open a notes cell |

Movement stops at the edges rather than wrapping, so scanning one character's
row never drops you into another's without saying so.

It's the fastest way to audit continuity across the entire book at once.

### Story time

The grid reads the book in the order it is **told**. **Story time**, the switch
beside the Arc's title, lays it out by when things **happen**: in-world time runs
across, and each scene is a block at its day, numbered by its place in the book.
A book told in order counts up from left to right. A book that braids its
strands, or tells a story inside a story, does not, and you can see where.

![Story time: Dracula's last week, the path drawn, a jump back and a return marked](images/147-story-time.png)

- **Lanes.** **Characters** gives a lane per person, with the scenes they are on
  stage in. **Threads** gives a lane per [plot thread](#plot-threads), and **POV**
  a lane per point-of-view character, with the scenes told from them. The eight
  lanes with the most scenes are shown first. **Lanes** lists them all, to find
  one by name or tick the ones you want. Your choice of Characters or Threads
  carries back to the grid.
- **The days are the Calendar's.** A scene's day is worked out exactly as the
  [Calendar](#calendar--character-ages) works it out, from its pinned date or the
  days since the scene before, so the two never disagree.
- **Jumps back.** A scene set earlier than the scene told just before it is
  ringed and marked ↶, and says how far: Lucy's letter in *Dracula* is told
  thirteenth and set 52 days before the twelfth. Flashbacks carry the clock mark.
- **Path** draws each lane's line from one of its scenes to the next in the order
  they are told. A step that goes back in time is dashed.
- **Two places on one day.** A blue dot marks a day on which someone is in more
  than one place, which is usually just a day's travel. A red ring marks the case
  worth a look: the telling leaves a person's day for another day, then comes back
  to it with them somewhere other than where it left them. In *Dracula*, Mina and
  Van Helsing are at Fundu on 4 November, the story moves on, and a later chapter
  has them at the Vampire Tombs on the same day. The
  [Continuity Checker](#continuity-checker) reports that case too.
- **Undated scenes**, with no timing of their own, sit where the telling puts
  them, are drawn dashed, and are counted in the line at the top, as on the
  Calendar. A flashback with no date of its own is undated, since the day the
  clock gives it is the day around it.
- **Zoom** from **Days** to **Years**. Long stretches with no scene in them are
  cut out and labelled with their length, *3 years*, so a book that spans an age
  still fits. A coarser zoom stacks scenes that fall close together, so the view
  opens at days unless the book would be very wide.
- **Click a block** to open its scene. The view only reads dates: to change one,
  set it on the scene.

**From the keyboard.** The blocks are a single tab stop, in telling order: the
arrows move to the next or previous block, and **Home** and **End** to the first
and last. Each block is read out with its number, title, day and lane, with
*flashback*, *jumps back 52 days*, *undated* or *back on this day somewhere else*
where it applies, and where the person is. Enter opens the scene.

**While reading**, story time shows only the scenes you have reached and the
people and threads you have met, so it gives nothing away. The jumps back and the
days are the same as the writer sees, as far as you have read.

---

## Lore

Lore is your world's reference wiki — history, rules, and mythology that don't
change with time. Organise pages into **categories** (Artefacts, Peoples,
Places…), tag them, and optionally reveal a page only from a given scene onward.

A page held back with **Revealed at** carries a badge naming the chapter it
opens in — *From ch. 2* — so a page the reader meets late is not mistaken for
one that was there from the start. Each card also says when it was last touched
— *Edited 2d ago*, and a named month once that stops being useful.


![Lore](images/12-lore.png)

**Generate with AI** builds out your wiki in bulk: copy the prompt, describe your
world, and paste the JSON back. Pages are filed into **categories** by name
(created automatically); a page with a matching title is updated in place rather
than duplicated — same flow as
[generating characters](#generate-characters-with-ai). A page can name the
characters, items, places and factions it is about. Those that exist are
linked, and adding more later adds to the links. A page can also name the scene
a reader may see it from.

Each page has a Markdown editor with an **Edit / Preview** toggle. The preview
draws headings, quotes and lists, and `**bold**`, `*emphasis*` and `` `code` ``
within a line; the excerpt on the page's card is the same text with the marks
taken off. **Link entities** associates the page with characters, factions,
items, or locations (**Escape** closes its list); the page
then appears in those entities' Lore sections and in Writer's Brief when it is
relevant. Use **Revealed at** to choose the first scene at which the page becomes
visible — its list opens with a **Filter scenes…** box, since it holds every
scene in the book — and turn on the revealed-only filter in the Lore index to
hide future knowledge at the current cursor.

![Lore editor and entity links](images/42-lore-editor.png)

---

## Factions

Factions are the organisations your characters belong to — kingdoms, guilds,
cults, fellowships. Each faction has a colour, description, and **members** (with
roles and optional start/end scenes, listed in the order they were added), plus **faction-to-faction stances**
(allied, hostile, and so on).

Each card shows the faction's colour, its member count, and how many other
factions it is **allied** with or **hostile** to — so the political shape of the
world reads off the roster rather than out of each faction in turn. A search box
sits in the header, as on every other roster.

A faction can also carry a **cover image** — a banner, a crest, a plate of its
leaders. Open the faction and use **Upload** or **Link** at the top of its
panel, the same two ways a place or a character gets a picture; **Remove** takes
it away again. Where a faction has one, the roster card shows it in place of the
colour dot, ringed in that faction's colour so the identity mark survives. A
faction without one keeps the dot, so a world that uses no cover images looks
exactly as it did.

This is the right home for artwork that belongs to a group rather than to any
one member — the three kings of Lion Camel Ridge in *Journey to the West* are
one painting, not three portraits, so the picture is the faction's. While
[reading](#reading-alongside-a-book) the cover is shown and its controls are not, and a
faction with no cover shows a reader nothing rather than an empty slot.


![Factions](images/13-factions.png)

**Generate with AI** works here too: copy the prompt, describe your story, and
paste the JSON back. New factions are created and factions with a matching name
are updated in place (their members are merged in, never dropped). Faction
**members** reference characters by name — only names that already exist in the
world are linked (unknown names are ignored, and no characters are created), so
generate your cast first. A member can **join** and **leave** at named scenes
(and leave for good). The same JSON can set how factions **stand** toward each
other: allied, neutral or hostile.

Regions and location markers can name an **owning faction**. Those assignments
appear under **Territories** on the faction detail panel, and any Lore pages
linked to the faction appear in its **Related Lore** section below. Turn on the
Factions overlay in the Relationships graph or Character Arc to colour
characters by their active membership at the selected scene.

---

## Knowledge

The Knowledge tracker manages **who knows what, and when they learn it** — the
backbone of mysteries and dramatic irony. Record a **fact** (a secret or key
piece of information), mark when the **reader** learns it, and log **reveals** to
individual characters at specific scenes. Kathala even **suggests facts from
your story** (for example, "Gandalf the Grey is dead · Ch. 17").

**Somebody who knew before the book begins.** *Learns it at…* offers
**Before the story (from the first scene)** at the top of its list: they know
it from the first page on, and their row in **Known by** says *Before the
story*. In a book of several eras it is the first scene of their era, the one
they first appear in, rather than of the book. It is not something they learn in the first scene: that scene's header
draws it as `?…:@Name:before` rather than as learned there, and writing that
token in any scene's header records it the same way.

After one character learns a fact, **Might also know** looks for other characters
who shared a later scene with a knower. Accept a suggestion to add the likely
reveal, or leave it untracked when the information was not actually shared.

A fact's **Known by** list reads in story order — chapter 1, then 2, then 3 —
so it answers *who found out, and in what sequence*, rather than listing the
same three people in whatever order they were recorded. Anyone who does not
know it yet at the current cursor is marked, not hidden. The **✕** on a row
takes that one person's knowing it away; to have them learn it at another
scene, take it away and record it again there.

The roster can be **ordered** as well as searched: *When it gets out* puts the
facts in the order the story lets them slip, *How widely known* leads with the
ones that have spread furthest at the current cursor, and *Name* and *Order
added* are there too. A fact nobody knows yet sorts to the end rather than the
front — not knowing it is not the same as it coming first.

![Knowledge](images/14-knowledge.png)

**Generate with AI** adds facts in bulk: copy the prompt, describe your story,
and paste the JSON back. A fact's `origin`, `readerLearnsAt`, and each reveal
reference **existing scenes by title** and **existing characters by name** — so
add your timeline and cast first. Anything that doesn't match is simply left
unlinked (the fact is still created). A fact with a matching title is updated in
place (its reveals merged in), so re-running never duplicates. A fact can
also list the **words that give it away**, flagged in your prose before the
reader learns it (below).

**Words that give it away.** Once a fact has a scene in *Reader learns at*,
it asks for the words that would give it away before then — a name, a
nickname, an object. The names of the people, places and items the fact itself
uses are offered under the box, a click each; type others and press Enter, or
separate them with commas. The Continuity Checker looks for each in the earlier
scenes, whole word and whatever the case, and lists a match as a **possible
early reveal**. A fact's title is looked for too, but titles are usually
sentences no prose repeats, so a fact with a reveal scene and no words is
listed instead as one the check **can't look for** — *3 facts can't be checked
for early reveals* — rather than passed over as if the book gave nothing away.
A fact's tags are not looked for: a tag sorts a fact (an era's name, a label
such as *core*) and would match prose that gives nothing away.

![A fact's words that give it away, with the names it uses offered](images/106-spoiler-words.png)

Paired with the Continuity Checker, this catches a character acting on
information they shouldn't have yet.

**The reader's schedule.** **Reader's schedule**, in the Knowledge header,
draws every fact the reader is set to learn against the book's chapters in
reading order:

- a **●** at the chapter where the reader learns it, in its timeline's colour;
- a **!** at every earlier chapter whose prose gives it away by its spoiler
  words, as the checker finds them.

In a book braided from timelines, a strand telling a fact early shows at a
glance: a **!** in another strand's colour, chapters before its **●**. Hold the
pointer on a mark to read it: *Ch. 11, The Compact gives it away 8 chapters
early ("Opener")*. Above the grid, **What the reader knows** lists the facts
told by the scene the time cursor is on, and where each was told. A fact given
away early says so, with the strand that told it and where its reveal was
meant to be. The schedule is every reveal in the book at once, so a reader in
reading mode is not offered it.

![The reader's schedule for a book of three strands, with one strand giving a fact away early](images/113-reader-schedule.png)

---

## Search

Press **Ctrl/⌘+K** anywhere to open the command-style search palette. Close it
with **Esc**, by clicking outside it, or by going anywhere — it does not follow
you off the page. When it is opened over another panel, Esc closes the palette
and leaves what was underneath alone. It searches
characters, factions, items, locations, chapters, scenes, timelines,
relationships, routes, regions, lore pages, and knowledge facts, grouped by
type, and the values of your [custom fields](#custom-fields). A chapter is also findable **by its number** — `74`, `ch 74` or
`chapter 74` all go straight to it, which in a long book beats scrolling the
chapter bar. **Accents are optional**: `Dantes` finds *Dantès*, `Mercedes` finds
*Mercédès*, and the match is highlighted on the name as it is really spelled.
Use the arrow keys and **Enter** to navigate; opening a scene also sets
the time cursor, and opening a location focuses its map marker.

**It searches the prose you wrote, too.** A scene matches on a word in its
draft as well as on its title or synopsis, and the preview under the result
shows the line the word was found in rather than the opening of the scene — so
"where did I write that" is one shortcut away.

**Whole words**, beside the search box, narrows matching to complete words.
Off — the default — `tin` also finds *casting* and `Bel` also finds *Bellhouse*,
which is what you want when you are hunting a half-remembered line. On, it finds
only the word itself, which is what you want when your names are short and
invented. It behaves exactly like the switch of the same name in
[Find & replace](#find--replace), and the preview and the highlight follow it,
so a result always shows you the match it was found by. Kathala remembers the
setting. To change what you find rather
than just go to it, use **Find & replace** in the Manuscript's header on Page or
Read, which works across every scene at once.

While reading, search stays inside the book you have read: a scene you have not
reached is not searched, and knowledge facts — which are the whole of who knows
what, and when — are not searched at all.

![Search palette](images/16-search.png)

---

## Undo, redo & recent changes

Kathala records every edit you make as you make it, so a mistake is a step
backwards rather than a rebuild.

**Undo** is the left arrow in the top bar, and **Ctrl/⌘+Z** anywhere outside a
text box. Inside a text box, Ctrl/⌘+Z is your browser's own undo, working letter
by letter — Kathala deliberately stays out of the way there.

**Redo** is the right arrow, **Ctrl/⌘+Shift+Z**, or **Ctrl+Y**. It puts back
whatever you just undid, and you can walk forward through several undos in turn.
As in any editor, making a *new* edit clears the redo: putting the old change
back at that point would land it on a story that has since moved on.

Press it repeatedly to walk back through your recent edits. Each press takes
back one *action*, which is not always one record:

- **Deleting a character** brings back their relationships, goals, faction
  memberships, and per-chapter state along with them.
- **Reordering two scenes** puts both back, never half the swap.
- **Deleting a multi-scene selection** restores the whole selection at once.
- **A burst of typing** in chapter notes or a lore page counts as one edit, not
  one per pause — so undo takes back what you just wrote rather than a fragment
  of a sentence.
- **The world's own settings** are edits like any other: its name, description,
  cover, theme, calendar, word target and deadline, how chapters are headed, and
  the prose checks. Each is a step of Undo, and each reaches a [folder you sync
  to](#cloud-sync). Reading mode, and whether a later book counts the earlier
  ones as read, are a reader's choices, so they are not.
- **Joining or splitting scenes, and starting or joining a chapter,** is one
  action, and the Undo button names it as one — *Undo: Joined “Rain” into
  “Opening”* — rather than by the last record it happened to touch.
- **Importing or updating with Generate with AI** (a chapter, or any section —
  Characters, Items, Factions, Relationships, Lore, Knowledge, or Locations) is
  applied as one undoable action — *Undo: Imported Ch. 2 — “The Crossing”*,
  *Undo: Imported 4 characters*, *Undo: Imported locations* — keeping your prior
  Undo history intact instead of clearing it.

When you delete something, a message appears at the bottom of the screen naming
what went, with **Undo** beside it. It's the fastest way back, and on a phone
it's right under your thumb.

**Recent changes** (the clock icon in the top bar, or in the menu on a phone)
lists your recent edits, newest first, with the time each happened. Each entry
names the record and what it changed — *Edited chapter “The Bell Tower” —
notes*, *Edited scene “The gate opens” — tension and title* — only the fields
whose value is not what it was, though a form saves all of them — so you can tell
one edit from the next, and recognise your own work, without opening anything.
Records that carry no name of their own are named by what they join: a knowledge
reveal reads *Added knowledge reveal “Perrin Vaux — Cathe Vaux thinned the tin”*,
a faction membership names the character and the faction, and a character's state
at a scene is named by the character.
The name is the record's current one, so renaming something updates the history
entries that mention it. Only the newest can be undone, and the panel says so
once there's more than one entry: history is a stack, so taking one from the
middle would leave the later edits resting on a state that never existed.

![Recent changes](images/53-recent-changes.png)

Redo is as careful as undo about acting in whole steps: redoing a deleted
character removes their relationships and goals again, and redoing a reorder
moves both scenes.

> **Note:** importing a world, generating one from AI, or importing a manuscript
> starts a fresh history. Those are single large acts rather than hundreds of
> small ones, so undo is empty straight afterwards and the button is greyed out.
> Your work is safe — it just can't be stepped back through. Export before a big
> import if you want a way back.

---

## Writer's Brief

The **Writer's Brief** (the scroll icon in the top bar) is a focused, at-a-glance
panel for the scene under the time cursor. Select a scene and the brief shows
the chapter synopsis, the active scene's details (including the in-world date —
or day number if you haven't set up a calendar), the other scenes in that
chapter, and a per-character state readout — including **"carried forward"**
badges where a character's state was inherited rather than freshly set.

If the scene has a **Setting** — the place it happens, set on the scene itself
when you add it or from its card afterwards — the brief names it above the
description. That is the scene's own location — where it
happens — as distinct from where each character is recorded as being, which is
what the per-character readout underneath shows. The two can disagree, and
seeing both is how you notice.

**Fields at this scene** lists your [custom fields](#custom-fields) that
change over time, as they hold here, for the people and items in the scene
and the place it is set, and anything this scene says of anyone else. What
the scene itself says is marked **changes here**.

**The brief walks the book on its own.** Its header carries **previous** and
**next moment** buttons, and every scene it lists is clickable, so you can read
straight through a run of scenes — across chapter boundaries — without closing
the panel and reopening it at each step. The buttons go quiet at the two ends of
the book. When a
world calendar and a character's birth date are both set, each present character
also shows their **age** at that point in the story.

Each character present also carries a badge for the factions they belong to. A
separate **Factions in scene** section groups the scene's own cast — on stage,
on the phone, and its point of view, and only the living — into sides and names
each side's members — and it appears only when that grouping says something the
badges do not: when two or more factions are present, or when one faction covers
only some of the people in the scene. With a single faction that everyone
present belongs to there is nothing left to group, so the section stays away
rather than naming the same alliance a second time.

**Knowledge in the room** lists, for each fact, who in this scene knows it by
now — the scene's own cast and point-of-view character, and only the living.
Somebody who learned it elsewhere, or has died, is not in the room to know it.

The brief also collects active relationships, item placements, and relevant lore.
Lore linked to a present character appears automatically; a page revealed at the
active scene is marked **NEW** and links directly to its editor.

![Writer's Brief](images/17-writers-brief.png)

If the cursor is on **All chapters**, the brief has no moment to describe — so
instead of waiting for one it lists every scene in the world, grouped by chapter
in reading order. Click one and the brief fills in around it; the bottom bar's
cursor moves with it, because they are the same cursor. In a world with no
scenes at all there is nothing to list, and the panel offers **Open Manuscript**
instead.

![The brief's scene picker](images/57-brief-scene-picker.png)

It's designed to sit open beside your manuscript while you draft.

---

## Calendar & character ages

By default Kathala measures story time in **in-world days** — day 0 is the
start of a timeline, and each scene's *travel days* push the clock forward. Turn
those day numbers into real dates by giving your world a **calendar** in World
settings.

Click **Enable calendar** to start from a standard 12-month, 365-day year, then
tailor it. The same button is on the **Calendar** screen itself when the world
has no calendar yet, so the first visit there can start one rather than sending
you off to find the setting.

**If your world's year isn't Earth's**, the buttons beside it start you from a
different shape instead — *Four seasons* of 91 days, or *Twelve months of
thirty* with five festival days outside them. They set the day counts, which is
the tedious part; the names are yours to change afterwards. They're offered only
before your world has a calendar, so applying one can't overwrite months you've
already written.

![Starting a calendar](images/63-calendar-presets.png)

- **Start year** — the year that in-world day 0 falls in.
- **Year suffix** — a label shown after the year, e.g. *AC* or *TA*. A calendar
  with eras, below, says each era's label instead, and the suffix goes away
  until the eras do.
- **Months** — folded away until you press **Months**, since a dozen rows of
  boxes is a lot of settings page to scroll past when you only came to check
  the year. Open it to rename them, set each month's length in days, and add or
  remove months; a fantasy calendar can have any number of months of any
  length. The top right of the editor tells you how long the year is — and a
  leap year, once there is a rule — and how many months make it, without opening
  anything; the line beside **Months** counts its entries. On a phone each month's name has
  a line of its own, with its length and buttons below it.

- **Days outside the months** — tick *outside the months* on an entry and it
  stops being a month: a one-day entry reads as its bare name, so the Shire
  Reckoning's *Midyear's Day* is a date on its own rather than "1 Midyear's
  Day". Use the **+** on any row to put one in the middle of the year, where
  intercalary days usually fall, rather than only at the end. A longer run keeps
  its numbering, which is what *2 Lithe* means.

- **Week** — the names of the week's days, as many as your world has, and
  which of them the story's first day falls on. *Enable calendar* gives Earth's,
  Monday to Sunday, set from the start year — 1 January 2025 was a Wednesday —
  and kept in step with it when you change the year. **Add a week** gives one
  to a calendar that has none, and **Remove the week** takes it away. Days
  outside the months are outside the week too, and do not move it along. With a
  week, the Calendar's columns are its days, and the date picker names the
  weekday.

- **Eras** — how stretches of years are numbered and named, for a book whose
  years do not simply count up. **BC and AD** gives Earth's: BC counting down to
  1, AD up from 1, and no year 0 between them. **Add an era** gives one of your
  own: the first era can **count down to the next era** — *19 BBY*, then
  *18 BBY* a year later, then *0 ABY* — and each era after it **begins after** a
  year of the one before and counts up again from a number you choose, so the
  Third Age can begin after 3441 of the Second and call its first year 1. The
  first era added takes the suffix as its label and keeps every year's number.

  An era is only how a year is *said*. Adding one, renaming it or moving where
  it begins changes no date: a scene on day 400 is on day 400 still, in the
  same place on the Calendar. The **Start year**, the date picker's year and
  the Calendar's headings all say the year in its era, with the era beside the
  number to pick from, and the line under the eras says where the story
  begins — *The story begins in 19 BBY*.

  ![A calendar's eras: BBY counting down to the turning point, ABY counting up from 0, and the start year said in its era](images/99-eras.png)

- **Leap years** — which years gain days, and where. *Enable calendar* gives
  Earth's: February gains a day every fourth year, except every hundredth,
  unless every four-hundredth — so 2000 was a leap year and 2100 will not be,
  29 February 2028 is a date, and the week stays true across it. For a year of
  your own, **Add a leap rule** and say which entry gains how many days, and
  how often: *every* so many years, *except every* so many, *unless every* so
  many. The entry may be a day outside the months that has no days at all in
  other years — the Shire's Overlithe, after Midyear's Day, with *0* days and
  one in a leap year — and like the other days outside the months it is
  outside the week. A *0* typed on a day outside the months is kept, whether the
  rule is added before or after; until the rule adds to it, it counts as a day,
  and says so under it. Years are counted as the calendar counts them inside, so
  with [BC and AD](#calendar--character-ages) 1 BC is year 0, and a leap year.

  **A calendar has leap years only when you give it them.** One made before
  this existed, or from a shape other than Earth's, keeps every year the same
  length, because its dates were worked out that way: when the rule was added,
  20 of the 31 books in the reading library with an Earth year had scenes after
  at least one 29 February, and a rule added under them would move each of those dates. So
  adding, changing or removing a rule moves every date after the first leap
  day by a day for each one before it, as the editor says beside the rule; the
  scenes stay where they are in the story. An Earth calendar without the rule offers
  **Earth's leap years** to add it.

  ![Leap years in the calendar editor: February gains a day every fourth year, except every hundredth, unless every four-hundredth](images/100-leap-years.png)

**Every change to the calendar can be undone,** a month renamed or removed, the
week, the leap rule, the eras: **Undo** in the top bar takes back the last, and a
name typed a letter at a time is one step. **Disable calendar**, at the foot of
the section, asks first and names what goes — *12 months, a week of 7 days, a
leap rule and 2 eras* — since every date in the book becomes a day number with
it; Undo brings it back whole.

![Disable the calendar? The confirm says what goes and that Undo brings it back](images/153-calendar-disable.png)

![The calendar editor in World settings: the start year and suffix, the year's length at the top right, and the months opened](images/30-calendar.png)

With a calendar set, in-world dates appear wherever the day clock is shown: the
active scene's date in the Writer's Brief, and the chip on each scene card in a
chapter, which reads *5 Thawmonth, 998 AC* instead of *Day 4* — including Day 0,
dates before the story's start, and any flashback with a pinned date. Without a
calendar that chip stays a day count, and hovering it says what it counts
from — days before or after the story's start.

**Character ages.** Give a character an optional **birth date** behind **Edit** on
the Overview tab of their profile (the month/day/year pickers use your calendar's months).
Kathala then computes and shows the character's **age** at the scene under the
time cursor in the Writer's Brief — counting birthdays passed, so it stays
correct even with irregular month lengths. A character born after the current
moment simply shows no age.

The calendar and every birth date travel with the world through **export /
import**, so shared or backed-up worlds keep their dates intact.

### Calendar view

Once a calendar is set, the **Calendar** view (in the nav) lays your scenes onto
month grids by their in-world date, so you can see the shape of your story in
time. Each month that your story touches gets a grid; scenes appear as chips on
their day, in the order the book tells them, and flashbacks are marked with a
small clock icon.

![Calendar view](images/35-calendar-view.png)

A day outside the months gets a row of its own, one cell wide, headed by its
name and carrying no day number — because the name *is* the date.

With a [week](#calendar--character-ages) on the calendar, each month's columns
are headed by its days, and the 1st sits under its own weekday — so 1 October
2025 is under Wednesday, after two empty days. A calendar with no week lays each
month out in rows of seven, starting in the first column.

![October 2025 on the Calendar: the columns headed Monday to Sunday, the 1st under Wednesday](images/95-weekdays.png)

- **Click** a scene chip to jump to it in the timeline.
- **Drag** a chip to another day to **pin** its in-world date — this sets the
  scene's explicit in-world time. What that does to the scenes after it is the
  book's choice, in [World settings](#world-settings--export) under **A scene
  pinned to a date**:
  - **Sets the clock** — the scenes after it count on from its date: pin a
    scene to 1 November, and the next one, two days later, is on 3 November.
    New books start this way.
  - **Keeps its own date** — only that scene moves; the scenes after it count
    on from where the clock was before it. Books written before the choice
    existed keep this, so their dates do not move under them.

  A **flashback**'s pin is only the flashback's own date either way.

  A scene can be pinned from its own panel too, under **More about this
  scene**: with a calendar, the pin is a date — **Pin to a date** starts from
  the date the scene is on now, so moving it a day or two is a change of one
  number, and **Clear** takes the pin off. The day and the year are written when
  you leave them — **Enter**, **Tab** or a click elsewhere — so a year can be
  cleared and typed afresh without the scenes after it passing through every
  year on the way; **Escape** puts back what was there. The line under the pin
  says what it does in this book: count the scenes after it on from its date, or
  keep its own date only. A pin that carries a time of day keeps
  it when its date changes. Without a calendar the pin is a day number, as the
  clock counts.

  ![A scene pinned to 16 October 2025, a Thursday, from its panel](images/97-pinned-date.png)

  Or from its header, while writing: `When: 16 October, 2025` on the
  [header's](#the-scene-header) `When:` line pins it the same way, and
  `When: +3 days` sets the days since the scene before.

**Where the clock starts.** A book's first scene is on the calendar's first day
unless you say otherwise: set **When the story begins** in
[World settings](#world-settings--export), or — where pins set the clock — pin
the first scene to its date.

**Scenes with no timing set are marked.** A scene that says nothing about how
much time has passed doesn't move the clock, so it sits on the same day as the
scene before it — which is right, but early on it means most of your story
stacks onto the first day of the year. Those chips are drawn with a dashed
amber outline, and a line at the top of the screen counts them: *"3 scenes have
no timing yet."* Set **Elapsed Time** on the scene, or drag its chip onto a day
here, and the mark goes.

A scene is not counted as untimed when it is the **first on its timeline**
(there is no earlier scene for it to follow), when its elapsed time is
deliberately **0** (the same day is an answer), or when it carries a pinned
date. An unpinned **flashback** is always counted, because the day it shows is
the surrounding scene's, not its own.

---

## Continuity Checker

The **Continuity Checker** (the shield icon) scans your whole world for
contradictions and surfaces them grouped by category, with a count of errors,
warnings and observations.

**Errors and warnings are contradictions in your record. Observations are
opinions about craft**, and they are ranked below both, drawn without the
warning triangle, and counted separately — because they are the ones where "yes,
I meant that" is the usual answer. A subplot that goes quiet, a character who
leaves a faction with nobody replacing them, a narrator telling a scene they are
not in: all of these are ordinary things a novel does. They are still reported, because
on your book one of them may be exactly what you wanted to know — but they never
sit above *"this object is in two places at once"*.

**And where an observation has an answer, the app takes the answer rather than a
dismissal.** Say where a subplot resolves, or that a character leaves a faction
for good, and the finding goes because it has been *answered* — the same way
ticking **"They came back in this scene"** settles a revival. What you record is
a fact about your book, so the map, the cadence strips and the faction views know
it too; a "hide this" button would tell them nothing. Each of these answers only
what it answers: a resolved subplot that still goes quiet for ten chapters in the
middle is still reported for that.

Typical catches:

- A character who is **alive again after dying** in an earlier chapter of the
  same era — reported once, where they come back, not on every scene
  afterwards (a death in this book stays in its era, so a prequel timeline set
  years earlier is not flagged; one at the end of the book before is read into
  every era, as above). If they were revived, say so: with the time cursor
  on the scene where it happens, set their status to Alive on the **Current
  State** tab and tick **"They came back in this scene"**. The finding goes,
  and the revival is recorded in the world rather than dismissed.
- A character who **leaves a faction with nothing following it**. Often that is
  the point — they walk away from the family and join nobody — so the finding
  offers *"X leaves for good"*, which records it on the membership. You can also
  tick **"They leave for good"** on the membership itself, under **Factions** on
  the character. Someone who *dies* as they leave is never reported here: the
  dead join nothing, and the checker knows it.
- A **dead character** appearing in a later scene (with a one-click "mark as
  flashback" if intentional). The scene where you *record* the death is not one
  of these — that scene is where they die, so they are alive walking into it.
  Nor is a relationship of theirs ended after they die: that is something you
  record of them, not something they do.
- A character who **appears before their first snapshot**, or is at a
  **destroyed location** after it fell — the scene it falls in is not one of
  these, since they are there when it does; nor is a record that only carries
  somebody's last place on through a scene they are not in, such as the one an
  item handed on leaves the person who had it. The first of those offers **Record initial state
  here** — one click writes the missing starting state (alive, nowhere in
  particular, carrying nothing) at the scene they first appear in, and the
  finding clears. You can then edit that record like any other.
- A character who **can't reach a location in time** — when a move covers more
  map distance than their travel mode can cross in the in-world days available
  (using the map scale, the mode's speed, and any road/river/trail along the
  way). The finding offers a one-click **"Allow N more days"** that lengthens the
  scene so the journey becomes possible.
- A character who **travels through a destroyed or abandoned region**.
- A character who **joins a faction before they appear** — the membership
  starts at a scene earlier than their own first one, which is usually a start
  event picked from the wrong end of the timeline. A starting state written
  before they walk on is not this: your first appearance is the earlier of the
  two.
- A character who belongs to **two hostile factions at the same time** —
  memberships carry a start and an end, so "at the same time" is an overlap and
  not a guess. Reported once per pair of sides rather than once per scene. A
  double agent is a real thing, so it is a warning.
- An **object in two places at once** — in two people's hands in one scene, or
  placed somewhere its holder is not. Recording an item both in a hand and at
  the place that hand is standing in is not a contradiction and is not reported:
  the sword is at the inn, in her belt. A thing there is more than one of —
  lembas, a cloak every member of the company has — is marked as a *kind of
  thing* on the item, and then several people carrying one is what it means.
- An **item carried by a character who is dead**. The scene where the death is
  recorded is not one of these — dying with your sword in your hand is not a
  continuity error.
- **Names in the prose that the scene's cast does not account for** — one
  observation per scene, listing them, and only for names that appear more than
  once, since a name mentioned in passing is usually a letter or a memory. It
  offers **Record as mentioned**, which says only what the check observed: the
  name is in the text. That clears the finding without claiming the character is
  in the room, and there is a **Record every name as mentioned** button to clear
  a drafting session's worth at once. If they really are in the scene, add them to the **cast** on the
  scene card instead; that is the larger claim — the Character States panel
  will ask you what state they are in, and once it is recorded the map and the
  Brief show them.
- A character who **learns something while the record places them somewhere
  else**. Not simply learning it off-stage — news travels, and a letter arriving
  is not a fault. This is the narrower case: the reveal is set at a scene with a
  place, the character is not in that scene, and their own last recorded
  position is somewhere different.
- A scene **marked revised or final with nothing written in it** — the status
  field and the manuscript disagreeing about whether the scene exists. Only in a
  world that has prose somewhere, so a world you are using purely for structure
  is never nagged about drafts it was never going to have.
- A scene with **no point of view**, but only in a book that otherwise names
  one. The check asks what your own habit is — enough scenes with a POV to be a
  pattern, and few enough without to read as omissions — and stays silent
  otherwise, so a book that never uses the field is never nagged about it.
- A scene whose **POV names no character** — the point-of-view field is still
  pointing at somebody who has since been deleted. It offers **Clear the POV**,
  and because this is usually one deleted character repeated across many scenes,
  the group carries **Clear every unknown POV** as well. Nothing is discarded:
  the field already referred to a record that is not there.
- A character **in a scene set somewhere they are not**. The scene carries a
  place and every character carries theirs, and when the two disagree the
  finding offers **Move to <place>** — one click records them at the place the
  scene already names. It stays quiet in the two cases where a disagreement is
  not one: a journey recorded at that scene means they walked in, and a
  character with no location recorded yet is not disagreeing with anything.
- A character **back on a day somewhere else**: the telling leaves someone's day
  for another of their days, then comes back to that day with them somewhere
  other than where it left them, as when two strands of a braided book each say
  where a person was. It names both places and both scenes. Moving through a day,
  from one place to the next, is travel and is not reported. It is the red ring
  in [Story time](#story-time), which shows the rest.
- A character **in a scene dated before they were born** — for worlds that set
  both a [calendar](#calendar--character-ages) and a birth date. Undated
  flashbacks are left alone, since their day is borrowed from the scene beside
  them; a flashback that states its own in-world time is checked like any scene.
- A **relationship with a state recorded after it ended**, the counterpart to
  the one that starts too early. Only the last ending counts — relationships
  break and mend, and a writer who records the mend has said what happened.
- A **fact the reader never learns** — recorded knowledge that no point-of-view
  scene ever carries and that has no explicit reader reveal set, so it shapes
  nothing a reader can feel. Withholding on purpose is ordinary in a mystery, so
  it is a warning; set a reader reveal to say the withholding is deliberate.
- A **possible early reveal**: one of a fact's
  [words that give it away](#knowledge) in a scene before the one where the
  reader learns it. A fact with a reader reveal and nothing to look for is
  listed too, as one the check **can't look for**, so a clean list is not read
  as a book that gives nothing away. In a book braided from eras, a fact belongs
  to the era of the scene the reader learns it in, and a match in an earlier
  chapter of another era says so: *A later era gives it away*, or *An earlier
  era*, with both timelines named — a chapter set three centuries on, saying
  what one of the first era's chapters was to reveal. Eras that overlap in time
  count as one, as they do for a person's state.

  ![The checker naming a later era that gives a fact away](images/107-era-leaks.png)

- A **destroyed item whole again**. Set its condition to **repaired** on the
  scene where it was mended and the finding goes — the same bargain as a
  revival. Ordinary repair is not reported at all: *damaged → intact* and
  *lost → found* are not returns from a terminal state.
- A **destroyed item still in a scene or still carried** after the scene it was
  destroyed in — which says the chapter it went in. The scene it is destroyed in
  is not one of these: it is there, and in somebody's hands, until it goes.
  Still carried is one row for each person carrying it, at the first scene
  they still have it, with the later scenes counted — *"…still carried by Lucia
  in Ch. 5 and in 13 later scenes"* — rather than a row for every scene after.
- An item that is used before it was acquired, an impossible item handoff, a
  relationship or faction membership that starts at an invalid moment, or a POV
  character who should not be available at that scene.

A **Places & time** section holds the two findings that are about the world
rather than about anybody in it:

- A **destroyed place standing again** — the counterpart of a character coming
  back, for locations. Towns do get rebuilt, so set the location's status to
  **rebuilt** on the scene where it happens and the finding goes. It reports the
  first return only; a place that comes back and is razed again has a history,
  not a fault.
- A **chapter with no scenes** — a heading with nothing under it, which the
  manuscript skips, the pacing curve has no point for, and the time cursor steps
  straight past.
- A **scene set before the one in front of it**. A pin can put a scene earlier
  than the scene preceding it (and, where pins set the clock, the scenes after it
  with it). The warning names both scenes, each with its chapter. If the scene
  looks back, **Mark as a flashback** on the warning marks it; otherwise
  correct the date. Its arrow, **Go to scene**, or Enter on it, opens the book
  at that scene, not only its chapter.

  ![The warning, naming both scenes, with Mark as a flashback](images/133-flashback-warning.png)

- A **scene that opens later than its dates allow**. A scene whose first
  sentence says how long it has been — *The next morning*, *Three days later*,
  *A fortnight later*, *A year later* (on your calendar's year) — is compared
  with its date and the date of the scene before it on its timeline: *"A
  fortnight later", but the dates say 3 days*. Only a gap the dates make
  *shorter* is reported. A scene is dated where it begins, and "the next
  morning" counts from where the scene before it ended, which may be days on,
  so a longer gap is not a fault. A scene with [no timing set](#calendar--character-ages)
  is left out, since its date is only the clock standing still; so is a
  flashback.

### Saying a thing came back

**Revived**, **repaired** and **rebuilt** are states you set, not warnings you
dismiss. All three work the same way: record the return on the scene where it
happens and the Continuity Checker has nothing left to report, because you have
said what happened rather than told it to be quiet.

That matters beyond the checker. A suppressed warning is invisible — nothing
anywhere in Kathala says a character was revived. A state is part of the
world: it travels in your export, it shows on the map and in the Writer's Brief,
and it survives edits that would orphan a suppression. Suppression is still
there for the genuinely one-off finding you want to keep and ignore.

A return does not wear off. In the delta model a sword stays **repaired** until
some later scene says otherwise, exactly as **found** already works — a repaired
sword is not a never-broken one.

![Continuity Checker](images/18-continuity.png)

**Within a category, findings are grouped by what went wrong.** A category that
holds more than one kind of fault names each run and counts it — *Alive after
dying 1* above *Dead character in a scene 3* — so one repeated mistake cannot
bury the one that matters. Errors come first whatever their count, which is the
case worth reaching: a single error sitting among fifty warnings used to be
wherever its check happened to run. A category with a single kind in it is listed
plainly, since a heading there would only repeat the category name.

**A run of the same fixable fault can be cleared in one go.** Where two or more
findings share a kind and each offers the same one-click fix, the group carries
a batch button above it — **Record initial state for all N**, for the case where
eight characters walk into one scene and none of them has a starting state yet,
**Move everyone to the scene N**, for an ensemble arriving somewhere together,
or **Clear every unknown POV N**, for a deleted character still named as the
point of view of half a book. Anything you have suppressed is left out, and the
count on the button tells you how many it will touch. Only fixes that mean the
same thing for every row get a batch button: the travel-days fix picks a
different number for each scene, so it stays one at a time.

Each finding links straight to the offending scene so you can fix it in context.
The travel checks rely on a **map scale** (set one on the map) and **travel
modes** with speeds (in Settings, on **Story tools**). How many scenes a
character may go with nothing said about their state before it is flagged is set
there too, under **Continuity**: *Warn when a character's state is not said
for* so many scenes. A scene set where a character's last record already
puts them confirms that record, so somebody the headers keep placing in the
same house is not called stale for it. If a finding is intentional, **suppress** it and add an
optional reason. The checker can show suppressed findings later so you can review
or restore them.

### Audit with AI

The checks above read your records; they cannot read the prose closely enough to
see that a man of 64 could not have been 22 at a festival a century ago. An AI
assistant can, if it is handed the whole book. **Audit with AI**, at the foot of
the checker, gets it ready:

1. **Copy the audit prompt.** It holds every scene's prose in reading order, each
   chapter with its era and its dates on your calendar, when the reader learns
   each fact, and the birth dates you have recorded. It asks for contradictions
   in numbers and time, by the rules run 10's auditors were held to: the book's
   own facts clashing, not a character's guess or rounding. It also asks for
   **early reveals**: a passage that gives the reader an answer before the
   chapter meant to — a fact told before the chapter its reveal is set in, or,
   in a book told in several eras, a later era giving away how an earlier one
   turns out before its own chapters do. However it is told counts: as legend,
   rumour, a song, an inscription, a relic, or what a later character simply
   knows. These are the leaks the spoiler-word check cannot see. Every finding
   quotes the book's exact words: a contradiction both sides of it, an early
   reveal the passage that gives it away. Paste it into whichever assistant you
   trust; Kathala sends nothing anywhere itself.

   **Or run it here, with your own API key.** Choose the **Assistant** —
   Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google) or DeepSeek — enter
   its key, and press **Run the audit**: the prompt goes from your browser to
   that provider's API and nowhere else, it is charged to your key, and the
   reply comes back into step 2 and is checked at once, the same way whichever
   assistant wrote it. Claude runs on Anthropic's most capable model. For the
   others, **List models** asks the provider which of its models can write,
   and you choose one (or type its name); the one you chose is remembered for
   next time. A book can take a few minutes;
   **Stop** gives up. If the key is refused, or the assistant declines, the
   panel says so, and the prompt is still there to copy. While **Run the audit**
   cannot run yet, the line beside it says what it needs — *Needs a key.*, or
   *a model* for an assistant you choose one for — and **Check the quotes** says
   *Needs the reply pasted above.* until there is one.

   **How the key is kept.** Each assistant's key is its own. Without asking,
   it is held only while the audit is open. Asked to keep it:
   - **in the desktop app**, it is encrypted by your system's keychain (the
     macOS Keychain, Windows' own protection, or the Linux secret service)
     before it is written to disk. A system with no keychain to use keeps
     nothing, and says so: paste it each time.
   - **in a browser**, it is kept only until the tab is closed. A browser
     offers a page nothing to lock a key away with, so it is not kept beyond
     that.

   **Forget the key** clears it at once. The key is never in your book, its
   backups or its exports, and goes only to its own provider's API, at an
   address no setting can change. The app also refuses to run any script it did not ship
   with, so a script slipped into it could not read the key. Best of all, give
   it a key made for Kathala alone, with a spend limit set where you made it:
   it can then be revoked on its own, and can never cost more than the limit.
2. **Paste the reply** and press **Check the quotes**. Every quote is looked for
   in the book, whatever the case, quote marks, dashes or italics, and with "…"
   allowed between two exact pieces. A finding with a quote that is not there,
   with no quote, or a contradiction with only one side quoted, is **dropped**
   and listed with the reason. An assistant can invent a sentence as easily as it can find
   one, and an invented one never reaches the checker.

   ![Audit with AI: a reply checked, one finding kept, one dropped](images/109-audit-ai.png)

3. **Show them in the checker.** What is kept appears under *Prose vs. record*,
   marked **From the AI audit**, with each quote beneath it; an early reveal's
   title begins **Early reveal:**. Click a quote to go to its scene. A finding the assistant called trivial is an observation; the
   rest are warnings.

   ![An audit's finding in the checker, each quote linked to its chapter](images/110-audit-finding.png)

**A chapter at a time, as you write.** At the foot of a chapter's panel,
**Audit this chapter with AI** opens the same audit for that chapter against
the book so far: the prompt holds every chapter up to it in reading order, and
asks only about contradictions and early reveals the chapter takes part in. A finding none of
whose quotes is from the chapter is dropped with that reason, however true. A
chapter's audit replaces only what an earlier audit found in that chapter;
findings about the rest of the book stay.

![A chapter's audit against the book so far, with the key to run it here](images/114-chapter-audit.png)

A finding stays only while every quote it rests on is still in the book: rewrite
either side and it goes, because you have answered it. A new audit replaces the
last one's findings. Audit findings are kept on this device only. They are not in
your `.pwk` or `.pwb` backups, since they are a reading of the book rather than
part of it.

---

## World settings & export

A book's settings are five pages, each one group of settings, and a sixth for
the app, opened from **Settings** (the gear at the foot of the sidebar):

| Page | What is on it |
|---|---|
| **This book** | The book's **name**, **description** and **cover image**; its **word target** and **deadline** (for the dashboard's [Writing Progress](#the-world-dashboard) burndown and finish projection); **When the story begins**; its in-world **[calendar](#calendar--character-ages)**; and **Reading mode**. |
| **Story tools** | Your own **[custom fields](#custom-fields)** for characters, places and items; **travel modes** with speeds for map distances; **Continuity**, how many scenes a character may go with nothing said about their state before the checker warns; and **Prose checks**. |
| **Backup & sharing** | **[Cloud Sync](#cloud-sync)** first, then **Share** (Export as HTML), then **Pictures**. |
| **Look** | The book's **theme**. |
| **Repair** | **[Broken records](#repair-broken-records)**: records left behind by a deletion, found and cleaned up. |
| **App settings** | Not this book's but every book's on this device: the **[accounts](#cloud-sync)** you keep books in — Dropbox, OneDrive, a server of your own — the **app theme**, and in the desktop app the spell checker's **languages**. Listed apart, below the book's five, and also reached from **App settings** at the top of the world list. |

Each page says, under its name, what its settings apply to: *Applies to this
book only*, or for App settings *Applies to every book on this device*. In a
book of a series, **Story tools** says its custom fields are the series', shared
by every book in it, and **Backup & sharing** that Cloud Sync keeps the whole
series as one file.

![App settings, opened from the world list](images/172-app-settings.png)

On a laptop the pages are listed down the left of Settings, the one you are on
highlighted, and Settings opens on **This book**. On a phone Settings opens on
the list, each page with a line saying what it holds; pick one to open it, and
**All settings** takes you back.

![World settings on a laptop: the list of pages, and This book open](images/60-settings-pages.png)

A link elsewhere in the app that is about one setting opens its page: the
**Backup** status in the top bar and the dashboard's backup suggestions open
**Backup & sharing**, with Cloud Sync at the top; the Prose pass's settings link
opens **Story tools** at **Prose checks**.

In reading mode Settings has three of the book's pages: **This book**, holding
only **Reading mode** (and, in a later book of a series, whether the earlier
books count as read); **Backup & sharing**, holding only **Pictures**; and
**Look** — and **App settings**. The rest describe a draft, and are a
writer's.

![World settings on a phone: the list of pages](images/64-settings-phone-list.png)

The book's **name** and **description** are edited by clicking what they say:
the row is the control, and an empty description reads *Describe your world…*
rather than announcing that there isn't one.

**The sections of This book and Story tools fold**, since on a phone those two
pages are the longest. Click a section's heading to close it and click again to
open it. Sections start open, and what you fold away is remembered on this
device; a link to a section you've closed opens it on the way. The other pages
are short, and their sections don't fold.

**When the story begins** says the day the story's clock starts. With a
[calendar](#calendar--character-ages) it is a date on it — day, month and year — and without
one a day number. By default the clock starts on the calendar's first day,
which is rarely the day a book opens: a story that begins on 1 November 2011
says so here, and every scene's date follows.

Under it, **A scene pinned to a date** says what a pin does to the scenes after
it: **Sets the clock** (they count on from its date) or **Keeps its own date**
(they count on from where the clock was before it). It is per book, because
changing it moves the dates of every scene after a pinned one: a new book starts
with **Sets the clock**, and a book written before the choice existed — or
imported from then — keeps **Keeps its own date**, and so the dates it had. A
flashback's pin is only its own date either way.

![When the story begins: a one-timeline book that opens on 1 November 2011, and what a pinned date does](images/91-story-begins.png)

With more than one timeline the section is called **Timelines** and gives each
timeline its own start. By default every timeline starts on the same day —
right for parallel storylines, but a frame narrative's past or an earlier era
belongs at a different point on the world clock. Starting the "present"
timeline thirty years after the past makes chronological merges (the
All-timelines view and the bottom bar) and the calendar place both eras where
they actually fall. A scene's pinned in-world day stays relative to its own
timeline's clock.

**Theme** is two settings on two pages, because there are two things to
decide. The **app theme**, in **App settings**, is the one Kathala itself wears
— on the world list, and in every book that has not asked for something else.
On a book's **Look** page, the seventeen cards set *this* book's theme, and the
first of them, **Inherit app theme**, hands the decision back to the app theme;
the line above them links to App settings. So a Gothic novel can be Horror and a space
opera Sci-Fi while everything else stays with whatever you chose for the app.
The seventeen are Dark Slate, Fantasy, Sci-Fi, Cyberpunk, Dystopian, Horror,
Gothic, Mystery, Mythic, Adventure, Historical, Western, Action, Noir, Romance,
Cosy and Paper; each changes
colours, fonts, textures and the timeline bar's pulse together. **Gothic** is
candle and cold stone where Horror is blood and bone; **Mystery** is gaslight,
fog and foolscap where Noir is a monochrome 1940s; **Mythic** is bronze, marble
and the wine-dark sea; **Adventure** is charts, brass and canvas, for the
sea-stories and swashbucklers that do not want Western's dust; **Dystopian** is
ash, concrete and rust, which is neither Cyberpunk's neon nor Sci-Fi's clean
telemetry; **Historical** is ink, parchment and candle, for the period novel
that is not an adventure; and **Cosy** is moss, cream and a lamp in the window
— the one theme here that is not moody, and the only one with rounded corners.

**If you would rather write on a light desk, pick Paper.** It is the one light
theme: cream, ink and daylight, with the pacing curve, the status pills, your
cast, the dashboard's warnings and a delete's red darkened to read on a pale
page rather than a dark one. So is every coloured word across the app: the
Continuity Checker's warnings, a sync state that needs you, the factions'
counts and the goals' kinds all take a darker shade of their colour on
Paper. The relationship graph's canvas, its lines and its
zoom buttons take the theme as everything else does. Set it as the app
theme and everything wears it, or set it on a single world and leave the rest as
they are. The other sixteen are dark by design — Paper is a light *theme*, not a
switch that turns the other sixteen inside out, and Kathala does not follow
your system's light/dark setting on its own.

![The Continuity Checker on Paper: each warning's title in a dark amber on its pale amber card](images/160-paper-checker.png)

Each theme also has a **tempo**: the dot marking your place on the timeline bar
pulses at a speed that suits it — Action races, Noir barely stirs, Cosy is
unhurried. If your system asks for reduced motion, it stops in every theme. Themes colour the space around your
cards and panels but never draw over it: what sits behind the app is soft
gradient, and nothing is ruled across the screen.

A theme reaches further than the frame. The **pacing curve**, the **scene
status** pills and your **cast colours** are all drawn from it, so Noir's
tension ramp is muted greys rather than a rainbow and Cosy's runs moss to
honey; the status pills read as a progression from Idea to Final rather than
five unrelated colours. Characters keep a colour of their own — the hue still
comes from the character, so nobody changes identity when you change theme, and
no theme is allowed to wash the cast into one shade. Most themes also set the
face your **manuscript** is written in: Noir gives you a typewriter, Historical
a book face. Themes whose lettering is a screen sans leave your prose in a
serif, because prose set in a UI font is a worse read whatever the mood.

The **cover image** appears on the world's card in the selector and in the
dashboard header, and at the front of a Word, EPUB or HTML export. A cover in a
format those files cannot carry — a WebP, as every Library book's is — goes in
as a JPEG. **Upload** an image file or **link** one by URL (the link
icon), and **Remove** it at any time — the same as portraits elsewhere in the
app. Click the cover to
[open it full size](#viewing-pictures-full-size).

![World settings](images/15-settings.png)

**Share** — exporting the world:

- **Export as HTML** — a read-only, shareable snapshot of the world that anyone
  can open in a browser.
- From the world card menu, export the full world as a **`.pwk`** file (data),
  optionally split with a **`.pwb`** images file. These are the files you import
  back on the world selector — the app's portable, offline save format.

### Repair: broken records

Deleting a parent record can occasionally leave an old snapshot, membership, or
sub-map reference behind—especially after importing older files. On Settings'
**Repair** page, **Look for broken records** reports those unreachable records by
table, and **Clean up** removes only the records whose parent no longer exists.
(It was called DB Health, and the button *Scan for orphans*.)

### Cloud Sync

Choose a **sync folder** to keep the world in a `.pwk` file in any local
folder—including one managed by Google Drive, OneDrive, Dropbox, or another
file-sync service. Once a folder is chosen, Kathala saves to it on its own, half
a minute after you stop. **Save** writes the world now; **Load** shows you what
the folder's copy holds before anything is applied.

**Taking the newer copy on its own.** When you open the world, or come back to
Kathala — switching back to its tab or window, unlocking your phone, coming back
online — it looks at the folder. If another device has saved a newer copy and
you have changed nothing here since the two last matched, Kathala takes it
without asking, and the panel and top bar say **Up to date**. It also looks
every 20 seconds while Kathala stays open and on screen, so a device left on a
page — the Manuscript on a second monitor, a phone open beside you — catches up
without your leaving it; that look only takes a newer copy, and leaves your own
changes to the save half a minute after you stop. It does not do
this while you are typing: with the cursor in a field, or a scene's prose not
yet saved, it waits and looks again shortly after. Like **Load**, taking the
newer copy starts **Undo** afresh. If you *have* changed something here too,
nothing is taken on its own: your work goes to a conflict copy (below) and
**Load** lets you combine the two.

**Pictures are kept beside the file, once.** Maps, portraits and other pictures
you uploaded go in a `blobs` folder next to the `.pwk`, one file each, named
by a fingerprint of the picture (its SHA-256); the `.pwk` lists them. A picture
is written there the first time it is saved and never again, so fixing a typo
writes the `.pwk` and nothing else, and a file-sync service only has the text
to send. Two worlds in one folder that use the same picture share its file.
Pictures linked from the web are kept as links, as always.

The folder's `.pwk` is therefore not a whole copy on its own: to move a world by
hand, or keep a copy somewhere else, use **Export a .pwk copy…** (below), which
holds everything in one file. An older version of Kathala cannot open the
folder's file, and says so rather than opening it without its pictures, so
update Kathala on every machine that shares the folder. If **Load** finds the
`.pwk` has arrived before some of its pictures — a file-sync service still at
work — it loads nothing and says how many have not arrived yet; try again once
the folder has finished syncing.

This depends on one browser feature, the folder picker, and not every browser
has it. Chrome, Edge, Opera, Vivaldi and the desktop app do; Firefox and Safari
do not, **Brave blocks it deliberately and offers no way to switch it back on**,
and no browser on a phone or tablet has it. Being Chromium-based is not enough
on its own. Where it is missing, the panel says so and offers a **.pwk export**
instead — that works everywhere, and it holds everything the folder would, its
pictures inside the one file. You just choose where it goes each time rather
than Kathala keeping it up to date for you.

**Accounts are connected in App settings.** Dropbox, OneDrive and a server of
your own are connected once on a device, for every book on it, so they are
connected and signed out of under **Accounts on this device** in
[App settings](#world-settings--export). A book's Cloud Sync offers each
connected one for keeping that book, and names the ones not connected yet with a
link to App settings. Each account says how many books on this device it keeps,
and signing out of one that keeps any says first that it pauses their backup.

![Accounts on this device, in App settings: Dropbox keeping one book, and a server not set up](images/173-app-accounts.png)

**Keeping a world in Dropbox.** Where this copy of Kathala is set up for it,
Dropbox is the way to keep a world up to date on a phone or tablet, where no
browser has the folder picker. **Connect Dropbox**, in App settings, takes you
to Dropbox to allow it and brings you back; Kathala can reach only its own
folder there, `Apps/Kathala`, and stays connected until you sign out. If you
decline at Dropbox, or the sign-in fails, App settings says so when you come
back. **Keep in Dropbox**, in a book's Cloud Sync, then keeps the world in that folder, read
first just as a chosen folder is — if Dropbox already holds another world under
this name, you are offered to save beside it — and from then on everything below
works the same: saving on its own, taking the newer copy when you come back to
the app, conflict copies, **Load**. Pictures are kept once in
`Apps/Kathala/blobs`.

On another device, connect the same Dropbox and use **Open from Dropbox** on the
world list to bring the world in, pictures and all; it is kept in Dropbox from
then on. On a computer, the Dropbox app shows the same files in
`~/Dropbox/Apps/Kathala`, so choosing that folder as a sync folder keeps a world
there too, and the phone and the computer share it. **Disconnect** stops keeping
this world in Dropbox. **Sign out of Dropbox**, in App settings, forgets the
account on this device and tells Dropbox to stop honouring its sign-in. Neither
deletes anything in Dropbox. If the connection is lost — signed out of, or
revoked in Dropbox — the top bar's backup chip and the panel say **Backup
paused**, and the book's panel offers **Connect Dropbox** again, right there;
once you are connected, saving carries on where it stopped. Dropbox is not offered in the desktop app, which keeps a folder instead.

![Cloud Sync keeping a world in Dropbox](images/169-sync-dropbox.png)

**Keeping a world in OneDrive.** Where this copy of Kathala is set up for it,
**OneDrive**, for a **personal Microsoft account**, works the same way:
**Connect OneDrive**, in App settings, takes you to Microsoft to allow it and
brings you back; Kathala can reach only its own folder there, `Apps/Kathala`;
**Keep in OneDrive**, in a book's Cloud Sync, keeps the world in it; **Sign out
of OneDrive**, in App settings, forgets the account on this device; and **Open from OneDrive** on the world list brings a world kept
there onto another device. On a computer, the OneDrive app shows the same files
in `OneDrive/Apps/Kathala`.

The difference is how long it stays connected. Microsoft keeps an app that runs
in a browser connected for **about a day** after you sign in, and no longer —
App settings says so beside **Connect OneDrive**, and a book's **Keep in
OneDrive** says it again. After that, the backup chip and the panel say **Backup
paused**, and the book's **Connect OneDrive** signs you in again; nothing you
wrote meanwhile is lost, and saving carries on where it stopped. So OneDrive
suits writing you keep up to date while you work; for a world that backs itself
up for weeks without you, Dropbox or a folder is better.

Before keeping a world there — with **Keep in OneDrive** or **Open from
OneDrive** — Kathala checks that OneDrive refuses to write over a newer copy of a
file, the guard that keeps one device from writing over another's work, which
Microsoft does not promise for every kind of upload; it says so, and keeps
nothing there, if it does not. It leaves a small file, `.kathala-check`, in the
folder. Work and school accounts are not offered: the folder Kathala keeps to is
for personal accounts only.

A world is kept in the OneDrive of the account that kept it. If someone else
signs in to OneDrive on the same device, that world says **Backup paused** — kept
in the first account's OneDrive, not the one connected — and nothing is read
from or written to the other account's; sign out of it in App settings and
connect the first account to carry on. A pause after you signed out yourself says that, rather than
Microsoft's day.

![Cloud Sync keeping a world in OneDrive](images/171-sync-onedrive.png)

**Keeping a world on a server of your own (WebDAV).** In a browser — not the
desktop app, which keeps a folder, a mounted server among them — App settings
also offers **Your own server (WebDAV)**. It is for a server you run, or one whose
owner lets Kathala's address in: a web page can only talk to a server that
allows it (CORS), and most hosted services do not — of ten measured, only one
did, and a Nextcloud does only with the WebAppPassword app. So try it first.

**Set up a server…**, in App settings, asks for the folder's address (it starts with `https://`;
Kathala reaches a server over nothing else), a username and an **app password**.
Kathala keeps the password on this device so it can save on its own, so make an
app password for it on your server, one you can revoke there without changing
your own. **Test connection** checks what Kathala needs, and says which it does
not get: that the server lets this page in, takes the password, lets this user
write to the folder, and keeps to a file's version when writing and reading —
the guards that stop one device writing over, or reading past, another's copy.
It leaves a small file, `.kathala-check`, in the folder. **Connect** tests and
then keeps the server; **Keep on this server**, in a book's Cloud Sync, keeps the
world there, read first as a chosen folder is, and from then on everything below
works the same. **Change server…** and **Forget server**, in App settings, change
or forget the address and password on this device; nothing on the server is
deleted.

Kathala keeps one server set up at a time; connecting to another pauses the
worlds kept on the first, and the form says so. When a world is paused, the
chip and the panel say **Backup paused** and why: the server stopped taking the
password — changed, or revoked — and **Enter the password again** opens the form
with the rest filled in; the world is kept on another server than the one set up
here, and **Connect to this world's server** opens it for that one; or the
server takes the password but does not let this user write to the folder, which
is put right in the folder's sharing on the server, not here. On a device with
no world, **Open from a WebDAV server** does the same: it asks for a refused
password again, and offers **Change server…** and **Forget server**.

For the server's owner, the browser needs these on the folder's address,
answered to an `OPTIONS` request without asking for a password:

| Header | Value |
|---|---|
| `Access-Control-Allow-Origin` | Kathala's address, e.g. `https://kathala.netlify.app` (or `*`) |
| `Access-Control-Allow-Methods` | `GET, PUT, PROPFIND, MKCOL, OPTIONS` |
| `Access-Control-Allow-Headers` | `Authorization, Depth, Content-Type, If-Match, If-None-Match` |

List `Authorization` by name: the standard does not let
`Access-Control-Allow-Headers: *` cover it, and a browser that keeps to the
standard then refuses the password.

![Setting up a WebDAV server in Cloud Sync](images/170-sync-webdav.png)

**Choosing a folder reads it first.** Setting up a second machine usually means
choosing the folder the first one already saves to, so Kathala looks before it
writes anything:

- **No copy there:** the panel says **Not saved yet**, and the first save writes it.
- **This world's copy, the same as here:** **Up to date**.
- **This world's copy, different from this one:** **Newer copy in folder**, with
  **Save over** in place of Save. Nothing is written over it until you **Load**
  it or save over it; anything you write here meanwhile goes to a conflict copy
  beside it (below).
- **A file of the same name holding another world**, or one Kathala cannot read:
  nothing is chosen yet. The panel says what is there and offers to **save
  beside it** under another name, `My_World (2).pwk`.

![A folder holding another world's file of this name: nothing is written over it](images/155-sync-beside.png)

**Load** opens the folder's copy against this device's: how many characters,
scenes, chapters, places and items it adds or changes. Its two choices:

- **Smart merge** combines the two copies field by field, which is useful when
  the same world was edited on two devices. Lists are combined rather than
  replaced: if you added one character to a scene's cast and someone else added
  another, the scene ends up with both. Tags, aliases, inventories and plot
  threads work the same way, and the order you each had is kept.

  Reordering survives too. Moving a card writes only that card's position, so
  two people rearranging different scenes both get their way, and both devices
  end up with the same sequence.

  Once this device has saved to the folder, or loaded from it, Kathala keeps a
  copy of the world as the two last matched, and compares each value with it.
  So whatever only one copy changed since is taken as that copy has it, value
  by value: a character's name changed on your phone and her description
  rewritten on your laptop both arrive, whatever you choose below, and no
  device's clock decides it. Only a single value — a name, a description, a
  status — that **both** copies changed, differently, is listed, under
  **Changed in both copies**, with the two versions side by side, and you
  choose which wins: **Most recent**, **Keep mine**, or **Use theirs**. The line
  under **Smart merge** says which your choice takes. Where this device has
  never saved to the folder or loaded from it, it cannot tell who changed what,
  and the list is headed **Different in the two copies** instead. The world's
  own settings — its name, description, calendar and targets — are merged the
  same way.

  Anything you deleted stays deleted — deletions travel with the file rather
  than reappearing because the other copy still had them. If you deleted
  something on one device and then edited it on the other, the edit wins and the
  record is kept. Where the merge kept anything of this device's that the folder
  lacked, it is saved to the folder next.
- **Replace this device's copy…** takes the folder's copy whole. It asks first,
  saying how many chapters and scenes go, and since Undo cannot take it back, it
  writes this device's copy to the folder beside the other first —
  `My_World (this device before loading 2026-11-30 1412).pwk` — so you can
  import that file to return to it. That copy, like a conflict copy, is a whole
  file with its pictures inside it, so **Import World** brings it back as it was.

The preview scrolls if it is long; **Cancel** and Escape leave without changing
anything.

![The Load preview: three descriptions changed on both devices](images/154-sync-load-preview.png)

![Replacing this device's copy asks first, and keeps it in the folder](images/156-sync-replace.png)

- **Change folder** moves the binding, reading the new folder first as above.
  **Disconnect** removes the binding without deleting the file already stored in
  that folder, and its confirm button says **Disconnect**.
- **Export a .pwk copy…** takes a copy by hand, on any browser, whether or not a
  folder is bound. It is the whole world in one file, pictures included, and
  unlike *Export as HTML* it can be imported again. A bound folder is still the
  better answer because it keeps itself current; this is the one that always
  works. Where the browser can, it asks where to save the copy; in a browser
  driven by a script or a test, which has nobody to answer, it downloads the
  copy instead.
  Where the book has [drafts](#drafts-of-the-book), **Include the book's
  drafts** above it carries them too. It starts off: a copy is often for a
  reader, who need not see the book's earlier drafts. Where it has
  [research](#research) files, **Include research files** says how much they
  come to. This is the one place to leave them out: the world card's exports,
  and the sync folder, always carry them.

The panel shows where the folder stands relative to this device, in the same
words as the top bar:

| Panel | Top bar | Meaning |
| --- | --- | --- |
| **Not saved yet** | *Not saved yet* | Nothing of this world's is in the folder yet; the first save writes it. |
| **Up to date** | *Backed up* and when | The folder holds the same version as this device. |
| **Unsaved changes** | *Saving — last* and when | You have edits the folder hasn't received yet; auto-save sends them. |
| **Newer copy in folder** | *Newer copy in folder* | Another device saved to this folder. Taken on its own, with nothing changed here, when you come back to Kathala or within 20 seconds while it is open on screen; **Load** to take it now. |
| **Saved to a conflict copy** | *Conflict copy saved* | You edited here *and* another device saved — see below. |
| **Backup paused** | *Backup paused* | The browser no longer lets Kathala at the folder — see below. |

The status **next to the world name in the top bar** lets you tell at a glance
whether your work is reaching the folder without opening Settings, and the panel
and the top bar change together: a save, a load or a disconnect shows in both at
once, and another device saving to the folder shows in both within twenty
seconds, the panel included while it is open. The top bar carries the time of the
last successful write — *Backed up 4m ago*, *Saving — last 1m ago* — because
"saved" on its own is a claim with no date on it, and a backup that quietly
stopped three days ago would say the same word as one written a minute ago. A
world with no folder at all says **Not backed up**, in grey rather than amber: it
is the ordinary state, not an emergency, but it is not something the app will let
you believe you have solved when you haven't. Once you have exported a `.pwk`
copy on this device it says **Copy exported** and when, still in grey: there is a
copy, and it is as old as it says.

Because the bound folder is usually shared between your machines, Kathala
never overwrites the folder's copy behind your back. When another device has
saved since you last did, and you have your own unsaved changes, auto-save
writes to a **conflict copy** beside it — `My World (conflict copy 2026-07-29
0315).pwk` — rather than either destroying their version or leaving yours
unsaved. Both versions survive, and you can sort it out whenever you like:
**Load** compares the folder's copy against yours, and **Save over** replaces it
with this device's.

**A book of a series** is kept in a folder as its series is: the folder holds
the series as one file, the cast and world its books share and every book in it,
named for the series (`The_Salt_Books_series.pwk`). The panel says so, and it is
the same in every book: a folder chosen in book two is book one's folder too,
with the same standing on the chip. **Save** writes the whole series, auto-save
saves it after an edit in any book, and **Load** brings in the series whole,
its preview counting what changed in the shared cast and in each book. **Disconnect**
disconnects the series, for every book in it. A book that already had a folder
of its own when it joined a series gives that folder to the series, for the
series' file; if another device has already put the series' file there, it is
loaded or kept apart as usual, never written over.

![A book of a series, kept with its series](images/43b-series-sync.png)

If Kathala has lost permission to the folder (browsers drop it between
sessions), both the panel and the top bar say **Backup paused**, and auto-save
does nothing until access is given back. The panel's **Grant access** asks the
browser for it again. If you refuse, the panel says so, and **Save** and **Load**
stay where they are, to ask again when you use them.

![Cloud Sync, bound to a folder and up to date](images/43-settings-sync.png)

---

## Help

The **Help** panel (the ? icon, top-right) is available on every screen and
opens with an **On this screen** section already expanded for the view you are
on, a **search box** that filters across topic titles and keywords and expands
matches, and the remaining topics grouped by area (**Basics**, **Writing &
revision**, **Worldbuilding**, **Maps & time**, **Checking & AI**, and
**Search, data & shortcuts**). Screen topics include a shortcut button to open
that view directly. In reading mode it leads with **Reading a book** (covering
**In this scene**, **Speech**, **Read aloud**, and reader notes) and hides
writer-only topics, search matches, and authoring instructions.

The Help panel also lists keyboard shortcuts: **Ctrl/⌘+K** opens search,
**Ctrl/⌘+Z** and **Ctrl+Shift+Z / Ctrl+Y** undo and redo while writing,
**Shift+click** selects a scene range, arrow keys and **Enter** navigate search
results, and **Esc** closes panels or cancels inline edits.

![Help panel](images/19-help.png)

Help opens over everything, the map's floating controls included.

**If a screen stops working**, it says so in place of the screen: *This screen
stopped working*, with **Reload**, which usually brings it back, and **Copy the
details**, which copies what went wrong for a report. Your work is saved in the
browser as you go, so nothing is lost by it, and the top bar and the menu are
still there to go to another screen. An address that names no screen says
*There is no page here*, with a way back to your worlds.

---

## Keyboard, screen readers and touch

Every field and control is named, so a screen reader announces *Days since the
previous scene* rather than an unlabelled number box, and voice control has
something to say. That includes the ones drawn as icons alone — the scene
steppers on the chapter bar, the add button beside a travel mode, the rename and
delete beside a lore category.

A field's name belongs to the field, so **clicking a label puts the cursor in
the box beside it** — on Current State, in the Add Location dialog, anywhere a
name sits above a control. Where a name sits above something that isn't a single
control — the Alive/Deceased pair, a list of what someone is carrying — it names
the group instead, so a screen reader is never promised a control that isn't
there.

A choice is named by its field and its answer together — *Point of View, Isotta
Ferro*; *Setting, The Ferro furnace* — so you hear what it is for as well as
what it says, and voice control can still ask for the words on screen. Buttons
that repeat down a list say which row they belong to: each Library card's
*Download (1.7 MB)* is also named by its book, each scene's **Replace** in
Find & replace by its scene, a world card's export and delete by its world, a
chapter row's **View from here** by its chapter (*View from here: chapter 3*),
a fact's **+ learned it** by the person, and a revision task — its group, its
tick and its delete — by its first few words rather than the whole paragraph
three times over. The binder counts in words: *1 scene*, *4 scenes*.

**Colours and pictures are named too.** A colour swatch — a faction's, a lore
category's, a map label's, a region's — says its colour, *Colour: teal*, and
which one is chosen. So does a route's kind, *Road* or *River*, in the drawing
bar and in its panel. A level's pencil and bin say which level, *Rename Ground
floor*, and the drawing bar's undo is *Undo the last point*, not the top bar's
**Undo**. A map's markers are named by their place (or the people standing
there), the map's picture by its layer, and the chevrons beside the map's
filters say what they open. On the relationship graph and the family tree each
line is named by the people it joins — *Mina and Jonathan: Married* — never by
an id; neither graph puts its cards and lines in the **Tab** order, since none
of them does anything from the keyboard: a character's relationships and family
are edited, by keyboard or not, on their own **Relationships** and **Family**
tabs. The Arc grid has a heading and a header for each row, so a screen reader
says whose row you are in. A comparison of two versions marks what was added
and what was removed in words, not only in colour.

**Every choice works from the keyboard.** On a choice's button, Enter, Space or
↓ opens its list on the answer it has now. ↑ and ↓ move, Home and End go to the
first and last, and typing the start of an option jumps to it. Enter chooses.
Escape or Tab closes the list without choosing — inside a dialog, Escape closes
the list and leaves the dialog open. A list long enough to have a filter box
keeps you typing in the box while ↑ and ↓ move through what it shows.

**Escape backs out one layer at a time.** With a confirm open over a dialog —
*Delete this draft?* over Drafts, say — Escape closes the confirm and leaves
you where you were. It also closes a map's location, route, region or
character panel, a faction's panel and the search palette, and it cancels an
item's edit. In a box you are typing in, Escape belongs to the box, so a
panel never closes on words you have not finished.

**Whatever covers the screen holds the keyboard.** The Library, Help, Focus
mode, the Writer's Brief, Recent changes, Compare chapters, Search, the
Continuity Checker, a picture opened full size and, on a narrow screen, the
navigation menu each take focus when they open, keep Tab inside themselves, and
give focus back when they close — to the button that opened them, or, leaving
Focus mode, to the prose where you stopped.

**What you act on keeps your place.** When the button you pressed goes away
with what it did, the keyboard moves on rather than back to the top of the
page. After **Take off** it goes to the next one along, or to **Add** where
there is none. After an arrow that moves a child, a line of succession or a
mood board picture to the end, it goes to the arrow pointing back. Opening an
**Add a child**, **Add a parent** or **Add a succession** puts it in the form,
and **Cancel** or **Add** gives it back to the button. **Enable calendar** puts
it in the calendar it makes, **Stop** in the chapter bar on **Play**, and
finishing a level's rename on the level.

**Skip ahead.** The first press of **Tab** on any screen offers **Skip to main
content**, past the top bar, the rail and the chapter bar. On the Map, the next
press offers **Skip to the map's controls**: the Show chips, **Map tools** and
the levels, which otherwise come after every row of the sidebar. A screen
reader finds the sidebar as *Map panels* and the controls as *Map controls*.
The picture area in **Upload Map**, **Add Level** and **Replace image** is a
button, so Enter opens the file picker as a click does. A menu — a world card's **▾**, the map's **⋯** — opens on its first
item with ↓, moves with the arrows, and closes with Escape.

A dialog's **✕** is in its top-right corner on every device, and shows a ring
when the keyboard is on it.

**Controls that appear on hover cannot be clicked while they are hidden.** The
small delete on a world card, a plot thread, a lore category, a saved scene
version, a map route or region shows itself when you hover the row or move focus
onto it, and until then it takes no clicks at all — so a click on an apparently
blank stretch of a row can never delete anything.

**On a phone or tablet it works differently.** With no hover to wait for, these
controls are simply drawn all the time — so nothing is hidden, nothing is
lurking, and what you can see you can tap. Every one of them asks before it
acts, which is what takes the place of the hover on a device that has none.

Selecting scenes for a bulk action needs no hover on any device: the checkboxes
are always there on touch, and on a phone each one answers to a tap anywhere in
the margin beside its scene, not only to the small box itself.

---

*Kathala keeps all your data on your own device. Export regularly to back up or
move between machines.*
