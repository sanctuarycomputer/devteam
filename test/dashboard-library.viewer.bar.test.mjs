import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryFixture } from './lib/kit.mjs';
import './lib/chrome.mjs';
import { BAR, CHROME, ERRORS, FILE, LIST_OPEN, OPTS, READS_INIT, START_INIT, VERS, VERS_TITLE, VERS_WT, VIEWING, backTo, cardTitle, frameIs, libraryMergeInit, libraryOn, liveThumb, oneChrome, polls, shown, sleep, tokenColor, versOn } from './lib/dashboard-library-fixture.mjs';

// the file's one Chrome closes when the file ends
after(() => FILE.chrome?.close());

test('the viewer bar: its sizes and order', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go } = await versOn(t);
  await go(`#library?p=${encodeURIComponent(`artifact/main/${VERS}`)}`);
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && document.getElementById('av-title').textContent === ${JSON.stringify(VERS_TITLE)} && ${shown('av-pub')}`, 'the landed version in the viewer, with its tile');
  const m = await p.ev(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), bar = r('.av-bar');
    return { bar: bar.height, ver: r('#av-ver').height, badge: r('#av-kind').height, kind: document.getElementById('av-kind').matches('span.badge'), icon: !!document.querySelector('.av-bar > i.av-kind.icon-layout-dashboard:first-child'),
      pills: ['#av-reload', '#av-pub', '#av-tab', '#av-close'].map((s) => ({ s, h: r(s).height, x: r(s).left })), edge: bar.right - r('#av-close').right, title: r('#av-title').right, ver2: r('#av-ver').left }; })()`);
  assert.equal(m.bar, 41, '.av-bar is --head-h tall');
  assert.equal(m.kind, true, 'the kind badge');
  assert.equal(m.icon, true, 'the kind\'s icon first');
  assert.equal(m.ver, m.badge, '#av-ver is a badge\'s height');
  for (const x of m.pills) assert.equal(x.h, 20, `${x.s} is 20 tall`);
  assert.deepEqual([...m.pills].sort((a, b) => a.x - b.x).map((x) => x.s), ['#av-reload', '#av-pub', '#av-tab', '#av-close'], 'Reload, the tile, open in a tab, close');
  assert.ok(m.edge >= 0 && m.edge <= 16, `close at the bar's right (${m.edge}px in)`);
  assert.ok(m.ver2 >= m.title, 'the pill after the title');
  // off a box: the recorded state, disabled, saying why
  assert.deepEqual(await p.ev("(() => { const b = document.getElementById('av-pub'); return [b.tagName, b.disabled, b.textContent.trim(), /cloud box/.test(b.title)]; })()"), ['BUTTON', true, 'Not public', true]);
  // open in a tab and close: one hover rule
  await p.send('DOM.enable');
  await p.send('CSS.enable');
  const { root } = await p.send('DOM.getDocument', { depth: 0 });
  const hover = async (sel) => {
    const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    await p.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    // a button's background has a .12s transition, which runs on the page's frames: a loaded runner can draw none
    // for longer than any sleep (kit-1263). So the color is read once no background transition runs on it, in the
    // same evaluation: the hover's end value, never one on the way
    return soon(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), c = getComputedStyle(e).backgroundColor;
      return !e.getAnimations().some((a) => a.transitionProperty === 'background-color') && c; })()`, `${sel} under :hover, its background at rest`);
  };
  const [tab, close] = [await hover('#av-tab'), await hover('#av-close')];
  assert.equal(tab, close, 'the same background under :hover');
  assert.notEqual(tab, 'rgba(0, 0, 0, 0)', 'a hover background');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('the version pill: the versions, an earlier one read-only, Escape closes only the list', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go, made } = await versOn(t);
  const [, , mid, oldest] = made.versions;
  await go('#library');
  await soon(`!!document.querySelector(${JSON.stringify(cardTitle(VERS))})`, 'the card');
  await p.click(cardTitle(VERS));
  await soon(frameIs(`/artifact/wt/${VERS_WT}/${VERS}/`), 'the draft in the viewer');
  assert.equal(await p.ev("document.getElementById('av-where').textContent"), `Draft · live in ${VERS_WT}`);
  assert.equal(await p.ev("getComputedStyle(document.getElementById('av-ver')).color"), await tokenColor(p, '--amber-fg'), 'amber');
  assert.equal(await p.ev("document.querySelector('#av-ver > #av-where') !== null && document.getElementById('av-ver').matches('button.badge.ver-pill')"), true);
  assert.equal(await p.ev("document.getElementById('av-vers').getAttribute('role')"), 'listbox');
  assert.equal(await p.ev(LIST_OPEN), false, 'the list closed at first');
  await p.click('#av-ver');
  await soon(`${LIST_OPEN} && ${OPTS}.length === 4`, 'the versions listed');
  const opts = await p.ev(OPTS);
  assert.deepEqual(opts.map((o) => o.at), [VERS_WT, 'main', mid.at, oldest.at], 'drafts, landed, earlier');
  const day = await p.ev(`new Date(${JSON.stringify(made.versions[0].time)}).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })`);
  assert.equal(opts[0].text, `Draft · live in ${VERS_WT} · ${day}`);
  assert.match(opts[1].text, /^Landed on main · \S/);
  assert.ok(opts[3].text.endsWith(` · ${oldest.commit.slice(0, 7)}`), `an earlier one by its date and short commit: ${opts[3].text}`);
  // the oldest: read-only
  await p.click(`#av-vers [data-at="${oldest.at}"]`);
  await soon(frameIs(`/artifact/tree/${oldest.tree}/${VERS}/`), 'the oldest in the frame');
  const ro = { title: VERS_TITLE, where: opts[3].text, note: `Showing ${opts[3].text}, read-only`, reload: false, pub: false, list: false };
  assert.deepEqual(await p.ev(BAR), ro, 'read-only: the note, no Reload, no tile');
  // ⋯ on an earlier version (a tree, never published): main's is what goes up, never "the published version"
  assert.deepEqual(await p.ev(MORE), [['Make public', null, null, true]], '⋯ on an earlier version');
  assert.match((await p.ev(MORE_WHY))[0], /^Only the version landed on main can be made public/);
  await polls(p, soon);
  assert.deepEqual(await p.ev(BAR), ro, 'two polls on, the title is still the artifact\'s');
  // the landed one: Reload again
  await p.click('#av-ver');
  await soon(`${LIST_OPEN} && ${OPTS}.length === 4`, 'the list again');
  await p.click('#av-vers [data-at="main"]');
  await soon(frameIs(`/artifact/main/${VERS}/`), 'main\'s in the frame');
  const b = await p.ev(BAR);
  assert.deepEqual([b.title, b.note, b.reload, b.pub, b.list], [VERS_TITLE, null, true, true, false], 'Reload and the tile back, no note');
  assert.equal(b.where, opts[1].text, 'Landed on main, with its date');
  assert.equal(await p.ev('window.__versReads'), 1, 'the versions read once per open');
  // Escape with the list open closes the list, never the viewer
  await p.click('#av-ver');
  await soon(LIST_OPEN, 'the list open');
  await p.key('Escape');
  await soon(`!${LIST_OPEN}`, 'Escape closed the list');
  await sleep(500);
  assert.equal(await p.ev(VIEWING), true, 'the viewer stays');
  // a click outside closes it too
  await p.click('#av-ver');
  await soon(LIST_OPEN, 'the list open');
  await p.click('#av-title');
  await soon(`!${LIST_OPEN}`, 'a click outside closed the list');
  assert.equal(await p.ev(VIEWING), true);
  // a versions read that fails says so
  await p.click('#av-close');
  await soon(`!${VIEWING}`, 'closed');
  await p.ev('window.__versFail = true');
  await p.click(cardTitle(VERS));
  await soon(frameIs(`/artifact/wt/${VERS_WT}/${VERS}/`), 'the draft again');
  await p.click('#av-ver');
  await soon(`!${LIST_OPEN} && flashState().list().some((e) => e.key === ${JSON.stringify(`versions:${VERS}`)} && e.text === 'Versions could not be read')`, 'the failure said, in a flash, the list closed');
  assert.equal(await p.ev('window.__versReads'), 2, 'a new open reads them again');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a list open when the viewer closes holds no Escape', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go } = await versOn(t);
  await go('#library');
  await soon(`!!document.querySelector(${JSON.stringify(cardTitle(VERS))})`, 'the card');
  await p.click(cardTitle(VERS));
  await soon(frameIs(`/artifact/wt/${VERS_WT}/${VERS}/`), 'the draft in the viewer');
  await p.click('#av-ver');
  await soon(`${LIST_OPEN} && ${OPTS}.length === 4`, 'the list open');
  await backTo(p, soon, await p.ev('location.hash'), '#library', 'the viewer closed by Back', `!${VIEWING} && location.hash.startsWith('#library')`);
  assert.equal(await p.ev(LIST_OPEN), false, 'the list closed with it');
  // the page's own Escape listeners hear the next Escape
  await p.ev("window.__esc = 0; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__esc++; }); document.activeElement?.blur?.(); true");
  await p.key('Escape');
  await soon('window.__esc === 1', 'the page heard Escape');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// the viewer's ⋯ menu (the owner's Make public, 2026-11-30): [label, href, target, disabled] per item, and each
