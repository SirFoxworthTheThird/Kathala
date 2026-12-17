---
title: A fake service must refuse what the real one refuses, or the tests pass on a client that cannot work
tags: [sync, testing, fakes, dropbox]
learned-in: "#815"
---

**What happened.** #810's tests talk to Dropbox through `src/test/fakeDropbox.ts`,
an in-memory copy of its API. The fake accepted any PKCE verifier at the token
exchange, and ignored `strict_conflict` on uploads. So a client that sent the
wrong challenge, and so could never sign in to the real Dropbox, passed every
test. The same went for a client that dropped the strict mode, letting a stale
update re-create a deleted file. The review found both by mutation:
`codeChallenge(verifier + 'x')` and "remove `strict_conflict`" survived.

The fake was also kinder than Dropbox where the client was right. It kept the
account through a refused refresh, so nothing showed what a revoked connection
looked like on screen, which was nothing at all.

**The rule.** A fake earns its keep where it refuses. For each request the
client makes, write down what the real service rejects: a verifier that does
not match, a redirect address that differs, a stale rev, a write mode's
conflicts. Make the fake reject each of them the same way. A fake that only
answers the happy path tests the client's happy path, and the client's mistakes
are exactly what it lets through.

**Next time.** When a client sets a flag or a parameter because the service
checks it, the fake checks it too, in the same change. Then run the mutant that
drops the flag. If it survives, the fake does not check it yet.
