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
// (f === window.load), since the build minifies its name. Every assert is main's
// (the toasts and the #e-rv copy-back check since kit-1601, the refused first words' flashes since kit-1670), but for
// the two kit-1539 adds and A3's report asserts, which are A3r's.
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
  const S = window.__rf = { refuse: {}, ok: {}, hold: null, reviewFail: null, changed: [], posts: [], opened: [], reports: [], flushers: 0, late: 0 };
  // a data read that works, and a failure report the server takes, each send what waits in the tab
  // (flushFailures); so does a press that worked, and reset() has waited for those. S.flushers: how many of the
  // first two are under way, each until a turn after the page has its answer
  const over = () => setTimeout(() => { S.flushers--; }, 0);
  const counted = async (get) => {
    S.flushers++;
    try { return await get(); } catch (e) { over(); throw e; }
  };
  window.open = (u) => { S.opened.push(String(u)); return null; };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    const m = /^\\/api\\/([a-z-]+)/.exec(url);
    // the page's failure reports (for the box's operator) are kept apart from the owner's posts, and reach the server
    if (method === 'POST' && m && m[1] === 'action-failure') { S.reports.push(JSON.parse(o.body)); const r = await counted(() => f0(u, o)); over(); return r; }
    if (method === 'POST' && m) {
      S.posts.push(m[1]);
      if (S.hold) await S.hold;
      if (Object.hasOwn(S.refuse, m[1])) return json(400, { error: S.refuse[m[1]] });
      if (Object.hasOwn(S.ok, m[1])) return json(200, S.ok[m[1]]);
    }
    if (method === 'GET' && m && m[1] === 'review' && S.reviewFail) return json(S.reviewFail.status, { error: S.reviewFail.error });
    if (method === 'GET' && url.startsWith('/api/data')) {
      // S.late: this many calls from now, one read is answered 300 ms late
      const late = S.late > 0 && --S.late === 0;
      const r = await counted(async () => {
        const got = await f0(u, o);
        if (late) await new Promise((ok) => setTimeout(ok, 300));
        if (!S.changed.length || !got.ok) return got;
        const j = await got.json();
        for (const q of j.questions || []) if (S.changed.includes(q.id)) q.result_status = 'changed';
        return new Response(JSON.stringify(j), { status: got.status, headers: new Headers(got.headers) });
      });
      // the page takes the answer by its text(), then goes on in the same turn (boot.ts, loadNow)
      const text = r.text.bind(r);
      r.text = async () => { try { return await text(); } finally { over(); } };
      return r;
    }
    return f0(u, o);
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
test('flash review A1: Send back has no #e-rv copy-back', () => {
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

  await t.test("flash review A1: Answer toasts 'Answered', never 'Saved' as well, with no 'saving…' in the review bar", async () => {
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
    await soon('window.__toasts.length > 0', 'a toast');
    assert.deepEqual(await p.ev('window.__toasts'), ['Answered'], "exactly 'Answered'");
    assert.equal(await p.ev(noSaving), true, "no 'saving…' after");
    await closeRv();
  });

  await t.test("flash review A1: Send back toasts 'Sent back', never 'Saved' as well, with no 'saving…' in the review bar", async () => {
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
    await soon('window.__toasts.length > 0', 'a toast');
    assert.deepEqual(await p.ev('window.__toasts'), ['Sent back'], "exactly 'Sent back'");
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
    await soon(`window.__toasts.includes('Answered') && RV?.readonly === true`, 'answered, the record open');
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
    await soon(`window.__toasts.includes('Sent back') && RV?.readonly === true`, 'sent back, the record open');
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

  await t.test("flash review A3: resolving toasts 'Thread resolved · Undo', and Undo reopens it by the Reopen route", async () => {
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

  await t.test("flash review A3: a thread whose first words weren't saved shows its refusal (the press flash) with Open, the Send queued behind them beside it (kit-1614), the draft put back", async () => {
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

  // kit-1706: A3's steps and main's report asserts (main :413-431), a subtest of their own since A3 was skipped until
  // the app had kit-1614's flashes (kit-1670)
  await t.test("failure reports A3r: a thread whose first words weren't saved, and the Send queued behind them, are each reported with nothing the owner or the server said", async () => {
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
    // each failure is reported for the box's operator, with nothing the server or the owner said: the refused
    // thread-new by its status alone, and the second Send, refused before it went, with the first one's id as its cause
    await soon('window.__rf.reports.length >= 2', 'two failure reports');
    const reports = await p.ev('window.__rf.reports');
    const { at: at1, client: sent1, ...first } = reports.find((x) => x.action === 'thread-new') ?? {};
    const { at: at2, client: sent2, ...follow } = reports.find((x) => x.action === 'thread-say') ?? {};
    assert.match(`${sent1} ${sent2}`, /^c-[0-9a-f]{32} c-[0-9a-f]{32}$/, JSON.stringify(reports));
    assert.match(first.id, /^pending-\d+$/);
    assert.deepEqual({ ...first, id: null }, { action: 'thread-new', status: 400, id: null }, 'its status, and no message');
    assert.deepEqual({ ...follow, id: null }, { action: 'thread-say', message: 'not sent: the thread it was for was never started', cause: sent1, id: null }, "the follow-on carries the first Send's id");
    assert.ok(at1 && at2);
    assert.doesNotMatch(JSON.stringify(reports), /First words|Second words|log is busy/);
    // and the server kept them, the follow-on read as after the first
    const kept = path.join(root, 'docs/devteam/run/action-failures.jsonl');
    for (let i = 0; i < 100 && !(fs.existsSync(kept) && /cause/.test(fs.readFileSync(kept, 'utf8'))); i++) await new Promise((r) => setTimeout(r, 100));
    const said = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'failures'], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'operator' }, encoding: 'utf8' });
    assert.equal(said.status, 0, said.stderr);
    assert.match(said.stdout, /page \S+ thread-say - .*: not sent: the thread it was for was never started \(after c-[0-9a-f]{32}: the page saw a 400\)$/m, said.stdout);
    assert.ok(fs.existsSync(kept));
  });

  await t.test("failure reports: a report the server can't take waits for this project and person, and is dropped when either changes", async () => {
    await reset();
    const Q = 'devteam:action-failures';
    const queued = () => p.ev(`JSON.parse(sessionStorage.getItem(${J(Q)}) || 'null')`);
    await soon('!!presence.you()?.id && !!DATA?.project', 'the page knows its project and person');
    // A read of the page's data that works sends what waits, as it should, and so does a report the server takes.
    // One still under way, or a read presence asks for, could do that between two steps here: those under way are
    // waited out, and new reads held until the end (and then go on). `loading` alone doesn't say: two forced reads
    // behind one start together, and the first to end clears it. So on every run one of two is made late (kit-2010).
    const under = await p.ev(`(async () => {
      const end = Date.now() + 20000;
      const quiet = async () => {
        while (loading || window.__rf.flushers) {
          if (Date.now() > end) throw new Error('after 20 s the page still has requests under way: loading ' + !!loading + ', flushers ' + window.__rf.flushers);
          await new Promise((r) => setTimeout(r, 10));
        }
      };
      await quiet();
      window.__rf.late = 2;
      load(); load({ force: true }); load({ force: true });
      await quiet();
      const f = window.fetch;
      const held = new Promise((r) => { window.__readsGo = () => { window.fetch = window.__f1 = f; r(); }; });
      window.fetch = window.__f1 = (u, o) => (String(u).startsWith('/api/data') ? held.then(() => f(u, o)) : f(u, o));
      // a request that ended has been counted down by now; the late one has not
      await new Promise((r) => setTimeout(r, 50));
      return window.__rf.flushers;
    })()`);
    try {
      assert.equal(under, 0, 'a request that can empty the queue is still under way');
      // the server out of reach: the report waits in the tab, the newest 20 of them
      const down = `window.__f1 ??= window.fetch; window.fetch = (u, o) => /action-failure/.test(String(u)) ? (window.__tries = (window.__tries || 0) + 1, Promise.reject(new TypeError('Failed to fetch'))) : window.__f1(u, o); window.__tries = 0;`;
      const up = `window.__f1 ??= window.fetch; window.fetch = (u, o) => { if (/action-failure/.test(String(u))) { (window.__sent ??= []).push(JSON.parse(o.body)); return Promise.resolve(new Response('{"ok":true}', { status: 200 })); } return window.__f1(u, o); }; window.__sent = [];`;
      await p.ev(`(() => { ${down} for (let i = 0; i < 23; i++) reportFailure({ action: 'a-' + i }); return true; })()`);
      await soon(`window.__tries >= 23 && JSON.parse(sessionStorage.getItem(${J(Q)}) || '{}').items?.length === 20`, 'twenty waiting');
      // (all of one moment, so in no order)
      assert.deepEqual((await queued()).items.map((x) => x.action).sort((x, y) => x.slice(2) - y.slice(2)), Array.from({ length: 20 }, (_, i) => `a-${i + 3}`), 'the newest twenty');
      // the next request that works takes them all, once
      await p.ev(`(() => { ${up} flushFailures(); flushFailures(); return true; })()`);
      assert.deepEqual([(await p.ev('window.__sent.map((x) => x.action)')).length, await queued()], [20, null]);
      // another person's, or another project's, is dropped, never sent as this one's; nor added to
      for (const at of [1, 2]) {
        await p.ev(`(() => { ${up} const w = JSON.parse(failWho().key); w[${at}] = 'someone-else'; sessionStorage.setItem(${J(Q)}, JSON.stringify({ who: JSON.stringify(w), items: [{ action: 'theirs' }] })); flushFailures(); return true; })()`);
        assert.deepEqual([await p.ev('window.__sent'), await queued()], [[], null], 'dropped');
        await p.ev(`(() => { const w = JSON.parse(failWho().key); w[${at}] = 'someone-else'; sessionStorage.setItem(${J(Q)}, JSON.stringify({ who: JSON.stringify(w), items: [{ action: 'theirs' }] })); failQueue({ action: 'mine' }); return true; })()`);
        assert.deepEqual((await queued()).items, [{ action: 'mine' }]);
      }
      // before the page knows who it is, the queue is left as it is
      await p.ev(`(() => { ${up} window.__you = presence.you; presence.you = () => null; flushFailures(); presence.you = window.__you; return true; })()`);
      assert.deepEqual([await p.ev('window.__sent'), (await queued()).items], [[], [{ action: 'mine' }]]);
      // and a report made then waits in memory, not dropped, and goes once the page knows
      await p.ev(`(async () => { ${down} window.__you = presence.you; presence.you = () => null; reportFailure({ action: 'held' }); await new Promise((r) => setTimeout(r, 300)); return true; })()`);
      assert.deepEqual((await queued()).items, [{ action: 'mine' }], 'not in the tab\'s queue: no one to key it to yet');
      await p.ev(`(async () => { presence.you = window.__you; ${up} await flushFailures(); return true; })()`);
      assert.deepEqual([(await p.ev('window.__sent.map((x) => x.action)')).sort(), await queued()], [['held', 'mine'], null]);
      // a 403 that never goes away: tried three times, then dropped
      await p.ev(`(async () => { window.fetch = (u, o) => /action-failure/.test(String(u)) ? (window.__barred = (window.__barred || 0) + 1, Promise.resolve(new Response('{}', { status: 403 }))) : window.__f1(u, o); failQueue({ action: 'barred' }); for (let i = 0; i < 5; i++) await flushFailures(); return true; })()`);
      assert.deepEqual([await p.ev('window.__barred'), await queued()], [3, null]);
    } finally { await p.ev(`sessionStorage.removeItem(${J(Q)}); window.__readsGo(); true`); }
  });

  // what the box's gateway answers itself (a dashboard restarting, a sign-in that ended, an upload it refuses)
  // reaches no dashboard: only the page's report says it happened
  const file = path.join(root, 'docs/devteam/run/action-failures.jsonl');
  const failures = (...a) => { const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'failures', ...a], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'operator' }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n'); };
  const failedSends = () => { const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'machine', 'status', '--in', path.dirname(root)], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'operator' }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return /failed-sends=(\S+)/.exec(r.stdout)?.[1] ?? r.stdout; };
  const gateway = (status, all) => `(() => { window.__f1 = window.__f1 || window.fetch; window.fetch = (u, o) => { const s = String(u); if (o?.method === 'POST' && ${all ? "/^\\/(api|upload)/.test(s)" : "s.startsWith('/upload')"}) { return Promise.resolve(new Response('Nothing answers on instance 4321.', { status: ${status} })); } return window.__f1(u, o); }; return true; })()`;
  const back = 'window.fetch = window.__f1; true';
  const waiting = "JSON.parse(sessionStorage.getItem('devteam:action-failures') || '{}').items?.length ?? 0";
  for (const status of [502, 401, 403]) await t.test(`failure reports: a send and its report both answered ${status} by the gateway wait, go with the next good read, and count once`, async () => {
    await reset();
    await openT();
    await p.ev("sessionStorage.removeItem('devteam:action-failures'); true");
    fs.rmSync(file, { force: true });
    await p.ev(gateway(status, true));
    await type(`Private words for ${status}`);
    await press('#tl-card [data-tl-send]');
    await settled();
    await soon(`${waiting} === 1`, 'the report waiting');
    assert.equal(fs.existsSync(file), false, 'the dashboard heard of nothing');
    // the dashboard is back: no press, the page's regular read alone
    await p.ev(`${back.slice(0, -6)}; load({ force: true }).then(() => true)`);
    await soon(`${waiting} === 0`, 'the report gone');
    for (let i = 0; i < 100 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
    const said = failures();
    assert.equal(said.length, 1, said.join('\n'));
    assert.match(said[0], new RegExp(` page \\S+ thread-say ${status} .*: ${status}(?: from the gateway)?, no server line$`));
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(Date.parse(kept.page_at) <= Date.parse(kept.at), "with the page's own time");
    assert.doesNotMatch(JSON.stringify(kept), /Private words|Nothing answers/);
    assert.equal(failedSends(), '1');
    await type('');
  });
  await t.test('failure reports: an upload the gateway refuses, with no server line, is reported and counts once', async () => {
    await reset();
    await openT();
    fs.rmSync(file, { force: true });
    await p.ev(gateway(413, false));
    await p.ev("upload({ id: 'none' }, new File(['x'], 'Private plan.pdf')).then(() => true)");
    for (let i = 0; i < 100 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
    await p.ev(back);
    const said = failures();
    assert.equal(said.length, 1, said.join('\n'));
    assert.match(said[0], / page \S+ upload 413: 413(?: from the gateway)?, no server line$/);
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Private plan/);
    assert.equal(failedSends(), '1');
  });
  await t.test('failure reports: review drafts that stop saving are reported once, until one saves again', async () => {
    await reset();
    const me = "(window.__me ??= { qid: 'q-20261110-101500123-supervisor' })";
    const n = await p.ev('window.__rf.reports.length');
    const push = () => p.ev(`${me}.pending = { state: { a: 'Private draft' }, saved_at: new Date().toISOString() }; pushDraft(window.__me).then(() => true)`);
    const drafts = () => p.ev(`window.__rf.reports.slice(${n}).filter((x) => x.action === 'review-draft').map(({ at, ...r }) => r)`);
    await p.ev(gateway(502, true).replace('/^\\/(api|upload)/', '/review-draft/'));
    await push();
    await push();
    const id = 'q-20261110-101500123-supervisor';
    assert.deepEqual(await drafts(), [{ action: 'review-draft', status: 502, id, question: id }], 'one for the outage');
    await p.ev(`${back.slice(0, -6)}; window.__rf.ok['review-draft'] = { ok: true }; true`);
    await push();
    await p.ev(`window.__rf.ok = {}; window.__rf.refuse['review-draft'] = 'no'; true`);
    await push();
    assert.deepEqual((await drafts()).map((x) => x.status), [502, 400], 'and one for the next');
  });
});