// disabled one's reason; null while ⋯ isn't drawn
const MORE = `(() => { const b = document.getElementById('av-more'); if (!b || !b.getClientRects().length) return null;
  return [...document.querySelectorAll('#av-more-menu > a, #av-more-menu > button')].map((e) => [e.textContent.trim(), e.getAttribute('href'), e.getAttribute('target'), !!e.disabled]); })()`;
const MORE_WHY = "[...document.querySelectorAll('#av-more-menu > .av-more-why')].map((e) => e.textContent.trim())";
const moreIs = (items) => `JSON.stringify(${MORE}) === ${JSON.stringify(JSON.stringify(items))}`;
// ⋯ opened by a click, its items there and on top
async function moreOpen(p, soon) {
  if (await p.ev("document.getElementById('av-more-menu').hidden")) await p.click('#av-more');
  await soon(`${shown('av-more-menu')} && document.getElementById('av-more').getAttribute('aria-expanded') === 'true'`, '⋯ open');
  const hit = await p.ev(`[...document.querySelectorAll('#av-more-menu > a, #av-more-menu > button')].every((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e; })`);
  assert.equal(hit, true, "⋯'s items are on top");
}

test('the Public tile (box)', { ...CHROME, timeout: 300000 }, async (t) => {
  // kit-1007 (row B): the box here is the fixture's proxy, which passes the dashboard's headers through as they are,
  // where the gateway adds the public name to an artifact's frame-ancestors: so the artifact in the viewer's frame
  // (sandboxed, an opaque origin) is refused by its own frame-ancestors, which Audits names by the box page's
  // origin. That refusal, by exactly that origin and directive, is spared; any other still fails
  const { p, soon, go, made, port, box: header } = await versOn(t, { box: (m, port) => ({ kit92: { root: m.root, port, artifacts: {} } }),
    spare: (v, port) => v.directive === 'frame-ancestors' && v.blocked === `http://4321.box.localhost:${port}/` });
  const [, landed, mid] = made.versions;
  const publish = `http://box.localhost:${port}/public/publish?port=4321&slug=${VERS}`;
  const unpublish = `http://box.localhost:${port}/public/unpublish?port=4321&project=kit92&slug=${VERS}`;
  const rec = (tree) => ({ tree, at: new Date(Date.now() - 3600e3).toISOString(), channel: 'dashboard' });
  const TILE = `(() => { const e = document.getElementById('av-pub'); if (!e || !e.getClientRects().length) return null;
    return { tag: e.tagName, text: e.textContent.trim(), href: e.getAttribute('href'), target: e.getAttribute('target'), disabled: !!e.disabled, h: e.getBoundingClientRect().height }; })()`;
  const tileColor = "getComputedStyle(document.getElementById('av-pub')).color";
  await go(`#library?p=${encodeURIComponent(`artifact/main/${VERS}`)}`);
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && ${shown('av-pub')}`, 'the landed version, with its tile');
  const set = async (served, published) => { header.kit92.artifacts = served; await p.ev(`window.__fx.published = ${JSON.stringify(published)}`); };
  const link = (text, href) => ({ tag: 'A', text, href, target: '_blank', disabled: false, h: 20 });
  // public, nothing to update: Public (green), the unpublish page
  await set({ [VERS]: landed.tree }, rec(landed.tree));
  await soon(`JSON.stringify(${TILE}) === ${JSON.stringify(JSON.stringify(link('Public', unpublish)))}`, 'public');
  assert.equal(await p.ev(tileColor), await tokenColor(p, '--green-fg'), 'green');
  // ⋯ says it in words: no Make public while it is public at main's version
  const pageUrl = `http://public.box.localhost:${port}/kit92/${VERS}/`;
  await soon(moreIs([['Copy public link', null, null, false], ['Unpublish', unpublish, '_blank', false]]), '⋯: public');
  assert.equal(await p.ev("!!document.querySelector('#av-pub i.icon-globe')"), true, 'with a globe');
  // public, main moved on: the update menu
  await set({ [VERS]: mid.tree }, rec(landed.tree));
  await soon(`${TILE}?.text === 'Public · update available'`, 'public with an update');
  assert.deepEqual(await p.ev(TILE), { tag: 'BUTTON', text: 'Public · update available', href: null, target: null, disabled: false, h: 20 });
  assert.equal(await p.ev(tileColor), await tokenColor(p, '--amber-fg'), 'amber');
  assert.equal(await p.ev(shown('av-pub-menu')), false, 'its menu closed');
  await p.click('#av-pub');
  await soon(shown('av-pub-menu'), 'its menu');
  const entries = "[...document.querySelectorAll('#av-pub-menu a')].map((a) => [a.textContent.trim(), a.getAttribute('href'), a.target])";
  assert.deepEqual(await p.ev(entries), [['Update to main\'s version', publish, '_blank'], ['Unpublish', unpublish, '_blank']]);
  assert.deepEqual(await p.ev(MORE), [['Update to main\'s version', publish, '_blank', false], ['Copy public link', null, null, false], ['Unpublish', unpublish, '_blank', false]], '⋯: the same links');
  assert.equal(await p.ev("document.querySelector('#av-more-menu [data-copy]').dataset.copy"), pageUrl, 'Copy public link copies the public address');
  await polls(p, soon);
  assert.equal(await p.ev(shown('av-pub-menu')), true, 'a poll leaves the open menu');
  await p.click('#av-title');
  await soon(`!${shown('av-pub-menu')}`, 'a click outside closes it');
  // recorded but not served: Not public (amber), the publish page
  await set({}, rec(landed.tree));
  await soon(`JSON.stringify(${TILE}) === ${JSON.stringify(JSON.stringify(link('Not public', publish)))}`, 'not live');
  assert.equal(await p.ev(tileColor), await tokenColor(p, '--amber-fg'), 'amber');
  await soon(moreIs([['Make public', publish, '_blank', false]]), '⋯: not live, Make public puts it up again');
  // never published: Not public, the publish page
  await set({}, null);
  await soon(`JSON.stringify(${TILE}) === ${JSON.stringify(JSON.stringify(link('Not public', publish)))} && ${tileColor} !== ${JSON.stringify(await tokenColor(p, '--amber-fg'))}`, 'none');
  await soon(moreIs([['Make public', publish, '_blank', false]]), '⋯: never published, Make public');
  await moreOpen(p, soon);
  await p.click('#av-title');
  await soon(`!${shown('av-more-menu')}`, 'a click outside closes ⋯');
  // a draft has none
  await go(`#library?p=${encodeURIComponent(`artifact/wt/${VERS_WT}/${VERS}`)}`);
  await soon(`${frameIs(`/artifact/wt/${VERS_WT}/${VERS}/`)} && document.getElementById('av-title').textContent === ${JSON.stringify(VERS_TITLE)}`, 'the draft');
  await polls(p, soon);
  assert.equal(await p.ev(TILE), null, 'no tile on a draft');
  // ⋯ keeps Make public, disabled, saying why
  assert.deepEqual(await p.ev(MORE), [['Make public', null, null, true]], '⋯ on a draft');
  assert.match((await p.ev(MORE_WHY))[0], /landed on main/);
  assert.deepEqual(await p.ev(ERRORS), []);
});

