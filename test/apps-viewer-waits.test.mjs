// The viewer's ask before it opens a draft or an earlier version (kit-273's fallback; kit-1478 in the app): what stands
// while /api/view is out, whichever way it answers. The reader goes elsewhere, closes the viewer, opens the same draft
// twice, or picks a version in the bar: a late answer never takes the stage from them.
//   E1 a gone draft and a missing tree open main, each saying so      E2 only a 404 falls back
//   E3 gone elsewhere: nothing opens                                  E4 main, a listed draft and the stage shown: unasked
//   E5 where it was opened from is read before the ask                E6 a version picked meanwhile stays (404, 200)
//   E7 opened twice: the second answer leaves a pick made since       E8 the viewer closed meanwhile stays closed (404, 200)
//   E9 an image shown over the stage meanwhile stays (404, 200): the app only; the old page covers it, as an image leaves the head
// Runs on the page the kit's CLI serves: the old page in the kit, the built app in the tree (the parity run, or
// node test/split/apps-try.mjs test/apps-viewer-waits.test.mjs). Skipped where Chrome can't be driven.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { notes } from './fixtures/artifact-notes-viewer/kit.mjs';

test('a late answer to the viewer\'s ask leaves what the reader did since (kit-1478, kit-1586)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { sub, tabOf } = await notes(t, 'apps-viewer-waits');
  // /api/view of one version answered by window.__view (a status, 'fail', or 'hold' until __letGo, or __held[i] for the i-th one
  // held, answered __say or 404, counted in __answered; the version list names
  // plan-pricing, which the server leaves out, as the fixture's drafts are main's bytes), and each ask listed
  const VIEWSTUB = "(() => { const f = window.fetch; window.__asks = []; window.__view = null; window.__held = []; window.__say = 404; window.__answered = 0; window.fetch = async (u, o) => { const s = String(u); if (s.startsWith('/api/artifact-versions?')) return new Response(JSON.stringify({ versions: [{ kind: 'draft', worktree: 'plan-pricing', at: 'plan-pricing', time: null }, { kind: 'landed', at: 'main', time: null }] }), { status: 200 }); if (s.startsWith('/api/view?')) { const q = new URLSearchParams(s.split('?')[1]); window.__asks.push(q.get('at')); if (window.__view === 'fail') throw new TypeError('Failed to fetch'); if (window.__view === 'hold') { await new Promise((r) => { window.__letGo = r; window.__held.push(r); }); setTimeout(() => { window.__answered++; }, 0); return new Response('{}', { status: window.__say }); } if (window.__view) return new Response('{}', { status: window.__view }); } return f(u, o); }; return true; })()";
  const go = (V, h) => V.p.ev('location.hash = ' + J(h) + '; void 0');
  const noteOf = "(() => { const n = document.getElementById('av-note'); return n.hidden ? null : n.textContent; })()";
  const up = (at) => VIEWER_UP + " && TS.kind === 'artifact' && TS.slug === 'pricing' && AV.at === " + J(at) + " && TS.at === " + J(at);
  await sub('E1: a gone draft and a tree this checkout lacks open main, each saying so', async () => {
    const V = await tabOf({}, '#library');
    await go(V, '#artifact/wt/x-gone/pricing');
    await V.soon(up('main') + ' && TS.ready', 'E1 the gone draft: main on the stage');
    assert.deepEqual(await V.p.ev('[' + noteOf + ", document.getElementById('av-tab').getAttribute('href')]"), ['Not the draft: this is the one on main', '/view/artifact/pricing'], 'E1 the draft note');
    await go(V, '#library');
    await V.soon('!AV', 'E1 setup: closed');
    await go(V, '#artifact/tree/' + '0'.repeat(40) + '/pricing');
    await V.soon(up('main') + ' && TS.ready', 'E1 the missing tree: main on the stage');
    assert.equal(await V.p.ev(noteOf), 'Not that version: this is the one on main', 'E1 the tree note');
  });
  await sub('E2: only a 404 falls back: a 500, no answer and a 200 open the version asked for, with no note', async () => {
    const V = await tabOf({}, '#library');
    await V.p.ev(VIEWSTUB);
    for (const say of [500, 'fail', 200]) {
      await V.p.ev('(window.__view = ' + J(say) + ', window.__asks.length = 0, true)');
      await go(V, '#artifact/wt/x-gone/pricing');
      await V.soon(up('x-gone'), 'E2 ' + say + ': the version asked for');
      const [n2, asked] = await V.p.ev('[' + noteOf + ', window.__asks]');
      assert.deepEqual([/this is the one on main/.test(n2 ?? ''), asked], [false, ['x-gone']], 'E2 ' + say + ': no fallback note, asked once: ' + J(n2));
      await go(V, '#library');
      await V.soon('!AV', 'E2 setup: closed');
    }
  });
  await sub('E3: the owner gone elsewhere while it was asked: nothing opens', async () => {
    const V = await tabOf({}, '#library');
    await V.p.ev(VIEWSTUB);
    await V.p.ev("(window.__view = 'hold', true)");
    await go(V, '#artifact/wt/x-gone/pricing');
    await V.soon('!!window.__letGo', 'E3 setup: asked');
    assert.equal(await V.p.ev('!!AV'), false, 'E3 nothing on the stage while it is asked');
    await go(V, '#progress');
    await V.soon("!document.getElementById('progress').hidden", 'E3 setup: Progress');
    await V.p.ev('(window.__letGo(), true)');
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(await V.p.ev("[!!AV, document.getElementById('artifact-view').hidden, document.body.classList.contains('av-open')]"), [false, true, false], 'E3 nothing opened');
  });
  await sub('E4: main and a draft the Library lists open at once, unasked; the stage shown already is not asked again', async () => {
    const V = await tabOf({}, '#library');
    await V.p.ev(VIEWSTUB);
    await V.soon('!!DATA?.library?.artifacts', 'E4 setup: the Library read');
    for (const [h, at] of [['#artifact/wt/x-listed/pricing', 'x-listed'], ['#artifact/main/pricing', 'main'], ['#artifact/wt/origin%3Aticket%2Fx/pricing', 'origin:ticket/x']]) {
      assert.equal(await V.p.ev('(DATA.library.artifacts = [{ slug: "pricing", at: "x-listed" }], history.replaceState(history.state, "", ' + J(h) + '), route(), AV?.at ?? null)'), at, 'E4 ' + at + ': on the stage as route() returns');
    }
    assert.deepEqual(await V.p.ev('window.__asks'), [], 'E4 none asked');
    await V.p.ev('(window.__view = 500, true)');
    await go(V, '#artifact/wt/x-gone/pricing');
    await V.soon(up('x-gone'), 'E4 setup: the unlisted one shown');
    await V.p.ev('(route(), true)');
    assert.deepEqual(await V.p.ev('window.__asks'), ['x-gone'], 'E4 the stage shown: not asked again');
  });
  await sub('E5: where it was opened from is read before the ask: cold false, from the running page true', async () => {
    const V = await tabOf({}, '#artifact/wt/x-gone/pricing');
    await V.soon(up('main'), 'E5 cold: main');
    assert.equal(await V.p.ev('AV_FROM'), false, 'E5 cold');
    const W = await tabOf({}, '#library');
    await go(W, '#artifact/wt/x-gone/pricing');
    await W.soon(up('main'), 'E5 warm: main');
    assert.equal(await W.p.ev('AV_FROM'), true, 'E5 warm');
  });
  // the bar's own list, pressed as the owner does
  const pick = async (V, at, what) => {
    await V.p.click('#av-ver');
    await V.soon("!!document.querySelector('#av-vers [role=\"option\"][data-at=\"" + at + "\"]')", what + ' setup: the list');
    await V.p.click('#av-vers [role="option"][data-at="' + at + '"]');
    await V.soon(up(at), what + ' setup: the pick shown');
  };
  const answered = async (V, n, what) => { await V.soon('window.__answered === ' + n, what + ' setup: answered'); await new Promise((r) => setTimeout(r, 300)); };
  const stage = "[AV?.at ?? null, TS.at, /this is the one on main/.test(" + noteOf + " ?? '')]";
  for (const say of [404, 200]) {
    await sub('E6 ' + say + ': a version picked in the bar while the draft was asked stays', async () => {
      const V = await tabOf({}, '#library');
      await V.p.ev(VIEWSTUB);
      await go(V, '#artifact/main/pricing');
      await V.soon(up('main') + ' && TS.ready', 'E6 setup: main up');
      await V.p.ev("(window.__view = 'hold', window.__say = " + say + ', true)');
      await go(V, '#artifact/wt/x-gone/pricing');
      await V.soon('window.__held.length === 1', 'E6 setup: asked');
      await pick(V, 'plan-pricing', 'E6');
      await V.p.ev('(window.__held[0](), true)');
      await answered(V, 1, 'E6');
      assert.deepEqual(await V.p.ev(stage), ['plan-pricing', 'plan-pricing', false], 'E6 ' + say + ': the pick stays');
    });
  }
  await sub('E7: the same draft opened twice: the first answer opens main, the second leaves a pick made since', async () => {
    // from Progress both times, so both opens have one head (the viewer's head names the page it is over)
    const V = await tabOf({}, '#progress');
    await V.p.ev(VIEWSTUB);
    await V.p.ev("(window.__view = 'hold', true)");
    await go(V, '#artifact/wt/x-gone/pricing');
    await V.soon('window.__held.length === 1', 'E7 setup: asked');
    await go(V, '#progress');
    await V.soon("!document.getElementById('progress').hidden", 'E7 setup: Progress');
    await go(V, '#artifact/wt/x-gone/pricing');
    await V.soon('window.__held.length === 2', 'E7 setup: asked again');
    await V.p.ev('(window.__held[0](), true)');
    await V.soon(up('main') + ' && TS.ready', 'E7 the first answer: main on the stage');
    await pick(V, 'plan-pricing', 'E7');
    await V.p.ev('(window.__held[1](), true)');
    await answered(V, 2, 'E7');
    assert.deepEqual(await V.p.ev(stage), ['plan-pricing', 'plan-pricing', false], 'E7 the pick stays');
  });
  for (const say of [404, 200]) {
    await sub('E8 ' + say + ': the viewer closed while the draft was asked stays closed', async () => {
      const V = await tabOf({}, '#library');
      await V.p.ev(VIEWSTUB);
      await go(V, '#artifact/main/pricing');
      await V.soon(up('main') + ' && TS.ready', 'E8 setup: main up');
      await V.p.ev("(window.__view = 'hold', window.__say = " + say + ', true)');
      await go(V, '#artifact/wt/x-gone/pricing');
      await V.soon('window.__held.length === 1', 'E8 setup: asked');
      await go(V, '#library');
      await V.soon('!AV', 'E8 setup: closed');
      await V.p.ev('(window.__held[0](), true)');
      await answered(V, 1, 'E8');
      assert.deepEqual(await V.p.ev("[!!AV, document.getElementById('artifact-view').hidden]"), [false, true], 'E8 ' + say + ': still closed');
    });
  }
  // an image changes the stage and not the head, so only the app's check of the stage itself keeps the answer off it. The old
  // page has no such check: there the case is skipped, by what the served page is (the app's scripts come from /_next/)
  const probe = await tabOf({}, '#library');
  const app = await probe.p.ev("!!document.querySelector('script[src*=\"/_next/\"]')");
  for (const say of [404, 200]) {
    await t.test('E9 ' + say + ': an image shown while the draft was asked stays, and gives back the page it covers', { timeout: 120000, skip: app ? false : 'the old page has no check of the stage (the app only)' }, async () => {
      const V = await tabOf({}, '#library');
      await V.p.ev(VIEWSTUB);
      await go(V, '#artifact/main/pricing');
      await V.soon(up('main') + ' && TS.ready', 'E9 setup: main up');
      await V.p.ev("(window.__view = 'hold', window.__say = " + say + ', true)');
      await go(V, '#artifact/wt/x-gone/pricing');
      await V.soon('window.__held.length === 1', 'E9 setup: asked');
      // an image chip, as a thread's message draws one
      await V.p.ev("(() => { const b = document.createElement('button'); b.dataset.fileOpen = '/favicon.ico?e9'; b.dataset.fileName = 'shot.png'; document.body.append(b); b.click(); b.remove(); return true; })()");
      await V.soon("AV?.upload === '/favicon.ico?e9' && !!document.getElementById('av-img')", 'E9 setup: the image up');
      await V.p.ev('(window.__held[0](), true)');
      await answered(V, 1, 'E9');
      assert.deepEqual(await V.p.ev("[AV?.upload ?? null, !!document.getElementById('av-img')]"), ['/favicon.ico?e9', true], 'E9 ' + say + ': the image stays');
      await V.p.click('#av-close');
      await V.soon(up('main') + " && !document.getElementById('av-img')", 'E9 ' + say + ': closed, the page it covered is back');
    });
  }
});
