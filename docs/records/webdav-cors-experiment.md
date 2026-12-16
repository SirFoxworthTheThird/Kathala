# WebDAV CORS experiment

**Date:** 2026-12-16 (measurements 15:50–15:54 UTC)

**Question:** can Kathala, a browser-only PWA with no server of its own, talk to
common WebDAV services directly from the browser? That depends on CORS, so it
was measured rather than guessed. No app code was changed; no account was
created; only fake credentials (`kathala-test` / `not-a-password`) were sent to
the hosted services.

## Method

1. **curl**, from the cloud container through its HTTPS proxy, with
   `Origin: http://localhost:4173`, against each endpoint:
   - a) `OPTIONS` preflight with `Access-Control-Request-Method: PROPFIND` and
     `Access-Control-Request-Headers: authorization,depth,content-type`;
   - b) `PROPFIND`, `Depth: 0`, fake Basic auth;
   - c) plain `GET` with only `Origin`.

   Raw response headers: `webdav-cors-experiment/<service>.txt`.
2. **Chromium** (Playwright's bundled HeadlessChrome 158.0.8127.88, Linux),
   proxied through the same HTTPS proxy. A blank page served at
   `http://localhost:4173` ran
   `fetch(url, { method: 'PROPFIND', headers: { Authorization: 'Basic ' + btoa('kathala-test:not-a-password'), Depth: '0' } })`.
   Recorded: the status the page could read, or the `TypeError` and the console
   message. A second pass recorded the network events over the DevTools
   protocol, including the preflight response and Chromium's `corsError` code.
   Files: `webdav-cors-experiment/browser-results.json`,
   `webdav-cors-experiment/browser-network.txt`. **The browser result is the
   verdict**; curl explains it. The browser's own preflight asked for
   `authorization,depth` (it adds `content-type` only when the request sets one).
3. **Stock Nextcloud** run locally (details below), probed the same two ways,
   with fake and with real local credentials.

Only Chromium was available in the environment. Safari and Firefox — the
engines on most phones — were **not** tested.

## Results

| Service | Endpoint | Preflight (curl `OPTIONS`) | 401 readable by page? | Browser verdict |
|---|---|---|---|---|
| Yandex Disk | `https://webdav.yandex.ru/` | 401, no `Access-Control-*` | no (no ACAO on 401) | **blocked at preflight** |
| pCloud US | `https://webdav.pcloud.com/` | 401, no `Access-Control-*` | no | **blocked at preflight** |
| pCloud EU | `https://ewebdav.pcloud.com/` | 401, no `Access-Control-*` | no | **blocked at preflight** |
| Koofr | `https://app.koofr.net/dav/Koofr/` | 401, no `Access-Control-*` | no | **blocked at preflight** |
| Box | `https://dav.box.com/dav/` | no response: TLS handshake reset after the proxy's CONNECT (curl error 35); Chromium saw a 502 from the proxy | — | **unreachable** from this environment |
| Strato HiDrive | `https://webdav.hidrive.strato.com/` | 401, no `Access-Control-*` | no | **blocked at preflight** |
| Fastmail Files | `https://myfiles.fastmail.com/` | 401, no `Access-Control-*` | no | **blocked at preflight** |
| 4shared | `https://webdav.4shared.com/` | **200** with `Allow: OPTIONS,PROPFIND,…`, but no `Access-Control-*` | no | **blocked at preflight** |
| MagentaCLOUD | `https://magentacloud.de/remote.php/webdav/` | 401, no `Access-Control-*` | no | **blocked at preflight** |
| Infomaniak kDrive | `https://connect.drive.infomaniak.com/` | **200**, `Access-Control-Allow-Origin: *`, `-Methods: *`, `-Headers: *` | **yes** — 401 carries the same three headers | **works** (page read status 401) |
| mailbox.org Drive | `https://dav.mailbox.org/servlet/webdav.infostore/` | 401, no `Access-Control-*` (`vary: Accept-Encoding` only) | no | **blocked at preflight** |
| Icedrive | `https://webdav.icedrive.io/` | no response: TLS handshake reset after CONNECT (curl error 35), retried once; Chromium saw a 502 from the proxy | — | **unreachable** from this environment |
| Nextcloud 35.0.4 (stock, local) | `http://127.0.0.1:8080/remote.php/dav/files/ncadmin/` | 401, no `Access-Control-*` | no | **blocked at preflight**, with fake *and* real credentials |

The plain `GET` (step c) carried no `Access-Control-*` header on any service
except Infomaniak (401, same three wildcard headers). Yandex answered the `GET`
with a 302 rather than a 401.

`Vary`: only Infomaniak and mailbox.org sent one, and both were
`Vary: Accept-Encoding`; neither varies on `Origin`. Nextcloud's 207 to an
authenticated `PROPFIND` sent `Vary: Brief,Prefer`.

### Console messages (Chromium)

Every blocked service produced the same pair, differing only in the URL —
e.g. for Yandex:

```
Access to fetch at 'https://webdav.yandex.ru/' from origin 'http://localhost:4173' has been blocked by CORS policy: Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.
Failed to load resource: net::ERR_FAILED
```

The page saw `TypeError: Failed to fetch`; DevTools reported
`corsError: PreflightMissingAllowOriginHeader`. That covers Yandex, pCloud US
and EU, Koofr, HiDrive, Fastmail, 4shared, MagentaCLOUD, mailbox.org and the
local Nextcloud. For Box and Icedrive the console message is the same, but the
"preflight response" was the proxy's own 502 (23-byte `text/plain` body), so it
says nothing about those services' CORS.

Infomaniak's only console line was
`Failed to load resource: the server responded with a status of 401 (Unauthorized)`
— the request went through and the page read the 401.

### Infomaniak caveat

Infomaniak allows request headers with the wildcard `Access-Control-Allow-Headers: *`.
The Fetch standard says that wildcard does not cover `Authorization`; Chromium 158
here accepted the preflight anyway. Whether Safari or Firefox accept it was not
measured, and it is the question that decides whether Infomaniak works from a
phone.

## Nextcloud details

- Version **35.0.4** (`occ status`: versionstring 35.0.4, 35.0.4.3), from
  `https://download.nextcloud.com/server/releases/latest.zip` on the date above.
- PHP 8.3.6 CLI with php-sqlite3, php-xml, php-mbstring, php-zip, php-gd,
  php-curl, php-intl from apt.
- `occ maintenance:install --database=sqlite` with a throwaway local admin
  `ncadmin`; `localhost` and `127.0.0.1` added to `trusted_domains`; served with
  `php -S 127.0.0.1:8080`. No apps installed or configured beyond the defaults.
- curl: `OPTIONS` → 401 without `Access-Control-*`; `PROPFIND` with real
  credentials → **207 Multi-Status**, still without `Access-Control-*`; with
  fake credentials → 401.
- Chromium: blocked at preflight with both fake and real credentials (a
  preflight never carries credentials, and stock Nextcloud answers the
  unauthenticated `OPTIONS` with 401 and no CORS headers).
- `PUT`, `GET` and ETag readability were **not tried**: the instructions made
  them conditional on CORS passing, and it did not.

Dumps: `nextcloud-35.0.4-fake-cred.txt`, `nextcloud-35.0.4-real-cred.txt`,
`nextcloud-browser-fake-cred.json`, `nextcloud-browser-real-cred.json`,
`nextcloud-browser-network.txt`.

## Conclusion

Of the twelve hosted endpoints, ten were reached and **one worked from the
browser: Infomaniak kDrive** (in Chromium; Safari and Firefox untested, and its
wildcard `Allow-Headers` is the thing to check there). The other nine reached
— Yandex Disk, pCloud (US and EU), Koofr, Strato HiDrive, Fastmail, 4shared,
MagentaCLOUD and mailbox.org — send no CORS headers at all and are **blocked at
the preflight**. Box and Icedrive could not be reached from this environment,
so their CORS is unknown. Stock Nextcloud 35.0.4 is also blocked at the
preflight, even with valid credentials.

So a browser-only Kathala cannot, as measured, use WebDAV as a general sync
target: with these services and a stock Nextcloud it would need either a
server-side CORS change the user controls (a self-hosted server) or a relay,
which Kathala does not have.