// The owner's ask (2026-11-30): on a viewer tab (/view/artifact/<slug>, which reads no /api/data) there was no way to
// publish: the tile was drawn only in the dashboard. Now /api/view carries the record and the project, the gateway its
// served map, and ⋯ has Make public; the tile is there too.
test("a viewer tab's ⋯: Make public, Update, Unpublish (box)", { ...CHROME, timeout: 300000 }, async (t) => {
  // kit-1007 (row B), as the Public tile's: the artifact's own frame-ancestors refusal by the box page's origin, spared
  const { p, soon, at, made, port, box: header } = await versOn(t, { box: (m, port) => ({ kit92: { root: m.root, port, artifacts: {} } }),
    spare: (v, port) => v.directive === 'frame-ancestors' && v.blocked === `http://4321.box.localhost:${port}/` });
  const [, landed, mid] = made.versions;
  const publish = `http://box.localhost:${port}/public/publish?port=4321&slug=${VERS}`;
  const unpublish = `http://box.localhost:${port}/public/unpublish?port=4321&project=kit92&slug=${VERS}`;
  const rec = (tree) => ({ tree, at: new Date(Date.now() - 3600e3).toISOString(), channel: 'dashboard' });
  await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}` });
  // kit-1119: index.html's VIEWER is a page global; the app's is shell state (viewer(), APPS.md "The shell's cycle"), not on
  // window. The page's path is the same sign that this is a viewer tab (the app's viewer() reads it), and frameIs says it ran
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && location.pathname === '/view/artifact/${VERS}'`, 'the viewer tab on main');
  // the server's part: the record and this project and checkout, on /api/view
  const view = await p.ev(`fetch('/api/view?kind=artifact&slug=${VERS}&at=main').then((r) => r.json()).then((j) => [j.public, 'published' in j, j.main_tree])`);
  assert.deepEqual(view, [{ project: 'kit92', root: made.root }, true, landed.tree]);
  // never published: Make public, the gateway's confirm page in a new tab; the tile beside it
  await soon(moreIs([['Make public', publish, '_blank', false]]), '⋯: Make public');
  assert.equal(await p.ev("document.getElementById('av-pub')?.textContent.trim()"), 'Not public', 'the tile');
  await moreOpen(p, soon);
  assert.equal(await p.ev("document.querySelector('#av-more-menu a').rel"), 'noopener noreferrer');
  await p.click('#av-title');
  await soon(`!${shown('av-more-menu')}`, 'a click outside closes ⋯');
  // public at an older tree, recorded: Update to main's version and Unpublish
  header.kit92.artifacts = { [VERS]: mid.tree };
  await p.ev(`window.__fx.published = ${JSON.stringify(rec(mid.tree))}`);
  await soon(moreIs([['Update to main\'s version', publish, '_blank', false], ['Copy public link', null, null, false], ['Unpublish', unpublish, '_blank', false]]), '⋯: an update');
  // Escape closes only ⋯, never the viewer
  await moreOpen(p, soon);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await soon(`!${shown('av-more-menu')}`, 'Escape closes ⋯');
  assert.equal(await p.ev(VIEWING), true, 'the viewer stays');
  // a draft: Make public disabled, saying why
  await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}?at=${VERS_WT}` });
  await soon(`${frameIs(`/artifact/wt/${VERS_WT}/${VERS}/`)} && ${moreIs([['Make public', null, null, true]])}`, '⋯ on a draft');
  assert.match((await p.ev(MORE_WHY))[0], /landed on main/);
  // a tree a link opened: the published one says so (the box serves it), any other is only an earlier version
  const oldest = made.versions[3];
  for (const [tree, why] of [[mid.tree, /^This is the published version/], [oldest.tree, /^Only the version landed on main/]]) {
    await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}?at=tree:${tree}` });
    await soon(`${frameIs(`/artifact/tree/${tree}/${VERS}/`)} && ${moreIs([['Make public', null, null, true]])}`, `⋯ on tree ${tree.slice(0, 7)}`);
    assert.match((await p.ev(MORE_WHY))[0], why);
  }
  assert.deepEqual(await p.ev(ERRORS), []);
});

