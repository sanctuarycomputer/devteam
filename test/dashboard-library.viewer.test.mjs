// The Library's polls, peeks, viewer, versions and Reload: the second half of test/dashboard-library.test.mjs
// (kit-925 split it so each file stays well inside run.mjs's 300 s watchdog; the fixture they share is
// test/lib/dashboard-library-fixture.mjs).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryFixture } from './lib/kit.mjs';
import './lib/chrome.mjs';
import { CHROME, FILE, LIB_ORDER, LINK_ORDER, PEEK, PEEK_REQS_INIT, READS_INIT, VIEW, idsAre, itemsOf, libraryAll, libraryOnce, oneChrome, sleep } from './lib/dashboard-library-fixture.mjs';

// the file's one Chrome closes when the file ends
after(() => FILE.chrome?.close());

test('a poll that reorders the items moves the kept cards, re-creating none', { ...CHROME, timeout: 300000 }, async (t) => {
  const fx = libraryFixture();
  const { ids } = fx;
  const { p, soon, items } = await libraryAll(t, { fx, init: READS_INIT });
  // every card marked with its own id, to tell a kept node from a new one
  await p.ev("for (const c of document.querySelectorAll('#lib-grid > .lib-card')) c.__mark = c.dataset.libId");
  // the server lists the same rows in a new order: the first mock's row moves to the end, behind every other mock
  const rows = fx.patch.library.artifacts, at = rows.findIndex((a) => a.slug === ids.mock);
  const reordered = [...rows.slice(0, at), ...rows.slice(at + 1), rows[at]];
  const want = itemsOf({ ...fx.patch, library: { ...fx.patch.library, artifacts: reordered } }).items.map((x) => x.id);
  assert.notDeepEqual(want, items.map((x) => x.id), 'the new order differs from the old');
  assert.deepEqual([...want].sort(), items.map((x) => x.id).sort(), 'the same items');
  await p.ev(`window.__fx.library.artifacts = ${JSON.stringify(reordered)}`);
  await soon(idsAre(want), 'the cards in the new order');
  // every card is the node it was
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#lib-grid > .lib-card')].filter((c) => c.__mark !== c.dataset.libId).map((c) => c.dataset.libId)"), [], 'no card re-created');
  // and later polls keep that order and those nodes
  const reads = await p.ev('window.__dataReads');
  await soon(`window.__dataReads >= ${reads + 3}`, 'two more polls');
  assert.equal(await p.ev(idsAre(want)), true, 'the new order kept');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#lib-grid > .lib-card')].filter((c) => c.__mark !== c.dataset.libId).length"), 0, 'still no card re-created');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('no thumbnail frame while the viewer covers the grid', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, ids } = await libraryOnce(t, libraryFixture());
  const frames = "document.querySelectorAll('.lib-thumb iframe').length";
  await soon(`${frames} > 0`, 'frames in the grid');
  // the viewer's page, framed again in a thumbnail, would talk to this window beside the stage's own frame
  await p.click(`[data-lib-id="artifact:${ids.mock}"] .lib-title`);
  await soon(`!document.getElementById('artifact-view').hidden && ${frames} === 0`, 'every thumbnail frame out while the viewer is open');
  await sleep(1000);
  assert.equal(await p.ev(frames), 0, 'and none comes back while it is open');
  await p.click('#av-close');
  await soon(`document.getElementById('artifact-view').hidden && ${frames} > 0`, 'the frames back once it closes');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('Open in side peek opens the item\'s properties', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, ids, items } = await libraryAll(t);
  const id = `artifact:${ids.drafted}`;
  const x = items.find((i) => i.id === id);
  const sel = `#lib-grid > .lib-card[data-lib-id="${id}"] .card-head details.menu`;
  await p.click(`${sel} > summary`);
  await soon(`document.querySelector('${sel}').open`, 'the ⋯ menu open');
  await p.click(`${sel} [data-menu-open]`);
  // the menu writes it encoded, #lib/artifact%3A<slug>: a legacy head, rewritten to Library's head plus p (kit-268)
  await soon(`(() => { const h = parseHead(location.hash, SHELL_ROUTES); return h.page === 'library' && decodeURIComponent(h.state?.p ?? '') === ${JSON.stringify(`lib/${id}`)}; })() && location.hash.startsWith('#library') && !document.getElementById('drawer').hidden`, 'the peek on the item, over Library');
  await soon(`${PEEK}.rows.length > 3`, 'its properties');
  const pk = await p.ev(PEEK);
  assert.equal(pk.shown, true);
  assert.equal(pk.type, 'Library item', 'the bar\'s type badge');
  assert.equal(pk.title, x.title, 'the item\'s title in the bar');
  assert.deepEqual(pk.rows[0].slice(0, 2), ['ID', id], 'ID first, the item id');
  const dts = pk.rows.map((r) => r[0]);
  assert.deepEqual(dts, ['ID', 'Kind', 'Drawn by', 'For', 'Where', 'Updated', 'How it changes'], 'the drafted artifact\'s properties, in order');
  const row = (k) => pk.rows.find((r) => r[0] === k);
  assert.match(row('Kind')[1], /Mock/);
  assert.deepEqual(row('Drawn by')[2], [`#planner/${ids.feat1}`], 'Drawn by: a link to the session');
  assert.deepEqual(row('For')[2], [`#feature/${ids.feat1}`]);
  assert.match(row('Where')[1], new RegExp(`draft.*in ${ids.wt2}`), 'the newest draft\'s worktree');
  assert.deepEqual(row('Where')[2], [`#ticket/${ids.wt2}`]);
  assert.equal(row('How it changes')[1], 'Shift+click it and say so in a thread');
  // then the thumbnail at the peek's width, then the summary
  assert.equal(pk.thumb, true, 'the thumbnail box after the properties');
  assert.ok(Math.abs(pk.thumbW - pk.bodyW) <= 1, `the thumbnail at the peek's width (${pk.thumbW} against ${pk.bodyW})`);
  assert.equal(pk.measure, x.summary, 'the summary');
  // a published one has Published, with its details, in its place; a broken one its Error
  await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(`artifact:${ids.public}`)}`)}`);
  await soon(`${PEEK}.rows[0]?.[1] === ${JSON.stringify(`artifact:${ids.public}`)}`, 'the public artifact\'s peek');
  const pub = await p.ev(PEEK);
  assert.deepEqual(pub.rows.map((r) => r[0]), ['ID', 'Kind', 'Drawn by', 'For', 'Where', 'Published', 'Updated', 'How it changes']);
  assert.match(pub.rows.find((r) => r[0] === 'Where')[1], /Landed on main/);
  assert.match(pub.rows.find((r) => r[0] === 'Published')[1], /recorded .* from the dashboard/);
  await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(`artifact:${ids.broken}`)}`)}`);
  await soon(`${PEEK}.rows[0]?.[1] === ${JSON.stringify(`artifact:${ids.broken}`)}`, 'the broken artifact\'s peek');
  const bad = await p.ev(PEEK);
  assert.deepEqual(bad.rows.find((r) => r[0] === 'Error')?.[1], 'manifest.json: title is missing');
  // its row's own fields still show: its time (it names no by and no for)
  assert.deepEqual(bad.rows.map((r) => r[0]), ['ID', 'Kind', 'Where', 'Error', 'Updated', 'How it changes'], 'a broken one: what its row has');
  // every item's peek: ID first, How it changes last, the rows in the spec's order
  for (const i of items) {
    await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(i.id)}`)}`);
    await soon(`${PEEK}.rows[0]?.[1] === ${JSON.stringify(i.id)}`, `${i.id}'s peek`);
    const r = (await p.ev(PEEK)).rows.map((x) => x[0]);
    const order = i.kind === 'link' ? LINK_ORDER : LIB_ORDER;
    assert.deepEqual(r, order.filter((k) => r.includes(k)), `${i.id}: rows in order (${r.join(', ')})`);
    assert.equal(r.length, new Set(r).size, `${i.id}: each row once`);
    assert.deepEqual([r[0], r[1], r.at(-1)], ['ID', 'Kind', 'How it changes'], `${i.id}: ID, Kind first, How it changes last`);
  }
  // an unknown id: not found, the type badge still the item's
  await p.ev("location.hash = '#lib/artifact%3Ano-such-thing'");
  await soon("document.querySelector('#drawer-bar-title .dtitle')?.textContent === 'artifact:no-such-thing'", 'not found');
  assert.equal(await p.ev("document.querySelector('#drawer-bar-title .dtype .badge')?.textContent"), 'Library item');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a link\'s peek has its details', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, ids } = await libraryAll(t);
  await p.ev(`location.hash = ${JSON.stringify(`#lib/link:${ids.linkUrl}`)}`);
  await soon(`${PEEK}.rows[0]?.[1] === ${JSON.stringify(`link:${ids.linkUrl}`)}`, 'the link\'s peek');
  const pk = await p.ev(PEEK);
  assert.equal(pk.type, 'Library item');
  assert.equal(pk.title, 'The pay flow in Figma');
  assert.deepEqual(pk.rows.map((r) => r[0]), ['ID', 'Kind', 'Where', 'For', 'Notes', 'How it changes'], 'a link\'s Kind, Where, For, Notes');
  const row = (k) => pk.rows.find((r) => r[0] === k);
  assert.match(row('Kind')[1], /Link/);
  assert.match(row('Kind')[1], /url/, 'the link\'s own kind');
  assert.match(row('Where')[1], /https:\/\/www\.figma\.com\/file\/pay-flow/);
  assert.deepEqual(row('For')[2], [`#goal/${ids.goal1}`]);
  assert.equal(row('Notes')[1], 'The screens the pay tickets build');
  assert.equal(row('How it changes')[1], 'Shift+click it and say so in a thread');
  // a local remote's ↗ opens this peek (T2): its Where is the remote and path
  await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(`link:${ids.linkPath}`)}`)}`);
  await soon(`${PEEK}.rows[0]?.[1] === ${JSON.stringify(`link:${ids.linkPath}`)}`, 'the path link\'s peek');
  const path_ = await p.ev(PEEK);
  assert.match(path_.rows.find((r) => r[0] === 'Where')[1], /docs\/devteam\/project\/designs\/pay\.md/);
  assert.deepEqual(path_.rows.find((r) => r[0] === 'For')[2], [`#feature/${ids.feat1}`]);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a preview\'s peek: its state and who drew it', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, ids } = await libraryAll(t);
  const peekOn = async (id) => {
    await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(id)}`)}`);
    await soon(`${PEEK}.rows[0]?.[1] === ${JSON.stringify(id)}`, `${id}'s peek`);
    return Object.fromEntries((await p.ev(PEEK)).rows.map(([k, v, a]) => [k, { v, a }]));
  };
  const down = await peekOn(`preview:${ids.pvDown}`);
  assert.deepEqual(Object.keys(down), ['ID', 'Kind', 'Drawn by', 'State', 'Updated', 'How it changes']);
  assert.match(down.State.v, /^not answering down since .+/, 'State: the card\'s words, and since when');
  assert.deepEqual(down['Drawn by'].a, [`#planner/${ids.feat1}`], 'Drawn by: the planner\'s session');
  const live = await peekOn(`preview:${ids.pvLive}`);
  assert.equal(live.State.v, 'live');
  assert.deepEqual(live['Drawn by'].a, [`#ticket/${ids.tBuilding}`], 'Drawn by: the ticket\'s session');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a lib peek asks the server for no peek', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, ids } = await libraryAll(t, { init: `${READS_INIT}\n${PEEK_REQS_INIT}` });
  for (const id of [`artifact:${ids.drafted}`, `link:${ids.linkUrl}`, 'artifact:no-such-thing']) {
    await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(id)}`)}`);
    await soon(`document.querySelector('#drawer-bar-title .dtitle')?.textContent.length > 0 && (${PEEK}.rows[0]?.[1] === ${JSON.stringify(id)})`, `${id}'s peek`);
    // through three refreshes (each one asks again for the open object's peek, unless it is missing)
    const n = await p.ev('window.__dataReads');
    await soon(`window.__dataReads >= ${n + 3}`, 'three refreshes');
  }
  assert.deepEqual(await p.ev('window.__peekReqs'), [], 'no /api/peek request');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('the peek\'s frame is one of the 12', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon } = await libraryAll(t, { fx: libraryFixture({ artifacts: 60 }), height: 3000 });
  await soon(`${VIEW}.frames === 12`, 'twelve frames');
  await sleep(1000);
  const before = await p.ev(VIEW);
  const framed = before.holding.map((h) => h.id).find((id) => id.startsWith('artifact:'));
  assert.ok(framed, 'a framed artifact');
  // the grid frame farthest from the viewport's centre is the one that makes room (any of those tied for farthest)
  const farthest = await p.ev(`(() => { const d = (b) => { const r = b.getBoundingClientRect(); return Math.hypot((r.left + r.right - innerWidth) / 2, (r.top + r.bottom - innerHeight) / 2); };
    const xs = [...document.querySelectorAll('#lib-grid .lib-thumb')].filter((b) => b.querySelector('iframe')), m = Math.max(...xs.map(d));
    return xs.filter((b) => d(b) > m - 0.5).map((b) => b.closest('.lib-card').dataset.libId); })()`);
  const all = "document.querySelectorAll('.lib-thumb iframe').length";
  const inPeek = "document.querySelectorAll('#drawer-body .lib-thumb iframe').length";
  await p.ev(`location.hash = ${JSON.stringify(`#lib/${encodeURIComponent(framed)}`)}`);
  const box = "document.querySelector('#drawer-body .lib-thumb')";
  await soon(`!!${box}?.querySelector('iframe')`, 'the peek\'s box holds a frame');
  await sleep(1000);
  assert.equal(await p.ev(`${box}.dataset.thumb`), 'live');
  assert.equal(await p.ev(`${box}.querySelector('iframe').getAttribute('src') === ${box}.dataset.thumbSrc`), true);
  assert.deepEqual(await p.ev(`[${all}, ${inPeek}, ${VIEW}.frames]`), [12, 1, 11], '12 in all: 1 in the peek, 11 in the grid');
  const open = await p.ev(VIEW);
  const gone = before.holding.map((h) => h.id).filter((id) => !open.holding.some((h) => h.id === id));
  assert.equal(gone.length, 1, 'one grid frame made room');
  assert.ok(farthest.includes(gone[0]), `the grid frame farthest from the centre made room (${gone[0]}; farthest: ${farthest.join(', ')})`);
  // closed: its slot goes back to the grid
  await p.key('Escape');
  await soon("document.getElementById('drawer').hidden", 'the peek closed');
  await soon(`${VIEW}.frames === 12 && ${inPeek} === 0`, 'the grid back to 12');
  await sleep(1000);
  assert.deepEqual(await p.ev(`[${all}, ${VIEW}.frames]`), [12, 12]);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('a cold link opens over the Library', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go, ids } = await libraryAll(t);
  await go(`#lib/${encodeURIComponent(`artifact:${ids.drafted}`)}`);
  await soon(`!document.getElementById('drawer').hidden && ${PEEK}.rows[0]?.[1] === ${JSON.stringify(`artifact:${ids.drafted}`)}`, 'the peek on a cold load');
  assert.equal(await p.ev('history.state.page'), '#library', 'over the Library');
  assert.equal(await p.ev("document.getElementById('library').classList.contains('on')"), true, 'the Library under it');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// Last in the file (kit-925): every test before this one ran in the file's one Chrome and left none of its
// tabs open; and an origin an earlier page used starts with nothing in its storage. Run alone (a name
// pattern), no test ran before it, and the first two hold trivially.
test('one Chrome for the file: no tab left behind, and an origin used before starts empty (kit-925)', { ...CHROME, timeout: 300000 }, oneChrome);
