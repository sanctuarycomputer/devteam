// The side panel's two tabs and its counts (kit-712, dashboard-shell@4, test/contracts/shell.md): Inbox, with
// its filter All | Questions | Threads | Resolved (a segmented control), and Terminal, with Supervisor | Shell (a
// sub tab bar); the Inbox tab reads "Inbox q · t". Headless Chrome against a real dashboard on a project of its
// own (threadsFixture), skipped where Chrome can't be driven, as the kit's other Chrome tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { measureAt, SIZES } from './lib/measure.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const idOf = (out) => out.split('\n')[0].trim();
const J = JSON.stringify;
const PANEL_AT_REST = "document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'";

// A wait on a condition in the page: an evaluation that throws is "not yet"; timed out, it says where the tab is.
const soonIn = (p, ms = 30000) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) {
      const at = await p.ev('[location.href, document.title]').catch((e) => e.message);
      assert.fail(`timed out: ${what}; the tab is at ${J(at)}${err ? `; last: ${err.message}` : ''}`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
};

// The fixture: two plain questions and a one-way door; a thread asking the owner a question (its ask is open);
// a thread on an open question; threads waiting on the supervisor, ready to accept and your move; one resolved.
function seed(name) {
  const F = threadsFixture(name);
  const Q1 = idOf(F.sup(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]', '--goal', F.goal, '--stake', '1', '--urgency', '1']));
  const QD = idOf(F.sup(['ask', '--kind', 'one-way-door', '--question', 'Drop the old API?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--recommendation', 'Yes']));
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  F.sup(['thread', 'ask', A, '--question', 'Which colour?', '--goal', F.goal, '--stake', '1', '--urgency', '1', '--off-subject', 'a question after the reply']);
  const S = idOf(F.owner(['thread', 'new', 'About that question', '--subject', J({ kind: 'item', ref: `question:${Q1}` })]));
  F.sup(['thread', 'reply', S, 'Ask away.']);
  const B = idOf(F.owner(['thread', 'new', 'Is the build green?']));
  const C = idOf(F.owner(['thread', 'new', 'Tidy the readme']));
  F.sup(['thread', 'reply', C, 'Tidied.']);
  F.sup(['thread', 'ready', C, '--outcome', 'done']);
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', J({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  const R = idOf(F.owner(['thread', 'new', 'A done thing']));
  F.owner(['thread', 'resolve', R, '--outcome', 'ok']);
  return { F, Q1, QD, A, S, B, C, G, R };
}

async function open(t, F, hash, { width = 1440, height = 900 } = {}) {
  const later = cleanup(t);
  later(() => F.done());
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  // each load starts with no remembered panel
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.removeItem("devteam.threads.open"); } catch {}' });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
  const soon = soonIn(p);
  // loaded (kit-784): a script's hash change before the load event replaces the entry instead of adding one
  await soon('document.readyState === "complete" && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page and its threads read');
  return { p, soon, port, url: `http://127.0.0.1:${port}/`, chrome };
}

const tabs = `[...document.querySelectorAll('#th-tabs [role="tab"]')].map((b) => [b.dataset.tab, b.textContent.replace(/\\s+/g, ' ').trim(), b.getAttribute('aria-selected')])`;
const seg = `(() => { const g = document.querySelector('#th-pane .seg[role="group"]'); return g && [...g.querySelectorAll('button[data-thf]')].map((b) => [b.dataset.thf, b.textContent.replace(/\\s+/g, ' ').trim(), b.getAttribute('aria-pressed')]); })()`;
const pressed = `document.querySelector('#th-pane .seg[role="group"] button[aria-pressed="true"]')?.dataset.thf`;
const sub = `(() => { const b = document.querySelector('#th-pane .tabbar.sub[role="tablist"]'); return b && [...b.querySelectorAll('[role="tab"]')].map((x) => [x.dataset.tab, x.textContent.trim(), x.getAttribute('aria-selected')]); })()`;

test('panel tabs: Inbox and Terminal; the Inbox filter is a segmented control and Terminal a sub tab bar, each change of th a history entry', { skip: SKIP, timeout: 300000 }, async (t) => {
  const { F, B } = seed('panel-tabs');
  const { p, soon, url, chrome } = await open(t, F, '#overview?th=inbox');
  await soon(`${PANEL_AT_REST} && !!document.querySelector('#th-tabs [role="tab"]')`, 'the panel open, at rest');
  // the bar holds exactly Inbox and Terminal
  assert.deepEqual((await p.ev(tabs)).map(([id, , sel]) => [id, sel]), [['inbox', 'true'], ['terminal', 'false']], 'the tabs: Inbox (selected) and Terminal');
  assert.deepEqual((await p.ev(tabs)).map(([, w]) => w.replace(/[\d·\s]+$/, '')), ['Inbox', 'Terminal'], 'their words');
  // under Inbox, the filter: a segmented control, All pressed
  assert.deepEqual((await p.ev(seg))?.map(([id, w, pr]) => [id, w.replace(/[\d·\s]+$/, ''), pr]), [['inbox', 'All', 'true'], ['questions', 'Questions', 'false'], ['threads', 'Threads', 'false'], ['resolved', 'Resolved', 'false']], 'All | Questions | Threads | Resolved, All pressed');
  assert.equal(await p.ev(`!document.getElementById('th-inbox').hidden`), true, 'All shows the Inbox');
  const steps = [];
  const press = async (thf, hash, what, extra = 'true') => {
    await p.click(`#th-pane .seg[role="group"] button[data-thf="${thf}"]`);
    await soon(`location.hash === ${J(hash)} && ${pressed} === ${J(thf)} && ${extra}`, what);
    steps.push(hash);
  };
  steps.push('#overview?th=inbox');
  await press('threads', '#overview?th=threads', 'Threads: th=threads, the open list', `!!document.querySelector('#tl-list .th-row') && document.querySelector('#th-pane .seg [data-thf="threads"]').getAttribute('aria-pressed') === 'true'`);
  await press('resolved', '#overview?th=resolved', 'Resolved: th=resolved, the resolved list', `!!document.querySelector('#tl-list .th-row')`);
  await press('questions', '#overview?th=questions', 'Questions: th=questions, the Inbox shown', `!document.getElementById('th-inbox').hidden`);
  // Terminal: Supervisor | Shell, a sub tab bar
  await p.click('#th-tabs [role="tab"][data-tab="terminal"]');
  await soon(`location.hash === '#overview?th=supervisor' && document.querySelector('#th-tabs [data-tab="terminal"]').getAttribute('aria-selected') === 'true'`, 'Terminal: th=supervisor');
  steps.push('#overview?th=supervisor');
  assert.deepEqual(await p.ev(sub), [['supervisor', 'Supervisor', 'true'], ['shell', 'Shell', 'false']], 'Supervisor | Shell, a sub bar (role=tablist), Supervisor selected');
  assert.equal(await p.ev(`!!document.querySelector('#th-pane .term-box[data-term="supervisor"]') && !document.querySelector('#th-pane .seg[role="group"]')`), true, "the supervisor's box, no Inbox filter");
  // arrow keys move along the sub bar
  await p.ev(`document.querySelector('#th-pane .tabbar.sub [data-tab="supervisor"]').focus(); true`);
  await p.key('ArrowRight');
  await soon(`location.hash === '#overview?th=shell' && !!document.querySelector('#th-pane .term-box[data-term="shell"]')`, 'ArrowRight: th=shell');
  steps.push('#overview?th=shell');
  assert.deepEqual((await p.ev(sub)).map(([id, , s]) => [id, s]), [['supervisor', 'false'], ['shell', 'true']], 'Shell selected');
  assert.equal(await p.ev(`document.activeElement?.dataset?.tab`), 'shell', 'the focus on Shell');
  // Back after each change returns to the one before
  for (let i = steps.length - 2; i >= 0; i--) {
    await p.ev('history.back(); true');
    await soon(`location.hash === ${J(steps[i])}`, `Back to ${steps[i]}`);
  }
  // an old address: th=open opens Inbox on Threads, th=resolved on Resolved
  for (const [th, thf] of [['open', 'threads'], ['resolved', 'resolved']]) {
    await p.ev(`location.hash = '#goals?th=${th}'; true`);
    await soon(`location.hash === '#goals?th=${th}' && document.querySelector('#th-tabs [data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && ${pressed} === ${J(thf)} && !!document.querySelector('#tl-list .th-row')`, `th=${th}: Inbox on ${thf}`);
  }
  // the plan's Review Focus. A redraw between a filter press's mousedown and mouseup (a poll's, forced: the pane's
  // and the tabs' last HTML forgotten) leaves the press alone, so its click lands
  await p.ev(`location.hash = '#overview?th=inbox'; true`);
  await soon(`location.hash === '#overview?th=inbox' && ${pressed} === 'inbox'`, 'All again');
  const at = await p.ev(`(() => { const r = document.querySelector('#th-pane .seg[role="group"] button[data-thf="questions"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 });
  await p.ev('TH.pane = null; TH.tabs = null; thDraw(); true');
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 });
  await soon(`location.hash === '#overview?th=questions' && ${pressed} === 'questions'`, 'a press across a forced thDraw() lands: th=questions');
  // th=questions with an in-panel t: th=questions is kept, the card in the panel's slot
  const CARD_IN = (id) => `(!!document.querySelector('#th-card-slot > #tl-card.in-panel') && !document.getElementById('tl-card').hidden && document.getElementById('tl-card').dataset.key === ${J(id)} && !document.getElementById('th-card-slot').hidden)`;
  await p.ev(`location.hash = ${J(`#overview?th=questions&t=${B}`)}; true`);
  await soon(`location.hash === ${J(`#overview?th=questions&t=${B}`)} && ${CARD_IN(B)}`, "th=questions&t=B: th=questions&t=B kept, B's card in #th-card-slot");
  // + on Questions: its draft in the slot, the Inbox hidden; the draft's Back returns to Questions
  await p.ev(`location.hash = '#overview?th=questions'; true`);
  await soon(`location.hash === '#overview?th=questions' && ${pressed} === 'questions' && !document.getElementById('th-inbox').hidden && document.getElementById('th-card-slot').hidden`, 'Questions, the Inbox shown');
  await p.click('#threads .threads-head [data-tl-new]');
  await soon(`location.hash === '#overview?th=questions' && !!document.querySelector('#th-card-slot > #tl-card.in-panel') && !document.getElementById('tl-card').hidden && !document.getElementById('th-card-slot').hidden && document.getElementById('th-inbox').hidden && !!document.querySelector('#th-pane [data-tl-back]')`, '+ on Questions: the draft in #th-card-slot, #th-inbox hidden');
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=questions' && ${pressed} === 'questions' && !document.getElementById('th-inbox').hidden && document.getElementById('th-card-slot').hidden`, "the draft's Back: Questions again");
  // a remembered {"th":"open"} from before kit-712, then a cold #goals: the panel opens on Threads
  // (a page of its own, so the load is cold)
  const q = await chrome.newPage();
  try {
    await q.send('Page.enable');
    await q.send('Runtime.enable');
    await q.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await q.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.setItem("devteam.threads.open", JSON.stringify({ th: "open" })); } catch {}' });
    await q.send('Page.navigate', { url: `${url}#goals` });
    await soonIn(q)(`document.readyState === 'complete' && typeof DATA === 'object' && DATA !== null && TL.have > 0 && location.hash === '#goals?th=open' && document.querySelector('#th-tabs [data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && ${pressed} === 'threads' && !!document.querySelector('#tl-list .th-row')`, 'a remembered {"th":"open"}, a cold #goals: Inbox on Threads');
  } finally { try { await q.close(); } catch {} }
});

