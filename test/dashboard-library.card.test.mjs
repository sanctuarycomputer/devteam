import { after, test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { libraryFixture } from './lib/kit.mjs';
import './lib/chrome.mjs';
import { CHROME, ERRORS, FILE, FORGET_FAILS, art, card, libraryAll, oneChrome, servedOf } from './lib/dashboard-library-fixture.mjs';

// The Library's code is the app's now (apps/dashboard), not one page (apps-tests, kit-1002). Its four blocks
// (preview-cards, public-states, library-items, peek-artifacts) are lib-dist/lib/library-items.js, built from
// src/lib/library-items.ts, and LIB_KINDS is libraryState's (lib-dist/views/library/state.js). Each load is a fresh
// import of both (?n=<k>), as each vm context was fresh, taken from a pool imported as the file loads, so a load
// stays synchronous; it is wired with the page state the blocks read and only the page helpers the context had.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'apps', 'dashboard', 'lib-dist');
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
// the file's one Chrome closes when the file ends
after(() => FILE.chrome?.close());

test('a card\'s head', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, items, ids } = await libraryAll(t);
  const heads = await p.ev(`[...document.querySelectorAll('#lib-grid > .lib-card')].map((c) => {
    const h = c.querySelector(':scope > .card-head'), k = [...h.children], m = h.querySelector(':scope > details.menu');
    const edge = h.getBoundingClientRect().right - parseFloat(getComputedStyle(h).paddingRight);
    return { id: c.dataset.libId, title: !!h.querySelector(':scope > .lib-title'), tab: k.at(-2).matches('a.lib-tab') && !!k.at(-2).querySelector('i.icon-external-link'), menu: k.at(-1).matches('details.menu'), right: Math.abs(m.getBoundingClientRect().right - edge) };
  })`);
  for (const [i, x] of items.entries()) {
    const h = heads[i];
    assert.equal(h.title, true, `${x.id}: the title in .card-head`);
    assert.equal(h.menu, true, `${x.id}: ⋯ last`);
    if (x.kind !== 'review') assert.equal(h.tab, true, `${x.id}: ↗ (a.lib-tab, icon-external-link) then ⋯`);
    else assert.equal(h.tab, false, `${x.id}: a review's head ends with ⋯ alone`);
    assert.ok(h.right <= 1, `${x.id}: ⋯ at the head's right edge (off by ${h.right}px)`);
  }
  // the drafts: the draft badge, then "in <worktree>" (the newest draft's)
  const draft = (slug) => p.ev(`(() => { const h = ${art(slug)}.querySelector('.card-head'), b = h.querySelector('.badge.amber'); return { badge: b?.textContent ?? null, afterTitle: !!b && h.querySelector('.lib-title').compareDocumentPosition(b) === Node.DOCUMENT_POSITION_FOLLOWING, in: b?.nextElementSibling?.textContent ?? null, wt: b?.nextElementSibling?.querySelector('a')?.getAttribute('href') ?? null }; })()`);
  // the worktree by its id, as the spec writes it, a link to its ticket
  assert.deepEqual(await draft(ids.drafted), { badge: 'draft', afterTitle: true, in: `in ${ids.wt2}`, wt: `#ticket/${ids.wt2}` }, 'the newest draft\'s worktree');
  assert.deepEqual(await draft(ids.draftOnly), { badge: 'draft', afterTitle: true, in: `in ${ids.wt1}`, wt: `#ticket/${ids.wt1}` });
  assert.equal(await p.ev(`!!${art(ids.docs)}.querySelector('.badge.amber')`), false, 'a landed card has no draft badge');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('clicks open the viewer, links a new tab', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, ids } = await libraryAll(t);
  const wt = ids.wt2, slug = ids.drafted;
  const c = `[data-lib-id="artifact:${slug}"]`;
  assert.deepEqual(await p.ev(`[document.querySelector('${c} .lib-title').getAttribute('href'), document.querySelector('${c} .lib-thumb').matches('a'), document.querySelector('${c} .lib-thumb').getAttribute('href')]`),
    [`#artifact/wt/${wt}/${slug}`, true, `#artifact/wt/${wt}/${slug}`], 'title and thumbnail open the newest draft');
  const viewer = `!document.getElementById('artifact-view').hidden && document.getElementById('av-frame').getAttribute('src').endsWith('/artifact/wt/${wt}/${slug}/')`;
  await p.click(`${c} .lib-title`);
  await soon(viewer, 'the title opens the viewer on the draft');
  assert.equal(await p.ev("document.getElementById('drawer').hidden"), true, 'no peek');
  await p.click('#av-close');
  await soon("document.getElementById('artifact-view').hidden && location.hash.startsWith('#library')", 'closed, back on the Library');
  await p.click(`${c} .lib-thumb`);
  await soon(viewer, 'the thumbnail opens the viewer on the draft');
  assert.equal(await p.ev("document.getElementById('drawer').hidden"), true, 'no peek');
  await p.click('#av-close');
  await soon("document.getElementById('artifact-view').hidden && location.hash.startsWith('#library')", 'closed again');
  // a link's title: a new tab, the page stays (the default is stopped last, so no real tab loads; the page's own handlers ran first)
  const lc = `[data-lib-id="link:${ids.linkUrl}"]`;
  assert.deepEqual(await p.ev(`[document.querySelector('${lc} .lib-title').getAttribute('href'), document.querySelector('${lc} .lib-title').getAttribute('target'), document.querySelector('${lc} .lib-thumb').getAttribute('href'), document.querySelector('${lc} .lib-thumb').getAttribute('target')]`),
    ['https://www.figma.com/file/pay-flow', '_blank', 'https://www.figma.com/file/pay-flow', '_blank']);
  const href = await p.ev(`(() => { window.__opened = []; window.__clicked = []; const o = window.open; window.open = (...a) => { window.__opened.push(a); return null; };
    window.addEventListener('click', (e) => { const a = e.target.closest('a'); window.__clicked.push({ href: a?.getAttribute('href') ?? null, target: a?.target ?? null, prevented: e.defaultPrevented }); e.preventDefault(); }, { once: true }); return location.href; })()`);
  await p.click(`${lc} .lib-title`);
  await soon('window.__clicked.length === 1', 'the click seen');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await p.ev('[location.href, window.__opened.length, window.__clicked[0]]'), [href, 0, { href: 'https://www.figma.com/file/pay-flow', target: '_blank', prevented: false }], 'a new tab, the page unchanged');
  assert.deepEqual(await p.ev('window.__errors'), []);
  // a preview's title opens #preview/<name>; a review's #review/<qid>
  // the legacy head (kit-273): the preview's title carries its old head; pressed, it lands on its p over the Library, in place
  assert.equal(await p.ev(`document.querySelector('[data-lib-id="preview:${ids.pvLive}"] .lib-title').getAttribute('href')`), `#preview/${ids.pvLive}`);
  assert.equal(await p.ev(`document.querySelector('[data-lib-id="review:${ids.reviewQ}"] .lib-title').getAttribute('href')`), `#review/${ids.reviewQ}`);
  const lib = await p.ev('location.hash');
  const PV_P = `${lib}${lib.includes('?') ? '&' : '?'}p=${encodeURIComponent(`preview/${ids.pvLive}`)}`;
  // (counted by the tab's own list: history.length also counts the entries ahead the closes left, which the press drops)
  const i0 = (await p.send('Page.getNavigationHistory')).currentIndex;
  await p.click(`[data-lib-id="preview:${ids.pvLive}"] .lib-title`);
  await soon(`location.hash === ${JSON.stringify(PV_P)} && !document.getElementById('artifact-view').hidden`, 'the preview in the viewer');
  const nav = await p.send('Page.getNavigationHistory');
  assert.deepEqual([nav.currentIndex, nav.entries.length], [i0 + 1, i0 + 2], "the title's own entry, none from the rewrite");
  // the preview's note is a flash above the viewer (kit-739), whose bar slides in and moves the viewer down: let it go and
  // let the viewer stand still before aiming at its close
  await p.ev("(unflash('viewer:*'), true)");
  await soon("(async () => { const top = () => document.getElementById('artifact-view').getBoundingClientRect().top; const a = top(); await new Promise((r) => setTimeout(r, 300)); return top() === a; })()", 'the viewer settled');
  await p.click('#av-close');
  await soon("document.getElementById('artifact-view').hidden && location.hash.startsWith('#library')", 'closed');
  await p.click(`[data-lib-id="review:${ids.reviewQ}"] .lib-title`);
  await soon(`location.hash === '#review/${ids.reviewQ}'`, 'the review page');
});

