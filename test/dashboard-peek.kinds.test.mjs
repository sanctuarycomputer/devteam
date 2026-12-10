// The side peek (kit-88): properties first in the peeks of every kind of record (split from test/dashboard-peek.test.mjs, kit-226; each supervisor call's Correct is in dashboard-peek.kinds.correct.test.mjs, kit-1211).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { peekPage, peekHashes, peekDrawn, peekFixtureBuild, peekFixtureCopy, half } from './lib/dashboard-peek-fixture.mjs';
// the head a legacy peek head opens to from the head on screen (kit-268): its page and state, with the legacy head's
// p, by the page's own parseHead and headFor
const OVER_HERE = (legacy) => `headFor((() => { const h = parseHead(location.hash, SHELL_ROUTES), l = parseHead(${JSON.stringify(legacy)}, SHELL_ROUTES); return { page: h.page, state: { ...h.state, p: l.state.p } }; })())`;

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// peekFixture's project, built once for this file's parts before the first starts (lib/dashboard-peek-fixture.mjs)
before(() => { if (canDrive) peekFixtureBuild(); });
// What "How it changes" says for each fixture record (spec §2.2): a selector its value holds, or words in it
const SHIFT = 'Shift+click it where it shows on its page';
const howCases = (ids) => {
  const e = encodeURIComponent;
  const thread = (subject) => ({ sel: `button[type="button"][data-thread-on="${subject}"]` });
  return {
    // kit-96: Correct is the thread button, on the row and here (there is no row link to it any more)
    act: { sel: `button.ghost.mini[data-thread-on="act:${ids.act}"]`, text: 'Correct' },
    actUnderDecision: { sel: `a[href="#decision/${e(ids.decision)}"]`, text: 'Correct its decision' },
    actCorrected: { text: 'Corrected by' },
    decision: { sel: `button.ghost.mini[data-thread-on="decision:${ids.decision}"]`, text: 'Correct' },
    decisionNotMine: thread(`decision:${ids.decisionNotMine}`),
    qDefaulted: { sel: `a[href="#inbox"][data-answered-go="${ids.qDefaulted}"]`, text: 'Overrule it from its card in the Inbox' },
    qAnswered: { ...thread(`question:${ids.qAnswered}`), text: 'Settled; to raise it again' },
    qWithdrawn: { ...thread(`question:${ids.qWithdrawn}`), text: 'Settled; to raise it again' },
    qLong: thread(`question:${ids.qLong}`),
    thread: { text: 'Reply in its thread' },
    governanceFile: { text: 'lands with your yes' },
    goal: thread(`goal:${ids.goal}`), ticket: thread(`ticket:${ids.ticket}`), planner: thread(`planner:${ids.planner}`), lesson: thread(`lesson:${ids.lesson}`),
    ticketMerged: thread(`ticket:${ids.ticketMerged}`), ticketReplaced: thread(`ticket:${ids.ticketReplaced}`), lessonOwner: thread(`lesson:${ids.lessonOwner}`),
    problem: thread(`problem:${ids.problem}`), incident: thread(`problem:${ids.incident}`), observation: thread(`observation:${ids.observation}`),
    ...Object.fromEntries(['feature', 'story', 'release', 'wave', 'milestone', 'signal', 'learning', 'retro', 'sensorHttp', 'sensorReader', 'file', 'fileDiagram', 'fileImage', 'fileHtml', 'filePdf'].map((k) => [k, { text: SHIFT, sel: 'a[href^="#"]' }])),
  };
};

