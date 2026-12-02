// What the side peek's test files share (kit-226 split test/dashboard-peek.test.mjs): the page, the peek fixture's records and what they draw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, peekFixture, until } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
export const RATE = ['--stake', '1', '--urgency', '1'];

// A project, its dashboard and a Chrome tab on it. seed({ root, dt, commit, ids }) makes the records
// (dt: the kit CLI, role null is the owner; commit: everything written so far, on main) before the
// dashboard starts; or fixture(base) makes the whole project ({ root, ids }, test/lib/kit.mjs). Gives
// the tab (p), the ids and helpers: soon (a page expression, waited for), load (a fresh visit), size, url.
export async function peekPage(t, { seed, fixture, name = 'peek' } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-dash-${name}-`));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  // DEVTEAM_BOX stays (lib/kit.mjs sets it off): the kit under test sees no box, as on a CI runner
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const made = fixture ? fixture(base) : null;
  const root = made ? made.root : bareProject(base, name);
  const ids = made ? made.ids : {};
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const commit = (msg = 'the project') => {
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'add', '-A'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', msg], { cwd: root });
  };
  if (seed) await seed({ root, dt, commit, ids });
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  // DEVTEAM_TEST_CPU_THROTTLE=n runs the page n times slower, as on a loaded runner
  if (process.env.DEVTEAM_TEST_CPU_THROTTLE) await p.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.DEVTEAM_TEST_CPU_THROTTLE) });
  // no classic scrollbar: innerWidth is the window's right edge
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  const evNav = (expr) => p.ev(expr).catch((e) => { if (/navigated or closed|Cannot find context|context was destroyed|Execution context/i.test(e.message)) return false; throw e; });
  const soon = (expr, what) => until(() => evNav(expr), what);
  const load = async (hash) => {
    // Chrome keeps 50 entries a tab and, when full, prunes the oldest one left without a user gesture (every
    // hash here is set by script). Over a whole test that can be the entry right under a peek, and its close
    // then goes back past the page. Each visit starts the tab's history afresh, with this visit's about:blank
    // right below it, so a close one entry too far still lands off the dashboard and fails
    await p.send('Page.resetNavigationHistory');
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: url(hash) });
    // and loaded (kit-784): until the load event, Chrome makes a script's hash change with no user gesture (every
    // p.ev here) replace the entry rather than add one. The page draws before its CDN fonts and scripts arrive, so
    // on a slow CDN a peek opened then took the page's entry, and its close went back to about:blank
    await soon("location.protocol === 'http:' && document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')", 'the dashboard drawn');
  };
  return { p, port, root, ids, dt, size, url, soon, load };
}

// The frame's records: a goal with a feature and a high-risk ticket (its progress block with a pill, and
// the stepper), an answered
// question too long for one line, an artifact on main and a review page.
export const LONG = `Should the checkout keep the card form on one page, ${'with every field the processor asks for and every one it may ask for later, '.repeat(3)}or split it?`;
export function frameSeed({ root, dt, commit, ids }) {
  const art = path.join(root, 'docs/devteam/project/artifacts/frame-mock');
  fs.mkdirSync(art, { recursive: true });
  fs.writeFileSync(path.join(art, 'artifact.json'), JSON.stringify({ v: 1, title: 'Frame mock', summary: 'A page to view', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Frame mock</title></head><body><p>the mock</p></body></html>\n');
  fs.mkdirSync(path.join(root, 'review'));
  fs.writeFileSync(path.join(root, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head>\n<body>\n<p>Look.</p>\n</body></html>\n');
  commit();
  const origin = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
  ids.goal = dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'admins pay alone', '--from', origin]);
  dt(['feature', 'add', 'pay', '--json', JSON.stringify({ title: 'Pay', goals: [ids.goal], stories: [{ id: 'PAY-S1', text: 'admin adds a card', release: 'v0.2.0' }] })]);
  ids.ticket = 'pay-01-card';
  dt(['ticket', 'add', ids.ticket, '--json', JSON.stringify({ title: 'card capture', feature: 'pay', component: 'pay', kind: 'build', size: 'S', risk: 'high', serves: ['PAY-S1'], depends_on: [], touches: ['pay/**'], done_when: ['the card check passes in CI'] })]);
  ids.long = dt(['ask', '--question', LONG, '--choices', '[{"label":"One page"},{"label":"Split"}]', ...RATE]);
  dt(['answer', ids.long, 'One page'], null);
  ids.artifact = 'frame-mock';
}

// In the page: the drawer's transform transitions as they run, and the closed transform read at the
// moment peek-open is added (after the unhide and the flush, before the class)
export const RECORD = `(() => {
  const d = document.getElementById('drawer');
  if (!window.__tr) {
    window.__tr = [];
    for (const type of ['transitionrun', 'transitionend', 'transitioncancel']) d.addEventListener(type, (e) => { if (e.target === d && e.propertyName === 'transform') window.__tr.push({ type, hidden: d.hidden, scrim: document.getElementById('scrim').hidden }); });
    const cl = document.body.classList, add = cl.add.bind(cl), remove = cl.remove.bind(cl);
    cl.add = (...c) => { if (c.includes('peek-open') && !cl.contains('peek-open')) window.__closed = { transform: getComputedStyle(d).transform, width: d.getBoundingClientRect().width, hidden: d.hidden }; return add(...c); };
    // closing: at the moment peek-open goes, whether the drawer is shown and its slide out has begun
    // (getAnimations flushes the style), recorded as it happens rather than polled for afterwards
    // and, just after peekHide's own end listener (added in a microtask queued here, inside peekHide before
    // it adds end; the microtask runs once the closing handler or evaluate returns, before any frame), whether
    // the slide out's own transitionend hid the drawer: never the safety net a second later. A stale end from
    // the slide in (a transform transition still running) is skipped. And, for an end or cancel that came while
    // the drawer was shown and a transform transition still ran on it (read in the capture phase, before the
    // page's listeners): __hit, a leftover event from the slide in reached the page during its slide out; __cut,
    // that event hid the drawer, a slide out cut short. Listeners left by a close that was reopened go at the next close or RECORD.
    const slides = () => d.getAnimations().some((a) => a.transitionProperty === 'transform');
    for (const ty of ['transitionend', 'transitioncancel']) addEventListener(ty, (e) => { if (e.target === d && e.propertyName === 'transform') window.__pre = { shown: !d.hidden, sliding: slides() }; }, true);
    cl.remove = (...c) => { const was = c.includes('peek-open') && cl.contains('peek-open'); const r = remove(...c);
      if (was) {
        window.__out = { hidden: d.hidden, scrim: document.getElementById('scrim').hidden, sliding: slides() };
        if (window.__endL) d.removeEventListener('transitionend', window.__endL);
        if (window.__cutL) for (const ty of ['transitionend', 'transitioncancel']) d.removeEventListener(ty, window.__cutL);
        window.__hit = false;
        window.__cut = null;
        queueMicrotask(() => {
          const l = window.__endL = (e) => { if (e.target !== d || e.propertyName !== 'transform' || slides()) return; window.__endHidden = d.hidden; d.removeEventListener('transitionend', l); if (window.__endL === l) window.__endL = null; };
          d.addEventListener('transitionend', l);
          const cut = window.__cutL = (e) => { if (e.target !== d || e.propertyName !== 'transform' || !window.__pre?.shown || !window.__pre.sliding) return; window.__hit = true; if (d.hidden) window.__cut = e.type; };
          for (const ty of ['transitionend', 'transitioncancel']) d.addEventListener(ty, cut);
        });
      }
      return r; };
  }
  if (window.__endL) { d.removeEventListener('transitionend', window.__endL); window.__endL = null; }
  if (window.__cutL) { for (const ty of ['transitionend', 'transitioncancel']) d.removeEventListener(ty, window.__cutL); window.__cutL = null; }
  window.__cut = null;
  window.__hit = false;
  window.__tr.length = 0;
  window.__closed = null;
  window.__out = null;
  window.__endHidden = null;
  return true;
})()`;
export const drawerTransform = "getComputedStyle(document.getElementById('drawer')).transform";
export const isOpen = `(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && ${drawerTransform} === 'none')`;
// open and at rest: no transition left running on the drawer
export const atRest = `(${isOpen} && !document.getElementById('drawer').getAnimations().some((a) => a.transitionProperty === 'transform'))`;
export const isClosed = "(document.getElementById('drawer').hidden && document.getElementById('scrim').hidden && !document.body.classList.contains('peek-open'))";

// Every peek on test/lib/kit.mjs's peekFixture: the hash that opens each of its records, and the
// peek kind it draws (an open question and an artifact open no peek, so they are not here).
export const peekHashes = (ids) => {
  const e = encodeURIComponent;
  return {
    ticket: ['ticket', `#ticket/${e(ids.ticket)}`], ticketMerged: ['ticket', `#ticket/${e(ids.ticketMerged)}`], ticketReplaced: ['ticket', `#ticket/${e(ids.ticketReplaced)}`], goal: ['goal', `#goal/${e(ids.goal)}`], feature: ['feature', `#feature/${e(ids.feature)}`], story: ['story', `#story/${e(ids.story)}`],
    release: ['release', `#release/${e(ids.release)}`], wave: ['wave', `#wave/${e(ids.wave)}`], milestone: ['milestone', `#milestone/${e(ids.milestone)}`],
    act: ['act', `#act/${e(ids.act)}`], actUnderDecision: ['act', `#act/${e(ids.actUnderDecision)}`], actCorrected: ['act', `#act/${e(ids.actCorrected)}`],
    decision: ['decision', `#decision/${e(ids.decision)}`], decisionNotMine: ['decision', `#decision/${e(ids.decisionNotMine)}`],
    lesson: ['lesson', `#lesson/${e(ids.lesson)}`], lessonOwner: ['lesson', `#lesson/${e(ids.lessonOwner)}`], problem: ['problem', `#problem/${e(ids.problem)}`], incident: ['problem', `#problem/${e(ids.incident)}`],
    signal: ['signal', `#signal/${e(ids.signal)}`], observation: ['observation', `#observation/${e(ids.observation)}`], learning: ['learning', `#learning/${e(ids.learning)}`],
    retro: ['retro', `#retro/${e(ids.retro)}`], thread: ['thread', `#thread/${e(ids.thread)}`], planner: ['planner', `#planner/${e(ids.planner)}`],
    qAnswered: ['q', `#q/${e(ids.qAnswered)}`], qDefaulted: ['q', `#q/${e(ids.qDefaulted)}`], qWithdrawn: ['q', `#q/${e(ids.qWithdrawn)}`], qLong: ['q', `#q/${e(ids.qLong)}`],
    file: ['file', `#file?path=${e(ids.file)}`], fileDiagram: ['file', `#file?path=${e(ids.fileDiagram)}`], fileImage: ['file', `#file?path=${e(ids.fileImage)}`],
    fileHtml: ['file', `#file?path=${e(ids.fileHtml)}`], filePdf: ['file', `#file?path=${e(ids.filePdf)}`], governanceFile: ['file', `#file?path=${e(ids.governanceFile)}`],
    sensorHttp: ['sensor', `#sensor/${e(ids.sensorHttp)}`], sensorReader: ['sensor', `#sensor/${e(ids.sensorReader)}`],
  };
};
// the peek drawn in full: its kind, its properties first, its History card last and loaded
export const peekDrawn = (kind) => `(() => { const b = document.getElementById('drawer-body'), last = b.lastElementChild;
  return !document.getElementById('drawer').hidden && DRAWER.kind === ${JSON.stringify(kind)} && !!b.querySelector('section.attrs') && !!last && last.matches('.psect') && /^History$/.test(last.querySelector('.card-head')?.textContent.trim() ?? '') && !last.querySelector('.loading'); })()`;