test('an artifact card\'s meta', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, ids } = await libraryAll(t);
  const meta = (slug) => p.ev(`(() => { const m = ${art(slug)}.querySelector('.lib-meta'); const by = m?.querySelector('.lib-by'), f = m?.querySelector('.lib-for');
    return { by: by ? [by.firstChild.textContent, [...by.querySelectorAll('a')].map((a) => a.getAttribute('href'))] : null, for: f ? [f.firstChild.textContent, [...f.querySelectorAll('a')].map((a) => a.getAttribute('href'))] : null, text: m?.textContent ?? '' }; })()`);
  const d = await meta(ids.drafted);
  assert.deepEqual([d.by, d.for], [['drawn by ', ['#planner/pay']], ['for ', [`#feature/${ids.feat1}`]]], 'the planner\'s session; the feature');
  assert.equal(await p.ev(`${art(ids.drafted)}.querySelector('.lib-for a').textContent === DATA.ooda.roadmap.features[${JSON.stringify(ids.feat1)}].title`), true, 'the feature by its title');
  const pub = await meta(ids.public);
  assert.deepEqual([pub.by, pub.for], [['drawn by ', ['#planner/pay']], ['for ', [`#goal/${ids.goal1}`]]], 'a goal');
  const nl = await meta(ids.notLive);
  assert.deepEqual([nl.by, nl.for], [['drawn by ', [`#ticket/${ids.tHeld}`]], ['for ', [`#ticket/${ids.tHeld}`]]], 'a ticket\'s session; a ticket');
  const broken = await meta(ids.broken);
  assert.equal(broken.by, null, 'no by: no drawn by');
  assert.ok(!broken.text.includes('drawn by'));
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('the ⋯ menu', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, items } = await libraryAll(t);
  const menus = await p.ev(`[...document.querySelectorAll('#lib-grid > .lib-card')].map((c) => { const m = c.querySelector('.card-head > details.menu'); const b = (s) => [...m.querySelectorAll(s)].map((x) => [x.textContent, x.dataset.copy ?? x.dataset.menuOpen]);
    return { id: c.dataset.libId, kv: m.querySelector('.kv code')?.textContent, copy: b('[data-copy]').filter(([s]) => s === 'Copy ID'), peek: b('[data-menu-open]') }; })`);
  for (const [i, x] of items.entries()) {
    assert.deepEqual(menus[i], { id: x.id, kv: x.id, copy: [['Copy ID', x.id]], peek: [['Open in side peek', `lib/${x.id}`]] }, `${x.id}: ID, Copy ID, Open in side peek`);
  }
});

