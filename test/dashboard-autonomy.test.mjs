// kit-93: the Autonomy pages (Trust, Awareness, Governance, Sensors, Retros). Real headless Chrome
// over a real bare-project dashboard; only the page's fetch is wrapped (autonomyFixture's init, in
// test/lib/kit.mjs), so /api/data, /api/governance, a sensor's /api/peek and /api/threads carry the
// fixture's data, and every write the page makes is recorded in window.__writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, autonomyFixture, bareProject, dashboardOnFreePort, write } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-autonomy-fixture.mjs';

test('the Autonomy pages (part 1 of 4: the counts and Trust)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-autonomy-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 6), DEVTEAM_PORT_BASE: String(PORTS + 7), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'autonomy');
  // the project's exterior, written and on main, so the fixture's written Project file has a file to peek
  write(path.join(root, 'docs/devteam/project/exterior.md'), '# Exterior\n\nWhat the project looks like from outside: its users, its hosts and the services it talks to.\n\nThe checkout runs on one host behind a proxy, and reads cards through the processor.\n');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root });
  git('add', '-A');
  git('commit', '-qm', 'the project');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const soon = soonIn(p);

  // a fresh document with fx's data: the previous init script removed, the new one added, then a load
  // from about:blank (a hash change alone keeps the old document and its script)
  let script = null;
  const load = async (fx, hash = '#trust') => {
    if (script) await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    script = (await p.send('Page.addScriptToEvaluateOnNewDocument', { source: fx.init })).identifier;
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'a blank page');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    // and loaded (kit-784): until the load event, Chrome makes a script's hash change with no user gesture (every
    // p.ev here) replace the entry rather than add one, so a Back or a close after it would land off the page
    await soon("document.readyState === 'complete' && typeof DATA !== 'undefined' && !!DATA && !document.querySelector('main.waiting')", 'the dashboard drawn');
    // and its charts drawn at their width: fitCharts draws a chart on a later frame when its page wasn't shown yet,
    // and a chart drawn after this would move what a test then clicks (a chart with no width is skipped, as there)
    await soon("[...document.querySelectorAll('main.page > section.on .fit[data-fit]')].every((e) => !e.clientWidth || +e.dataset.w === Math.floor(e.clientWidth))", "the page's charts drawn");
  };
  // text, whitespace folded: of the first match, and of every match
  const text = (sel) => p.ev(`(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`);
  const texts = (sel) => p.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())`);
  // the body rows of the table(s) under sel, each as its cells' text (a "None" row included)
  const ROWS = (sel) => `[...document.querySelectorAll(${JSON.stringify(`${sel} tbody tr`)})]`;
  const rowsOf = (sel) => p.ev(`${ROWS(sel)}.map((r) => [...r.cells].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()))`);
  const drawerOpen = "!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open')";
  // row i of rowsOf(sel) pressed: a click on a spot of it no link or button holds, or Enter with the row focused
  const pressRow = async (sel, i, how) => {
    if (how === 'click') {
      const at = await p.ev(`(() => {
        const tr = ${ROWS(sel)}[${i}];
        if (!tr) return null;
        tr.scrollIntoView({ block: 'center' });
        const r = tr.getBoundingClientRect();
        const y = r.top + r.height / 2;
        for (let x = r.left + 2; x < r.right - 1; x += 6) {
          const e = document.elementFromPoint(x, y);
          if (e && tr.contains(e) && !e.closest('a, button, input, select, textarea, summary, label')) return { x, y };
        }
        return null;
      })()`);
      assert.ok(at, `row ${i} of ${sel}: no spot to click`);
      await p.clickAt(at.x, at.y);
    } else if (how === 'enter') {
      assert.ok(await p.ev(`(() => { const tr = ${ROWS(sel)}[${i}]; if (!tr) return false; tr.scrollIntoView({ block: 'center' }); tr.focus(); return document.activeElement === tr; })()`), `row ${i} of ${sel}: not focusable`);
      await p.key('Enter');
    } else assert.fail(`pressRow: how is 'click' or 'enter', not ${how}`);
  };
  // row i pressed, then a wait on the page (no fixed delay: a loaded runner opens late) until the peek shows
  // and names its record, a kind and an id, read in one look; the row's kind and id, or a failure if it never opens
  const openRow = async (sel, i, how = 'click') => {
    await pressRow(sel, i, how);
    return soon(`(${drawerOpen} && !!DRAWER.kind && DRAWER.id != null) ? { kind: DRAWER.kind, id: DRAWER.id } : null`, `row ${i} of ${sel} opens a record`);
  };
  // row i pressed, then watched for 1 s: true if no peek showed (that nothing opens can only be watched for a while)
  const opensNothing = async (sel, i, how = 'click') => {
    await pressRow(sel, i, how);
    const end = Date.now() + 1000;
    while (Date.now() < end) {
      if (await p.ev(`${drawerOpen} && !!DRAWER.kind`)) return false;
      await new Promise((r) => setTimeout(r, 50));
    }
    return true;
  };
  // the open peek closed (Escape), and gone
  const closePeek = async () => {
    if (!(await p.ev(drawerOpen))) return;
    await p.key('Escape');
    await soon("document.getElementById('drawer').hidden", 'the peek closed');
  };
  // n more of the page's /api/data reads (its 10 s poll, run every 300 ms)
  const polls = async (n) => {
    const from = await p.ev('window.__polls');
    await soon(`window.__polls >= ${from + n}`, `${n} more polls`);
  };

  await t.test('the fixture reaches the page', async () => {
    await load(autonomyFixture(), '#overview');
    const get = (route, pick) => p.ev(`fetch(${JSON.stringify(route)}).then((r) => r.json()).then((d) => ${pick})`);
    assert.equal(await get('/api/data', 'd.autonomy.decisions.score.this_week'), 64);
    assert.equal(await get('/api/data', 'd.orientation.score.this_week'), 71);
    assert.equal(await get('/api/data', 'd.sensors.length'), 3);
    // metrics merged one level: the fixture's findings, the server's cost kept
    assert.equal(await get('/api/data', 'd.metrics.findings.length'), 2);
    assert.equal(await get('/api/data', "typeof d.metrics.cost === 'object' && 'cycle_hours' in d.metrics"), true);
    assert.equal(await get('/api/data', 'd.ooda.trust.length'), 4);
    assert.equal(await get('/api/data', "Array.isArray(d.ooda.knowledge)"), true, 'ooda merged one level');
    assert.equal(await get('/api/governance', 'd.files.length'), 5);
    // a rewritten reply carries none of the original's length or encoding
    assert.deepEqual(await p.ev("fetch('/api/data').then((r) => [r.headers.get('content-length'), r.headers.get('content-encoding'), r.headers.get('content-type')])"), [null, null, 'application/json']);
    assert.equal(await get('/api/peek?kind=sensor&id=errors', 'd.feed.length'), 2);
    await p.ev("fetch('/api/x', { method: 'POST' }).catch(() => null).then(() => 0)");
    assert.deepEqual(await p.ev('window.__writes.map((w) => [w.url, w.method])'), [['/api/x', 'POST']]);
    // a key set to null is gone; governance as a number is that error
    await p.ev('window.__fx.patch.autonomy = null; window.__fx.governance = 500; void 0');
    assert.equal(await get('/api/data', "'autonomy' in d"), false);
    assert.equal(await p.ev("fetch('/api/governance').then(async (r) => [r.status, (await r.json()).error])").then((x) => x.join(' ')), '500 boom');
    await load(autonomyFixture(), '#trust');
    await polls(2);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });
  await t.test('nav order', async () => {
    await load(autonomyFixture(), '#trust');
    assert.deepEqual(await p.ev("[...document.querySelectorAll('.side nav.nav[data-group=\"autonomy\"] a')].map((a) => a.getAttribute('href'))"), ['#trust', '#efficiency', '#awareness', '#governance', '#sensors', '#jobs', '#retros', '#loop']);
  });

  await t.test('#health redirects', async () => {
    // every load adds the same entries to the tab's session history, so a redirect that pushed one would show
    const len = () => p.ev('history.length');
    await load(autonomyFixture(), '#sensors?st=fleet');
    const a = await len();
    await load(autonomyFixture(), '#sensors?st=fleet');
    const b = await len();
    assert.equal(await p.ev('location.hash'), '#sensors/fleet');
    await load(autonomyFixture(), '#health');
    await soon("location.hash === '#sensors/fleet'", 'health redirected to sensors');
    assert.equal((await len()) - b, b - a, 'the redirect adds no history entry');
  });

  await t.test('Trust counts the score', async () => {
    await load(autonomyFixture(), '#trust');
    assert.equal(await text('#n-trust'), '64%');
  });

  await t.test('Awareness counts its score', async () => {
    await load(autonomyFixture(), '#trust');
    assert.equal(await text('#n-awareness'), '71%');
  });

  await t.test('Sensors count', async () => {
    await load(autonomyFixture(), '#trust');
    assert.equal(await text('#n-sensors'), '2');
    assert.equal(await p.ev("$('n-sensors').classList.contains('hot')"), true);
    await p.ev("window.__fx.patch.sensors[0].state = 'down'; void 0");
    await polls(2);
    await soon("$('n-sensors').textContent.trim() === '1 down'", 'one down');
    assert.equal(await p.ev("$('n-sensors').classList.contains('hot')"), true);
    await p.ev("window.__fx.patch.sensors[0].state = 'up'; window.__fx.patch.metrics.findings.forEach((f) => { f.severity = 'low'; }); void 0");
    await polls(2);
    await soon("$('n-sensors').textContent.trim() === '2'", 'two findings');
    assert.equal(await p.ev("$('n-sensors').classList.contains('hot')"), false);
  });

  await t.test('a #health thread is on Sensors', async () => {
    await load(autonomyFixture(), '#trust');
    assert.equal(await p.ev("tWhere({ kind: 'page', view: '#health' })"), 'Sensors');
  });

  // ---- Trust (T3): the Trust Score card, the kinds in words, How the levels moved, a kind's peek ----
  const LEVELS = ['Asks you first', 'Asks, goes ahead at a deadline', 'Decides and tells you'];
  const secText = (label) => p.ev(`(() => { const s = [...document.querySelectorAll('#trust .card .sec')].find((x) => x.querySelector('.lbl')?.textContent.trim() === ${JSON.stringify(label)}); return s ? s.querySelector('.sec-b').textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  const KINDS = '#trust [data-tbl="trust:kinds"]', MOVES = '#trust [data-tbl="trust:moves"]';

  await t.test('the Trust Score card', async () => {
    await load(autonomyFixture(), '#trust');
    await soon("!!document.querySelector('#trust .card .card-head')", 'the Trust page drawn');
    // the head's label, then its "this week"
    assert.equal(await p.ev("[...document.querySelector('#trust .card .card-head').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()"), 'Trust Score');
    assert.equal(await text('#trust .card .card-head .grow'), 'this week');
    assert.deepEqual(await texts('#trust .card:first-child .sec .lbl'), ['Score', 'Trust', 'Senses', 'Suggestions']);
    const score = await secText('Score');
    assert.match(score, /\b64%/);
    assert.match(score, /last week 58%/);
    await soon("!!document.querySelector('#trust circle.tw')", 'the score line drawn');
    assert.equal(await p.ev("document.querySelector('#trust circle.tw').dataset.i"), '11');
    assert.equal(await p.ev("document.querySelector('#trust circle.lw').dataset.i"), '10');
    assert.equal(await p.ev("document.querySelectorAll('#trust .card:first-child .sparkline').length"), 7);
    await soon("!!document.querySelector('#trust [data-fit=\"trust-split\"] rect[data-i]')", 'the split chart drawn');
    assert.equal(await p.ev("new Set([...document.querySelectorAll('#trust [data-fit=\"trust-split\"] rect[data-i]')].map((r) => r.dataset.i)).size"), 12);
    // the recommendation: this week's count, of, and the share as a %
    assert.match(score, /8 of 9 · 89%/);
    const trust = await secText('Trust');
    assert.match(trust, /3 of 12/);
    assert.match(trust, /1 raised, 1 dropped/);
    const senses = await secText('Senses');
    assert.match(senses, /needed\s*4/);
    assert.match(senses, /has\s*3/);
    assert.match(senses, /working\s*2/);
    assert.match(senses, /Missing: sentry/);
  });

  await t.test('the lessons link', async () => {
    await load(autonomyFixture(), '#trust');
    await soon("!!document.querySelector('#trust a.linkish[href^=\"#loop\"]')", 'the lessons link');
    assert.equal(await p.ev("document.querySelector('#trust a.linkish[href^=\"#loop\"]').getAttribute('href')"), '#loop/orient?kind=lesson');
    assert.equal(await text('#trust a.linkish[href^="#loop"]'), 'the lessons it counted');
    await p.ev("document.querySelector('#trust a.linkish[href^=\"#loop\"]').click(); void 0");
    await soon("location.hash === '#loop/orient?kind=lesson'", 'landed on the lessons');
  });

  await t.test('kinds in words', async () => {
    const fx = autonomyFixture();
    await load(fx, '#trust');
    await soon(`!!document.querySelector(${JSON.stringify(`${KINDS} tbody tr`)})`, 'the kinds table');
    const rows = await rowsOf(KINDS);
    assert.deepEqual(rows.map((r) => r[0]), fx.patch.ooda.trust.map((x) => x.class_name));
    for (const r of rows) {
      assert.ok(LEVELS.some((l) => r[1].startsWith(l)), `Now in words: ${r[1]}`);
      assert.ok(LEVELS.includes(r[2]), `At most in words: ${r[2]}`);
    }
    assert.deepEqual(await texts(`${KINDS} thead th`), ['Kind of decision', 'Now', 'At most', 'Agreed with you', 'Corrected']);
    assert.deepEqual(await texts(`${MOVES} thead th`), ['Kind of decision', 'To', 'Why', 'When']);
    const seen = async (scope) => p.ev(`(() => { const r = document.querySelector(${JSON.stringify(scope)}); return [r.textContent, ...[...r.querySelectorAll('[title], [aria-label]')].flatMap((e) => [e.getAttribute('title') ?? '', e.getAttribute('aria-label') ?? ''])].join('\\n'); })()`);
    const page = await seen('#trust');
    for (const id of fx.ids.classes) assert.ok(!page.includes(id), `no ${id} on the page`);
    assert.ok(await openRow(KINDS, 0), 'a kind opens');
    await soon("!!document.querySelector('#drawer-body .attrs')", 'the kind drawn');
    const peek = await seen('#drawer');
    for (const id of fx.ids.classes) assert.ok(!peek.includes(id), `no ${id} in the peek`);
    await closePeek();
  });

  await t.test('ready to ask for more', async () => {
    const fx = autonomyFixture();
    await load(fx, '#trust');
    await soon(`!!document.querySelector(${JSON.stringify(`${KINDS} tbody tr`)})`, 'the kinds table');
    const rows = await rowsOf(KINDS);
    fx.patch.ooda.trust.forEach((k, i) => {
      assert.equal(rows[i][1].includes('ready to ask for more'), k.class === fx.ids.canAsk, `${k.class_name}: the badge only when it can ask`);
    });
  });

  await t.test("a kind's peek", async () => {
    const fx = autonomyFixture();
    await load(fx, `#class/${fx.ids.newFeature}`);
    await soon("!document.getElementById('drawer').hidden && DRAWER.kind === 'class' && !!document.querySelector('#drawer-body .attrs') && !!document.querySelector('#drawer-body .lvl')", 'the kind peek');
    assert.equal(await text('#drawer-bar-title .dtitle'), fx.patch.ooda.trust.find((k) => k.class === fx.ids.newFeature).class_name);
    assert.equal(await text('#drawer-bar-title .dtype .badge'), 'Kind of decision');
    assert.equal(await p.ev("document.querySelector('#drawer-body').firstElementChild.matches('section.attrs')"), true, 'the properties first');
    assert.deepEqual((await texts('#drawer-body .attrs dt')).slice(0, 6), ['Now', 'At most', 'Since', 'Agreed with you', 'Corrected', 'How it changes']);
    assert.equal(await p.ev("document.querySelectorAll('#drawer-body .lvl').length"), 3);
    assert.equal(await p.ev("document.querySelectorAll('#drawer-body .lvl.now').length"), 1);
    assert.match(await text('#drawer-body .lvl.now'), new RegExp(`^${LEVELS[1]}`));
    assert.match(await text('#drawer-body .lvl.now'), /now$/);
    // since it last moved: the answers after its newest move, and the calls after it, never one before
    const open = await p.ev("[...document.querySelectorAll('#drawer-body .psect .rowline[data-open]')].map((r) => r.dataset.open)");
    const want = [...fx.ids.agreement[fx.ids.newFeature].slice(1).map((id) => `q/${id}`), ...fx.ids.acts[fx.ids.newFeature].slice(1).map((id) => `act/${id}`)];
    assert.deepEqual([...open].sort(), [...want].sort());
    assert.ok(!open.includes(`q/${fx.ids.nfBeforeMove}`), 'the question answered before the move is absent');
    assert.equal(await p.ev("document.querySelectorAll('#drawer-body .psect .rowline[data-open][tabindex=\"0\"][role=\"link\"]').length"), want.length);
    assert.equal(await p.ev("document.querySelectorAll('#drawer-body button, #drawer-body form, #drawer-body select, #drawer-body input, #drawer-body textarea').length"), 0, 'no control in the peek');
    // a row opens its record
    await p.ev(`document.querySelector('#drawer-body .rowline[data-open="act/${fx.ids.acts[fx.ids.newFeature][2]}"]').click(); void 0`);
    await soon(`DRAWER.kind === 'act' && DRAWER.id === ${JSON.stringify(fx.ids.acts[fx.ids.newFeature][2])}`, 'the act opened');
    await closePeek();
  });

  await t.test('evidence the page does not hold', async () => {
    const fx = autonomyFixture();
    // a question its agreement counts that /api/data's answered list doesn't hold: kept, with a muted dot
    const q = 'q-20261101-000000000-gone';
    fx.patch.ooda.trust.find((k) => k.class === fx.ids.newFeature).agreement_questions.push(q);
    await load(fx, `#class/${fx.ids.newFeature}`);
    await soon(`!!document.querySelector('#drawer-body .rowline[data-open="q/${q}"]')`, 'the unheld question listed');
    assert.equal(await p.ev(`document.querySelector('#drawer-body .rowline[data-open="q/${q}"] .dot').className`), 'dot', 'a neutral dot, not a colour');
    assert.equal(await p.ev(`document.querySelector('#drawer-body .rowline[data-open="act/${fx.ids.acts[fx.ids.newFeature][2]}"] .dot').className`), 'dot blue', 'a call keeps its blue dot');
    await closePeek();
  });

  await t.test('Trust rows open', async () => {
    const fx = autonomyFixture();
    await load(fx, '#trust');
    await soon(`!!document.querySelector(${JSON.stringify(`${KINDS} tbody tr`)})`, 'the kinds table');
    for (const [i, how] of [[0, 'click'], [1, 'enter'], [3, 'click']]) {
      assert.deepEqual(await openRow(KINDS, i, how), { kind: 'class', id: fx.patch.ooda.trust[i].class }, `kind row ${i} by ${how}`);
      await closePeek();
    }
    // the newest moves: priority-change's correction (an hour ago), then incident-fix's answer (two hours ago)
    const moves = await rowsOf(MOVES);
    assert.equal(moves.length, 8);
    assert.match(moves[0][2], /^your correction: /);
    assert.equal(moves[1][2], 'your answer');
    assert.deepEqual(await openRow(MOVES, 0, 'click'), { kind: 'act', id: fx.ids.moveCorrection[fx.ids.priorityChange] });
    await closePeek();
    assert.deepEqual(await openRow(MOVES, 1, 'enter'), { kind: 'q', id: fx.ids.moveAnswer[fx.ids.incidentFix] });
    await closePeek();
  });

  await t.test('an unknown kind', async () => {
    await load(autonomyFixture(), '#class/nope');
    await soon("!document.getElementById('drawer').hidden && DRAWER.kind === 'class'", 'the peek');
    await soon("document.getElementById('drawer-body').textContent.includes('No kind of decision by that name.')", 'not found');
    // R2: the id it was asked for shows nowhere in the peek, as text, a title or a label
    assert.equal(await p.ev("(() => { const d = document.getElementById('drawer'); return [d.textContent, ...[...d.querySelectorAll('[title], [aria-label]')].flatMap((e) => [e.getAttribute('title') ?? '', e.getAttribute('aria-label') ?? ''])].join('\\n').includes('nope'); })()"), false, 'no class id in the peek');
    await closePeek();
  });

  await t.test('no autonomy', async () => {
    const fx = autonomyFixture();
    fx.patch.autonomy = null;
    await load(fx, '#trust');
    await soon("!!document.querySelector('#trust .card .sec')", 'the Trust page drawn');
    for (const l of ['Score', 'Trust', 'Senses']) assert.equal(await secText(l), 'None', `${l} says None`);
    await polls(2);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('redraw keeps focus', async () => {
    await load(autonomyFixture(), '#trust');
    await soon(`!!document.querySelector(${JSON.stringify(`${KINDS} tbody tr`)})`, 'the kinds table');
    assert.ok(await p.ev(`(() => { const tr = document.querySelector(${JSON.stringify(`${KINDS} tbody tr`)}); tr.focus(); window.__f = tr; return document.activeElement === tr; })()`));
    await polls(2);
    assert.equal(await p.ev('document.activeElement === window.__f && window.__f.isConnected'), true);
  });

  await t.test('a sorted table holds', async () => {
    const fx = autonomyFixture();
    await load(fx, '#trust');
    await soon(`!!document.querySelector(${JSON.stringify(`${KINDS} tbody tr`)})`, 'the kinds table');
    const names = fx.patch.ooda.trust.map((x) => x.class_name);
    assert.deepEqual((await rowsOf(KINDS)).map((r) => r[0]), names);
    const HEAD = `${KINDS} button.sort[data-col="0"]`;
    const sortBy = async () => {
      const at = await p.ev(`(() => { const b = document.querySelector(${JSON.stringify(HEAD)}); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      await p.clickAt(at.x, at.y);
    };
    const asc = [...names].sort((a, b) => a.localeCompare(b));
    assert.notDeepEqual(asc, names, 'the fixture is not already in name order');
    await sortBy();
    await soon(`document.querySelector(${JSON.stringify(`${KINDS} th`)}).getAttribute('aria-sort') === 'ascending'`, 'sorted up');
    assert.deepEqual((await rowsOf(KINDS)).map((r) => r[0]), asc);
    assert.equal(await p.ev(`document.activeElement === document.querySelector(${JSON.stringify(HEAD)})`), true, 'focus on the header');
    await polls(2);
    assert.deepEqual((await rowsOf(KINDS)).map((r) => r[0]), asc, 'the order held through two polls');
    assert.equal(await p.ev(`document.activeElement === document.querySelector(${JSON.stringify(HEAD)})`), true, 'focus held on the header');
    await sortBy();
    await soon(`document.querySelector(${JSON.stringify(`${KINDS} th`)}).getAttribute('aria-sort') === 'descending'`, 'sorted down');
    assert.deepEqual((await rowsOf(KINDS)).map((r) => r[0]), [...asc].reverse());
    assert.equal(await p.ev(`document.activeElement === document.querySelector(${JSON.stringify(HEAD)})`), true, 'focus on the header again');
  });

});

test('the Autonomy pages (part 2 of 4: Awareness and Governance)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-autonomy-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 6), DEVTEAM_PORT_BASE: String(PORTS + 7), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'autonomy');
  // the project's exterior, written and on main, so the fixture's written Project file has a file to peek
  write(path.join(root, 'docs/devteam/project/exterior.md'), '# Exterior\n\nWhat the project looks like from outside: its users, its hosts and the services it talks to.\n\nThe checkout runs on one host behind a proxy, and reads cards through the processor.\n');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root });
  git('add', '-A');
  git('commit', '-qm', 'the project');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const soon = soonIn(p);

  // a fresh document with fx's data: the previous init script removed, the new one added, then a load
  // from about:blank (a hash change alone keeps the old document and its script)
  let script = null;
  const load = async (fx, hash = '#trust') => {
    // nothing still saving: the page asks before leaving while a send is out (beforeunload), and that dialog, which
    // nothing here answers, holds the tab, Page.navigate unanswered (kit-1369, as kit-914 found in dashboard-efficiency)
    await soon("typeof SAVING !== 'number' || SAVING === 0", 'nothing still saving');
    if (script) await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    script = (await p.send('Page.addScriptToEvaluateOnNewDocument', { source: fx.init })).identifier;
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'a blank page');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    // and loaded (kit-784): until the load event, Chrome makes a script's hash change with no user gesture (every
    // p.ev here) replace the entry rather than add one, so a Back or a close after it would land off the page
    await soon("document.readyState === 'complete' && typeof DATA !== 'undefined' && !!DATA && !document.querySelector('main.waiting')", 'the dashboard drawn');
    // and its charts drawn at their width: fitCharts draws a chart on a later frame when its page wasn't shown yet,
    // and a chart drawn after this would move what a test then clicks (a chart with no width is skipped, as there)
    await soon("[...document.querySelectorAll('main.page > section.on .fit[data-fit]')].every((e) => !e.clientWidth || +e.dataset.w === Math.floor(e.clientWidth))", "the page's charts drawn");
  };
  // text, whitespace folded: of the first match, and of every match
  const text = (sel) => p.ev(`(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`);
  const texts = (sel) => p.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())`);
  // the body rows of the table(s) under sel, each as its cells' text (a "None" row included)
  const ROWS = (sel) => `[...document.querySelectorAll(${JSON.stringify(`${sel} tbody tr`)})]`;
  const rowsOf = (sel) => p.ev(`${ROWS(sel)}.map((r) => [...r.cells].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()))`);
  const drawerOpen = "!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open')";
  // row i of rowsOf(sel) pressed: a click on a spot of it no link or button holds, or Enter with the row focused
  const pressRow = async (sel, i, how) => {
    if (how === 'click') {
      const at = await p.ev(`(() => {
        const tr = ${ROWS(sel)}[${i}];
        if (!tr) return null;
        tr.scrollIntoView({ block: 'center' });
        const r = tr.getBoundingClientRect();
        const y = r.top + r.height / 2;
        for (let x = r.left + 2; x < r.right - 1; x += 6) {
          const e = document.elementFromPoint(x, y);
          if (e && tr.contains(e) && !e.closest('a, button, input, select, textarea, summary, label')) return { x, y };
        }
        return null;
      })()`);
      assert.ok(at, `row ${i} of ${sel}: no spot to click`);
      await p.clickAt(at.x, at.y);
    } else if (how === 'enter') {
      assert.ok(await p.ev(`(() => { const tr = ${ROWS(sel)}[${i}]; if (!tr) return false; tr.scrollIntoView({ block: 'center' }); tr.focus(); return document.activeElement === tr; })()`), `row ${i} of ${sel}: not focusable`);
      await p.key('Enter');
    } else assert.fail(`pressRow: how is 'click' or 'enter', not ${how}`);
  };
  // row i pressed, then a wait on the page (no fixed delay: a loaded runner opens late) until the peek shows
  // and names its record, a kind and an id, read in one look; the row's kind and id, or a failure if it never opens
  const openRow = async (sel, i, how = 'click') => {
    await pressRow(sel, i, how);
    return soon(`(${drawerOpen} && !!DRAWER.kind && DRAWER.id != null) ? { kind: DRAWER.kind, id: DRAWER.id } : null`, `row ${i} of ${sel} opens a record`);
  };
  // row i pressed, then watched for 1 s: true if no peek showed (that nothing opens can only be watched for a while)
  const opensNothing = async (sel, i, how = 'click') => {
    await pressRow(sel, i, how);
    const end = Date.now() + 1000;
    while (Date.now() < end) {
      if (await p.ev(`${drawerOpen} && !!DRAWER.kind`)) return false;
      await new Promise((r) => setTimeout(r, 50));
    }
    return true;
  };
  // the open peek closed (Escape), and gone
  const closePeek = async () => {
    if (!(await p.ev(drawerOpen))) return;
    await p.key('Escape');
    await soon("document.getElementById('drawer').hidden", 'the peek closed');
  };
  // n more of the page's /api/data reads (its 10 s poll, run every 300 ms)
  const polls = async (n) => {
    const from = await p.ev('window.__polls');
    await soon(`window.__polls >= ${from + n}`, `${n} more polls`);
  };

  // ---- Awareness (T4): one Awareness Score card, Efficiency's charts and suggestion list ----
  const AW_WORDS = ['signals explained within a day', 'fixed incidents that left a lesson', 'lessons sessions use', 'fresh starts given what they need'];
  const awSec = (label) => p.ev(`(() => { const s = [...document.querySelectorAll('#awareness .card .sec')].find((x) => x.querySelector('.lbl')?.textContent.trim() === ${JSON.stringify(label)}); return s ? s.querySelector('.sec-b').textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  const AW_ITEM = (id) => `document.querySelector('#awareness [data-sugg="' + CSS.escape(${JSON.stringify(id)}) + '"]')`;
  const AW_VIEW = (id) => `#awareness?suggestion=${encodeURIComponent(id)}`;
  const awDrawn = () => soon("!!document.querySelector('#awareness .card .sec')", 'the Awareness page drawn');

  await t.test('the Awareness card', async () => {
    await load(autonomyFixture(), '#awareness');
    await awDrawn();
    assert.equal(await p.ev("document.querySelectorAll('#awareness .card').length"), 1);
    assert.equal(await p.ev("[...document.querySelector('#awareness .card .card-head').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()"), 'Orientation Score');
    assert.deepEqual(await texts('#awareness .card .sec .lbl'), ['Score', 'Suggestions']);
    const score = await awSec('Score');
    assert.match(score, /\b71%/);
    assert.match(score, /last week 66%/);
    // this week's parts: each in its words with "c of o", the starts part (0 of 0) none
    const parts = await p.ev("[...document.querySelectorAll('#awareness .aw-parts .stat')].map((s) => [s.querySelector('.k').textContent.trim(), s.querySelector('b').textContent.trim()])");
    assert.deepEqual(parts.map((x) => x[0]), AW_WORDS);
    assert.deepEqual(parts.slice(0, 3).map((x) => x[1]), ['3 of 4 · 75%', '2 of 3 · 67%', '5 of 7 · 71%']);
    assert.equal(parts[3][1], 'none');
    // the line, broken at the null week: two runs
    await soon("!!document.querySelector('#awareness [data-fit=\"aw-score\"] path.line')", 'the score line drawn');
    assert.equal(await p.ev("(document.querySelector('#awareness [data-fit=\"aw-score\"] path.line').getAttribute('d').match(/M/g) || []).length"), 2);
    assert.equal(await p.ev("document.querySelector('#awareness circle.tw').dataset.i"), '11');
    assert.equal(await p.ev("document.querySelectorAll('#awareness .card .sparkline').length"), 4);
  });

  await t.test('suggestions', async () => {
    await load(autonomyFixture(), '#awareness');
    await awDrawn();
    assert.deepEqual(await texts('#awareness .sugg-n'), ['1', '2', '3']);
    assert.deepEqual(await texts('#awareness .sugg-go'), ['Learn from a fixed incident', 'Retire lessons nobody is given', 'Explain something that keeps happening']);
    assert.equal(await p.ev("document.querySelectorAll('#awareness button').length"), 0);
  });

  await t.test('a suggestion starts its thread', async () => {
    const fx = autonomyFixture();
    const [one, two, three] = fx.ids.suggestions;
    await load(fx, '#awareness');
    await awDrawn();
    await p.ev('window.__writes.length = 0; void 0');
    await p.click(`#awareness [data-sugg="${one}"]`);
    await soon(`TL.draft?.subject?.view === ${JSON.stringify(AW_VIEW(one))}`, 'a draft on the first');
    assert.equal(await p.ev('TL.draft.subject.kind'), 'page');
    assert.equal(await p.ev(`TL.draft.subject.view`), '#awareness?suggestion=aw-incident-p-1');
    assert.equal(await p.ev(`tlRowOf(TL.draft.subject).el === ${AW_ITEM(one)}`), true, 'the item is its row');
    await p.ev('tlClose(); void 0');
    await p.ev(`(${AW_ITEM(two)}).focus(); void 0`);
    await p.key('Enter');
    await soon(`TL.draft?.subject?.view === ${JSON.stringify(AW_VIEW(two))}`, 'a draft by Enter');
    await p.ev('tlClose(); void 0');
    assert.deepEqual(await p.ev('window.__writes'), []);
    // an open thread on the third: a click opens it
    const TH3 = 't-20261116-000000003-owner';
    await p.ev(`window.__fx.threads.push(${JSON.stringify({ id: TH3, title: 'Explain something that keeps happening', subject: { kind: 'page', view: AW_VIEW(three), quote: 'x' }, status: 'open', outcome: null, ready: null, turns: [], questions: [], waiting: 'owner', created_at: new Date(Date.now() - 3600000).toISOString(), resolved_at: null, activity_at: new Date(Date.now() - 3600000).toISOString(), first_reply_ms: null })}); void 0`);
    await soon(`TL.threads.some((t) => t.id === ${JSON.stringify(TH3)})`, 'the threads read');
    await p.click(`#awareness [data-sugg="${three}"]`);
    await soon(`TL.open === ${JSON.stringify(TH3)}`, 'the open thread opened');
    assert.equal(await p.ev('TL.draft'), null);
    await p.ev('tlClose(); void 0');
    assert.deepEqual(await p.ev('window.__writes'), []);
  });

  await t.test("where an Awareness suggestion's thread lives", async () => {
    await load(autonomyFixture(), '#awareness');
    assert.equal(await p.ev("tWhere({ kind: 'page', view: '#awareness?suggestion=aw-x' })"), 'Orientation');
    assert.equal(await p.ev("tWhere({ kind: 'page', view: '#efficiency?suggestion=eff-x' })"), 'Efficiency');
  });

  await t.test('plain words', async () => {
    await load(autonomyFixture(), '#awareness');
    await awDrawn();
    const words = await p.ev("(() => { const c = document.getElementById('awareness').cloneNode(true); c.querySelector('.card-head')?.remove(); return c.textContent; })()");
    assert.match(await p.ev("document.querySelector('#awareness .card-head').textContent"), /^\s*Orientation Score/);
    assert.doesNotMatch(words, /informed|orient|debt/i);
  });

  await t.test('no awareness', async () => {
    const fx = autonomyFixture();
    fx.patch.orientation = null;
    await load(fx, '#awareness');
    await awDrawn();
    for (const l of ['Score', 'Suggestions']) assert.equal(await awSec(l), 'None', `${l} says None`);
    assert.equal(await text('#n-awareness'), '');
    await polls(2);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  // ---- Governance (T5): the files in three sections, each a read-only file peek; a paragraph is a thread's subject ----
  const GOV_TBL = (g) => `#governance [data-tbl="gov:${g}"]`;
  const govDrawn = () => soon("!!document.querySelector('#governance .card .sec tbody tr')", 'the Governance page drawn');
  const govSec = (label) => p.ev(`(() => { const s = [...document.querySelectorAll('#governance .card .sec')].find((x) => x.querySelector('.lbl')?.textContent.trim() === ${JSON.stringify(label)}); return s ? [...s.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\\s+/g, ' ').trim())) : null; })()`);
  const fileView = (path) => `#file?path=${encodeURIComponent(path)}`;
  const PEEK_MD = "!!document.querySelector('#drawer-body .md p')";
  // the peek rendered and done redrawing: its history arrives after the file and redraws it (its properties grow, so
  // what is under them moves), and until then the History card says Loading…; and done sliding in (its transform's
  // transition, --dur, moves everything in it sideways until it ends)
  const peekSettled = (what) => soon(`${PEEK_MD} && !document.querySelector('#drawer-body .loading') && document.getElementById('drawer').getAnimations().length === 0`, `${what}: the peek redrawn with its history, at rest`);
  // Shift held and the pointer moved over the i-th of the peek's rendered blocks matching sel (kept as window.__blk)
  const pointAt = async (sel, i) => {
    const at = await p.ev(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return null; window.__blk = e; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(40, r.width / 2)), y: Math.round(r.top + r.height / 2) }; })()`);
    assert.ok(at, `no ${sel} [${i}] in the peek`);
    await p.hold('Shift', true);
    await p.move(at.x, at.y, 8);
    return at;
  };
  // a paragraph pinned, outlined, Shift+clicked into a draft, sent: the POST's subject and its Threads-panel row
  const pinParagraph = async (path) => {
    await peekSettled('the rendered file');
    const at = await pointAt('#drawer-body .md p', 1);
    await soon('TL.hit?.el === window.__blk', 'the paragraph pointed at');
    const off = await p.ev("(() => { const h = document.getElementById('tl-hl').getBoundingClientRect(), r = window.__blk.getBoundingClientRect(); return [h.left - (r.left - 3), h.top - (r.top - 3), h.width - (r.width + 6), h.height - (r.height + 6)]; })()");
    assert.ok(off.every((d) => Math.abs(d) <= 1), `the outline is the paragraph grown by 3px: ${off}`);
    await p.clickAt(at.x, at.y, 8);
    await p.hold('Shift', false);
    await soon('!!TL.draft', 'a draft on the paragraph');
    const quote = await p.ev("window.__blk.textContent.replace(/\\s+/g, ' ').trim()");
    assert.ok(Buffer.byteLength(quote) <= 300, 'a paragraph under the quote cap');
    const subject = { kind: 'page', view: fileView(path), quote };
    assert.deepEqual(await p.ev('TL.draft.subject'), subject);
    await p.ev('window.__writes.length = 0; void 0');
    // the send's answer held (kit-1369): the server writes the thread before its command exits and the POST answers, so
    // the page can show the thread (a threads read on the log growing) while the send is still out. Held until the
    // page shows it, then 3 s more, that order is made sure of here: the next load() must wait for the send
    await p.ev(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o); if (String(u?.url ?? u).endsWith('/api/thread-new')) { const end = Date.now() + 10000; while (Date.now() < end && !TL.threads.some((t) => t.subject?.view === ${JSON.stringify(subject.view)} && t.subject?.quote === ${JSON.stringify(quote)} && !String(t.id).startsWith('pending-'))) await new Promise((w) => setTimeout(w, 50)); await new Promise((w) => setTimeout(w, 3000)); } return r; }; })(); void 0`);
    await p.click('#tl-c-text');
    await p.type('reword this');
    await p.click('[data-tl-send]');
    await soon("window.__writes.some((w) => w.url === '/api/thread-new')", 'the thread posted');
    const w = await p.ev("window.__writes.filter((x) => x.url === '/api/thread-new')");
    assert.equal(w.length, 1);
    assert.equal(w[0].method, 'POST');
    assert.deepEqual(JSON.parse(w[0].body).subject, subject);
    const id = await soon(`TL.threads.find((t) => t.subject?.view === ${JSON.stringify(subject.view)} && t.subject?.quote === ${JSON.stringify(quote)} && !String(t.id).startsWith('pending-'))?.id`, 'the thread read back');
    assert.equal(await p.ev('SAVING > 0'), true, 'the send still out when the page shows its thread');
    assert.equal(await p.ev(`thInPanelId(${JSON.stringify(id)})`), true, 'a Threads-panel thread');
    await p.ev("tlClose(); thGo({ th: 'open' }); void 0");
    await soon(`!!document.querySelector('#tl-list [data-tl-open="${id}"]')`, 'listed in the Threads panel');
    await p.ev('thGo({}); void 0');
  };

  await t.test('Governance in three sections', async () => {
    const fx = autonomyFixture();
    await load(fx, '#governance');
    await govDrawn();
    assert.equal(await p.ev("document.querySelectorAll('#governance .card').length"), 1);
    assert.equal(await p.ev("[...document.querySelector('#governance .card .card-head').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()"), 'Files');
    assert.deepEqual(await texts('#governance .card .sec .lbl'), ['Governance', 'Process', 'Project']);
    for (const [g, label] of [['governance', 'Governance'], ['process', 'Process'], ['project', 'Project']]) {
      const want = fx.governance.files.filter((f) => f.group === g);
      const rows = await govSec(label);
      assert.deepEqual(rows.map((r) => r.slice(0, 2)), want.map((f) => [f.state ? `${f.title} ${f.state}` : f.title, f.path]), `${label}'s rows`);
      rows.forEach((r, i) => (want[i].written ? assert.notEqual(r[2], '—') : assert.equal(r[2], '—')));
    }
    assert.equal(await p.ev(`[...document.querySelectorAll('#governance .badge')].find((b) => b.textContent.trim() === 'changed here')?.closest('tr').textContent.includes(${JSON.stringify(fx.ids.governance.changed)})`), true);
    assert.equal(await p.ev(`[...document.querySelectorAll('#governance .badge')].find((b) => b.textContent.trim() === 'not written yet')?.closest('tr').textContent.includes(${JSON.stringify(fx.ids.governance.notWritten)})`), true);
  });

  await t.test('a file opens read-only', async () => {
    const fx = autonomyFixture();
    const g = fx.ids.governance;
    await load(fx, '#governance');
    await govDrawn();
    for (const [sel, i, how, id] of [[GOV_TBL('governance'), 1, 'click', g.changed], [GOV_TBL('process'), 0, 'enter', g.process], [GOV_TBL('project'), 1, 'click', g.written], [GOV_TBL('governance'), 0, 'enter', g.constitution]]) {
      assert.deepEqual(await openRow(sel, i, how), { kind: 'file', id }, `${id} by ${how}`);
      await soon(PEEK_MD, `${id} rendered`);
      assert.equal(await p.ev("document.getElementById('drawer-body').firstElementChild?.matches('section.attrs')"), true, 'properties first');
      assert.equal(await p.ev("document.querySelectorAll('#drawer-body textarea, #drawer-body form, #drawer-body input, #drawer-body [contenteditable]').length"), 0, 'no editor');
      assert.deepEqual(await p.ev("[...document.querySelectorAll('#drawer-body button')].filter((b) => !b.matches('[data-mdview]')).map((b) => b.outerHTML)"), [], 'no button but the view toggle');
      await closePeek();
    }
    // the not-written file: nothing to open, and no link in its row (A8)
    assert.equal(await p.ev(`(() => { const tr = ${ROWS(GOV_TBL('project'))}[0]; return !!tr && /not written yet/.test(tr.textContent) && !tr.querySelector('a'); })()`), true, 'the not-written row holds no link');
    assert.equal(await opensNothing(GOV_TBL('project'), 0, 'click'), true, 'the not-written row opens nothing by click');
    assert.equal(await opensNothing(GOV_TBL('project'), 0, 'enter'), true, 'the not-written row opens nothing by enter');
    assert.deepEqual(await p.ev('window.__writes'), []);
  });

  await t.test('Shift+click pins a paragraph', async () => {
    const fx = autonomyFixture();
    const g = fx.ids.governance;
    await load(fx, '#governance');
    await govDrawn();
    assert.deepEqual(await openRow(GOV_TBL('governance'), 1, 'click'), { kind: 'file', id: g.changed });
    await pinParagraph(g.changed);
    assert.equal(fileView(g.changed), '#file?path=docs%2Fdevteam%2Fgovernance%2Fquality.md');
    // the Project group's file, opened from the page
    await load(fx, '#governance');
    await govDrawn();
    assert.deepEqual(await openRow(GOV_TBL('project'), 1, 'click'), { kind: 'file', id: g.written });
    await pinParagraph(g.written);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('a listed file with a long path pins on Governance', async () => {
    const fx = autonomyFixture();
    const g = fx.ids.governance;
    await load(fx, '#governance');
    await govDrawn();
    assert.deepEqual(await openRow(GOV_TBL('governance'), 0, 'click'), { kind: 'file', id: g.constitution });
    await peekSettled('the rendered file');
    // the peek's paragraph, as the listing's file and as a listed file whose #file view is over the log's 200 bytes
    const long = `docs/devteam/governance/${'a-very-long-name-'.repeat(12)}.md`;
    const at = (path) => p.ev(`(() => { const was = DRAWER.id; GOV.files.push({ path: ${JSON.stringify(long)}, group: 'governance', title: 'Long', written: true }); DRAWER.id = ${JSON.stringify(path)};
      try { return tSubjectAt(document.querySelector('#drawer-body .md p'), 0, 0, () => null)?.subject?.view ?? null; } finally { DRAWER.id = was; GOV.files.pop(); } })()`);
    assert.equal(await at(g.constitution), fileView(g.constitution));
    assert.ok(Buffer.byteLength(fileView(long)) > 200, 'the long view is over 200 bytes');
    assert.equal(await at(long), '#governance');
    await closePeek();
  });

  await t.test("a peek outside Governance's list", async () => {
    await load(autonomyFixture(), '#governance');
    await govDrawn();
    // a kit file the listing doesn't name (the bare project has no README): its router home is Governance, but
    // the listing decides (C8)
    await p.ev("location.hash = '#file?path=docs%2Fdevteam%2Fprocess%2Fplanning.md&title=Planning'; void 0");
    await soon(`DRAWER.kind === 'file' && DRAWER.id === 'docs/devteam/process/planning.md' && ${PEEK_MD}`, 'planning.md rendered');
    await peekSettled('planning.md settled');
    assert.equal(await p.ev("govListed('docs/devteam/process/planning.md') || !GOV.files?.length"), false, 'a listing without it');
    await pointAt('#drawer-body .md p', 0);
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await p.ev('TL.hit'), null);
    await p.hold('Shift', false);
  });

  await t.test('governance unreachable', async () => {
    const fx = autonomyFixture();
    fx.governance = 500;
    await load(fx, '#governance');
    // the error is the governance flash, not a red line in the page (kit-733)
    await soon(`/boom/.test(flashState().list().find((e) => e.key === 'governance')?.detail ?? '')`, 'the error flashed');
    assert.equal(await p.ev("document.querySelectorAll('#governance .err').length"), 0, 'no red line in the page');
    await polls(2);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('a reply that is not a listing', async () => {
    const fx = autonomyFixture();
    fx.governance = { nope: 1 };
    await load(fx, '#governance');
    await soon(`!!flashState().list().find((e) => e.key === 'governance')`, 'the error flashed');
    assert.equal(await p.ev("document.querySelectorAll('#governance .err').length"), 0, 'no red line in the page');
    assert.equal(await p.ev("document.querySelectorAll('#governance .sec').length"), 0, 'no empty sections');
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('a failed re-read keeps the last listing', async () => {
    const fx = autonomyFixture();
    await load(fx, '#governance');
    await govDrawn();
    const before = await govSec('Governance');
    await p.ev('window.__fx.governance = 500; loadGovernance(true); void 0');
    await soon(`/boom/.test(flashState().list().find((e) => e.key === 'governance')?.detail ?? '')`, 'the error flashed');
    assert.deepEqual(await govSec('Governance'), before, 'the last listing still shown');
    assert.equal(await p.ev("document.querySelectorAll('#governance .err').length"), 0, 'no red line above the listing');
    // read again, the flash goes
    await p.ev(`window.__fx.governance = ${JSON.stringify(fx.governance)}; loadGovernance(true); void 0`);
    await soon(`!flashState().list().find((e) => e.key === 'governance')`, 'the flash gone');
    assert.deepEqual(await govSec('Governance'), before);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

});
