// The side peek (kit-88): nothing permanent in a peek (split from test/dashboard-peek.test.mjs, kit-226).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { peekPage, peekHashes, peekDrawn, peekFixtureBuild, peekFixtureCopy, half } from './lib/dashboard-peek-fixture.mjs';
// the head a legacy peek head opens to from the head on screen (kit-268): its page and state, with the legacy head's
// p, by the page's own parseHead and headFor
// the peek in the address (kit-268): the head's p, the peek's own head (a data-open value), decoded; '' with no peek
const PEEK_HEAD = "decodeURIComponent(parseHead(location.hash, SHELL_ROUTES).state?.p ?? '')";
const OVER_HERE = (legacy) => `headFor((() => { const h = parseHead(location.hash, SHELL_ROUTES), l = parseHead(${JSON.stringify(legacy)}, SHELL_ROUTES); return { page: h.page, state: { ...h.state, p: l.state.p } }; })())`;

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// peekFixture's project, built once for this file's parts before the first starts (lib/dashboard-peek-fixture.mjs)
before(() => { if (canDrive) peekFixtureBuild(); });

test('the peeks (part 7 of 10: no permanent action, its even-numbered peeks)', { skip: SKIP, timeout: 600000 }, async (t) => {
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

  // Nothing permanent in a peek (spec §2.3): every control in every kind's body is one of the writes
  // §2.3 keeps (never clicked here), a thread starter (each clicked below), one that moves the peek or
  // the page (Open in side peek, the Answered link: checked elsewhere), or a click on it writes nothing
  // and leaves the peek on its record: the views (Rendered / Raw), Copy ID and anything else. Each
  // Start a thread drafts a thread on its own record; the lesson's Retire it is one of them.
  await t.test('no permanent action', async () => {
    const ALLOW = '[data-hold-id], [data-correct], [data-correct-send], [data-impact], [data-reason], [data-thread-on], [data-menu-open], [data-answered-go]';
    // a card in the peek that opens its own record's peek (a ticket card on a goal, a problem card): a
    // link (§5's peek inside a peek), not clicked in the loop; one per kind is clicked last, below
    const NAV = '[data-ticket], [data-open]';
    // every non-GET fetch, recorded (again on each fresh visit open() starts)
    const record = () => p.ev(`(() => { if (window.__writes) return; window.__writes = []; const real = window.fetch;
      window.fetch = (u, o) => { const m = String(o?.method ?? (u instanceof Request ? u.method : 'GET')).toUpperCase(); if (m !== 'GET' && m !== 'HEAD') window.__writes.push(\`\${m} \${u?.url ?? u}\`); return real(u, o); }; })(); void 0`);
    const writes = () => p.ev('window.__writes.splice(0)');
    const settle = () => new Promise((r) => setTimeout(r, 150));
    const drafted = [];
    const CONTROLS = '#drawer-body :is(button, input, select, textarea, form)';
    // the controls not on the allow-list, listed once before any click: each by the page's own
    // focusKey (the selector a redraw keeps) and its place among the matches, else its tag and its
    // place, so a redraw a click causes can't make the loop skip or repeat one
    const listControls = () => p.ev(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(CONTROLS)})];
      return all.filter((el) => !el.matches(${JSON.stringify(`${ALLOW}, ${NAV}`)})).map((el) => { const k = focusKey(el); const sel = k ? \`#drawer-body \${k}\` : ${JSON.stringify(CONTROLS)}; return { sel, nth: [...document.querySelectorAll(sel)].indexOf(el), what: el.outerHTML.slice(0, 120) }; }); })()`);
    const clickedPer = {};
    const navClicked = [];
    for (const key of half(Object.keys(H), 2)) {
      const kind = await open(key);
      await soon(peekDrawn(kind), `${key}: drawn`);
      await record();
      await writes();
      const at = await p.ev('[DRAWER.kind, DRAWER.id]');
      const list = await listControls();
      clickedPer[key] = 0;
      for (const c of list) {
        const ok = await p.ev(`(() => { const el = document.querySelectorAll(${JSON.stringify(c.sel)})[${c.nth}]; if (!el) return false; el.click(); return true; })()`);
        assert.ok(ok, `${key}: ${c.what} is still there to click`);
        clickedPer[key]++;
        await settle();
        assert.deepEqual(await writes(), [], `${key}: a click on ${c.what} writes nothing`);
        assert.deepEqual(await p.ev('[DRAWER.kind, DRAWER.id]'), at, `${key}: a click on ${c.what} leaves the peek on its record`);
      }
      assert.equal(clickedPer[key], list.length, `${key}: every control listed was clicked`);
      // each Start a thread (and Retire it on a lesson): a draft pinned to its record, nothing written
      const refs = await p.ev("[...document.querySelectorAll('#drawer-body [data-thread-on]')].map((b) => b.dataset.threadOn)");
      for (let i = 0; i < refs.length; i++) {
        await p.ev(`document.querySelectorAll('#drawer-body [data-thread-on]')[${i}].click(); void 0`);
        await settle();
        const d = await p.ev('TL.draft && { ref: TL.draft.subject?.kind === "item" ? TL.draft.subject.ref : null, title: TL.draft.title }');
        assert.equal(d?.ref, refs[i], `${key}: ${refs[i]} drafts a thread on its record`);
        assert.ok(d.title, `${key}: the draft has its record's title`);
        assert.deepEqual(await writes(), [], `${key}: ${refs[i]} writes nothing`);
        drafted.push(refs[i]);
        await p.ev('tlClose(); void 0');
      }
      // a card that opens its record: the peek moves to that record, and nothing is written
      const nav = await p.ev(`(() => { const el = [...document.querySelectorAll('#drawer-body :is(${NAV})')].find((x) => x.dataset.open && decodeURIComponent(x.dataset.open) !== ${PEEK_HEAD}); if (!el) return null; const what = el.outerHTML.slice(0, 120); const open = el.dataset.open; el.click(); return { what, open }; })()`);
      if (nav !== null) {
        const want = decodeURIComponent(nav.open), k = want.startsWith('file?') ? 'file' : want.split('/')[0];
        await soon(`${PEEK_HEAD} === ${JSON.stringify(want)} && DRAWER.kind === ${JSON.stringify(k)} && !document.getElementById('drawer').hidden`, `${key}: ${nav.what} opens its record ${want}`);
        await settle();
        assert.notDeepEqual(await p.ev('[DRAWER.kind, DRAWER.id]'), at, `${key}: the peek moved off its record`);
        assert.deepEqual(await writes(), [], `${key}: a click on ${nav.what} writes nothing`);
        navClicked.push(key);
      }
    }
    assert.ok(navClicked.includes('goal'), `a card in a peek was clicked, the goal peek's at least: ${navClicked.join(' ')}`);
    assert.ok(drafted.includes(`decision:${ids.decisionNotMine}`), `the thread starters were clicked: ${drafted.join(' ')}`);
    // the loop clicked something: at least one control in all (the file's views at least), and on
    // each peek every control it listed
    const total = Object.values(clickedPer).reduce((a, b) => a + b, 0);
    assert.ok(total >= 1, `the loop clicked at least one control: ${JSON.stringify(clickedPer)}`);
    t.diagnostic(`non-allowed controls clicked per peek: ${JSON.stringify(clickedPer)}`);
  });
});

