// The hub on a box frames each project at its own host (box.json box: 2, project-hosts@1 in
// cloud/gateway.mjs), says plainly when a project can't have one, and keeps box: 1 and a laptop as
// they were. One server is the hub (Host hub.localhost:<G>) and the fake gateway: any other Host is a
// project's stand-in dashboard, which says where it is and answers the fleet ask.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { kit, until } from './lib/kit.mjs';
import { openChrome } from './lib/chrome.mjs';
import { FIX, defer, hello, STAND_IN, listenOn, box2, freePorts, CHROME, cardOf, hasTerminal, shown, open, menuOf } from './lib/kit-1211-hub-project-hosts.mjs';
import { cliRead } from './lib/cli-source.mjs';

const hubHtml = () => cliRead(fs.readFileSync, fs, path.join(kit, 'apps', 'hub', 'index.html'), 'utf8');
// The built hub's other files, as the gateway's asset hook serves the export (kit-1021): a regular
// file under dir, no '..' or NUL, by a type from its extension; else false, and the caller answers.
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(cliRead(fs.readFileSync, fs, file));
  return true;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// box(F): box.json's body, or null for none (404). csp: send frame-src naming F.allowed (read at each
// load) and the terminal. hold: ms every hub load after the first waits before it is answered, so the
// page that asked for it stays up meanwhile (as a slow reload leaves it). F.loads counts the hub's loads.
async function fixture(t, { box = null, csp = false, standIns = [], hold = 0 } = {}) {
  const F = { list: [], loads: 0, seen: [], asks: [], allowed: [] };
  const nonces = new Set();
  const serve = (q, s) => {
    const u = new URL(q.url, 'http://x');
    if (q.headers.host === `hub.localhost:${F.port}`) {
      if (u.pathname === '/') {
        F.loads++;
        const answer = () => {
          s.writeHead(200, { 'content-type': 'text/html', ...(csp ? { 'content-security-policy': `frame-src ${[...F.allowed, `http://term.localhost:${F.port}`].join(' ')}` } : {}) });
          s.end(hubHtml());
        };
        return void (hold && F.loads > 1 ? setTimeout(answer, hold) : answer());
      }
      if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: 'v0.57.0', instances: F.list })); }
      const b = u.pathname === '/box.json' && box ? box(F) : null;
      if (b) { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify(b)); }
      if (q.method === 'GET' && serveBuild(s, path.join(kit, 'apps', 'hub'), u.pathname)) return;
      s.writeHead(404, { 'content-type': 'application/json' });
      return s.end('{}');
    }
    if (u.pathname === '/seen') { F.seen.push({ host: u.searchParams.get('host'), hash: u.searchParams.get('hash') }); return s.end('{}'); }
    if (u.pathname === '/asked') {
      const nonce = u.searchParams.get('nonce');
      if (nonces.has(nonce)) return s.end('{"answer":null}');
      nonces.add(nonce);
      F.asks.push({ host: q.headers.host, mode: u.searchParams.get('mode') });
      return s.end('{"answer":{"ok":true}}');
    }
    s.writeHead(200, { 'content-type': 'text/html' });
    s.end(STAND_IN);
  };
  F.port = await listenOn(t, http.createServer(serve));
  for (const port of standIns) await listenOn(t, http.createServer(serve), port);
  F.at = (label) => `http://${label}.localhost:${F.port}/`;
  F.hub = (hash = '#overview') => `http://hub.localhost:${F.port}/${hash}`;
  F.seenFrom = (host) => F.seen.filter((x) => x.host === host).length;
  return F;
}
// Chrome on the hub at hub.localhost: a page that can't load it fails the test (CI's chrome jobs can).
// refused: the origin whose frame the box refuses on purpose (C2.4, C2.6). In the tree a CSP violation fails the
// test (lib/chrome.mjs, kit-986): each frame-src one that blocked exactly that origin is taken as it comes (spare)
// and counted in p.refusals, and any other stays and fails as before (kit-1092).
async function hubPage(t, url, { refused = null } = {}) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  if (refused) {
    p.refusals = 0;
    p.spare((v) => { if (v.directive !== 'frame-src' || v.blocked !== refused) return false; p.refusals += 1; return true; });
  }
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url });
  p.until = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  await p.until('the hub, loaded from hub.localhost', `document.title === 'devteam' && typeof select === 'function'`);
  return p;
}

