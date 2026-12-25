// The artifact and preview viewers as p (kit-273, dashboard-shell@2 §6): opened over the page they were opened from,
// at the version, page and route they show; the version, page and route written in place; old heads rewritten.
// Ports: +0/+1..25 lib/kit.mjs's; +62..79 the laptop's relays (DEVTEAM_RELAY_PORTS)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PORTS, dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST, OWN_MESSAGES, fakeApp } from './lib/dashboard-page.mjs';
import { devtoolsOf, tabsOf } from './lib/dashboard-library-fixture.mjs';

const J = JSON.stringify;
const RELAY_ENV = { DEVTEAM_RELAY_PORTS: `${PORTS + 62}-${PORTS + 79}` };
const SLUG = 'link-pages', W = 'kit-9-draft';
// a page of the artifact: what it is (its version and page) in its title, and links to the other pages at the top left
// (b.html has none where its link to itself would be: a second press there does nothing)
const page = (v, name) => `<!doctype html><html><head><meta charset="utf-8"><title>${v} · ${name}</title>
<style>body{margin:0}a{display:block;width:300px;height:60px}</style></head><body>
${name === 'b.html' ? '<p style="height:60px;margin:0">b</p>' : `<a id="to-b" href="${name.startsWith('docs/') ? '../' : ''}b.html">to b</a>`}<a id="to-docs" href="${name.startsWith('docs/') ? '' : 'docs/'}b.html">to docs/b</a><p id="pin-me">${v} ${name}</p></body></html>\n`;
const files = (v) => ({
  'artifact.json': J({ v: 1, title: 'Link pages', summary: 'Two pages and a folder', by: 'supervisor', for: [] }),
  'index.html': page(v, 'index.html'), 'b.html': page(v, 'b.html'), 'docs/b.html': page(v, 'docs/b.html'),
});
const put = (dir, fx) => { for (const [rel, text] of Object.entries(fx)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); } };
// The preview's app: / and /settings; told by the test (from the top window) where to go, it goes, as a link would;
// told to burst, it moves to n routes in one task, each said to its lens at once (a popstate, which the lens listens for).
// What the dashboard tells its lens, the app hears on its parent (the lens, its own origin) and tells the test (heard).
const APP = `<!doctype html><title>App</title><p id="url"></p><script>
document.getElementById('url').textContent = location.pathname + location.search;
parent.addEventListener('message', (e) => { if (e.source === parent.parent) top.postMessage({ own: 'heard', data: e.data }, '*'); });
addEventListener('message', (e) => { if (e.source === top && e.data && e.data.own === 'go') location.href = e.data.to; });
addEventListener('message', (e) => { if (e.source === top && e.data && e.data.own === 'burst') for (let i = 0; i < e.data.n; i++) { history.replaceState(null, '', '/settings?i=' + i); dispatchEvent(new PopStateEvent('popstate')); } });
top.postMessage({ own: 'app-at', at: location.pathname + location.search }, '*');
</script>`;

