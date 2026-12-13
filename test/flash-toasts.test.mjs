// Confirmations in their own words (kit-734, flash@1, test/contracts/flash.md): Copy, Forget, a hold, Mark met
// and Post secrets (A1); an answer, Overrule and Correct, each leaving and coming back if refused (A2); the
// supervisor's terminal's answer and its failures (A3).
// One scratch dashboard in headless Chrome. The page's POSTs go through a hook (RF below) that refuses an
// action with a reason, holds every POST, answers one itself, or fails to answer at all, as a refusing or
// stopped route would; its /api/threads reads can carry a terminal question. The page's own 10 s poll is never
// started, so every data read is one a step starts.
// Ports: +87/+88 (pinned)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';

const J = JSON.stringify;

const RF = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { return f && f.name === 'load' && ms === 10000 ? 0 : si.call(this, f, ms, ...a); };
  const f0 = window.fetch;
  const S = window.__rf = { refuse: {}, ok: {}, down: {}, hold: null, ask: null, posts: [], reports: [] };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    const m = /^\\/api\\/([a-z-]+)/.exec(url);
    if (method === 'POST' && m) {
      // the page's failure reports, for the box's operator: kept apart from the owner's posts
      if (m[1] === 'action-failure') { S.reports.push(JSON.parse(o.body)); return f0(u, o); }
      S.posts.push(m[1]);
      if (S.hold) await S.hold;
      if (Object.hasOwn(S.down, m[1])) throw new TypeError('Failed to fetch');
      if (Object.hasOwn(S.refuse, m[1])) return json(S.refuse[m[1]].status ?? 400, S.refuse[m[1]].body ?? { error: S.refuse[m[1]] });
      if (Object.hasOwn(S.ok, m[1])) return json(200, S.ok[m[1]]);
    }
    const r = await f0(u, o);
    if (method === 'GET' && url.startsWith('/api/threads') && S.ask && r.ok) {
      const j = await r.json();
      j.supervisor = { ...(j.supervisor || {}), question: S.ask };
      return new Response(JSON.stringify(j), { status: r.status, headers: new Headers(r.headers) });
    }
    return r;
  };
})();`;
const SHOWN = "flashState().list().map((e) => ({ key: e.key, tone: e.tone, text: e.text, detail: e.detail, at: e.at, action: e.action?.label ?? null }))";
const one = (key) => `(${SHOWN}).find((e) => e.key === ${J(key)}) ?? null`;
const gone = (key) => `!(${SHOWN}).some((e) => e.key === ${J(key)})`;
const READ = 'load({ force: true }).then(() => true)';
// a terminal menu as /api/threads carries it (the page's own token with it)
const MENU = (digest) => ({ digest, kind: 'menu', question: 'Proceed with the edit?', options: [{ n: 1, label: 'Yes' }, { n: 2, label: 'No' }], hint: 'Enter to confirm', token: `tok-${digest.slice(0, 6)}` });

test('flash toast: confirmations on a scratch dashboard', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-toasts-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 87), DEVTEAM_PORT_BASE: String(PORTS + 88), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  // DEVTEAM_BOX stays (lib/kit.mjs sets it off): the owner's saves need no box's gateway
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-toasts');
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const O = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']);
  const A = dt(['goal', 'add', '--title', 'Admins pay alone', '--outcome', 'Admins pay alone holds', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', '--priority', '1', '--from', O]);
  dt(['goal', 'decide', A, 'approve', '--force', '--notes', 'go'], null);
  const Q1 = dt(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]']);
  const Q2 = dt(['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]']);
  for (const id of [A, Q1, Q2]) assert.match(id, /^[A-Za-z0-9_-]+$/, 'an id fits in a selector as is');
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

  // every toast, in order, with its mono tail, from here on
  await p.ev("window.__toasts = []; window.__toast0 = toast; toast = (text, o) => { window.__toasts.push(o?.mono ? `${text} | ${o.mono}` : text); return window.__toast0(text, o); }; true");
  const toasts = () => p.ev('window.__toasts');
  // a control pressed once it is what a click at its centre hits and has held still over two polls
  const press = async (sel) => {
    await p.ev('window.__at = null; true');
    await soon(`(() => { const b = document.querySelector(${J(sel)}); if (!b || b.disabled) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; return still && !!e && b.contains(e); })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  const settled = () => soon('window.__rf.hold === null && SAVING === 0', 'every press ended');
  // between checks: a held post let go, every press ended, then the hooks, flashes and toasts cleared
  const reset = async () => {
    await p.ev('window.__let?.(); window.__let = null; window.__rf.hold = null; true');
    await settled();
    // the page bare: no peek, no Threads panel
    await p.ev("(() => { if (document.body.classList.contains('peek-open')) document.getElementById('drawer-close')?.click(); if (document.body.classList.contains('threads-open')) thGo({ th: null, t: null }); return true; })()");
    await soon("!document.body.classList.contains('peek-open') && !document.body.classList.contains('threads-open')", 'no peek and no panel');
    await p.ev("Object.assign(window.__rf, { refuse: {}, ok: {}, down: {}, posts: [] }); unflash('press:*'); unflash('copy'); unflash('ask'); document.getElementById('kit734')?.remove(); window.__toasts = []; true");
  };
  // a control the page draws in a peek or a card, put on the page by hand: the document's click handler is what is tested
  const put = (html) => p.ev(`(() => { document.getElementById('kit734')?.remove(); document.querySelector('.main').insertAdjacentHTML('afterbegin', ${J(`<div id="kit734" class="card">${html}</div>`)}); return true; })()`);
  const hold = () => p.ev('(window.__rf.hold = new Promise((r) => { window.__let = r; }), true)');
  const release = () => p.ev('(window.__let(), window.__let = null, window.__rf.hold = null, true)');
  const posted = (action) => soon(`window.__rf.posts.includes(${J(action)})`, `the ${action} post`);
  const typeIn = (sel, v) => p.ev(`(() => { const f = document.querySelector(${J(sel)}); f.focus(); f.value = ${J(v)}; f.dispatchEvent(new InputEvent('input', { bubbles: true })); return true; })()`);
  const shownAt = (sel) => `(() => { const el = document.querySelector(${J(sel)}); return !!el && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`;
  const label = (sel) => p.ev(`document.querySelector(${J(sel)})?.textContent ?? null`);
  const COPY = '#kit734 [data-copy]';

  await t.test("flash toast A1: Copy toasts 'Copied <value>' and keeps its label", async () => {
    await reset();
    await p.ev('navigator.clipboard.writeText = async () => {}; true');
    await put('<button type="button" class="ghost" data-copy="kit-352">Copy</button>');
    await press(COPY);
    await soon(`window.__toasts.length > 0 || document.querySelector(${J(COPY)}).textContent !== 'Copy'`, 'the copy said');
    assert.equal(await label(COPY), 'Copy', 'the label stays');
    assert.deepEqual(await toasts(), ['Copied | kit-352'], "'Copied' with the value as its tail");
  });

  await t.test("flash toast A1: no clipboard: an info flash 'Select and copy' with the value, no toast, the label kept", async () => {
    await reset();
    await p.ev("navigator.clipboard.writeText = async () => { throw new DOMException('Document is not focused.', 'NotAllowedError'); }; true");
    await put('<button type="button" class="ghost" data-copy="kit-352">Copy</button>');
    await press(COPY);
    await soon(`!!(${one('copy')}) || document.querySelector(${J(COPY)}).textContent !== 'Copy'`, 'the refusal said');
    assert.equal(await label(COPY), 'Copy', 'the label stays');
    const e = await p.ev(one('copy'));
    assert.deepEqual(e && { tone: e.tone, text: e.text, detail: e.detail, at: e.at }, { tone: 'info', text: 'Select and copy', detail: 'kit-352', at: 'page' });
    assert.deepEqual(await toasts(), [], 'no toast');
    await p.ev('navigator.clipboard.writeText = async () => {}; true');
    await press(COPY);
    await soon(gone('copy'), 'a copy that works clears it');
  });

  await t.test("flash toast A1: Forget toasts 'Forgotten', never 'Saved' as well, and never reads 'Forgotten'", async () => {
    await reset();
    await p.ev(`window.__rf.ok['artifact-publish'] = { ok: true }; true`);
    await put('<button type="button" class="ghost" data-forget="pricing">Forget</button>');
    await press('#kit734 [data-forget]');
    await soon(`document.querySelector('#kit734 [data-forget]').textContent === 'Confirm forget'`, 'the confirm');
    await hold();
    await press('#kit734 [data-forget]');
    await posted('artifact-publish');
    assert.notEqual(await label('#kit734 [data-forget]'), 'Forgotten', 'no Forgotten label');
    await release();
    await settled();
    assert.deepEqual(await toasts(), ['Forgotten']);
  });

  await t.test("flash toast A1: a hold toasts its own words ('Draining', 'Parking', 'Running'), never 'Saved' as well", async () => {
    await reset();
    await p.ev(`location.hash = ${J(`#goal/${A}`)}; true`);
    const drain = `#drawer-body [data-hold-id="${A}"][data-mode="drain"]`;
    await soon(`document.body.classList.contains('peek-open') && !!document.querySelector(${J(drain)})`, "the goal's peek");
    for (const m of ['drain', 'park', 'run']) {
      await press(`#drawer-body [data-hold-id="${A}"][data-mode="${m}"]`);
      await settled();
    }
    assert.deepEqual(await toasts(), ['Draining', 'Parking', 'Running']);
  });

  await t.test("flash toast A1: Mark met toasts 'Marked met', never 'Saved' as well", async () => {
    await reset();
    await p.ev(`window.__rf.ok['goal-met'] = { ok: true }; true`);
    await put(`<button type="button" class="ghost" data-met-id="${A}">Mark met</button>`);
    await press('#kit734 [data-met-id]');
    await soon(`document.querySelector('#kit734 [data-met-id]').classList.contains('confirm')`, 'the confirm');
    await press('#kit734 [data-met-id]');
    await posted('goal-met');
    await settled();
    assert.deepEqual(await toasts(), ['Marked met']);
  });

  await t.test("flash toast A1: Post secrets toasts 'Posted', never 'Saved' as well", async () => {
    await reset();
    await p.ev(`window.__rf.ok.secret = { ok: true, out: 'posted 1 secret' }; true`);
    await put(`<div id="q-${Q2}"><input data-secret="${Q2}:API_KEY" value="s3cr3t"><button type="button" data-post-secrets="${Q2}">Post</button></div>`);
    await press('#kit734 [data-post-secrets]');
    await posted('secret');
    await settled();
    assert.deepEqual(await toasts(), ['Posted']);
  });

  // a question's card in the Inbox (the Threads panel's Inbox tab), opened from its row in the feed
  const openCard = async (q) => {
    await p.ev(`location.hash = '#overview?th=inbox'; true`);
    const row = `#tl-list [data-feed="q:${q}"]`;
    await soon(`!document.getElementById('th-inbox').hidden && !!document.querySelector(${J(row)})`, `${q}'s row in the Inbox`);
    await press(row);
    const card = `#questions [id="q-${q}"][data-qcard="${q}"]`;
    await soon(`!!document.querySelector(${J(`${card} [data-answer]`)}) && document.querySelector(${J(card)}).getClientRects().length > 0`, `${q}'s card shown`);
    return card;
  };

  await t.test("flash toast A2: an answer's card leaves at once, with no 'Answered' note in its place; a thread's copy says it is answered", async () => {
    await reset();
    const card = await openCard(Q1);
    // a thread's copy of the same question (t-q-<id>), drawn as a thread draws it: it stays, saying so (final-1 F1)
    await p.ev(`(() => { const q = DATA.questions.find((x) => x.id === ${J(Q1)}); document.querySelector('.main').insertAdjacentHTML('afterbegin', '<div id="kit734" class="card"></div>'); document.getElementById('kit734').innerHTML = questionCard(q, DATA.ooda, {}, true); return true; })()`);
    assert.equal(await p.ev(`!!document.getElementById(${J(`t-q-${Q1}`)})`), true, "the thread's copy drawn");
    await p.ev(`document.querySelector(${J(`${card} input[data-pick][value="Left"]`)}).click(); true`);
    await hold();
    await press(`${card} [data-answer]`);
    await posted('answer');
    await soon(`!document.querySelector(${J(card)}) || /Answered: Left/.test(document.getElementById('th-inbox').textContent)`, 'the card answered at once');
    assert.equal(await p.ev(`!!document.querySelector(${J(card)})`), false, 'the card leaves');
    assert.equal(await p.ev(`/Answered: Left/.test(document.getElementById('th-inbox').textContent)`), false, 'no Answered note in its place');
    const thread = await p.ev(`(() => { const c = document.getElementById(${J(`t-q-${Q1}`)}); return c && [c.classList.contains('done'), /Answered: Left/.test(c.textContent)]; })()`);
    assert.deepEqual(thread, [true, true], "the thread's copy stays, answered");
  });

  await t.test("flash toast A2: the answer toasts 'Answered: <text>' only once the server accepts it", async () => {
    // the post from the check before is still held
    await soon('!!window.__let', 'the answer still held');
    assert.deepEqual(await toasts(), [], 'no toast while the post is held (the apply is not the yes)');
    await release();
    await settled();
    assert.deepEqual(await toasts(), ['Answered: Left'], "the server's yes toasts it, once");
  });

  await t.test("flash toast A2: a refused answer puts the card back with the 'Not saved' flash and no toast", async () => {
    await reset();
    const card = await openCard(Q2);
    await p.ev(`document.querySelector(${J(`${card} input[data-pick][value="No"]`)}).click(); true`);
    await p.ev(`window.__rf.refuse.answer = 'the question changed'; true`);
    await press(`${card} [data-answer]`);
    await posted('answer');
    await settled();
    const e = await p.ev(one(`press:q:${Q2}`));
    assert.equal(e?.text, 'Not saved: the question changed', 'the Not saved flash');
    await soon(`!!document.querySelector(${J(`${card} [data-answer]`)})`, 'the card back');
    assert.deepEqual(await toasts(), [], 'no toast');
  });

  // the overrule row and the correction form, as the answered card and a decision's card draw them
  const OV = 'q-20990101-000000000-supervisor';
  const overruleRow = `<div class="row-inline"><textarea data-overrule="${OV}"></textarea><button type="button" data-overrule-send="${OV}">Overrule</button><span class="err" id="e-${OV}"></span></div>`;
  const CX = 'd-20990101-000000000-supervisor';
  const correctForm = `<button type="button" data-correct="${CX}">Correct it</button><div data-correct-form="${CX}" hidden><textarea data-reason="${CX}"></textarea><button type="button" data-correct-send="${CX}">Send</button><span class="err" id="e-${CX}"></span></div>`;
  const OV_SEND = `[data-overrule-send="${OV}"]`, CX_SEND = `[data-correct-send="${CX}"]`;

  await t.test("flash toast A2: Overrule's row leaves at once, with no 'Overruled' note in its place", async () => {
    await reset();
    await put(overruleRow);
    await typeIn(`[data-overrule="${OV}"]`, '9090');
    await hold();
    await press(OV_SEND);
    await posted('answer');
    await soon(`!${shownAt(OV_SEND)} || /Overruled/.test(document.getElementById('kit734').textContent)`, 'the row answered at once');
    assert.equal(await p.ev(shownAt(OV_SEND)), false, 'the row leaves');
    assert.equal(await p.ev(`/Overruled/.test(document.getElementById('kit734').textContent)`), false, 'no Overruled note');
  });

  await t.test("flash toast A2: Overrule toasts 'Overruled: <answer>' once the server accepts it", async () => {
    await soon('!!window.__let', 'the overrule still held');
    await p.ev(`window.__rf.ok.answer = { ok: true, out: 'answered' }; true`);
    await release();
    await settled();
    assert.deepEqual(await toasts(), ['Overruled: 9090']);
  });

  await t.test("flash toast A2: a refused Overrule puts its row back with the words, the 'Not saved' flash and no toast", async () => {
    await reset();
    await put(overruleRow);
    await typeIn(`[data-overrule="${OV}"]`, '7070');
    await p.ev(`window.__rf.refuse.answer = 'nope, closed'; true`);
    await press(OV_SEND);
    await posted('answer');
    await settled();
    assert.equal((await p.ev(one(`press:q:${OV}`)))?.text, 'Not saved: nope, closed', 'the Not saved flash');
    await soon(shownAt(OV_SEND), 'the row back');
    assert.equal(await p.ev(`document.querySelector('[data-overrule="${OV}"]').value`), '7070', 'the words put back');
    assert.deepEqual(await toasts(), [], 'no toast');
  });

  await t.test("flash toast A2: Correct's form leaves at once, with no 'Correction sent' note", async () => {
    await reset();
    await put(correctForm);
    await press(`[data-correct="${CX}"]`);
    await typeIn(`[data-reason="${CX}"]`, 'the wrong goal');
    await hold();
    await press(CX_SEND);
    await posted('correct');
    await soon(`!${shownAt(CX_SEND)}`, 'the form leaves');
    assert.equal(await p.ev(`!!document.querySelector('[data-correct-sent]') || /Correction sent/.test(document.getElementById('kit734').textContent)`), false, 'no Correction sent note');
  });

  await t.test("flash toast A2: Correct toasts 'Correction sent' once the server accepts it", async () => {
    await soon('!!window.__let', 'the correction still held');
    await p.ev(`window.__rf.ok.correct = { ok: true }; true`);
    await release();
    await settled();
    assert.deepEqual(await toasts(), ['Correction sent']);
  });

  await t.test("flash toast A2: a refused Correct puts its form back with the words, the 'Not saved' flash and no toast", async () => {
    await reset();
    await put(correctForm);
    await press(`[data-correct="${CX}"]`);
    await typeIn(`[data-reason="${CX}"]`, 'still wrong');
    await p.ev(`window.__rf.refuse.correct = 'nope, decided'; true`);
    await press(CX_SEND);
    await posted('correct');
    await settled();
    assert.equal((await p.ev(one(`press:correct:${CX}`)))?.text, 'Not saved: nope, decided', 'the Not saved flash');
    await soon(shownAt(CX_SEND), 'the form back');
    assert.equal(await p.ev(`document.querySelector('[data-reason="${CX}"]').value`), 'still wrong', 'the words put back');
    assert.deepEqual(await toasts(), [], 'no toast');
  });

  // the terminal's card in the Inbox: a menu the threads read carries, armed a second after it shows
  const askUp = async (digest) => {
    await p.ev(`location.hash = '#overview?th=inbox'; true`);
    await soon(`!document.getElementById('th-inbox').hidden`, 'the Inbox tab');
    await p.ev(`(window.__rf.ask = ${J(MENU(digest))}, tlRefresh().then(() => true))`);
    await soon(`!!document.querySelector('#ask-inbox [data-ask="${digest}"] [data-ask-option="1"]:not([disabled])')`, 'the armed card');
  };
  const askOne = async (digest) => {
    await press(`#ask-inbox [data-ask="${digest}"] [data-ask-option="1"]`);
    await soon("window.__rf.posts.includes('pane-answer') && !ASK.busy", 'the answer posted');
  };
  const NO_RED = `[...document.querySelectorAll('#ask-inbox .err')].some((x) => x.textContent.trim())`;

  await t.test("flash toast A3: an answer to the supervisor's terminal toasts 'Sent to the supervisor's terminal', with no 20 s card", async () => {
    await reset();
    const d = 'a1'.repeat(20);
    await askUp(d);
    await p.ev(`window.__rf.ok['pane-answer'] = { ok: true, out: 'answered: 1. Yes' }; true`);
    await askOne(d);
    assert.equal(await p.ev(`/Sent to the supervisor's terminal/.test(document.getElementById('ask-inbox').textContent) || !!document.querySelector('#ask-inbox .ask.done')`), false, 'no card says it');
    assert.deepEqual(await toasts(), ["Sent to the supervisor's terminal | 1. Yes"]);
  });

  const reported = async () => { const { at, ...r } = (await p.ev('window.__rf.reports.at(-1)')) ?? {}; return r; };
  await t.test("flash toast A3: the terminal not answering is the error flash 'The dashboard did not answer; look at the terminal before trying again.'", async () => {
    await reset();
    const d = 'b2'.repeat(20);
    await askUp(d);
    await p.ev(`window.__rf.down['pane-answer'] = true; true`);
    await askOne(d);
    const e = await p.ev(one('ask'));
    // the Inbox is in the Threads panel: the flash is raised at the surface the card is on
    assert.deepEqual(e && { tone: e.tone, text: e.text, at: e.at }, { tone: 'error', text: 'The dashboard did not answer; look at the terminal before trying again.', at: 'threads' });
    assert.deepEqual(await reported(), { action: 'pane-answer', message: 'no answer from the server' }, 'and reported for the operator');
    assert.equal(await p.ev(NO_RED), false, 'no red line on the card');
    assert.deepEqual(await toasts(), [], 'no toast');
  });

  await t.test("flash toast A3: the route refusing with an error shows that error as its error flash", async () => {
    await reset();
    const d = 'c3'.repeat(20);
    await askUp(d);
    await p.ev(`window.__rf.refuse['pane-answer'] = { status: 409, body: { error: 'the terminal shows another question now' } }; true`);
    await askOne(d);
    const e = await p.ev(one('ask'));
    assert.deepEqual(e && { tone: e.tone, text: e.text }, { tone: 'error', text: 'the terminal shows another question now' });
    assert.equal(await p.ev(NO_RED), false, 'no red line on the card');
    assert.deepEqual(await toasts(), [], 'no toast');
  });

  await t.test("flash toast A3: the route refusing with no error shows 'the dashboard answered <n>' as its error flash", async () => {
    await reset();
    const d = 'd4'.repeat(20);
    await askUp(d);
    await p.ev(`window.__rf.refuse['pane-answer'] = { status: 502, body: {} }; true`);
    await askOne(d);
    const e = await p.ev(one('ask'));
    assert.deepEqual(e && { tone: e.tone, text: e.text }, { tone: 'error', text: 'the dashboard answered 502' });
    assert.deepEqual(await reported(), { action: 'pane-answer', status: 502 }, 'and reported for the operator');
    assert.equal(await p.ev(NO_RED), false, 'no red line on the card');
    assert.deepEqual(await toasts(), [], 'no toast');
  });

  await t.test("flash toast A3: the next press on the terminal's card clears its error flash", async () => {
    // the flash from the check before stays: no reset here
    await soon(`!!(${one('ask')})`, 'the error flash from the check before');
    await p.ev(`(Object.assign(window.__rf, { refuse: {}, posts: [] }), window.__rf.ok['pane-answer'] = { ok: true, out: 'answered: 1. Yes' }, window.__toasts = [], true)`);
    const d = 'e5'.repeat(20);
    await askUp(d);
    assert.equal(await p.ev(`!!(${one('ask')})`), true, 'a new question leaves it (sticky)');
    await askOne(d);
    assert.equal(await p.ev(gone('ask')), true, 'the next press clears it');
    assert.deepEqual(await toasts(), ["Sent to the supervisor's terminal | 1. Yes"]);
    await p.ev('(window.__rf.ask = null, true)');
    await p.ev(READ);
  });
});