// the owner's own case: a viewer tab on the project's host, <project>.<box>, where every link names the project
test("a viewer tab on the project's host: ⋯'s links name the project", { ...CHROME, timeout: 300000 }, async (t) => {
  // kit-1007 (row B), as the Public tile's: the artifact's own frame-ancestors refusal by the project host's origin, spared
  const { p, soon, at, made, port, box: header } = await versOn(t, { n: 'kit92', box: (m, port) => ({ kit92: { root: m.root, port, artifacts: {} } }),
    spare: (v, port) => v.directive === 'frame-ancestors' && v.blocked === `http://kit92.box.localhost:${port}/` });
  assert.equal(new URL(at).hostname, 'kit92.box.localhost');
  const publish = `http://box.localhost:${port}/public/publish?project=kit92&slug=${VERS}`;
  const unpublish = `http://box.localhost:${port}/public/unpublish?project=kit92&slug=${VERS}`;
  await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}` });
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && ${moreIs([['Make public', publish, '_blank', false]])}`, '⋯: Make public by the project');
  assert.equal(await p.ev("document.getElementById('av-pub')?.getAttribute('href')"), publish, 'the tile, the same link');
  const [, landed] = made.versions;
  header.kit92.artifacts = { [VERS]: landed.tree };
  await p.ev(`window.__fx.published = ${JSON.stringify({ tree: landed.tree, at: new Date().toISOString(), channel: 'dashboard' })}`);
  await soon(moreIs([['Copy public link', null, null, false], ['Unpublish', unpublish, '_blank', false]]), '⋯: public');
  assert.equal(await p.ev("document.querySelector('#av-more-menu [data-copy]').dataset.copy"), `http://kit92.box.localhost:${port}/${VERS}/`, 'the public address on the project host');
  // Copy public link says what it did, and ⋯ opened again offers it afresh
  await moreOpen(p, soon);
  await p.click('#av-more-menu [data-copy]');
  await soon(`!${shown('av-more-menu')}`, 'a pick closes ⋯');
  await soon("/Copied/.test(document.getElementById('toasts')?.textContent ?? '') || flashState().list().some((x) => x.key === 'copy')", 'it said Copied (or Select and copy)');
  await moreOpen(p, soon);
  assert.equal(await p.ev("document.querySelector('#av-more-menu [data-copy]').textContent"), 'Copy public link', 'afresh on opening');
  assert.deepEqual(await p.ev(ERRORS), []);
});

