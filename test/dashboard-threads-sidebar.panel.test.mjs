// The Threads panel (kit-89): the gap-audit rows, the panel and its button, and its counts as threads move (split from test/dashboard-threads-sidebar.test.mjs, kit-226).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture, until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { STEADY, FRAMES, goalArgs, idOf, open, IS_OPEN } from './lib/dashboard-threads-sidebar-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

// kit-89 done-when 9: the design's gap-audit rows, asserted in one place, on a fixture of their own.
test('the gap-audit rows', { skip: SKIP, timeout: 300000 }, async (t) => {
  const F = threadsFixture('threads-gap-audit');
  F.sup(goalArgs('Self-serve billing', 2, F.goal));
  const O = idOf(F.owner(['thread', 'new', 'An open one']));
  F.sup(['thread', 'reply', O, 'Over to you.']);
  const D = idOf(F.owner(['thread', 'new', 'A done one']));
  F.owner(['thread', 'resolve', D, '--outcome', 'ok']);
  const { p, soon } = await open(t, F, '#goals');
  const card = "document.getElementById('tl-card')";
  const turns = (id) => JSON.parse(F.owner(['thread', 'show', id, '--json'])).turns.map((u) => u.text);
  const g = `#goals-list [data-subject="goal:${F.goal}"] h4`;

  // 1. Pin starts a thread by pointing, without Shift: a floating draft beside the goal, pin mode ended
  await p.click('.pagebar .tt');
  await soon(`${IS_OPEN} && getComputedStyle(document.getElementById('threads')).transform === 'none' && getComputedStyle(document.querySelector('.main')).marginRight === '380px'`, 'the panel at rest');
  // on its Threads tab (the button opens the Inbox tab, kit-100)
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon("location.hash.endsWith('th=threads') && TH.th === 'threads' && !!document.querySelector('#th-pane [data-thf]')", 'the panel on Threads');
  await soon(STEADY('#tl-pinbtn'), 'Pin at rest');
  await p.click('#tl-pinbtn');
  await soon("TL.pin && document.getElementById('tl-pinbtn').getAttribute('aria-pressed') === 'true'", 'pin mode on');
  await soon(`!!document.querySelector(${JSON.stringify(g)})`, 'the goal card');
  await soon(STEADY(g), 'the goal card at rest');
  const at = await p.at(g);
  await p.move(at.x, at.y, 0);
  await soon("!document.getElementById('tl-cursor').hidden", 'the pin without Shift');
  await p.clickAt(at.x, at.y, 0);
  await soon(`TL.draft?.subject?.ref === 'goal:${F.goal}' && ${card}.parentElement?.id === 'tl' && !${card}.hidden && !${card}.classList.contains('in-panel') && document.activeElement?.id === 'tl-c-text'`, 'a floating draft beside the goal');
  // pin mode lasts "until Esc or the Pin button again" (the code's own words): still on after the click; Esc ends it
  assert.equal(await p.ev('TL.pin'), true, 'pin mode stays on after a thread starts');
  await p.key('Escape');
  await soon('!TL.pin', 'pin mode ended by Esc');
  assert.equal(await p.ev("document.getElementById('tl-pinbtn').getAttribute('aria-pressed')"), 'false', 'Pin no longer pressed');
  assert.equal(await p.ev('!!TL.draft && !' + card + '.hidden'), true, 'the draft survives Esc');
  await p.ev("document.getElementById('tl-c-text').focus()");

  // 2. Ctrl+Enter sends a new thread: listed in the panel, the composer empty
  await p.type('from the pin');
  await p.key('Enter', 2);
  const N = await soon(`TL.threads.find((x) => x.subject?.ref === 'goal:${F.goal}' && !String(x.id).startsWith('pending-') && !x.pending)?.id`, 'the new thread read');
  await soon(`!!document.querySelector('#tl-list [data-tl-open="${N}"]')`, 'listed in the panel');
  assert.equal(await p.ev("document.getElementById('tl-c-text').value"), '', 'the composer is empty');
  await until(() => turns(N).includes('from the pin'), 'the new thread on the server');
  await p.click('#tl-card [data-tl-close]');
  await soon(`${card}.hidden`, 'the draft card closed');

  // 3. Ctrl+Enter sends a reply: in an existing open thread's card
  await soon(STEADY(`#tl-list [data-tl-open="${O}"]`), `O's row at rest`);
  await p.click(`#tl-list [data-tl-open="${O}"]`);
  await soon(`${card}.dataset.key === '${O}' && !${card}.hidden && !!document.getElementById('tl-c-text')`, "O's card");
  await p.ev("document.getElementById('tl-c-text').focus()");
  await p.type('a reply');
  await p.key('Enter', 2);
  await soon("/a reply/.test(document.getElementById('tl-c-turns').textContent)", 'the turn shows in the card');
  await until(() => turns(O).includes('a reply'), 'the reply on the server');
  assert.ok((await (await fetch(`http://127.0.0.1:${(await p.ev('location.port'))}/api/threads`)).text()).includes('a reply'), '/api/threads has it');
  assert.equal(await p.ev("document.getElementById('tl-c-text').value"), '', 'the composer is empty');

  // 4. A resolved thread has Reopen
  await p.click('#th-pane [data-tl-back]');
  await soon(STEADY('#th-pane [data-thf="resolved"]'), 'the Resolved filter at rest');
  await p.click('#th-pane [data-thf="resolved"]');
  await soon(`!!document.querySelector('#tl-list [data-tl-open="${D}"]')`, 'the resolved thread listed');
  await soon(STEADY(`#tl-list [data-tl-open="${D}"]`), `D's row at rest`);
  await p.click(`#tl-list [data-tl-open="${D}"]`);
  await soon(`${card}.dataset.key === '${D}' && !${card}.hidden && !!document.querySelector('#tl-c-acts [data-tl-reopen]')`, 'Reopen on the resolved thread');
});