test('the gap-audit rows off a box', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, patch, ids } = await libraryAll(t);
  const text = (id) => p.ev(`${card(id)}.textContent.replace(/\\s+/g, ' ')`);
  const badges = (id) => p.ev(`[...${card(id)}.querySelectorAll('.card-head .badge')].map((b) => b.textContent)`);
  // each preview state, its name, project, session (a link) and offered
  const states = { [ids.pvLive]: 'live', [ids.pvChecking]: 'checking', [ids.pvNotRunning]: 'not running', [ids.pvDown]: 'not answering', [ids.pvExpired]: 'expired' };
  for (const x of patch.library.previews) {
    const id = `preview:${x.name}`;
    assert.ok((await badges(id)).includes(states[x.name]), `${x.name}: its state`);
    const s = await text(id);
    assert.ok(s.includes(x.name) && s.includes(x.project) && s.includes('offered '), `${x.name}: name, project, offered: ${s}`);
    assert.equal(await p.ev(`${card(id)}.querySelector('.lib-body code')?.textContent`), x.name, `${x.name}: the name in code`);
  }
  assert.equal(await p.ev(`${card(`preview:${ids.pvLive}`)}.querySelector('.lib-body a[href="#ticket/${ids.tBuilding}"]') !== null`), true, 'the session a link');
  assert.ok((await text(`preview:${ids.pvDown}`)).includes('down since '), 'not answering: down since');
  const live = patch.library.previews.find((x) => x.name === ids.pvLive);
  assert.equal(await p.ev(`${card(`preview:${ids.pvLive}`)}.querySelector('[data-copy]').dataset.copy`), `http://127.0.0.1:${live.port}/`, 'Copy link on the live card');
  for (const x of [ids.pvNotRunning, ids.pvDown, ids.pvExpired]) assert.equal(await p.ev(`[...${card(`preview:${x}`)}.querySelectorAll('[data-copy]')].some((b) => b.textContent === 'Copy link')`), false, `${x}: no Copy link`);
  // no Start or Stop on any card
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#lib-grid *')].filter((e) => ['Start', 'Stop'].includes(e.textContent.trim())).length"), 0, 'no Start or Stop');
  assert.equal(await p.ev("document.querySelectorAll('#lib-grid [data-preview-start], #lib-grid [data-preview-stop]').length"), 0);
  // the broken card
  assert.deepEqual(await badges(`artifact:${ids.broken}`), ['broken']);
  assert.equal(await p.ev(`${art(ids.broken)}.querySelector('.card-head .badge').matches('.badge.high')`), true);
  // its error is an error flash, not a red line on the card (kit-733)
  assert.ok(!(await text(`artifact:${ids.broken}`)).includes('manifest.json: title is missing'), 'no red line on the card');
  assert.match(await p.ev(`flashState().list().find((e) => e.key === ${JSON.stringify(`library:${ids.broken}`)})?.detail ?? ''`), /manifest\.json: title is missing/, 'its error, flashed');
  // each link: kind badge, id, location, for, notes
  for (const l of patch.library.links) {
    const id = `link:${l.id}`;
    const s = await text(id);
    assert.equal(await p.ev(`${card(id)}.querySelector('.lib-body .badge')?.textContent`), l.kind, `${l.id}: its kind`);
    assert.equal(await p.ev(`[...${card(id)}.querySelectorAll('.lib-body code')].some((c) => c.textContent === ${JSON.stringify(l.id)})`), true, `${l.id}: its id`);
    const loc = l.url || (l.remote ? `${l.remote}${l.path ? `:${l.path}` : ''}` : l.path);
    assert.ok(s.includes(loc), `${l.id}: its location ${loc}`);
    if (l.notes) assert.ok(s.includes(l.notes), `${l.id}: its notes`);
    if (l.for.length) assert.ok(s.includes('for '), `${l.id}: for`);
  }
  assert.equal(await p.ev(`${card(`link:${ids.linkUrl}`)}.querySelector('.lib-body a[href="#goal/${ids.goal1}"]') !== null`), true, 'for: a goal link');
  // published, off a box; no Public badge
  assert.ok((await badges(`artifact:${ids.public}`)).includes('published'), 'published off a box');
  assert.ok(!(await badges(`artifact:${ids.public}`)).includes('Public'));
  assert.ok((await text(`artifact:${ids.public}`)).includes('recorded '), 'when it was recorded');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('publish on the card (box)', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { p, port, ids } = await libraryAll(t, { fx, box: servedOf(fx.ids) });
  assert.equal(await p.ev("typeof PUBLIC === 'object' && !!PUBLIC && location.host.startsWith('4321.box.localhost')"), true, 'on the box');
  const pub = art(ids.public);
  assert.deepEqual(await p.ev(`(() => { const c = ${pub}, b = c.querySelector('.lib-title').nextElementSibling; return { good: b.matches('.badge.good'), globe: !!b.querySelector('i.icon-globe'), text: b.textContent.trim(), dot: !!c.querySelector('.dot'), live: /\\blive\\b/i.test(c.textContent), border: getComputedStyle(c).borderColor === getComputedStyle(${art(ids.docs)}).borderColor }; })()`),
    { good: true, globe: true, text: 'Public', dot: false, live: false, border: true }, 'Public with a globe, after the title; no dot, no live, the plain border');
  const text = (slug) => p.ev(`${art(slug)}.textContent.replace(/\\s+/g, ' ')`);
  const s = await text(ids.public);
  assert.ok(s.includes('Public on this box') && /recorded .+ from the dashboard/.test(s), `publish details: ${s}`);
  assert.ok((await text(ids.drift)).includes('changed on main since'), 'drift');
  // drift in amber: its computed colour is --amber-fg's (resolved on a probe beside it)
  assert.deepEqual(await p.ev(`(() => { const d = ${art(ids.drift)}.querySelector('.lib-drift'), x = document.createElement('span'); x.style.color = 'var(--amber-fg)'; d.after(x); const want = getComputedStyle(x).color; x.remove(); return [d.textContent, getComputedStyle(d).color === want, want !== getComputedStyle(${art(ids.drift)}).color]; })()`), ['changed on main since', true, true], 'drift in amber');
  // not live: the badge, Make public (the gateway's publish page, a new tab), the error span, Forget in ⋯
  const box = `http://box.localhost:${port}`;
  const nl = art(ids.notLive);
  assert.ok((await text(ids.notLive)).includes('not live on this box'));
  assert.deepEqual(await p.ev(`(() => { const a = [...${nl}.querySelectorAll('a')].find((x) => x.textContent === 'Make public'); return a && [a.getAttribute('href'), a.target]; })()`), [`${box}/public/publish?port=4321&slug=${ids.notLive}`, '_blank']);
  assert.equal(await p.ev(`${nl}.querySelector('#e-pub-${ids.notLive}') !== null`), true, 'its error span');
  assert.equal(await p.ev(`${nl}.querySelector('.card-head details.menu [data-forget="${ids.notLive}"]')?.textContent`), 'Forget', 'Forget in ⋯');
  assert.equal(await p.ev("[...document.querySelectorAll('#lib-top a')].some((a) => a.textContent === 'Restore all')"), true, 'Restore all above the grid');
  // the public card's ⋯: Copy public link
  assert.equal(await p.ev(`[...${pub}.querySelectorAll('.card-head details.menu [data-copy]')].find((b) => b.textContent === 'Copy public link')?.dataset.copy`), `http://public.box.localhost:${port}/${ids.project}/${ids.public}/`);
  assert.deepEqual(await p.ev(ERRORS), []);
});