// The world: the fixture project with the artifact landed twice (an earlier version) and drafted in a worktree, a thread
// on its button, a preview of the app, the dashboard, Chrome and one tab
async function world(t) {
  const later = cleanup(t);
  const F = threadsFixture('viewer-links');
  later(() => F.done());
  const dir = path.join(F.old, 'docs/devteam/project/artifacts', SLUG);
  for (const v of ['v1', 'v2']) { put(dir, files(v)); F.g(['add', '-A', 'docs'], F.old); F.g(['commit', '-qm', `${SLUG} ${v}`], F.old); }
  F.g(['push', '-q', 'origin', 'main'], F.old);
  put(path.join(F.old, '.worktrees', W, 'docs/devteam/project/artifacts', SLUG), files('draft'));
  const versions = JSON.parse(F.owner(['artifact', 'versions', SLUG, '--json'])).versions;
  assert.deepEqual(versions.map((v) => v.kind), ['draft', 'landed', 'earlier'], `a draft, main's and an earlier one: ${J(versions)}`);
  const tree = versions[2].at.slice('tree:'.length);
  assert.match(tree, /^[0-9a-f]{40}$/, 'the earlier version is a tree');
  const TA = F.owner(['thread', 'new', 'This line', '--subject', J({ kind: 'artifact', slug: SLUG, at: 'main', path: 'index.html', anchor: { selector: '#pin-me', tag: 'p', text: 'v2 index.html', point: { x: 20, y: 10 } } })]).split('\n')[0].trim();
  // and one on the earlier version's (a tree's) same spot
  const TB = F.owner(['thread', 'new', 'That line, earlier', '--subject', J({ kind: 'artifact', slug: SLUG, at: `tree:${tree}`, path: 'index.html', anchor: { selector: '#pin-me', tag: 'p', text: 'v1 index.html', point: { x: 20, y: 10 } } })]).split('\n')[0].trim();
  F.owner(['artifact', 'handoff', SLUG, '--at', 'main']);
  const app = await fakeApp({}, { '/': APP, '/settings': APP });
  later(() => app.close());
  const name = /preview (\S+) /.exec(F.sup(['preview', String(app.port), '--label', 'App']))[1];
  const { dash, port } = await dashboardOnFreePort(F.old, F.env(RELAY_ENV));
  later(() => dash.stop());
  const B = `http://127.0.0.1:${port}`;
  const chrome = await openChrome();
  later(() => chrome.close());
  const dt = await devtoolsOf(chrome);
  const before = new Set(await tabsOf(dt));
  const p = await chrome.newPage();
  later(() => p.close());
  // kit-1586: in the tree a frame the page's policy refuses fails the test (kit-986). Two of this preview's are refused by
  // design, and only those pass here, by exact origin: the Library's thumbnail, which frames the app at its own port, never in
  // the policy; and the lens at its relay on the first look, opened after the page loaded, so not in its policy until it
  // reloads (the page says so). The relay is one of the ports this test gives the dashboard (RELAY_ENV)
  const refused = new Set([app.port, ...Array.from({ length: 18 }, (_, i) => PORTS + 62 + i)].map((n) => `http://127.0.0.1:${n}`));
  p.spare((v) => v.directive === 'frame-src' && refused.has(v.blocked));
  // every request the tab makes, its frames' included, over a second DevTools connection of its own (the page's helper
  // keeps no events): what reqs.list holds since reqs.mark()
  const target = (await (await fetch(`${dt}/json/list`)).json()).find((x) => x.type === 'page' && !before.has(x.id));
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('the request recorder could not reach the page')); });
  const reqs = { list: [], mark() { this.list = []; } };
  ws.onmessage = (m) => { const o = JSON.parse(m.data); if (o.method === 'Network.requestWillBeSent') reqs.list.push(o.params.request.url); };
  ws.send(J({ id: 1, method: 'Network.enable' }));
  later(() => { try { ws.close(); } catch {} });
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: OWN_MESSAGES });
  const soon = soonIn(p, 20000, () => dash.out());
  const loaded = "document.readyState === 'complete' && !document.querySelector('main.waiting') && typeof DATA !== 'undefined' && !!DATA";
  // a fresh document at a head (from about:blank, so a head that differs only in its hash loads anew); the length it arrived with
  const go = async (head) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `${B}/${head}` });
    await soon(loaded, `${head}: the page with its data`);
    return p.ev('history.length');
  };
  return { F, p, soon, go, B, tree, name, TA, TB, reqs };
}
const enc = (v) => encodeURIComponent(v);
// the viewer up on the artifact at a version (its frame's src under that version's folder) with its lens ready on a page
const VIEWING = "!document.getElementById('artifact-view').hidden";
const onArt = (at, page) => `${VIEWING} && TS.kind === 'artifact' && TS.slug === ${J(SLUG)} && TS.at === ${J(at)} && TS.ready && TS.path === ${J(page)}`;
const NOTE = "(document.getElementById('av-note').hidden ? null : document.getElementById('av-note').textContent)";
// p as the router reads it from a canonical head (an old head parses to a p too, marked legacy: that is none here)
const P = '(() => { const x = parseHead(location.hash, SHELL_ROUTES); return x.state && !x.legacy && x.link === undefined ? x.state.p ?? null : null; })()';

