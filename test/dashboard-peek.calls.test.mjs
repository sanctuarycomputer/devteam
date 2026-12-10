// The side peek (kit-88): every supervisor call's Correct in its peek, the 3rd of every 4 calls; every detail stays, the odd-numbered groups (split from test/dashboard-peek.test.mjs, kit-226).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { peekPage, peekHashes, peekDrawn, inventory, INV_HAS, peekFixtureBuild, peekFixtureCopy, half, quarter } from './lib/dashboard-peek-fixture.mjs';
// the head a legacy peek head opens to from the head on screen (kit-268): its page and state, with the legacy head's
// p, by the page's own parseHead and headFor
const OVER_HERE = (legacy) => `headFor((() => { const h = parseHead(location.hash, SHELL_ROUTES), l = parseHead(${JSON.stringify(legacy)}, SHELL_ROUTES); return { page: h.page, state: { ...h.state, p: l.state.p } }; })())`;

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// peekFixture's project, built once for this file's parts before the first starts (lib/dashboard-peek-fixture.mjs)
before(() => { if (canDrive) peekFixtureBuild(); });

test('the peeks (part 5 of 10: may correct, the 3rd of every 4 calls)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
  const NOT_A_RECORD = ['lib', 'class', 'recurring', 'builtin', 'chore'];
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
    // the hash is a legacy head ('#ticket/<id>', '#file?path=…', peekHashes'): the router rewrites it to Board's head plus its p
    // (kit-268), w, read from the page's own parseHead and headFor. Only a hash that is neither is set again
    const w = JSON.stringify(await p.ev(OVER_HERE(hash)));
    const told = async () => `set again ${await p.ev('window.__resets')} times; read in between: ${JSON.stringify(await p.ev('[...window.__seen]'))}; ${await p.ev('window.__navn')} navigations on this visit`;
    await p.ev(`window.__resets = 0; window.__seen = new Set(); location.hash = ${h}; void 0`);
    await soon(`location.hash === ${w} || (location.hash !== ${h} && window.__resets < 3 && (window.__resets++, window.__seen.add(location.hash), location.hash = ${h}), false) || window.__resets > 2`, `${key}: its hash`);
    if (await p.ev(`location.hash !== ${w}`)) assert.fail(`${key}: ${hash} (${w}) did not take: ${await told()}`);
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
      // (a legacy head: p replaced over the page under the peek, kit-268)
      const want = await p.ev(OVER_HERE(`#${kind}/${encodeURIComponent(id)}`));
      await p.ev(`location.hash = ${JSON.stringify(`#${kind}/${encodeURIComponent(id)}`)}`);
      await soon(`location.hash === ${JSON.stringify(want)} && DRAWER.id === ${JSON.stringify(id)} && !!document.querySelector('#drawer-body section.attrs')`, `${id}: its peek`);
      // drawn to its History before the next one: a peek still loading when the hash moves on is not the page's to finish
      await soon(peekDrawn(kind), `${id}: drawn`);
      return p.ev("[...document.querySelectorAll('#drawer-body dt')].find((x) => x.textContent.trim() === 'How it changes').nextElementSibling.innerHTML");
    };
    for (const [i, [kind, id]] of quarter([...open.entries()], 3)) {
      assert.match(await howOf(kind, id), new RegExp(`<button[^>]*class="ghost mini"[^>]*data-thread-on="${kind}:${id}"[^>]*>Correct</button>`), `call ${i} (${id}): Correct`);
    }
    assert.match(await howOf(done[0][0], done[0][1]), /Corrected/, 'a corrected call says Corrected');
    await p.ev("location.hash = '#board'");
    await soon("!document.body.classList.contains('peek-open')", 'back on Board');
  });
});

