// kit-797 (QT-S7; dev-710's W1): a reply handed over a paragraph at a time. The replier hands
// over each paragraph but the last with `thread reply <t> --part <n> "<words>"`, then writes the turn
// with `thread reply <t> --after-parts "<last words>"`. The parts sit on the thread's working record
// (run/thread-working.json, markThreadWorking), never as a log line; /api/threads serves them
// (threadWorking). kit-718 adds the page's cases (qt-stream).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST } from './lib/dashboard-page.mjs';
import { measureAt, SIZES } from './lib/measure.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MEASURE = path.join(here, 'fixtures', 'responder-e2e', 'measure.sh');
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RESPONDER = { DEVTEAM_ROLE: 'responder' };
const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-9' };
const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'checkout' };
const DASH = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_CHANNEL: 'dashboard' };
const CAP = '/c/1700000000000.abcdefghijklmnop.abcdefghijklmnopqrstuv';
const ago = (ms) => new Date(Date.now() - ms).toISOString();

// the fixture, its record file and its served copy, and the helpers every case below uses
async function streaming(name) {
  const F = threadsFixture(name);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const file = path.join(F.old, 'docs/devteam/run/thread-working.json');
  const rec = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  // written whole, then renamed in (as the kit's writeJsonAtomic): the dashboard never reads it half-written (kit-1271)
  const setRec = (T, f) => { const m = rec(); m[T] = f(m[T]); fs.writeFileSync(`${file}.tmp`, JSON.stringify(m)); fs.renameSync(`${file}.tmp`, file); };
  const served = async (T) => (await (await fetch(`http://127.0.0.1:${port}/api/threads`)).json()).working?.[T];
  const thread = (title) => {
    const T = F.owner(['thread', 'new', `First words on ${title}`, '--title', title]).split('\n')[0];
    return { T, U: JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id };
  };
  const turns = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns;
  // every line of the live log, of any type
  const logLines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).reduce((n, f) => n + fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).length, 0);
  const part = (T, n, words, role = SUP) => F.owner(['thread', 'reply', T, '--part', String(n), words], role);
  const refused = (T, n, words, role = SUP) => F.fails(['thread', 'reply', T, '--part', String(n), words], role);
  const after = (T, words, role = SUP) => F.owner(['thread', 'reply', T, '--after-parts', ...(words === undefined ? [] : [words])], role);
  return { F, dash, port, file, rec, setRec, served, thread, turns, logLines, part, refused, after, done: async () => { await dash.stop(); F.done(); } };
}

test('reply streams: the parts on the working record, then one turn', async (t) => {
  const S = await streaming('streams');
  t.after(() => S.done());

  await t.test('S1 each part is served on the thread\'s working record and is never a log line', async () => {
    const { T } = S.thread('Streams');
    const before = S.turns(T).length;
    const lines = S.logLines();
    S.part(T, 1, 'p1');
    let w = await S.served(T);
    assert.equal(w?.partial, 'p1', `part 1 served: ${JSON.stringify(w)}`);
    assert.equal(w.parts, 1);
    S.part(T, 2, 'p2');
    w = await S.served(T);
    assert.equal(w?.partial, 'p1\n\np2', `part 2 served after part 1: ${JSON.stringify(w)}`);
    assert.equal(w.parts, 2);
    assert.equal(w.stage, 'responding');
    assert.equal(S.turns(T).length, before, 'no part is a turn line');
    assert.equal(S.logLines(), lines, 'no part writes a log line of any type');
  });

  await t.test('S2 --after-parts writes one turn, the parts and the last words joined, and clears the record', async () => {
    const { T } = S.thread('Streams whole');
    S.part(T, 1, 'p1');
    S.part(T, 2, 'p2');
    const before = S.turns(T).length;
    const said = S.after(T, 'last');
    const ts = S.turns(T);
    assert.equal(ts.length, before + 1, 'exactly one turn line');
    assert.equal(ts.at(-1).text, 'p1\n\np2\n\nlast', 'the parts and the last words, joined');
    assert.equal(said.split('\n')[0], ts.at(-1).id, 'it prints the turn\'s id first');
    assert.equal(await S.served(T), undefined, 'the record is gone with the turn');
    assert.equal(S.rec()[T], undefined, 'and gone from the file');
  });
});

