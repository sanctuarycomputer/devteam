// The hub's Overview in Chrome: a Space or Enter press whose button a redraw swaps between keydown and keyup acts
// exactly once (kit-1459). The Overview is rebuilt whole every 10 s and after each press, the box strip every 5 s,
// and a browser clicks a button on Space only when both halves of the press land on the same node.
// Run: env -u TMUX HOME="$(mktemp -d)" /usr/local/bin/node --test --test-concurrency=2 test/hub-space-redraw.test.mjs
// (Node 22 or later, with apps/hub built: on 18 the Chrome tests skip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { hello } from './lib/hub-overview-fixture.mjs';
import { fixtureHub, freePorts, hubPage, kBtn, focusK, textK } from './lib/hub-overview-chrome-fixture.mjs';
import { answer } from './fixtures/box-health/contract/answer.mjs';

const KEYS = {
  Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
};
const down = (p, name, autoRepeat = false) => p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...KEYS[name], autoRepeat });
const up = (p, name) => { const { text, ...k } = KEYS[name]; return p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); };
const focusedK = `(document.activeElement?.dataset.k ?? null)`;
// One press of the button that has the keyboard, with mid (code in the page) between its halves. Gives the clicks the
// page heard on a button, and whether the button was swapped.
async function press(p, name, mid = null, { repeat = 0 } = {}) {
  await p.ev(`(() => { if (!window.__heard) { window.__heard = []; document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) window.__heard.push(b.dataset.k ?? b.textContent); }, true); } window.__heard.length = 0; window.__was = document.activeElement; })()`);
  await down(p, name);
  if (mid) await p.ev(`(async () => { ${mid}; })()`);
  for (let i = 0; i < repeat; i++) await down(p, name, true);
  const swapped = await p.ev('!window.__was.isConnected');
  await up(p, name);
  return { heard: await p.ev('window.__heard'), swapped };
}
async function open(t, extra = {}) {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A, extra), hello('beta', B)]);
  const p = await hubPage(t, F.url('/'));
  await p.until('the switches', `!!${kBtn('/srv/alpha:park')} && !!${kBtn('machine:park')}`);
  return { p, F, A, B };
}
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
const REDRAW = 'paintOverview()';
// The box strip on that page, which has no /box-health.json of its own: it is given the contract's fake answer to it, and
// asks as it does. A tile toggles, so a press that acted twice would leave it as it was.
const CPU = 'overview:bh:cpu';
const OPENED = `document.querySelector('[data-tile=cpu]').getAttribute('aria-expanded')`;
// one of the strip's own ticks, now: it swaps the strip's node alone
const TICK = `while (BH.inFlight) await new Promise((r) => setTimeout(r, 20)); BH.askedAt = 0; await boxHealthTick()`;
async function strip(p) {
  await p.ev(`(() => { const real = window.fetch; window.fetch = (u, o) => (String(u).includes('box-health.json') ? Promise.resolve(new Response(${JSON.stringify(JSON.stringify(answer('normal')))}, { status: 200 })) : real(u, o)); })()`);
  await p.ev(`(async () => { while (BH.inFlight) await new Promise((r) => setTimeout(r, 20)); BH.route = null; BH.askedAt = 0; await boxHealthTick(); })()`);
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh [data-tile=cpu]')`);
  await focusK(p, CPU);
}
// The keyboard on the CPU tile: each press is heard once and turns it over, the keyboard staying
async function turns(p, name, cases) {
  for (const [mid, opts] of cases) {
    const was = await p.ev(OPENED);
    assert.deepEqual((await press(p, name, mid, opts)).heard, [CPU], `${name}, ${mid ?? 'no redraw'}${opts ? ', held' : ''}`);
    assert.equal(await p.ev(OPENED), was === 'true' ? 'false' : 'true', `${name}, ${mid ?? 'no redraw'}: turned over once`);
    assert.equal(await p.ev(focusedK), CPU);
  }
}

test('Space across a redraw: the action runs exactly once', CHROME, async (t) => {
  const { p, F, A, B } = await open(t);
  for (const [k, says] of [['/srv/alpha:park', 'Confirm park'], ['machine:park', 'Park 2 projects?']]) {
    await focusK(p, k);
    assert.deepEqual(await press(p, 'Space', REDRAW), { heard: [k], swapped: true }, k);
    assert.equal(await p.ev(textK(k)), says, `${k} asks first`);
  }
  // two redraws in one press, and the second press of a confirm
  assert.deepEqual(await press(p, 'Space', `${REDRAW}; ${REDRAW}`), { heard: ['machine:park'], swapped: true });
  await p.until('the asks', `!document.querySelector('#ov-body .fleet-switch .msg')`);
  assert.deepEqual([F.asks.get(A), F.asks.get(B)], [[{ mode: 'park', all: true }], [{ mode: 'park', all: true }]], 'each asked once');
});

test("Space on the box strip's tiles: once across the strip's own tick, the Overview's redraw and both, and held", CHROME, async (t) => {
  const { p } = await open(t);
  await strip(p);
  await turns(p, 'Space', [[TICK], [REDRAW], [`${TICK}; ${REDRAW}`], [REDRAW, { repeat: 3 }]]);
});

test('Enter across a redraw: the action runs exactly once', CHROME, async (t) => {
  const { p, F, A } = await open(t);
  await focusK(p, '/srv/alpha:park');
  // Enter acts on its keydown, which itself redraws; the forced redraw is a second one
  assert.deepEqual(await press(p, 'Enter', REDRAW), { heard: ['/srv/alpha:park'], swapped: true });
  assert.equal(await p.ev(textK('/srv/alpha:park')), 'Confirm park');
  assert.deepEqual(F.asks.get(A), [], 'the confirm was not pressed');
  await strip(p);
  await turns(p, 'Enter', [[TICK], [REDRAW]]);
});