// a + draft with no thread under it (no route t) closes on the back arrow and on Escape: red at main, whose thBack
// read a bare draft (TL.open and TH.t both none) as the route's thread and kept it (a-20261130-154617142-supervisor)
test('panel back: a + draft with no thread closes on Back, and on Escape', { skip: SKIP, timeout: 300000 }, async (t) => {
  const { F } = seed('panel-back');
  const { p, soon } = await open(t, F, '#overview?th=open');
  await soon(`${PANEL_AT_REST} && !!document.querySelector('#threads .threads-head [data-tl-new]')`, 'the panel open, at rest');
  const DRAFT = `(!!TL.draft && !!document.querySelector('#tl-card.in-panel') && !document.getElementById('tl-card').hidden && !!document.querySelector('#th-pane [data-tl-back]'))`;
  const GONE = `(!TL.draft && (!document.querySelector('#tl-card.in-panel') || document.getElementById('tl-card').hidden) && !document.querySelector('#th-pane [data-tl-back]'))`;
  await p.click('#threads .threads-head [data-tl-new]');
  await soon(DRAFT, 'the + draft in the panel, its back row');
  await p.click('#th-pane [data-tl-back]');
  await soon(`${GONE} && location.hash === '#overview?th=open'`, 'Back: the draft let go, the list again');
  await p.click('#threads .threads-head [data-tl-new]');
  await soon(DRAFT, 'the + draft again');
  await p.ev(`document.querySelector('#th-pane [data-tl-back]').focus(); true`);
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await soon(`${GONE} && location.hash === '#overview?th=open'`, 'Escape: the draft let go, the list again');
});

