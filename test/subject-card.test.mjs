// Subject cards (kit-717, design question-threads.md "Subject cards", owner decision D7): a thread or a question about
// something shows it as one card at its top (an icon by kind, or for a Shift-click spot the pin's number on the page
// icon, exception E2; the subject's title; one meta line; no type word, chevron or "About"), and the card opens that
// subject's side peek beside the panel; the feed row's subject chip opens the same peek without opening the row.
// Headless Chrome against a real dashboard on a project of its own, built with the kit's commands; skipped where
// Chrome can't be driven.
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { measure } from './lib/measure.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

// A wait on a condition in the page: an evaluation that throws is "not yet"; timed out, it says what it waited for.
const soonIn = (p, ms = 30000) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}; at ${await p.ev('location.href').catch(() => '?')}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

// The project: goal G (rated, so the Inbox's top question names it in its reason), qA a question on G (the top one),
// Tg the owner's thread on G (as a Shift-click on its card makes one), Tp a Shift-click thread on a spot of the Board
// page (a page subject: its view, the spot, the words under it), Ta a thread on the Library's artifact frame-mock.
function fixture(root, env) {
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const own = (args) => dt(args, null);
  const git = (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'pipe' });
  const art = path.join(root, 'docs/devteam/project/artifacts/frame-mock');
  fs.mkdirSync(art, { recursive: true });
  fs.writeFileSync(path.join(art, 'artifact.json'), JSON.stringify({ v: 1, title: 'Frame mock', summary: 'A page to view', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Frame mock</title></head><body><p>the mock</p></body></html>\n');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'fixture']);
  const o = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']);
  const G = dt(['goal', 'add', '--priority', '1', '--title', 'Launch checkout', '--outcome', 'Checkout is live', '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'prod', '--check', 'echo 3', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', 'b', '--from', o]).match(/g-\S+/)[0];
  dt(['goal', 'reading', G, '--run']);
  dt(['goal', 'impact', G, '3', '--rationale', 'Checkout is revenue.']);
  const qA = dt(['ask', '--question', 'Which processor?', '--choices', JSON.stringify([{ label: 'Stripe' }, { label: 'Adyen' }]), '--recommendation', 'Stripe', '--goal', G, '--stake', '3', '--urgency', '3']);
  const Tg = own(['thread', 'new', 'Is it on track?', '--title', 'Launch checkout', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${G}` })]);
  // its title, the words under the spot and its page all differ, so the card shows which it reads
  const Tp = own(['thread', 'new', 'Why are these here?', '--title', 'Why are these here?', '--subject', JSON.stringify({ kind: 'page', view: '#board', at: { x: 0.3, y: 0.1 }, quote: 'The goal cards' })]);
  const Ta = own(['thread', 'new', 'Is the mock right?', '--title', 'Frame mock', '--subject', JSON.stringify({ kind: 'item', ref: 'artifact:frame-mock' })]);
  return { G, qA, Tg, Tp, Ta };
}

async function open(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-subject-card-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'subjcard');
  const fx = fixture(root, env);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 900);
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#goals?th=inbox` });
  const soon = soonIn(p);
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('#tl-list [data-feed="q:${fx.qA}"]')`, 'the page, its threads, the panel and the feed');
  return { p, soon, size, fx };
}

// shown: laid out and not hidden by an ancestor
const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
const frames = (p) => p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
// Where each case's card is: a thread's in its card's head (#tl-c-ctx), a question's at the top of its view (.qv-ctx)
const AT = { thread: '#tl-c-ctx', question: (qid) => `#q-${qid} .qv-ctx` };
// Every subject card under a root, as the owner sees it
const cardsIn = (root) => `(() => { const r = document.querySelector(${JSON.stringify(root)}); if (!r) return null; return [...r.querySelectorAll('.sj-card')].filter(${SEEN}).map((c) => ({
  tag: c.tagName.toLowerCase(), href: c.getAttribute('href'),
  icon: [...(c.querySelector('.sj-ic i')?.classList ?? [])].find((k) => k.startsWith('icon-')) ?? null,
  num: c.querySelector('.sj-ic .sj-n')?.textContent.trim() ?? null,
  title: c.querySelector('.sj-t')?.textContent.trim() ?? null,
  metas: c.querySelectorAll('.sj-m').length, meta: c.querySelector('.sj-m')?.textContent.replace(/\\s+/g, ' ').trim() ?? null,
  text: c.textContent.replace(/\\s+/g, ' ').trim(),
  chevron: !!c.querySelector('details, summary, [class*="chevron"]') || /[›»▸▾⌄>]/.test(c.textContent),
  parent: c.parentElement === r,
  // its own geometry: the card inside its parent, its icon box 32px, its title and meta one line each inside the card
  geo: (() => { const k = c.getBoundingClientRect(), pr = c.parentElement.getBoundingClientRect(), out = [], R = Math.round;
    if (k.left < pr.left - 1 || k.right > pr.right + 1) out.push('the card ' + R(k.left) + '-' + R(k.right) + ' is outside its parent ' + R(pr.left) + '-' + R(pr.right));
    const ic = c.querySelector('.sj-ic')?.getBoundingClientRect();
    if (!ic || Math.abs(ic.width - 32) > 1 || Math.abs(ic.height - 32) > 1) out.push('the icon box is ' + ic?.width + 'x' + ic?.height);
    for (const sel of ['.sj-t', '.sj-m']) { const e = c.querySelector(sel), b = e?.getBoundingClientRect(); if (!b) { out.push('no ' + sel); continue; }
      if (b.right > k.right + 0.5 || b.left < k.left - 0.5) out.push(sel + ' sticks out of the card');
      if (getComputedStyle(e).whiteSpace !== 'nowrap') out.push(sel + ' may wrap'); }
    return out; })(),
})); })()`;
// a thread opened from its feed row, as the owner would: beside its subject (at 900px and below the panel closes, so
// its floating card shows)
async function openThread({ p, soon }, id) {
  await soon(`(${SEEN})(document.querySelector('#tl-list [data-feed="thread:${id}"]'))`, `thread ${id}'s row`);
  await p.ev(`(() => { const r = document.querySelector('#tl-list [data-feed="thread:${id}"]'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  await soon(`TL.open === ${JSON.stringify(id)} && (${SEEN})(document.getElementById('tl-card'))`, `thread ${id}'s card`);
  await frames(p);
}
async function openQuestion({ p, soon }, qid) {
  await p.ev(`(() => { const r = document.querySelector('#tl-list [data-feed="q:${qid}"]'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  await soon(`(${SEEN})(document.getElementById('q-${qid}')) && !(${SEEN})(document.getElementById('tl-list'))`, `${qid}'s view`);
  await frames(p);
}
// back to the feed, nothing open
// (a peek closed first, and its close's history move done, before the head is set: closing goes Back, to the view under it)
async function home({ p, soon }) {
  if (await p.ev('peekIsOpen()')) { await p.ev('closeDrawer(); void 0'); await soon(`document.getElementById('drawer').hidden`, 'the peek closed'); await frames(p); }
  // (a thread opened by a talk/ link closes on its own head's route: closed, then the head set, until both hold)
  await soon(`(TL.open && tlClose(), location.hash !== '#goals?th=inbox' && (location.hash = '#goals?th=inbox'), !TL.open && location.hash === '#goals?th=inbox' && (${SEEN})(document.getElementById('tl-list')) && document.getElementById('drawer').hidden)`, 'the feed, nothing open');
}
// No type word, chevron or "About" on a card (D7; t-20261120-222426746-owner, t-20261120-222436352-owner)
const TYPE_WORD = /\b(Goal|Ticket|Question|Thread|Pinned spot|Spot|Page|Subject)\b/;
function bare(c, what) {
  // each line on its own: the card's text runs the title into the meta with no space between
  for (const line of [c.title, c.meta, c.text]) {
    assert.doesNotMatch(line ?? '', TYPE_WORD, `${what}: no type word`);
    assert.doesNotMatch(line ?? '', /\babout\b/i, `${what}: no "About"`);
  }
  assert.equal(c.chevron, false, `${what}: no chevron`);
}

test('subject card: one card at the top of a goal thread, a Shift-click thread and a question with a goal', { skip: SKIP, timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  await t.test('A1 a thread on a goal: the goal icon, its title, one meta line (where, its state, its horizon)', async () => {
    await home(P);
    await openThread(P, fx.Tg);
    const cs = await p.ev(cardsIn(AT.thread));
    assert.equal(cs?.length, 1, 'one card');
    const [c] = cs;
    assert.equal(c.icon, 'icon-target');
    assert.equal(c.title, 'Launch checkout');
    assert.equal(c.metas, 1, 'one meta line');
    assert.match(c.meta, /^[^·]+ · horizon Mar 31, 2027$/, 'its state and horizon');
    assert.equal(c.href, `#goal/${fx.G}`);
    bare(c, 'the goal thread');
    await home(P);
  });
  await t.test('A2 a Shift-click thread: the pin\'s number on the page icon, the words under the spot, one meta line', async () => {
    await home(P);
    await openThread(P, fx.Tp);
    const n = await p.ev(`String(tPins(TL.threads).find((g) => g.ids.includes(${JSON.stringify(fx.Tp)})).n)`);
    const cs = await p.ev(cardsIn(AT.thread));
    assert.equal(cs?.length, 1, 'one card');
    const [c] = cs;
    assert.equal(c.icon, 'icon-app-window');
    assert.equal(c.num, n, 'the pin\'s number on the icon');
    assert.equal(c.title, 'The goal cards', 'the words under the spot');
    assert.equal(c.metas, 1, 'one meta line');
    // its age as the feed's (thAgo): "now" under a minute
    assert.match(c.meta, new RegExp(`^Board · pin ${n} · Shift-clicked (now|\\d+[mhd] ago)$`));
    assert.equal(c.href, `#talk/${fx.Tp}`, 'to the spot on its page');
    bare(c, 'the Shift-click thread');
    await home(P);
  });
  await t.test('A3 a question with a goal: the goal\'s card at the top of its view', async () => {
    await home(P);
    await openQuestion(P, fx.qA);
    const cs = await p.ev(cardsIn(AT.question(fx.qA)));
    assert.equal(cs?.length, 1, 'one card');
    const [c] = cs;
    assert.equal(c.icon, 'icon-target');
    assert.equal(c.title, 'Launch checkout');
    assert.equal(c.metas, 1, 'one meta line');
    assert.match(c.meta, /^Next best step 1 of 1 · [^·]+ · horizon Mar 31, 2027$/);
    assert.equal(c.parent, true, 'a child of the view\'s context, first');
    bare(c, 'the question');
    await home(P);
  });
  await t.test('A5 the question no longer shows "Next best step" with the goal\'s name', async () => {
    await home(P);
    await openQuestion(P, fx.qA);
    const ctx = await p.ev(`[...document.querySelectorAll('#q-${fx.qA} .qv-ctx > :not(.sj-card)')].map((e) => e.textContent).join(' ').replace(/\\s+/g, ' ')`);
    assert.doesNotMatch(ctx, /Next best step[\s\S]*Launch checkout/, 'no "Next best step" line naming the goal outside the card');
    await home(P);
  });
});

test('subject card peek: a card opens its subject\'s side peek beside the panel (a page spot: its thread beside the spot); the feed chip opens it without the row', { skip: SKIP, timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  // the peek open and at rest, its kind and id, and its right edge against the panel's left
  const peekAt = async (kind, id, what) => {
    await soon(`peekIsOpen() && DRAWER.kind === ${JSON.stringify(kind)} && DRAWER.id === ${JSON.stringify(id)} && (() => { const d = document.getElementById('drawer'); return getComputedStyle(d).transform === 'none' && !d.getAnimations().some((a) => a.transitionProperty === 'transform'); })()`, `${what}: the ${kind} peek, at rest`);
    const r = await p.ev(`(() => { const d = document.getElementById('drawer').getBoundingClientRect(), th = document.getElementById('threads').getBoundingClientRect(); return { right: d.right, left: th.left, open: document.body.classList.contains('threads-open') }; })()`);
    assert.equal(r.open, true, `${what}: the panel stays open`);
    assert.ok(Math.abs(r.right - r.left) <= 1, `${what}: the peek's right edge ${r.right} meets the panel's left ${r.left}`);
  };
  // the card there, then a real press on it
  const press = async (root, what) => { await soon(`(${SEEN})(document.querySelector('${root} .sj-card'))`, `${what}: its card`); await p.click(`${root} .sj-card`); };
  await t.test('A6 the goal thread\'s card opens the goal\'s peek', async () => {
    await home(P);
    await openThread(P, fx.Tg);
    await press(AT.thread, 'the goal thread');
    await peekAt('goal', fx.G, 'the goal thread');
    await home(P);
  });
  await t.test('A6 an artifact thread\'s card opens its Library peek', async () => {
    await home(P);
    await openThread(P, fx.Ta);
    await press(AT.thread, 'the artifact thread');
    await peekAt('lib', 'artifact:frame-mock', 'the artifact thread');
    // (showDrawer moves the peek's h2 to its bar)
    assert.match(await p.ev(`document.getElementById('drawer-bar-title').textContent`), /Library item[\s\S]*Frame mock/, 'the Library item\'s peek, by its type and title');
    assert.match(await p.ev(`document.getElementById('drawer-body').textContent`), /frame-mock/, 'its body names the item');
    await home(P);
  });
  await t.test('A6b the Shift-click thread\'s card opens the thread beside its spot, no peek', async () => {
    await home(P);
    await openThread(P, fx.Tp);
    await press(AT.thread, 'the Shift-click thread');
    // (#talk/ keeps its hash; the head it stands for is the entry's page, tlRoute's replaceState)
    await soon(`PAGE_NOW === 'board' && TL.open === ${JSON.stringify(fx.Tp)} && new URLSearchParams(String(history.state?.page ?? '').split('?')[1] ?? '').get('t') === ${JSON.stringify(fx.Tp)}`, 'the spot\'s page, the thread open on it');
    await soon(`(${SEEN})(document.querySelector('#tl-pins [data-tl-pin="${fx.Tp}"]'))`, 'its pin on the page');
    assert.equal(await p.ev(`document.getElementById('drawer').hidden`), true, 'no peek');
    await home(P);
  });
  await t.test('A6 the question\'s card opens its goal\'s peek', async () => {
    await home(P);
    await openQuestion(P, fx.qA);
    await press(AT.question(fx.qA), 'the question');
    await peekAt('goal', fx.G, 'the question');
    await home(P);
  });
  await t.test('A6c each other kind\'s card links to its peek: a preview, an artifact spot, a preview spot (no fixture page needed)', async () => {
    await home(P);
    const href = (s, t = null) => p.ev(`sjOf(${JSON.stringify(s)}, ${t ? `TL.threads.find((x) => x.id === ${JSON.stringify(t)})` : 'null'})?.href ?? null`);
    assert.equal(await href({ kind: 'item', ref: 'preview:cool-tiger' }), '#lib/preview%3Acool-tiger', 'a preview item: its Library peek');
    assert.equal(await href({ kind: 'artifact', slug: 'frame-mock', at: 'main', path: 'index.html', point: { x: 1, y: 1 } }, fx.Ta), '#lib/artifact%3Aframe-mock', 'an artifact spot: its Library peek');
    assert.equal(await href({ kind: 'preview', name: 'cool-tiger', route: '/', point: { x: 1, y: 1 } }, fx.Ta), '#lib/preview%3Acool-tiger', 'a preview spot: its Library peek');
  });
  await t.test('A7 the feed row\'s chip opens the same peek, and the row stays shut', async () => {
    await home(P);
    // a page spot's row has no peek to open: its chip is only words
    await soon(`!!document.querySelector('#tl-list [data-feed="thread:${fx.Tp}"] .sj-chip')`, 'the spot\'s row');
    assert.equal(await p.ev(`!!document.querySelector('#tl-list [data-feed="thread:${fx.Tp}"] [data-sj-peek]')`), false, 'the page spot\'s chip opens nothing');
    for (const [key, kind, pid] of [[`thread:${fx.Tg}`, 'goal', fx.G], [`thread:${fx.Ta}`, 'lib', 'artifact:frame-mock'], [`q:${fx.qA}`, 'goal', fx.G]]) {
      const id = key;
      const chip = `#tl-list [data-feed="${key}"] .sj-chip[data-sj-peek]`;
      await soon(`(${SEEN})(document.querySelector('${chip}'))`, `${id}'s chip`);
      await p.ev(`document.querySelector('${chip}').scrollIntoView({ block: 'center' }); void 0`);
      await p.click(chip);
      await peekAt(kind, pid, `${id}'s chip`);
      assert.equal(await p.ev('TL.open'), null, `${id}'s row not opened`);
      assert.equal(await p.ev('FEED.open'), null, `${id}'s card not opened`);
      assert.equal(await p.ev(`(${SEEN})(document.getElementById('tl-list'))`), true, 'the feed still shows');
      await home(P);
    }
  });
});

test('subject card measure: the measure check at three sizes, light and dark, with each card shown', { skip: SKIP, timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  const fails = [];
  for (const dark of [false, true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
      await P.size(w, h);
      for (const [name, show, root] of [['goal thread', () => openThread(P, fx.Tg), AT.thread], ['Shift-click thread', () => openThread(P, fx.Tp), AT.thread], ['question', () => openQuestion(P, fx.qA), AT.question(fx.qA)]]) {
        await show();
        const cs = await p.ev(cardsIn(root));
        assert.equal(cs?.length, 1, `A9 ${name}'s card shown at ${w}x${h}`);
        for (const g of cs[0].geo) fails.push(`${dark ? 'dark' : 'light'} ${w}x${h} ${name}: card: ${g}`);
        for (const f of await measure(p, { view: '#no-such-view', inbox: '#no-such-inbox' })) fails.push(`${dark ? 'dark' : 'light'} ${w}x${h} ${name}: ${f}`);
        await home(P);
      }
    }
  }
  assert.deepEqual(fails, [], 'A9 the measure check passes');
});
