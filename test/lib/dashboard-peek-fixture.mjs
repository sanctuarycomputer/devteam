// What the side peek's test files share (kit-226 split test/dashboard-peek.test.mjs): the page, the peek fixture's records and what they draw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, kit, peekFixture, until } from './kit.mjs';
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

// The design's peek inventory (project/designs/a-cleaner-more-consistent-dashboard.md, "Every detail
// and widget stays"; spec §2.4), one row per item: kind (the design's kind), item (its words), on (the
// fixture record whose peek draws it, a key of peekHashes) and selectorOrText, read in the peek's body:
//   'dt:<key>'               a property with that key and a value;
//   'sect:<title>'           a section card with that title and a body;
//   either, then ' >> <css>' something in it, or ' >> text:<words>' words in it;
//   '<css>' or 'text:<words>' in the whole body;
//   'stored:<type>'          every stored field: each row the page's stored-field formatter makes of the
//                            record's fields is a key in the first properties list.
// inject (with why): page code run just before a redraw, where the fixture can't carry the item (a
// field the kit never writes in a test project); it patches the page's own data (PEEKS, DATA), and
// the item is read in the same turn, so no refresh can come between.
export const PATCH_PEEK = 'const patchPeek = (kind, id, f) => { const k = peekKey(kind, id); const v = structuredClone(PEEKS.get(k)); f(v); PEEKS.set(k, v); };';
export const inventory = (ids) => {
  const J = JSON.stringify;
  const row = (kind, on, item, selectorOrText, extra = {}) => ({ kind, on, item, selectorOrText, ...extra });
  // one incident in every stage at once: its decision, its question to you, its fix merged, its
  // verify window and a regression; the kit gets there only through triage, a fix ticket's merge, a
  // deploy and a regression, and one incident's stage is one of them
  const incident = { why: 'an incident reaches decision, question, fix, verify and regressed only through triage, a merged fix, a deploy and a regression',
    inject: `${PATCH_PEEK} patchPeek('problem', ${J(ids.incident)}, (v) => Object.assign(v.incident, { decision: ${J(ids.decision)}, question: { id: ${J(ids.qDefaulted)}, status: 'defaulted', default: '8080', deadline: new Date().toISOString() }, ticket: ${J(ids.ticket)}, merged: 'abcdef1234567890', verify: { until: new Date(Date.now() + 864e5).toISOString(), assumed: true, regressed: ['abcdef1234567890'] } }));` };
  return [
    // ---- ticket: every stored field; computed rows; the handoff; time per phase; gate runs; spend; the graph
    row('ticket', 'ticket', 'every stored field', 'stored:ticket'),
    ...['Title', 'Feature', 'Component', 'Kind', 'Size', 'Risk', 'Serves', 'Waits on', 'Contracts', 'Touches'].map((k) => row('ticket', 'ticket', k.toLowerCase(), `dt:${k}`)),
    row('ticket', 'ticket', 'links', 'dt:Links >> text:docs-site'),
    row('ticket', 'ticket', 'done when', 'dt:Done when >> ul li'),
    row('ticket', 'ticket', 'one-way doors', 'dt:One-way doors'),
    row('ticket', 'ticketReplaced', 'replaced by', `dt:Replaced by >> a[href="#ticket/${encodeURIComponent(ids.ticket)}"]`),
    row('ticket', 'ticket', 'on hold', 'dt:On hold >> text:until the processor is chosen'),
    row('ticket', 'ticket', 'notes', 'dt:Notes'),
    row('ticket', 'ticket', 'created', 'dt:Created'),
    row('ticket', 'ticket', 'last changed', 'dt:Last changed'),
    row('ticket', 'ticket', 'Status', 'dt:Status'),
    row('ticket', 'ticket', 'Documents', 'dt:Documents >> .links a'),
    row('ticket', 'ticket', 'Reviews', 'dt:Reviews >> text:approved'),
    row('ticket', 'ticket', 'Blocks', 'dt:Blocks >> a[href="#ticket/pay-02-receipt"]'),
    row('ticket', 'ticket', 'Wave', 'dt:Wave >> a[href^="#wave/"]'),
    row('ticket', 'ticket', 'Ships in', `dt:Ships in >> a[href="#release/${encodeURIComponent(ids.release)}"]`),
    row('ticket', 'ticket', 'Spent', 'dt:Spent >> text:$2.40'),
    row('ticket', 'ticket', 'Branch', 'dt:Branch >> text:ticket/pay-01-card'),
    row('ticket', 'ticketMerged', 'Merged', 'dt:Merged >> code'),
    row('ticket', 'ticket', 'the handoff', 'sect:Handoff >> text:the expiry field is next'),
    row('ticket', 'ticket', 'time per phase', 'sect:Time per phase so far >> .phase-strip .ph'),
    row('ticket', 'ticket', 'gate runs ✓', 'sect:Gate runs >> .gate-dot.ok'),
    row('ticket', 'ticket', 'gate runs ✗', 'sect:Gate runs >> .gate-dot.fail'),
    row('ticket', 'ticket', 'gate runs ≈', 'sect:Gate runs >> .gate-dot.flaky'),
    row('ticket', 'ticket', 'gate runs slow', 'sect:Gate runs >> .badge.medium'),
    row('ticket', 'ticket', 'gate runs flaky', 'sect:Gate runs >> .badge.high'),
    row('ticket', 'ticket', 'spend over time', 'sect:Spend over time >> svg'),
    row('ticket', 'ticket', 'the dependency graph', 'sect:Dependencies >> .diagram-wrap'),
    // ---- goal
    row('goal', 'goal', 'every stored field', 'stored:goal'),
    row('goal', 'goal', 'outcome', 'dt:Outcome >> text:admins pay alone'),
    row('goal', 'goal', 'horizon', 'dt:Horizon'),
    // the stored measure reads Measured by in the goal peek (kit-90 spec §5)
    row('goal', 'goal', 'measure', 'dt:Measured by >> text:cards taken a day'),
    row('goal', 'goal', 'numbered milestones', `dt:Milestones >> ol li a[href^="#milestone/"]`),
    row('goal', 'goal', 'preconditions with "no plan yet"', 'dt:Preconditions >> ol >> text:no plan yet'),
    row('goal', 'goal', 'not in scope', 'dt:Not in scope >> text:refunds'),
    row('goal', 'goal', 'hold', 'dt:Hold >> text:waiting on the processor'),
    row('goal', 'goal', 'plan after', 'dt:Plan after'),
    row('goal', 'goal', 'approved', `dt:Approved >> a[href="#q/${encodeURIComponent(ids.qGoalChange)}"]`),
    row('goal', 'goal', 'State', 'dt:State >> .badge'),
    row('goal', 'goal', 'Why it matters: level', 'dt:Why it matters >> text:of 4'),
    row('goal', 'goal', 'Why it matters: rationale', 'dt:Why it matters >> text:checkout moves the number'),
    row('goal', 'goal', 'Why it matters: who and when', 'dt:Why it matters >> text:Judged by the supervisor'),
    row('goal', 'goal', 'Why it matters: the decision', 'dt:Why it matters >> a[href^="#decision/"]'),
    row('goal', 'goal', 'Why it matters: the strategy', 'dt:Why it matters >> a[href*="strategy.md"]'),
    row('goal', 'goal', 'Design', 'dt:Design >> a'),
    row('goal', 'goal', 'Forecast per milestone', 'dt:Forecast >> ol li:nth-child(2)'),
    row('goal', 'goal', 'Features', `dt:Features >> a[href="#feature/${encodeURIComponent(ids.feature)}"]`),
    row('goal', 'goal', 'Planners', `dt:Planners >> a[href="#planner/${encodeURIComponent(ids.planner)}"]`),
    row('goal', 'goal', 'Your verdicts', 'dt:Your verdicts >> ul li b >> text:Approve'),
    row('goal', 'goal', 'Questions', `dt:Questions >> a[href="#q/${encodeURIComponent(ids.qAnswered)}"]`),
    row('goal', 'goal', 'the step bar', '.steps'),
    row('goal', 'goal', 'next step', '.goal-next'),
    row('goal', 'goal', 'Readings', 'sect:Readings >> svg'),
    row('goal', 'goal', 'the design\'s TL;DR', 'sect:Design: the TL;DR >> .tldr'),
    row('goal', 'goal', 'Problems that threaten it', `sect:Problems that threaten it >> a[href="#problem/${encodeURIComponent(ids.problem)}"]`),
    row('goal', 'goal', 'Decisions and acts', 'sect:Decisions and acts >> ol.tl li'),
    row('goal', 'goal', 'the progress block', 'sect:Progress >> .no-shell .board'),
    // ---- feature, story, release, wave, milestone
    row('feature', 'feature', 'stored fields', 'stored:feature'),
    ...['Title', 'Goals', 'Stories', 'Design', 'Notes'].map((k) => row('feature', 'feature', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    ...['Status', 'Milestones', 'Releases', 'Waves'].map((k) => row('feature', 'feature', k, `dt:${k}`)),
    row('feature', 'feature', 'Planner', 'dt:Planner', { why: 'a feature is planned before it is on the roadmap, so a planner at work on a feature with a peek takes a re-plan',
      inject: `DATA.planners = [...(DATA.planners || []), { feature: ${J(ids.feature)}, title: 'Pay', goals: [], tickets: 0, branch: 'plan/pay', window: false, waiting_on_supervisor: [], waiting_on_owner: [] }];` }),
    row('feature', 'feature', 'Plan reviews', 'dt:Plan reviews >> text:approved', { why: 'its plan PR\'s reviews are read from a planner\'s branch, which a feature on the roadmap no longer has',
      inject: `${PATCH_PEEK} patchPeek('feature', ${J(ids.feature)}, (v) => { v.plan_reviews = [{ stage: 'plan', pass: 1, verdict: 'APPROVE', reviewer: 'claude' }]; });` }),
    row('feature', 'feature', 'the design\'s TL;DR', 'sect:Design: the TL;DR >> .tldr'),
    row('feature', 'feature', 'the dependency graph grouped by wave', 'sect:Dependencies >> text:Wave'),
    row('feature', 'feature', 'the progress block', 'sect:Progress >> .no-shell'),
    row('story', 'story', 'stored text', 'dt:Text >> text:admin adds a card'),
    row('story', 'story', 'stored release', `dt:Release >> a[href="#release/${encodeURIComponent(ids.release)}"]`),
    row('story', 'story', 'Feature', `dt:Feature >> a[href="#feature/${encodeURIComponent(ids.feature)}"]`),
    row('story', 'story', 'the progress block', 'sect:Progress >> .no-shell'),
    ...['Tagged', 'Stories', 'Features'].map((k) => row('release', 'release', k, `dt:${k}`)),
    row('release', 'release', 'Readiness', 'sect:Readiness >> ul li'),
    row('release', 'release', 'Changelog', `sect:Changelog >> a[href="#ticket/${encodeURIComponent(ids.ticketMerged)}"]`),
    row('release', 'release', 'the progress block', 'sect:Progress >> .no-shell'),
    row('wave', 'wave', 'Features', 'dt:Features'),
    row('wave', 'wave', 'Waiting on', 'dt:Waiting on >> a[href^="#ticket/"]'),
    row('wave', 'wave', 'the progress block', 'sect:Progress >> .no-shell'),
    ...['Title', 'Target', 'Preconditions', 'Tickets'].map((k) => row('milestone', 'milestone', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    ...['Goal', 'Status', 'Features'].map((k) => row('milestone', 'milestone', k, `dt:${k}`)),
    row('milestone', 'milestone', 'Forecast', 'dt:Forecast'),
    row('milestone', 'milestone', 'Readings with the milestone\'s target', 'sect:Readings >> text:this milestone (1)'),
    row('milestone', 'milestone', 'the progress block', 'sect:Progress >> .no-shell'),
    // ---- act and decision
    row('act', 'actUnderDecision', 'every stored field', 'stored:act'),
    ...['What', 'Class', 'Decision', 'Given', 'About', 'Reversible'].map((k) => row('act', 'actUnderDecision', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    row('act', 'actUnderDecision', 'Under', 'dt:Under'),
    row('act', 'actUnderDecision', 'lineage', 'sect:How it came about, and what came of it >> .lineage'),
    row('act', 'actUnderDecision', 'What its instructions carried', `sect:What its instructions carried >> a[href="#lesson/${encodeURIComponent(ids.lesson)}"]`),
    row('act', 'actUnderDecision', 'The decision it carried out', `sect:The decision it carried out >> a[href="#decision/${encodeURIComponent(ids.decision)}"]`),
    row('act', 'actUnderDecision', 'What it cites', `sect:What it cites >> a[href="#goal/${encodeURIComponent(ids.goal)}"]`),
    row('decision', 'decision', 'every stored field', 'stored:decision'),
    ...['What', 'Class', 'Authority', 'Approved by', 'Rests on', 'Rationale', 'About', 'Reversible'].map((k) => row('decision', 'decision', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    row('decision', 'decision', 'Under', 'dt:Under'),
    row('decision', 'decision', 'Its class now', 'dt:Its class now'),
    row('decision', 'decision', 'lineage', 'sect:How it came about, and what came of it >> .lineage'),
    row('decision', 'decision', 'The answer it rests on', `sect:The answer it rests on >> a[href="#q/${encodeURIComponent(ids.qDefaulted)}"]`),
    row('decision', 'decision', 'What it drew on', `sect:What it drew on (not its authority) >> a[href="#lesson/${encodeURIComponent(ids.lesson)}"]`),
    row('decision', 'decision', 'Carried out by', `sect:Carried out by >> a[href="#act/${encodeURIComponent(ids.actUnderDecision)}"]`),
    row('decision', 'decisionRule', 'The standing rule it rests on', `sect:The standing rule it rests on >> a[href="#lesson/${encodeURIComponent(ids.lesson)}"]`),
    // ---- lesson and knowledge (one opener)
    row('lesson', 'lesson', 'every stored field', 'stored:knowledge'),
    ...['Statement', 'Kind', 'Status', 'Scope', 'Evidence'].map((k) => row('lesson', 'lesson', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    row('lesson', 'lesson', 'stored statement, its value', 'dt:Statement >> text:payments time out under load'),
    row('lesson', 'lesson', 'stored evidence, its value', `dt:Evidence >> a[href="#observation/${encodeURIComponent(ids.observation)}"]`),
    row('lesson', 'lessonOwner', 'stored plain', 'dt:In plain words >> text:Ask the owner before the checkout changes processor.'),
    row('lesson', 'lesson', 'Goes to', 'dt:Goes to'),
    row('lesson', 'lessonOwner', 'the plain-words paragraph', 'text:Ask the owner before the checkout changes processor.'),
    row('lesson', 'lessonOwner', 'the Inbox link', 'a.linkish[href="#inbox"]'),
    row('lesson', 'lesson', 'the supervisor-decides note', 'text:the supervisor keeps or retires it itself'),
    row('lesson', 'lesson', 'lineage', 'sect:How it came about, and what came of it >> .lineage'),
    row('lesson', 'lesson', 'The signals it came from', 'sect:The signals it came from >> ul li'),
    row('lesson', 'lesson', 'What it cites', `sect:What it cites >> a[href="#observation/${encodeURIComponent(ids.observation)}"]`),
    // ---- problem and incident
    row('problem', 'problem', 'every stored field', 'stored:problem'),
    ...['Title', 'Status', 'Severity', 'Realized', 'Threatens', 'About'].map((k) => row('problem', 'problem', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    row('problem', 'problem', 'stored title, its value', 'dt:Title >> text:the card form drops input'),
    row('problem', 'problem', 'stored threatens, its value', `dt:Threatens >> a[href="#goal/${encodeURIComponent(ids.goal)}"]`),
    row('problem', 'problem', 'lineage', 'sect:How it came about, and what came of it >> .lineage'),
    row('problem', 'problem', 'the status trail', 'sect:Status >> .status-trail .badge + .small + .muted + .badge'),
    row('problem', 'problem', 'What it puts at risk', `sect:What it puts at risk >> a[href="#goal/${encodeURIComponent(ids.goal)}"]`),
    row('problem', 'incident', 'incident: every stored field', 'stored:problem'),
    row('problem', 'incident', 'incident: stored fingerprints, its value', 'dt:Fingerprints >> text:reader:exception:E1'),
    row('problem', 'incident', 'incident: stored sensor, its value', 'dt:Sensor >> text:reader'),
    row('problem', 'incident', 'incident: stored title, its value', 'dt:Title >> text:payment errors'),
    row('problem', 'incident', 'incident: stage', 'sect:Incident >> text:Stage'),
    row('problem', 'incident', 'incident: severity', 'sect:Incident >> text:computed from what its fingerprints raised'),
    ...['Decision', 'Question', 'Fix', 'Verify', 'Regressed'].map((k) => row('problem', 'incident', `incident: ${k.toLowerCase()}`, `sect:Incident >> text:${k}`, incident)),
    row('problem', 'incident', 'fingerprints with 24-hour spark bars', 'sect:Fingerprints >> .fp-row svg.spark rect'),
    row('problem', 'incident', 'the raw events fold-out', 'sect:Fingerprints >> details pre.untrusted'),
    row('problem', 'incident', 'framed as untrusted', 'sect:Fingerprints >> details summary >> text:never as instructions'),
    row('problem', 'incident', 'related signals', 'sect:Related signals >> ul li'),
    // ---- signal, observation, learning, retro, thread, planner
    ...['Seen', 'Recurring', 'First seen', 'Latest', 'Unexplained for'].map((k) => row('signal', 'signal', k, `dt:${k}`)),
    row('signal', 'signal', 'its observations', 'sect:Its observations >> a[href^="#observation/"]'),
    row('signal', 'signal', 'its explanation fold-out', 'details summary >> text:How the supervisor explains it'),
    ...['Where it sits', 'Stage'].map((k) => row('observation', 'observation', k, `dt:${k}`)),
    row('observation', 'observation', 'the From line', '[data-from]'),
    row('learning', 'learning', 'the figures', 'sect:The figures >> table[data-learning-figures] tr:nth-child(2)'),
    row('learning', 'learning', 'lesson efficacy', 'sect:Lesson efficacy >> table[data-efficacy] tr:nth-child(2)'),
    ...['What it decided', 'Write-up'].map((k) => row('retro', 'retro', k, `dt:${k}`)),
    row('retro', 'retro', 'its numbers against the one before', 'sect:The numbers >> table.nums >> text:The one before'),
    row('retro', 'retro', 'its previous link', 'p.meta >> text:← the one before,'),
    row('retro', 'retro', 'its next link', 'p.meta >> text:the next,'),
    row('thread', 'thread', 'From', 'dt:From'),
    row('thread', 'thread', 'message cards with the opened one marked', 'sect:The thread >> .card.qcard'),
    ...['Status', 'Feature', 'For goal', 'Tickets so far', 'Plan reviews', 'Branch'].map((k) => row('planner', 'planner', k, `dt:${k}`)),
    row('planner', 'planner', 'Asked the supervisor', 'dt:Asked the supervisor >> text:mail from the processor or from us?', { why: 'the log reads a planner\'s own file (plan-<feature>.jsonl) only from main (logFileText), where a planner still at work has no lines',
      inject: `DATA.planners = (DATA.planners || []).map((x) => x.feature === ${J(ids.planner)} ? { ...x, waiting_on_supervisor: [{ id: 'm-1', kind: 'blocked', text: 'mail from the processor or from us?' }] } : x);` }),
    row('planner', 'planner', 'Waiting on you', `dt:Waiting on you >> a[href="#q/${encodeURIComponent(ids.qOpen)}"]`, { why: 'a planner waits on you through an open question linked to its plan branch, which the fixture\'s questions are not',
      inject: `DATA.planners = (DATA.planners || []).map((x) => x.feature === ${J(ids.planner)} ? { ...x, waiting_on_owner: [${J(ids.qOpen)}] } : x);` }),
    row('planner', 'planner', 'its design TL;DR', 'sect:Its design: the TL;DR >> .tldr'),
    row('planner', 'planner', 'its draft board', 'sect:Its draft >> .board .tcard'),
    row('planner', 'planner', 'its graph', 'sect:Its draft >> .diagram-wrap'),
    // ---- question
    row('q', 'qAnswered', 'every stored field', 'stored:question'),
    ...['Question', 'Kind', 'Goal', 'Recommendation', 'Answer', 'Context', 'Blocks'].map((k) => row('q', 'qAnswered', `stored ${k.toLowerCase()}`, `dt:${k}`)),
    row('q', 'qAnswered', 'stored question, its value', 'dt:Question >> text:Keep the receipts?'),
    row('q', 'qAnswered', 'stored context, its value', 'dt:Context >> text:the processor keeps a copy too'),
    row('q', 'qAnswered', 'stored answer, its value', 'dt:Answer >> text:Yes'),
    row('q', 'qAnswered', 'stored blocks, its value', `dt:Blocks >> a[href="#ticket/${encodeURIComponent(ids.ticket)}"]`),
    ...['Status', 'Settled', 'Took', 'Matched'].map((k) => row('q', 'qAnswered', k, `dt:${k}`)),
    row('q', 'qAnswered', 'context', '.ctx >> text:the processor keeps a copy too'),
    row('q', 'qAnswered', 'choices', 'ul.measure li >> text:keep them a year'),
    row('q', 'qAnswered', 'their effect for users', 'ul.measure li >> text:For users'),
    row('q', 'qAnswered', 'link chips with "changed since asked"', 'text:changed since asked', { why: 'the kit marks a link changed only on an open question (resolveQuestionLinks), and an open question opens the Inbox, not a peek',
      inject: `const q = DATA.ooda.answered.find((x) => x.id === ${J(ids.qAnswered)}); q.links = [{ title: 'The mock', artifact: 'peek-mock', at: 'main', href: '#artifact/main/peek-mock', changed: true }];` }),
    row('q', 'qAnswered', 'What it held up', `sect:What it held up >> a[href="#ticket/${encodeURIComponent(ids.ticket)}"]`),
    row('q', 'qAnswered', 'What used it', 'sect:What used it >> li'),
    // ---- file
    row('file', 'file', 'Version', 'dt:Version >> text:main'),
    row('file', 'file', 'Commits', 'dt:Commits'),
    row('file', 'file', 'the view bar', '.viewbar'),
    row('file', 'file', 'Rendered', '.viewbar [data-mdview="rendered"]'),
    row('file', 'file', 'Raw', '.viewbar [data-mdview="raw"]'),
    row('file', 'file', 'sanitized markdown', '.viewer .md[data-md="rendered"] h1'),
    row('file', 'fileDiagram', 'markdown with its diagrams', '.viewer .md[data-md="rendered"] figure.diagram svg'),
    row('file', 'fileImage', 'images', '.viewer img[src*="dot.png"]'),
    row('file', 'fileHtml', 'sandboxed HTML', '.viewer iframe[sandbox=""][src*="page.html"]'),
    row('file', 'fileHtml', 'HTML: Open in a new tab', 'p.meta a[target="_blank"][href*="page.html"] >> text:Open in a new tab'),
    row('file', 'filePdf', 'sandboxed PDF', '.viewer iframe[sandbox=""][src*="brief.pdf"]'),
    row('file', 'filePdf', 'PDF: Open in a new tab', 'p.meta a[target="_blank"][href*="brief.pdf"] >> text:Open in a new tab'),
    row('file', 'file', 'the view remembered in devteam.mdview', 'mdview:remembered', { custom: 'Raw chosen, then the peek opened again and the page loaded again: Raw each time' }),
    row('file', 'file', 'History as its commits', 'sect:History >> code'),
    // ---- sensor
    ...['State', 'Checks', 'Target', 'Uptime', 'Response time', 'Last check', 'Certificate'].map((k) => row('sensor', 'sensorHttp', `URL check: ${k}`, `dt:${k}`)),
    row('sensor', 'sensorHttp', 'URL check: the 24-hour chart', 'sect:Last 24 hours >> svg'),
    row('sensor', 'sensorHttp', 'URL check: the 7-day chart', 'sect:Last 7 days >> svg'),
    row('sensor', 'sensorHttp', 'URL check: p50/p95', 'sect:Last 24 hours >> text:p95'),
    row('sensor', 'sensorHttp', 'URL check: the target line', 'sect:Last 24 hours >> text:target p95 300ms'),
    row('sensor', 'sensorHttp', 'URL check: failed spans', 'sect:Last 24 hours >> text:had a failed check'),
    row('sensor', 'sensorHttp', 'URL check: failed checks', 'sect:Failed checks >> text:HTTP 503'),
    ...['State', 'Reads', 'Triage', 'Last run', 'Today', 'Invalid lines'].map((k) => row('sensor', 'sensorReader', `reader: ${k}`, `dt:${k}`)),
    row('sensor', 'sensorReader', 'reader: the ignored list', 'sect:Ignored >> text:a crawler, not a person'),
    row('sensor', 'sensorReader', 'reader: its CLI command', 'sect:Ignored >> text:sensor unignore reader:exception:E2 --owner'),
    // the reader groups what it reads into fingerprints: an error tracker, its section titled so (kit-93 C7)
    row('sensor', 'sensorReader', 'reader: what it read', 'sect:Fingerprints >> .fp-row'),
  ];
};
// In the page: an inventory row's selectorOrText, true when the peek's body holds it, else why not.
export const INV_HAS = `(spec) => {
  const b = document.getElementById('drawer-body');
  if (spec.startsWith('stored:')) {
    const type = spec.slice(7), r = PEEKS.get(peekKey(DRAWER.kind, DRAWER.id))?.record;
    if (!r) return 'no record';
    const want = storedRows(type, r.fields, type, { id: DRAWER.id, record: r, set_by: r.set_by ?? {} }).filter(Boolean).map((x) => x[0]);
    const have = new Set([...(b.querySelector('section.attrs > dl.props')?.children ?? [])].filter((x) => x.tagName === 'DT').map((x) => x.textContent.trim()));
    const missing = want.filter((l) => !have.has(l));
    return want.length && !missing.length ? true : \`missing \${JSON.stringify(missing)} of \${JSON.stringify(want)}\`;
  }
  const parts = spec.split(' >> ');
  let scope = b;
  const head = parts[0];
  if (head.startsWith('dt:') || head.startsWith('sect:')) {
    parts.shift();
    if (head.startsWith('dt:')) {
      const dt = [...b.querySelectorAll('section.attrs dt')].find((x) => x.textContent.trim() === head.slice(3));
      if (!dt) return \`no key \${head.slice(3)}: \${[...b.querySelectorAll('section.attrs dt')].map((x) => x.textContent.trim()).join(', ')}\`;
      scope = dt.nextElementSibling;
    } else {
      const s = [...b.querySelectorAll('.psect')].find((x) => x.querySelector('.card-head')?.textContent.trim() === head.slice(5));
      if (!s) return \`no section \${head.slice(5)}: \${[...b.querySelectorAll('.psect .card-head')].map((x) => x.textContent.trim()).join(', ')}\`;
      scope = s.querySelector('.psect-body');
    }
    if (!parts.length) return scope && (scope.textContent.trim() || scope.querySelector('*')) ? true : 'empty';
  }
  for (const part of parts) {
    if (part.startsWith('text:')) return scope.textContent.includes(part.slice(5)) ? true : \`no "\${part.slice(5)}" in: \${scope.textContent.replace(/\\s+/g, ' ').slice(0, 300)}\`;
    const el = scope.querySelector(part);
    if (!el) return \`no \${part} in: \${scope.innerHTML.slice(0, 300)}\`;
    scope = el;
  }
  return true;
}`;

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
// A quarter of a list, in order: its items k, k + 4, k + 8, … (k = 1 to 4; kit-226 T7). quarter(xs, 1) and
// quarter(xs, 3) are half(xs, 1) between them, 2 and 4 half(xs, 2): a loop split over four parts.
export function quarter(xs, k) {
  assert.ok([1, 2, 3, 4].includes(k), `quarter: k is 1 to 4, not ${k}`);
  return xs.filter((_, i) => i % 4 === k - 1);
}