test('panel counts: the Inbox tab reads "Inbox q · t", q the open questions, t the threads not about one and asking none', { skip: SKIP, timeout: 300000 }, async (t) => {
  const { F } = seed('panel-counts');
  const { p, soon } = await open(t, F, '#overview?th=inbox');
  await soon(`${PANEL_AT_REST} && !!document.querySelector('#th-tabs [data-tab="inbox"]')`, 'the panel open, at rest');
  const parts = (sel) => `(() => { const e = document.querySelector(${J(sel)}); return e && { text: e.textContent.replace(/\\s+/g, ' ').trim(), n: [...e.querySelectorAll('.n')].map((n) => [n.textContent, n.className]) }; })()`;
  // q: Q1, the door, and the one asked inside A (3, red: one is a one-way door); t: B waiting, C ready, G your
  // move (A asks the owner a question and S is about an open question: counted in q, not t): green, 1 + 1
  await soon(`${parts('#th-tabs [data-tab="inbox"]')}?.text === 'Inbox 3 · 2'`, 'the tab reads Inbox 3 · 2');
  const tab = await p.ev(parts('#th-tabs [data-tab="inbox"]'));
  assert.deepEqual(tab.n.map(([n, c]) => [n, c.split(' ').filter((x) => ['red', 'orange', 'ok', 'you', 'wait'].includes(x)).join(' ')]), [['3', 'red'], ['2', 'ok']], 'q red (a one-way door), t green (ready to accept)');
  // All shows the pair, Questions q, Threads t
  const segs = await p.ev(`[...document.querySelectorAll('#th-pane .seg[role="group"] button[data-thf]')].map((b) => [b.dataset.thf, b.textContent.replace(/\\s+/g, ' ').trim()])`);
  assert.deepEqual(segs.slice(0, 3), [['inbox', 'All 3 · 2'], ['questions', 'Questions 3'], ['threads', 'Threads 2']], 'All, Questions and Threads show the same counts');
  // Resolved: the resolved list's length (R, the fixture's one resolved thread); a part at 0 is left out, as the others (task-3 F1)
  assert.deepEqual(segs[3], ['resolved', 'Resolved 1'], 'Resolved shows the resolved threads');
  // the dot one gap from each number in the filter (task-3 F2): .th-filter .n's margin not added to the pair's gap
  const gaps = await p.ev(`(() => { const c = document.querySelector('#th-pane .seg [data-thf="inbox"] .qt-counts'); const [q, d, t] = [c.querySelector('.qt-q'), c.querySelector('.sep-dot'), c.querySelector('.n.th')].map((e) => e.getBoundingClientRect()); return [Math.round(d.left - q.right), Math.round(t.left - d.right)]; })()`);
  assert.equal(gaps[0], gaps[1], 'the dot sits evenly between q and t in the filter');
  // q's colour, computed: --red-fg's, read from a probe styled with it inside the panel (a one-way door is open)
  const [qColour, red] = await p.ev(`(() => { const d = document.createElement('span'); d.style.color = 'var(--red-fg)'; document.getElementById('threads').append(d); const want = getComputedStyle(d).color; d.remove(); const q = document.querySelector('#th-tabs [data-tab="inbox"] .n.qt-q'); return [q && getComputedStyle(q).color, want]; })()`);
  assert.equal(qColour, red, "the tab's q is drawn in --red-fg");
  // the Inbox button and the page title keep inboxCount as at main: 3 questions; the button's thread count over
  // every open thread (A and S included): 1 ready + 3 your move
  assert.deepEqual(await p.ev(`[document.querySelector('.pagebar .tt .n.q')?.textContent, document.querySelector('.pagebar .tt .n.th')?.textContent, document.title.startsWith('(3) ')]`), ['3', '4', true], 'the button reads 3 and 4, the title (3)');
});