// a host that only looks like the project's (its first label the project's name) with no gateway header: no live link
test("a viewer tab on a project-like host without the gateway's header: ⋯'s Make public disabled", { ...CHROME, timeout: 300000 }, async (t) => {
  const STRIP = `(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o); if (!String(u && u.url ? u.url : u).startsWith('/api/view')) return r;
    const h = new Headers(r.headers); h.delete('x-devteam-public'); return new Response(await r.arrayBuffer(), { status: r.status, statusText: r.statusText, headers: h }); }; })();`;
  const { p, soon, at } = await versOn(t, { n: 'kit92', init: STRIP, box: (m, port) => ({ kit92: { root: m.root, port, artifacts: {} } }),
    spare: (v, port) => v.directive === 'frame-ancestors' && v.blocked === `http://kit92.box.localhost:${port}/` });
  await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}` });
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && ${moreIs([['Make public', null, null, true]])}`, '⋯ disabled');
  assert.match((await p.ev(MORE_WHY))[0], /cloud box/);
  assert.equal(await p.ev('PUBLIC'), null, 'no header reached the page');
});

test("a viewer tab off the box: ⋯'s Make public disabled, saying where publishing works", { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, at } = await versOn(t);
  await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}` });
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && ${moreIs([['Make public', null, null, true]])}`, '⋯ disabled');
  assert.match((await p.ev(MORE_WHY))[0], /cloud box/);
  // a disabled item leaves ⋯ open
  await moreOpen(p, soon);
  await p.click('#av-more-menu > button');
  assert.equal(await p.ev(shown('av-more-menu')), true, 'still open');
  assert.equal(await p.ev("document.getElementById('av-pub')?.disabled"), true, 'the tile, disabled');
});

