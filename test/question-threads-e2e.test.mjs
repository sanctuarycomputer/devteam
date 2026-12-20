// Question threads end to end (kit-719; feature question-threads, stories QT-S1 to QT-S6): every dashboard story
// walked in one page, as the owner walks it, on a real kit project made with the kit's own commands and a real
// dashboard, in headless Chrome; the hub's half of QT-S4 (an image pasted into its thread box) on a real laptop hub
// (devteam.mjs hub on a HOME of its own). What the owner does goes through the page's own controls and keys; what the
// supervisor does goes through the kit's commands as the supervisor (DEVTEAM_ROLE=supervisor); what landed is read
// back from the log with the kit's commands. QT-S7 is kit-718's and the rest of the hub's QT-S4 is kit-721's.
// Each story is a subtest of its own, on records of its own, so QT_ONLY=<regex> (probes only) runs the fixture and
// the stories it matches. Skipped where Chrome can't be driven (Node before 22, or no Chrome).
// Run: /usr/local/bin/node --test test/question-threads-e2e.test.mjs (Node 22, a HOME of its own is made inside)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort, freePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const KIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
const J = JSON.stringify;
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// CDP's modifier bits; the page sends on Ctrl+Enter off macOS, as headless Chrome on Linux is (sendKey)
const CTRL = 2, META = 4;
const SEND = process.platform === 'darwin' ? META : CTRL;
const R10 = 'Not yet? Tell the supervisor what’s missing…';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// A wait on a condition outside the page (the log, through the kit's commands), with a bound.
const until = async (f, what, ms = 30000) => {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try { last = await f(); } catch (e) { last = null; }
    if (last) return last;
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
};
// A wait on a condition in a page: an evaluation that throws is "not yet"; timed out, it says where the tab is.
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

