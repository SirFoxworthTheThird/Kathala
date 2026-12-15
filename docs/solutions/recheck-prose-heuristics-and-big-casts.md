---
title: Time whole-book prose passes on a large cast, and re-measure review heuristics on the Library
tags: [library, prose, performance, review]
learned-in: "#795"
---

**What happened.** Measuring accuracy on 11 Library books
([measure-on-library-books.md](measure-on-library-books.md)) caught missing
multilingual title matches and an off-cast surname leak, but two other problems
slipped through:

1. Compiling off-cast blocker regexes inside every scene made *Little Women*
   (92 characters, 641 scenes) more than twice as slow (199 ms → 428 ms warm in
   review; ~450 ms → ~1,111 ms on the author VM). Precompiling per-book name
   regexes once and keeping only off-cast blockers that overlap an in-cast token
   brought *Little Women* back to 198 ms and *The Count of Monte Cristo* from
   658 ms to 427 ms (faster than `development`'s 448 ms).
2. A review-suggested guard — keeping off-cast blocker hits visible to
   `narrationParagraphHasNames` so an off-cast relative halts two-person
   alternation — passed a clean synthetic 3-paragraph unit test, but over all
   52 prose books in the Library it dropped 15 correct lines (*The Woman in
   White*, *Kidnapped*, *Os Maias*, including 2 credited on `development`) to
   fix 1 wrong line (*The Secret Garden*).

**How it was found.** During PR #795's review and re-review: four-round warm
timings on *Little Women*, *The Count of Monte Cristo*, *The Three Musketeers*
and *Pride and Prejudice*, and a turn-by-turn diff over all 52 Library books
with prose that hand-checked all 18 lines changed by the follow-up commit.

**Next time.**

- For any whole-book prose pass that runs in a `useMemo` (`attributeBookSpeech`,
  prose checks), compare warm timings against `development` on a large-cast
  book (*Little Women*, *The Count of Monte Cristo*) alongside accuracy.
- Do not keep a review-suggested heuristic on the strength of a synthetic
  fixture alone: diff its turn-by-turn effect across the Library first, and
  keep it only when the real-book gain outweighs what it loses.