test('the peeks (part 2 of 10, half 1 of 2: properties first)', { skip: SKIP, timeout: 600000 }, async (t) => {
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

  await t.test('properties first', async () => {
    const how = howCases(ids);
    const untipped = [];
    // what a drawn wait that times out reports: the hashes and keys of late
    await p.ev("window.__hl = []; addEventListener('hashchange', () => window.__hl.push(location.hash)); addEventListener('keydown', (e) => window.__hl.push(`key ${e.key} on ${document.activeElement?.tagName}`), true); void 0");
    for (const key of half(Object.keys(H), 1)) {
      const kind = await open(key);
      await soon(peekDrawn(kind), `${key}: drawn`).catch(async (e) => {
        const at = await p.ev("[(window.__hl || []).slice(-24).join(' | '), location.hash, DRAWER.kind, document.getElementById('drawer').hidden, [...document.getElementById('drawer-body').children].map((c) => `${c.tagName}.${c.className}`).join(' '), document.getElementById('drawer-body').lastElementChild?.textContent.slice(0, 200)]");
        throw new Error(`${e.message}: ${JSON.stringify(at)}`);
      });
      const m = await p.ev(`(() => {
        const b = document.getElementById('drawer-body'), first = b.firstElementChild, a = b.querySelector('section.attrs');
        const dts = [...b.querySelectorAll('dt')], dt0 = a?.querySelector('dl.props dt'), dd0 = dt0?.nextElementSibling;
        const probe = document.createElement('span'); probe.style.fontFamily = 'var(--mono)'; document.body.appendChild(probe);
        const mono = getComputedStyle(probe).fontFamily; probe.remove();
        const hc = dts.find((x) => x.textContent.trim() === 'How it changes');
        const last = b.lastElementChild;
        return { first: first?.matches('section.attrs'), firstDt: a?.querySelector('dl.props dt:first-of-type')?.textContent.trim(),
          untipped: dts.filter((x) => !(x.getAttribute('title') || '').trim()).map((x) => x.textContent.trim()),
          fonts: [...new Set(dts.map((x) => getComputedStyle(x).fontFamily))], mono,
          borders: dt0 && dd0 ? [getComputedStyle(dt0).borderTopWidth, getComputedStyle(dd0).borderTopWidth] : null,
          how: hc ? { html: hc.nextElementSibling.innerHTML, text: hc.nextElementSibling.textContent } : null,
          lastHead: last?.matches('.psect') ? last.querySelector('.card-head')?.textContent.trim() : last?.outerHTML.slice(0, 80) };
      })()`);
      assert.ok(m.first, `${key}: the body's first element is section.attrs`);
      assert.equal(m.firstDt, 'ID', `${key}: ID first`);
      untipped.push(...m.untipped.map((x) => `${key}: ${x}`));
      assert.deepEqual(m.fonts, [m.mono], `${key}: every key in the mono stack`);
      assert.deepEqual(m.borders, ['0px', '0px'], `${key}: no rule above the first row`);
      assert.ok(m.how, `${key}: a How it changes row`);
      const c = how[key];
      if (c.text) assert.ok(m.how.text.includes(c.text), `${key}: How it changes says "${c.text}": ${m.how.text}`);
      if (c.sel) assert.ok(await p.ev(`!![...document.querySelectorAll('#drawer-body dt')].find((x) => x.textContent.trim() === 'How it changes').nextElementSibling.querySelector(${JSON.stringify(c.sel)})`), `${key}: How it changes holds ${c.sel}: ${m.how.html}`);
      assert.equal(m.lastHead, 'History', `${key}: History last`);
      // the ID's tip on keyboard focus: Tab from the close × reaches the first key
      await p.ev("document.getElementById('drawer-close').focus(); void 0");
      await p.key('Tab');
      const tip = await p.ev(`(() => { const dt = document.activeElement; return { isId: dt?.matches('#drawer-body section.attrs dl.props dt') && dt.textContent.trim() === 'ID', title: dt?.getAttribute('title'), after: dt ? getComputedStyle(dt, '::after').content : null }; })()`);
      assert.ok(tip.isId, `${key}: Tab reaches the ID key`);
      assert.equal(tip.after, `"${tip.title.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`, `${key}: its tip shows on focus`);
      // Escape on a key blurs it (its tip goes) and leaves the peek open
      await p.key('Escape');
      assert.equal(await p.ev("document.activeElement?.matches?.('#drawer-body dt') ?? false"), false, `${key}: Escape blurs the key`);
      assert.equal(await p.ev("document.body.classList.contains('peek-open')"), true, `${key}: and the peek stays`);
    }
    assert.deepEqual(untipped, [], 'every key has a tooltip');
  });
});