const CH3 = (a, b, c) => J([{ label: a, detail: `${a}, in a line.` }, { label: b, detail: `${b}, in a line.` }, { label: c, detail: `${c}, in a line.` }]);
// The project, made as the supervisor and the owner would:
//   G   a goal: the subject of Tw (its card, its peek, its row's chip)
//   qA  a question (S2): opened on its answer, Ask about this, a turn, then answered from the page
//   qB  a question (S2): its thread's turn answered by the supervisor's answer --from-turn, the owner's Accept
//   qX  a question answered from the terminal: the Resolved filter's row
//   K   a lesson for the owner (S1's feed; S4's note with a dropped file)
//   Tw  a thread about G (S4's files and Enter, S6's card and typing dot)
//   Tr  a thread with a supervisor reply (S3: Resolve, Back; then a proposal declined with Back)
//   Tp  a thread with a live proposal (S3: Accept)
//   T5  a thread asking two questions, Q1 and Q2 (S5)
function fixture(root, env) {
  const run = (args, role) => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
  };
  const dt = (args, role = 'supervisor') => run(args, role).trim().split('\n')[0].trim();
  const own = (args) => dt(args, null);
  const id = (s, re) => s.match(re)?.[0] ?? s;
  const git = (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'pipe' });
  git(['add', '-A']);
  git(['commit', '-qm', 'fixture', '--allow-empty']);
  const o = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']);
  const G = id(dt(['goal', 'add', '--priority', '1', '--title', 'Launch checkout', '--outcome', 'checkout holds', '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'prod', '--check', 'echo 0', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', 'b', '--from', o]), /g-\S+/);
  dt(['goal', 'reading', G, '--run']);
  const RATE = ['--goal', G, '--stake', '1', '--urgency', '1'];
  const ask = (q, choices, rec) => id(dt(['ask', '--question', q, '--choices', choices, '--recommendation', rec, ...RATE]), /q-\S+/);
  const qA = ask('Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe');
  const qB = ask('Which currency first?', CH3('EUR', 'USD', 'GBP'), 'EUR');
  const qX = ask('Ship on Friday?', CH3('Yes', 'No', 'Next week'), 'Yes');
  own(['answer', qX, 'Next week']);
  const K = id(dt(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']), /k-\S+/);
  const thread = (words, more = []) => id(own(['thread', 'new', words, '--title', words, ...more]), /t-\S+/);
  const Tw = thread('Is it on track?', ['--subject', J({ kind: 'item', ref: `goal:${G}` })]);
  dt(['thread', 'reply', Tw, 'It is, so far.']);
  const Tr = thread('Is the build green?');
  dt(['thread', 'reply', Tr, 'It is green.']);
  const Tp = thread('Name the release');
  dt(['thread', 'reply', Tp, 'v1, I think.']);
  dt(['thread', 'ready', Tp, '--outcome', 'Named v1']);
  const T5 = thread('Define the launch');
  dt(['thread', 'reply', T5, 'Two things to settle.', '--no-ask', 'the questions follow, each asked on its own']);
  const tAsk = (q, choices, rec) => id(dt(['thread', 'ask', T5, '--question', q, '--choices', choices, '--recommendation', rec, ...RATE, '--off-subject', 'the thread settles it']), /q-\S+/);
  const Q1 = tAsk('Which region first?', CH3('EU', 'US', 'UK'), 'EU');
  const Q2 = tAsk('Launch on a Monday?', CH3('Yes', 'No', 'Later'), 'Yes');
  const json = (args) => JSON.parse(run(args, null));
  const threadOf = (t) => json(['thread', 'show', t, '--json']);
  const question = (q) => [].concat(json(['questions', '--id', q, '--json'])).find((x) => x.id === q);
  // the open threads whose subject is question q
  const about = (q) => json(['thread', 'list', '--json']).filter((t) => t.subject?.ref === `question:${q}`);
  // every line of the live log, for the files on a line
  const logDir = path.join(root, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  return { o, G, qA, qB, qX, K, Tw, Tr, Tp, T5, Q1, Q2, dt, own, threadOf, question, about, lines };
}

// The page's script first: the 10 s polls every 300 ms; every POST to /api/ and to /upload kept; drop helpers.
const PAGE_INIT = `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  window.__posts = [];
  window.__ups = [];
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    if (String(o?.method || 'GET').toUpperCase() === 'POST') {
      if (/(^|\\/)upload(\\?|$)/.test(url)) window.__ups.push(url);
      else if (url.startsWith('/api/')) {
        let body = null; try { body = JSON.parse(o.body); } catch {}
        const x = { url, body, status: null, said: null };
        window.__posts.push(x);
        const r = await real(u, o);
        x.status = r.status;
        r.clone().text().then((t) => { x.said = t.slice(0, 400); }, () => {});
        return r;
      }
    }
    return real(u, o);
  };
  // a file input's click (what the paperclip does) recorded with its box's key, and no chooser opened: the test sets the files
  window.__choosers = [];
  const c0 = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return c0.call(this); window.__choosers.push(this.closest('.cbox')?.dataset.drop ?? null); };
  const png = () => Uint8Array.from(atob(${J(PNG)}), (c) => c.charCodeAt(0));
  window.__dt = (files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(f.png ? new File([png()], f.name, { type: 'image/png' }) : new File([f.text], f.name, { type: 'text/plain' })); return dt; };
  window.__drop = (el, files) => { const dt = window.__dt(files); for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); };
  window.__paste = (el, files) => { const dt = window.__dt(files); const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); el.dispatchEvent(e); return e.defaultPrevented; };
})()`;

// shown: laid out and not hidden by an ancestor
const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
const seen = (sel) => `(${SEEN})(document.querySelector(${J(sel)}))`;
const text = (sel) => `(document.querySelector(${J(sel)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`;
const FRAMES = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
// an element whose box is the same on two reads in a row
const STEADY = (sel) => `(() => { const e = document.querySelector(${J(sel)}); if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${J(sel)}]; window.__steady[${J(sel)}] = k; return was === k; })()`;
const TAB = (id) => `#th-tabs [role="tab"][data-tab="${id}"]`;
const THF = (f) => `#th-pane .seg [data-thf="${f}"]`;
const ROW = (key) => `#tl-list [data-feed="${key}"]`;
const QBAR = (q) => `#q-${q} .qv-bar`;
const ABAR = (q) => `#tl-card #tl-c-bar #t-qa-${q}`;
const BAR = '#tl-card > .tl-compose';
const BTN = '#tl-c-ready .cb-row > button';
const SIDE = `(${SEEN})(document.querySelector('#tl-c-ready .tl-ready')) ? 'resolve' : (${SEEN})(document.getElementById('tl-c-text')) ? 'reply' : null`;
// the feed's row keys, in order, as shown
const ROWS = `[...document.querySelectorAll('#tl-list [data-feed]')].filter((e) => (${SEEN})(e)).map((e) => e.dataset.feed)`;
const PICKED = `[...document.querySelectorAll('#tl-c-turns .qa-picked')].filter((e) => (${SEEN})(e)).map((e) => ({ q: e.querySelector('.qa-pq')?.textContent.trim() ?? null, a: e.querySelector('.qa-pa')?.textContent.trim() ?? null }))`;

async function dashboard(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-qt-e2e-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'qt-e2e');
  const fx = fixture(root, env);
  const files = path.join(base, 'files');
  fs.mkdirSync(files);
  const file = (name, body) => { const f = path.join(files, name); fs.writeFileSync(f, body); return f; };
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.setInterceptFileChooserDialog', { enabled: true });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_INIT });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=inbox` });
  const soon = soonIn(p);
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('${ROW(`thread:${fx.Tw}`)}')`, 'the page, its threads, the panel and the feed');
  const P = { p, soon, fx, file, chrome, later };
  // a press as the owner makes it: the control brought into view, at rest, then clicked
  P.tap = async (sel) => {
    await soon(seen(sel), `${sel} shown`);
    await p.ev(`document.querySelector(${J(sel)})?.scrollIntoView({ block: 'nearest' }); void 0`);
    await soon(STEADY(sel), `${sel} at rest`);
    await p.click(sel);
  };
  // the Enter key as a keyboard sends it, with modifiers
  P.enter = async (mods = 0) => {
    const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: mods };
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: '\r', unmodifiedText: '\r' });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  };
  // words typed into a field the owner has clicked into
  P.typeIn = async (sel, words) => { await P.tap(sel); await p.type(words); };
  // the feed again, as Back in the pane gives it (once for each thing the pane holds open)
  P.toFeed = async () => {
    for (let i = 0; i < 3 && !await p.ev(seen('#tl-list')); i++) { await p.ev('thBack(); void 0'); await p.ev(FRAMES); }
    await soon(seen('#tl-list'), 'the feed');
    // focus left on a row (the one last pressed) holds the list as it is (tlHeld): let go, as a click elsewhere does
    await p.ev(`document.getElementById('tl-list').contains(document.activeElement) && document.activeElement.blur(); void 0`);
  };
  P.filter = async (f) => {
    await P.toFeed();
    await P.tap(THF(f));
    await soon(`document.querySelector('${THF(f)}')?.getAttribute('aria-pressed') === 'true'`, `the filter on ${f}`);
  };
  // a row opened from the feed (under All), as the owner opens it
  P.open = async (key, shown) => {
    await P.filter('inbox');
    await soon(seen(ROW(key)), `the row ${key}`);
    await p.ev(`document.querySelector('${ROW(key)}').scrollIntoView({ block: 'center' }); void 0`);
    await soon(STEADY(ROW(key)), `the row ${key} at rest`);
    await p.click(ROW(key));
    await soon(shown, `${key} opened`);
    await p.ev(FRAMES);
  };
  P.thread = (tid) => P.open(`thread:${tid}`, `document.getElementById('tl-card')?.dataset.key === '${tid}' && (${SEEN})(document.getElementById('tl-card'))`);
  P.question = (qid) => P.open(`q:${qid}`, seen(QBAR(qid)));
  // posts since mark k to url
  P.posts = (k, url) => p.ev(`window.__posts.slice(${k}).filter((x) => x.url === ${J(url)}).map((x) => x.body)`);
  // files set on a box's file input, as the paperclip's chooser sets them (a redraw between finding the input and
  // setting its files replaces the node: found again, at most three times)
  P.setFiles = async (sel, paths) => {
    for (let i = 0; ; i++) {
      const { root } = await p.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      assert.ok(nodeId, `no ${sel}`);
      try { return void await p.send('DOM.setFileInputFiles', { nodeId, files: paths }); } catch (e) { if (i >= 2 || !/Could not find node/.test(e.message)) throw e; }
    }
  };
  // a file by the paperclip: its button pressed opens its own box's chooser (recorded), whose input then gets the file
  P.clip = async (box, key, paths) => {
    const k = await p.ev('window.__choosers.length');
    await P.tap(`${box} > .cbar [data-cb-clip]`);
    await soon(`window.__choosers.length > ${k}`, `${key}: the paperclip opens a chooser`);
    assert.equal(await p.ev('window.__choosers.at(-1)'), key, "the paperclip opens its own box's chooser");
    await P.setFiles(`${box} input[type=file][data-cb-file]`, paths);
  };
  return P;
}

// The hub alone (devteam.mjs hub), in no project, on a HOME of its own (a laptop's: its own POST /upload).
async function laptopHub(later) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-qt-e2e-hub-')));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const home = path.join(base, 'home');
  fs.mkdirSync(home);
  const port = await freePort();
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_BOX: 'off', DEVTEAM_MEMORY_RECORD: 'off', DEVTEAM_OPERATOR_COMMAND: '' };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_BOX', 'DEVTEAM_MEMORY_RECORD', 'DEVTEAM_OPERATOR_COMMAND'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const c = spawn(process.execPath, [KIT, 'hub'], { cwd: base, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let said = '';
  c.stdout.on('data', (b) => { said += b; });
  c.stderr.on('data', (b) => { said += b; });
  later(() => (c.exitCode === null && c.signalCode === null ? new Promise((r) => { c.once('exit', r); try { process.kill(-c.pid, 'SIGKILL'); } catch { r(); } }) : undefined));
  await until(() => c.exitCode !== null || /hub on http/.test(said), 'the hub');
  assert.equal(c.exitCode, null, said);
  return { url: `http://127.0.0.1:${port}/`, uploads: path.join(home, '.devteam', 'uploads', `hub-${port}`) };
}

test('question threads end to end: every dashboard story of question-threads in one page', { skip: SKIP, timeout: 280000 }, async (t) => {
  const P = await dashboard(t);
  const { p, soon, fx } = P;
  // probes only: QT_ONLY=<regex> runs the stories it matches (each on records of its own)
  const only = process.env.QT_ONLY ? new RegExp(process.env.QT_ONLY) : null;
  const it = (name, fn) => t.test(name, only && !only.test(name) ? { skip: 'QT_ONLY' } : {}, fn);

  await it('QT-S1 the two tabs, the feed, each filter and the counts', async () => {
    // the panel's tabs: Inbox and Terminal, no more
    assert.deepEqual(await p.ev(`[...document.querySelectorAll('#th-tabs [role="tab"]')].map((e) => e.dataset.tab)`), ['inbox', 'terminal'], 'two tabs');
    assert.equal(await p.ev(`document.querySelector('${TAB('inbox')}').getAttribute('aria-selected')`), 'true', 'Inbox shown');
    // the feed under All: the open questions, the lesson, then the threads; one asked inside T5 has no row of its own
    await P.filter('inbox');
    const all = await p.ev(ROWS);
    for (const k of [`q:${fx.qA}`, `q:${fx.qB}`, `lesson:${fx.K}`, `thread:${fx.Tw}`, `thread:${fx.Tr}`, `thread:${fx.Tp}`, `thread:${fx.T5}`]) assert.ok(all.includes(k), `All lists ${k}: ${all}`);
    assert.ok(!all.includes(`q:${fx.Q1}`) && !all.includes(`q:${fx.Q2}`), `a question asked in a thread is that thread's: ${all}`);
    assert.ok(!all.includes(`answered:${fx.qX}`), `an answered question is Resolved's: ${all}`);
    const at = (pre) => all.map((k, i) => (k.startsWith(pre) ? i : null)).filter((i) => i !== null);
    assert.ok(Math.max(...at('q:')) < all.indexOf(`lesson:${fx.K}`) && all.indexOf(`lesson:${fx.K}`) < Math.min(...at('thread:')), `questions, then the lesson, then threads: ${all}`);
    assert.equal(await p.ev(text(`${ROW(`thread:${fx.T5}`)} .th-last`)), 'Asks you (1 of 2): Which region first?', "T5's row asks its first question");
    // Questions: every open question's row and every thread with an open ask
    await P.filter('questions');
    assert.deepEqual((await p.ev(ROWS)).sort(), [`q:${fx.qA}`, `q:${fx.qB}`, `thread:${fx.T5}`].sort(), 'Questions');
    // Threads: the thread rows
    await P.filter('threads');
    const th = await p.ev(ROWS);
    for (const k of [`thread:${fx.Tw}`, `thread:${fx.Tr}`, `thread:${fx.Tp}`]) assert.ok(th.includes(k), `Threads lists ${k}: ${th}`);
    assert.ok(th.every((k) => k.startsWith('thread:')), `Threads lists only threads: ${th}`);
    // Resolved: the answered question
    await P.filter('resolved');
    assert.ok((await p.ev(ROWS)).includes(`answered:${fx.qX}`), 'Resolved lists the answered question');
    // the counts: q the open questions (qA, qB, Q1, Q2) in orange; t green, as Tp's proposal is ready to accept
    const counts = `(() => { const q = document.querySelector('${TAB('inbox')} .n.qt-q'), t = document.querySelector('${TAB('inbox')} .n.th'); return { q: q?.textContent, qc: q ? ['orange', 'red'].filter((c) => q.classList.contains(c)) : null, t: t?.textContent, tc: t ? ['ok', 'you', 'wait'].filter((c) => t.classList.contains(c)) : null }; })()`;
    assert.deepEqual(await p.ev(counts), { q: '4', qc: ['orange'], t: '3', tc: ['ok'] }, 'the counts');
    // a one-way door asked: q turns red
    fx.dt(['ask', '--kind', 'one-way-door', '--question', 'Drop the old API?', '--choices', '[{"label":"Keep it"},{"label":"Drop it"}]', '--recommendation', 'Keep it', '--stake', '2', '--urgency', '1']);
    await soon(`(${counts}).q === '5'`, 'the new question counted');
    assert.deepEqual((await p.ev(counts)).qc, ['red'], 'red with a one-way door open');
    // Terminal: its Supervisor | Shell sub tabs
    await P.tap(TAB('terminal'));
    await soon(`document.querySelector('${TAB('terminal')}').getAttribute('aria-selected') === 'true' && ${seen('#th-pane [data-thf="supervisor"]')} && ${seen('#th-pane [data-thf="shell"]')}`, 'Terminal, with Supervisor and Shell');
    await P.tap(TAB('inbox'));
    await soon(seen('#tl-list'), 'Inbox again');
  });

  await it('QT-S2 a question opened on its answer, Ask about this, a turn by Cmd+Enter, the answer resolves its thread; an answer from the turn, then Accept', async () => {
    // opened from its row: on its answer, the context above
    await P.question(fx.qA);
    assert.equal(await p.ev(seen(`${QBAR(fx.qA)} button[data-answer]`)), true, 'Answer in view');
    assert.match(await p.ev(text(`#q-${fx.qA}`)), /Which processor\?/, 'the question shown');
    assert.equal(await p.ev(seen(`#q-${fx.qA} .qv-ctx`)), true, 'its context shown');
    // Ask about this: the chat; a turn sent with Cmd+Enter (Ctrl+Enter here) starts the question's thread
    const k = await p.ev('window.__posts.length');
    await P.tap(`${QBAR(fx.qA)} [data-qv-ask]`);
    await soon(`${seen('#tl-c-text')} && !${seen(QBAR(fx.qA))}`, "the question's chat");
    await P.typeIn('#tl-c-text', 'Why Stripe?');
    await P.enter(SEND);
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/thread-new')`, 'thread-new posted by the key');
    assert.deepEqual((await P.posts(k, '/api/thread-new')).map((b) => [b.subject?.ref, b.text]), [[`question:${fx.qA}`, 'Why Stripe?']], 'the question as subject, the words');
    const [TA] = await until(() => { const a = fx.about(fx.qA); return a.length ? a : null; }, "qA's thread in the log");
    assert.equal(fx.threadOf(TA.id).status, 'open');
    // Back to the answer; Adyen picked and answered: the question answered, its thread resolved
    await P.tap('#tl-c-bar [data-qv-back]');
    await soon(seen(`${QBAR(fx.qA)} button[data-answer]`), 'the answer again');
    await P.tap(`${QBAR(fx.qA)} input[data-pick][value="Adyen"]`);
    await P.tap(`${QBAR(fx.qA)} button[data-answer]`);
    await soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body?.id === '${fx.qA}')`, "qA's answer posted");
    await until(() => fx.question(fx.qA).status === 'answered', 'qA answered');
    const v = await until(() => { const x = fx.threadOf(TA.id); return x.status === 'resolved' ? x : null; }, "qA's thread resolved by the answer");
    assert.equal(v.outcome, 'Answered: Adyen', "the thread's outcome");
    // qA's answer drawn: its row has left the feed. The page holds a data read while the answer sends, and draws it
    // at its next read; drawn under qB's aim, qB's row moves up one and the press lands on the lesson's below it.
    await soon(`!document.querySelector('${ROW(`q:${fx.qA}`)}')`, 'the answered question gone from the feed');

    // qB: the owner asks about it in the page; the supervisor replies, the owner says go ahead
    await P.toFeed();
    await P.question(fx.qB);
    const k2 = await p.ev('window.__posts.length');
    await P.tap(`${QBAR(fx.qB)} [data-qv-ask]`);
    await P.typeIn('#tl-c-text', 'Why euros?');
    await P.enter(SEND);
    await soon(`window.__posts.slice(${k2}).some((x) => x.url === '/api/thread-new')`, "qB's thread-new");
    const [TB] = await until(() => { const a = fx.about(fx.qB); return a.length ? a : null; }, "qB's thread in the log");
    fx.dt(['thread', 'reply', TB.id, 'Most early buyers pay in euros. EUR first?', '--refs', `question:${fx.qB}`]);
    await soon(`[...document.querySelectorAll('#tl-c-turns .tl-turn')].some((e) => e.textContent.includes('Most early buyers'))`, "the supervisor's reply in the chat");
    await P.typeIn('#tl-c-text', 'Yes, go with EUR');
    await P.enter(SEND);
    const U = await until(() => fx.threadOf(TB.id).turns.find((u) => u.writer === 'owner' && u.text === 'Yes, go with EUR')?.id, "the owner's turn in the log");
    // the supervisor records the answer from that turn: a proposal in the owner's words, the thread still open
    fx.dt(['answer', fx.qB, 'EUR', '--from-turn', U]);
    await until(() => fx.question(fx.qB).status === 'answered', 'qB answered from the turn');
    assert.deepEqual([fx.threadOf(TB.id).status, fx.threadOf(TB.id).ready?.outcome], ['open', 'Answered in thread: Yes, go with EUR'], 'open, proposed');
    // now an ordinary thread row, opening on its resolve side; Accept resolves it
    await P.toFeed();
    await soon(seen(ROW(`thread:${TB.id}`)), "qB's thread as a thread row");
    await P.thread(TB.id);
    await soon(`(${SIDE}) === 'resolve'`, 'on its resolve side');
    assert.equal(await p.ev(text(BTN)), 'Accept');
    await P.tap(BTN);
    const b = await until(() => { const x = fx.threadOf(TB.id); return x.status === 'resolved' ? x : null; }, "qB's thread resolved by Accept");
    assert.equal(b.outcome, 'Answered in thread: Yes, go with EUR');
  });

  await it('QT-S3 Resolve, Back, Accept on a proposed outcome, and Back from a proposal to decline', async () => {
    await P.toFeed();
    await P.thread(fx.Tr);
    await soon(`(${SIDE}) === 'reply' && ${seen(`${BAR} [data-tl-resolve]`)}`, 'the reply side, Resolve');
    await P.tap(`${BAR} [data-tl-resolve]`);
    await soon(`(${SIDE}) === 'resolve'`, 'Resolve opens the resolve side');
    assert.equal(await p.ev(text(BTN)), 'Resolve', 'no proposal: Resolve');
    await P.tap('#tl-c-ready [data-tl-resolve-cancel]');
    await soon(`(${SIDE}) === 'reply'`, 'Back to the reply side');
    assert.equal(fx.threadOf(fx.Tr).status, 'open', 'Back posts nothing');
    // Tp's proposal: opens on its resolve side; Accept resolves it with the proposal
    await P.toFeed();
    await P.thread(fx.Tp);
    await soon(`(${SIDE}) === 'resolve'`, "Tp on its resolve side");
    assert.equal(await p.ev(text(BTN)), 'Accept', 'a proposal: Accept');
    await P.tap(BTN);
    const v = await until(() => { const x = fx.threadOf(fx.Tp); return x.status === 'resolved' ? x : null; }, 'Tp resolved by Accept');
    assert.equal(v.outcome, 'Named v1');
    // a proposal on Tr declined: Back from it, a turn in the reply box ("Not yet?…"); the proposal cleared
    fx.dt(['thread', 'ready', fx.Tr, '--outcome', 'The build is green']);
    await P.toFeed();
    await soon(`!!TL.threads.find((x) => x.id === ${J(fx.Tr)})?.ready`, "Tr's proposal read");
    await P.thread(fx.Tr);
    await soon(`(${SIDE}) === 'resolve'`, 'Tr on its resolve side');
    await P.tap('#tl-c-ready [data-tl-resolve-cancel]');
    await soon(`(${SIDE}) === 'reply' && document.getElementById('tl-c-text').placeholder === ${J(R10)}`, 'the reply box, Not yet?');
    await P.typeIn('#tl-c-text', 'Not until the flaky test is fixed');
    await P.enter(SEND);
    await until(() => fx.threadOf(fx.Tr).turns.some((u) => u.writer === 'owner' && u.text === 'Not until the flaky test is fixed'), 'the turn in the log');
    const r = fx.threadOf(fx.Tr);
    assert.deepEqual([r.status, r.ready ?? null], ['open', null], 'still open, its proposal cleared');
  });

  await it('QT-S4 a file by the paperclip and one dropped in a thread reply and a lesson\'s note, Enter a newline, an image pasted into the hub\'s box', async () => {
    await P.toFeed();
    await P.thread(fx.Tw);
    const box = '.cbox:has(#tl-c-text)';
    await P.clip(box, `tl:${fx.Tw}`, [P.file('a.txt', 'alpha')]);
    await p.ev(`window.__drop(document.querySelector('#tl-c-text').closest('.cbox'), [{ name: 'c.txt', text: 'charlie' }])`);
    await soon(`document.querySelectorAll('${box} .att-pill[data-pill-state="ok"]').length === 2`, 'two pills taken');
    // Enter makes a newline; nothing is sent
    const k = await p.ev('window.__posts.length');
    await P.typeIn('#tl-c-text', 'two files');
    await P.enter(0);
    await p.type('and a second line');
    await p.ev(FRAMES);
    assert.equal(await p.ev(`document.getElementById('tl-c-text').value`), 'two files\nand a second line', 'Enter is a newline');
    assert.deepEqual(await P.posts(k, '/api/thread-say'), [], 'Enter sends nothing');
    await P.enter(SEND);
    const u = await until(() => fx.threadOf(fx.Tw).turns.find((x) => x.writer === 'owner' && x.text === 'two files\nand a second line'), 'the turn in the log');
    assert.deepEqual((u.files ?? []).map((f) => f.name).sort(), ['a.txt', 'c.txt'], 'the turn carries both files');
    // a lesson's note: a file by the paperclip and one dropped go with Keep it, onto the knowledge set line
    await P.open(`lesson:${fx.K}`, seen(`textarea[data-know-note="${fx.K}"]`));
    const note = `.cbox:has(textarea[data-know-note="${fx.K}"])`;
    await P.clip(note, `know:${fx.K}`, [P.file('how.txt', 'make test')]);
    await p.ev(`window.__drop(document.querySelector('textarea[data-know-note="${fx.K}"]').closest('.cbox'), [{ name: 'why.txt', text: 'because' }])`);
    await soon(`document.querySelectorAll('${note} .att-pill[data-pill-state="ok"]').length === 2`, "the note's two pills taken");
    await P.typeIn(`textarea[data-know-note="${fx.K}"]`, 'and make test');
    await P.tap(`[data-know="${fx.K}"][data-status="accepted"]`);
    const set = await until(() => fx.lines().find((l) => l.id === fx.K && l.op === 'set' && l.status === 'accepted'), "the lesson's set line");
    assert.deepEqual([set.owner_note, (set.files ?? []).map((f) => f.name).sort()], ['and make test', ['how.txt', 'why.txt']], 'the set line carries the note and both files');
    // the hub's thread box (kit-721): an image pasted is a pill, uploaded to the hub
    // the hub's tab is closed and the dashboard's brought to front however this ends: a tab behind another draws no frames
    const h = await P.chrome.newPage();
    try {
      const H = await laptopHub(P.later);
      for (const d of ['Page', 'Runtime']) await h.send(`${d}.enable`);
      await h.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await h.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_INIT });
      await h.send('Page.navigate', { url: H.url });
      const hs = soonIn(h, 20000);
      await hs(`document.readyState === 'complete' && typeof TL === 'object' && TL.avail === true && !document.getElementById('tl').hidden`, 'the hub and its Threads dock');
      await h.ev(`(() => { if (document.getElementById('tl-panel').hidden) document.getElementById('tl-pill').click(); document.getElementById('tl-new').click(); })()`);
      await hs(`!document.getElementById('tl-card').hidden && !!document.getElementById('tl-c-text')`, "the hub's new thread box");
      assert.equal(await h.ev(`window.__paste(document.getElementById('tl-c-text'), [{ name: 'image.png', png: true }])`), true, "the paste is the box's");
      await hs(`document.querySelectorAll('#tl-card .cbox .att-pill[data-pill-state="ok"]').length === 1`, 'the pasted image a pill, uploaded');
      assert.equal((await h.ev('window.__ups')).length, 1, 'through POST /upload');
      const stored = await until(() => { try { return fs.readdirSync(H.uploads, { recursive: true }).filter((f) => f.endsWith('image.png')); } catch { return null; } }, "the image in the hub's store");
      assert.equal(stored.length, 1, `the image stored: ${stored}`);
    } finally {
      h.close();
      await p.send('Page.bringToFront');
    }
    // Keep it drawn: the kept lesson's row has left the feed. The page holds a data read while it sends, and draws it
    // at its next read, focus move or press; drawn under the next story's aim, it moves every row below up one.
    await soon(`!document.querySelector('${ROW(`lesson:${fx.K}`)}')`, 'the kept lesson gone from the feed');
  });

  await it('QT-S5 two thread ask questions answered one at a time, each a You picked card', async () => {
    await P.toFeed();
    await P.thread(fx.T5);
    await soon(seen(ABAR(fx.Q1)), 'Q1 in the bottom');
    assert.equal(await p.ev(text(`${ABAR(fx.Q1)} .qv-head > b`)), 'Question 1 of 2');
    assert.equal(await p.ev(seen(ABAR(fx.Q2))), false, 'one at a time');
    await P.tap(`${ABAR(fx.Q1)} input[data-pick][value="US"]`);
    await P.tap(`${ABAR(fx.Q1)} button[data-answer]`);
    await soon(`${PICKED}.length === 1 && ${seen(ABAR(fx.Q2))}`, 'a You picked card, Q2 in the bottom');
    assert.deepEqual(await p.ev(PICKED), [{ q: 'Which region first?', a: 'You picked: US' }]);
    assert.equal(await p.ev(text(`${ABAR(fx.Q2)} .qv-head > b`)), 'Question 2 of 2');
    await P.tap(`${ABAR(fx.Q2)} button[data-answer]`);
    await soon(`${PICKED}.length === 2 && ${seen('#tl-c-text')} && !document.querySelector('#tl-card .qv-bar')`, 'two cards, the reply box back');
    assert.deepEqual(await p.ev(PICKED), [{ q: 'Which region first?', a: 'You picked: US' }, { q: 'Launch on a Monday?', a: 'You picked: Yes' }]);
    await until(() => fx.question(fx.Q1).status === 'answered' && fx.question(fx.Q2).status === 'answered', 'both answered in the log');
    assert.deepEqual([fx.question(fx.Q1).answer, fx.question(fx.Q2).answer], ['US', 'Yes']);
  });

  await it('QT-S6 a subject card opens its peek, the row\'s chip, and the typing dot while a reply is pending', async () => {
    await P.toFeed();
    await P.filter('inbox');
    assert.equal(await p.ev(seen(`${ROW(`thread:${fx.Tw}`)} .sj-chip[data-sj-peek]`)), true, "Tw's row shows its subject as a chip");
    await P.thread(fx.Tw);
    await P.tap('#tl-c-ctx .sj-card');
    await soon(`peekIsOpen() && DRAWER.kind === 'goal' && DRAWER.id === ${J(fx.G)}`, "the card opens the goal's peek");
    await p.ev('closeDrawer(); void 0');
    await soon(`document.getElementById('drawer').hidden`, 'the peek closed');
    // a reply pending: the dot ends the chat, and goes when the reply lands
    const dot = `(() => { const c = document.getElementById('tl-c-turns'), d = c?.querySelector('.tl-typing'); return !!d && c.lastElementChild === d && d.querySelectorAll('i').length === 3; })()`;
    assert.equal(await p.ev(`!!document.querySelector('#tl-c-turns .tl-typing')`), false, 'no dot before a reply is pending');
    fx.own(['thread', 'say', fx.Tw, 'Any news on it?']);
    fx.dt(['thread', 'show', fx.Tw]);
    fx.dt(['thread', 'working', fx.Tw]);
    await soon(dot, 'the typing dot');
    fx.dt(['thread', 'reply', fx.Tw, 'Here it is.']);
    await soon(`!document.querySelector('#tl-c-turns .tl-typing') && [...document.querySelectorAll('#tl-c-turns .tl-turn')].pop()?.textContent.includes('Here it is.')`, 'the dot gone with the reply');
  });
});