test('reply streams checks: who, order, size, the writer, and when parts stop', async (t) => {
  const S = await streaming('streams-checks');
  t.after(() => S.done());

  await t.test('C1 a part past TURN_MAX or TURN_ENCODED_MAX is refused and the partial is unchanged', () => {
    const { T } = S.thread('Caps');
    S.part(T, 1, 'a'.repeat(1500));
    assert.match(S.refused(T, 2, 'b'.repeat(600)), /at most 2000 bytes/, 'a part past TURN_MAX is refused');
    assert.equal(S.rec()[T]?.partial, 'a'.repeat(1500), 'the partial is as it was');
    const { T: T2 } = S.thread('Encoded cap');
    S.part(T2, 1, 'x');
    assert.match(S.refused(T2, 2, '"'.repeat(1899)), /too many quotation marks/, 'a part past TURN_ENCODED_MAX is refused');
    assert.equal(S.rec()[T2]?.partial, 'x', 'the partial is as it was');
  });

  await t.test('C2 a box capability in a part is cut in the served partial', async () => {
    const { T } = S.thread('Capability');
    S.part(T, 1, `see ${CAP} here`);
    const w = await S.served(T);
    assert.equal(w?.partial, 'see [link removed] here', `the capability is cut in the served partial: ${w?.partial}`);
    assert.equal(S.rec()[T]?.partial, `see ${CAP} here`, 'the file keeps the words as given');
  });

  await t.test('C4 a part from a worker, a planner, the owner\'s terminal or the dashboard is refused, and so is one on a resolved thread', () => {
    const { T } = S.thread('Who');
    for (const [who, role] of [['a worker', WORKER], ['a planner', PLANNER], ["the owner's terminal", {}], ['the dashboard', DASH]]) {
      assert.match(S.refused(T, 1, 'p1', role), /agent session|the supervisor does this|DEVTEAM_ROLE/, `${who} is refused`);
      assert.equal(S.rec()[T]?.partial, undefined, `${who} wrote nothing`);
    }
    S.F.owner(['thread', 'resolve', T]);
    assert.match(S.refused(T, 1, 'p1'), /resolved/, 'a resolved thread is refused');
  });

  await t.test('C4c n is a whole number 1 to 999, and the owner\'s say takes neither flag', () => {
    const { T } = S.thread('Range');
    for (const n of ['0', '1000', '1.5']) assert.match(S.refused(T, n, 'p'), /at most 999/, `--part ${n} is refused`);
    assert.equal(S.rec()[T]?.partial, undefined, 'nothing taken');
    assert.match(S.F.fails(['thread', 'say', T, '--part', '1', 'x']), /go with a reply/, 'thread say --part is refused');
    assert.match(S.F.fails(['thread', 'say', T, '--after-parts', 'x']), /go with a reply/, 'thread say --after-parts is refused');
  });

  await t.test('C5 --after-parts with no partial of its own is refused and writes no turn', () => {
    const { T } = S.thread('No parts');
    const before = S.turns(T).length;
    assert.match(S.F.fails(['thread', 'reply', T, '--after-parts', 'last'], SUP), /no parts of yours/);
    assert.equal(S.turns(T).length, before, 'no turn written');
  });

  await t.test('C4b words after n and after the thread id are refused, never joined', () => {
    const { T } = S.thread('Words twice');
    assert.match(S.F.fails(['thread', 'reply', T, 'a', '--part', '1', 'b'], SUP), /the words once/);
    assert.equal(S.rec()[T]?.partial, undefined, 'nothing taken');
  });

  await t.test('C5b --after-parts refused by a reply guard keeps the partial, and a corrected rerun writes it', () => {
    const { T } = S.thread('Guarded');
    S.F.sup(['thread', 'reply', T, 'first']);
    S.part(T, 1, 'more');
    assert.match(S.F.fails(['thread', 'reply', T, '--after-parts', 'x'], SUP), /nothing in .* is waiting on you/);
    assert.equal(S.rec()[T]?.partial, 'more', 'the partial stays');
    S.F.sup(['thread', 'reply', T, '--after-parts', 'x', '--off-subject', 'a follow-on to my reply']);
    assert.equal(S.turns(T).at(-1).text, 'more\n\nx');
  });

  await t.test('C6 order: a gap is refused, a repeat with the same words is a no-op, with other words refused', () => {
    const { T } = S.thread('Order');
    S.part(T, 1, 'p1');
    assert.match(S.refused(T, 3, 'p3'), /part 3: expected 2/);
    S.part(T, 2, 'p2');
    assert.match(S.part(T, 2, 'p2'), /already taken/, 'the same part again is a no-op');
    assert.match(S.refused(T, 2, 'other'), /part 2/, 'part 2 with other words is refused');
    assert.equal(S.rec()[T]?.partial, 'p1\n\np2');
    S.after(T, 'end');
    assert.equal(S.turns(T).at(-1).text, 'p1\n\np2\n\nend', 'each part once, in order of n');
  });

  await t.test('C7 the writer: with the supervisor\'s partial live, the responder\'s part is refused', () => {
    const { T } = S.thread('Writer');
    S.part(T, 1, 'p1');
    assert.match(S.refused(T, 1, 'mine', RESPONDER), /supervisor is replying in this thread/);
    assert.equal(S.rec()[T]?.partial, 'p1');
  });

  await t.test('C8 a dead or stale holder\'s partial is never inherited', () => {
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    for (const [why, change] of [['a dead pid', (e) => ({ ...e, pid: dead })], ['a beat 11 minutes old', (e) => ({ ...e, beat: ago(11 * 60000) })]]) {
      const { T } = S.thread(`Dead ${why}`);
      S.part(T, 1, 'old words');
      S.setRec(T, change);
      let took = '';
      try { S.part(T, 1, 'fresh'); } catch (e) { took = e.message; }
      assert.equal(S.rec()[T]?.partial, 'fresh', `a fresh partial after ${why}: ${took || S.rec()[T]?.partial}`);
      S.after(T, 'end');
      assert.equal(S.turns(T).at(-1).text, 'fresh\n\nend', `none of the old words after ${why}`);
    }
  });

  await t.test('C9 a new owner turn starts a fresh partial', () => {
    const { T } = S.thread('New owner turn');
    S.part(T, 1, 'p1');
    S.part(T, 2, 'p2');
    S.F.owner(['thread', 'say', T, 'one more thing']);
    assert.match(S.refused(T, 3, 'p3'), /expected 1/);
    S.part(T, 1, 'again');
    assert.equal(S.rec()[T]?.partial, 'again');
  });

  await t.test('C10 thread working and thread show mid-stream keep the partial', () => {
    const { T } = S.thread('Keeps');
    S.part(T, 1, 'p1');
    S.F.sup(['thread', 'working', T]);
    assert.equal(S.rec()[T]?.partial, 'p1', 'working keeps the partial');
    S.F.sup(['thread', 'show', T]);
    assert.equal(S.rec()[T]?.partial, 'p1', 'show keeps the partial');
    assert.equal(S.rec()[T].parts, 1);
    S.after(T);
    assert.equal(S.turns(T).at(-1).text, 'p1', '--after-parts with no last words writes the parts alone');
  });

  await t.test('C13 a partial left 10 minutes, or whose pid is gone, is dropped and deleted from the file', async () => {
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    // each read right after its record went stale, so the read that finds it is the one served
    for (const [why, change] of [['stale', (e) => ({ ...e, beat: ago(11 * 60000) })], ['dead', (e) => ({ ...e, pid: dead })]]) {
      const { T } = S.thread(`Dropped ${why}`);
      S.part(T, 1, `old words ${why}`);
      S.setRec(T, change);
      const w = await S.served(T);
      assert.equal(w?.partial, undefined, `${why}: no partial served`);
      assert.equal(w?.stage, 'unfinished', `${why}: the mark is served: ${JSON.stringify(w)}`);
      assert.equal(S.rec()[T]?.partial, undefined, `the ${why} partial is deleted from the file: ${S.rec()[T]?.partial}`);
      assert.equal(S.rec()[T]?.stage, 'unfinished', `${why}: the file keeps the mark: ${JSON.stringify(S.rec()[T])}`);
      assert.equal(S.rec()[T].pid, null, `${why}: the mark names no holder`);
      assert.equal((await S.served(T))?.stage, 'unfinished', `${why}: a later read still serves the mark`);
    }
    const { T } = S.thread('Dropped a day ago');
    S.part(T, 1, 'old words');
    S.setRec(T, (e) => ({ by: e.by, stage: 'unfinished', turn: e.turn, at: e.at, beat: ago(25 * 3600000), pid: null }));
    assert.equal(await S.served(T), undefined, 'a mark over a day old is not served');
  });
});