// peekFixture's project, built once in this process and copied for each caller (kit-226): each part of
// 'the peeks' gets a project of its own, as the whole test did, without paying for the build each time.
// Only the project folder is copied: the build's HOME holds the hub's record of a dashboard by its path.
// Each file keeps its times (the kit reads mtimes and birthtimes), and the built one goes when the process exits.
// peekFixtureBuild builds it (once): a file's before() calls it, so the build is the hook's time, not its
// first part's.
let peekBuilt = null;
export function peekFixtureBuild() {
  if (!peekBuilt) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-peek-built-'));
    process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
    const made = peekFixture(dir);
    peekBuilt = { dir, rel: path.relative(dir, made.root), ids: made.ids };
  }
  return peekBuilt;
}
export function peekFixtureCopy(base) {
  peekFixtureBuild();
  const root = path.join(base, peekBuilt.rel);
  fs.cpSync(path.join(peekBuilt.dir, peekBuilt.rel), root, { recursive: true, preserveTimestamps: true });
  return { root, ids: { ...peekBuilt.ids } };
}

// Half of a list, in order: its odd-numbered items (k = 1: the 1st, 3rd, …) or its even-numbered ones (k = 2).
// A test's loop split over two of its parts (kit-226), each part asserting what the loop asserts for its
// half. Every other item, not the first half and the second, so that a run of costly items is shared.
export function half(xs, k) {
  assert.ok(k === 1 || k === 2, `half: k is 1 or 2, not ${k}`);
  return xs.filter((_, i) => i % 2 === k - 1);
}
