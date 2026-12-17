const http = require('node:http');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const OUT = process.argv[2]; const served = [];
const b64u = b => b.toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const verifier = b64u(crypto.randomBytes(48));
const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
const CID = '00000000-0000-0000-0000-000000000000';
const RED = 'http://localhost:4173/';
const SCOPE = 'Files.ReadWrite.AppFolder offline_access';
const G = 'https://graph.microsoft.com/v1.0/me/drive/special';
const auth = { Authorization: 'Bearer not-a-token' };
const cases = [];
for (const t of ['consumers','common']) {
  const url = `https://login.microsoftonline.com/${t}/oauth2/v2.0/token`;
  cases.push({ name: `token-${t}-authcode`, url, method: 'POST', form: { client_id: CID, grant_type: 'authorization_code', code: 'fake-code', redirect_uri: RED, code_verifier: verifier, scope: SCOPE } });
  cases.push({ name: `token-${t}-refresh`, url, method: 'POST', form: { client_id: CID, grant_type: 'refresh_token', refresh_token: 'fake-refresh-token', scope: SCOPE } });
}
cases.push({ name: 'graph-approot', url: `${G}/approot`, method: 'GET', headers: auth });
cases.push({ name: 'graph-children', url: `${G}/approot/children`, method: 'GET', headers: auth });
cases.push({ name: 'graph-put', url: `${G}/approot:/Thaw.pwk:/content`, method: 'PUT', headers: { ...auth, 'Content-Type': 'application/octet-stream', 'If-Match': '"{00000000-0000-0000-0000-000000000000},1"' }, body: '{"fake":true}' });
cases.push({ name: 'graph-get-content', url: `${G}/approot:/Thaw.pwk:/content`, method: 'GET', headers: auth });
cases.push({ name: 'graph-upload-session', url: `${G}/approot:/big.pwk:/createUploadSession`, method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }) });

(async () => {
  const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); served.push(q.method + ' ' + q.url); r.end('<!doctype html><title>blank</title>'); });
  await new Promise(r => server.listen(4173, 'localhost', r));
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const ctx = await browser.newContext({ ignoreHTTPSErrors: false });
  const page = await ctx.newPage();
  const consoleMsgs = [];
  page.on('console', m => consoleMsgs.push({ type: m.type(), text: m.text(), url: m.location().url }));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  const net = [];
  const ev = n => cdp.on(n, p => net.push({ event: n, ...p }));
  ['Network.requestWillBeSent','Network.responseReceived','Network.loadingFailed','Network.requestWillBeSentExtraInfo','Network.responseReceivedExtraInfo'].forEach(ev);
  await page.goto('http://localhost:4173/');
  const results = [];
  for (const c of cases) {
    const before = consoleMsgs.length;
    const r = await page.evaluate(async c => {
      const init = { method: c.method, headers: c.headers || {} };
      if (c.form) init.body = new URLSearchParams(c.form);
      else if (c.body) init.body = c.body;
      try {
        const res = await fetch(c.url, init);
        const headers = {}; res.headers.forEach((v, k) => headers[k] = v);
        return { ok: true, status: res.status, readableHeaders: headers, body: await res.text() };
      } catch (e) { return { ok: false, error: `${e.name}: ${e.message}` }; }
    }, c);
    await page.waitForTimeout(300);
    results.push({ name: c.name, method: c.method, url: c.url, requestHeaders: c.headers || { 'Content-Type': 'application/x-www-form-urlencoded (URLSearchParams body)' }, ...r, console: consoleMsgs.slice(before) });
  }
  await page.waitForTimeout(500);
  const meta = { date: new Date().toISOString(), browser: `Chromium ${browser.version()}`, origin: 'http://localhost:4173', code_verifier: verifier, code_challenge: challenge, servedByLocalServer: served, note: 'Only Chromium was available; Firefox and WebKit were not tested.' };
  fs.writeFileSync(`${OUT}/browser-results.json`, JSON.stringify({ meta, results }, null, 2));
  // network: summarise per request id
  const byId = {};
  for (const e of net) { (byId[e.requestId] ||= []).push(e); }
  const lines = [`# DevTools Network.* events, ${meta.date}, ${meta.browser}, page ${meta.origin}`, ''];
  for (const [id, es] of Object.entries(byId)) {
    const sent = es.find(e => e.event === 'Network.requestWillBeSent');
    if (!sent || sent.request.url.startsWith('http://localhost')) continue;
    lines.push(`## ${sent.request.method} ${sent.request.url}`);
    for (const e of es) {
      if (e.event === 'Network.requestWillBeSentExtraInfo') {
        const h = e.headers; lines.push(`  request headers on the wire: ${Object.keys(h).filter(k => /^(origin|access-control|authorization|if-match|content-type|:method)$/i.test(k)).map(k => `${k}: ${k.toLowerCase()==='authorization' ? h[k] : h[k]}`).join(' | ')}`);
      } else if (e.event === 'Network.responseReceivedExtraInfo') {
        const h = e.headers; lines.push(`  response ${e.statusCode}: ${Object.keys(h).filter(k => /^(access-control|www-authenticate|vary|location)/i.test(k)).map(k => `${k}: ${h[k]}`).join(' | ')}`);
      } else if (e.event === 'Network.responseReceived') {
        lines.push(`  responseReceived: status ${e.response.status}, type ${e.type}`);
      } else if (e.event === 'Network.loadingFailed') {
        lines.push(`  loadingFailed: ${e.errorText}${e.corsErrorStatus ? ' corsError ' + JSON.stringify(e.corsErrorStatus) : ''}`);
      }
    }
    lines.push('');
  }
  // preflights: CDP reports them as separate requestIds of type Preflight in recent Chromium
  const pf = net.filter(e => e.event === 'Network.responseReceived' && e.type === 'Preflight');
  lines.push(`Preflight responses (Network.responseReceived, type Preflight): ${pf.length} — ${pf.map(e => e.response.status + ' ' + e.response.url).join('; ')}`);
  lines.push(`Network.loadingFailed events: ${net.filter(e => e.event === 'Network.loadingFailed').length}`);
  lines.push(`Console messages: ${consoleMsgs.length}`); consoleMsgs.forEach(m => lines.push(`  [${m.type}] ${m.text}  (${m.url})`));
  fs.writeFileSync(`${OUT}/browser-network.txt`, lines.join('\n') + '\n');
  await browser.close(); server.close();
})();