test('reply streams measure: the goal\'s measure reads the same with and without streaming', async (t) => {
  // Twin fixtures, each given an owner turn 20 s old at the same moment: one is replied to in parts,
  // the other not yet. The parts come inside the measure's 30 s and every read after it, so a part
  // written as a turn would be a first reply under 30 s, and the streamed twin would read 0, not 1.
  const OLD = 20000;
  const a = await streaming('streams-measure');
  const b = await streaming('streams-measure-twin');
  t.after(async () => { await a.done(); await b.done(); });
  const owe = (S) => {
    const T = S.F.hand('owner', { type: 'thread', title: 'Old turn' }, OLD);
    S.F.hand('owner', { type: 'turn', thread: T, text: 'still waiting' }, OLD);
    return T;
  };
  const measure = (S) => {
    const r = spawnSync('sh', [MEASURE], { cwd: S.F.old, env: S.F.env({}), encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim().split('\n').at(-1);
  };
  const at = Date.now() - OLD;
  const Ta = owe(a);
  const Tb = owe(b);
  a.part(Ta, 1, 'p1');
  a.part(Ta, 2, 'p2');
  const took = Date.now() - at;
  await new Promise((r) => setTimeout(r, Math.max(0, 31000 - (Date.now() - at))));
  // the mid-stream read tells a part from a turn only while the parts came inside 30 s
  if (took < 29000) assert.equal(measure(a), measure(b), 'mid-stream reads as no reply: no part is a turn');
  else t.diagnostic(`the parts took ${took} ms on this machine; the mid-stream read can't tell, and is skipped`);
  assert.equal(measure(b), '1', 'the owner turn, 31 s old with no reply, counts');
  a.after(Ta, 'end');
  b.F.sup(['thread', 'reply', Tb, 'p1\n\np2\n\nend']);
  assert.equal(measure(a), measure(b), 'after the turn, the same as a plain reply');
});

test('reply streams help: the usage and help name --part and --after-parts', () => {
  const F = threadsFixture('streams-help');
  try {
    const help = F.owner(['help']);
    assert.equal(/thread reply <t-id> --part <n>/.test(help) && /--after-parts/.test(help), true, 'help names --part and --after-parts');
    const usage = F.fails(['thread']);
    assert.equal(/--part <n>/.test(usage) && /--after-parts/.test(usage), true, 'the usage line names them');
  } finally { F.done(); }
});

// kit-718: the supervisor is told to hand a long reply over in parts
test('reply streams doc: supervisor.md\'s Reply first bullet names --part and --after-parts', () => {
  const md = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'process', 'supervisor.md'), 'utf8');
  const line = md.split('\n').find((l) => l.startsWith('- **Reply first.**')) ?? '';
  assert.equal(/thread reply <t-id> --part <n>/.test(line) && /--after-parts/.test(line), true, "supervisor.md's Reply first bullet");
});

