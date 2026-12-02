// The hub's Overview in Chrome: the header, the cards, the tabs and the pills (split from test/hub-overview.test.mjs, kit-226).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kit, line, until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { hello } from './lib/hub-overview-fixture.mjs';
import { fixtureHub, freePorts, hubPage, cardOf, tabOf } from './lib/hub-overview-chrome-fixture.mjs';
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
const selectedTab = `(document.querySelector('#tabs [role=tab][aria-selected=true]')?.textContent ?? null)`;

test('the Overview: a header, then two cards a row with the standard head', CHROME, async (t) => {
  const [A, B, C] = await freePorts(3);
  const F = await fixtureHub(t, { ports: [A, B, C] });
  F.setList([hello('alpha', A, { pulse: { state: 'building' } }), hello('beta', B, { inbox: 1, pulse: { state: 'waiting' } }), hello('gamma', C, { pulse: { state: 'blocked', blocking: 'full', attention: ['Fully blocked: all 2 open tickets wait on your answer to 1 question'] } })]);
  const p = await hubPage(t, F.url('/'));
  await p.until('three cards', `document.querySelectorAll('.ov-card').length === 3`);
  assert.equal(await p.ev(`document.querySelector('#ov-body > .ov-head h2').textContent`), 'This machine');
  assert.equal(await p.ev(`document.querySelector('#ov-body > .ov-head [data-pin=headline]').textContent`), 'This machine', 'the headline pin is the heading');
  assert.equal(await p.ev(`document.querySelector('#ov-body > .ov-head .sum').textContent`), '3 projects · 1 moving · 1 waiting on you · 1 blocked');
  const cards = await p.ev(`[...document.querySelectorAll('.ov-card')].map((c) => ({ name: c.querySelector('.ov-name').textContent, c6: c.classList.contains('c6') && c.classList.contains('card'), top: Math.round(c.getBoundingClientRect().top), last: c.querySelector('.card-head').lastElementChild.className, pills: [...c.querySelectorAll('.card-head .pill')].map((x) => x.textContent) }))`);
  assert.deepEqual(cards.map((c) => c.name), ['gamma', 'beta', 'alpha'], 'what needs the owner first');
  assert.ok(cards.every((c) => c.c6), 'each card .c6 of the 12');
  assert.equal(cards[0].top, cards[1].top, 'two to a row');
  assert.notEqual(cards[2].top, cards[0].top);
  assert.ok(cards.every((c) => /\bmenu-btn\b/.test(c.last) && /\bend\b/.test(c.last)), '⋯ last, pinned right');
  assert.deepEqual(cards.map((c) => c.pills), [['Fully blocked'], ['Waiting on you'], ['Building']]);
  assert.equal(await p.ev(`document.querySelectorAll('.ov-goals, .ov-goal').length`), 0, 'no goal list');
  assert.equal(await p.ev(`document.querySelectorAll('.hub-goal').length`), 3, 'one top goal line a card');
  assert.deepEqual(await p.ev(`[...${cardOf('alpha')}.querySelectorAll('.ov-stat .k')].map((k) => k.textContent)`), ['Kit', 'Inbox', 'Working', 'Last moved']);
  assert.equal(await p.ev(`!!${cardOf('alpha')}.querySelector('.ov-mosaic')`), true, 'the activity mosaic');
  // the menu: the root and port, and opening nothing by itself
  await p.ev(`${cardOf('beta')}.querySelector('.menu-btn').click()`);
  await p.until('the menu', `!!document.querySelector('.menu-pop')`);
  assert.match(await p.ev(`document.querySelector('.menu-pop').textContent`), new RegExp(`/srv/beta.*${B}`));
  assert.equal(await p.ev(selectedTab), 'Overview');
  await p.key('Escape');
  await p.until('the menu closed', `!document.querySelector('.menu-pop')`);
  assert.equal(await p.ev(`document.activeElement?.dataset.k ?? null`), '/srv/beta:menu', 'Escape gives the keyboard back to ⋯');
  // a redraw closes it (the spec); the keyboard, inside it, goes back to its ⋯
  await p.ev(`${cardOf('beta')}.querySelector('.menu-btn').click()`);
  await p.until('the menu again', `document.querySelector('.menu-pop')?.contains(document.activeElement) ?? false`);
  await p.ev('paintOverview()');
  assert.deepEqual(await p.ev(`[!!document.querySelector('.menu-pop'), document.activeElement?.dataset.k ?? null]`), [false, '/srv/beta:menu'], 'closed by the redraw, focus on its ⋯');
  // the keyboard elsewhere stays where it is
  await p.ev(`${cardOf('beta')}.querySelector('.menu-btn').click()`);
  await p.until('the menu once more', `!!document.querySelector('.menu-pop')`);
  await p.ev(`${cardOf('gamma')}.querySelector('.ov-name').focus()`);
  await p.ev('paintOverview()');
  assert.deepEqual(await p.ev(`[!!document.querySelector('.menu-pop'), document.activeElement?.dataset.k ?? null]`), [false, '/srv/gamma:name']);
  // another view closes it
  await p.ev(`${cardOf('beta')}.querySelector('.menu-btn').click()`);
  await p.until('the menu, last time', `!!document.querySelector('.menu-pop')`);
  await p.ev(`${tabOf('alpha')}.click()`);
  await p.until("alpha's dashboard, no menu", `${selectedTab}?.startsWith('alpha') && !document.querySelector('.menu-pop')`);
  await p.ev(`[...document.querySelectorAll('#tabs [role=tab]')].find((x) => x.textContent === 'Overview').click()`);
  await p.until('the Overview', `!document.getElementById('overview').hidden`);
  // the Settings link keeps the keyboard across a redraw
  await p.ev(`document.querySelector('#ov-body > .ov-head a.set').focus()`);
  await p.ev('paintOverview()');
  assert.equal(await p.ev(`document.activeElement?.matches('#ov-body > .ov-head a.set') ?? false`), true, 'Settings link keeps focus');
  // a click on a card, off its controls, opens that project's dashboard as its tab does
  await p.ev(`${cardOf('alpha')}.querySelector('.ov-mosaic').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  await p.until("alpha's dashboard", `${selectedTab}?.startsWith('alpha') && document.querySelectorAll('iframe:not([hidden])').length === 1 && document.getElementById('overview').hidden`);
});

test('the summary counts stalled and gone as blocked; a starting project shows no Inbox count', CHROME, async (t) => {
  const [A, B, C, D] = await freePorts(4);
  const F = await fixtureHub(t, { ports: [A, B, C, D] });
  const list = [hello('alpha', A, { pulse: { state: 'stalled' } }), hello('beta', B), hello('gamma', C, { inbox: null, pulse: null }), hello('delta', D, { inbox: null })];
  F.setList(list);
  const p = await hubPage(t, F.url('/'));
  await p.until('four cards', `document.querySelectorAll('.ov-card').length === 4`);
  assert.equal(await p.ev(`${cardOf('delta')}.querySelector('[data-pin=inbox] .v').textContent`), '–', 'not 0: it has not said');
  F.setList(list.filter((x) => x.name !== 'beta'));
  await p.until('beta gone', `${cardOf('beta')}?.querySelector('.card-head .pill:not(.shrink)')?.textContent === 'Not answering'`);
  assert.match(await p.ev(`document.querySelector('#ov-body > .ov-head .sum').textContent`), /· 2 blocked/);
});

test('the tabs: a dot by state, the state word, the Inbox counts', CHROME, async (t) => {
  const ports = await freePorts(6);
  const [A, B, C, D, E, Z] = ports;
  const F = await fixtureHub(t, { ports });
  const list = [
    hello('alpha', A, { inbox: 3, threads: { you: 1, waiting: 1, ready: 1 }, pulse: { state: 'building' } }),
    hello('beta', B, { threads: { you: 2, waiting: 0, ready: 0 }, pulse: { state: 'moving' } }),
    hello('gamma', C, { threads: { you: 0, waiting: 2, ready: 0 }, pulse: { state: 'waiting' } }),
    hello('delta', D, { pulse: { state: 'blocked', blocking: 'full' } }),
    hello('epsilon', E, { fleet: { mode: 'park', workers: 0 }, pulse: { state: 'parked' } }),
    hello('zeta', Z, { pulse: { state: 'building' } }),
  ];
  F.setList(list);
  const p = await hubPage(t, F.url('/'));
  await p.until('six tabs', `document.querySelectorAll('.ov-card').length === 6`);
  // zeta's dashboard stops answering: off the list, its tab stays 30 s, Not answering
  F.setList(list.slice(0, 5));
  await p.until('zeta not answering', `${tabOf('zeta')}?.title === 'Not answering'`);
  const tabs = await p.ev(`['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'].map((n) => { const x = [...document.querySelectorAll('#tabs [role=tab]')].find((b) => b.textContent.startsWith(n)); const c = x.querySelector('.tab-counts'); return { dot: [...x.querySelector('.dot').classList].join(' '), title: x.title, q: c?.querySelector('.n.q')?.textContent ?? null, th: c?.querySelector('.n.th') ? [...c.querySelector('.n.th').classList].join(' ') + ' ' + c.querySelector('.n.th').textContent : null, counts: !!c }; })`);
  assert.deepEqual(tabs.map((x) => x.dot), ['dot green', 'dot blue', 'dot amber', 'dot red pulse', 'dot', 'dot red pulse']);
  assert.deepEqual(tabs.map((x) => x.title), ['Building', 'Moving', 'Waiting on you', 'Fully blocked', 'Parked', 'Not answering']);
  assert.deepEqual(tabs.slice(0, 3).map((x) => [x.q, x.th]), [['3', 'n th ok 2'], [null, 'n th you 2'], [null, 'n th wait 2']]);
  assert.deepEqual(tabs.slice(3).map((x) => x.counts), [false, false, false], 'nothing when both are 0');
  assert.equal(await p.ev(`${tabOf('alpha')}.querySelector('.n.th').title`), '1 ready to accept, 1 your move');
  assert.equal(await p.ev(`${tabOf('alpha')}.querySelector('.tab-counts').getAttribute('aria-label')`), '3 open questions, 1 ready to accept, 1 your move', 'words for a screen reader');
  assert.ok(await p.ev(`[...document.querySelectorAll('#tabs [role=tab]')].some((x) => x.textContent === 'Overview')`), 'the Overview tab reads Overview, nothing else');
  // the red dot pulses, except under reduced motion
  const anim = `getComputedStyle(${tabOf('delta')}.querySelector('.dot')).animationName`;
  assert.equal(await p.ev(anim), 'shell-ring');
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await p.ev(anim), 'none');
});

test('a fully blocked card: red border, head divider in --line; the Inbox stat as the tab', CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A, { inbox: 2, threads: { you: 1, waiting: 0, ready: 0 }, pulse: { state: 'blocked', blocking: 'full' } }), hello('beta', B, { pulse: { state: 'building' } })]);
  const p = await hubPage(t, F.url('/'));
  await p.until('two cards', `document.querySelectorAll('.ov-card').length === 2`);
  const colour = (v) => `(() => { const e = document.createElement('div'); e.style.color = 'var(${v})'; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; })()`;
  const red = await p.ev(colour('--red'));
  const line = await p.ev(colour('--line'));
  const a = await p.ev(`(() => { const c = ${cardOf('alpha')}, s = getComputedStyle(c), h = getComputedStyle(c.querySelector('.card-head')); return { cls: c.classList.contains('blocked'), top: s.borderTopColor, style: s.borderTopStyle, width: s.borderTopWidth, head: h.borderBottomColor }; })()`);
  assert.deepEqual(a, { cls: true, top: red, style: 'solid', width: '1px', head: line });
  assert.equal(await p.ev(`${cardOf('beta')}.classList.contains('blocked')`), false);
  // the Inbox stat: the tab's counts, and a click opens the project's dashboard on its Inbox
  assert.equal(await p.ev(`${cardOf('alpha')}.querySelector('[data-pin=inbox] .tab-counts').innerHTML`), await p.ev(`${tabOf('alpha')}.querySelector('.tab-counts').innerHTML`));
  assert.equal(await p.ev(`${cardOf('beta')}.querySelector('[data-pin=inbox] .v').textContent`), '0');
  await p.ev(`${cardOf('alpha')}.querySelector('[data-pin=inbox] button').click()`);
  await p.until("alpha's dashboard", `${selectedTab}?.startsWith('alpha')`);
  await until(() => F.hashes.get(A).includes('#overview?th=inbox'), 'the dashboard at #overview?th=inbox');
});

test('the gap audit rows: top goal +N more and its bar, kit behind in amber, not answering, an old kit', CHROME, async (t) => {
  const [A, B, C, D] = await freePorts(4);
  const F = await fixtureHub(t, { ports: [A, B, C, D] });
  const list = [
    hello('alpha', A, { kit: 'v0.50.0', pulse: { goals_open: 3, goal: { title: 'Billing', done: 1, total: 4 }, open_tickets: 5, done_tickets: 3, blocked_tickets: 2 } }),
    hello('beta', B, { pulse: { goals_open: 0, goal: null } }),
    hello('gamma', C),
    hello('delta', D, { pulse: null }),
  ];
  F.setList(list);
  const p = await hubPage(t, F.url('/'));
  await p.until('four cards', `document.querySelectorAll('.ov-card').length === 4`);
  const g = await p.ev(`(() => { const c = ${cardOf('alpha')}; const b = c.querySelector('.hub-goal .ov-bar'); return { text: c.querySelector('.hub-goal').textContent, now: b.getAttribute('aria-valuenow'), max: b.getAttribute('aria-valuemax') }; })()`);
  assert.match(g.text, /^Billing\+2 more/);
  assert.match(g.text, /3 of 8 merged · 2 waiting on you$/);
  assert.deepEqual([g.now, g.max], ['3', '8']);
  assert.match(await p.ev(`${cardOf('beta')}.querySelector('.hub-goal').textContent`), /^No goal approved yet/);
  const kit = await p.ev(`(() => { const v = ${cardOf('alpha')}.querySelector('[data-pin=kit] .v'); return { amber: v.classList.contains('amber'), title: v.closest('[data-pin=kit]').title }; })()`);
  assert.equal(kit.amber, true);
  assert.match(kit.title, /v0\.57\.0/, 'the newest kit among the projects');
  assert.equal(await p.ev(`${cardOf('beta')}.querySelector('[data-pin=kit] .v').classList.contains('amber')`), false);
  // an old kit: no pulse, still answering
  const old = await p.ev(`(() => { const c = ${cardOf('delta')}; return { why: c.querySelector('.hub-why')?.textContent, stats: !!c.querySelector('.ov-stats'), goal: !!c.querySelector('.hub-goal'), sw: !!c.querySelector('.fleet-switch, .seg') }; })()`);
  assert.deepEqual(old, { why: 'Update its kit to see what it is doing', stats: false, goal: false, sw: false });
  // gamma stops answering
  F.setList(list.filter((x) => x.name !== 'gamma'));
  await p.until('gamma not answering', `${cardOf('gamma')}?.querySelector('.card-head .pill:not(.shrink)')?.textContent === 'Not answering'`);
  const gone = await p.ev(`(() => { const c = ${cardOf('gamma')}; return { cls: c.classList.contains('blocked'), att: c.querySelector('.ov-att li')?.textContent ?? '', goal: !!c.querySelector('.hub-goal') }; })()`);
  assert.equal(gone.cls, true);
  assert.match(gone.att, /^Its dashboard stopped answering at /);
  assert.equal(gone.goal, false);
  assert.equal(await p.ev(`${tabOf('gamma')}.title`), 'Not answering');
});

test('the partly-held pill: words, hover, a click to Goals', CHROME, async (t) => {
  const [A, B, C] = await freePorts(3);
  const F = await fixtureHub(t, { ports: [A, B, C] });
  F.setList([
    hello('alpha', A, { fleet: { mode: 'run', workers: 1, goals: { run: 2, drain: 0, park: 9 } } }),
    hello('beta', B, { fleet: { mode: 'run', workers: 1, goals: { run: 1, drain: 1, park: 1, held: [{ title: 'Recurring checks', mode: 'park', why: 'waits on your approval' }, { title: 'Sense the outside world', mode: 'drain' }] } } }),
    hello('gamma', C),
  ]);
  const p = await hubPage(t, F.url('/'));
  await p.until('three cards', `document.querySelectorAll('.ov-card').length === 3`);
  assert.deepEqual(await p.ev(`(() => { const x = ${cardOf('alpha')}.querySelector('.held-pill'); return [x.textContent, x.title, x.classList.contains('amber')]; })()`), ['Partly parked · 2 of 11 goals running', '9 parked, 0 draining', true]);
  assert.equal(await p.ev(`${cardOf('beta')}.querySelector('.held-pill').title`), 'Recurring checks: waits on your approval\nSense the outside world: drain');
  assert.equal(await p.ev(`!!${cardOf('gamma')}.querySelector('.held-pill')`), false, 'no fleet.goals: no pill');
  await p.ev(`${cardOf('alpha')}.querySelector('.held-pill').focus()`);
  await p.ev('paintOverview()');
  assert.equal(await p.ev(`document.activeElement?.classList.contains('held-pill') && document.activeElement.closest('.ov-card') === ${cardOf('alpha')}`), true, 'the pill keeps focus across a redraw');
  await p.ev(`${cardOf('alpha')}.querySelector('.held-pill').click()`);
  await p.until("alpha's dashboard", `${selectedTab}?.startsWith('alpha')`);
  await until(() => F.hashes.get(A).includes('#goals'), 'the dashboard at #goals');
});

test('720px: two cards a row, the body wraps inside each', CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A), hello('beta', B)]);
  const p = await hubPage(t, F.url('/'), { width: 720, height: 800 });
  await p.until('two cards', `document.querySelectorAll('.ov-card').length === 2`);
  const r = await p.ev(`(() => { const cs = [...document.querySelectorAll('.ov-card')]; return { tops: cs.map((c) => Math.round(c.getBoundingClientRect().top)), out: cs.flatMap((c) => [...c.querySelectorAll('.hub-body *')].filter((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 0.5).map((e) => e.className)) }; })()`);
  assert.equal(r.tops[0], r.tops[1], 'two to a row at 720');
  assert.deepEqual(r.out, []);
});

test('390px: a long name and three pills stay in the head', CHROME, async (t) => {
  const [A] = await freePorts(1);
  const F = await fixtureHub(t, { ports: [A] });
  const long = 'a-project-with-a-very-long-name-indeed-xx';
  F.setList([hello(long, A, { fleet: { mode: 'run', workers: 1, goals: { run: 2, drain: 0, park: 9 } }, pulse: { state: 'building', blocking: 'partial', blocked_tickets: 1, open_tickets: 3 } })]);
  const p = await hubPage(t, F.url('/'), { width: 390, height: 844 });
  await p.until('the card', `document.querySelectorAll('.ov-card').length === 1`);
  const r = await p.ev(`(() => { const h = document.querySelector('.ov-card .card-head'), hr = h.getBoundingClientRect(); const o = document.getElementById('overview'); return { pills: h.querySelectorAll('.pill').length, out: [...h.children].filter((e) => e.getBoundingClientRect().right > hr.right + 0.5 || e.getBoundingClientRect().left < hr.left - 0.5).map((e) => e.className), menuIn: h.lastElementChild.getBoundingClientRect().right <= hr.right, scroll: o.scrollWidth <= o.clientWidth }; })()`);
  assert.deepEqual(r, { pills: 3, out: [], menuIn: true, scroll: true });
});