test('box: 1 frames the port host as today (C2.1)', CHROME, async (t) => {
  const F = await fixture(t, { box: (F_) => ({ box: 1, terminal: F_.at('term'), instance: `http://{port}.localhost:${F_.port}/` }) });
  const [PA] = await freePorts(1, [F.port]);
  F.list = [hello('alpha', PA)];
  const p = await hubPage(t, F.hub());
  await p.until('the card', `document.querySelectorAll('.ov-card').length === 1`);
  assert.equal(await p.ev(hasTerminal), true, 'the Terminal tab');
  await p.ev(open('/srv/alpha'));
  await p.until("alpha's frame", `${shown} !== null`);
  assert.equal(await p.ev(shown), `http://${PA}.localhost:${F.port}/`);
  const m = await p.ev(menuOf('alpha'));
  assert.deepEqual(m.rows, [['root', '/srv/alpha'], ['port', String(PA)]], 'box: 1 still shows the port');
});

test('box: 2 without a {project} template, or with one that is not secure, is not a box (C2.2)', CHROME, async (t) => {
  for (const [why, project] of [['no {project}', (F) => F.at('alpha')], ['not secure', () => 'http://{project}.example.test/']]) {
    await t.test(why, async (tt) => {
      const F = await fixture(tt, { box: (F_) => box2(F_, { project: project(F_) }) });
      const [PA] = await freePorts(1, [F.port]);
      F.list = [hello('alpha', PA)];
      const p = await hubPage(tt, F.hub());
      await p.until('the card', `document.querySelectorAll('.ov-card').length === 1`);
      assert.equal(await p.ev(hasTerminal), false, 'no Terminal tab');
      await p.ev(open('/srv/alpha'));
      await p.until("alpha's frame", `${shown} !== null`);
      assert.equal(await p.ev(shown), `http://127.0.0.1:${PA}/`, 'a laptop address');
    });
  }
});