// kit-718 (QT-S7): the open thread draws a reply's parts after the typing dot (qt-stream's tlTyping), headless Chrome
// over a real dashboard. One fixture, one dashboard and one Chrome per test; each thread is opened at #talk/<t>.
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-streaming.test.mjs (on Node 18 the page tests skip)
const J = JSON.stringify;
const PARTIAL = `document.querySelector('#tl-c-turns [data-tl-partial]')`;
const PARAS = `[...(${PARTIAL}?.firstElementChild?.querySelectorAll('p') ?? [])].map((x) => x.textContent)`;
const WORDS = `(${PARTIAL}?.firstElementChild?.textContent ?? null)`;
const DOT = `document.querySelector('#tl-c-turns .tl-typing')`;
const META = `((m) => { if (!m) return null; const c = m.cloneNode(true); c.querySelectorAll('[data-copy-link]').forEach((b) => b.remove()); return c.textContent.trim(); })(${PARTIAL}?.querySelector(':scope > .meta'))`;
const UNFIN = `(document.querySelector('#tl-c-turns [data-tl-unfinished]')?.textContent.trim() ?? null)`;
const STATE = `document.getElementById('tl-c-state')?.textContent ?? null`;

async function streamPage(t, name) {
  const later = cleanup(t);
  const S = await streaming(name);
  later(() => S.done());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
  const soon = soonIn(p);
  const opened = (T) => soon(`typeof TL !== 'undefined' && TL.have > 0 && !document.getElementById('tl-card').hidden && document.getElementById('tl-card').dataset.key === ${J(T)} && !!document.querySelector('#tl-c-turns .tl-turn.owner')`, `${T} open`);
  const go = async (T) => { await p.send('Page.navigate', { url: `http://127.0.0.1:${S.port}/#talk/${T}` }); await opened(T); };
  // n reads of /api/threads after now, so "stays" means the page has read the file again
  const reads = async (n) => { const s0 = await p.ev('TL.seq'); await soon(`TL.have >= ${s0 + n}`, `${n} more reads`); };
  // a record by hand: the replier alive (pid null), its beat fresh
  const live = (U, o) => ({ by: 'supervisor', stage: 'responding', turn: U, at: ago(70000), beat: new Date().toISOString(), pid: null, ...o });
  return { S, p, soon, go, reads, live, port: S.port };
}

