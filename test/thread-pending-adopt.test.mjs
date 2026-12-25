// A new thread's first Send whose command answers late (its thread's session starting, the project's setup running):
// the server writes the thread early, so a read of /api/threads shows it while the Send is still on its way. The
// owner's turn there carries the page's own Send id (client), and the page takes the server's id at once: one row,
// no "Sending…", the card on the thread's id, no "Still sending" note; the command's answer then changes nothing.
// A thread whose owner's turn carries another Send's id is not taken; a second Send on a thread still being started
// goes into the server's thread, before or after the read named it; /api/threads names client on owner's turns only.
// One scratch dashboard in headless Chrome. The page's POSTs and its threads reads go through a hook (RF below) that
// holds a read before it goes, or a thread-new's answer after the server gave it, until the test lets it go.
// Ported to the apps (kit-1804): only the page hook (RF) changes. The poll is stopped by its function (f === window.load)
// and the Send's ticker is known by its words, since the build renames functions; lsGet and tlDraftKey, which the app
// has but not as globals, are defined there as index.html has them. Every assert is main's, word for word.
// Ports: none of its own (a free port for the dashboard; lib/kit.mjs's block for the rest)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort, until } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const J = JSON.stringify;
const RF = `(() => {
  window.lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
  window.tlDraftKey = (key) => 'devteam.thread.draft.' + key;
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) {
    if (f && f === window.load && ms === 10000) return 0;
    const id = si.call(this, f, ms, ...a);
    // the Send's "Still sending" ticker (tlSend's tick): its live intervals, counted
    if (f && ms === 1000 && String(f).includes("The server hasn't answered yet.")) window.__ticks.add(id);
    return id;
  };
  const ci = window.clearInterval;
  window.__ticks = new Set();
  window.clearInterval = function (id) { window.__ticks.delete(id); return ci.call(this, id); };
  const f0 = window.fetch;
  // hold: every POST, before it goes; late: a thread-new's answer, after the server gave it; reads: /api/threads, before it goes
  const S = window.__rf = { hold: null, go: null, late: null, lateGo: null, reads: null, readsGo: null, posts: [], lateFail: false };
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    const m = /^\\/api\\/([a-z-]+)/.exec(url);
    if (method === 'GET' && m && m[1] === 'threads') { while (S.reads) await S.reads; }
    if (method === 'POST' && m) {
      S.posts.push(m[1]);
      if (S.hold) await S.hold;
      if (m[1] === 'thread-new' && S.late) { const late = S.late; const r = await f0(u, o); await late; if (S.lateFail) throw new TypeError('Failed to fetch'); return r; }
    }
    return f0(u, o);
  };
})();`;
const gate = (name) => `(() => { window.__rf.${name} = new Promise((r) => { window.__rf.${name}Go = r; }); return true; })()`;
const open = (name) => `(() => { const g = window.__rf.${name}Go; window.__rf.${name} = null; window.__rf.${name}Go = null; g?.(); return true; })()`;
const NOTE = "(() => { const m = /^Still sending: (\\d+) s so far/.exec(document.getElementById('e-tl')?.textContent ?? ''); return m ? Number(m[1]) : false; })()";
const OTHER = `c-${'0'.repeat(32)}`;