test('the peeks (part 8 of 10: no permanent action, its odd-numbered peeks; the lesson, the answered cards, the links)', { skip: SKIP, timeout: 600000 }, async (t) => {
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

  // Nothing permanent in a peek (spec §2.3): every control in every kind's body is one of the writes
  // §2.3 keeps (never clicked here), a thread starter (each clicked below), one that moves the peek or
  // the page (Open in side peek, the Answered link: checked elsewhere), or a click on it writes nothing
  // and leaves the peek on its record: the views (Rendered / Raw), Copy ID and anything else. Each
  // Start a thread drafts a thread on its own record; the lesson's Retire it is one of them.
  await t.test('no permanent action', async () => {
    const ALLOW = '[data-hold-id], [data-correct], [data-correct-send], [data-impact], [data-reason], [data-thread-on], [data-menu-open], [data-answered-go]';
    // a card in the peek that opens its own record's peek (a ticket card on a goal, a problem card): a
    // link (§5's peek inside a peek), not clicked in the loop; one per kind is clicked last, below
    const NAV = '[data-ticket], [data-open]';
    // every non-GET fetch, recorded (again on each fresh visit open() starts)
    const record = () => p.ev(`(() => { if (window.__writes) return; window.__writes = []; const real = window.fetch;
      window.fetch = (u, o) => { const m = String(o?.method ?? (u instanceof Request ? u.method : 'GET')).toUpperCase(); if (m !== 'GET' && m !== 'HEAD') window.__writes.push(\`\${m} \${u?.url ?? u}\`); return real(u, o); }; })(); void 0`);
    const writes = () => p.ev('window.__writes.splice(0)');
    const settle = () => new Promise((r) => setTimeout(r, 150));
    const drafted = [];
    const CONTROLS = '#drawer-body :is(button, input, select, textarea, form)';
    // the controls not on the allow-list, listed once before any click: each by the page's own
    // focusKey (the selector a redraw keeps) and its place among the matches, else its tag and its
    // place, so a redraw a click causes can't make the loop skip or repeat one
    const listControls = () => p.ev(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(CONTROLS)})];
      return all.filter((el) => !el.matches(${JSON.stringify(`${ALLOW}, ${NAV}`)})).map((el) => { const k = focusKey(el); const sel = k ? \`#drawer-body \${k}\` : ${JSON.stringify(CONTROLS)}; return { sel, nth: [...document.querySelectorAll(sel)].indexOf(el), what: el.outerHTML.slice(0, 120) }; }); })()`);
    const clickedPer = {};
    const navClicked = [];
    for (const key of half(Object.keys(H), 1)) {
      const kind = await open(key);
      await soon(peekDrawn(kind), `${key}: drawn`);
      await record();
      await writes();
      const at = await p.ev('[DRAWER.kind, DRAWER.id]');
      const list = await listControls();
      clickedPer[key] = 0;
      for (const c of list) {
        const ok = await p.ev(`(() => { const el = document.querySelectorAll(${JSON.stringify(c.sel)})[${c.nth}]; if (!el) return false; el.click(); return true; })()`);
        assert.ok(ok, `${key}: ${c.what} is still there to click`);
        clickedPer[key]++;
        await settle();
        assert.deepEqual(await writes(), [], `${key}: a click on ${c.what} writes nothing`);
        assert.deepEqual(await p.ev('[DRAWER.kind, DRAWER.id]'), at, `${key}: a click on ${c.what} leaves the peek on its record`);
      }
      assert.equal(clickedPer[key], list.length, `${key}: every control listed was clicked`);
      // each Start a thread (and Retire it on a lesson): a draft pinned to its record, nothing written
      const refs = await p.ev("[...document.querySelectorAll('#drawer-body [data-thread-on]')].map((b) => b.dataset.threadOn)");
      for (let i = 0; i < refs.length; i++) {
        await p.ev(`document.querySelectorAll('#drawer-body [data-thread-on]')[${i}].click(); void 0`);
        await settle();
        const d = await p.ev('TL.draft && { ref: TL.draft.subject?.kind === "item" ? TL.draft.subject.ref : null, title: TL.draft.title }');
        assert.equal(d?.ref, refs[i], `${key}: ${refs[i]} drafts a thread on its record`);
        assert.ok(d.title, `${key}: the draft has its record's title`);
        assert.deepEqual(await writes(), [], `${key}: ${refs[i]} writes nothing`);
        drafted.push(refs[i]);
        await p.ev('tlClose(); void 0');
      }
      // a card that opens its record: the peek moves to that record, and nothing is written
      const nav = await p.ev(`(() => { const el = [...document.querySelectorAll('#drawer-body :is(${NAV})')].find((x) => x.dataset.open && decodeURIComponent(x.dataset.open) !== ${PEEK_HEAD}); if (!el) return null; const what = el.outerHTML.slice(0, 120); const open = el.dataset.open; el.click(); return { what, open }; })()`);
      if (nav !== null) {
        const want = decodeURIComponent(nav.open), k = want.startsWith('file?') ? 'file' : want.split('/')[0];
        await soon(`${PEEK_HEAD} === ${JSON.stringify(want)} && DRAWER.kind === ${JSON.stringify(k)} && !document.getElementById('drawer').hidden`, `${key}: ${nav.what} opens its record ${want}`);
        await settle();
        assert.notDeepEqual(await p.ev('[DRAWER.kind, DRAWER.id]'), at, `${key}: the peek moved off its record`);
        assert.deepEqual(await writes(), [], `${key}: a click on ${nav.what} writes nothing`);
        navClicked.push(key);
      }
    }
    assert.ok(drafted.includes(`question:${ids.qAnswered}`), `the thread starters were clicked: ${drafted.join(' ')}`);
    // the loop clicked something: at least one control in all (the file's views at least), and on
    // each peek every control it listed
    const total = Object.values(clickedPer).reduce((a, b) => a + b, 0);
    assert.ok(total >= 1, `the loop clicked at least one control: ${JSON.stringify(clickedPer)}`);
    t.diagnostic(`non-allowed controls clicked per peek: ${JSON.stringify(clickedPer)}`);

    // the lesson's Retire it: a thread starter, no knowledge post
    await open('lesson');
    await soon(peekDrawn('lesson'), 'the lesson peek');
    await record();
    await writes();
    assert.equal(await p.ev("document.querySelectorAll('#drawer-body [data-know]').length"), 0, 'no [data-know] in the lesson peek');
    const retire = await p.ev("(() => { const b = [...document.querySelectorAll('#drawer-body button')].find((x) => x.textContent.trim() === 'Retire it'); return b ? { on: b.dataset.threadOn ?? null, type: b.type } : null; })()");
    assert.deepEqual(retire, { on: `lesson:${ids.lesson}`, type: 'button' }, 'Retire it starts a thread on the lesson');
    await p.ev("[...document.querySelectorAll('#drawer-body button')].find((x) => x.textContent.trim() === 'Retire it').click(); void 0");
    await settle();
    assert.equal(await p.ev("TL.draft?.subject?.ref ?? null"), `lesson:${ids.lesson}`, 'Retire it: a draft pinned to the lesson');
    assert.deepEqual(await writes(), [], 'Retire it posts nothing');
    await p.ev('tlClose(); void 0');

    // read-only answered cards: no Overrule in the defaulted question's peek, nor in the decision's
    // "The answer it rests on" (the fixture's decision rests on the defaulted question)
    for (const key of ['qDefaulted', 'qAnswered', 'qWithdrawn', 'decision']) {
      const kind = await open(key);
      await soon(peekDrawn(kind), `${key}: drawn`);
      assert.equal(await p.ev("document.querySelectorAll('#drawer-body [data-overrule], #drawer-body [data-overrule-send]').length"), 0, `${key}: no Overrule in the peek`);
    }
    assert.ok(await p.ev(`[...document.querySelectorAll('#drawer-body .psect')].some((s) => s.querySelector('.card-head')?.textContent.trim() === 'The answer it rests on' && !!s.querySelector('a[href="#q/${encodeURIComponent(ids.qDefaulted)}"]'))`), 'the decision rests on the defaulted question');

    // the defaulted question's How it changes: the panel's Inbox tab beside the peek (kit-100), its Answered list
    // open, its card's Overrule focused
    await open('qDefaulted');
    await soon(peekDrawn('q'), 'the defaulted question');
    await p.ev(`document.querySelector('#drawer-body [data-answered-go="${ids.qDefaulted}"]').click(); void 0`);
    await soon(`document.body.classList.contains('threads-open') && document.querySelector('#th-tabs [role="tab"][data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && !document.getElementById('th-inbox').hidden && !document.getElementById('a-${ids.qDefaulted}').hidden && document.activeElement === document.querySelector('textarea[data-overrule="${ids.qDefaulted}"]')`, 'the panel on Inbox, the card open and its Overrule focused');
    assert.equal(await p.ev("document.body.classList.contains('peek-open')"), true, 'the peek stays open');
    assert.ok(await p.ev(`(() => { const r = document.getElementById('a-${ids.qDefaulted}').getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })()`), 'the card in view');
    await p.ev("document.getElementById('th-close').click(); void 0");
    await soon("!document.body.classList.contains('threads-open')", 'the panel closed');

    // an open question's link: the question's side peek, with its card; the panel stays closed. A legacy head
    // assigned on Board: the address is Board's head plus p (kit-268)
    await p.ev("location.hash = '#board'");
    await soon("location.hash === '#board' && !document.body.classList.contains('peek-open')", 'back on Board');
    await p.ev(`location.hash = ${JSON.stringify(`#q/${encodeURIComponent(ids.qOpen)}`)}`);
    await soon(`location.hash === ${JSON.stringify(`#board?p=${encodeURIComponent(`q/${ids.qOpen}`)}`)} && DRAWER.kind === 'q' && !document.getElementById('drawer').hidden && !!document.querySelector(${JSON.stringify(`#drawer-body [id="p-q-${ids.qOpen}"]`)})`, 'the peek with its card');
    await p.ev("document.getElementById('drawer-close').click(); void 0");
    await soon("document.getElementById('drawer').hidden", 'the peek closed');
  });
});
