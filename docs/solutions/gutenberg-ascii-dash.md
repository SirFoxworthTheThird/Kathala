---
title: Project Gutenberg text writes its dashes in ASCII
tags: [library, prose, dialogue, multilingual]
learned-in: "#786"
---

**What happened.** The Library's books come from Project Gutenberg, which
renders an em dash as `--`. In *Os Maias*, 2,700 of 5,715 paragraphs open with
`--` — that is its dialogue dash — and a dialogue extractor that knew only `—`,
`–` and `―` found almost none of them. The same books use `--` mid-sentence as
an ordinary em dash inside a sentence (*Pride and Prejudice*: "his present
state of poverty--comparative poverty").

**How it was found.** Counting each candidate mark at the start of paragraphs
across the book's scene texts, after the feature reported a suspiciously low
number for it.

**Next time.** Anything that looks for typographic punctuation in Library text
— dashes, quotes, ellipses — must also accept the ASCII forms Gutenberg uses
(`--`, `"`, `'`, `...`), and must tell a paragraph-initial `--` (dialogue) from
a mid-sentence one (narration). Count before assuming.
