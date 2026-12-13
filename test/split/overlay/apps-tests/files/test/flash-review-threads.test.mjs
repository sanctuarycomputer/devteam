// The review pane and threads use the flash and toast (kit-735, flash@1, test/contracts/flash.md): A1-A4.
// One scratch dashboard in headless Chrome, with a review question on a committed page and a thread. The page's
// requests go through a hook (RF below) that refuses a POST by action, holds every POST, answers one itself, fails
// the review's own read (GET /api/review), or marks a review question's pins as changed in /api/data. The agent's
// page is never asked: its bridge messages (draft, open) are handed to onBridge as the frame would send them, and a
// proposal is set with setProposal. window.open is recorded, never opened. The page's 10 s poll is never started.
// Ports: +27/+28 (pinned)
//
// Ported to the apps (kit-1539): "index.html" is the dashboard app's sources for that page: src() is the .ts and .tsx of
// apps/dashboard/src/** but views/canvas/** and views/design-system/** (pages of their own), shared/ui/** included (the
// design system's specimens drew the review pane's banner), joined, with JSX's className= read as class=; css() is the
// .css of the same files; fnText() takes the lib's `export` before a function. The poll is stopped by its function
// (f === window.load), since the build minifies its name. What the app doesn't have yet is kit-1601's (the toasts
// Answered, Sent back and Thread resolved, which need kit-732's and kit-734's press; and the #e-rv copy-back, dead
// only once press writes no e- span): those asserts are dropped or skipped, each saying so. Every other assert is main's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';

