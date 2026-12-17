---
title: A response Playwright fulfils is not held to CORS — test a cross-origin service with a real server
tags: [testing, e2e, cors, sync, webdav]
learned-in: "#809"
---

**What happened.** The WebDAV spec first served its fake server through
`page.route` and `route.fulfill`, as the Dropbox spec does. A test of a server
that sends **no** CORS headers, the case most hosted WebDAV services are in,
was meant to see the browser refuse it. It didn't: the page read every
response, and the app connected as if the server allowed it. Chromium does not
check a response Playwright fulfils against CORS. So the Dropbox spec's CORS
headers were never tested either, and a missing header there would not have
failed anything.

Moving the fake behind a real server on a port of its own brought a second
browser rule into view that routing had also hidden. The built app's
Content-Security-Policy connects to `https:` only, so an `http://` server was
refused before a request was sent. The spec's server is HTTPS, with a
certificate made for the run.

**The rule.** When a test is about whether the browser lets a request through
(CORS, the CSP, mixed content), the service has to be a real server at a real
origin: `node:https` on `127.0.0.1` and a free port, with the context's
`ignoreHTTPSErrors` set for its certificate. `e2e/webdavSync.spec.ts` has the
helper. Routing is fine for what a service *says*. It is not evidence of what
the browser *allows*.

**Next time.** A spec that includes a "the server refuses the page" case should
break it on purpose: drop one header from the allowed list and watch the
happy-path test go red. If it stays green, the browser is not checking.