test('the viewers as p: over the page they were opened from, at the version, page and route they show', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const W0 = await world(t);
  const { F, p, soon, go, tree, name, TA, TB, reqs } = W0;
  const G = F.goal;
  const PROG = `#progress?goal=${G}&th=open`;
  const frameSrc = "document.getElementById('av-frame').getAttribute('src')";
  // a press on a page with Threads open, once the page has stopped moving: th=open slides .main's margin over --dur,
  // carrying the target from under a press read before it (p.click reads the box, then presses round trips later).
  // At rest: the panel open, no margin sliding, and the target's box read the same twice running
  const still = async (sel, what) => {
    await p.ev('window.__still = null, true');
    await soon(`(() => { const e = document.querySelector(${J(sel)}); if (!e || !document.body.classList.contains('threads-open')) return false; const b = JSON.stringify(e.getBoundingClientRect()), same = b === window.__still && !document.getAnimations().some((a) => a.transitionProperty === 'margin-right'); window.__still = b; return same; })()`, `setup: ${what} at rest`);
  };

  await t.test('DW1: from Progress, a new entry whose head keeps the page, the goal and Threads; X returns there', async () => {
    const L = await go(PROG);
    await soon("document.body.classList.contains('threads-open') && !document.getElementById('progress').hidden", 'Progress with Threads open');
    await p.ev(`(() => { const a = document.createElement('a'); a.id = 'probe-art'; a.href = '#artifact/main/${SLUG}'; a.textContent = 'the mock'; document.getElementById('progress').prepend(a); return true; })()`);
    await still('#probe-art', 'the link on Progress');
    await p.click('#probe-art');
    await soon(onArt('main', 'index.html'), 'the viewer up on main');
    assert.equal(await p.ev('location.hash'), `${PROG}&p=${enc(`artifact/main/${SLUG}`)}`);
    assert.equal(await p.ev('history.length'), L + 1, 'one new entry');
    assert.equal(await p.ev("!document.getElementById('progress').hidden && document.body.classList.contains('threads-open')"), true, 'over Progress, Threads open');
    await p.click('#av-close');
    await soon(`!(${VIEWING}) && location.hash === ${J(PROG)}`, 'closed, back on Progress with its goal and Threads');
  });

  // the frame's first link (to b.html, at its top left) pressed once the stage's frame is at rest (its box read the
  // same twice running: the bar above it can still be settling), and once more if no next page says so in 3 s
  const BOX = "JSON.stringify(document.getElementById('av-frame').getBoundingClientRect())";
  const frameLink = async (next, what) => {
    let last = null;
    await soon(`(() => { const b = ${BOX}, same = b === window.__box; window.__box = b; return same; })()`, 'setup: the stage\'s frame at rest');
    for (let i = 0; i < 2; i++) {
      last = await p.ev("(() => { const b = document.getElementById('av-frame').getBoundingClientRect(); return { x: b.left + 30, y: b.top + 20 }; })()");
      await p.clickAt(last.x, last.y);
      const end = Date.now() + 3000;
      while (Date.now() < end) { if (await p.ev(next)) return; await new Promise((r) => setTimeout(r, 100)); }
    }
    await soon(next, what);
  };
  const heads = {};
  await t.test('DW2: the version pill and the page write p in place, and each head opens cold at that version and page', async () => {
    const L = await go(`${PROG}&p=${enc(`artifact/main/${SLUG}`)}`);
    await soon(onArt('main', 'index.html'), 'the viewer up on main, cold');
    const pick = async (at) => {
      await p.click('#av-ver');
      await soon(`!document.getElementById('av-vers').hidden && document.querySelectorAll('#av-vers [role=option]').length === 3`, 'the versions listed');
      await p.click(`#av-vers [role=option][data-at="${at}"]`);
    };
    await pick(W);
    await soon(onArt(W, 'index.html'), 'the draft shown');
    assert.equal(await p.ev(P), `artifact/wt/${W}/${SLUG}`, 'the draft named in p');
    heads.wt = await p.ev('location.hash');
    assert.ok(heads.wt.startsWith(`${PROG}&p=`), heads.wt);
    await pick(`tree:${tree}`);
    await soon(onArt(`tree:${tree}`, 'index.html'), 'the earlier version shown');
    assert.equal(await p.ev(P), `artifact/tree/${tree}/${SLUG}`, 'the earlier version named in p');
    heads.tree = await p.ev('location.hash');
    // its second page, by the link in it
    await frameLink(onArt(`tree:${tree}`, 'b.html'), 'the second page');
    await soon(`${P} === ${J(`artifact/tree/${tree}/${SLUG}?path=b.html`)}`, 'the page named inside p');
    heads.treeB = await p.ev('location.hash');
    assert.equal(heads.treeB, `${PROG}&p=${enc(`artifact/tree/${tree}/${SLUG}?path=b.html`)}`);
    assert.equal(await p.ev('history.length'), L + 1, 'the picks wrote no entry; the frame\'s own link one');
    for (const [h, at, pg] of [[heads.wt, W, 'index.html'], [heads.tree, `tree:${tree}`, 'index.html'], [heads.treeB, `tree:${tree}`, 'b.html']]) {
      await go(h);
      await soon(onArt(at, pg), `${h}: cold, that version and page`);
      assert.deepEqual(await p.ev(`[location.hash, !document.getElementById('progress').hidden, document.body.classList.contains('threads-open')]`), [h, true, true], `${h}: over Progress, Threads open, the head as written`);
    }
  });

  await t.test('DW3: a version this checkout lacks, a gone draft, a bad page or version: main or the page normalised, nothing outside the folder', async () => {
    const at0 = '0'.repeat(40);
    await go(`${PROG}&p=${enc(`artifact/tree/${at0}/${SLUG}`)}`);
    await soon(`${onArt('main', 'index.html')} && ${NOTE} === 'Not that version: this is the one on main'`, 'main, saying it is not that version');
    await go(`${PROG}&p=${enc(`artifact/wt/gone-wt/${SLUG}`)}`);
    await soon(`${onArt('main', 'index.html')} && ${NOTE} === 'Not the draft: this is the one on main'`, 'main, saying it is not the draft');
    // over Progress with Threads open, and over Overview with no th: there no other writer of the head (the filters',
    // the panel's) runs before the router's own
    const OV = '#overview?';
    const bad = [
      [`${PROG}&`, `artifact/main/${SLUG}?${new URLSearchParams({ path: '../x.html' })}`, `artifact/main/${SLUG}`],
      [`${PROG}&`, `artifact/main/${SLUG}?${new URLSearchParams({ path: '%252e%252e/x.html' })}`, `artifact/main/${SLUG}`],
      [`${PROG}&`, `artifact/tree/xyz/${SLUG}`, `artifact/main/${SLUG}`],
      [OV, `artifact/main/${SLUG}?${new URLSearchParams({ path: '../x.html' })}`, `artifact/main/${SLUG}`],
    ];
    // the frame's requests (any under /artifact/), those outside the artifact's own folder, and main's index.html among them
    const arts = () => reqs.list.filter((u) => u.includes('/artifact/'));
    const outside = () => arts().filter((u) => !u.includes(`/artifact/main/${SLUG}/`));
    const firstArt = async (what) => {
      for (const t0 = Date.now(); !arts().length; await new Promise((r) => setTimeout(r, 25))) {
        if (Date.now() - t0 > 20000) throw new Error(`timed out: ${what}`);
      }
    };
    for (const [base, v, want] of bad) {
      reqs.mark();
      const L = await go(`${base}p=${enc(v)}`);
      // the frame's first request, before its page is waited for: a page outside the folder is caught at this line
      await firstArt(`${base}${v}: the frame's first request`);
      assert.deepEqual(outside(), [], `${base}${v}: no request outside the artifact's folder`);
      await soon(onArt('main', 'index.html'), `${base}${v}: main's index.html`);
      assert.deepEqual(outside(), [], `${base}${v}: still none outside the folder`);
      // (main's index.html: the folder itself, or index.html by name)
      assert.ok(arts().some((u) => new RegExp(`/artifact/main/${SLUG}/(index\\.html)?([?#]|$)`).test(u)), `${base}${v}: the recorder saw main's index.html: ${J(arts())}`);
      assert.deepEqual(await p.ev(`[location.hash, history.length, ${P}]`), [`${base}p=${enc(want)}`, L, want], `${base}${v}: normalised in place`);
    }
    // an old remote draft's head (wt/origin:…, which p can't name: opened as it stands) with a page out of its folder,
    // as pasted, encoded once, and its dots encoded: the frame on the draft's own folder, the head its old one, no page
    const OD = `origin:${W}`, ofold = `/artifact/origin/${enc(W)}/${SLUG}/`, up = '../'.repeat(4) + 'x-probe.html';
    for (const q of [`path=${up}`, `path=${enc(up)}`, `path=${enc(up.replaceAll('.', '%2e'))}`]) {
      const h = `#artifact/wt/${enc(OD)}/${SLUG}?${q}`;
      reqs.mark();
      const L = await go(h);
      // the frame's first request: the folder's, or the page out of it (at the hub's root, outside /artifact/)
      for (const t0 = Date.now(); !reqs.list.some((u) => u.includes('x-probe') || u.includes(ofold)); await new Promise((r) => setTimeout(r, 25))) {
        if (Date.now() - t0 > 20000) throw new Error(`timed out: ${h}: the frame's first request`);
      }
      const away = () => reqs.list.filter((u) => u.includes('x-probe') || (u.includes('/artifact/') && !u.includes(ofold)));
      assert.deepEqual(away(), [], `${h}: no request outside the draft's folder`);
      await soon(`${VIEWING} && AV.at === ${J(OD)} && ${frameSrc} === ${J(ofold)} && location.hash === ${J(`#artifact/wt/${enc(OD)}/${SLUG}`)}`, `${h}: the viewer on the draft's folder, the head without the page`);
      assert.deepEqual([away(), await p.ev('history.length')], [[], L], `${h}: still none outside, in place`);
    }
    await go(`${PROG}&p=${enc(`artifact/main/${SLUG}?path=docs/b.html`)}`);
    await soon(`${onArt('main', 'docs/b.html')} && ${frameSrc} === ${J(`/artifact/main/${SLUG}/docs/b.html`)}`, 'a page under a folder, cold');
  });

  await t.test('DW4: the preview from Library as p, its route written in place, sent once a cold head is ready; a foreign route dropped', async () => {
    await go('#library');
    await soon(`!!document.querySelector('[data-lib-id="preview:${name}"] .lib-title')`, 'the preview card');
    // (the Library opens with the panel remembered from Progress: th=open)
    await still(`[data-lib-id="preview:${name}"] .lib-title`, 'the preview card');
    await p.click(`[data-lib-id="preview:${name}"] .lib-title`);
    await soon(`${P} === ${J(`preview/${name}`)} && ${VIEWING}`, 'p names the preview');
    // the relay this page's own look opened is outside its policy (decision 6): loaded again, the lens is in it
    await p.send('Page.reload');
    await soon(`TS.kind === 'preview' && TS.ready && TS.route === '/'`, 'the lens ready at /');
    const L = await p.ev('history.length');
    await p.ev(`document.getElementById('pv-frame').contentWindow.frames[0].postMessage({ own: 'go', to: '/settings?tab=2' }, '*'), true`);
    await soon(`TS.route === '/settings?tab=2'`, 'the app on /settings?tab=2');
    await soon(`${P} === ${J(`preview/${name}?route=%2Fsettings%3Ftab%3D2`)}`, 'the route in p');
    const head = await p.ev('location.hash');
    assert.ok(head.startsWith('#library?') && head.endsWith(`p=${enc(`preview/${name}?route=%2Fsettings%3Ftab%3D2`)}`), `over Library, the route inside p: ${head}`);
    assert.equal(await p.ev('history.length'), L + 1, 'the app\'s own move only: p written in place');
    await go(head);
    await soon(`TS.kind === 'preview' && TS.route === '/settings?tab=2'`, 'cold: the app sent to /settings?tab=2');
    const gos = await p.ev("window.__own.filter((m) => m.own === 'heard' && m.data && m.data.type === 'go').map((m) => m.data.route)");
    assert.deepEqual(gos, ['/settings?tab=2'], 'go sent once, with that route');
    // a burst of the lens's route messages (200 in one task): the head written a few times at most (viewerHead.soon,
    // once in 200 ms, never once a message), and on the last route
    // kit-1586: the app writes through History.prototype's method, past Next's own on history (src/lib/shell-pop.ts), so both are counted
    await p.ev('window.__writes = 0, [history, History.prototype].forEach((h) => { h.replaceState = ((w) => function (...a) { window.__writes++; return w.apply(this, a); })(h.replaceState); }), true');
    await p.ev(`document.getElementById('pv-frame').contentWindow.frames[0].postMessage({ own: 'burst', n: 200 }, '*'), true`);
    await soon(`TS.route === '/settings?i=199'`, 'the burst heard, to its last route');
    await new Promise((r) => setTimeout(r, 600));
    const last = `preview/${name}?${new URLSearchParams({ route: '/settings?i=199' })}`;
    const [writes, pv] = await p.ev(`[window.__writes, ${P}]`);
    assert.ok(writes >= 1 && writes <= 3, `200 route messages wrote the head ${writes} times`);
    assert.equal(pv, last, 'the head on the last route');
    for (const r of ['https://evil.example/x', '//x']) {
      const L2 = await go(`#library?p=${enc(`preview/${name}?${new URLSearchParams({ route: r })}`)}`);
      await soon(`TS.kind === 'preview' && TS.ready && ${P} === ${J(`preview/${name}`)}`, `${r}: dropped from the head`);
      assert.deepEqual(await p.ev(`[history.length, window.__own.filter((m) => m.own === 'heard' && m.data && m.data.type === 'go').length]`), [L2, 0], `${r}: in place, never sent`);
    }
  });

  await t.test('DW5: the old heads open their viewer and become #library?p=… in place; a thread on a spot opens the viewer there', async () => {
    for (const [h, want, up] of [
      [`#artifact/main/${SLUG}`, `artifact/main/${SLUG}`, onArt('main', 'index.html')],
      [`#artifact/wt/${W}/${SLUG}`, `artifact/wt/${W}/${SLUG}`, onArt(W, 'index.html')],
      [`#preview/${name}`, `preview/${name}`, `TS.kind === 'preview' && TS.ready`],
    ]) {
      const L = await go(h);
      await soon(up, `${h}: its viewer`);
      assert.deepEqual(await p.ev('[location.hash, history.length]'), [`#library?p=${enc(want)}`, L], `${h}: #library?p=… in place`);
    }
    await go(`#talk/${TA}`);
    await soon(`${onArt('main', 'index.html')} && TL.open === ${J(TA)} && !!document.querySelector('#av-pins .tl-pin')`, 'the viewer on the thread\'s spot, its card open');
    // a thread on the earlier version opens that version, not main's
    await go(`#talk/${TB}`);
    await soon(`${onArt(`tree:${tree}`, 'index.html')} && TL.open === ${J(TB)} && !!document.querySelector('#av-pins .tl-pin')`, 'the viewer on the earlier version at the thread\'s spot, its card open');
  });
});
