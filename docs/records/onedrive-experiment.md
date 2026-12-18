# OneDrive from the browser — a measurement

**Date:** 2026-12-17 (curl 14:39:56–14:40:04 UTC, Chromium 14:41:26 UTC)

**Question:** can Kathala keep a world in the person's own OneDrive the way it now does with Dropbox
([810-dropbox.md](810-dropbox.md))? That means, all from a page in the browser with no server of its own:
- sign-in with PKCE and no client secret;
- a token that lasts;
- an app folder (`Apps/Kathala`, via `Files.ReadWrite.AppFolder` and `/me/drive/special/approot`);
- conditional writes (`If-Match` on the eTag).

CORS decides the first and the last, so they were measured. What needs a real app registration and a
real account was taken from Microsoft's documentation, and is marked as such below.

**Short answer, for what was measured:** every Microsoft endpoint tried passed CORS. The token endpoint
(`/consumers` and `/common`) and Microsoft Graph's `approot` calls answered a page on
`http://localhost:4173`. The page could read each status and JSON error body. Chromium reported no CORS
error. Graph's preflight allowed `authorization, content-type, if-match` and exposes `ETag` and
`Location`.

**Short answer, from the documentation:** two things make OneDrive worse than Dropbox for Kathala.
- **The sign-in does not last.** A browser app's refresh token lasts 24 hours and cannot be extended.
- **The app folder is for personal accounts only.** Work and school accounts need `Files.ReadWrite`, which
  reaches the whole drive.

Nothing in the app was changed. No Microsoft account or app registration was used. All values were
obviously fake: client id `00000000-0000-0000-0000-000000000000`, code `fake-code`, refresh token
`fake-refresh-token`, `Authorization: Bearer not-a-token`, a fresh random PKCE `code_verifier` per run
([`00-inputs.txt`](onedrive-experiment/00-inputs.txt), and `meta` in `browser-results.json`).

## Method

