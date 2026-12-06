import { after, test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { libraryFixture } from './lib/kit.mjs';
import './lib/chrome.mjs';
import { CHROME, FILE, FRAMES, FRAMES_INIT, READS_INIT, VIEW, card, libraryAll, libraryOnce, oneChrome, sleep, tapPage, thumb } from './lib/dashboard-library-fixture.mjs';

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

test('thumbnail frames are sandboxed, lazy and inert', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon } = await libraryAll(t);
  await soon("document.querySelectorAll('#lib-grid .lib-thumb > iframe').length > 0", 'a thumbnail frame');
  const fs_ = await p.ev(`[...document.querySelectorAll('#lib-grid .lib-thumb iframe')].map((f) => { const b = f.parentElement, r = f.getBoundingClientRect(), q = b.getBoundingClientRect(), s = getComputedStyle(b);
    return { parent: b.matches('.lib-thumb'), sandbox: f.getAttribute('sandbox'), loading: f.getAttribute('loading'), lazy: f.loading, events: getComputedStyle(f).pointerEvents, tabindex: f.getAttribute('tabindex'), hidden: f.getAttribute('aria-hidden'),
      src: f.getAttribute('src') === b.dataset.thumbSrc, state: b.dataset.thumb, ratio: Math.abs(q.width / q.height - 16 / 9) < 0.03,
      fills: Math.abs(r.width - b.clientWidth) <= 1 && Math.abs(r.height - b.clientHeight) <= 1 && Math.abs(r.left - q.left - b.clientLeft) <= 1 && Math.abs(r.top - q.top - b.clientTop) <= 1 }; })`);
  assert.ok(fs_.length > 0);
  for (const f of fs_) assert.deepEqual(f, { parent: true, sandbox: 'allow-scripts', loading: 'lazy', lazy: 'lazy', events: 'none', tabindex: '-1', hidden: 'true', src: true, state: 'live', ratio: true, fills: true }, 'a sandboxed, lazy, inert frame filling its 16:9 box');
  // every box says its state; one with no frame source never holds a frame
  const states = await p.ev("[...document.querySelectorAll('#lib-grid .lib-thumb')].map((b) => [b.dataset.thumbSrc, b.dataset.thumb ?? null, !!b.querySelector('iframe')])");
  for (const [src, state, frame] of states) {
    assert.ok(['icon', 'live', 'failed'].includes(state), `a box's state: ${state}`);
    if (!src) assert.deepEqual([state, frame], ['icon', false], 'no source: the icon');
  }
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('at most 12 live, only in view', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon } = await libraryAll(t, { fx: libraryFixture({ artifacts: 60 }), height: 3000 });
  await soon(`${VIEW}.frames === 12`, 'twelve frames');
  await sleep(1500);
  const top = await p.ev(VIEW);
  assert.ok(top.srcInView > 12, `more than 12 boxes with a frame source in view (${top.srcInView})`);
  assert.equal(top.frames, 12, 'exactly 12 frames');
  assert.ok(top.holding.every((h) => h.inView), 'every frame in view');
  await p.ev('window.scrollTo(0, document.scrollingElement.scrollHeight)');
  const was = JSON.stringify(top.holding.map((h) => h.id));
  await soon(`(() => { const v = ${VIEW}; return v.frames === 12 && v.holding.every((h) => h.inView) && !v.holding.some((h) => ${was}.includes(h.id)); })()`, 'twelve frames, all at the bottom');
  await sleep(1500);
  const bottom = await p.ev(VIEW);
  assert.ok(bottom.srcInView > 12, `more than 12 boxes with a frame source in view at the bottom (${bottom.srcInView})`);
  assert.equal(bottom.frames, 12, 'exactly 12 frames at the bottom');
  assert.ok(bottom.holding.every((h) => h.inView), 'every frame in view at the bottom');
  const tops = top.inView;
  assert.ok(tops.every((id) => !bottom.inView.includes(id)), 'the top boxes are out of view');
  assert.ok(bottom.holding.every((h) => !tops.includes(h.id)), 'the top boxes hold none');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a frame that never loads falls back after 5 s', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { ids } = fx;
  const held = [];
  // the slow artifact's request, paused and never continued, wherever the frame's request is made
  const page = (chrome) => tapPage(chrome, { patterns: [{ urlPattern: `*/artifact/main/${ids.slow}/*` }], children: true, paused: (o) => { held.push(o.request.url); } });
  const { p, soon } = await libraryOnce(t, fx, { height: 3000, init: FRAMES_INIT, page });
  const slow = `artifact:${ids.slow}`, ok = `artifact:${ids.mock}`;
  const rec = `window.__frames.find((f) => f.id === ${JSON.stringify(slow)})`;
  await soon(`!!${rec}`, 'a frame put in the slow box');
  const t0 = Date.now();
  while (!held.some((u) => u.includes(`/artifact/main/${ids.slow}/`))) {
    if (Date.now() - t0 > 3000) assert.fail(`no paused request for the slow frame within 3 s (held: ${JSON.stringify(held)})`);
    await sleep(50);
  }
  // the page's own clock throughout: data-thumb-at is stamped before its wait starts, and the observer stamps
  // a frame's going out and each data-thumb change no earlier than it happened
  const at = Number(await p.ev(`${thumb(slow)}.dataset.thumbAt`));
  assert.ok(at > 0, 'the box stamped when its frame went in');
  await soon(`${thumb(slow)}.dataset.thumb === 'failed' || performance.now() - ${at} > 8000`, 'the fallback');
  const after = await p.ev(`({ gone: ${rec}.out - ${at}, frame: !!${thumb(slow)}.querySelector('iframe'), state: ${thumb(slow)}.dataset.thumb, icon: !!${thumb(slow)}.querySelector(':scope > i.icon-layout-dashboard'),
    states: window.__states.filter((s) => s.id === ${JSON.stringify(slow)} && s.t >= ${at}).map((s) => [s.v, s.t - ${at}]) })`);
  assert.equal(after.state, 'failed', 'data-thumb="failed"');
  assert.equal(after.frame, false, 'no frame');
  assert.equal(after.icon, true, 'the kind\'s icon');
  // still a frame, and live, at its own stamp + 4 s: nothing but live before the frame went out
  assert.ok(after.gone > 4000, `a frame at 4 s (out at ${after.gone} ms)`);
  assert.ok(after.states.every(([v, dt]) => v === 'live' || dt >= 5000), `live until the fallback: ${JSON.stringify(after.states)}`);
  assert.ok(after.gone >= 5000 && after.gone <= 7000, `taken out between 5 and 7 s (${after.gone} ms)`);
  // not retried; one that loads keeps its frame
  await sleep(1500);
  assert.deepEqual(await p.ev(`[${thumb(slow)}.dataset.thumb, !!${thumb(slow)}.querySelector('iframe'), window.__frames.filter((f) => f.id === ${JSON.stringify(slow)}).length]`), ['failed', false, 1], 'not retried');
  assert.deepEqual(await p.ev(`[${thumb(ok)}.dataset.thumb, !!${thumb(ok)}.querySelector('iframe')]`), ['live', true], 'a normal box keeps its frame');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a refused preview frame is the icon', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { ids } = fx;
  const { p, soon } = await libraryOnce(t, fx, { init: FRAMES_INIT });
  const live = `preview:${ids.pvLive}`;
  // on 127.0.0.1 the page's frame-src allows no preview's own origin
  assert.match(await p.ev(`${thumb(live)}.dataset.thumbSrc`), /^http:\/\/127\.0\.0\.1:\d+\/$/);
  await p.ev(`${card(live)}.scrollIntoView({ block: 'center' })`);
  const rec = `window.__frames.find((f) => f.id === ${JSON.stringify(live)})`;
  await soon(`!!${rec}`, 'a frame put in the live preview\'s box');
  await soon(`${thumb(live)}.dataset.thumb === 'failed'`, 'the refused frame failed');
  const r = await p.ev(`({ gone: ${rec}.out === undefined ? null : ${rec}.out - ${rec}.in, frame: !!${thumb(live)}.querySelector('iframe'), icon: !!${thumb(live)}.querySelector(':scope > i.icon-monitor-play') })`);
  assert.ok(r.gone !== null && r.gone < 1000, `taken out within 1 s (${r.gone} ms)`);
  assert.deepEqual([r.frame, r.icon], [false, true], 'the icon, no frame');
  await sleep(1500);
  const notLive = [ids.pvChecking, ids.pvNotRunning, ids.pvDown, ids.pvExpired].map((n) => `preview:${n}`);
  assert.deepEqual(await p.ev(`[${thumb(live)}.dataset.thumb, !!${thumb(live)}.querySelector('iframe'), window.__frames.filter((f) => f.id === ${JSON.stringify(live)}).length]`), ['failed', false, 1], 'never a frame past that, not retried');
  const inView = await p.ev(VIEW);
  for (const id of notLive) assert.ok(inView.inView.includes(id), `${id} in view`);
  assert.deepEqual(await p.ev(`${FRAMES}.filter((f) => ${JSON.stringify(notLive)}.includes(f.id))`), [], 'a preview that isn\'t live never had a frame');
  for (const id of notLive) assert.equal(await p.ev(`${thumb(id)}.dataset.thumb`), 'icon', `${id}: the icon`);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a link shows its site icon', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { ids } = fx;
  const asked = [];
  // figma's icon held (so it stays), github's refused (so it is removed)
  const page = (chrome) => tapPage(chrome, { patterns: [{ urlPattern: 'https://www.figma.com/favicon.ico' }, { urlPattern: 'https://github.com/favicon.ico' }], paused: (o, reply) => {
    asked.push(o.request.url);
    if (o.request.url.startsWith('https://github.com/')) reply('Fetch.failRequest', { requestId: o.requestId, errorReason: 'Failed' });
  } });
  const { p, soon } = await libraryOnce(t, fx, { init: FRAMES_INIT, page });
  const url = `link:${ids.linkUrl}`, remote = `link:${ids.linkRemote}`, file = `link:${ids.linkPath}`;
  await p.ev(`${card(url)}.scrollIntoView({ block: 'center' })`);
  const seen = (id) => p.ev(`(() => { const b = ${thumb(id)}, i = b.querySelector('img'); return { img: i ? [i.getAttribute('src'), i.getAttribute('referrerpolicy')] : null, text: b.textContent.trim(), icon: !!b.querySelector('i.icon-link'), frame: !!b.querySelector('iframe') }; })()`);
  assert.deepEqual(await seen(url), { img: ['https://www.figma.com/favicon.ico', 'no-referrer'], text: 'www.figma.com', icon: false, frame: false }, 'the site\'s icon and its host');
  // an icon that fails is removed; the host stays
  await soon(`!${thumb(remote)}.querySelector('img')`, 'the failed icon removed');
  assert.ok(asked.includes('https://github.com/favicon.ico'), 'github\'s icon was asked for');
  assert.deepEqual(await seen(remote), { img: null, text: 'github.com', icon: true, frame: false }, 'its host, the link icon');
  assert.deepEqual(await seen(file), { img: null, text: '', icon: true, frame: false }, 'no host: the link icon');
  await sleep(1000);
  assert.deepEqual(await p.ev(`${FRAMES}.filter((f) => f.id.startsWith('link:'))`), [], 'never a frame in a link\'s box');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a poll keeps a live frame', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { ids } = fx;
  const { p, soon } = await libraryAll(t, { fx, init: READS_INIT });
  const id = `artifact:${ids.mock}`;
  await soon(`!!${thumb(id)}.querySelector('iframe')`, 'a live frame');
  await p.ev(`${thumb(id)}.querySelector('iframe').__mark = 'kept'`);
  const reads = await p.ev('window.__dataReads');
  await soon(`window.__dataReads >= ${reads + 3}`, 'two more polls');
  assert.deepEqual(await p.ev(`(() => { const f = ${thumb(id)}.querySelector('iframe'); return [f?.__mark ?? null, f?.isConnected ?? false, ${thumb(id)}.dataset.thumb]; })()`), ['kept', true, 'live'], 'the same frame in its box');
  // another card changes: the grid is patched (that card drawn anew), and the marked frame is still the same element
  const other = `artifact:${ids.docs}`;
  await p.ev(`${card(other)}.__mark = 'old'`);
  await p.ev(`window.__fx.library.artifacts.find((a) => a.slug === ${JSON.stringify(ids.docs)}).summary = 'Now it shows the new guide'`);
  await soon(`${card(other)}.querySelector('.lib-body').textContent.includes('Now it shows the new guide')`, 'the other card patched');
  assert.equal(await p.ev(`${card(other)}.__mark ?? null`), null, 'the other card is a new node');
  assert.deepEqual(await p.ev(`(() => { const f = ${thumb(id)}.querySelector('iframe'); return [f?.__mark ?? null, f?.isConnected ?? false, ${thumb(id)}.dataset.thumb]; })()`), ['kept', true, 'live'], 'the same frame after a patch');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a card removed by a poll frees its slot', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon } = await libraryAll(t, { fx: libraryFixture({ artifacts: 60 }), height: 3000 });
  await soon(`${VIEW}.frames === 12`, 'twelve frames');
  await sleep(1000);
  const before = await p.ev(VIEW);
  assert.ok(before.srcInView > 12, `more than 12 boxes with a frame source in view (${before.srcInView})`);
  const gone = before.holding.map((h) => h.id).find((id) => id.startsWith('artifact:bulk-'));
  assert.ok(gone, 'a framed bulk card');
  const slug = gone.slice('artifact:'.length);
  await p.ev(`window.__fx.library.artifacts = window.__fx.library.artifacts.filter((a) => a.slug !== ${JSON.stringify(slug)})`);
  await soon(`!${card(gone)}`, 'the card patched away');
  const was = JSON.stringify(before.holding.map((h) => h.id));
  await soon(`(() => { const v = ${VIEW}; return v.frames === 12 && v.holding.some((h) => !${was}.includes(h.id)); })()`, 'its slot taken by the next box in view');
  await sleep(1000);
  const after = await p.ev(VIEW);
  assert.equal(after.frames, 12, 'exactly 12 frames');
  assert.ok(after.holding.every((h) => h.inView && h.id !== gone), 'every frame in a box in view that still exists');
  // nothing the thumbnails keep is a box no longer in the page (its observer let go of it)
  assert.deepEqual(await p.ev('[THUMBS.watched, THUMBS.seen, THUMBS.live].map((s) => [...s].filter((b) => !b.isConnected).length)'), [0, 0, 0], 'no detached box kept');
  assert.equal(await p.ev("[...document.querySelectorAll('iframe')].filter((f) => f.closest('.lib-thumb') && !f.closest('#lib-grid')).length"), 0);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// Last in the file (kit-925): every test before this one ran in the file's one Chrome and left none of its
// tabs open; and an origin an earlier page used starts with nothing in its storage. Run alone (a name
// pattern), no test ran before it, and the first two hold trivially.
test('one Chrome for the file: no tab left behind, and an origin used before starts empty (kit-925)', { ...CHROME, timeout: 300000 }, oneChrome);