test('no publish buttons on any card (box)', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { p, port, ids } = await libraryAll(t, { fx, box: servedOf(fx.ids) });
  const badges = (slug) => p.ev(`[...${art(slug)}.querySelectorAll('.card-head .badge')].map((b) => b.textContent.trim())`);
  // every state drawn: public, public with an update, drifted and not live, not live
  assert.ok((await badges(ids.public)).includes('Public'));
  assert.ok((await badges(ids.pubUpdate)).includes('Public'));
  assert.ok((await badges(ids.drift)).includes('not live on this box'));
  assert.ok((await badges(ids.notLive)).includes('not live on this box'));
  const WORDS = ['Start', 'Stop', "Review main's version"];
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#lib-grid *')].map((e) => e.textContent.trim()).filter((s) => ${JSON.stringify(WORDS)}.includes(s))`), [], 'none of the preview buttons, menus included');
  // no control publishes by itself (kit-751): Make public, Update, Unpublish and Restore are only links, each the
  // gateway's own confirm page in a new tab, where the owner confirms. Every element whose text is one of those
  // words, with children or not (a button holding an icon and the word), is such a link, sits in one or holds one.
  const PUB = ['Make public', 'Update', 'Unpublish', 'Restore'];
  const gw = JSON.stringify(`http://box.localhost:${port}/`);
  const gwSel = JSON.stringify(`a[href^="http://box.localhost:${port}/"]`);
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#lib-grid *')].filter((e) => ${JSON.stringify(PUB)}.includes(e.textContent.trim())).filter((e) => !(e.closest(${gwSel}) || e.querySelector(${gwSel}))).map((e) => e.outerHTML)`), [], 'every publish word a link to the gateway');
  const links = await p.ev(`[...document.querySelectorAll('#lib-grid a[href]')].filter((a) => a.getAttribute('href').startsWith(${gw})).map((a) => [a.textContent, a.target, new URL(a.href).pathname])`);
  assert.ok(links.length > 0, 'the gateway\'s pages are linked');
  for (const [label, target, at] of links) assert.ok(target === '_blank' && ['/public/publish', '/public/unpublish'].includes(at), `${label}: the gateway's confirm page in a new tab (${target} ${at})`);
  assert.deepEqual(await p.ev(ERRORS), []);
});

