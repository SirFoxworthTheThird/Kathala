# Google Drive from the browser — a measurement

**Date:** 2026-12-16 (16:06–16:07 UTC)
**Question:** can a browser-only page, with no server of its own and so no OAuth client secret, reach
Google's OAuth token endpoint and the Drive API directly?
**Short answer, for what was measured:** every endpoint below accepted the cross-origin requests.
The preflight checks passed, and the page could read each response's status and JSON error body. Chromium reported no
CORS error on any of them. The Google Identity Services script loaded and exposed `google.accounts.oauth2`.

Nothing in the app was changed. No Google account or OAuth client was used. All values were obviously
fake: client id `kathala-test.apps.googleusercontent.com`, code `fake-code`, refresh token
`fake-refresh-token`, `Authorization: Bearer fake-token`, a fresh random PKCE `code_verifier` per run.

## Method

1. **curl**, with `Origin: http://localhost:4173`. For each API endpoint: the preflight a browser
   would send (`OPTIONS` with `Access-Control-Request-Method` and `Access-Control-Request-Headers`),
   then the real request. Raw dumps (headers and body):
   [`google-drive-experiment/`](google-drive-experiment/) — `*-preflight.txt`, `*-request.txt`,
   `gsi-client-headers.txt`. The first line of each dump, `HTTP/1.1 200 Connection Established`, is
   the session's egress proxy, not Google.
2. **Chromium 158.0.8127.88** (pre-installed Playwright), launched with the session's HTTPS proxy.
   A blank page was served by `python3 -m http.server 4173` and loaded at `http://localhost:4173/`. From that page each request was made
   with `fetch`. The script recorded what the page could read (status, body) or the thrown error. It also
   recorded every console message and DevTools `Network.loadingFailed` event, including its `corsErrorStatus`. The GSI
   script was added with a `<script>` tag. Full output:
   [`google-drive-experiment/browser-results.json`](google-drive-experiment/browser-results.json).

The browser result is the verdict; curl explains it.

## Results

### Token endpoint — `POST https://oauth2.googleapis.com/token`, no `client_secret`

| | `grant_type=authorization_code` + `code_verifier` + `redirect_uri=http://localhost:4173/` | `grant_type=refresh_token` |
|---|---|---|
| curl preflight (`POST`, `content-type`) | 200; `access-control-allow-origin: http://localhost:4173`; allow-methods `DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT`; allow-headers `content-type`; max-age 3600; `vary: origin, referer, x-origin` | same |
| Preflight in Chromium | **none sent.** The body is a `URLSearchParams`, so `application/x-www-form-urlencoded`, which makes it a CORS-simple request | same |
| curl real request | 401; `access-control-allow-origin: http://localhost:4173`; expose-headers `date,vary,vary,vary,content-encoding,server,content-length` | same |
| Readable by the page | **yes**, status 401 | **yes**, status 401 |
| Error body | `{"error": "invalid_client", "error_description": "The OAuth client was not found."}` | `{"error": "invalid_client", "error_description": "The OAuth client was not found."}` |

**What this error does and does not show.** Google rejected the client id itself, which does not
exist. It never got as far as asking whether a secret was needed. So this measurement **cannot say**
whether a real client of a given type (for example "Web application" or "Desktop app") would be refused
for having no `client_secret`. That needs a real client id, which was out of scope. What it does show is that the token endpoint answers a page
on `http://localhost:4173` with CORS headers, and that the page can read its JSON error.

### Drive metadata — `GET https://www.googleapis.com/drive/v3/files?pageSize=1`

| | |
|---|---|
| curl preflight (`GET`, `authorization`) | 200; allow-origin `http://localhost:4173`; allow-methods `DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT`; allow-headers `authorization`; max-age 3600; `vary: origin, referer, x-origin` |
| Preflight in Chromium | `OPTIONS` sent, 200 |
| curl real request | 401; allow-origin `http://localhost:4173`; expose-headers `www-authenticate,content-encoding,date,server,content-length,vary,vary,vary`; `www-authenticate: Bearer realm="https://accounts.google.com/", error="invalid_token"` |
| Readable by the page | **yes**, status 401, and `www-authenticate` readable from `fetch` |
| Error body | `{"error": {"code": 401, "message": "Request had invalid authentication credentials. Expected OAuth 2 access token, login cookie or other valid authentication credential. …", "errors": [{"message": "Invalid Credentials", "domain": "global", "reason": "authError", "location": "Authorization", "locationType": "header"}], "status": "UNAUTHENTICATED"}}` |