test('the peeks (part 9 of 10: every detail stays, its odd-numbered groups of records)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
  const NOT_A_RECORD = ['lib', 'class', 'recurring', 'builtin', 'chore'];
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
    // the hash is a legacy head ('#ticket/<id>', '#file?path=…', peekHashes'): the router rewrites it to Board's head plus its p
    // (kit-268), w, read from the page's own parseHead and headFor. Only a hash that is neither is set again
    const w = JSON.stringify(await p.ev(OVER_HERE(hash)));
    const told = async () => `set again ${await p.ev('window.__resets')} times; read in between: ${JSON.stringify(await p.ev('[...window.__seen]'))}; ${await p.ev('window.__navn')} navigations on this visit`;
    await p.ev(`window.__resets = 0; window.__seen = new Set(); location.hash = ${h}; void 0`);
    await soon(`location.hash === ${w} || (location.hash !== ${h} && window.__resets < 3 && (window.__resets++, window.__seen.add(location.hash), location.hash = ${h}), false) || window.__resets > 2`, `${key}: its hash`);
    if (await p.ev(`location.hash !== ${w}`)) assert.fail(`${key}: ${hash} (${w}) did not take: ${await told()}`);
    if (await p.ev('window.__resets') > 0) t.diagnostic(`${key}: ${hash} ${await told()}`);
    return kind;
  };

  // Every detail stays (spec §2.4): one assertion per item of the design's peek inventory (the table
  // above), read on the peek of the fixture record that draws it. A row the page draws after the peek
  // (a thread's ticket, a sensor's series, a file's text) is read again for a few seconds first.
  await t.test('every detail stays: the peek inventory, item by item', async () => {
    // a decision on a standing rule, read here only (its How it changes isn't one of §2.2's cases)
    H.decisionRule = ['decision', `#decision/${encodeURIComponent(ids.decisionRule)}`];
    const rows = inventory(ids);
    const kinds = new Set(rows.map((r) => H[r.on]?.[0]));
    assert.deepEqual([...kinds].sort(), await recordKinds(), 'the inventory covers every peek kind');
    const groups = new Map();
    for (const r of rows) {
      assert.ok(H[r.on], `${r.item}: ${r.on} is a fixture record`);
      (groups.get(r.on) ?? groups.set(r.on, []).get(r.on)).push(r);
    }
    const failed = [];
    let asserted = 0;
    for (const [on, rs] of half([...groups], 1)) {
      const kind = await open(on);
      await soon(peekDrawn(kind), `${on}: drawn`);
      for (const r of rs.filter((x) => !x.inject && !x.custom)) {
        const end = Date.now() + 8000;
        let got = await p.ev(`(${INV_HAS})(${JSON.stringify(r.selectorOrText)})`);
        while (got !== true && Date.now() < end) {
          await new Promise((res) => setTimeout(res, 250));
          got = await p.ev(`(${INV_HAS})(${JSON.stringify(r.selectorOrText)})`);
        }
        asserted++;
        if (got !== true) failed.push(`${r.kind} (${on}) ${r.item}: ${r.selectorOrText}: ${got}`);
      }
      // injected: the patch, the redraw and the read in one turn of the page
      const injected = rs.filter((x) => x.inject);
      for (const r of injected) {
        const got = await p.ev(`(() => { ${r.inject} redraw(); return (${INV_HAS})(${JSON.stringify(r.selectorOrText)}); })()`);
        asserted++;
        if (got !== true) failed.push(`${r.kind} (${on}) ${r.item} [injected: ${r.why}]: ${r.selectorOrText}: ${got}`);
      }
      // the page's own data back for the rows after: a fresh visit
      if (injected.length) await visit();
      // the view the owner chose is kept (localStorage devteam.mdview): Raw, then the peek again, then
      // a fresh load of the page; Rendered put back after
      for (const r of rs.filter((x) => x.custom)) {
        asserted++;
        const view = "(() => { const b = document.getElementById('drawer-body'); const raw = b.querySelector('pre[data-md=\"raw\"]'), md = b.querySelector('.md[data-md=\"rendered\"]'); return { pressed: b.querySelector('[data-mdview=\"raw\"]')?.getAttribute('aria-selected'), raw: !!raw && !raw.hidden, md: !!md && md.hidden, stored: localStorage.getItem('devteam.mdview') }; })()";
        const want = { pressed: 'true', raw: true, md: true, stored: 'raw' };
        const seen = [];
        await p.ev("document.querySelector('#drawer-body [data-mdview=\"raw\"]').click(); void 0");
        await soon(`${view}.raw`, 'Raw shown');
        seen.push(['clicked', await p.ev(view)]);
        await open(on);
        await soon(`${peekDrawn('file')} && !!document.querySelector('#drawer-body pre[data-md="raw"]')`, `${on}: drawn again`);
        seen.push(['opened again', await p.ev(view)]);
        await visit();
        await open(on);
        await soon(`${peekDrawn('file')} && !!document.querySelector('#drawer-body pre[data-md="raw"]')`, `${on}: drawn after a load`);
        seen.push(['after a load', await p.ev(view)]);
        for (const [when, v] of seen) if (JSON.stringify(v) !== JSON.stringify(want)) failed.push(`${r.kind} (${on}) ${r.item} (${when}): ${JSON.stringify(v)}`);
        await p.ev("document.querySelector('#drawer-body [data-mdview=\"rendered\"]').click(); void 0");
        await soon("localStorage.getItem('devteam.mdview') === 'rendered'", 'Rendered put back');
      }
    }
    assert.equal(asserted, half([...groups], 1).flatMap(([, rs]) => rs).length, 'every row was read');
    assert.deepEqual(failed, [], `inventory items missing from their peek (${failed.length} of ${rows.length})`);
  });
});