Copied from the [WebDAV](https://github.com/sirfoxworththethird/kathala/blob/claude/webdav-cors-experiment/docs/records/webdav-cors-experiment.md)
and [Google Drive](https://github.com/sirfoxworththethird/kathala/blob/claude/google-drive-experiment/docs/records/google-drive-experiment.md)
experiments.

1. **curl** (script: [`run-curl.sh`](onedrive-experiment/run-curl.sh)), with `Origin: http://localhost:4173`.
   For each endpoint: the preflight a browser would send (`OPTIONS` with `Access-Control-Request-Method`
   and `-Headers`), then the real request.
   - Raw dumps (headers and body) are in [`onedrive-experiment/`](onedrive-experiment/): `*-preflight.txt`,
     `*-request.txt` and `authorize-*-headers.txt`.
   - The first line of each dump, `HTTP/1.1 200 Connection Established`, is the session's egress proxy, not
     Microsoft.
   - `Set-Cookie` values are redacted.
   - The authorize pages' HTML was not kept. Their error text is quoted verbatim in
     [`authorize-summary.txt`](onedrive-experiment/authorize-summary.txt).
2. **Chromium 158.0.8127.88** (the pre-installed Playwright; script:
   [`run-browser.cjs`](onedrive-experiment/run-browser.cjs)), launched through the session's HTTPS proxy
   with `localhost` bypassed.
   - **The page:** a blank page served by a tiny `node:http` server at `http://localhost:4173/`. The server
     logged that it served `GET /` itself.
   - **A first run was discarded.** It did not bypass the proxy for `localhost`, so the blank page was the
     proxy's own 405. The requests' `Origin` was the same, but the run was thrown away and repeated.
   - **The requests:** each was made with `fetch`, as the app would make it. The token calls had a
     `URLSearchParams` body. The Graph calls had an `Authorization` header, plus `If-Match` and
     `Content-Type: application/octet-stream` on the PUT.
   - **What was recorded:** what the page could read (status, readable headers, body) or the thrown error,
     and every console message.
   - **A second pass over DevTools** recorded the `Network.*` events, including each preflight's response
     and any `Network.loadingFailed` / `corsErrorStatus`.
   - **Output:** [`browser-results.json`](onedrive-experiment/browser-results.json) and
     [`browser-network.txt`](onedrive-experiment/browser-network.txt).

The browser result is the verdict; curl explains it. **Only Chromium was available.** Safari and Firefox,
the engines on most phones, were not tested.

## Results

| Endpoint | Preflight | Real request (curl = Chromium) | Readable by the page? | Browser verdict |
|---|---|---|---|---|
| `POST login.microsoftonline.com/consumers/oauth2/v2.0/token`, `authorization_code` + `code_verifier`, no secret | curl: 200, ACAO `*`, methods `POST, OPTIONS`, headers `content-type`. Chromium sent **none** (form body is CORS-simple) | 400 `invalid_grant`, `AADSTS7000012: The grant was obtained for a different tenant.`, ACAO `*` | **yes** | **passes CORS** |
| same, `refresh_token` | same | 400, `AADSTS7000012` (same) | **yes** | **passes CORS** |
| `POST login.microsoftonline.com/common/oauth2/v2.0/token`, `authorization_code` | as `/consumers` | 400 `invalid_grant`, `AADSTS9002313: Invalid request. Request is malformed or invalid.`, ACAO `*` | **yes** | **passes CORS** |
| same, `refresh_token` | same | 400, `AADSTS9002313` (same) | **yes** | **passes CORS** |
| `GET login.microsoftonline.com/consumers/oauth2/v2.0/authorize?…S256…` (a navigation, not a `fetch`) | — | 302 → `login.live.com/oauth20_authorize.srf`, with `client_id`, `code_challenge`, `S256`, `redirect_uri` and `scope` passed through. That page: 200, *"unauthorized_client: The client does not exist or is not enabled for consumers."* | n/a | the client id is checked here, not at the token endpoint |
| `GET …/common/oauth2/v2.0/authorize?…` | — | 200 error page, `AADSTS700038: 00000000-0000-0000-0000-000000000000 is not a valid application identifier.` | n/a | as above |
| `GET graph.microsoft.com/v1.0/me/drive/special/approot` | 200, ACAO `*`, allow-headers `authorization`, max-age 86400; Chromium sent it, 200 | 401 `InvalidAuthenticationToken`, *"Protocol 'Bearer' failed to validate because The token could not be read."* | **yes**, and `www-authenticate` too | **passes CORS** |
| `GET …/special/approot/children` | same | 401, same | **yes** | **passes CORS** |
| `PUT …/special/approot:/Thaw.pwk:/content`, with `If-Match` | 200, allow-headers **`authorization,content-type,if-match`**; Chromium sent it, 200 | 401, same | **yes** | **passes CORS** |
| `GET …/special/approot:/Thaw.pwk:/content` | 200, allow-headers `authorization`; Chromium sent it, 200 | 401, same (no redirect reached: the token was refused first) | **yes** | **passes CORS** as far as Graph; see below for the download host |
| `POST …/special/approot:/big.pwk:/createUploadSession` | 200, allow-headers `authorization,content-type`; Chromium sent it, 200 | 401, same | **yes** | **passes CORS** |

### Headers, in detail

**Token endpoint.**
- `Access-Control-Allow-Origin: *`, with no `Vary: Origin`. That is enough, because the request carries no
  credentials.
- `Access-Control-Expose-Headers: Content-Length,Content-Encoding,x-ms-request-id,x-ms-httpver,x-ms-srs`.
- Every error body carries `error`, `error_description` (with the AADSTS code), `error_codes`, `trace_id`
  and `correlation_id`.

**Graph, on the preflight and on every 401.**
- `Access-Control-Allow-Origin: *`.
- `Access-Control-Allow-Methods: DELETE, GET, OPTIONS, POST, PUT, PATCH`. The requested headers are echoed
  in `Access-Control-Allow-Headers`. `Access-Control-Max-Age: 86400`.
- `Access-Control-Expose-Headers: ETag, Location, Preference-Applied, Content-Range, request-id, client-request-id, ReadWriteConsistencyToken, Retry-After, SdkVersion, WWW-Authenticate, DPoP-Nonce, …`.
  So a successful response's `ETag` and an upload's `Location` would be readable from the page. Only the
  401's `www-authenticate`, `request-id`, `client-request-id` and `content-type` were present to read here.
- `WWW-Authenticate: Bearer realm="", authorization_uri="https://login.microsoftonline.com/common/oauth2/authorize", client_id="00000003-0000-0000-c000-000000000000"`.

### Console messages (Chromium)

Nine, one per `fetch`, all of the form:

```
Failed to load resource: the server responded with a status of 400 (Bad Request)
Failed to load resource: the server responded with a status of 401 (Unauthorized)
```

These are Chromium's ordinary lines for an HTTP error status, not CORS errors. No `TypeError` was thrown.
No `Access to fetch … has been blocked by CORS policy` message appeared. DevTools recorded no
`Network.loadingFailed` event, so there was no `corsErrorStatus`. Four preflights were seen, one per
Graph call, each answered 200.

### What the token endpoint's errors do and do not show

The fake client id was never judged at the token endpoint. Microsoft refused the fake **code** first:
- on `/consumers`, *"the grant was obtained for a different tenant"*;
- on `/common`, *"request is malformed"*.

So this measurement **cannot say** whether a real app registration would be refused for having no secret.
Nor can it show `AADSTS9002326`, the refusal of a cross-origin redemption by a client not registered as a
single-page application. Both need a real client id and a real code.

What it does show:
- The token endpoint answers a page on `http://localhost:4173`, and the page can read the AADSTS code.
- A real sign-in failure would therefore reach the app as a readable message, not as a bare
  `TypeError: Failed to fetch`.
- The authorize endpoint does check the client id. `/consumers` hands the request to `login.live.com`,
  which says the client *"does not exist or is not enabled for consumers"*.

## From the documentation (not measured)

Each of these needs a real app registration or a real account. The links are Microsoft's own pages unless
marked as Q&A, which is community or moderator answers, not documentation.

- **Refresh tokens for a browser app last 24 hours, and that is fixed.**
  - A single-page app's refresh token lasts 24 hours, against 90 days for other client types. A refreshed
    token keeps the first one's expiry, so after a day the app must run the authorization flow again
    ([Refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens),
    [Authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)).
  - Microsoft Q&A moderators say there is no supported way to lengthen it
    ([Q&A](https://learn.microsoft.com/en-us/answers/questions/1855103/issue-with-refresh-token-expiry-in-azure-ad-spa-ap),
    [Q&A](https://learn.microsoft.com/en-us/answers/questions/1325149/seeking-guidance-on-implementing-user-authenticati)).
- **Silent renewal needs third-party cookies.** MSAL.js renews without a prompt by loading the authorize
  endpoint in a hidden iframe. That works only where the browser sends `login.microsoftonline.com`'s
  cookies in a third-party frame. Safari, and browsers that block third-party cookies, need an interactive
  redirect or popup instead
  ([Third-party cookies in SPAs](https://learn.microsoft.com/en-us/entra/identity-platform/reference-third-party-cookies-spas)).
  So on a phone a OneDrive connection would, at best, ask the person to sign in again about once a day.
- **A browser can redeem a code only as a "Single-page application".** A token request carrying an
  `Origin` header (every `fetch` from a page does) is refused with `AADSTS9002326` unless the redirect URI
  is registered under the SPA platform. A non-browser client must send no `Origin`. These are Q&A answers;
  Microsoft does not document the code itself
  ([Q&A](https://learn.microsoft.com/en-us/answers/questions/1608608/cross-origin-token-redemption-is-permitted-only-fo),
  [Q&A](https://learn.microsoft.com/en-us/answers/questions/385914/aadsts9002326-how-to-use-single-page-app-redirect)).
  The SPA registration is what sets the 24-hour lifetime above. A registration of another type, which gets
  90 days, cannot be redeemed from a page.
- **The app folder is for personal accounts only.**
  - `Files.ReadWrite.AppFolder` is valid only for personal Microsoft accounts. For OneDrive for Business
    and SharePoint it is "not currently supported", and `Files.ReadWrite` (the whole drive) is the nearest
    scope ([Permissions reference](https://learn.microsoft.com/en-us/onedrive/developer/rest-api/concepts/permissions_reference),
    [Get special folder](https://learn.microsoft.com/en-us/graph/api/drive-get-specialfolder?view=graph-rest-1.0)).
  - The app folder is `/Apps/{application name}`, created on first use
    ([What is an App Folder](https://learn.microsoft.com/en-us/onedrive/developer/rest-api/concepts/special-folders-appfolder),
    [App folder in OneDrive and SharePoint](https://learn.microsoft.com/en-us/graph/onedrive-sharepoint-appfolder)).
- **Conditional writes are documented for upload sessions, not for a simple upload.**
  - `createUploadSession` takes `If-Match` with an eTag or cTag and answers **412 Precondition Failed** on a
    mismatch. Conflict behaviour (`fail`, `replace`, `rename`) goes in the body, and a name conflict can
    show only after the last byte, as a 409
    ([createUploadSession](https://learn.microsoft.com/en-us/graph/api/driveitem-createuploadsession?view=graph-rest-1.0)).
  - The simple `PUT …/content` lists only `Authorization` and `Content-Type`. `If-Match` there is not part of
    the published contract, though Q&A posts report it returning 412 in practice
    ([Q&A](https://learn.microsoft.com/en-us/answers/questions/6067588/onedrive-personal-documented-commit-time-etag-prot),
    [Q&A](https://learn.microsoft.com/en-us/answers/questions/6064574/personal-onedrive-final-if-match-semantics-for-upd)).
  - `@microsoft.graph.conflictBehavior` goes in the query string on a PUT, and defaults to `replace`
    ([driveItem](https://learn.microsoft.com/en-us/graph/api/resources/driveitem?view=graph-rest-1.0)).
  - Q&A threads also say a session's eTag is checked when the session is created, not documented as
    rechecked at the final commit.
  - So a write that must fail on a stale copy has a documented guarantee only at session creation. Dropbox's
    `update` mode is atomic at the write.
- **An upload returns the item, with `eTag` and `cTag`.** The eTag changes with metadata and content, the
  cTag with content only ([driveItem](https://learn.microsoft.com/en-us/graph/api/resources/driveitem?view=graph-rest-1.0)).
  The measured expose list includes `ETag`, so the header would be readable as well as the JSON field.
- **A download goes through another host.**
  - `GET …/content` answers `302` to a pre-authenticated URL. Microsoft's CORS page says a JavaScript app
    should not use `/content`. It should read `@microsoft.graph.downloadUrl` from the item and fetch that
    with no `Authorization` header (no preflight). The URL expires within minutes
    ([Working with CORS](https://learn.microsoft.com/en-us/onedrive/developer/rest-api/concepts/working-with-cors),
    [Download driveItem content](https://learn.microsoft.com/en-us/graph/api/driveitem-get-content?view=graph-rest-1.0)).
  - Q&A reports say some of those download hosts send no `Access-Control-Allow-Origin`
    ([Q&A](https://learn.microsoft.com/en-us/answers/questions/1573131/cross-origin-request-blocked-javascript-frontend-i)).
  - That host (`*.files.1drv.com` or `*.sharepoint.com`, depending on the account) is **not reachable from
    this environment**, and was not tried.
- **Work and school accounts may need an admin.**
  - Since November 2020, users in other tenants can't consent to a new multi-tenant app from an
    unverified publisher, when it asks for more than sign-in and profile and the tenant uses risk-based
    step-up consent. The tenant can require admin consent for every such app.
  - Publisher verification needs a Microsoft AI Cloud Partner Program (Partner One) ID and a registration
    made with a work or school account. It costs nothing
    ([Publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)).
  - Personal accounts are not affected by this.
- **Registration is free.**
  - Apps are registered in a Microsoft Entra tenant
    ([Register an app](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)).
  - Entra ID Free has no product charge, and registering apps on it costs nothing
    ([Entra ID Free](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/microsoft-entra-id-free),
    [Q&A](https://learn.microsoft.com/en-us/answers/questions/2247970/how-is-app-registration-billed-in-entra-id)).
  - Microsoft's pricing page lists a free Azure subscription as a requirement for that tier
    ([Entra pricing](https://www.microsoft.com/en-us/security/business/microsoft-entra-pricing)).
  - The audience for Kathala's use would be "Personal Microsoft accounts" only, or personal plus any
    organization ([Supported account types](https://learn.microsoft.com/en-us/security/zero-trust/develop/identity-supported-account-types)).

## Conclusion

**Measured.** From a page on `http://localhost:4173`, in Chromium 158, the following all passed CORS:
- Microsoft's token endpoint (`/consumers` and `/common`), for the authorization-code + PKCE grant and the
  refresh grant, with no secret;
- Graph's `approot`, `approot/children`, a `PUT …/content` carrying `If-Match`, `GET …/content` and
  `createUploadSession`.

Each preflight allowed exactly the headers asked for, `if-match` included, with `Access-Control-Allow-Origin: *`.
The page could read every status and JSON error, and Graph exposes `ETag`, `Location` and
`WWW-Authenticate`. The authorize endpoint takes `code_challenge` / `S256`, and `/consumers` passes them on
to `login.live.com`. **CORS is not what stands in the way.**

**OneDrive against Dropbox, for Kathala:**

| | Dropbox ([810](810-dropbox.md)) | OneDrive (this record) |
|---|---|---|
| CORS from the page | not measured; from Dropbox's docs and SDK | **measured: passes** (token, Graph, `If-Match` allowed, `ETag` exposed) |
| PKCE, no secret | yes (docs) | yes for a SPA registration (docs). Token endpoint reachable (measured); a real client not tried |
| Stays signed in | yes: an offline refresh token that does not expire | **no: 24 hours** for a browser app, not extendable (docs). Silent renewal needs third-party cookies, so on Safari or an installed phone app: a sign-in about once a day |
| App folder | `Apps/Kathala`, every account | `Apps/Kathala` for **personal accounts only**. Work/school needs `Files.ReadWrite`, the whole drive, and maybe admin consent (docs) |
| Conditional write | `update` mode at a rev, atomic (docs) | `If-Match` → 412 documented for **upload sessions**, checked at creation. On the simple PUT it is allowed by CORS (measured) but undocumented |
| Download | `files/download`, same host | `@microsoft.graph.downloadUrl` on another host, expiring in minutes; its CORS was not reachable from here |
| Registration | free Dropbox app | free Entra app registration (docs) |

**Kathala could reach OneDrive from the browser.** But a OneDrive connection would not keep a world
backed up unattended the way Dropbox does. The 24-hour limit on a browser app's refresh token alone
breaks the automatic sync built in #808: the day after connecting, backup would pause until the person
signed in again. The app-folder scope also limits the clean case to personal Microsoft accounts.

**What one real check with a real app registration would settle.** A free Entra registration, platform
"Single-page application", audience personal accounts, redirect `http://localhost:4173/`, scope
`Files.ReadWrite.AppFolder offline_access`, and one personal account:
1. the code redeemed from the page with no secret, and the `refresh_token`'s real lifetime: does a refresh
   after 24 hours fail with `AADSTS700084`?
2. whether the same redemption from a registration of another type fails with `AADSTS9002326`;
3. `approot` creating `Apps/Kathala`;
4. `PUT …/content` with a stale `If-Match`: 412 or overwrite? With `@microsoft.graph.conflictBehavior=fail`
   on a new file: 409?
5. `GET …/content` from the page: does Chromium follow the 302? Does the download host send
   `Access-Control-Allow-Origin`? And the same through `@microsoft.graph.downloadUrl`;
6. the same in Safari or WebKit, where the silent renewal is expected to fail.