### Drive upload — `POST https://www.googleapis.com/upload/drive/v3/files`

| | `?uploadType=multipart` (`Content-Type: multipart/related; boundary=…`) | `?uploadType=resumable` (initiate; `Content-Type: application/json`, `X-Upload-Content-Type`) |
|---|---|---|
| curl preflight | 200; allow-origin `http://localhost:4173`; allow-headers `authorization,content-type` (echoes what was asked); allow-methods `DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT`; max-age 3600; `vary: origin` | 200; same, allow-headers `authorization,content-type,x-upload-content-type` |
| Preflight in Chromium | `OPTIONS` sent, 200 | `OPTIONS` sent, 200 |
| curl real request | 401; allow-origin `http://localhost:4173`; expose-headers `Content-Length, Date, Server, Transfer-Encoding, X-GUploader-UploadID, X-Google-Trace, date, server, vary, www-authenticate` | same |
| Readable by the page | **yes**, status 401 | **yes**, status 401 |
| Error body | the same 401 `UNAUTHENTICATED` / `authError` body as above | same |

The resumable session was never created, because the token was fake. So whether the `Location` header of a
successful initiate is exposed to the page, and whether the follow-up `PUT` to the session URL passes CORS, were
**not** measured. The 401's expose list above does not include `Location`.

### Drive download — `GET https://www.googleapis.com/drive/v3/files/fake-id?alt=media`

| | |
|---|---|
| curl preflight (`GET`, `authorization`) | 200; same headers as files.list |
| Preflight in Chromium | `OPTIONS` sent, 200 |
| curl real request | 401; same CORS headers as files.list |
| Readable by the page | **yes**, status 401 |
| Error body | the same 401 `UNAUTHENTICATED` / `authError` body |

### Google Identity Services — `https://accounts.google.com/gsi/client`

| | |
|---|---|
| curl | 200, `application/javascript`, 287,703 bytes, `cross-origin-resource-policy: cross-origin` ([headers](google-drive-experiment/gsi-client-headers.txt); the body was not kept, its hash is in `gsi-client-body-summary.txt`) |
| `<script>` in Chromium | `onload` fired; `window.google.accounts.oauth2` exists; `initTokenClient` and `initCodeClient` are functions |

No call was made to `initTokenClient` or `initCodeClient`, and no popup or consent screen was opened.

## Console messages (Chromium)

Six, all identical, one per `fetch`:

```
Failed to load resource: the server responded with a status of 401 (Unauthorized)
```

These are Chromium's ordinary log lines for an HTTP error status, not CORS errors. No `TypeError` was
thrown, no `Access to fetch … has been blocked by CORS policy` message appeared, and DevTools recorded
no `Network.loadingFailed` event, so there was no `corsErrorStatus` to record.

## Conclusion

**Measured.** From a page on `http://localhost:4173`, in Chromium:

- the token endpoint (authorization-code + PKCE and refresh-token grants, no secret),
- Drive `files.list`, multipart upload, resumable-upload initiate and `alt=media` download

all passed CORS. Each preflight was answered with the page's origin echoed back. The page could read the
status and the JSON error body of every response. The GSI script loads, and `google.accounts.oauth2` is available.

**Not measured.** Everything that needs a real OAuth client or a real token:

- whether Google's token endpoint issues tokens without a `client_secret`, for any client type. The
  fake client id was refused as `invalid_client` / "The OAuth client was not found." before that question arose.
- whether a refresh token is issued to such a client;
- any successful Drive response: an actual file listing, upload, download, the resumable `Location`
  header or the session `PUT`;
- the consent flow, popups or redirects;
- any origin other than `http://localhost:4173`, such as a deployed HTTPS origin or Electron's `file://` or
  custom scheme;
- browsers other than Chromium 158.