test('no redraw inside the press: Space and Enter each act once', CHROME, async (t) => {
  const { p, F, A } = await open(t);
  for (const name of ['Space', 'Enter']) {
    await focusK(p, '/srv/alpha:park');
    assert.deepEqual((await press(p, name)).heard, ['/srv/alpha:park'], name);
    assert.equal(await p.ev(textK('/srv/alpha:park')), 'Confirm park', name);
    await down(p, 'Escape');
    await up(p, 'Escape');
    assert.equal(await p.ev(textK('/srv/alpha:park')), 'Park', `${name}, cancelled`);
  }
  assert.deepEqual(F.asks.get(A), []);
  await strip(p);
  await turns(p, 'Space', [[null]]);
  await turns(p, 'Enter', [[null]]);
});

test("a card's ⋯ and its menu's items keep a Space press across a redraw", CHROME, async (t) => {
  const { p } = await open(t);
  await focusK(p, '/srv/alpha:menu');
  assert.deepEqual(await press(p, 'Space', REDRAW), { heard: ['/srv/alpha:menu'], swapped: true });
  assert.equal(await p.ev('document.activeElement.textContent'), 'Open its dashboard', 'the menu, with the keyboard');
  assert.deepEqual(await press(p, 'Space', REDRAW), { heard: ['Open its dashboard'], swapped: true });
  assert.equal(await p.ev(`document.querySelector('#tabs [role=tab][aria-selected=true]').textContent.startsWith('alpha')`), true, "alpha's dashboard chosen");
});

test('a confirm whose question changed inside the press is not pressed', CHROME, async (t) => {
  const { p, F, A, B } = await open(t);
  const k = 'machine:park';
  await focusK(p, k);
  await press(p, 'Space');
  assert.equal(await p.ev(textK(k)), 'Park 2 projects?');
  await down(p, 'Space');
  // a third project turns up: the same button now asks about it too
  F.setList([hello('alpha', A), hello('beta', B), hello('gamma', B)]);
  await p.ev('draw()');
  await p.until('the new question', `${textK(k)} === 'Park 3 projects?'`);
  await p.ev('window.__heard.length = 0');
  await up(p, 'Space');
  assert.deepEqual(await p.ev('window.__heard'), [], 'the new question was not answered');
  assert.equal(await p.ev(textK(k)), 'Park 3 projects?', 'it still asks');
  assert.deepEqual([F.asks.get(A), F.asks.get(B)], [[], []], 'nothing asked');
});

test('a press that is not on the same button any more does nothing', CHROME, async (t) => {
  const { p, F, A } = await open(t);
  const k = '/srv/alpha:park';
  // the keyboard moved on; held, the key repeats on the other button, and the browser would click it
  for (const repeat of [0, 1]) {
    await focusK(p, k);
    assert.deepEqual((await press(p, 'Space', `${REDRAW}; ${kBtn('/srv/beta:park')}.focus()`, { repeat })).heard, [], `the keyboard moved on${repeat ? ', held' : ''}`);
  }
  // the keyboard on the menu's other item, as a redraw puts it when the pressed one is gone
  const item = (n) => `document.querySelectorAll('.menu-pop [role=menuitem]')[${n}].focus()`;
  for (const repeat of [0, 1]) {
    await focusK(p, '/srv/alpha:menu');
    await press(p, 'Space');
    await p.ev(item(1));
    assert.deepEqual((await press(p, 'Space', `${REDRAW}; ${item(0)}`, { repeat })).heard, [], `another item of the menu${repeat ? ', held' : ''}`);
    await down(p, 'Escape');
    await up(p, 'Escape');
  }
  // Escape inside the press
  await focusK(p, k);
  await down(p, 'Space');
  await p.ev(REDRAW);
  await down(p, 'Escape');
  await up(p, 'Escape');
  await up(p, 'Space');
  assert.equal(await p.ev(textK(k)), 'Park', 'Escape gives the press up');
  // a half of the press the page prevented, as the browser's own click would be
  for (const half of ['keydown', 'keyup']) {
    await focusK(p, k);
    await p.ev(`window.addEventListener('${half}', (e) => e.preventDefault(), { capture: true, once: true })`);
    assert.deepEqual((await press(p, 'Space', REDRAW)).heard, [], `${half} prevented`);
  }
  // the window left inside the press
  await focusK(p, k);
  assert.deepEqual((await press(p, 'Space', `${REDRAW}; window.dispatchEvent(new Event('blur'))`)).heard, [], 'the window left');
  // the button became its own confirm inside the press (a mouse's click): a confirm needs a press of its own
  await focusK(p, k);
  assert.deepEqual((await press(p, 'Space', `${kBtn(k)}.click(); window.__heard.length = 0`)).heard, [], 'a confirm the page would press');
  await down(p, 'Escape');
  await up(p, 'Escape');
  // and with a repeat on the confirm, which the browser would click
  await focusK(p, k);
  assert.deepEqual((await press(p, 'Space', `${kBtn(k)}.click(); window.__heard.length = 0`, { repeat: 1 })).heard, [], 'a confirm the press did not begin on');
  assert.equal(await p.ev(textK(k)), 'Confirm park');
  assert.deepEqual(F.asks.get(A), [], 'nothing asked');
});
