// A refused save as one "Not saved" flash with Open, every save that succeeds as a toast, and the fleet and
// settings checks as flashes (kit-732, flash@1, test/contracts/flash.md): A1-A5.
// One scratch dashboard in headless Chrome. The page's POSTs go through a hook (RF below) that refuses an
// action with a reason, holds every POST, or answers one itself, as a refusing route would; its /api/data reads
// can lose settings_all, as an older server's do. The page's own 10 s poll is never started, so every read is
// one a step starts (a press's own read, or READ).
// Ports: +23/+24 (pinned)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { FRAMES, soonIn } from './lib/dashboard-page.mjs';

const INDEX = fileURLToPath(new URL('../docs/devteam/dashboard/index.html', import.meta.url));
const src = () => fs.readFileSync(INDEX, 'utf8');
const J = JSON.stringify;
// a top-level function's text in index.html, to its closing brace at column 0
const fnText = (name) => { const s = src(); const i = s.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm')); assert.ok(i >= 0, `${name} in index.html`); return s.slice(i, s.indexOf('\n}\n', i) + 2); };

const RF = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { return f && f.name === 'load' && ms === 10000 ? 0 : si.call(this, f, ms, ...a); };
  const f0 = window.fetch;
  const S = window.__rf = { refuse: {}, ok: {}, check: null, hold: null, noSettings: false, posts: [], land: {} };
  // an answer whose path starts with a key of S.land waits there until LAND lets it go
  const landing = async (url, r) => { const k = Object.keys(S.land).find((x) => url.startsWith(x)); if (k) await new Promise((go) => S.land[k].push(go)); return r; };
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
      if (m[1] === 'fleet-check' && S.check) { const c = S.check; return landing(url, json(c.status, c.body)); }
    }
    const r = await f0(u, o);
    if (method === 'GET' && url.startsWith('/api/data') && S.noSettings && r.ok) {
      const j = await r.json();
      delete j.settings_all;
      const h = new Headers(r.headers);
      return new Response(JSON.stringify(j), { status: r.status, headers: h });
    }
    return landing(url, r);
  };
})();`;
const SHOWN = "flashState().list().map((e) => ({ key: e.key, tone: e.tone, text: e.text, detail: e.detail, at: e.at, action: e.action?.label ?? null }))";
const one = (key) => `(${SHOWN}).find((e) => e.key === ${J(key)}) ?? null`;
const gone = (key) => `!(${SHOWN}).some((e) => e.key === ${J(key)}) && !document.querySelector(${J(`[data-key="${key}"]`)})`;
const bar = (key, zone = '#flashes') => `${zone} [data-key="${key}"]`;
const READ = 'load({ force: true }).then(() => true)';
const GOOD_CHECK = { status: 200, body: { ready: true, blockers: [], parity: { hash: 'f00dcafe' } } };

test('flash saved A5: the sidebar foot has no "· saving…" line, and nothing draws one', () => {
  const s = src();
  assert.equal(/id="saving"/.test(s), false, '#saving is gone');
  // the sidebar's own region (the review pane's "Answered · saving…" is kit-735's, outside it)
  const side = s.slice(s.indexOf('<!-- html-side start -->'), s.indexOf('<!-- html-side end -->'));
  assert.ok(side.length > 0, 'the html-side region');
  assert.equal(/saving…/.test(side), false, 'the words are gone from the sidebar');
  assert.equal(/savingNote/.test(s), false, 'nothing writes it');
  assert.equal(/addEventListener\('beforeunload', \(e\) => \{ if \(SAVING\)/.test(s), true, 'the beforeunload guard stays');
});

test('flash saved A3: no refused-answer line or Dismiss is drawn on a card, nor styled', () => {
  const s = src();
  assert.equal(/data-refused=/.test(s), false, 'no [data-refused] line');
  assert.equal(/data-dismiss-refused/.test(s), false, 'no Dismiss, and no handler for one');
  assert.equal(/^\s*\.refused \{/m.test(s), false, 'no .refused rule');
});

test("flash saved A5: the viewer's hand-over passes saved: false to both its presses (it says its result in its own words)", () => {
  const f = fnText('avHandOver');
  const calls = f.split("press('avn', {").slice(1).map((c) => c.slice(0, c.indexOf('\n    })')));
  assert.equal(calls.length, 2, "two press('avn') calls");
  assert.deepEqual(calls.map((c) => /\bsaved: false\b/.test(c)), [true, true], 'saved: false in each');
});

test('flash saved A5: a thread send passes saved: false (its card says "Sent.")', () => {
  assert.equal(/\bsaved: false\b/.test(fnText('tlSend')), true, 'saved: false in tlSend');
});

// ruling d-20261211-025325934: a toast at the foot lies over a thread card's Send for its 4 s, so the card's own presses
// say nothing either: the card shows what happened
test("flash saved A5: a thread card's acts and its unrebind pass saved: false (the card shows what happened)", () => {
  assert.equal(/\bsaved: false\b/.test(fnText('tlAct')), true, 'saved: false in tlAct');
  const s = src(), i = s.indexOf('press(`unrebind:${id}`, {');
  // final-1 F1: each has its own Open (the card's button, else the composer); F3: a new thread's success clears its
  // earlier refused try's flash; F4: an owner-action record is its own box for Open
  assert.equal(/\bopen: \(\) =>/.test(fnText('tlAct')), true, 'an open in tlAct');
  assert.equal(/if \(!t\) unflash\('press:tl:pending-\*'\)/.test(fnText('tlSend')), true, "a new thread's success clears press:tl:pending-*");
  assert.equal(/closest\('\.oa-rec, /.test(fnText('press')), true, ".oa-rec in Open's boxes");
  assert.ok(i >= 0, 'the unrebind press');
  const call = s.slice(i, s.indexOf('\n  });', i));
  assert.deepEqual([/\berrId: 'tl'/.test(call), /\bsaved: false\b/.test(call), /\bopen: \(\) =>/.test(call)], [true, true, true], "the unrebind press: errId 'tl' (its flash in Threads), saved: false, its own Open");
});

test('flash saved: refusals, saves and checks on a scratch dashboard', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-saved-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 23), DEVTEAM_PORT_BASE: String(PORTS + 24), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  // DEVTEAM_BOX stays (lib/kit.mjs sets it off): the owner's saves need no box's gateway
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-saved');
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const O = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']);
  const goal = (title, priority) => dt(['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', '--priority', String(priority), '--from', O]);
  const A = goal('Admins pay alone', 1), B = goal('Receipts for every payment', 2);
  for (const g of [A, B]) dt(['goal', 'decide', g, 'approve', '--force', '--notes', 'go'], null);
  const Q1 = dt(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]']);
  const Q2 = dt(['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]']);
  // C10's own: Q1 is answered by the copies check before it
  const Q3 = dt(['ask', '--question', 'Which port?', '--choices', '[{"label":"8080"},{"label":"9090"}]']);
  // a thread to reply in (final-1 F1): the owner's, with the supervisor's answer
  const T = /\bt-[A-Za-z0-9_-]+/.exec(dt(['thread', 'new', 'Hello there', '--title', 'A talk'], null))?.[0] ?? '';
  dt(['thread', 'reply', T, 'Hello back.']);
  for (const id of [A, B, Q1, Q2, Q3, T]) assert.match(id, /^[A-Za-z0-9_-]+$/, 'an id fits in a selector as is');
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
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#goals` });
  await soon(`document.readyState === 'complete' && !!DATA`, 'the page');

  // every toast, in order, from here on
  await p.ev('window.__toasts = []; window.__toast0 = toast; toast = (text, o) => { window.__toasts.push(text); return window.__toast0(text, o); }; true');
  // a control pressed once it is what a click at its centre hits and has held still over two polls (a bar shown or
  // gone pushes the page at once, and a press and release on two places is no click; this narrows that race, it
  // can't close it). It waits up to 2 s for no data, peek or fleet read to be out: an answer held through a press is
  // drawn right after its click and wipes what the click wrote into a card (A3's field check; the page's own fix is
  // kit-1681). Past 2 s it presses anyway, since a drawer's peek refetches on every data refresh and on a slow box one
  // is nearly always out. The poll that sees it ready starts the press as the page counts one (PRESSED), so an answer
  // between that poll and the pointerdown waits for the click as it would under the press (kit-1650).
  const press = async (sel) => {
    await p.ev('window.__at = null; window.__t0 = Date.now(); true');
    await soon(`(() => { const b = document.querySelector(${J(sel)}); if (!b || b.disabled) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; const idle = !loading && PEEK_FLIGHT.size === 0 && !FLEET.busy; const ok = still && !!e && b.contains(e) && (idle || Date.now() - window.__t0 > 2000); if (ok) PRESSED = Date.now(); return ok; })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  // Check now pressed until a check is posted: a press that lands as a read starts (the button disabled
  // under it) is ignored by design, so a second press is the owner's next try, not a retry of a check
  const checkNow = async () => {
    for (let i = 0; i < 3; i++) {
      await soon('!FLEET.busy', 'no read out');
      const n = await p.ev("window.__rf.posts.filter((x) => x === 'fleet-check').length");
      await press('#settings [data-checknow]');
      for (let w = 0; w < 20; w++) {
        if (await p.ev(`window.__rf.posts.filter((x) => x === 'fleet-check').length > ${n}`)) return;
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    assert.fail('Check now posted no check in three presses');
  };
  const settled = () => soon('window.__rf.hold === null && SAVING === 0', 'every press ended');
  const reset = async () => { await p.ev("Object.assign(window.__rf, { refuse: {}, ok: {}, hold: null }); unflash('press:*'); true"); await settled(); };
  // a goal's hold control is in its peek (holdControl, drawn by the goal peek)
  const drain = (g) => `#drawer-body [data-hold-id="${g}"][data-mode="drain"]`;
  const run = (g) => `#drawer-body [data-hold-id="${g}"][data-mode="run"]`;
  const goalPeek = async (g) => { await p.ev(`location.hash = ${J(`#goal/${g}`)}; true`); await soon(`document.body.classList.contains('peek-open') && !!document.querySelector(${J(drain(g))})`, `${g}'s peek`); };
  const peekOn = (q) => `DRAWER.kind === 'q' && DRAWER.id === ${J(q)} && document.body.classList.contains('peek-open') && !!document.querySelector(${J(`#drawer-body [id="p-q-${q}"]`)})`;
  const inPeek = (q, sel) => `#drawer-body [id="p-q-${q}"] ${sel}`;

  await t.test('flash saved A1: a press refused with an errId shows one error flash "Not saved: <reason>" with Open; the e-<id> span stays empty', async () => {
    await reset();
    await goalPeek(A);
    await p.ev(`window.__rf.refuse['goal-hold'] = 'nope, held'; true`);
    await press(drain(A));
    const e = await soon(one(`press:g:${A}`), 'the Not saved flash');
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action }, { tone: 'error', text: 'Not saved: nope, held', action: 'Open' });
    await settled();
    assert.equal(await p.ev(`document.getElementById(${J(`e-hold-${A}`)})?.textContent ?? ''`), '', 'the e-<id> span stays empty');
    assert.equal(await p.ev(`document.querySelectorAll('#peek-flashes .flash').length`), 1, "one bar, in the peek's zone");
  });

  await t.test('flash saved A1: Open scrolls to and focuses that control', async () => {
    await soon(one(`press:g:${A}`), 'the flash from the check before');
    await p.ev(`(() => { const b = document.getElementById('drawer-body'); b.scrollTop = b.scrollHeight; document.activeElement?.blur?.(); return true; })()`);
    await press(`${bar(`press:g:${A}`, '#peek-flashes')} [data-fl="run"]`);
    const at = await soon(`(() => { const a = document.activeElement, h = a?.closest?.('.holdbar'); if (!h || !h.querySelector(${J(`[data-hold-id="${A}"]`)})) return false; const r = a.getBoundingClientRect(); return { inView: r.top >= 0 && r.bottom <= innerHeight, tag: a.tagName }; })()`, "focus on the goal's hold control");
    assert.equal(at.inView, true, 'scrolled into view');
  });

  await t.test('flash saved A1: a later success of that control clears it, and toasts "Saved"', async () => {
    await p.ev(`window.__rf.refuse = {}; window.__toasts = []; true`);
    await press(drain(A));
    await soon(gone(`press:g:${A}`), 'cleared by the success');
    await soon(`window.__toasts.includes('Draining')`, 'the Draining toast');
    await settled();
    await press(run(A));
    await settled();
  });

  await t.test('flash saved A2: a second refusal of a control after × shows again', async () => {
    await reset();
    await goalPeek(A);
    await p.ev(`window.__rf.refuse['goal-hold'] = 'nope, held'; true`);
    await press(drain(A));
    await soon(one(`press:g:${A}`), 'the flash');
    await settled();
    await press(`${bar(`press:g:${A}`, '#peek-flashes')} [data-fl="x"]`);
    await soon(gone(`press:g:${A}`), 'dismissed');
    await press(drain(A));
    await soon(one(`press:g:${A}`), 'the second refusal shows again');
  });

  await t.test("flash saved A2: a refusal from a control inside an open peek shows in the peek's zone", async () => {
    await reset();
    await p.ev(`location.hash = ${J(`#q/${Q1}`)}; true`);
    await soon(peekOn(Q1), "Q1's peek");
    await p.ev(`window.__rf.refuse.answer = 'nope, answered'; true`);
    await p.ev(`document.querySelector(${J(inPeek(Q1, 'input[data-pick][value="Left"]'))}).click(); true`);
    await press(inPeek(Q1, '[data-answer]'));
    const e = await soon(one(`press:q:${Q1}`), 'the flash');
    assert.equal(e.at, 'peek', 'raised at the peek');
    await soon(`!!document.querySelector(${J(bar(`press:q:${Q1}`, '#peek-flashes'))})`, "the bar in the peek's zone");
  });

  await t.test('flash saved A2: a refusal and a success on two copies of one question share one flash', async () => {
    // the peek's copy (errId p-<id>) was refused just before; the Inbox's copy (errId <id>) is answered now
    await soon(one(`press:q:${Q1}`), "the peek copy's refusal");
    await p.ev(`(window.__rf.refuse = {}, window.__rf.ok.answer = { ok: true, out: 'answered' }, true)`);
    await p.ev(`answerPress(${J(Q1)}, null, ${J(Q1)}, 'Right', () => ({ action: 'answer', body: { id: ${J(Q1)}, answer: 'Right' } })).then(() => true)`);
    await soon(gone(`press:q:${Q1}`), "cleared by the Inbox copy's success");
    await p.ev(`(delete window.__rf.ok.answer, true)`);
  });

  await t.test("flash saved A3: a refused answer shows the 'Not saved' flash; the card keeps its answer, with no refused line or Dismiss", async () => {
    await reset();
    await p.ev(`location.hash = ${J(`#q/${Q2}`)}; true`);
    await soon(peekOn(Q2), "Q2's peek");
    await p.ev(`document.querySelector(${J(inPeek(Q2, 'input[data-pick][value="No"]'))}).click(); true`);
    await p.ev(`(() => { const t = document.querySelector(${J(inPeek(Q2, 'textarea[data-q]'))}); t.focus(); t.value = 'not this week'; t.dispatchEvent(new InputEvent('input', { bubbles: true })); return true; })()`);
    await p.ev(`window.__rf.refuse.answer = 'the question changed'; true`);
    await press(inPeek(Q2, '[data-answer]'));
    const e = await soon(one(`press:q:${Q2}`), 'the Not saved flash');
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action }, { tone: 'error', text: 'Not saved: the question changed', action: 'Open' });
    await settled();
    await soon(`!!document.querySelector(${J(inPeek(Q2, 'textarea[data-q]'))})`, 'the card back');
    assert.equal(await p.ev(`document.querySelector(${J(inPeek(Q2, 'textarea[data-q]'))}).value`), 'not this week', 'what the owner typed is put back');
    assert.equal(await p.ev(`document.querySelector(${J(inPeek(Q2, 'input[data-pick][value="No"]'))}).checked`), true, 'the pick put back');
    assert.equal(await p.ev(`document.querySelectorAll('[data-refused], [data-dismiss-refused], .err.refused').length`), 0, 'no refused line or Dismiss on any card');
    assert.equal(await p.ev(`document.getElementById(${J(`e-p-${Q2}`)})?.textContent ?? ''`), '', "the card's e-<id> span stays empty");
  });

  await t.test("flash saved A3: a field check ('Pick a choice or write an answer.') still shows in the card's e-<id> span", async () => {
    await reset();
    await p.ev(`location.hash = ${J(`#q/${Q3}`)}; true`);
    await soon(peekOn(Q3), "Q3's peek");
    await p.ev(`(() => { for (const r of document.querySelectorAll(${J(inPeek(Q3, 'input[data-pick]'))})) r.checked = false; const t = document.querySelector(${J(inPeek(Q3, 'textarea[data-q]'))}); t.value = ''; t.dispatchEvent(new InputEvent('input', { bubbles: true })); return true; })()`);
    const n = await p.ev('window.__rf.posts.length');
    await press(inPeek(Q3, '[data-answer]'));
    await soon(`document.getElementById(${J(`e-p-${Q3}`)})?.textContent === 'Pick a choice or write an answer.'`, 'the field check in the span');
    assert.equal(await p.ev('window.__rf.posts.length'), n, 'nothing posted');
    assert.equal(await p.ev(gone(`press:q:${Q3}`)), true, 'no flash for a field check');
    await p.ev(`location.hash = '#goals'; true`);
    await soon(`!document.body.classList.contains('peek-open')`, 'the peek closed');
  });

  await t.test("flash saved A4: a refused goal order shows the 'Not saved' flash and writes no red line", async () => {
    await reset();
    await p.ev(`location.hash = '#goals'; true`);
    await p.ev(`window.__rf.refuse['goal-order'] = 'nope, ordered'; true`);
    await p.ev(`moveGoal(${J(B)}, 0, 'grip'); true`);
    const e = await soon(one('press:goal-order'), 'the Not saved flash');
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action }, { tone: 'error', text: 'Not saved: nope, ordered', action: 'Open' });
    await settled();
    assert.equal(await p.ev(`[...document.querySelectorAll('#goals-list .err')].some((x) => /Not saved/.test(x.textContent))`), false, 'no red line under the tab bar');
  });

  await t.test("flash saved A4: a refused worker limit shows the 'Not saved' flash and writes no red line", async () => {
    await reset();
    await p.ev("window.__rf.check = " + J(GOOD_CHECK) + "; location.hash = '#settings'; true");
    const k = 'max_active_tickets';
    await soon(`!!document.querySelector('[data-limit-step="1"][data-k="${k}"]')`, 'the limit control');
    await p.ev(`window.__rf.refuse['owner-setting'] = 'nope, limited'; true`);
    await press(`[data-limit-step="1"][data-k="${k}"]`);
    await press(`[data-limit-save="${k}"]`);
    const e = await soon(one(`press:owner-setting:${k}`), 'the Not saved flash');
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action }, { tone: 'error', text: 'Not saved: nope, limited', action: 'Open' });
    await settled();
    assert.equal(await p.ev(`[...document.querySelectorAll('#settings .limit .err')].length`), 0, 'no red line by the control');
  });

  await t.test("flash saved A4: a refused fleet switch shows the 'Not saved' flash and writes no red line", async () => {
    await p.ev("Object.assign(window.__rf, { refuse: {}, ok: {}, hold: null }); true");
    await settled();
    await p.ev(`window.__rf.refuse.fleet = 'nope, fleet'; true`);
    await press('#side-fleet [data-fleet="drain"]');
    const e = await soon(one('press:fleet'), 'the Not saved flash');
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action }, { tone: 'error', text: 'Not saved: nope, fleet', action: 'Open' });
    await settled();
    assert.equal(await p.ev(`[...document.querySelectorAll('.fleet-switch .err')].some((x) => /Not saved/.test(x.textContent))`), false, 'no red line in the switch');
  });

  await t.test('flash saved A1: two refusals of different controls show the summary bar', async () => {
    // the limit's and the fleet switch's refusals, both kept from the two checks before
    await soon(`!!(${one('press:fleet')}) && !!(${one('press:owner-setting:max_active_tickets')})`, 'both refusals showing');
    const s = await soon(`document.querySelector('#flashes .flash.sum')?.textContent.trim() ?? false`, 'the summary bar');
    assert.match(s, /^2 messages · 2 errors/);
  });

  await t.test("flash saved A1: Open on a refused thread send focuses the composer, with the words put back (final-1 F1)", async () => {
    await reset();
    await p.ev(`void (location.hash = ${J(`#overview?th=threads&t=${T}`)})`);
    await soon(`TL.open === ${J(T)} && !document.getElementById('tl-card').hidden && !!document.querySelector('#tl-card [data-tl-send]')`, 'the thread open');
    await p.ev(`(() => { window.__rf.refuse['thread-say'] = 'the log is busy'; const f = document.getElementById('tl-c-text'); f.focus(); f.value = 'One more thing'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await press('#tl-card [data-tl-send]');
    const e = await soon(one(`press:tl:${T}`), 'the Not saved flash');
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action, at: e.at }, { tone: 'error', text: 'Not saved: the log is busy', action: 'Open', at: 'threads' });
    await settled();
    assert.equal(await p.ev(`document.getElementById('tl-c-text').value`), 'One more thing', 'the words put back');
    await p.ev('document.activeElement?.blur?.(); true');
    await press(`[data-key="press:tl:${T}"] [data-fl="run"]`);
    await soon(`document.activeElement?.id === 'tl-c-text'`, 'Open focuses the composer');
    await p.ev(`(() => { window.__rf.refuse = {}; const f = document.getElementById('tl-c-text'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    // the panel closed again, as the owner would, so the pages after it are uncovered
    await p.ev("unflash('press:*'); thGo({ th: null, t: null }); true");
    await soon(`!document.body.classList.contains('threads-open') && !/[?&]th=/.test(location.hash)`, 'Threads closed');
    // back on Settings, where the checks after this one start
    await p.ev("location.hash = '#settings'; true");
    await soon(`location.hash === '#settings' && !!document.querySelector('#settings [data-checknow]')`, 'Settings again');
  });

  await t.test("flash saved A4: \"Couldn't check: …\" is an error flash with Check now, cleared by the next good check", async () => {
    await reset();
    await p.ev(`(window.__rf.check = { status: 502, body: { error: 'home: could not fetch origin' } }, true)`);
    await checkNow();
    const e = await soon(one('fleet-check'), "the Couldn't check flash");
    assert.deepEqual({ tone: e.tone, text: e.text, action: e.action }, { tone: 'error', text: "Couldn't check: home: could not fetch origin", action: 'Check now' });
    assert.equal(await p.ev(`[...document.querySelectorAll('#settings .ready-card .err')].length`), 0, 'no red line on the card');
    await p.ev("window.__rf.check = " + J(GOOD_CHECK) + "; true");
    await press(`${bar('fleet-check')} [data-fl="run"]`);
    await soon(gone('fleet-check'), 'cleared by the good check');
  });

  await t.test("flash saved A4: a Check now that fails again after × shows \"Couldn't check\" again", async () => {
    await reset();
    await p.ev(`(window.__rf.check = { status: 502, body: { error: 'home: could not fetch origin' } }, true)`);
    await soon('!FLEET.busy', 'no read out');
    await checkNow();
    await soon(one('fleet-check'), "the Couldn't check flash");
    await press(`${bar('fleet-check')} [data-fl="x"]`);
    await soon(gone('fleet-check'), 'dismissed');
    await soon('!FLEET.busy', 'no read out');
    await checkNow();
    await soon(one('fleet-check'), 'shown again on the next failed check');
    await p.ev("window.__rf.check = " + J(GOOD_CHECK) + "; true");
    await soon('!FLEET.busy', 'no read out');
    await checkNow();
    await soon(gone('fleet-check'), 'cleared by a good check');
  });

  await t.test('flash saved A4: the plain-read note is a warning flash, cleared when a check runs again', async () => {
    await reset();
    await p.ev(`(window.__rf.check = { status: 403, body: { error: 'a view session changes nothing' } }, true)`);
    await soon('!FLEET.busy', 'no read out');
    await checkNow();
    const e = await soon(one('fleet-plain'), 'the plain-read flash');
    assert.deepEqual({ tone: e.tone, text: e.text }, { tone: 'warning', text: 'What shows is a plain read, not checked against origin.' });
    await p.ev("window.__rf.check = " + J(GOOD_CHECK) + "; true");
    await soon('!FLEET.busy', 'no read out');
    await checkNow();
    await soon(gone('fleet-plain'), 'cleared by a good check');
  });

  await t.test("flash saved A4: the unread settings list is a warning flash, cleared once the list reads", async () => {
    await reset();
    await p.ev(`window.__rf.noSettings = true; true`);
    await p.ev(READ);
    const e = await soon(one('settings-unread'), 'the unread-settings flash');
    assert.deepEqual({ tone: e.tone, text: e.text }, { tone: 'warning', text: "The settings list can't be read from this dashboard's server; only the two worker limits show." });
    assert.equal(await p.ev(`!!document.querySelector('#settings .set-unread')`), false, 'no line on the page');
    await p.ev(`window.__rf.noSettings = false; true`);
    await p.ev(READ);
    await soon(gone('settings-unread'), 'cleared once the list reads');
  });

  // kit-1650: an answer that lands between a press and its release must not replace the button pressed, or the
  // browser makes no click. Each step lands one there: the button is still the one pressed, the release clicks
  // it, and only then is the answer drawn.
  // fresh: the press stays newly made until its release, however long the steps under it take on a loaded box
  // (PRESS_HOLD would end it at 3 s, and the answer be drawn, rightly); false where that end is the check
  const downOn = async (sel, { fresh = true } = {}) => {
    await p.ev('window.__at = null; true');
    await soon(`(() => { const b = document.querySelector(${J(sel)}); if (!b || b.disabled) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; return still && !!e && b.contains(e); })()`, `${sel} ready to press`);
    const at = await p.at(sel);
    await p.ev(`(() => { const b = window.__b = document.querySelector(${J(sel)}); window.__clicked = false; b.addEventListener('click', () => { window.__clicked = true; }); return true; })()`);
    if (fresh) await p.ev("(() => { let n = 0; addEventListener('pointerdown', () => { n = setInterval(() => { PRESSED = Date.now(); }, 100); }, { capture: true, once: true }); addEventListener('pointerup', () => clearInterval(n), { capture: true, once: true }); return true; })()");
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', clickCount: 1 });
    let down = true;
    const up = async () => { if (!down) return; down = false; await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', clickCount: 1 }); };
    return up;
  };
  const holdAnswers = (k) => p.ev(`window.__rf.land[${J(k)}] = []; true`);
  const letLand = (k) => p.ev(`(() => { const g = window.__rf.land[${J(k)}] ?? []; delete window.__rf.land[${J(k)}]; for (const go of g) go(); return true; })()`);
  const letAll = () => p.ev('(() => { for (const k of Object.keys(window.__rf.land)) { for (const go of window.__rf.land[k]) go(); delete window.__rf.land[k]; } return true; })()');
  // a press-held subtest lets every answer it held land, pass or fail, so the subtests after it aren't held up
  const held = (name, f) => t.test(name, async () => { try { await f(); } finally { await letAll(); } });
  const waiting = (k) => soon(`(window.__rf.land[${J(k)}] ?? []).length > 0`, `an answer to ${k} held`);
  const checked = (hash) => ({ status: 200, body: { ready: true, blockers: [], parity: { hash } } });
  const cardSays = (hash) => `document.querySelector('#settings .ready-card')?.textContent.includes(${J(hash)})`;
  const more = '[data-limit-step="1"][data-k="max_active_tickets"]';
  const kept = async (what) => { await p.ev(FRAMES); assert.equal(await p.ev('window.__b.isConnected'), true, `${what} replaced the button under the press`); };
  const onSettings = async () => {
    await p.ev('for (const k of Object.keys(window.__rf.land)) { for (const go of window.__rf.land[k]) go(); delete window.__rf.land[k]; } true');
    await reset();
    await p.ev("window.__rf.check = " + J(checked('aaaa0001')) + "; location.hash = '#settings'; true");
    await soon(`!!document.querySelector('${more}') && !FLEET.busy`, 'Settings at rest');
  };

  await held("press held: a fleet check's answer lands mid-press; the click still lands, and the answer is drawn after it", async () => {
    await onSettings();
    await holdAnswers('/api/fleet-check');
    await p.ev("window.__rf.check = " + J(checked('aaaa0002')) + "; void loadFleet(true); true");
    await waiting('/api/fleet-check');
    const up = await downOn(more);
    try {
      await letLand('/api/fleet-check');
      await soon("FLEET.data?.parity?.hash === 'aaaa0002'", 'the answer in');
      await kept("the fleet check's answer");
    } finally { await up(); }
    await soon('window.__clicked', 'the click of the press');
    await soon(cardSays('aaaa0002'), 'the answer drawn after the release');
  });

  await held('press held: a fleet read that starts mid-press draws Check now disabled only after the click', async () => {
    await onSettings();
    await holdAnswers('/api/fleet');
    const up = await downOn(more);
    try {
      await p.ev('void loadFleet(); true');
      assert.equal(await p.ev('FLEET.busy'), true, 'setup: the read is out');
      await kept('the start of a fleet read');
    } finally { await up(); }
    await soon('window.__clicked', 'the click of the press');
    await soon("document.querySelector('#settings [data-checknow]')?.disabled === true", 'Check now disabled while the read is out');
    await letLand('/api/fleet');
    await soon('!FLEET.busy', 'the read ended');
  });

  await held("press held: a peek's answer lands mid-press; the click still lands, and the answer is drawn after it", async () => {
    await reset();
    await p.ev("location.hash = '#goals'; true");
    await soon("!document.body.classList.contains('peek-open')", 'no peek');
    await p.ev(`PEEKS.clear(); window.__rf.refuse['goal-hold'] = 'nope, held'; true`);
    await holdAnswers('/api/peek');
    await goalPeek(B);
    await waiting('/api/peek');
    const up = await downOn(drain(B));
    try {
      await letLand('/api/peek');
      await soon(`PEEKS.has(peekKey('goal', ${J(B)}))`, 'the answer in');
      await kept("the peek's answer");
    } finally { await up(); }
    await soon('window.__clicked', 'the click of the press');
    await soon(one(`press:g:${B}`), 'the press posted, and its refusal flashed');
    await settled();
  });

  // kit-1681: a draw held over a press runs after the click, so it must not wipe what the click wrote into a card.
  // Forced, not by load: Q3's peek answer is held, lands with Answer pressed down, and LAST_HTML is forgotten under
  // the press so the held redraw rebuilds the drawer whatever the answer says. Every draw afterPress takes in the
  // press is counted, queued and run: each runs once, in order, none lost. The second run also rebuilds the drawer
  // after the click and before the held draws run (as the release's data draw can): what the click wrote is kept
  // as it was written, not read back from the page when the draws run.
  for (const between of [false, true]) await held(`press held: a peek's answer lands mid-press on Answer; the held redraw runs once, after the click, and its field check is still shown${between ? ' (the drawer rebuilt again before the held draws)' : ''}`, async () => {
    await reset();
    await p.ev(`location.hash = ${J(`#q/${Q3}`)}; true`);
    await soon(peekOn(Q3), "Q3's peek");
    await p.ev(`(() => { for (const r of document.querySelectorAll(${J(inPeek(Q3, 'input[data-pick]'))})) r.checked = false; const t = document.querySelector(${J(inPeek(Q3, 'textarea[data-q]'))}); t.value = ''; t.dispatchEvent(new InputEvent('input', { bubbles: true })); return true; })()`);
    const n = await p.ev('window.__rf.posts.length');
    const span = `document.getElementById(${J(`e-p-${Q3}`)})`;
    await holdAnswers('/api/peek');
    await p.ev(`void fetchPeek('q', ${J(Q3)}); true`);
    await waiting('/api/peek');
    const up = await downOn(inPeek(Q3, '[data-answer]'));
    try {
      try {
        await p.ev(`(() => { ${span}.__before = true; LAST_HTML = null; const q = window.__apq = [], r = window.__apr = []; const ap = window.__ap0 = afterPress; afterPress = (d) => { const i = q.length; q.push(i); return ap(() => { r.push(i); return d(); }); }; return true; })()`);
        // on window, so after the page's own click handler (on document) has written the check
        if (between) await p.ev(`(() => { window.__between = null; addEventListener('click', () => { window.__between = ${span}?.textContent ?? '(no span)'; LAST_HTML = null; redraw(); }, { once: true }); return true; })()`);
        await letLand('/api/peek');
        await soon('PEEK_FLIGHT.size === 0', 'the answer in');
        await kept("the peek's answer");
      } finally { await up(); }
      await soon('window.__clicked', 'the click of the press');
      await soon('window.__apq.length > 0 && window.__apr.length >= window.__apq.length', 'the held draws run');
      await p.ev(FRAMES);
      const ran = await p.ev('({ q: window.__apq, r: window.__apr })');
      assert.deepEqual(ran.r, ran.q, 'each held draw ran once, in order');
      if (between) assert.equal(await p.ev('window.__between'), 'Pick a choice or write an answer.', 'setup: the click wrote the check, then the drawer was rebuilt before the held draws');
      assert.equal(await p.ev(`${span}?.__before === undefined`), true, 'setup: the held redraw rebuilt the card after the click');
      assert.equal(await p.ev(`${span}?.textContent ?? '(no span)'`), 'Pick a choice or write an answer.', 'the field check is still shown after the held redraw');
      assert.equal(await p.ev('window.__rf.posts.length'), n, 'nothing posted');
    } finally { await p.ev('if (window.__ap0) { afterPress = window.__ap0; window.__ap0 = null; } true'); }
    await p.ev(`location.hash = '#goals'; true`);
    await soon(`!document.body.classList.contains('peek-open')`, 'the peek closed');
  });

  await held("press held: a record's answer redraws an owner-action card's rows only after the press", async () => {
    await onSettings();
    await p.ev("window.__oa = 0; window.__oaPaint = oaPaint; oaPaint = () => { window.__oa++; }; OA_PEEKS.add('k-none'); OA_PEEKS.clear = () => {}; true");
    await holdAnswers('/api/peek');
    await p.ev("void fetchPeek('lesson', 'k-none'); true");
    await waiting('/api/peek');
    const up = await downOn(more);
    try {
      await letLand('/api/peek');
      await soon("PEEKS.has(peekKey('lesson', 'k-none')) || PEEK_FAIL.has(peekKey('lesson', 'k-none'))", 'the answer in');
      await p.ev(FRAMES);
      assert.equal(await p.ev('window.__oa'), 0, 'the rows were redrawn under the press');
    } finally { await up(); }
    await soon('window.__oa === 1', 'the rows redrawn after the release');
    await p.ev("oaPaint = window.__oaPaint; delete OA_PEEKS.clear; OA_PEEKS.clear(); true");
  });

  await held('press held: a press never released holds a draw for PRESS_HOLD and no longer', async () => {
    await onSettings();
    await holdAnswers('/api/fleet-check');
    await p.ev("window.__rf.check = " + J(checked('aaaa0003')) + "; void loadFleet(true); true");
    await waiting('/api/fleet-check');
    const up = await downOn(more, { fresh: false });
    try {
      // how long the press had been down when the button went, read in the page as it goes
      await p.ev("window.__went = null; new MutationObserver((l, o) => { if (window.__b.isConnected) return; o.disconnect(); window.__went = { ms: Date.now() - PRESSED, down: PRESSED > 0 }; }).observe(document.getElementById('settings'), { childList: true }); true");
      await letLand('/api/fleet-check');
      await soon(cardSays('aaaa0003'), 'the answer drawn with the press still down');
      const went = await p.ev('window.__went');
      assert.equal(went.down, true, 'setup: the press is still down');
      assert.ok(went.ms >= await p.ev('PRESS_HOLD'), `drawn ${went.ms} ms into the press, before PRESS_HOLD`);
      assert.ok(went.ms <= 2 * await p.ev('PRESS_HOLD'), `drawn ${went.ms} ms into the press, past twice PRESS_HOLD`);
    } finally { await up(); }
  });

  await held('press held: a hold that ends while a newer press is down waits for that one too', async () => {
    await onSettings();
    await holdAnswers('/api/fleet-check');
    await p.ev("window.__rf.check = " + J(checked('aaaa0004')) + "; void loadFleet(true); true");
    await waiting('/api/fleet-check');
    // fresh: PRESSED is renewed every 100 ms, as each new press makes it, so the first hold's timer ends with a
    // press still down and afterPress waits again
    const up = await downOn(more);
    try {
      await letLand('/api/fleet-check');
      await soon("FLEET.data?.parity?.hash === 'aaaa0004'", 'the answer in');
      await p.ev('new Promise((r) => setTimeout(r, PRESS_HOLD + 1000))');
      await kept('a hold that ended under a newer press');
    } finally { await up(); }
    await soon('window.__clicked', 'the click of the press');
    await soon(cardSays('aaaa0004'), 'the answer drawn after the release');
  });

  await held('press held: draws waiting on one press run after its click, each once, in order, and a throw stops none', async () => {
    await onSettings();
    const up = await downOn(more);
    try {
      await p.ev(`(() => { const L = window.__ran = []; window.__b.addEventListener('click', () => L.push('click')); afterPress(() => L.push('a')); afterPress(() => { L.push('b'); throw new Error('a draw that throws (the test)'); }); afterPress(() => L.push('c')); return true; })()`);
      await p.ev(FRAMES);
      assert.deepEqual(await p.ev('window.__ran'), [], 'nothing drawn while the press is down');
    } finally { await up(); }
    await soon("window.__ran.includes('c')", 'the last draw');
    await p.ev(FRAMES);
    assert.deepEqual(await p.ev('window.__ran'), ['click', 'a', 'b', 'c']);
  });

  await held("press held: a touch's click comes after its pointerup; the draw waits for the click", async () => {
    await onSettings();
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    try {
      // five taps: without the wait for the click, a timer beats it in most taps, not all
      for (let n = 0; n < 5; n++) {
        await soon(`(() => { const b = document.querySelector('${more}'); b?.scrollIntoView({ block: 'center' }); return !!b; })()`, 'the control');
        const at = await p.at(more);
        await p.ev(`(() => { const L = window.__ran = []; document.querySelector('${more}').addEventListener('click', () => L.push('click')); addEventListener('pointerdown', (e) => { L.push(e.pointerType); afterPress(() => L.push('draw')); }, { once: true }); return true; })()`);
        await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
        await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await soon("window.__ran.includes('draw')", 'the draw');
        assert.deepEqual(await p.ev('window.__ran'), ['touch', 'click', 'draw']);
      }
    } finally { await p.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  });

  await held('press held: Check now pressed and let go is drawn disabled once its click is done, not when the hold would end', async () => {
    await onSettings();
    await holdAnswers('/api/fleet-check');
    // two turns after the click, by the page's own timers (no clock): the page's release timer, then afterPress's
    await p.ev("(() => { window.__seen = null; addEventListener('click', (e) => { if (!e.target.closest?.('[data-checknow]')) return; setTimeout(() => setTimeout(() => { window.__seen = { busy: FLEET.busy, disabled: document.querySelector('#settings [data-checknow]')?.disabled === true }; }, 0), 0); }, { once: true }); return true; })()");
    await press('#settings [data-checknow]');
    const seen = await soon('window.__seen', 'two turns after the click');
    assert.deepEqual(seen, { busy: true, disabled: true }, 'Check now drawn disabled once its click is done');
  });

  await held('press held: what is drawn after the press is the state by then, not as the answer came', async () => {
    await onSettings();
    await holdAnswers('/api/fleet-check');
    await p.ev("window.__rf.check = " + J(checked('aaaa0004')) + "; void loadFleet(true); true");
    await waiting('/api/fleet-check');
    let up = await downOn(more);
    try {
      await letLand('/api/fleet-check');
      await soon("FLEET.data?.parity?.hash === 'aaaa0004'", 'the answer in');
      await p.ev(FRAMES);
      await p.ev("FLEET = { ...FLEET, data: { ...FLEET.data, parity: { hash: 'aaaa0005' } } }; true");
    } finally { await up(); }
    await soon('!FLEET.busy', 'the check ended');
    assert.equal(await p.ev(cardSays('aaaa0005')), true, 'the card shows the fleet as it is now');
    // and the drawer: the object open by then, not the one the answer was for
    await p.ev("PEEKS.clear(); true");
    await holdAnswers('/api/peek');
    await goalPeek(A);
    await waiting('/api/peek');
    up = await downOn(drain(A));
    try {
      await letLand('/api/peek');
      await soon(`PEEKS.has(peekKey('goal', ${J(A)}))`, 'the answer in');
      await p.ev(`openGoal(${J(B)}); true`);
    } finally { await up(); }
    await soon('PRESSED === 0', 'the release handled');
    await p.ev(FRAMES);
    assert.equal(await p.ev(`DRAWER.id === ${J(B)} && !!document.querySelector(${J(drain(B))})`), true, "the drawer still shows the goal opened since");
    await p.ev("location.hash = '#settings'; true");
  });

  await t.test('flash saved A5: every press that succeeds toasts its saved words, "Saved" by default, and none with saved: false', async () => {
    await reset();
    await p.ev(`(window.__rf.ok['probe-save'] = { ok: true }, window.__toasts = [], true)`);
    const said = await p.ev(`(async () => { await press('probe:1', { build: () => ({ action: 'probe-save', body: {} }) }); await press('probe:2', { build: () => ({ action: 'probe-save', body: {} }), saved: 'Held' }); await press('probe:3', { build: () => ({ action: 'probe-save', body: {} }), saved: false }); return window.__toasts; })()`);
    assert.deepEqual(said, ['Saved', 'Held'], 'Saved, then the caller\'s words, then none');
    await p.ev(`(window.__rf.refuse['probe-save'] = 'nope', window.__toasts = [], true)`);
    await p.ev(`press('probe:4', { build: () => ({ action: 'probe-save', body: {} }) })`);
    assert.deepEqual(await p.ev('window.__toasts'), [], 'a refusal toasts nothing');
  });

  await t.test("flash saved A5: the viewer's hand-over gives its caller the server's answer and toasts nothing", async () => {
    await reset();
    await p.ev(`(window.__rf.ok['artifact-handoff'] = { to: 'plan-pricing', typed: true, count: 0 }, window.__toasts = [], true)`);
    const out = await p.ev(`new Promise((r) => { avHandOver({ slug: 'pricing', at: 'plan-pricing', done: (o, line) => r({ o, line }) }); })`);
    assert.deepEqual(out.o, { to: 'plan-pricing', typed: true, count: 0 }, "the server's answer, for the caller's own words");
    await settled();
    assert.deepEqual(await p.ev('window.__toasts'), [], 'no Saved toast');
  });

  await t.test('flash saved A5: the sidebar foot has no "· saving…" mid-save, and the beforeunload guard still fires', async () => {
    await reset();
    await p.ev(`(window.__rf.ok['probe-save'] = { ok: true }, window.__rf.hold = new Promise((r) => { window.__let = r; }), window.__p = press('probe:5', { build: () => ({ action: 'probe-save', body: {} }) }), true)`);
    await soon('SAVING === 1', 'mid-save');
    assert.equal(await p.ev(`[...document.querySelectorAll('.side .foot *')].some((x) => !x.hidden && /saving/.test(x.textContent))`), false, 'no saving line in the foot');
    assert.equal(await p.ev(`(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; })()`), true, 'leaving is asked about mid-save');
    await p.ev('window.__let(); window.__rf.hold = null; window.__p.then(() => true)');
    await settled();
    assert.equal(await p.ev(`(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; })()`), false, 'not once it is saved');
  });
});