test('a new thread the server shows before its Send is answered: taken by its Send id', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-pending-adopt-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 27), DEVTEAM_PORT_BASE: String(PORTS + 28), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'pending-adopt');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const B = `http://127.0.0.1:${port}`;
  const threads = async () => (await (await fetch(`${B}/api/threads`)).json()).threads;
  const titled = async (title) => (await threads()).filter((x) => x.title === title);
  // the thread's line is written before its first turn's: a read can fall between them
  const started = async (title) => { const x = await titled(title); return x.length === 1 && x[0].turns.some((u) => u.by === 'owner') ? x : null; };
  const said = async (title) => (await titled(title))[0]?.turns.filter((u) => u.by === 'owner').map((u) => u.text) ?? [];
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: RF });
  const soon = soonIn(p, 60000, () => dash.out());
  await p.send('Page.navigate', { url: `${B}/#overview?th=threads` });
  await soon(`document.readyState === 'complete' && !!DATA && !!document.querySelector('#threads [data-tl-new]')`, 'the page, Threads open');
  const settled = () => soon('window.__rf.hold === null && window.__rf.late === null && SAVING === 0', 'every press ended');
  const fresh = async () => {
    await p.ev(`document.querySelector('#threads [data-tl-new]').click(); void 0`);
    await soon(`!document.getElementById('tl-card').hidden && !!document.getElementById('tl-c-text') && TL.open === null`, "a new thread's card");
  };
  const clean = async () => {
    for (const g of ['hold', 'late', 'reads']) await p.ev(open(g));
    await settled();
    await p.ev("(() => { unflash('press:*'); return true; })()");
    await p.ev('tlRefresh().then(() => true)');
    await soon("TH.adopt === null && TL.pend.length === 0 && (TH.t ?? null) === new URLSearchParams(location.hash.split('?')[1] ?? '').get('t')", 'the last thread in the URL, and its route drawn');
    await p.ev("thGo({ th: 'threads', t: null }); true");
    await soon("!TH.t && TL.open === null && !/[?&]t=/.test(location.hash)", 'no thread open');
  };
  const send = (words) => p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.value = ${J(words)}; f.dispatchEvent(new Event('input', { bubbles: true })); tlSend(); return true; })()`);
  // the page as the owner sees it: the threads with these words as title, any pending one, the card's key, the note
  const shown = (title) => p.ev(`({ rows: TL.threads.filter((x) => x.title === ${J(title)}).map((x) => x.id), pending: TL.threads.filter((x) => x.pending).length, sending: TL.threads.filter((x) => x.title === ${J(title)}).flatMap((x) => x.turns).filter((u) => u.pending).length, open: TL.open, key: document.getElementById('tl-card').dataset.key, note: /Still sending/.test(document.getElementById('e-tl')?.textContent ?? ''), ticks: window.__ticks.size })`);

  await t.test("the threads read shows the new thread before its Send is answered: taken at once, and the answer changes nothing", async () => {
    await fresh();
    const ticks = await p.ev('window.__ticks.size');
    await p.ev(gate('reads'));
    await p.ev(gate('late'));
    await send('adopt words');
    await soon(`TL.pend.length === 1 && String(TL.open).startsWith('pending-')`, 'the Send pending, its thread open');
    const pid = await p.ev('TL.open');
    // what the card keeps under the page's own id while the thread starts: words typed since Send, a file dropped, a
    // chip dismissed; each goes to the thread's id with the card (as the command's answer would move them)
    await p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.value = 'typed since'; f.dispatchEvent(new Event('input', { bubbles: true })); ATTACH.set('tl:' + TL.open, [{ id: 'att-x', name: 'a.txt', sendName: 'a.txt', size: 1, type: 'text/plain', state: 'ok', why: null, path: 'uploads/a.txt', bytes: 1 }]); TL.chipOff.add(TL.open + '|q-x'); return true; })()`);
    assert.equal(await p.ev(`lsGet(tlDraftKey(${J(pid)}))?.text ?? null`), 'typed since', 'the words typed since Send, kept under the pending id');
    // the server wrote the thread; its answer and the page's reads are held, so the note counts
    const [real] = await until(() => started('adopt words'), 'the thread and its turn in the log');
    const client = await p.ev('TL.pend[0].client');
    assert.equal(real.turns[0].client, client, "the owner's turn names the page's Send id");
    await soon(`(${NOTE}) >= 5`, 'the note says how long it has been sending');
    const before = await shown('adopt words');
    assert.deepEqual([before.rows.length, before.pending, before.note], [1, 1, true], 'before the read: the pending row alone, and the note');
    // the read lands while the Send is still on its way
    await p.ev(open('reads'));
    await p.ev('tlRefresh().then(() => true)');
    await soon(`TL.open === ${J(real.id)}`, "the card on the thread's id");
    assert.equal(await p.ev('window.__rf.late !== null'), true, 'the Send is still on its way');
    const now = await shown('adopt words');
    assert.deepEqual(now, { rows: [real.id], pending: 0, sending: 0, open: real.id, key: real.id, note: false, ticks }, 'one row, nothing sending, the card and its key on the id, the note and its ticker gone');
    assert.equal(await p.ev('TL.pend[0].real'), real.id);
    const moved = (id) => p.ev(`({ words: document.getElementById('tl-c-text')?.value ?? null, draft: lsGet(tlDraftKey(${J(id)}))?.text ?? null, files: (ATTACH.get(${J(`tl:${id}`)}) ?? []).map((f) => f.name), chip: TL.chipOff.has(${J(`${id}|q-x`)}) })`);
    assert.deepEqual(await moved(real.id), { words: 'typed since', draft: 'typed since', files: ['a.txt'], chip: true }, "the words, the file and the chip under the thread's id");
    assert.deepEqual(await moved(pid), { words: 'typed since', draft: null, files: [], chip: false }, 'none left under the pending id');
    await soon(`new URLSearchParams(location.hash.split('?')[1] ?? '').get('t') === ${J(real.id)} && TH.adopt === null`, 'the thread in the URL');
    // the command's answer: nothing moves
    await p.ev(open('late'));
    await settled();
    await p.ev('tlRefresh().then(() => true)');
    await soon('TL.pend.length === 0 && TH.adopt === null', 'the Send done');
    assert.deepEqual(await shown('adopt words'), now, 'the answer changed nothing');
    assert.equal((await titled('adopt words')).length, 1, 'one thread on the server');
  });

  await t.test("a thread whose owner's turn carries another Send's id, or a turn of the supervisor's with this one, is not taken", async () => {
    await clean();
    await fresh();
    await p.ev(gate('hold'));
    await send('other words');
    await soon(`TL.pend.length === 1 && String(TL.open).startsWith('pending-')`, 'the Send pending');
    const pid = await p.ev('TL.open');
    const client = await p.ev('TL.pend[0].client');
    const at = new Date().toISOString();
    const fake = (id, by, c) => ({ id, title: 'other words', subject: null, started_by: 'owner', status: 'open', outcome: null, ready: null, turns: [{ id: `u-20261214-000000000-${by}`, by, writer: by, at, text: 'other words', refs: [], question: null, files: [], client: c }], questions: [], waiting: 'supervisor', created_at: at, resolved_at: null, activity_at: at, first_reply_ms: null });
    for (const [id, by, c, what] of [['t-20261214-000000001-owner', 'owner', OTHER, "an owner's turn with another Send's id"], ['t-20261214-000000002-owner', 'supervisor', client, "a supervisor's turn with this Send's id"]]) {
      await p.ev(`(() => { TL.raw = [...TL.raw, ${J(fake(id, by, c))}]; tlRelay(); tlDraw(); return true; })()`);
      const s = await shown('other words');
      assert.deepEqual([s.open, s.key, s.pending, await p.ev('TL.pend[0].real')], [pid, pid, 1, null], `${what}: not taken`);
    }
    await p.ev(open('hold'));
    await settled();
  });

  await t.test('a second Send on a thread still being started, before the read names it: into the server\'s thread', async () => {
    await clean();
    await fresh();
    await p.ev(gate('reads'));
    await p.ev(gate('late'));
    await send('start words');
    await soon(`TL.pend.length === 1 && String(TL.open).startsWith('pending-')`, 'the first Send pending');
    await send('more words');
    await soon('TL.pend.length === 2 && TL.pend[1].firstOf === TL.pend[0]', 'the second behind the first');
    await until(() => started('start words'), 'the thread and its turn in the log');
    await p.ev(open('reads'));
    await p.ev('tlRefresh().then(() => true)');
    await soon(`String(TL.open).startsWith('t-')`, "the card on the thread's id");
    const [real] = await titled('start words');
    assert.equal(await p.ev('TL.open'), real.id);
    await p.ev(open('late'));
    await settled();
    await until(async () => (await said('start words')).length === 2, 'the second turn on the server');
    const after = await titled('start words');
    assert.deepEqual([after.map((x) => x.id), await said('start words')], [[real.id], ['start words', 'more words']], 'both turns in the one thread');
    await p.ev('tlRefresh().then(() => true)');
    const s = await shown('start words');
    assert.deepEqual([s.rows, s.pending, s.sending, s.open], [[real.id], 0, 0, real.id]);
  });

  await t.test("a second Send after the read named the thread, the first's answer still on its way: into the server's thread", async () => {
    await clean();
    await fresh();
    await p.ev(gate('late'));
    await send('first again');
    await until(() => started('first again'), 'the thread and its turn in the log');
    await p.ev('tlRefresh().then(() => true)');
    await soon(`String(TL.open).startsWith('t-')`, 'the thread taken from a read, the first Send still on its way');
    const id = await p.ev('TL.open');
    assert.equal(await p.ev('window.__rf.late !== null'), true);
    await send('said meanwhile');
    await until(async () => (await said('first again')).length === 2, 'the second turn on the server');
    assert.equal(await p.ev('window.__rf.late !== null'), true, "the first Send's answer is still held");
    assert.deepEqual([(await titled('first again')).map((x) => x.id), await said('first again')], [[id], ['first again', 'said meanwhile']]);
    await p.ev(open('late'));
    await settled();
    await p.ev('tlRefresh().then(() => true)');
    await soon('TL.pend.length === 0', 'both Sends done');
    const s = await shown('first again');
    assert.deepEqual([s.rows, s.pending, s.sending, s.open], [[id], 0, 0, id]);
  });

  const flashes = () => p.ev("flashState().list().filter((e) => /Not saved/.test(e.text)).map((e) => e.text)");
  const words = () => p.ev("document.getElementById('tl-c-text')?.value ?? null");

  await t.test("the connection cut after a read showed the Send's turn: saved, nothing put back, the next Send one turn", async () => {
    await clean();
    await fresh();
    await p.ev(gate('late'));
    await send('cut words');
    await until(() => started('cut words'), 'the thread and its turn in the log');
    await p.ev('tlRefresh().then(() => true)');
    await soon(`String(TL.open).startsWith('t-')`, 'the thread taken from a read');
    const id = await p.ev('TL.open');
    // the server's answer was written; the page never gets it
    await p.ev('(() => { window.__rf.lateFail = true; return true; })()');
    await p.ev(open('late'));
    await settled();
    await p.ev('(() => { window.__rf.lateFail = false; return true; })()');
    assert.deepEqual([await flashes(), await words(), await p.ev('TL.retry'), await p.ev('TL.open')], [[], '', null, id], 'no "Not saved", no words put back, no retry kept, the card on the thread');
    await send('next words');
    await settled();
    await until(async () => (await said('cut words')).length >= 2, 'the next turn on the server');
    assert.deepEqual(await said('cut words'), ['cut words', 'next words'], 'each turn once');
    await p.ev('tlRefresh().then(() => true)');
    await soon('TL.pend.length === 0', 'both Sends done');
  });

  await t.test('the connection cut before any read showed the thread: the same Send again lands on the thread it started', async () => {
    await clean();
    await fresh();
    await p.ev(gate('reads'));
    await p.ev(gate('late'));
    await send('lost words');
    await until(() => started('lost words'), 'the thread and its turn in the log');
    await p.ev('(() => { window.__rf.lateFail = true; return true; })()');
    await p.ev(open('late'));
    await settled();
    await p.ev('(() => { window.__rf.lateFail = false; return true; })()');
    // as on main: not known to be saved, so the words are back in the new thread's card, with "Not saved"
    assert.equal(await words(), 'lost words', 'the words back in the composer');
    assert.equal((await flashes()).length, 1, '"Not saved" shown');
    // the read now shows the thread; the owner sends the same words again (the same Send id)
    await p.ev(open('reads'));
    await p.ev('tlRefresh().then(() => true)');
    const n = await p.ev('window.__rf.posts.length');
    await p.ev("(() => { tlSend(); return true; })()");
    await settled();
    // it starts the thread again, by the same id: the server answers with the one it started (already taken)
    assert.deepEqual(await p.ev(`window.__rf.posts.slice(${n})`), ['thread-new'], 'the same Send, as a new thread');
    await p.ev('tlRefresh().then(() => true)');
    await soon(`TL.pend.length === 0 && String(TL.open).startsWith('t-')`, 'the Send done, its thread open');
    const [th] = await titled('lost words');
    assert.deepEqual([(await titled('lost words')).length, await said('lost words'), await p.ev('TL.open'), await flashes()], [1, ['lost words'], th.id, []], 'one thread, its turn once, the card on it, no "Not saved"');
    await send('after words');
    await settled();
    await until(async () => (await said('lost words')).length >= 2, 'the next turn on the server');
    assert.deepEqual(await said('lost words'), ['lost words', 'after words'], 'each turn once');
  });

  await t.test("/api/threads names client on the owner's turns only, and never client_hash", async () => {
    await clean();
    const client = `c-${'ab'.repeat(16)}`;
    const post = (name, body) => fetch(`${B}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: J(body) });
    let r = await post('thread-new', { title: 'api words', text: 'api words', client });
    assert.equal(r.status, 200, await r.clone().text());
    const T = (await r.json()).out.split('\n')[0];
    r = await post('thread-new', { title: 'no id', text: 'no id' });
    assert.equal(r.status, 200, await r.clone().text());
    // a turn of the supervisor's that carries a client, as no kit writes one, then one that doesn't: the read shows
    // the second, and no supervisor's turn with a client
    const logDir = path.join(root, 'docs/devteam/run/log');
    const own = fs.readdirSync(logDir).find((f) => f.startsWith('owner-'));
    const line = cliRead(fs.readFileSync, fs, path.join(logDir, own), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.type === 'turn' && l.client === client);
    const sup = (n, more) => ({ v: 1, id: `u-${line.id.slice(2, 19)}${n}-supervisor`, type: 'turn', op: line.op, at: new Date().toISOString(), by: 'supervisor', thread: T, ...more });
    // and a set line of the supervisor's giving its own turn a client (the reader refuses it too: only the owner sets a
    // turn's fields); then a last turn, to know the read has them all
    const marked = sup(7, { text: 'Marked.', client: `c-${'cd'.repeat(16)}` });
    const plain = sup(8, { text: 'On it.' });
    const set = { v: 1, id: plain.id, type: 'turn', op: 'set', at: new Date().toISOString(), by: 'supervisor', client: `c-${'ef'.repeat(16)}` };
    const last = sup(9, { text: 'Done.' });
    fs.appendFileSync(path.join(logDir, own.replace(/^owner-/, 'supervisor-')), [marked, plain, set, last].map((l) => `${J(l)}\n`).join(''));
    const raw = await until(async () => { const x = await (await fetch(`${B}/api/threads`)).text(); return JSON.parse(x).threads.find((v) => v.id === T)?.turns.some((u) => u.id === last.id) ? x : null; }, "the supervisor's turns read");
    assert.ok(JSON.parse(raw).threads.find((v) => v.id === T).turns.some((u) => u.id === plain.id), "the supervisor's turn its set line changed is read");
    const th = JSON.parse(raw).threads;
    const api = th.find((v) => v.id === T);
    assert.deepEqual(api.turns.filter((u) => u.by === 'owner').map((u) => u.client), [client], "the owner's turn names its Send id");
    const others = api.turns.filter((u) => u.by !== 'owner');
    assert.ok(others.length >= 1, 'a turn of the supervisor\'s is read');
    assert.deepEqual(others.filter((u) => Object.hasOwn(u, 'client')), [], "no supervisor's turn names one");
    assert.equal(th.find((v) => v.title === 'no id').turns[0].client, undefined, "an owner's turn sent with no id names none");
    assert.equal(/client_hash/.test(raw), false, 'no client_hash anywhere');
  });
});