const APP = fileURLToPath(new URL('../apps/dashboard/src/', import.meta.url));
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
// index.html's page: the app's sources but the canvas's and the design system's pages
const FILES = walk(APP).filter((f) => !/[\\/]views[\\/](?:canvas|design-system)[\\/]/.test(f)).sort();
const src = () => FILES.filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\bclassName=/g, 'class=');
const J = JSON.stringify;
// a top-level function's text in index.html, to its closing brace at column 0
const fnText = (name) => { const s = src(); const i = s.search(new RegExp(`^(?:export )?(?:async )?function ${name}\\(`, 'm')); assert.ok(i >= 0, `${name} in index.html`); return s.slice(i, s.indexOf('\n}\n', i) + 2); };
// the page's CSS files, joined
const css = () => FILES.filter((f) => /\.css$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const RATE = ['--stake', '1', '--urgency', '1'];
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n';

const RF = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { return f && f === window.load && ms === 10000 ? 0 : si.call(this, f, ms, ...a); };
  const f0 = window.fetch;
  const S = window.__rf = { refuse: {}, ok: {}, hold: null, reviewFail: null, changed: [], posts: [], opened: [] };
  window.open = (u) => { S.opened.push(String(u)); return null; };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    const m = /^\\/api\\/([a-z-]+)/.exec(url);
    if (method === 'POST' && m) {
      S.posts.push(m[1]);
      if (S.hold) await S.hold;
      if (Object.hasOwn(S.refuse, m[1])) return json(400, { error: S.refuse[m[1]] });
      if (Object.hasOwn(S.ok, m[1])) return json(200, S.ok[m[1]]);
    }
    if (method === 'GET' && m && m[1] === 'review' && S.reviewFail) return json(S.reviewFail.status, { error: S.reviewFail.error });
    const r = await f0(u, o);
    if (method === 'GET' && url.startsWith('/api/data') && S.changed.length && r.ok) {
      const j = await r.json();
      for (const q of j.questions || []) if (S.changed.includes(q.id)) q.result_status = 'changed';
      return new Response(JSON.stringify(j), { status: r.status, headers: new Headers(r.headers) });
    }
    return r;
  };
})();`;
const SHOWN = "flashState().list().map((e) => ({ key: e.key, tone: e.tone, text: e.text, detail: e.detail, at: e.at, clears: e.clears, action: e.action?.label ?? null }))";
const one = (key) => `(${SHOWN}).find((e) => e.key === ${J(key)}) ?? null`;
const gone = (key) => `!(${SHOWN}).some((e) => e.key === ${J(key)}) && !document.querySelector(${J(`[data-key="${key}"]`)})`;
const bar = (key, zone = '#flashes') => `${zone} [data-key="${key}"]`;
// the bar is on screen and on top: what a click at its centre hits is in it (not the review pane over it)
const seen = (key) => `(() => { const b = document.querySelector(${J(`[data-key="${key}"]`)}); if (!b) return false; const r = b.getBoundingClientRect(); if (!r.width || !r.height) return false; const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); })()`;

test('flash review A4: no .banner rule or class is left in index.html', () => {
  const c = css();
  // .down-banner and .rv-preview-banner are other classes; only the bare .banner selector counts
  assert.deepEqual(c.match(/(?<![\w-])\.banner\b(?!-)[^{]*\{/g) ?? [], [], 'no .banner rule');
  assert.equal(/class="(?:[^"]* )?banner(?: [^"]*)?"/.test(src()), false, 'no element drawn with class banner');
  assert.equal(/id="rv-link"/.test(src()), false, 'no #rv-link');
  assert.deepEqual(FILES.filter((f) => /[\\/]shared[\\/]ui[\\/]banner(?:\.specimens)?\.tsx$/.test(f)), [], 'no banner component or specimens (kit-1539)');
});

// kit-1539 (spec-1 F1, F4): the link bar's click handlers and its .rv-link rules are gone too, and the pane's top is
// under the page bar and the flash zone, as kit-735 set it (index.html's css-review)
test('flash review A4: #rv-link\'s click handlers and .rv-link rules are gone, and the pane opens under the page bar and the flash zone (kit-1539)', () => {
  assert.equal(/data-rv-link-(?:ok|close)/.test(src()), false, 'no data-rv-link-* handler or attribute');
  assert.deepEqual(css().match(/(?<![\w-])\.rv-link\b[^{]*\{/g) ?? [], [], 'no .rv-link rule');
  assert.match(css(), /#review-view:not\(\[hidden\]\) \{ position: fixed; top: calc\(var\(--bar-h, 49px\) \+ var\(--flash-h, 0px\)\);/, 'the pane\'s top is under the page bar and the flash zone');
});

test("flash review A1: the review pane's Answer writes no 'saving…'", () => {
  assert.equal(/saving…/.test(fnText('reviewAnswer')), false, "no 'saving…' in reviewAnswer");
});

test("flash review A1: the review pane's Send back writes no 'saving…'", () => {
  assert.equal(/saving…/.test(fnText('reviewDecline')), false, "no 'saving…' in reviewDecline");
});

// kit-732 final-1 F5 (ruling m-20261211-051128320): press no longer writes e- spans, so the copy-back is dead
test('flash review A1: Send back has no #e-rv copy-back', { skip: 'kit-1601: the app\'s press still writes #e-rv (kit-732 unported), so the copy-back is live' }, () => {
  assert.equal(/\$\('e-rv'\)\?\.textContent/.test(fnText('reviewDecline')), false, 'no copy-back from #e-rv');
});

test('flash review: the review pane and threads on a scratch dashboard', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-review-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 27), DEVTEAM_PORT_BASE: String(PORTS + 28), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-review');
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const first = (args, role) => dt(args, role).split('\n')[0].trim();
  // every line of the project's run log (its .jsonl files)
  const logLines = () => { const out = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.jsonl')) for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l.trim()) { try { out.push(JSON.parse(l)); } catch {} } } }; walk(path.join(root, 'docs/devteam/run')); return out; };
  fs.mkdirSync(path.join(root, 'review'), { recursive: true });
  fs.writeFileSync(path.join(root, 'review/page.html'), PAGE);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root, stdio: 'pipe' });
  git('add', 'review/page.html');
  git('commit', '-qm', 'a review page');
  const review = (q) => first(['ask', '--kind', 'review', '--question', q, '--ref', 'main', '--page', 'review/page.html', ...RATE]);
  // R1 answered, R2 sent back, R3 its drafts and link, R4 its read failing, R5 changed; R6 and R7 answered and sent
  // back with a not-on-disk flash showing
  const [R1, R2, R3, R4, R5, R6, R7] = ['Answer me?', 'Send me back?', 'Save me?', 'Load me?', 'Changed?', 'Answer me on disk?', 'Send me back on disk?'].map(review);
  // a thread to resolve: the owner's, with the supervisor's answer
  const T = /\bt-[A-Za-z0-9_-]+/.exec(first(['thread', 'new', 'Hello there', '--title', 'A talk'], null))?.[0] ?? '';
  dt(['thread', 'reply', T, 'Hello back.']);
  for (const id of [R1, R2, R3, R4, R5, R6, R7, T]) assert.match(id, /^[A-Za-z0-9_-]+$/, 'an id fits in a selector as is');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  // no slide: a bar opening from height 0 moves its buttons under a click aimed at them (flash@1 § Motion)
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: RF });
  const soon = soonIn(p, 20000, () => dash.out());
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview` });
  await soon(`document.readyState === 'complete' && !!DATA`, 'the page');

  // every toast, in order, from here on
  await p.ev('window.__toasts = []; window.__toast0 = toast; toast = (text, o) => { window.__toasts.push(o?.undo ? `${text} · ${o.undo.label || "Undo"}` : text); window.__lastToast = { text, o }; return window.__toast0(text, o); }; true');
  // a control pressed once it is what a click at its centre hits and has held still over two polls
  const press = async (sel) => {
    await p.ev('window.__at = null; true');
    await soon(`(() => { const b = document.querySelector(${J(sel)}); if (!b || b.disabled) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; return still && !!e && b.contains(e); })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  const settled = () => soon('SAVING === 0', 'every press ended');
  // a hold a failed check left on is let go first, so one red check never stalls the rest
  const reset = async () => { await p.ev("window.__let?.(); Object.assign(window.__rf, { refuse: {}, ok: {}, hold: null, reviewFail: null, changed: [], opened: [] }); window.__toasts = []; unflash('press:*'); unflash('review-*'); true"); await settled(); };
  // a review open, its bar drawn
  const openRv = async (q) => {
    await p.ev(`location.hash = ${J(`#review/${q}`)}; true`);
    await soon(`RV?.qid === ${J(q)} && !!RV.info && !document.getElementById('rv-panel').hidden && !!document.querySelector('#rv-actions [data-rv-answer]')`, `${q}'s review`);
  };
  const closeRv = async () => { await p.ev("location.hash = '#overview'; true"); await soon('!RV', 'the review closed'); };
  // the result the page would propose: this question, this page's hash
  const propose = (q) => p.ev(`setProposal({ v: 1, question: ${J(q)}, review_sha256: RV.info.review.page.sha256 }).then(() => true)`);
  const noSaving = "!/saving…/.test(document.getElementById('review-view').textContent)";

  // the 'Answered' toast is kit-1601's: the app's press and answerPress take no saved yet (kit-732, kit-734 unported), so no toast
  await t.test("flash review A1: Answer writes no 'saving…' in the review bar, and toasts nothing before the server says yes", async () => {
    await reset();
    await openRv(R1);
    await propose(R1);
    await soon("!document.querySelector('[data-rv-answer]').disabled", 'Answer enabled');
    await p.ev('window.__rf.hold = new Promise((r) => { window.__let = r; }); true');
    await press('[data-rv-answer]');
    await soon("window.__rf.posts.includes('review-answer') && SAVING > 0", 'the answer on its way');
    assert.equal(await p.ev(noSaving), true, "no 'saving…' in the review bar while it is on its way");
    assert.deepEqual(await p.ev('window.__toasts'), [], 'no toast before the server says yes');
    await p.ev('window.__let(); window.__rf.hold = null; true');
    await settled();
    await soon('RV?.readonly === true', 'answered, the record open');
    assert.equal(await p.ev(noSaving), true, "no 'saving…' after");
    await closeRv();
  });

  // the 'Sent back' toast is kit-1601's: the app's press and answerPress take no saved yet (kit-732, kit-734 unported), so no toast
  await t.test("flash review A1: Send back writes no 'saving…' in the review bar", async () => {
    await reset();
    await openRv(R2);
    await press('[data-rv-decline-open]');
    await p.ev(`(() => { const f = document.getElementById('rv-decline-note'); f.value = 'Redraw the header'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await p.ev('window.__rf.hold = new Promise((r) => { window.__let = r; }); true');
    await press('[data-rv-decline]');
    await soon("window.__rf.posts.includes('answer') && SAVING > 0", 'the send-back on its way');
    assert.equal(await p.ev(noSaving), true, "no 'saving…' in the review bar while it is on its way");
    await p.ev('window.__let(); window.__rf.hold = null; true');
    await settled();
    await soon('RV?.readonly === true', 'sent back, the record open');
    assert.equal(await p.ev(noSaving), true, "no 'saving…' after");
    await closeRv();
  });

  // the read-only record the pane reopens to saves no draft, so nothing else would clear it
  const diskFails = async () => {
    await p.ev(`window.__rf.refuse['review-draft'] = 'the disk is full'; onBridge({ type: 'draft', state: { n: 9 } }); pushDraft(RV).then(() => true)`);
    await soon(one('review-disk'), 'a not-on-disk flash');
    await p.ev(`delete window.__rf.refuse['review-draft']; true`);
    // and a link request still waiting (final-1 F1): it is about the draft's page, not the record's
    await p.ev(`onBridge({ type: 'open', href: 'https://example.com/r' }); true`);
    await soon(one('review-link'), 'a link flash');
  };
  await t.test('flash review A1: an answer the server took drops the not-on-disk flash and the link request', async () => {
    await reset();
    await openRv(R6);
    await diskFails();
    await propose(R6);
    await press('[data-rv-answer]');
    await settled();
    await soon('RV?.readonly === true', 'answered, the record open');
    await soon(gone('review-disk'), 'the not-on-disk flash gone with the draft');
    await soon(gone('review-link'), 'the link request gone with the draft');
    await closeRv();
  });

  await t.test('flash review A1: a send-back the server took drops the not-on-disk flash and the link request', async () => {
    await reset();
    await openRv(R7);
    await diskFails();
    await press('[data-rv-decline-open]');
    await p.ev(`(() => { const f = document.getElementById('rv-decline-note'); f.value = 'Redraw it'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await press('[data-rv-decline]');
    await settled();
    await soon('RV?.readonly === true', 'sent back, the record open');
    await soon(gone('review-disk'), 'the not-on-disk flash gone with the draft');
    await soon(gone('review-link'), 'the link request gone with the draft');
    await closeRv();
  });

  await t.test('flash review A1: a draft not on disk shows a warning flash, seen over the review pane, and the bar line no longer says it', async () => {
    await reset();
    await openRv(R3);
    await p.ev(`window.__rf.refuse['review-draft'] = 'the disk is full'; true`);
    await p.ev(`onBridge({ type: 'draft', state: { n: 1 } }); pushDraft(RV).then(() => true)`);
    const e = await soon(one('review-disk'), 'the not-on-disk flash');
    await soon(seen('review-disk'), 'the bar seen over the review pane');
    assert.equal(e.tone, 'warning', 'a warning');
    assert.match(`${e.text} ${e.detail ?? ''}`, /not on disk/i, 'it says not on disk');
    assert.match(`${e.text} ${e.detail ?? ''}`, /the disk is full/, "with the server's reason");
    assert.equal(await p.ev(`/not on disk/.test(document.getElementById('rv-saved').textContent)`), false, "the bar's state line no longer says it");
  });

  await t.test("flash review A1: closing the review clears its flashes (closeReview unflashes review-*)", async () => {
    await reset();
    await openRv(R3);
    await p.ev(`window.__rf.refuse['review-draft'] = 'the disk is full'; onBridge({ type: 'draft', state: { n: 4 } }); pushDraft(RV).then(() => true)`);
    await soon(one('review-disk'), 'a not-on-disk flash');
    await p.ev(`onBridge({ type: 'open', href: 'https://example.com/z' }); true`);
    await soon(one('review-link'), 'a link flash too');
    await closeRv();
    await soon(`${gone('review-disk')} && ${gone('review-link')}`, 'both gone with the review');
  });

  await t.test('flash review A1: the next save that reaches the disk clears the not-on-disk flash', async () => {
    await reset();
    await openRv(R3);
    await p.ev(`window.__rf.refuse['review-draft'] = 'the disk is full'; onBridge({ type: 'draft', state: { n: 3 } }); pushDraft(RV).then(() => true)`);
    await soon(one('review-disk'), 'the not-on-disk flash');
    await p.ev(`delete window.__rf.refuse['review-draft']; onBridge({ type: 'draft', state: { n: 2 } }); pushDraft(RV).then(() => true)`);
    await soon(gone('review-disk'), 'cleared by a save that reached the disk');
    await soon(`/on disk/.test(document.getElementById('rv-saved').textContent)`, "the bar's state line says on disk");
  });

  await t.test('flash review A2: the page asking to open a link shows an info flash with Open it, and no #rv-link banner', async () => {
    await reset();
    await p.ev(`onBridge({ type: 'open', href: 'https://example.com/a/b' }); true`);
    const e = await soon(one('review-link'), 'the link flash');
    await soon(seen('review-link'), 'the bar seen over the review pane');
    assert.deepEqual({ tone: e.tone, action: e.action }, { tone: 'info', action: 'Open it' });
    assert.match(`${e.text} ${e.detail ?? ''}`, /example\.com/, 'it names the site');
    assert.equal(await p.ev(`!!document.querySelector('#rv-link:not([hidden]), .banner')`), false, 'no #rv-link banner');
    assert.deepEqual(await p.ev('window.__rf.opened'), [], 'nothing opened before the owner says so');
  });

  await t.test('flash review A2: × closes the link flash and opens nothing', async () => {
    await press(`${bar('review-link')} [data-fl="x"]`);
    await soon(gone('review-link'), 'closed');
    assert.deepEqual(await p.ev('window.__rf.opened'), [], 'nothing opened');
  });

  await t.test("flash review A2: Open it opens the link and toasts 'Opened <host>'", async () => {
    await p.ev(`window.__toasts = []; onBridge({ type: 'open', href: 'https://example.com/a/b' }); true`);
    await soon(one('review-link'), 'the link flash again, a new request');
    await press(`${bar('review-link')} [data-fl="run"]`);
    await soon(gone('review-link'), 'the flash gone');
    assert.deepEqual(await p.ev('window.__rf.opened'), ['https://example.com/a/b'], 'opened once');
    await soon('window.__toasts.length > 0', 'a toast');
    assert.deepEqual(await p.ev('window.__toasts'), ['Opened example.com'], "exactly 'Opened example.com'");
    await closeRv();
  });

  await t.test('flash review A2: at 800 px wide (the subgrid layout) the link flash is seen over the review pane too', async () => {
    await reset();
    await p.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 900, deviceScaleFactor: 1, mobile: false });
    try {
      await openRv(R3);
      await p.ev(`onBridge({ type: 'open', href: 'https://example.org/n' }); true`);
      await soon(one('review-link'), 'the link flash');
      await soon(seen('review-link'), 'the bar seen over the review pane');
      await closeRv();
    } finally {
      await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    }
  });

  await t.test('flash review A1: /api/review failing shows an error flash with Retry, cleared by a good read', async () => {
    await reset();
    await p.ev(`window.__rf.reviewFail = { status: 500, error: 'the review route broke' }; location.hash = ${J(`#review/${R4}`)}; true`);
    const e = await soon(one('review-load'), 'the load flash');
    await soon(seen('review-load'), 'the bar seen over the review pane');
    assert.deepEqual({ tone: e.tone, action: e.action }, { tone: 'error', action: 'Retry' });
    assert.match(`${e.text} ${e.detail ?? ''}`, /the review route broke/, "with the route's error");
    assert.equal(await p.ev(`[...document.querySelectorAll('#rv-head .err')].some((x) => /the review route broke/.test(x.textContent))`), false, 'no red line in the head');
    await p.ev('window.__rf.reviewFail = null; true');
    await press(`${bar('review-load')} [data-fl="run"]`);
    await soon(`RV?.qid === ${J(R4)} && !!RV.info`, 'the review read');
    await soon(gone('review-load'), 'cleared by the good read');
    await closeRv();
  });

  await t.test("flash review A2: 'The page or data changed' on the card and in the pane's head is a plain state line, not a .banner", async () => {
    await reset();
    await p.ev(`window.__rf.changed = [${J(R5)}]; load({ force: true }).then(() => true)`);
    await p.ev(`location.hash = ${J(`#overview?th=inbox&i=${R5}`)}; true`);
    const card = await soon(`(() => { const x = [...document.querySelectorAll(${J(`[data-qcard="${R5}"]`)})].flatMap((c) => [...c.querySelectorAll('*')]).find((el) => el.children.length === 0 && /The page or data changed/.test(el.textContent)); return x ? { cls: x.className, banner: !!x.closest('.banner') } : false; })()`, "the card's line");
    assert.deepEqual({ err: /\berr\b/.test(card.cls), banner: card.banner }, { err: true, banner: false }, "the card's line: plain, in its tone");
    await p.ev("thGo({ th: null, t: null }); true");
    await openRv(R5);
    await p.ev(`RV.info = { ...RV.info, result_status: 'changed', files: RV.info.files.map((f) => ({ ...f, status: 'changed' })) }; renderReviewHead(); true`);
    const head = await soon(`(() => { const x = [...document.querySelectorAll('#rv-head *')].find((el) => /The page or data changed/.test(el.textContent) && ![...el.children].some((c) => /The page or data changed/.test(c.textContent))); return x ? { cls: x.className, banner: !!x.closest('.banner') || x.classList.contains('banner') } : false; })()`, "the head's line");
    assert.deepEqual({ err: /\berr\b/.test(head.cls), banner: head.banner }, { err: true, banner: false }, "the head's line: plain, in its tone");
    await closeRv();
  });

  // the thread T, open in the panel
  const openT = async () => {
    await p.ev(`void (location.hash = ${J(`#overview?th=threads&t=${T}`)})`);
    await soon(`TL.open === ${J(T)} && !document.getElementById('tl-card').hidden && !!document.querySelector('#tl-card [data-tl-send]')`, 'the thread open');
  };
  const type = (words) => p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.focus(); f.value = ${J(words)}; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

  await t.test('flash review A4: field checks in the thread card (bytes, empty, quotation marks) still show in #e-tl, with no flash', async () => {
    await reset();
    await openT();
    const n = await p.ev('window.__rf.posts.length');
    const checkOf = async (words) => {
      await type(words);
      await p.ev("document.getElementById('e-tl').textContent = ''; tlSend(); true");
      return p.ev("document.getElementById('e-tl').textContent");
    };
    assert.match(await checkOf('x'.repeat(2001)), /\S/, 'past 2,000 bytes: a line in #e-tl');
    assert.match(await checkOf('"'.repeat(1901)), /\S/, 'quotation marks past the encoded cap: a line in #e-tl');
    assert.equal(await checkOf('   '), '', 'empty: nothing said');
    assert.equal(await p.ev('window.__rf.posts.length'), n, 'nothing posted');
    assert.deepEqual(await p.ev(`(${SHOWN}).filter((e) => e.key.startsWith('press:tl:'))`), [], 'no flash for a field check');
    await type('');
  });

  await t.test("flash review A3: a thread send toasts nothing (its card says what became of it)", async () => {
    await reset();
    await openT();
    await type('One more thing');
    await press('#tl-card [data-tl-send]');
    await settled();
    // its card's own line says what became of it ("Sent." where a pane took it; none does on this scratch box)
    await soon(`TL.pend.every((x) => x.confirmed) && /One more thing/.test(document.getElementById('tl-card').textContent)`, 'the turn in the card, confirmed');
    // the card says what became of it: "Sent." where a pane took it; this scratch box has none, so its no-pane words
    await soon(`/Sent\\.|Sent; the supervisor will read it|Not delivered: no supervisor terminal took it/.test(document.getElementById('tl-card').textContent)`, "the card's own state line");
    assert.deepEqual(await p.ev('window.__toasts'), [], 'no toast');
  });

  await t.test("flash review A3: resolving toasts 'Thread resolved · Undo', and Undo reopens it by the Reopen route", { skip: 'kit-1601: kit-735\'s tlAct toast is ported with the threads\' toasts' }, async () => {
    await reset();
    await openT();
    await press('#tl-card [data-tl-resolve]');
    await p.ev(`(() => { const f = document.getElementById('tl-outcome'); f.value = 'Talked it through'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await press('#tl-card [data-tl-resolve-go]');
    await settled();
    await soon('window.__toasts.length > 0', 'a toast');
    assert.deepEqual(await p.ev('window.__toasts'), ['Thread resolved · Undo'], "exactly 'Thread resolved · Undo'");
    await soon(`TL.threads.find((x) => x.id === ${J(T)})?.status === 'resolved'`, 'resolved');
    const before = await p.ev("window.__rf.posts.filter((x) => x === 'thread-reopen').length");
    await press('#toasts [data-toast="undo"]');
    await settled();
    await soon(`TL.threads.find((x) => x.id === ${J(T)})?.status === 'open'`, 'open again');
    assert.equal(await p.ev("window.__rf.posts.filter((x) => x === 'thread-reopen').length"), before + 1, 'one thread-reopen post');
    // the owner's resolve, then the owner's reopen: the thread set open again by the owner, after it
    const mine = logLines().filter((l) => l.id === T || l.subject === `thread:${T}`);
    const resolvedAt = mine.filter((l) => l.kind === 'thread-resolved' && l.by === 'owner').map((l) => l.at).sort().pop();
    assert.ok(resolvedAt, `the log has the owner's resolve: ${J(mine.slice(-3))}`);
    assert.ok(mine.some((l) => l.type === 'thread' && l.op === 'set' && l.by === 'owner' && l.status === 'open' && l.at > resolvedAt), `the log has the owner's reopen after it: ${J(mine.slice(-3))}`);
  });

  await t.test("flash review A3: a thread whose first words weren't saved shows its refusal (the press flash) with Open, the Send queued behind them beside it (kit-1614), the draft put back", { skip: 'kit-1601: the app\'s press raises no Not saved flash yet (kit-732 unported)' }, async () => {
    await reset();
    await p.ev("thGo({ th: null, t: null }); true");
    await p.ev("document.querySelector('[data-tl-new]').click(); true");
    await soon(`!document.getElementById('tl-card').hidden && !!document.getElementById('tl-c-text') && !TL.open`, 'a new draft');
    await p.ev(`Object.assign(window.__rf, { refuse: { 'thread-new': 'the log is busy' }, hold: new Promise((r) => { window.__let = r; }) }); true`);
    await type('First words');
    await press('#tl-card [data-tl-send]');
    await soon("String(TL.open).startsWith('pending-')", 'the pending thread');
    await type('Second words');
    await press('#tl-card [data-tl-send]');
    await p.ev('window.__let(); window.__rf.hold = null; true');
    await settled();
    const shown = await p.ev(`(${SHOWN}).filter((e) => e.key.startsWith('press:tl:'))`);
    // kit-1614: the first words' refusal keeps its own reason, and the Send queued behind them says why it wasn't sent, beside it
    assert.equal(shown.length, 2, `two flashes: ${J(shown)}`);
    assert.ok(shown.some((e) => e.text === 'Not saved: the log is busy'), `the first words' own reason: ${J(shown)}`);
    assert.ok(shown.some((e) => /the thread wasn't started/.test(e.text)), `the queued Send's own message: ${J(shown)}`);
    for (const e of shown) assert.deepEqual({ tone: e.tone, action: e.action }, { tone: 'error', action: 'Open' });
    // raised in that order (the first Send's reason, then the queued Send's), and the reason never replaced: it keeps the first Send's key
    const raised = await p.ev("flashState().list().filter((e) => e.key.startsWith('press:tl:')).sort((a, b) => a.seq - b.seq).map((e) => ({ key: e.key, text: e.text }))");
    assert.equal(raised[0].text, 'Not saved: the log is busy', `the reason first: ${J(raised)}`);
    assert.match(raised[1].text, /the thread wasn't started/, `then the queued Send's: ${J(raised)}`);
    assert.match(raised[0].key, /^press:tl:pending-\d+$/, `the reason under the first Send's own key: ${J(raised)}`);
    assert.equal(await p.ev(`document.querySelectorAll('#flashes .flash, #th-flashes .flash').length`), 1, 'one bar');
    const box = await p.ev("document.getElementById('tl-c-text')?.value ?? ''");
    assert.match(box, /First words/, 'the first words put back');
    assert.match(box, /Second words/, 'the second words put back');
  });
});