test('a refused Forget says why (box)', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { p, soon, ids } = await libraryAll(t, { fx, box: servedOf(fx.ids), init: FORGET_FAILS });
  const c = `[data-lib-id="artifact:${ids.notLive}"]`;
  await p.click(`${c} .card-head details.menu > summary`);
  await soon(`document.querySelector('${c} .card-head details.menu').open`, 'the ⋯ open');
  await p.click(`${c} [data-forget]`);
  await soon(`document.querySelector('${c} [data-forget]').textContent === 'Confirm forget'`, 'the confirm step');
  await p.click(`${c} [data-forget]`);
  const FG = `flashState().list().find((x) => x.key === 'press:pub:${ids.notLive}')?.text`;
  await soon(`${FG}?.includes('no')`, 'the refusal, as the Not saved flash');
  assert.equal(await p.ev(FG), 'Not saved: no');
  // the fixture's broken artifact has its own library:<slug> flash (kit-733): the two fold into one summary bar, so open
  // it and find the refusal's bar, with its words, in its list
  await soon("!!document.querySelector('#flashes [data-fl=\"list\"]')", 'the summary bar');
  await p.click('#flashes [data-fl="list"]');
  const BAR = `document.querySelector('#flashes .fl-list [data-key="press:pub:${ids.notLive}"]')`;
  await soon(`!!${BAR}`, 'its bar in the summary bar\'s list');
  assert.ok((await p.ev(`${BAR}.textContent`)).includes('Not saved: no'), 'its words in its bar');
  assert.deepEqual(await p.ev(ERRORS), []);
});