test('panel counts: the rule, part by part (panelCounts, panelPair)', { skip: SKIP, timeout: 300000 }, async (t) => {
  const F = threadsFixture('panel-rule');
  const { p } = await open(t, F, '#overview');
  // the rule, part by part, on what the page counts from (panelCounts(questions, threads))
  const c = (qs, ts, prompts = 0) => p.ev(`(() => { const c = panelCounts(${J(qs)}, ${J(ts)}, ${prompts}); return [c.q.n, c.q.cls, c.t.n, c.t.cls]; })()`);
  const th = (id, o = {}) => ({ id, status: 'open', waiting: 'supervisor', activity_at: '2026-11-30T00:00:00Z', ...o });
  // permission prompts are in q, coloured by the questions (R2, a-20261130-150730509-supervisor)
  assert.deepEqual(await c([], [], 1), [1, 'orange', 0, null], 'a prompt alone: orange, 1');
  assert.deepEqual(await c([{ id: 'q-1', kind: 'one-way-door' }], [], 2), [3, 'red', 0, null], 'prompts beside a one-way door: red, questions + prompts');
  assert.deepEqual(await c([{ id: 'q-1' }], [], 1), [2, 'orange', 0, null], 'a prompt beside a plain question: orange');
  assert.deepEqual(await c([{ id: 'q-1' }], [th('t-1', { waiting: 'owner' })]), [1, 'orange', 1, 'you'], 'orange; blue, n = your move');
  assert.deepEqual(await c([{ id: 'q-1' }, { id: 'q-2', class: 'one-way-door' }], []), [2, 'red', 0, null], 'red by class too; no thread: no t');
  assert.deepEqual(await c([], [th('t-1'), th('t-2'), th('t-3', { waiting: 'owner' })]), [0, null, 1, 'you'], 'no question: no q; your move wins over waiting');
  assert.deepEqual(await c([], [th('t-1'), th('t-2')]), [0, null, 2, 'wait'], 'grey, n = waiting on the supervisor (tButton)');
  assert.deepEqual(await c([], [th('t-1', { ready: true }), th('t-2', { waiting: 'owner' }), th('t-3')]), [0, null, 2, 'ok'], 'green, n = ready + your move');
  assert.deepEqual(await c([{ id: 'q-1', thread: 't-1' }], [th('t-1', { waiting: 'owner' })]), [1, 'orange', 0, null], 'a thread with an open ask is counted in q only');
  assert.deepEqual(await c([{ id: 'q-1' }], [th('t-1', { waiting: 'owner', subject: { kind: 'item', ref: 'question:q-1' } }), th('t-2', { waiting: 'owner', subject: { kind: 'item', ref: 'question:q-9' } })]), [1, 'orange', 1, 'you'], "a thread on an open question is the question's; one on a closed question is a thread");
  assert.deepEqual(await c([], [th('t-1', { status: 'resolved', waiting: 'owner' })]), [0, null, 0, null], 'a resolved thread counts nowhere');
  // a part with nothing to count is left out: the tab with only threads, then with nothing
  const words = (qs, ts) => p.ev(`(() => { const d = document.createElement('div'); d.innerHTML = panelPair(panelCounts(${J(qs)}, ${J(ts)})); return d.textContent.replace(/\\s+/g, ' ').trim(); })()`);
  assert.equal(await words([], [th('t-1')]), '1', 'only t');
  assert.equal(await words([{ id: 'q-1' }], []), '1', 'only q');
  assert.equal(await words([], []), '', 'nothing');
});

