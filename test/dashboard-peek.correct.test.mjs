// The side peek (kit-88): every supervisor call's Correct in its peek; an answered card anchored once (split from test/dashboard-peek.test.mjs, kit-226).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { peekPage, peekHashes, peekDrawn, peekFixtureBuild, peekFixtureCopy, half } from './lib/dashboard-peek-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// peekFixture's project, built once for this file's parts before the first starts (lib/dashboard-peek-fixture.mjs)
before(() => { if (canDrive) peekFixtureBuild(); });

test('the peeks (part 3 of 8: may correct, its odd-numbered calls)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, size, soon, load } = await peekPage(t, { fixture: peekFixtureCopy, name: 'peeks' });
  await size(1440, 900);
  // Chrome throttles a page's navigations: past 200 in 10 s it drops the rest until the window ends
  // ("Throttling navigation to prevent the browser from hanging" on the console; the hash stays as it
  // was). Each open() costs 4 (two hash sets, each stamped by the router's replaceState), so a walk
  // over the kinds passes 200 in a few seconds. The page counts its own (the Navigation API's navigate
  // fires for each), and past NAV_BUDGET the walk goes on from a fresh visit.
  const NAV_BUDGET = 120;
  const visit = async () => {
    await load('#board');
    await p.ev("window.__navn = 0; navigation.addEventListener('navigate', () => { window.__navn++; }); void 0");
  };
  await visit();
  const H = peekHashes(ids);
  // lib: a Library item has no server record and no History section; its rows are tested in test/dashboard-library.test.mjs
  // class: a kind of decision (kit-93) is a row of the trust table, with no record and no History; tested in test/dashboard-autonomy.test.mjs
  // recurring, builtin: a job's and a built-in job's peek (kit-166) have no record and no History; tested in test/recurring-dashboard.test.mjs
  const NOT_A_RECORD = ['lib', 'class', 'recurring', 'builtin'];
  // TYPE_META's kinds less NOT_A_RECORD, each exception checked to be a TYPE_META kind (a stale one goes red)
  const recordKinds = async () => {
    const all = await p.ev('Object.keys(TYPE_META)');
    for (const k of NOT_A_RECORD) assert.ok(all.includes(k), `NOT_A_RECORD: ${k} is a TYPE_META kind`);
    return all.filter((k) => !NOT_A_RECORD.includes(k)).sort();
  };
  const open = async (key) => {
    const [kind, hash] = H[key];
    if (await p.ev('window.__navn') > NAV_BUDGET) await visit();
    await p.ev("location.hash = '#board'");
    await soon("!document.body.classList.contains('peek-open')", 'back on Board');
    // a hash that doesn't take is set again, but at most twice: more is the throttle back (or the app
    // moving the hash), told with the count and the hashes read in between ('#board' alone: dropped)
    const h = JSON.stringify(hash);
    const told = async () => `set again ${await p.ev('window.__resets')} times; read in between: ${JSON.stringify(await p.ev('[...window.__seen]'))}; ${await p.ev('window.__navn')} navigations on this visit`;
    await p.ev(`window.__resets = 0; window.__seen = new Set(); location.hash = ${h}; void 0`);
    await soon(`location.hash === ${h} || (window.__resets < 3 && (window.__resets++, window.__seen.add(location.hash), location.hash = ${h}), false) || window.__resets > 2`, `${key}: its hash`);
    if (await p.ev(`location.hash !== ${h}`)) assert.fail(`${key}: ${hash} did not take: ${await told()}`);
    if (await p.ev('window.__resets') > 0) t.diagnostic(`${key}: ${hash} ${await told()}`);
    return kind;
  };

  // kit-96: the Decide tab has no 80-row cap now, so every uncorrected supervisor call has its Correct, whatever its place in
  // the list (this test had checked the 80th row's Correct and the 81st's absence), and a corrected one says Corrected
  await t.test('may correct: every uncorrected supervisor call has its Correct in its peek; a corrected one says Corrected', async () => {
    const calls = await p.ev('(() => { const rs = DATA.ooda.decisions.filter((r) => r.who === "supervisor" && ["decision", "act"].includes(r.kind) && !(r.kind === "act" && r.decision)); return { all: rs.map((r) => [r.kind, r.id, !!r.correction]), mine: rs.findIndex((r) => r.id === ' + JSON.stringify(ids.decisionNotMine) + ') }; })()');
    const open = calls.all.filter((c) => !c[2]), done = calls.all.filter((c) => c[2]);
    assert.ok(open.length > 80, `more uncorrected calls than the old cap of 80: ${open.length}`);
    assert.ok(calls.mine >= 80, `decisionNotMine is past the old cap: at ${calls.mine}`);
    assert.ok(done.length > 0, 'a corrected call');
    const howOf = async (kind, id) => {
      // a peek to the next one (the page's own way, as from a link in a peek): a hop back to Board between a hundred of them raced its close
      await p.ev(`location.hash = ${JSON.stringify(`#${kind}/${encodeURIComponent(id)}`)}`);
      await soon(`decodeURIComponent(location.hash) === ${JSON.stringify(`#${kind}/${id}`)} && DRAWER.id === ${JSON.stringify(id)} && !!document.querySelector('#drawer-body section.attrs')`, `${id}: its peek`);
      // drawn to its History before the next one: a peek still loading when the hash moves on is not the page's to finish
      await soon(peekDrawn(kind), `${id}: drawn`);
      return p.ev("[...document.querySelectorAll('#drawer-body dt')].find((x) => x.textContent.trim() === 'How it changes').nextElementSibling.innerHTML");
    };
    for (const [i, [kind, id]] of half([...open.entries()], 1)) {
      assert.match(await howOf(kind, id), new RegExp(`<button[^>]*class="ghost mini"[^>]*data-thread-on="${kind}:${id}"[^>]*>Correct</button>`), `call ${i} (${id}): Correct`);
    }
    assert.match(await howOf(done[0][0], done[0][1]), /Corrected/, 'a corrected call says Corrected');
    await p.ev("location.hash = '#board'");
    await soon("!document.body.classList.contains('peek-open')", 'back on Board');
  });
});

test('the peeks (part 4 of 8: may correct, its even-numbered calls; an answered card)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, size, soon, load } = await peekPage(t, { fixture: peekFixtureCopy, name: 'peeks' });
  await size(1440, 900);
  // Chrome throttles a page's navigations: past 200 in 10 s it drops the rest until the window ends
  // ("Throttling navigation to prevent the browser from hanging" on the console; the hash stays as it
  // was). Each open() costs 4 (two hash sets, each stamped by the router's replaceState), so a walk
  // over the kinds passes 200 in a few seconds. The page counts its own (the Navigation API's navigate
  // fires for each), and past NAV_BUDGET the walk goes on from a fresh visit.
  const NAV_BUDGET = 120;
  const visit = async () => {
    await load('#board');
    await p.ev("window.__navn = 0; navigation.addEventListener('navigate', () => { window.__navn++; }); void 0");
  };
  await visit();
  const H = peekHashes(ids);
  // lib: a Library item has no server record and no History section; its rows are tested in test/dashboard-library.test.mjs
  // class: a kind of decision (kit-93) is a row of the trust table, with no record and no History; tested in test/dashboard-autonomy.test.mjs
  // recurring, builtin: a job's and a built-in job's peek (kit-166) have no record and no History; tested in test/recurring-dashboard.test.mjs
  const NOT_A_RECORD = ['lib', 'class', 'recurring', 'builtin'];
  // TYPE_META's kinds less NOT_A_RECORD, each exception checked to be a TYPE_META kind (a stale one goes red)
  const recordKinds = async () => {
    const all = await p.ev('Object.keys(TYPE_META)');
    for (const k of NOT_A_RECORD) assert.ok(all.includes(k), `NOT_A_RECORD: ${k} is a TYPE_META kind`);
    return all.filter((k) => !NOT_A_RECORD.includes(k)).sort();
  };
  const open = async (key) => {
    const [kind, hash] = H[key];
    if (await p.ev('window.__navn') > NAV_BUDGET) await visit();
    await p.ev("location.hash = '#board'");
    await soon("!document.body.classList.contains('peek-open')", 'back on Board');
    // a hash that doesn't take is set again, but at most twice: more is the throttle back (or the app
    // moving the hash), told with the count and the hashes read in between ('#board' alone: dropped)
    const h = JSON.stringify(hash);
    const told = async () => `set again ${await p.ev('window.__resets')} times; read in between: ${JSON.stringify(await p.ev('[...window.__seen]'))}; ${await p.ev('window.__navn')} navigations on this visit`;
    await p.ev(`window.__resets = 0; window.__seen = new Set(); location.hash = ${h}; void 0`);
    await soon(`location.hash === ${h} || (window.__resets < 3 && (window.__resets++, window.__seen.add(location.hash), location.hash = ${h}), false) || window.__resets > 2`, `${key}: its hash`);
    if (await p.ev(`location.hash !== ${h}`)) assert.fail(`${key}: ${hash} did not take: ${await told()}`);
    if (await p.ev('window.__resets') > 0) t.diagnostic(`${key}: ${hash} ${await told()}`);
    return kind;
  };

  // kit-96: the Decide tab has no 80-row cap now, so every uncorrected supervisor call has its Correct, whatever its place in
  // the list (this test had checked the 80th row's Correct and the 81st's absence), and a corrected one says Corrected
  await t.test('may correct: every uncorrected supervisor call has its Correct in its peek; a corrected one says Corrected', async () => {
    const calls = await p.ev('(() => { const rs = DATA.ooda.decisions.filter((r) => r.who === "supervisor" && ["decision", "act"].includes(r.kind) && !(r.kind === "act" && r.decision)); return { all: rs.map((r) => [r.kind, r.id, !!r.correction]), mine: rs.findIndex((r) => r.id === ' + JSON.stringify(ids.decisionNotMine) + ') }; })()');
    const open = calls.all.filter((c) => !c[2]), done = calls.all.filter((c) => c[2]);
    assert.ok(open.length > 80, `more uncorrected calls than the old cap of 80: ${open.length}`);
    assert.ok(calls.mine >= 80, `decisionNotMine is past the old cap: at ${calls.mine}`);
    assert.ok(done.length > 0, 'a corrected call');
    const howOf = async (kind, id) => {
      // a peek to the next one (the page's own way, as from a link in a peek): a hop back to Board between a hundred of them raced its close
      await p.ev(`location.hash = ${JSON.stringify(`#${kind}/${encodeURIComponent(id)}`)}`);
      await soon(`decodeURIComponent(location.hash) === ${JSON.stringify(`#${kind}/${id}`)} && DRAWER.id === ${JSON.stringify(id)} && !!document.querySelector('#drawer-body section.attrs')`, `${id}: its peek`);
      // drawn to its History before the next one: a peek still loading when the hash moves on is not the page's to finish
      await soon(peekDrawn(kind), `${id}: drawn`);
      return p.ev("[...document.querySelectorAll('#drawer-body dt')].find((x) => x.textContent.trim() === 'How it changes').nextElementSibling.innerHTML");
    };
    for (const [i, [kind, id]] of half([...open.entries()], 2)) {
      assert.match(await howOf(kind, id), new RegExp(`<button[^>]*class="ghost mini"[^>]*data-thread-on="${kind}:${id}"[^>]*>Correct</button>`), `call ${i} (${id}): Correct`);
    }
    assert.match(await howOf(done[0][0], done[0][1]), /Corrected/, 'a corrected call says Corrected');
    await p.ev("location.hash = '#board'");
    await soon("!document.body.classList.contains('peek-open')", 'back on Board');
  });

  await t.test('an answered card is anchored once: in the Inbox, never in a peek', async () => {
    await p.ev("location.hash = '#inbox'");
    await soon(`!!document.getElementById('a-${ids.qDefaulted}')`, 'the defaulted card in the Answered list');
    for (const hash of [`#q/${encodeURIComponent(ids.qDefaulted)}`, `#decision/${encodeURIComponent(ids.decision)}`]) {
      await p.ev(`location.hash = ${JSON.stringify(hash)}`);
      await soon(peekDrawn(hash.startsWith('#q/') ? 'q' : 'decision'), `${hash} over the Inbox`);
      assert.ok(await p.ev(`[...document.querySelectorAll('#drawer-body .card a[href="#q/${encodeURIComponent(ids.qDefaulted)}"]')].length > 0`), `${hash}: the answered card is in the peek`);
      assert.equal(await p.ev(`document.querySelectorAll('#a-${ids.qDefaulted}').length`), 1, `${hash}: one #a-<qid>`);
      assert.equal(await p.ev(`!!document.getElementById('a-${ids.qDefaulted}').closest('#drawer')`), false, `${hash}: and not in the peek`);
      await p.ev("location.hash = '#inbox'");
      await soon("!document.body.classList.contains('peek-open')", 'the peek closed');
    }
  });
});