test('a preview\'s Start and Stop', { ...CHROME, timeout: 300000 }, async (t) => {
  const { patch, ids } = libraryFixture();
  // kit-1007 (row B): the Library behind the viewer frames the live preview's thumbnail, which the page refuses as
  // it is built to: that one refusal, by its exact origin (liveThumb), is spared; any other still fails
  const { p, soon, go } = await libraryOn(t, { init: `${libraryMergeInit({ previews: patch.library.previews })}\n${READS_INIT}\n${START_INIT}`, spare: liveThumb({ patch, ids }) });
  const RUN = `(() => { const g = (id) => document.getElementById(id), r = (id) => g(id).getBoundingClientRect();
    return { run: [...g('av-run').querySelectorAll('button')].map((b) => b.textContent.trim()), pub: ${shown('av-pub')}, ver: g('av-ver').disabled, plain: g('av-ver').classList.contains('plain'),
      order: r('av-reload').right <= r('av-run').left && r('av-run').right <= r('av-tab').left && r('av-tab').right <= r('av-close').left }; })()`;
  for (const [name, run] of [[ids.pvNotRunning, ['Start', 'Stop']], [ids.pvLive, ['Stop']], [ids.pvChecking, ['Stop']], [ids.pvDown, ['Stop']], [ids.pvExpired, ['Stop']]]) {
    await go(`#library?p=${encodeURIComponent(`preview/${name}`)}`);
    await soon(`${VIEWING} && document.querySelectorAll('#av-run button').length > 0`, `${name}'s bar`);
    assert.deepEqual(await p.ev(RUN), { run, pub: false, ver: true, plain: true, order: true }, `${name}: its buttons, after Reload and before open in a tab and close; no tile; the pill plain`);
  }
  const name = ids.pvNotRunning;
  const start = `#av-run [data-preview-start="${name}"]`;
  await go(`#library?p=${encodeURIComponent(`preview/${name}`)}`);
  await soon(`document.querySelectorAll('#av-run button').length === 2`, 'Start and Stop');
  // a preview not offered here says so in a flash above the viewer (kit-739); let go, so the press's flash is the page zone's only one
  await soon(`flashState().list().find((x) => x.key === 'viewer:${name}')?.text === 'This preview is not offered here now'`, 'the preview\'s flash');
  await p.ev("(unflash('viewer:*'), true)");
  // refused: the error beside the buttons, the page's only element with that id, kept through polls
  // a press within a second of its coming up is refused with its words (kit-145); once it has settled, the same press goes
  const live = `(() => { const b = document.querySelector('${start}'); return !!b && performance.now() - avStep.press.last <= 250 && [...avStep.press.seen.values()].some((r) => r.el === b && avStep.settled(r)); })()`;
  // kit-1127: a frame more than 250 ms after the guard's last sample starts every control's second again
  // (avStep.sample), so a runner that stalls one between the test's "live" read and its press gets the press refused,
  // as kit-145 means it to be. The two presses that must go through count the guard's stops and its stalled samples
  // (each wrapper calls the page's own), read in the same evaluation as "live", and press again only when a stall
  // came between that read and the refusal (the count as the stop saw it): a refusal with none, or a press neither
  // taken nor refused, fails.
  await p.ev('(() => { window.__held = 0; window.__stalls = 0; const s = avStep.stop, m = avStep.sample; avStep.stop = (e) => { window.__held++; window.__stallsAtStop = window.__stalls; s(e); }; avStep.sample = () => { if (performance.now() - avStep.press.last > 250) window.__stalls++; m(); }; return true; })()');
  const liveNow = `(${live} && [window.__starts ?? 0, window.__held, window.__stalls])`;
  const pressStart = async (what) => {
    for (let k = 0; k < 6; k++) {
      const [n, h, st] = await soon(liveNow, what);
      await p.click(start);
      await soon(`(window.__starts ?? 0) > ${n} || window.__held > ${h}`, `${what}: the press taken or refused`);
      if (await p.ev(`(window.__starts ?? 0) > ${n}`)) return;
      assert.ok(await p.ev(`window.__stallsAtStop > ${st}`), `${what}: the guard refused a press settled when read, with no stalled frame after the read`);
      t.diagnostic(`${what}: a frame stalled between the read and the press, and the guard refused it: pressed again`);
    }
    assert.fail(`${what}: six presses, each settled when read, each refused after a stalled frame`);
  };
  assert.equal(await p.ev('window.__starts ?? 0'), 0, 'nothing sent yet');
  // (begun again as the press's own move arrives, so a slow box can't let the second go by in between)
  await p.ev(`(window.addEventListener('mousemove', () => avStep.press.seen.clear(), { capture: true, once: true }), true)`);
  await p.click(start);
  await soon(`document.getElementById('av-held')?.textContent === 'That moved just now. Press again in a second.' && !document.getElementById('av-held').hidden`, 'the press refused, with its words');
  assert.equal(await p.ev('window.__starts ?? 0'), 0, 'refused: nothing sent');
  await pressStart('Start is live');
  const REFUSAL = `flashState().list().find((x) => x.key === 'press:preview:${name}')?.text`;
  await soon(`${REFUSAL} === 'Not saved: no'`, 'the refusal, as the Not saved flash');
  assert.deepEqual(await p.ev(`[document.querySelectorAll('#flashes .flash[data-key="press:preview:${name}"]').length, !document.querySelector('#av-run [data-key="press:preview:${name}"]')]`), [1, true]);
  await polls(p, soon);
  assert.equal(await p.ev(REFUSAL), 'Not saved: no', 'a poll leaves it');
  assert.deepEqual((await p.ev(RUN)).run, ['Start', 'Stop'], 'Start back as it was');
  // closed and opened again: the span is emptied (written once per opening, never by a poll)
  await p.click('#av-close');
  await soon(`!${VIEWING}`, 'closed');
  // the legacy head (kit-273): the old head assigned in the running page lands on its p over #library, in place
  const n0 = await p.ev('history.length');
  await p.ev(`location.hash = '#preview/${name}'`);
  await soon(`${VIEWING} && document.querySelectorAll('#av-run button').length === 2`, 'the same preview again');
  assert.deepEqual(await p.ev('[location.hash, history.length]'), [`#library?p=${encodeURIComponent(`preview/${name}`)}`, n0 + 1], "the old head lands on #library?p=, one entry (the assignment's own), none from the rewrite");
  assert.deepEqual(await p.ev(`[document.querySelectorAll('[id="e-preview-${name}"]').length, document.getElementById('e-preview-${name}').textContent]`), [1, ''], 'its error span empty on the new opening');
  // taken: once the preview reads live, Stop alone, within two polls, the viewer still open
  await p.ev('window.__start = 200');
  await pressStart('Start is live again');
  await soon('window.__starts === 2', 'the second Start sent');
  await p.ev(`window.__fx.previews.find((x) => x.name === ${JSON.stringify(name)}).up = true`);
  await polls(p, soon);
  assert.deepEqual((await p.ev(RUN)).run, ['Stop'], 'Stop alone, never Starting…');
  assert.equal(await p.ev(VIEWING), true, 'the viewer stays open');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// Last in the file (kit-925): every test before this one ran in the file's one Chrome and left none of its
// tabs open; and an origin an earlier page used starts with nothing in its storage. Run alone (a name
// pattern), no test ran before it, and the first two hold trivially.
test('one Chrome for the file: no tab left behind, and an origin used before starts empty (kit-925)', { ...CHROME, timeout: 300000 }, oneChrome);