// a phrase per reason, as the panel says it
const REASON_WORDS = { 'not-a-label': /isn't a host name/, 'all-digits': /all digits/, reserved: /reserved/, shared: /two projects on this box are named/ };
test('box: 2: every label case of the contract; a name with no host shows a panel that says why and how to fix it (C2.3)', CHROME, async (t) => {
  const F = await fixture(t, { box: (F_) => box2(F_) });
  // each listed name, at its highest count across the cases that list it
  const cases = FIX.labelCases.filter((c) => (c.projects ?? [c.name]).includes(c.name));
  const counts = new Map();
  for (const c of cases) counts.set(c.name, Math.max(counts.get(c.name) ?? 0, (c.projects ?? [c.name]).filter((n) => n === c.name).length));
  const names = [...counts].flatMap(([n, k]) => Array(k).fill(n));
  const ports = await freePorts(names.length, [F.port]);
  const roots = names.map((_, i) => `/srv/p${i}`);
  F.list = names.map((n, i) => hello(n, ports[i], { root: roots[i] }));
  const p = await hubPage(t, F.hub());
  await p.until('a card each', `document.querySelectorAll('.ov-card').length === ${names.length}`);
  const covered = new Set();
  for (const c of cases) {
    const reason = c.expect === 'shared' ? 'shared' : c.reason;
    for (const root of roots.filter((_, i) => names[i] === c.name)) {
      await p.ev(open(root));
      const what = `${JSON.stringify(c.name)} (${root})`;
      if (c.expect === 'project') {
        await p.until(`${what}'s frame`, `${shown} !== null`);
        assert.equal(await p.ev(shown), F.at(c.name), `${what} at its host`);
        continue;
      }
      const panel = await p.ev(`(() => { const it = items.get(${JSON.stringify(root)}); const f = it.frame; return { iframe: f instanceof HTMLIFrameElement, page: f?.matches?.('section.page[role=tabpanel]') ?? false, visible: !!f?.checkVisibility?.(), text: f?.textContent ?? '', frames: [...document.querySelectorAll('#frames iframe')].filter((x) => !x.hidden).length }; })()`);
      assert.equal(panel.iframe, false, `${what}: no frame`);
      assert.deepEqual([panel.page, panel.visible, panel.frames], [true, true, 0], `${what}: a visible panel, and no frame shown`);
      assert.match(panel.text, REASON_WORDS[reason], `${what}: says ${reason}`);
      assert.match(panel.text, /settings\.md/, `${what}: says where`);
      assert.match(panel.text, /\bproject\b/, `${what}: says which setting`);
      assert.match(panel.text, /restart its dashboard/, `${what}: says what then`);
      covered.add(reason);
    }
  }
  const reasons = new Set(FIX.labelCases.flatMap((c) => (c.expect === 'shared' ? ['shared'] : c.reason ? [c.reason] : [])));
  assert.deepEqual([...covered].sort(), [...reasons].sort(), 'every reason in the fixture was seen');
  assert.deepEqual(Object.keys(REASON_WORDS).sort(), [...reasons].sort(), 'and has its words here');
  // a project with no host: its card's ⋯ says none and has no new tab; Park answers at once, with no frame
  const www = roots[names.indexOf('www')];
  await p.ev(open('\u0000overview'));
  const m = await p.ev(menuOf('www'));
  assert.deepEqual(m.rows, [['root', www], ['host', 'none']]);
  assert.deepEqual(m.buttons, ['Open its dashboard']);
  await p.ev(`closeMenu()`);
  await p.ev(`items.get(${JSON.stringify(www)}).frame?.remove(); items.get(${JSON.stringify(www)}).frame = null`);
  const started = Date.now();
  const r = await p.ev(`fleetAsk(items.get(${JSON.stringify(www)}), 'park')`);
  assert.ok(Date.now() - started < 2000, 'at once');
  assert.equal(r.ok, false);
  assert.match(r.error, /^www has no address on this box: /);
  assert.equal(await p.ev(`items.get(${JSON.stringify(www)}).frame`), null, 'no frame made to ask');
  assert.equal(F.asks.length, 0, 'no ask reached a stand-in');
});

// ----- a frame the hub's own policy refuses (box: 2's HUB_CSP, fixed until the page reloads) -----
const UNKNOWN_PANEL = 'The hub doesn\'t know this project yet: the box hasn\'t caught up with it.';
const UNKNOWN_ERROR = 'beta-app: the hub doesn\'t know this project yet; reload this page in a moment';
const REFUSED = `(() => { try { return JSON.parse(sessionStorage.getItem('devteam-hub-refused') ?? 'null'); } catch { return 'unreadable'; } })()`;
// the root's view: an iframe, or a visible panel and its text
const viewOf = (root) => `(() => { const f = items.get(${JSON.stringify(root)})?.frame; return { iframe: f instanceof HTMLIFrameElement, page: f?.matches?.('section.page[role=tabpanel]') ?? false, visible: !!f?.checkVisibility?.(), text: f?.textContent ?? '' }; })()`;
const kBtn = (k) => `[...document.querySelectorAll('#ov-body [data-k]')].find((b) => b.dataset.k === ${JSON.stringify(k)})`;
// a card's Park, confirmed (the press clears the card's last error): the time it was confirmed
async function parkCard(p, root) {
  await p.until('the Park button', `!!${kBtn(`${root}:park`)}`);
  await p.ev(`${kBtn(`${root}:park`)}.click()`);
  await p.until('the confirm, no error', `${kBtn(`${root}:park`)}?.textContent === 'Confirm park' && !flashState().list().some((x) => x.key.startsWith('fleet:'))`);
  await p.ev(`${kBtn(`${root}:park`)}.click()`);
  return Date.now();
}
const cardError = (name) => `(flashState().list().find((x) => x.key === ${JSON.stringify(`fleet:${name}`)})?.text ?? null)`;

test('box: 2: the selected tab\'s frame refused reloads the hub once, hash kept, then says the hub doesn\'t know it yet; a frame that loads drops its origin; an already refused one\'s Park answers at once (C2.4, C2.5, C2.6b)', CHROME, async (t) => {
  // the hub's loads after the first wait 1 s: the page that reloads stays up past its refused frame's load
  const F = await fixture(t, { box: (F_) => box2(F_), csp: true, hold: 1000 });
  const [PA, PB] = await freePorts(2, [F.port]);
  const beta = F.at('beta-app').replace(/\/$/, '');
  F.allowed = [F.at('alpha').replace(/\/$/, '')];
  F.list = [hello('alpha', PA), hello('beta-app', PB)];
  // C2.4
  const p = await hubPage(t, F.hub('#beta-app'), { refused: beta });
  await until(() => F.loads >= 2, 'the hub reloaded');
  await p.until('the "doesn\'t know yet" panel', `(() => { const v = ${viewOf('/srv/beta-app')}; return v.page && v.visible; })()`);
  const v = await p.ev(viewOf('/srv/beta-app'));
  assert.equal(v.iframe, false, 'no frame');
  const fl = await p.ev(`(() => { const e = flashState().list().find((x) => x.key.startsWith('frame:')); return e ? { text: e.text, detail: e.detail, action: e.action ? e.action.label : null } : null; })()`);
  assert.match(fl?.detail ?? '', /doesn't know this project yet/);
  assert.equal(fl?.action, 'Reload');
  assert.equal(fl?.detail, UNKNOWN_PANEL, `the flash's words: ${fl?.text} ${fl?.detail}`);
  assert.equal(fl?.text, 'beta-app');
  assert.equal(await p.ev('location.hash'), '#beta-app', 'the hash kept');
  assert.equal(F.loads, 2, 'reloaded once');
  assert.ok(p.refusals > 0, 'the frame was refused by the policy');
  assert.deepEqual(await p.ev(REFUSED), [beta], 'the origin kept for the reload');
  await pause(12000);
  assert.equal(F.loads, 2, 'and not again, past a draw');
  assert.deepEqual(await p.ev(REFUSED), [beta], 'the origin still kept while refused');
  assert.equal(await p.ev(viewOf('/srv/beta-app') + '.page'), true, 'still the panel');
  // C2.5: the box catches up; the frame loads and its origin is dropped
  F.allowed = [F.at('alpha'), F.at('beta-app')].map((u) => u.replace(/\/$/, ''));
  const seen = F.seenFrom(`beta-app.localhost:${F.port}`);
  await p.ev('location.reload()').catch(() => {});
  await until(() => F.loads === 3, 'the test\'s reload');
  await until(() => F.seenFrom(`beta-app.localhost:${F.port}`) > seen, 'beta-app\'s frame loaded from its host');
  await p.until('the origin dropped', `(() => { const r = ${REFUSED}; return Array.isArray(r) && !r.includes(${JSON.stringify(beta)}); })()`);
  // refused again: exactly one more automatic reload
  F.allowed = [F.at('alpha').replace(/\/$/, '')];
  await p.ev('location.reload()').catch(() => {});
  await until(() => F.loads >= 5, 'the hub reloaded once more');
  await p.until('the panel again', `(() => { const v = ${viewOf('/srv/beta-app')}; return v.page && v.visible; })()`);
  await pause(3000);
  assert.equal(F.loads, 5, 'the test\'s reload and the hub\'s one');
  // C2.6b: from the panel, the Overview, then beta-app's Park: the error at once, no frame, no reload
  await p.ev(open('\u0000overview'));
  await p.until('the cards', `!document.getElementById('overview').hidden && ${cardOf('beta-app')} !== undefined`);
  const at = await parkCard(p, '/srv/beta-app');
  await p.until('the error', `${cardError('beta-app')} === ${JSON.stringify(UNKNOWN_ERROR)}`);
  assert.ok(Date.now() - at < 3000, `within 3 s (${Date.now() - at} ms)`);
  assert.equal(await p.ev(`document.querySelector('#frames iframe[title="beta-app"]')`), null, 'no frame made to ask');
  assert.equal(F.loads, 5, 'no reload');
  assert.equal(F.asks.length, 0, 'no ask reached a stand-in');
});

test('box: 2: a hidden frame refused (the Overview\'s Park) shows the card\'s error and never reloads (C2.6)', CHROME, async (t) => {
  const F = await fixture(t, { box: (F_) => box2(F_), csp: true });
  const [PA, PB] = await freePorts(2, [F.port]);
  F.allowed = [F.at('alpha').replace(/\/$/, '')];
  F.list = [hello('alpha', PA), hello('beta-app', PB)];
  const p = await hubPage(t, F.hub(), { refused: F.at('beta-app').replace(/\/$/, '') });
  await p.until('the cards', `document.querySelectorAll('.ov-card').length === 2`);
  const at = await parkCard(p, '/srv/beta-app');
  await p.until('the error', `${cardError('beta-app')} === ${JSON.stringify(UNKNOWN_ERROR)}`);
  assert.ok(p.refusals > 0, 'the frame made to ask was refused by the policy');
  assert.ok(Date.now() - at < 5000, `at once, not after 20 s (${Date.now() - at} ms)`);
  await pause(3000);
  assert.equal(F.loads, 1, 'no reload');
  assert.equal(await p.ev('location.hash'), '#overview');
  assert.deepEqual(await p.ev(`${REFUSED} ?? []`), [], 'nothing kept for a reload');
  assert.equal(F.asks.length, 0, 'no ask reached the stand-in');
  assert.equal(await p.ev(`items.get('/srv/beta-app').frame`), null, 'the frame made to ask is gone');
  // refused again on a later Park: the error again
  await parkCard(p, '/srv/beta-app');
  await p.until('the error again', `${cardError('beta-app')} === ${JSON.stringify(UNKNOWN_ERROR)}`);
  assert.equal(F.loads, 1, 'still no reload');
});