test('the peeks (part 2 of 10, half 2 of 2: properties first)', { skip: SKIP, timeout: 600000 }, async (t) => {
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

  await t.test('properties first', async () => {
    const how = howCases(ids);
    const untipped = [];
    // what a drawn wait that times out reports: the hashes and keys of late
    await p.ev("window.__hl = []; addEventListener('hashchange', () => window.__hl.push(location.hash)); addEventListener('keydown', (e) => window.__hl.push(`key ${e.key} on ${document.activeElement?.tagName}`), true); void 0");
    for (const key of half(Object.keys(H), 2)) {
      const kind = await open(key);
      await soon(peekDrawn(kind), `${key}: drawn`).catch(async (e) => {
        const at = await p.ev("[(window.__hl || []).slice(-24).join(' | '), location.hash, DRAWER.kind, document.getElementById('drawer').hidden, [...document.getElementById('drawer-body').children].map((c) => `${c.tagName}.${c.className}`).join(' '), document.getElementById('drawer-body').lastElementChild?.textContent.slice(0, 200)]");
        throw new Error(`${e.message}: ${JSON.stringify(at)}`);
      });
      const m = await p.ev(`(() => {
        const b = document.getElementById('drawer-body'), first = b.firstElementChild, a = b.querySelector('section.attrs');
        const dts = [...b.querySelectorAll('dt')], dt0 = a?.querySelector('dl.props dt'), dd0 = dt0?.nextElementSibling;
        const probe = document.createElement('span'); probe.style.fontFamily = 'var(--mono)'; document.body.appendChild(probe);
        const mono = getComputedStyle(probe).fontFamily; probe.remove();
        const hc = dts.find((x) => x.textContent.trim() === 'How it changes');
        const last = b.lastElementChild;
        return { first: first?.matches('section.attrs'), firstDt: a?.querySelector('dl.props dt:first-of-type')?.textContent.trim(),
          untipped: dts.filter((x) => !(x.getAttribute('title') || '').trim()).map((x) => x.textContent.trim()),
          fonts: [...new Set(dts.map((x) => getComputedStyle(x).fontFamily))], mono,
          borders: dt0 && dd0 ? [getComputedStyle(dt0).borderTopWidth, getComputedStyle(dd0).borderTopWidth] : null,
          how: hc ? { html: hc.nextElementSibling.innerHTML, text: hc.nextElementSibling.textContent } : null,
          lastHead: last?.matches('.psect') ? last.querySelector('.card-head')?.textContent.trim() : last?.outerHTML.slice(0, 80) };
      })()`);
      assert.ok(m.first, `${key}: the body's first element is section.attrs`);
      assert.equal(m.firstDt, 'ID', `${key}: ID first`);
      untipped.push(...m.untipped.map((x) => `${key}: ${x}`));
      assert.deepEqual(m.fonts, [m.mono], `${key}: every key in the mono stack`);
      assert.deepEqual(m.borders, ['0px', '0px'], `${key}: no rule above the first row`);
      assert.ok(m.how, `${key}: a How it changes row`);
      const c = how[key];
      if (c.text) assert.ok(m.how.text.includes(c.text), `${key}: How it changes says "${c.text}": ${m.how.text}`);
      if (c.sel) assert.ok(await p.ev(`!![...document.querySelectorAll('#drawer-body dt')].find((x) => x.textContent.trim() === 'How it changes').nextElementSibling.querySelector(${JSON.stringify(c.sel)})`), `${key}: How it changes holds ${c.sel}: ${m.how.html}`);
      assert.equal(m.lastHead, 'History', `${key}: History last`);
      // the ID's tip on keyboard focus: Tab from the close × reaches the first key
      await p.ev("document.getElementById('drawer-close').focus(); void 0");
      await p.key('Tab');
      const tip = await p.ev(`(() => { const dt = document.activeElement; return { isId: dt?.matches('#drawer-body section.attrs dl.props dt') && dt.textContent.trim() === 'ID', title: dt?.getAttribute('title'), after: dt ? getComputedStyle(dt, '::after').content : null }; })()`);
      assert.ok(tip.isId, `${key}: Tab reaches the ID key`);
      assert.equal(tip.after, `"${tip.title.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`, `${key}: its tip shows on focus`);
      // Escape on a key blurs it (its tip goes) and leaves the peek open
      await p.key('Escape');
      assert.equal(await p.ev("document.activeElement?.matches?.('#drawer-body dt') ?? false"), false, `${key}: Escape blurs the key`);
      assert.equal(await p.ev("document.body.classList.contains('peek-open')"), true, `${key}: and the peek stays`);
    }
    assert.deepEqual(untipped, [], 'every key has a tooltip');
  });
});