test('panel measure: the measure check passes at 1440, 720 and 390 px on each tab and filter, in light and dark', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { F } = seed('panel-measure');
  const { p, url } = await open(t, F, '#overview');
  const o = { view: '#no-such-view', inbox: '#no-such-inbox', ignore: '.term-screen' };
  const settled = `!document.getAnimations().some((a) => a.playState === 'running')`;
  const FIT = `(() => {
    const out = [], body = document.getElementById('th-body').getBoundingClientRect(), head = document.querySelector('#threads .threads-head').getBoundingClientRect();
    for (const [sel, box] of [['#th-tabs .tabbar', head], ['#th-pane .th-filter .seg', body], ['#th-pane .th-term-bar .tabbar.sub', body]]) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.right > box.right + 1 || r.left < box.left - 1) out.push('overflow: ' + sel + ' sticks out of the panel by ' + Math.round(Math.max(r.right - box.right, box.left - r.left)) + 'px');
      if (el.scrollWidth > el.clientWidth + 1) out.push('overflow: ' + sel + ' clips its content by ' + (el.scrollWidth - el.clientWidth) + 'px');
    }
    return out;
  })()`;
  const views = [
    ['inbox', `${PANEL_AT_REST} && ${pressed} === 'inbox'`],
    ['questions', `${PANEL_AT_REST} && ${pressed} === 'questions'`],
    ['threads', `${PANEL_AT_REST} && ${pressed} === 'threads' && !!document.querySelector('#tl-list .th-row')`],
    ['resolved', `${PANEL_AT_REST} && ${pressed} === 'resolved' && !!document.querySelector('#tl-list .th-row')`],
    ['supervisor', `${PANEL_AT_REST} && !!document.querySelector('#th-pane .tabbar.sub [data-tab="supervisor"][aria-selected="true"]') && !!document.querySelector('.term-box[data-term="supervisor"]')`],
    ['shell', `${PANEL_AT_REST} && !!document.querySelector('#th-pane .tabbar.sub [data-tab="shell"][aria-selected="true"]') && !!document.querySelector('.term-box[data-term="shell"]')`],
  ];
  for (const dark of [false, true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [th, ready] of views) {
      for (const size of SIZES) {
        const res = await measureAt(p, `${url}#overview?th=${th}`, { sizes: [size], ready: `${ready} && ${settled}`, ...o });
        // and the panel's bars fit it: measure() leaves out whatever is inside a box that scrolls or clips, and #th-body
        // scrolls, so the tabs, the filter and the sub bar are checked against the panel's body here, and for content
        // their own box clips (the .seg's overflow: hidden)
        const fit = await p.ev(FIT);
        for (const [at, fails] of Object.entries(res)) assert.deepEqual([...fails, ...fit], [], `th=${th}, ${dark ? 'dark' : 'light'}, ${at}: ${[...fails, ...fit].join('; ')}`);
      }
    }
  }
});