test('reply streams page: the dot, then part 1, then parts 1 and 2, with no reload; the whole turn replaces them', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 200000 }, async (t) => {
  const { S, p, soon, go, reads } = await streamPage(t, 'streams-page');
  const { T, U } = S.thread('Streams page');
  await go(T);
  S.F.sup(['thread', 'show', T]);
  S.F.sup(['thread', 'working', T]);
  await soon(`!!${DOT} && !${PARTIAL}`, 'the typing dot alone first');
  await p.ev('void (window.__k718 = 1)');

  await t.test('P1 part 1 is drawn with no reload, and again after a reload', async () => {
    S.part(T, 1, 'p1');
    await soon(`${J(J(['p1']))} === JSON.stringify(${PARAS})`, 'part 1 drawn');
    assert.equal(await p.ev('window.__k718'), 1, 'part 1 drawn with no reload');
    await go(T);
    await soon(`${J(J(['p1']))} === JSON.stringify(${PARAS})`, 'part 1 drawn after a reload');
  });

  await t.test('P2 parts 1 and 2, then the dot; the chat is redrawn for the new part', async () => {
    await p.ev(`void (window.__k718 = 1, window.__redraws = 0, new MutationObserver((m) => { window.__redraws += m.length; }).observe(document.getElementById('tl-c-turns'), { childList: true }))`);
    S.part(T, 2, 'p2');
    await soon(`${J(J(['p1', 'p2']))} === JSON.stringify(${PARAS})`, 'parts 1 and 2, then the dot');
    assert.equal(await p.ev('window.__k718'), 1, 'with no reload');
    assert.ok(await p.ev('window.__redraws') > 0, 'a new part redraws the chat');
    assert.equal(await p.ev(`(() => { const b = ${PARTIAL}, d = ${DOT}; return !!b && !!d && !!(b.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING) && document.getElementById('tl-c-turns').lastElementChild === d; })()`), true, 'parts 1 and 2, then the dot: the dot comes after the bubble, last');
    assert.equal(await p.ev(META), 'Supervisor · writing', 'its meta line says it is writing');
  });

  await t.test('P3 the turn replaces the parts, with its meta line; a record left after it draws nothing', async () => {
    const was = S.rec()[T];
    S.after(T, 'last');
    await soon(`!${PARTIAL} && !${DOT} && [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop()?.querySelectorAll('.tl-text p').length === 3`, 'the turn replaces the parts');
    const [paras, meta] = await p.ev(`(() => { const u = [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop(); return [[...u.querySelectorAll('.tl-text p')].map((x) => x.textContent), ((m) => { const c = m.cloneNode(true); c.querySelectorAll('[data-copy-link]').forEach((b) => b.remove()); return c.textContent.trim(); })(u.querySelector(':scope > .meta'))]; })()`);
    assert.deepEqual(paras, ['p1', 'p2', 'last'], 'the turn replaces the parts: its words');
    // "just now": the turn came on presence's changed, so it is marked as arrived (kit-638)
    assert.match(meta, /^Supervisor · (just now|now|\d+m)$/, 'the turn replaces the parts: its meta line');
    // a late clear: the record still in the file after the turn
    S.setRec(T, () => ({ ...was, beat: new Date().toISOString(), pid: null }));
    await reads(3);
    assert.equal(await p.ev(`!!${PARTIAL}`), false, 'the turn replaces the parts: a record left after the turn draws nothing');
  });
});