test('the panel and its button', { skip: SKIP, timeout: 300000 }, async (t) => {
  const F = threadsFixture('threads-sidebar');
  F.sup(goalArgs('Self-serve billing', 2, F.goal));
  const Q1 = idOf(F.sup(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]', '--goal', F.goal, '--stake', '1', '--urgency', '1']));
  // A: no subject, the supervisor spoke last and asked a question in it (your move)
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  F.sup(['thread', 'ask', A, '--question', 'Which colour?', '--goal', F.goal, '--stake', '1', '--urgency', '1', '--off-subject', 'a question after the reply']);
  // B: the owner's only (waiting on the supervisor)
  const B = idOf(F.owner(['thread', 'new', 'Is the build green?']));
  // C: proposed resolved (ready to accept)
  const C = idOf(F.owner(['thread', 'new', 'Tidy the readme']));
  F.sup(['thread', 'reply', C, 'Tidied.']);
  F.sup(['thread', 'ready', C, '--outcome', 'done']);
  // G: on the first goal, pinned on Goals (your move)
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  // X: on a ticket the project doesn't have (waiting; its subject gone)
  const X = idOf(F.owner(['thread', 'new', 'About a ticket', '--subject', JSON.stringify({ kind: 'item', ref: 'ticket:kit-gone' })]));
  const R = [];
  for (const w of ['First done thing', 'Second done thing']) { const r = idOf(F.owner(['thread', 'new', w])); F.owner(['thread', 'resolve', r, '--outcome', 'ok']); R.push(r); }
  const { p, soon, size } = await open(t, F, '#overview');
  const tt = "document.querySelector('.pagebar .tt')";
  const isOpen = "document.body.classList.contains('threads-open')";
  const row = (id) => `document.querySelector('#tl-list [data-tl-open="${id}"]')`;

  // the button: Inbox, the red count, the thread count in green with its words
  await soon(`${tt}.querySelector('.n.th')?.textContent === '3'`, 'the thread count');
  const b = await p.ev(`(() => { const b = ${tt}; return { text: b.textContent, q: b.querySelector('.n.q').textContent, th: b.querySelector('.n.th').className, title: b.getAttribute('title'), label: b.getAttribute('aria-label') }; })()`);
  assert.match(b.text, /^\s*Inbox/, 'it reads Inbox');
  assert.equal(b.q, '2', 'the red count: two open questions');
  assert.equal(b.th, 'n th ok', 'green: one ready plus two your move');
  assert.equal(b.title, '1 ready to accept, 2 your move');
  assert.match(b.label, /2 open questions/);
  assert.match(b.label, /1 ready to accept, 2 your move/);

  // opening it from the button: the page moves left by --threads-w, the button hides
  assert.equal(await p.ev(isOpen), false, 'closed at first');
  const closedRight = await p.ev("document.querySelector('.main').getBoundingClientRect().right");
  await p.click('.pagebar .tt');
  // the button opens the panel on its Inbox tab (kit-100 spec §2.3)
  await soon(`location.hash === '#overview?th=inbox' && ${isOpen}`, 'the panel open on #overview?th=inbox');
  // at rest: the margin's slide (--dur) has ended
  await soon("getComputedStyle(document.querySelector('.main')).marginRight === '380px'", ".main's right margin is --threads-w");
  const openRight = await p.ev("document.querySelector('.main').getBoundingClientRect().right");
  assert.ok(Math.abs(closedRight - openRight - 380) <= 1, `.main's right edge moved left by 380px: ${closedRight} to ${openRight}`);
  assert.deepEqual(await p.ev(`[getComputedStyle(${tt}).visibility, getComputedStyle(document.getElementById('tt-peek')).visibility]`), ['hidden', 'hidden'], '.tt and #tt-peek hidden');
  await soon("getComputedStyle(document.getElementById('threads')).transform === 'none'", 'slid in');
  assert.equal(await p.ev("document.activeElement?.closest('#th-tabs [role=\"tab\"]')?.dataset.tab"), 'inbox', 'the focus on the selected tab');
  // the Threads filter (kit-712: a button of the Inbox filter, not a tab): th=threads. The press sets the hash at once and
  // the route draws on hashchange after: each wait after a press reads TH.th, set in the same task as the draw
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon(`location.hash === '#overview?th=threads' && TH.th === 'threads' && ${isOpen} && !!document.querySelector('#th-pane [data-thf]')`, 'the panel on Threads, #overview?th=threads');

  // its head: --bar-h tall, level with the page bar
  const head = await p.ev("(() => { const h = document.querySelector('#threads .threads-head').getBoundingClientRect(), b = document.querySelector('.pagebar').getBoundingClientRect(); return { h: h.height, hb: h.bottom, bb: b.bottom }; })()");
  assert.equal(head.h, 49, '.threads-head is 49px');
  assert.ok(Math.abs(head.hb - head.bb) <= 1, `level with .pagebar: ${JSON.stringify(head)}`);

  // the tabs (kit-712): Inbox | Terminal (the terminal tabs, kit-614, are Terminal's sub bar, their titles TH_TITLES).
  // Not carried from main, by the design: the Open | Resolved sub tab bar (role=tablist, aria-controls th-list) is now
  // the filter, a segmented control (role=group, aria-pressed, test/panel-tabs.test.mjs), and "Open 5" its Threads 2
  // (t, below) and Resolved 2
  assert.deepEqual(await p.ev('threadsTabs.list().map((t) => [t.id, t.disabled])'), [['inbox', false], ['terminal', false]]);
  const tabs = await p.ev("[...document.querySelectorAll('#th-tabs [role=\"tab\"]')].map((b) => ({ id: b.dataset.tab, sel: b.getAttribute('aria-selected'), dis: b.getAttribute('aria-disabled'), title: b.getAttribute('title'), n: b.querySelector('.n.th')?.className ?? null, nt: b.querySelector('.n.th')?.textContent ?? null, text: b.textContent }))");
  assert.deepEqual(tabs.map((x) => [x.id, x.sel, x.dis]), [['inbox', 'false', null], ['terminal', 'false', null]].map((x, i) => (i === 0 ? ['inbox', 'true', null] : x)));
  assert.deepEqual(await p.ev('TH_TITLES'), { supervisor: "The supervisor's own terminal", shell: "A shell at the project's root, in its own window", session: "The open thread's own agent, in its own terminal" });
  // kit-712 (was: the Threads tab's blue 2, the two your-move threads A and G): the Inbox tab's t is the Inbox
  // button's rule (tButton(tCounts)) over the threads that are not an open question's: A asks one (the question in
  // it), so A is in q, not t. The rest are B (waiting), C (ready), G (your move), X (waiting): ready 1 + your move 1
  // = 2, green ('n th ok', title '1 ready to accept, 1 your move'), where the button, over all five, reads 3
  assert.deepEqual([tabs[0].n, tabs[0].nt], ['n th ok', '2'], "the Inbox tab's t: C ready and G your move (A asks a question: q's)");
  assert.match(tabs[0].text, /^Inbox/);

  // the filter (kit-712): All | Questions | Threads | Resolved, Threads pressed; Threads' count t (2), Resolved 2 (th-list; kit-615)
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#th-pane [data-thf]')].map((b) => [b.dataset.thf, b.getAttribute('aria-pressed')])"), [['inbox', 'false'], ['questions', 'false'], ['threads', 'true'], ['resolved', 'false']]);
  assert.equal(await p.ev("document.querySelector('#th-pane .seg [data-thf=\"threads\"] .n.th')?.textContent"), '2', "Threads' count is t");
  assert.equal(await p.ev("document.querySelector('#th-pane .seg [data-thf=\"resolved\"] .n')?.textContent"), '2', "Resolved's count");
  assert.equal(await p.ev("document.querySelector('#th-pane .seg').getAttribute('role')"), 'group');

  // the five rows, each with one mark
  assert.equal(await p.ev("document.querySelectorAll('#tl-list > li > button.th-row[data-tl-open]').length"), 5, 'five rows');
  const rows = JSON.parse(await p.ev(`JSON.stringify(Object.fromEntries([...document.querySelectorAll('#tl-list button.th-row')].map((r) => { const m = r.querySelectorAll('.th-st'); return [r.dataset.tlOpen, { marks: m.length, cls: m[0]?.className ?? '', role: m[0]?.getAttribute('role'), title: m[0]?.getAttribute('title'), label: m[0]?.getAttribute('aria-label'), pin: r.querySelector('.pinchip')?.textContent ?? null, s: r.querySelector('.th-s .th-where')?.textContent ?? '', w: getComputedStyle(r.querySelector('.th-w')).fontWeight, parts: [...r.children].map((c) => c.classList[0]) }]; })))`));
  const want = { [A]: ['you', 'Your move'], [B]: ['wait', 'Waiting on the supervisor'], [C]: ['ok', 'Ready to accept'], [G]: ['you', 'Your move'], [X]: ['wait', 'Waiting on the supervisor'] };
  for (const [id, [cls, words]] of Object.entries(want)) {
    const r = rows[id];
    assert.ok(r, `a row for ${id}`);
    assert.equal(r.marks, 1, `${id}: one mark`);
    assert.ok(r.cls.split(' ').includes(cls), `${id}: .th-st.${cls} (${r.cls})`);
    assert.deepEqual([r.role, r.title, r.label], ['img', words, words], `${id}: the mark says ${words}`);
    // (kit-713: the feed's row may end in its one line, .th-last: the supervisor's last words or the ask; no subject line of its own)
    assert.deepEqual(r.parts.filter((c) => c !== 'th-last'), ['th-st', 'th-s', 'th-tm', 'th-w'], `${id}: no third line`);
  }
  assert.ok(Number(rows[A].w) >= 600, `your move: a bold headline (${rows[A].w})`);
  assert.ok(Number(rows[B].w) < 600, `waiting: a regular headline (${rows[B].w})`);
  // (kit-713: .th-s also holds the feed's kind, "Thread"; the subject is its .th-where)
  assert.equal(rows[A].s, '', 'no "no subject" line for a subjectless thread');
  const gPin = await p.ev(`String(tPins(TL.threads).find((g) => g.ids.includes('${G}')).n)`);
  assert.equal(rows[G].pin, gPin, "G's pin number");
  assert.match(rows[G].s, /Goals/);
  assert.match(rows[X].s, / · subject gone$/);
  assert.equal(rows[X].pin, null, 'a subject gone has no pin');

  // Resolved: its two rows, the focus on the button pressed
  await p.click('#th-pane [data-thf="resolved"]');
  await soon(`location.hash === '#overview?th=resolved' && document.querySelectorAll('#tl-list button.th-row').length === 2`, 'the resolved rows');
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#tl-list button.th-row')].map((r) => r.dataset.tlOpen).sort()"), [...R].sort());
  assert.equal(await p.ev("document.querySelectorAll('#tl-list .th-st, #tl-list .pinchip').length"), 0, 'no mark, no pin on a resolved row');
  await soon("document.activeElement?.matches('[data-thf=\"resolved\"]') && document.activeElement.getAttribute('aria-pressed') === 'true'", 'the focus on Resolved');
  // kit-712: Open's button is Threads' (th=threads)
  await p.click('#th-pane [data-thf="threads"]');
  await soon(`location.hash === '#overview?th=threads' && !!${row(A)}`, 'Threads again');

  // × closes it
  await p.click('#th-close');
  await soon(`location.hash === '#overview' && !${isOpen} && getComputedStyle(${tt}).visibility === 'visible'`, 'closed, the button back');
  await soon(`document.activeElement === ${tt}`, 'the focus back on the button');
  // th=inbox: the panel's Inbox tab, over the page (kit-100 spec §2.3)
  await p.ev("location.hash = '#overview?th=inbox'");
  await soon(`location.hash === '#overview?th=inbox' && ${isOpen} && document.querySelector('#th-tabs [data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && !document.getElementById('th-inbox').hidden && document.querySelector('main.page > section[data-page="overview"]').classList.contains('on')`, 'the panel on its Inbox tab, over Overview');
  // closed by its × (a fresh #overview would take the remembered th=inbox)
  await soon(`getComputedStyle(document.getElementById('threads')).transform === 'none'`, 'at rest');
  await p.click('#th-close');
  await soon(`location.hash === '#overview' && document.querySelector('main.page > section[data-page="overview"]').classList.contains('on') && !${isOpen}`, 'Overview');

  // the dock is gone
  assert.deepEqual(await p.ev("['tl-pill', 'tl-panel', 'tl-dock', 'ask-dock'].filter((id) => document.getElementById(id))"), []);

  // narrow: the panel covers the page, Shift over it shows no pin
  await size(720, 800);
  await soon("innerWidth === 720 && getComputedStyle(document.querySelector('.pagebar .tt')).visibility === 'visible'", 'at 720');
  await soon(STEADY('.pagebar .tt'), 'the button at rest');
  await p.click('.pagebar .tt');
  await soon(`${isOpen} && getComputedStyle(document.getElementById('threads')).transform === 'none'`, 'open at 720');
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon(`location.hash.endsWith('th=threads') && TH.th === 'threads' && !!document.querySelector('#th-pane [data-thf]')`, 'on Threads at 720');
  const mid = await p.ev("(() => { const r = document.getElementById('threads').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()");
  await p.hold('Shift', true);
  await p.move(mid.x, mid.y, 8);
  await p.move(mid.x + 5, mid.y + 5, 8);
  await p.ev(FRAMES);
  assert.equal(await p.ev("document.getElementById('tl-cursor').hidden"), true, 'no pin over the panel');
  assert.equal(await p.ev(`tlHitAt(${mid.x}, ${mid.y})`), null, 'the panel is not a thread target');
  await p.hold('Shift', false);
  // a phone: the panel is the window, its × inside it, nothing sideways
  await size(390, 844);
  await soon("innerWidth === 390 && (() => { const r = document.getElementById('threads').getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight; })()", 'the panel is the window');
  assert.equal(await p.ev("(() => { const r = document.getElementById('th-close').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()"), true, '× inside it');
  assert.ok(await p.ev('document.documentElement.scrollWidth <= innerWidth'), 'no horizontal scroll');
  await size(1440, 900);

  // a count that changes doesn't take the focus off a tab
  await soon("innerWidth === 1440 && !!document.querySelector('#th-tabs [data-tab=\"inbox\"]')", 'wide again');
  await p.ev("window.__tab = document.querySelector('#th-tabs [data-tab=\"inbox\"]'); window.__tab.focus(); void 0");
  F.sup(['thread', 'reply', B, 'Green.']);
  await soon(`TL.threads.find((x) => x.id === '${B}').waiting === 'owner' && ${tt}.querySelector('.n.th')?.textContent === '4'`, 'the reply read, the button counting it');
  await p.ev(FRAMES);
  assert.ok(await p.ev('document.activeElement === window.__tab && window.__tab.isConnected'), 'the focus still on the same tab');
  await p.ev('window.__tab.blur()');
  // kit-712 (was: the Threads tab's count, A, B and G your move, 3): the Inbox tab's t. After B's reply the threads
  // are B (your move), C (ready), G (your move), X (waiting) beside A, which asks a question (q's, left out of t):
  // ready 1 + your move 2 = 3, green (the button over all five reads 4)
  await soon("document.querySelector('#th-tabs [data-tab=\"inbox\"] .n.th')?.textContent === '3' && document.querySelector('#th-tabs [data-tab=\"inbox\"] .n.th')?.className === 'n th ok'", 'drawn once the focus left');
  await p.click('#th-close');
  await soon(`!${isOpen}`, 'closed');

  // a lesson sent to the owner: the red count holds it, and the button's name says the same number (final-1 F3)
  F.sup(['knowledge', 'add', '--kind', 'lesson', '--scope', 'project', '--statement', 'ask before changing the processor', '--for-owner', '--plain', 'Ask the owner before the checkout changes processor.', '--evidence', Q1]);
  await soon(`${tt}.querySelector('.n.q')?.textContent === '3'`, 'the red count with the lesson');
  await soon(`/^Inbox: 3 open questions, /.test(${tt}.getAttribute('aria-label') || '')`, "the button's name counts what the red number counts");
});

test('the counts as threads move', { skip: SKIP, timeout: 300000 }, async (t) => {
  const F = threadsFixture('threads-counts');
  const C2 = idOf(F.owner(['thread', 'new', 'Ready one']));
  F.sup(['thread', 'reply', C2, 'Done.']);
  F.sup(['thread', 'ready', C2, '--outcome', 'done']);
  const Y1 = idOf(F.owner(['thread', 'new', 'Your move one']));
  F.sup(['thread', 'reply', Y1, 'Over to you.']);
  const Y2 = idOf(F.owner(['thread', 'new', 'Your move two']));
  F.sup(['thread', 'reply', Y2, 'Over to you too.']);
  const W = idOf(F.owner(['thread', 'new', 'Waiting one']));
  const { p, soon } = await open(t, F, '#overview');
  const n = (cls) => `document.querySelector('.pagebar .tt .n.th${cls}')?.textContent`;
  await soon(`${n('.ok')} === '3'`, 'green 3');

  // a reply sent from the composer counts at once, before any read of the threads lands
  await p.ev(`tlOpen('${Y1}')`);
  await soon(`document.getElementById('tl-card').dataset.key === '${Y1}' && !!document.getElementById('tl-c-text')`, "Y1's card");
  await p.ev('window.__threadsQueue = []; void 0');
  await p.ev("document.getElementById('tl-c-text').focus()");
  await p.type('my answer');
  await p.key('Enter', 2);
  await soon(`${n('.ok')} === '2'`, 'green 2 with the reads held');
  await soon('window.__threadsQueue.length > 0 && TL.pend.length > 0', 'a read of the threads held, the send still pending on the page');
  assert.equal(await p.ev(n('.ok')), '2', 'still green 2: the count came before the read');
  await p.ev('const q = window.__threadsQueue; window.__threadsQueue = null; q.forEach((go) => go()); void 0');
  await until(() => JSON.parse(F.owner(['thread', 'show', Y1, '--json'])).turns.some((u) => u.text === 'my answer'), 'the turn on the server');
  // Y1 has no subject: it opened in the panel; the panel closed (its ×) takes it away
  await p.click('#th-close');
  await soon("!document.body.classList.contains('threads-open') && document.getElementById('tl-card').hidden", 'the panel and its thread closed');

  // the ready one accepted: blue, counting the your-move ones
  F.owner(['thread', 'resolve', C2, '--accept']);
  await soon(`${n('.you')} === '1'`, 'blue 1');
  // that one answered: grey, counting the open threads
  F.owner(['thread', 'say', Y2, 'Noted.']);
  await soon(`${n('.wait')} === '3'`, 'grey 3');
  await p.click('.pagebar .tt');
  await soon("document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none' && !!document.querySelector('#th-tabs [data-tab=\"inbox\"]')", 'the panel');
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon("location.hash.endsWith('th=threads') && TH.th === 'threads' && !!document.querySelector('#th-pane [data-thf]')", 'on Threads');
  // kit-712: the focus is on the pressed filter button, in the pane, which a poll leaves as it is while held (tlHeld),
  // so the empty line below (None) is drawn only once the owner moves off it; the tab's count needs no blur
  // (the page's own focus lands first: thFocus('thf') after the draw; a blur before it would be undone)
  await soon(`document.activeElement === document.querySelector('#th-pane .seg [data-thf="threads"]')`, 'the focus on the pressed Threads');
  await p.ev('document.activeElement?.blur(); true');
  await soon("!document.getElementById('threads').contains(document.activeElement)", 'the focus off the panel');
  // kit-712 (was: no number on the Threads tab, none of the threads your move): the Inbox tab's t is the button's rule
  // over every open thread here (no question is open): Y1, Y2 and W all waiting, grey 3 ('n th wait'), as the button's
  assert.deepEqual(await p.ev("(() => { const n = document.querySelector('#th-tabs [data-tab=\"inbox\"] .n.th'); return [n?.className, n?.textContent]; })()"), ['n th wait', '3'], "the Inbox tab's t: grey 3");
  assert.equal(await p.ev("document.querySelector('.pagebar .tt').getAttribute('title')"), '3 waiting on the supervisor');
  // none open: no thread count
  for (const id of [Y1, Y2, W]) F.owner(['thread', 'resolve', id]);
  await soon("!document.querySelector('.pagebar .tt .n.th') && (() => { const e = document.getElementById('qt-none'); return !!e && !e.hidden && e.textContent === 'None'; })()", 'no thread count, the empty line: None (kit-95; kit-713: #qt-none)');
  await p.click('#th-close');
  await soon("!document.body.classList.contains('threads-open')", 'closed');
});