test('a draft\'s worktree truncates in the head', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { patch, ids } = fx;
  // the newest draft in a worktree with a long id, its ticket a very long title
  const WT = `pay-99-${'a-very-long-worktree-name-'.repeat(4)}end`;
  const base = patch.tickets.find((x) => x.id === ids.wt2);
  patch.tickets = [...patch.tickets, { ...base, id: WT, title: `The refund screen, ${'with every state the processor can answer in, '.repeat(6)}end` }];
  patch.library.artifacts.find((a) => a.slug === ids.drafted && a.at === ids.wt2).at = WT;
  const { p } = await libraryAll(t, { fx });
  const m = await p.ev(`(() => { const c = ${art(ids.drafted)}, h = c.querySelector('.card-head'), w = h.querySelector('.lib-wt'), r = h.getBoundingClientRect(), edge = r.right - parseFloat(getComputedStyle(h).paddingRight);
    const plain = ${art(ids.docs)}.querySelector('.card-head').getBoundingClientRect().height;
    return { text: w.textContent, href: w.querySelector('a').getAttribute('href'), tip: w.querySelector('a').title.startsWith('The refund screen'), cut: w.scrollWidth > w.clientWidth, tab: h.querySelector(':scope > .lib-tab').getBoundingClientRect().right <= edge + 1, menu: h.querySelector(':scope > details.menu').getBoundingClientRect().right <= edge + 1, title: (() => { const x = h.querySelector('.lib-title'); return { wide: x.getBoundingClientRect().width >= 40, cut: x.scrollWidth > x.clientWidth }; })(), height: r.height === plain, cardRight: h.querySelector(':scope > details.menu').getBoundingClientRect().right <= c.getBoundingClientRect().right }; })()`);
  assert.deepEqual(m, { text: `in ${WT}`, href: `#ticket/${WT}`, tip: true, cut: true, tab: true, menu: true, title: { wide: true, cut: true }, height: true, cardRight: true }, 'the worktree id, cut short; the title keeps 40px or more, truncated; ↗ and ⋯ inside the head; the head\'s height unchanged');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('served by another instance: from instance <port> (box)', { ...CHROME, timeout: 300000 }, async (t) => {
  // the box serves this project's copy from instance 4399, not this page's 4321
  const fx = libraryFixture();
  const box = servedOf(fx.ids);
  box[fx.ids.project].port = 4399;
  const { p, ids } = await libraryAll(t, { fx, box });
  const s = await p.ev(`${art(ids.public)}.textContent.replace(/\\s+/g, ' ')`);
  assert.ok(s.includes('from instance 4399') && !s.includes('Public on this box'), `from instance: ${s}`);
  assert.deepEqual(await p.ev(ERRORS), []);
});

// Last in the file (kit-925): every test before this one ran in the file's one Chrome and left none of its
// tabs open; and an origin an earlier page used starts with nothing in its storage. Run alone (a name
// pattern), no test ran before it, and the first two hold trivially.
test('one Chrome for the file: no tab left behind, and an origin used before starts empty (kit-925)', { ...CHROME, timeout: 300000 }, oneChrome);