test('reply streams page checks: markup as text, the dot alone, stopped writing, a reply started and not finished, the layout', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { S, p, soon, go, reads, live, port } = await streamPage(t, 'streams-page-checks');

  await t.test('P4 markup in a part shows as text', async () => {
    const { T } = S.thread('Markup');
    await go(T);
    S.part(T, 1, '<b>x</b>');
    await soon(`${WORDS} === ${J('<b>x</b>')}`, 'markup shows as text');
    assert.equal(await p.ev(`!!${PARTIAL}.querySelector('b')`), false, 'markup shows as text: no element made');
  });

  await t.test('P5 a reply with no parts shows the dot alone until the turn', async () => {
    const { T } = S.thread('No parts');
    await go(T);
    await p.ev(`void (window.__sawPartial = false, window.__sawDot = false, new MutationObserver(() => { if (${PARTIAL}) window.__sawPartial = true; if (${DOT}) window.__sawDot = true; }).observe(document.getElementById('tl-c-turns'), { childList: true, subtree: true }))`);
    S.F.sup(['thread', 'show', T]);
    S.F.sup(['thread', 'working', T]);
    await soon(`!!${DOT}`, 'no parts, no bubble: the dot');
    await reads(2);
    S.F.sup(['thread', 'reply', T, 'plain']);
    await soon(`!${DOT} && [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop()?.textContent.includes('plain')`, 'no parts, no bubble: the turn');
    assert.deepEqual(await p.ev('[window.__sawDot, window.__sawPartial]'), [true, false], 'no parts, no bubble');
  });

  await t.test('P6 no new part for 60 s: the words, no dot, "stopped writing", and the state line as with no record', async () => {
    const { T, U } = S.thread('Stopped');
    await go(T);
    await reads(2);
    const baseline = await p.ev(STATE);
    assert.ok(baseline && !/ is responding…$/.test(baseline), `a baseline with no record: ${baseline}`);
    S.setRec(T, () => live(U, { partial: 's1', parts: 1, part_at: ago(61000) }));
    await soon(`${J(J(['s1']))} === JSON.stringify(${PARAS})`, 'stopped writing: its words');
    assert.match(await p.ev(META), /^Supervisor · stopped writing (now|\d+m)$/, 'stopped writing');
    assert.equal(await p.ev(`!!${DOT}`), false, 'stopped writing: no dot');
    assert.equal(await p.ev(`!!document.getElementById('tl-c-state')`), true, 'the state line is drawn');
    assert.equal(await p.ev(STATE), baseline, 'stopped writing: the state line reads as with no record');
  });

  await t.test('an age tick alone does not redraw the chat', async () => {
    const { T, U } = S.thread('Age tick');
    await go(T);
    // part_at 100 s old: drawn stopped at some age, then the age turns within the next minute (a bound, no window)
    S.setRec(T, () => live(U, { partial: 'tick', parts: 1, part_at: ago(100000) }));
    await soon(`/^Supervisor · stopped writing \\d+m$/.test(${META})`, 'stopped, with its age');
    const age0 = await p.ev(META);
    await p.ev(`void (window.__redraws = 0, new MutationObserver((m) => { window.__redraws += m.length; }).observe(document.getElementById('tl-c-turns'), { childList: true }))`);
    await soonIn(p, 90000)(`/^Supervisor · stopped writing \\d+m$/.test(${META}) && ${META} !== ${J(age0)}`, 'its age turns');
    await reads(2);
    assert.equal(await p.ev('window.__redraws'), 0, 'an age tick alone does not redraw the chat');
  });

  await t.test('P7 an unfinished mark for the newest owner turn says so, gone once a reply follows', async () => {
    const { T, U } = S.thread('Unfinished');
    await go(T);
    const mark = { by: 'supervisor', stage: 'unfinished', turn: U, at: ago(5000), beat: new Date().toISOString(), pid: null };
    S.setRec(T, () => mark);
    await soon(`${UNFIN} === 'A reply was started and not finished.'`, 'started and not finished');
    assert.equal(await p.ev(`!!${DOT} || !!${PARTIAL}`), false, 'started and not finished: no dot, no words');
    S.F.sup(['thread', 'reply', T, 'after all']);
    await soon(`${UNFIN} === null && [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop()?.textContent.includes('after all')`, 'started and not finished: gone once a reply follows');
    S.setRec(T, () => ({ ...mark, beat: new Date().toISOString() }));
    await reads(3);
    assert.equal(await p.ev(UNFIN), null, 'started and not finished: a mark left after the reply draws nothing');
  });

  await t.test('the Inbox feed row says replying only while the dot shows', async () => {
    const { T, U } = S.thread('Feed row');
    await go(T);
    const row = `feedThread(TL.threads.find((x) => x.id === ${J(T)}), new Map()).html.includes('Supervisor is replying…')`;
    for (const [what, r, says, ready] of [
      ['streaming', () => live(U, { partial: 'f1', parts: 1, part_at: new Date().toISOString() }), true, `!!${PARTIAL} && !!${DOT}`],
      ['stopped', () => live(U, { partial: 'f1', parts: 1, part_at: ago(61000) }), false, `!!${PARTIAL} && !${DOT}`],
      ['unfinished', () => ({ by: 'supervisor', stage: 'unfinished', turn: U, at: ago(5000), beat: new Date().toISOString(), pid: null }), false, `${UNFIN} !== null`],
      // final-1 F1: the row never reads the replier's words for the dot
      ['stopped, its words naming tl-typing', () => live(U, { partial: 'the tl-typing class', parts: 1, part_at: ago(61000) }), false, `${WORDS} === 'the tl-typing class' && !${DOT}`],
    ]) {
      S.setRec(T, r);
      await soon(ready, `the feed row: ${what} drawn`);
      assert.equal(await p.ev(row), says, `the feed row: ${what} ${says ? 'says' : "doesn't say"} replying`);
    }
  });

  await t.test('the draft and focus are kept while parts arrive', async () => {
    const { T } = S.thread('Draft kept');
    await go(T);
    await p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.focus(); f.value = 'draft'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    S.part(T, 1, 'd1');
    await soon(`${J(J(['d1']))} === JSON.stringify(${PARAS})`, 'a part drawn while typing');
    assert.deepEqual(await p.ev(`[document.getElementById('tl-c-text').value, document.activeElement?.id]`), ['draft', 'tl-c-text'], 'the draft and focus are kept');
  });

  await t.test('a responder\'s part reads Responder · writing', async () => {
    const { T } = S.thread('Responder parts');
    await go(T);
    S.part(T, 1, 'r1', RESPONDER);
    await soon(`${J(J(['r1']))} === JSON.stringify(${PARAS})`, "the responder's part drawn");
    assert.equal(await p.ev(META), 'Responder · writing', 'Responder · writing');
  });

  await t.test('P8 the layout holds at 1440, 720 and 390 px, light and dark, streaming and stopped', async () => {
    const { T, U } = S.thread('Layout');
    const word = 'a'.repeat(300);
    const o = { view: '#no-such-view', inbox: '#no-such-inbox', ignore: '.term-screen' };
    // measure() leaves out what the scrolling .tl-turns holds: the bubble's own check
    const FIT = `(() => { const b = ${PARTIAL}, c = document.getElementById('tl-c-turns'); if (!b) return ['no bubble']; const r = b.getBoundingClientRect(), q = c.getBoundingClientRect(), x = b.firstElementChild, out = []; if (x.scrollWidth > x.clientWidth || b.scrollWidth > b.clientWidth) out.push('overflow: the bubble\\'s words are wider than it by ' + (x.scrollWidth - x.clientWidth) + 'px'); if (r.left < q.left - 1 || r.right > q.right + 1) out.push('overflow: the bubble sticks out of the chat'); return out; })()`;
    const settled = `!document.getAnimations().some((a) => a.playState === 'running' && !a.effect?.target?.closest?.('.tl-typing'))`;
    for (const dark of [false, true]) {
      await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
      for (const stopped of [false, true]) {
        for (const size of SIZES) {
          S.setRec(T, () => live(U, { partial: word, parts: 1, part_at: stopped ? ago(61000) : new Date().toISOString() }));
          // a read the page began before this write may land after it: ready waits for one begun after (kit-1271)
          const s0 = await p.ev("typeof TL === 'undefined' ? 0 : TL.seq");
          const ready = `typeof TL !== 'undefined' && TL.open === ${J(T)} && TL.have > ${s0} && !!${PARTIAL} && ${stopped ? `!${DOT}` : `!!${DOT}`} && ${settled}`;
          const res = await measureAt(p, `http://127.0.0.1:${port}/#talk/${T}`, { sizes: [size], ready, ...o });
          const fit = await p.ev(FIT);
          for (const [at, fails] of Object.entries(res)) assert.deepEqual([...fails, ...fit], [], `the layout holds: ${stopped ? 'stopped' : 'streaming'}, ${dark ? 'dark' : 'light'}, ${at}: ${[...fails, ...fit].join('; ')}`);
        }
      }
    }
  });
});
