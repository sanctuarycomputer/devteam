import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, autonomyFixture, bareProject, dashboardOnFreePort, write } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-autonomy-fixture.mjs';

test('the Autonomy pages (part 3 of 4: Sensors, Fleet, and the sensor peek to hostile strings)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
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

  // ---- Sensors (T6): Production (the incidents board, a card a sensor) and Fleet (Health's tables) ----
  const J = JSON.stringify;
  const FLEET = (n) => `#monitoring [data-tbl="fleet:${n}"]`;
  const SCARD = (n) => `#monitoring .sensor-card[data-open="sensor/${n}"]`;
  // a card head's own label: its text nodes, without the icon and the .grow extra
  const headLabels = (sel) => p.ev(`[...document.querySelectorAll(${J(sel)})].map((h) => [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim())`);
  const selectedTab = () => p.ev("document.querySelector('#monitoring [role=\"tab\"][aria-selected=\"true\"]')?.dataset.tab ?? null");
  const productionDrawn = () => soon("!!document.querySelector('#monitoring .sensor-card') && !!document.querySelector('#incidents')", 'Production drawn');
  const fleetDrawn = () => soon(`!!document.querySelector(${J(`${FLEET('findings')} tr[data-row]`)})`, 'Fleet drawn');
  // a peek section's body text, and the hashes its rows open (null: no such section)
  const PSECT = (title) => `[...document.querySelectorAll('#drawer-body .psect')].find((x) => x.querySelector('.card-head .grow')?.textContent.trim() === ${J(title)})`;
  const psectText = (title) => p.ev(`(() => { const s = ${PSECT(title)}; return s ? s.querySelector('.psect-body').textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  const psectOpens = (title) => p.ev(`(() => { const s = ${PSECT(title)}; return s ? [...s.querySelectorAll('.rowline[data-open]')].map((r) => decodeURIComponent(r.dataset.open)) : null; })()`);

  await t.test('Sensors has two tabs', async () => {
    await load(autonomyFixture(), '#sensors');
    await productionDrawn();
    assert.equal(await p.ev("document.getElementById('monitoring').classList.contains('no-shell')"), false);
    const tabs = await texts('#monitoring [role="tab"]');
    assert.equal(tabs.length, 2, tabs.join(' | '));
    assert.match(tabs[0], /^Production\b/);
    assert.match(tabs[1], /^Fleet\b/);
    assert.equal(await selectedTab(), 'production');
    // the incidents card first, then one card per sensor, in the order the server gives them
    assert.deepEqual(await headLabels('#monitoring .g12 > .card > .card-head'), ['Incidents', 'hub', 'kit-github', 'errors']);
    assert.equal(await p.ev("!!document.querySelector('#monitoring .g12 > .card:first-child #incidents')"), true);
    assert.equal(await p.ev("document.querySelectorAll('#monitoring .sensor-card').length"), 3);
    for (const id of ['sensor-feed', 'sensor-exceptions']) assert.equal(await p.ev(`!!document.getElementById(${J(id)})`), false, `no #${id}`);
    const heads = await texts('#monitoring h1, #monitoring h2, #monitoring h3, #monitoring h4, #monitoring .card-head');
    for (const h of ['Observations', 'Exceptions and errors']) assert.ok(!heads.some((x) => x.startsWith(h)), `no heading ${h}: ${heads.join(' | ')}`);
    // the error tracker's card shows its events by level (C7), as the probe's does
    const tracker = await text(SCARD('errors'));
    assert.match(tracker, /\berror 5\b/);
    assert.match(tracker, /\bwarn 3\b/);
    assert.match(await text(SCARD('kit-github')), /\binfo 8\b/);
    // a card is a button to the keyboard
    assert.equal(await p.ev(`[...document.querySelectorAll('#monitoring .sensor-card')].every((c) => c.getAttribute('role') === 'button' && c.getAttribute('tabindex') === '0')`), true);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('the tabs count zero', async () => {
    const fx = autonomyFixture();
    fx.patch.sensors = [];
    fx.patch.metrics.findings = [];
    await load(fx, '#sensors');
    await soon("document.querySelectorAll('#monitoring [role=\"tab\"]').length === 2", 'the tabs');
    assert.deepEqual(await texts('#monitoring [role="tab"]'), ['Production 0', 'Fleet 0']);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('the incidents board by stage', async () => {
    const fx = autonomyFixture();
    const inc = fx.ids.incidents;
    await load(fx, '#sensors');
    await soon("!!document.querySelector('#incidents .tcard')", 'the incident board');
    assert.deepEqual(await texts('#incidents .board.inc > .col > h3 > span:first-child'), ['Open', 'Investigating', 'Fixing', 'Watching', 'Resolved']);
    const col = (i) => p.ev(`(() => { const c = document.querySelectorAll('#incidents .board.inc > .col')[${i}]; return c ? [...c.querySelectorAll('.tcard')].map((x) => decodeURIComponent(x.dataset.open)) : null; })()`);
    const P = (...ks) => ks.map((k) => `problem/${inc[k]}`);
    assert.deepEqual(await col(0), P('new', 'regressed'));
    assert.deepEqual(await col(1), P('triaged'));
    assert.deepEqual(await col(2), P('fixing', 'merged'));
    assert.deepEqual(await col(3), P('verifying'));
    assert.deepEqual(await col(4), P('resolved'));
    const card = (id) => `document.querySelector('#incidents .tcard[data-open="problem/${encodeURIComponent(id)}"]')`;
    assert.equal(await p.ev(`${card(inc.regressed)}.classList.contains('blocked')`), true, 'the regressed one marked red');
    assert.equal(await p.ev(`${card(inc.new)}.classList.contains('blocked')`), false);
    assert.match(await p.ev(`${card(inc.merged)}.textContent`), /merged, not yet verified/);
    assert.doesNotMatch(await p.ev(`${card(inc.fixing)}.textContent`), /not yet verified/);
    for (const x of fx.patch.incidents) {
      const c = (await p.ev(`${card(x.id)}.textContent`)).replace(/\s+/g, ' ');
      assert.match(c, new RegExp(`severity ${x.severity}\\b`), `${x.stage}: its severity`);
      assert.match(c, new RegExp(`\\b${x.events} event`), `${x.stage}: its events`);
      if (x.waiting) assert.ok(c.includes(x.waiting.replace(/ at \S+$/, '')), `${x.stage}: its waiting line: ${c}`);
    }
    // none: "None"
    await p.ev('window.__fx.patch.incidents = []; void 0');
    await polls(2);
    await soon("document.getElementById('incidents').textContent.trim() === 'None'", 'no incidents: None');
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test("a sensor card's trouble", async () => {
    await load(autonomyFixture(), '#sensors');
    await productionDrawn();
    const errors = await text(SCARD('errors'));
    assert.match(errors, /connection refused/);
    assert.match(errors, /trying again in 4 min/);
    const hub = await text(SCARD('hub'));
    assert.match(hub, /certificate 41 days left/);
    assert.doesNotMatch(hub, /trying again/);
    assert.match(hub, /checked /);
    const kg = await text(SCARD('kit-github'));
    assert.doesNotMatch(kg, /connection refused|trying again/);
    assert.match(kg, /ran /);
  });

  await t.test('Fleet', async () => {
    const fx = autonomyFixture();
    const m = fx.patch.metrics;
    await load(fx, '#sensors?st=fleet');
    await fleetDrawn();
    assert.equal(await selectedTab(), 'fleet');
    assert.deepEqual(await headLabels('#monitoring .card > .card-head'), ['Findings', 'Set aside', 'Checks before merge', 'Flaky tests', 'Slowest tests']);
    const all = await text('#monitoring');
    for (const h of ['Hours by phase', 'USD by phase', 'USD by model', 'Tokens']) assert.ok(!all.includes(h), `R1: no ${h} on Fleet`);
    // each finding with its next step
    const fs = await rowsOf(FLEET('findings'));
    assert.deepEqual(fs.map((r) => r[2]), m.findings.map((f) => f.suggestion));
    assert.match(fs[0][0], /no phase line for 3 hours/);
    assert.match(fs[0][1], /high/);
    // set aside: why, by, until
    const aside = await rowsOf(FLEET('aside'));
    assert.equal(aside.length, 1);
    assert.equal(aside[0][2], 'the suite is being split');
    assert.equal(aside[0][3], 'the supervisor');
    // the configured checks, trouble first; the one-off checks counted in the head, named in its title
    const gs = await rowsOf(FLEET('gates'));
    assert.deepEqual(gs.map((r) => r[0].split(' ')[0]), ['scripts', 'devteam']);
    assert.match(gs[0][0], /\bflaky\b/);
    assert.match(gs[0][3], /allowed because main failed too/);
    assert.doesNotMatch(gs[1][0], /flaky/);
    const gHead = `document.querySelector(${J(FLEET('gates'))}).closest('.card').querySelector('.card-head')`;
    assert.match(await p.ev(`${gHead}.textContent`), /\+ 2 one-off checks/);
    const tip = await p.ev(`${gHead}.querySelector('[title]')?.getAttribute('title') ?? ''`);
    for (const g of fx.ids.oneOff) assert.ok(tip.includes(g), `${g} named in the title: ${tip}`);
    assert.deepEqual((await rowsOf(FLEET('flaky'))).map((r) => r[0]), m.gates.flaky_tests.map((x) => x.name));
    assert.deepEqual((await rowsOf(FLEET('slowest'))).map((r) => r[0]), m.gates.slowest_tests.map((x) => x.name));
    // empty tables say None
    await p.ev('window.__fx.patch.metrics.acknowledged = []; void 0');
    await polls(2);
    await soon(`(document.querySelector(${J(FLEET('aside'))})?.textContent ?? '').trim().startsWith('Finding') && /None$/.test(document.querySelector(${J(FLEET('aside'))}).textContent.trim())`, 'Set aside: None');
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('the sensor peek', async () => {
    const fx = autonomyFixture();
    await load(fx, '#sensors');
    await productionDrawn();
    // a click on the tracker's card opens its peek
    await p.click(SCARD('errors'));
    await soon(`${drawerOpen} && DRAWER.kind === 'sensor' && DRAWER.id === 'errors'`, "the tracker's peek");
    await soon(`!!(${PSECT('Fingerprints')})`, 'its fingerprints');
    const obs = fx.ids.observations.errors.map((id) => `observation/${id}`);
    assert.deepEqual(await psectOpens('Observations it made'), obs);
    assert.match(await psectText('Observations it made'), /TypeError: card is undefined/);
    const incs = fx.patch.incidents.filter((x) => x.sensor === 'errors').map((x) => `problem/${x.id}`);
    assert.deepEqual((await psectOpens('Incidents')).sort(), incs.sort());
    assert.match(await psectText('Incidents'), /Receipts fail to mail after the fix/);
    const fp = await psectText('Fingerprints');
    assert.match(fp, /5 in 24h · 5 seen/);
    assert.match(fp, /3 in 24h · 3 seen/);
    assert.equal(await psectText('What it read'), null, 'a tracker reads fingerprints');
    // its sections come before its history
    assert.equal(await p.ev(`(() => { const s = ${PSECT('Incidents')}; const h = [...document.querySelectorAll('#drawer-body .psect')].find((x) => /^History/.test(x.querySelector('.card-head .grow')?.textContent.trim() ?? '')); return !h || !!(s.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), true);
    // a row opens its record: one by a click, the next by Enter
    await p.ev(`(${PSECT('Observations it made')}).querySelector('.rowline[data-open]').click(); void 0`);
    await soon(`DRAWER.kind === 'observation' && DRAWER.id === ${J(fx.ids.observations.errors[0])}`, 'an observation by a click');
    await p.ev('history.back(); void 0');
    await soon(`DRAWER.kind === 'sensor' && DRAWER.id === 'errors' && !!(${PSECT('Observations it made')})`, 'back on the peek');
    assert.equal(await p.ev(`(() => { const r = (${PSECT('Observations it made')}).querySelectorAll('.rowline[data-open]')[1]; r.focus(); return document.activeElement === r; })()`), true);
    await p.key('Enter');
    await soon(`DRAWER.kind === 'observation' && DRAWER.id === ${J(fx.ids.observations.errors[1])}`, 'an observation by Enter');
    // the probe: What it read, no Fingerprints
    await p.ev("location.hash = '#sensor/kit-github'; void 0");
    await soon(`DRAWER.kind === 'sensor' && DRAWER.id === 'kit-github' && !!(${PSECT('What it read')})`, "the probe's peek");
    assert.equal(await psectText('Fingerprints'), null);
    // no link to an Incidents page, on the page or in a peek
    assert.equal(await p.ev("document.querySelectorAll('a[href=\"#incidents\"]').length"), 0);
    assert.equal(await p.ev("[...document.querySelectorAll('a')].filter((a) => /Incidents page/i.test(a.textContent)).length"), 0);
    await closePeek();
    // a sensor card by Enter
    assert.equal(await p.ev(`(() => { const c = document.querySelector(${J(SCARD('hub'))}); c.focus(); return document.activeElement === c; })()`), true);
    await p.key('Enter');
    await soon(`${drawerOpen} && DRAWER.kind === 'sensor' && DRAWER.id === 'hub'`, "the http sensor's peek by Enter");
    assert.deepEqual(await psectOpens('Observations it made'), fx.ids.observations.hub.map((id) => `observation/${id}`));
    assert.equal(await p.ev("document.querySelectorAll('#drawer-body table.db-t, #drawer-body .sensor-rows button').length"), 0, 'rows, no table or sort button in the peek (D1)');
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('tabs by keyboard', async () => {
    await load(autonomyFixture(), '#sensors');
    await productionDrawn();
    assert.equal(await p.ev("(() => { const b = document.querySelector('#monitoring [role=\"tab\"][data-tab=\"production\"]'); b.focus(); return document.activeElement === b; })()"), true);
    await p.key('ArrowRight');
    await soon("location.hash === '#sensors?st=fleet'", 'Fleet by ArrowRight');
    await fleetDrawn();
    assert.equal(await selectedTab(), 'fleet');
    assert.equal(await p.ev('document.activeElement?.dataset?.tab ?? null'), 'fleet', 'the focus on the Fleet tab');
    await p.ev('history.back(); void 0');
    await soon("location.hash === '#sensors'", 'Back to Production');
    await productionDrawn();
    assert.equal(await selectedTab(), 'production');
    // a click on a tab
    await p.click('#monitoring [role="tab"][data-tab="fleet"]');
    await soon("location.hash === '#sensors?st=fleet'", 'Fleet by a click');
    await fleetDrawn();
  });

  await t.test('redraw keeps the tab', async () => {
    await load(autonomyFixture(), '#sensors?st=fleet');
    await fleetDrawn();
    await polls(2);
    assert.equal(await selectedTab(), 'fleet');
    assert.equal(await p.ev("!!document.querySelector('#monitoring .sensor-card')"), false, 'Production not drawn');
    assert.equal(await p.ev('location.hash'), '#sensors?st=fleet');
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('Retros as cards', async () => {
    const fx = autonomyFixture();
    await load(fx, '#retros');
    await soon("document.querySelectorAll('#retros .cards > .card').length === 3", 'three cards');
    const cards = await texts('#retros .cards > .card');
    assert.match(cards[0], /Next retro/);
    assert.match(cards[0], /due since/);
    assert.match(await text('#retros .cards > .card:first-child .badge.medium'), new RegExp(`^due since ${fx.patch.ooda.retro.due_since.slice(0, 10)}$`), 'the date in a badge');
    assert.match(cards[0], /a feature merged/);
    assert.match(cards[1], /Reviews caught the card-form regressions/);
    assert.match(cards[2], /The first wave merged on time/);
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#retros .cards > .card[data-open]')].map((c) => [c.dataset.open, c.getAttribute('tabindex'), c.getAttribute('role')])"), fx.ids.retros.map((id) => [`retro/${id}`, '0', 'button']));
    assert.equal(await p.ev("document.querySelector('#retros').matches('.no-shell') || !!document.querySelector('#retros .no-shell')"), false, 'no no-shell');
    await p.click('#retros .cards > .card[data-open]:nth-of-type(2)');
    await soon(`${drawerOpen} && DRAWER.kind === 'retro' && DRAWER.id === ${JSON.stringify(fx.ids.retros[0])}`, 'the first retro by a click');
    await closePeek();
    assert.equal(await p.ev("(() => { const c = document.querySelectorAll('#retros .cards > .card[data-open]')[1]; c.focus(); return document.activeElement === c; })()"), true);
    await p.key('Enter');
    await soon(`${drawerOpen} && DRAWER.kind === 'retro' && DRAWER.id === ${JSON.stringify(fx.ids.retros[1])}`, 'the second retro by Enter');
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('a due retro with no date', async () => {
    const fx = autonomyFixture();
    fx.patch.ooda.retro.due_since = null;
    await load(fx, '#retros');
    await soon("/Next retro/.test(document.querySelector('#retros .cards > .card')?.textContent ?? '')", 'the next retro');
    assert.doesNotMatch(await text('#retros .cards > .card'), /due since/);
    assert.match(await text('#retros .cards > .card'), /a feature merged/);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('no retros', async () => {
    const fx = autonomyFixture();
    fx.patch.ooda.retro = { due: false, all: [] };
    await load(fx, '#retros');
    await soon("/None/.test(document.querySelector('#retros')?.textContent ?? '')", 'None');
    assert.equal(await p.ev("document.querySelectorAll('#retros .card').length"), 0);
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

  await t.test('hostile strings are drawn as text', async () => {
    const PAY = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
    const fx = autonomyFixture();
    // every string a page draws from the server's data, made hostile (the data is production text and file names)
    const swap = (o, pairs) => {
      let j = JSON.stringify(o);
      for (const [from, to] of pairs) {
        assert.ok(j.includes(JSON.stringify(from).slice(1, -1)), `fixture has ${from}`);
        j = j.split(JSON.stringify(from).slice(1, -1)).join(JSON.stringify(to).slice(1, -1));
      }
      return JSON.parse(j);
    };
    const hot = (s) => `${PAY} ${s}`;
    for (const f of fx.governance.files) { f.title = hot(f.title); f.path = hot(f.path); if (f.state) f.state = hot(f.state); }
    const kinds = fx.patch.ooda.trust.map((k) => k.class_name);
    fx.patch = swap(fx.patch, [
      ...kinds.map((k) => [k, hot(k)]),
      ['no phase line for 3 hours', hot('no phase line for 3 hours')],
      ['look at its pane: restart the agent, or ask what holds it', hot('look at its pane')],
      ['connection refused', hot('connection refused')],
      ['TypeError: card is undefined on the pay form', hot('TypeError: card is undefined on the pay form')],
      ['Reviews caught the card-form regressions', hot('Reviews caught the card-form regressions')],
      ['Look at the 2 lessons no session was given in 4 weeks', hot('Look at the 2 lessons no session was given in 4 weeks')],
      ['Fixed 3 days ago and verified since; no lesson cites it', hot('Fixed 3 days ago and verified since; no lesson cites it')],
    ]);
    fx.peeks = swap(fx.peeks, [['connection refused', hot('connection refused')]]);
    const pages = [['#governance', 'governance'], ['#trust', 'trust'], ['#sensors', 'sensors'], ['#sensors?st=fleet', 'fleet'], ['#retros', 'retros'], ['#awareness', 'awareness'], [`#class/${fx.ids.newFeature}`, 'the kind peek']];
    for (const [hash, what] of pages) {
      await load(fx, hash);
      await soon("document.body.innerText.includes('onerror=') || !!document.querySelector('img[src=\"x\"]')", `${what}: the payload drawn`);
      await polls(2);
      assert.equal(await p.ev('window.__xss === undefined'), true, `${what}: nothing ran`);
      assert.equal(await p.ev("document.querySelectorAll('img[src=\"x\"]').length"), 0, `${what}: no element made from the payload`);
      assert.equal(await p.ev("document.body.innerText.includes('onerror=')"), true, `${what}: the payload is text`);
      assert.deepEqual(await p.ev('window.__errors'), [], `${what}: no errors`);
    }
  });
});

test('the Autonomy pages (part 4 of 4: Fleet rows open)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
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

  // ---- Sensors (T6): Production (the incidents board, a card a sensor) and Fleet (Health's tables) ----
  const J = JSON.stringify;
  const FLEET = (n) => `#monitoring [data-tbl="fleet:${n}"]`;
  const SCARD = (n) => `#monitoring .sensor-card[data-open="sensor/${n}"]`;
  // a card head's own label: its text nodes, without the icon and the .grow extra
  const headLabels = (sel) => p.ev(`[...document.querySelectorAll(${J(sel)})].map((h) => [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim())`);
  const selectedTab = () => p.ev("document.querySelector('#monitoring [role=\"tab\"][aria-selected=\"true\"]')?.dataset.tab ?? null");
  const productionDrawn = () => soon("!!document.querySelector('#monitoring .sensor-card') && !!document.querySelector('#incidents')", 'Production drawn');
  const fleetDrawn = () => soon(`!!document.querySelector(${J(`${FLEET('findings')} tr[data-row]`)})`, 'Fleet drawn');
  // a peek section's body text, and the hashes its rows open (null: no such section)
  const PSECT = (title) => `[...document.querySelectorAll('#drawer-body .psect')].find((x) => x.querySelector('.card-head .grow')?.textContent.trim() === ${J(title)})`;
  const psectText = (title) => p.ev(`(() => { const s = ${PSECT(title)}; return s ? s.querySelector('.psect-body').textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  const psectOpens = (title) => p.ev(`(() => { const s = ${PSECT(title)}; return s ? [...s.querySelectorAll('.rowline[data-open]')].map((r) => decodeURIComponent(r.dataset.open)) : null; })()`);

  await t.test('Fleet rows open', async () => {
    const fx = autonomyFixture();
    const ROW_A = (sel, i) => p.ev(`${ROWS(sel)}[${i}].querySelectorAll('a').length`);
    // the fixture's set-aside subject is a check's name, no record: nothing opens
    await load(fx, '#sensors?st=fleet');
    await fleetDrawn();
    assert.equal(await opensNothing(FLEET('aside'), 0, 'click'), true, 'the set-aside check opens nothing');
    // one whose subject names a record (a sensor) opens it; the finding's ticket is a real one, listed in /api/data;
    // a subject shaped like a ticket, and a sensor or planner the data doesn't list, name no record (R2)
    fx.patch.metrics.acknowledged[0].subject = 'sensor:hub';
    fx.patch.tickets = [{ id: fx.ids.findingTicket, title: 'Refund a payment', stage: 'building', phase: 'implementing' }];
    const base = fx.patch.metrics.findings[1];
    fx.patch.metrics.findings.push(...['max-2', 'sensor:no-such-sensor', 'plan-no-such-feature'].map((subject) => ({ ...base, subject })));
    await load(fx, '#sensors?st=fleet');
    await fleetDrawn();
    assert.equal((await rowsOf(FLEET('findings')))[0][3], 'Refund a payment', "the Subject cell names the ticket by its title");
    for (const how of ['click', 'enter']) {
      assert.deepEqual(await openRow(FLEET('findings'), 0, how), { kind: 'ticket', id: fx.ids.findingTicket }, `the ticket finding by ${how}`);
      await closePeek();
      assert.deepEqual(await openRow(FLEET('aside'), 0, how), { kind: 'sensor', id: 'hub' }, `the set-aside row by ${how}`);
      await closePeek();
      assert.equal(await selectedTab(), 'fleet', 'back on Fleet');
      // a commit names no record; a check and a test are figures
      for (const [sel, i] of [[FLEET('findings'), 1], [FLEET('findings'), 2], [FLEET('findings'), 3], [FLEET('findings'), 4], [FLEET('gates'), 0], [FLEET('gates'), 1], [FLEET('flaky'), 0], [FLEET('slowest'), 0]]) {
        assert.equal(await opensNothing(sel, i, how), true, `${sel} row ${i} by ${how} opens nothing`);
        assert.equal(await ROW_A(sel, i), 0, `${sel} row ${i} holds no link`);
      }
    }
    assert.deepEqual(await p.ev('window.__errors'), []);
  });

});
