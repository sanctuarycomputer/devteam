import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { DATA_PATCH, checkSeeded, goalsFixture, openOn, pulseFixture } from './lib/dashboard-overview-goals-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(here, '..', 'apps', 'dashboard', 'lib-dist', 'lib');
const GOALS_BLOCK = path.join(LIB, 'goals-block.js'), HELLO = path.join(LIB, 'overview-hello.js'), SCORE = path.join(LIB, 'overview-score.js');
// with no lib-dist/ build, the module cases skip locally; under CI the file fails
const UNBUILT = [GOALS_BLOCK, HELLO, SCORE].every((f) => fs.existsSync(f)) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };
// the peek's first properties list (its own rows; Computed is the second) and its section cards
const PEEK_KEYS = "[...(document.querySelector('#drawer-body section.attrs > dl.props')?.children ?? [])].filter((x) => x.tagName === 'DT').map((x) => x.textContent.trim())";
const PEEK_SECTS = "[...document.querySelectorAll('#drawer-body > .psect')].map((s) => ({ gp: s.dataset.gp ?? null, head: s.querySelector('.card-head').textContent.trim() }))";
const ddOf = (key) => `[...document.querySelectorAll('#drawer-body section.attrs dt')].find((x) => x.textContent.trim() === ${JSON.stringify(key)})?.nextElementSibling`;
const AT_REST = "(() => { const d = document.getElementById('drawer'); return !d.hidden && getComputedStyle(d).transform === 'none' && !d.getAnimations().some((a) => a.transitionProperty === 'transform'); })()";
const GOAL_KEYS = ['ID', 'Status', 'Hold', 'Priority', 'Why it matters', 'Milestones', 'Measured by', 'Opened', 'How it changes'];

test('goal peek and Upkeep peek', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-goal-peek-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids } = goalsFixture(base, 'goal-peek');
  const { p, soon, port, go } = await openOn(later, root, env, { init: { data: DATA_PATCH(), hello: { pulse: pulseFixture() } } });
  const served = await checkSeeded(port, ids);
  const J = JSON.stringify;
  const GP = await (async () => { await go('#goals'); return p.ev('JSON.parse(JSON.stringify(GOAL_PEEK))'); })();
  assert.deepEqual(Object.keys(GP), ['goal', 'upkeep']);
  assert.equal(GP.goal[0], 'steps', 'the step bar first');
  assert.deepEqual(GP.upkeep, ['heartbeat', 'chores', 'jobs', 'builtin', 'proposals']);
  assert.deepEqual(await p.ev('[...GOAL_PEEK.goal, ...GOAL_PEEK.upkeep].filter((id) => typeof GOAL_PEEK_SECTIONS[id] !== \'function\')'), [], 'a builder per id');

  // Upkeep's card on Goals opens Upkeep's peek (not a "not found" one)
  await soon(`!!document.querySelector('#goals .card.goal.upkeep .heartbeat')`, 'Upkeep\'s card');
  await p.click('#goals .card.goal.upkeep .heartbeat');
  await soon(`location.hash === '#goals?p=goal%2Fupkeep' && DRAWER.kind === 'goal' && ${PEEK_KEYS}.includes('What it covers')`, 'Upkeep\'s peek from its card');
  assert.deepEqual(await p.ev(PEEK_KEYS), ['ID', 'Status', 'Hold', 'What it covers', 'How it changes'], 'running, no chores: no Held because, no Chores in flight');
  assert.match(await p.ev(`${ddOf('Hold')}.textContent`), /^Never paused: the owner ruled on 2026-11-30/, 'running: no control, the owner\'s rule');
  assert.match(await p.ev(`${ddOf('What it covers')}.textContent`), /^Chores, CI fixes, research, retros, kit syncs and the improvement loop’s trials and proposals\.?$|^Chores, CI fixes, research, retros, kit syncs and the improvement loop's trials and proposals\.?$/);
  // held with a reason, a chore in flight
  await p.ev(`window.__patchData.upkeep = { mode: 'park', state: 'parked', reason: 'the box is moving', by: 'owner', fleet: false, running: [], chores: [{ id: 'chore-01-tidy', title: 'tidy the worktrees', stage: 'building', phase: 'build' }] }; void 0`);
  await soon(`${PEEK_KEYS}.includes('Held because')`, 'Upkeep held');
  assert.deepEqual(await p.ev(PEEK_KEYS), ['ID', 'Status', 'Hold', 'Held because', 'What it covers', 'Chores in flight', 'How it changes']);
  assert.match(await p.ev(`${ddOf('Held because')}.textContent`), /the box is moving/);
  assert.match(await p.ev(`${ddOf('Status')}.textContent`), /Parked/);
  // Upkeep is never paused (the owner's 2026-11-30 ruling): no Run, Drain or Park, only what holds it
  assert.equal(await p.ev(`${ddOf('Hold')}.querySelectorAll('button').length`), 0, 'no hold control on Upkeep');
  assert.match(await p.ev(`${ddOf('Hold')}.textContent`), /Held while the fleet moves/);
  assert.ok(await p.ev(`!!${ddOf('Chores in flight')}.querySelector('a[href="#ticket/chore-01-tidy"]')`));
  assert.ok(await p.ev(`!!${ddOf('How it changes')}.querySelector('[data-thread-on]')`), 'Upkeep\'s How it changes: Start a thread');
  const us = await p.ev(PEEK_SECTS);
  const ugs = us.map((s) => s.gp);
  assert.deepEqual(ugs, GP.upkeep.filter((id) => ugs.includes(id)), 'the upkeep sections drawn, in GOAL_PEEK.upkeep\'s order');
  const hb = await p.ev(`(() => { const s = document.querySelector('#drawer-body [data-gp="heartbeat"]'); return { cells: s.querySelectorAll('.heartbeat > i').length, text: s.textContent }; })()`);
  assert.equal(hb.cells, 14, 'the heartbeat');
  for (const w of ['fixed CI on main', 'synced the kit', 'ran the retro', 'a CI fix']) assert.ok(hb.text.includes(w), `the day items listed: ${w}`);
  assert.ok(await p.ev(`!!document.querySelector('#drawer-body [data-gp="chores"] a[href="#ticket/chore-01-tidy"]')`), 'the chores in flight');
  assert.equal(await p.ev(`document.querySelectorAll('#drawer-body select[data-impact]').length`), 0, 'no impact form on Upkeep\'s peek');
  // held with no reason, not by the fleet: Held because still shows, saying so
  await p.ev(`window.__patchData.upkeep = { mode: 'drain', state: 'draining', reason: null, by: 'owner', fleet: false, running: [], chores: [] }; void 0`);
  await soon(`${ddOf('Status')}?.textContent.includes('Draining')`, 'Upkeep draining, no reason');
  assert.deepEqual(await p.ev(PEEK_KEYS), ['ID', 'Status', 'Hold', 'Held because', 'What it covers', 'How it changes'], 'Held because whenever it is held');
  assert.equal(await p.ev(`${ddOf('Held because')}.textContent.trim()`), 'No reason given');
  await p.ev(`window.__patchData.upkeep = { mode: 'run', state: 'running', reason: null, chores: [] }; void 0`);

  // g1's peek: its record in, at rest
  const g1 = served.ooda.goals.find((g) => g.id === ids.g1);
  const dec = g1.impact.decision;
  const key = `imp:${dec}`;
  await go(`#goal/${encodeURIComponent(ids.g1)}`);
  await soon(`${PEEK_KEYS}.includes('Opened') && !document.querySelector('#drawer-body .loading') && !!document.querySelector('[data-correct="${key}"]')`, 'g1\'s peek with its record');
  await soon(AT_REST, 'the peek at rest');
  const keys = await p.ev(PEEK_KEYS);
  assert.deepEqual(keys.slice(0, GOAL_KEYS.length), GOAL_KEYS, `the property keys in order: ${keys.join(', ')}`);
  assert.ok(keys.includes('Title') && keys.indexOf('Title') > keys.indexOf('How it changes'), 'the other stored rows after');
  assert.ok(await p.ev(`!!${ddOf('How it changes')}.querySelector('[data-thread-on="goal:${ids.g1}"]')`), 'How it changes keeps Start a thread');
  assert.ok(await p.ev(`!!${ddOf('Why it matters')}.querySelector('[data-correct="${key}"]')`), 'Why it matters is the impact block');
  const sects = await p.ev(PEEK_SECTS);
  assert.equal(sects[sects.length - 1].head, 'History', 'History last');
  assert.equal(sects[sects.length - 1].gp, null);
  const gps = sects.slice(0, -1).map((s) => s.gp);
  assert.ok(gps.every(Boolean), `every other section from the goal-peek block: ${J(sects)}`);
  assert.deepEqual(gps, GP.goal.filter((id) => gps.includes(id)), 'in GOAL_PEEK.goal\'s order');
  for (const id of ['steps', 'readings', 'progress']) assert.ok(gps.includes(id), `g1 has ${id}`);
  assert.equal(gps[0], 'steps', 'the step bar first');
  assert.equal(await p.ev(`document.querySelector('#drawer-body [data-gp="steps"] ol.steps').outerHTML`), await p.ev(`(() => { const g = DATA.ooda.goals.find((x) => x.id === ${J(ids.g1)}); const R = DATA.ooda.roadmap; return goalSteps(goalStepData(g, goalState(g, R, DATA.questions || []), R)); })()`), 'the same step bar as the goal\'s card');
  assert.equal(await p.ev(`!!document.querySelector('#drawer-body [data-gp="steps"] .goal-next')`), await p.ev(`(() => { const g = DATA.ooda.goals.find((x) => x.id === ${J(ids.g1)}); return !!goalState(g, DATA.ooda.roadmap, DATA.questions || []).next; })()`), 'and its next step, when it has one');
  // Hold: Run, Drain, Park, Let go
  assert.deepEqual(await p.ev(`[...${ddOf('Hold')}.querySelectorAll('button')].map((b) => b.textContent)`), ['Run', 'Drain', 'Park', 'Let go']);

  // Why it matters: Wrong?, pick 2, a reason, Send: correct on the IMPACT DECISION's id (P15)
  await p.click(`[data-correct="${key}"]`);
  await soon(`!document.querySelector('[data-correct-form="${key}"]').hidden`, 'the correction form open');
  await p.ev(`(() => { const s = document.querySelector('select[data-impact="${key}"]'); s.value = '2'; s.dispatchEvent(new Event('change', { bubbles: true })); const r = document.querySelector('textarea[data-reason="${key}"]'); r.focus(); r.value = 'only one admin pays'; r.dispatchEvent(new Event('input', { bubbles: true })); })(); void 0`);
  await p.click(`[data-correct-send="${key}"]`);
  await soon(`window.__posts.some((x) => x.url === '/api/correct')`, 'the correction posted');
  assert.deepEqual(await p.ev(`window.__posts.filter((x) => x.url === '/api/correct').map((x) => x.body)`), [{ id: dec, reason: 'only one admin pays', impact: 2 }], 'correct on g1\'s impact decision, with impact 2 and the reason');
  assert.notEqual(dec, ids.g1);
  await soon('SAVING === 0', 'the correction saved');
  await p.ev('document.activeElement?.blur(); void 0');

  // Let go: Confirm let go, which survives polls and a redraw from scratch (page memory, not the DOM)
  const LG = `document.querySelector('#drawer-body [data-hold-id="${ids.g1}"][data-mode="let-go"]')`;
  await soon(AT_REST, 'the peek at rest');
  // The page arms the confirm for 6 s of its real clock; the steps below (a second, two polls, a redraw)
  // can outlast that on a loaded runner, and the second click then arms it again instead of posting
  // (kit-1270). So the test holds it armed from the moment the page arms it: the one Map write of g1's
  // deadline 5-6 s ahead is stored as Infinity, then Map.prototype.set is the page's again; and the arming is checked.
  await p.ev(`(() => { const set = Map.prototype.set; Map.prototype.set = function (k, v) { const ahead = typeof v === 'number' ? v - Date.now() : 0; if (k === ${J(ids.g1)} && ahead > 5000 && ahead <= 6000) { Map.prototype.set = set; window.__armed = ahead; v = Infinity; } return set.call(this, k, v); }; window.__mapSet = set; })(); void 0`);
  await p.click(`#drawer-body [data-hold-id="${ids.g1}"][data-mode="let-go"]`);
  await soon(`${LG}?.textContent === 'Confirm let go'`, 'Confirm let go');
  assert.deepEqual(await p.ev('[window.__armed > 5000 && window.__armed <= 6000, Map.prototype.set === window.__mapSet]'), [true, true], `the page armed the confirm for 6 s, and Map.prototype.set is its own again: ${await p.ev('String(window.__armed)')}`);
  assert.equal(await p.ev(`window.__posts.filter((x) => x.url === '/api/goal-decide').length`), 0, 'nothing posted yet');
  const at = await p.ev('window.__polls');
  await new Promise((r) => setTimeout(r, 1000));
  await soon(`window.__polls >= ${at + 2}`, 'polls');
  assert.equal(await p.ev(`${LG}.textContent`), 'Confirm let go', 'still Confirm let go after polls');
  await p.ev(`(() => { LAST_HTML = ''; document.getElementById('drawer-body').innerHTML = ''; openGoal(DRAWER.id); })(); void 0`);
  assert.deepEqual(await p.ev(`[${LG}.textContent, ${LG}.classList.contains('confirm')]`), ['Confirm let go', true], 'still Confirm let go after a redraw from scratch');
  await p.click(`#drawer-body [data-hold-id="${ids.g1}"][data-mode="let-go"]`);
  await soon(`window.__posts.some((x) => x.url === '/api/goal-decide')`, 'the let-go posted');
  assert.deepEqual(await p.ev(`window.__posts.filter((x) => x.url === '/api/goal-decide').map((x) => x.body)`), [{ id: ids.g1, verdict: 'let-go' }], 'today\'s hold body');
  // the press done (a navigation while it is out asks to leave), and the server agreed
  await soon('SAVING === 0', 'the let-go saved');
  await soon(`DATA.ooda.goals.find((g) => g.id === ${J(ids.g1)}).status === 'abandoned'`, 'g1 let go');

  // a let-go goal: only Restore (parked)
  await go(`#goal/${encodeURIComponent(ids.g5)}`);
  await soon(`${PEEK_KEYS}.includes('Opened') && !!${ddOf('Hold')}`, 'g5\'s peek');
  assert.deepEqual(await p.ev(`[...${ddOf('Hold')}.querySelectorAll('button')].map((b) => b.textContent)`), ['Restore (parked)']);
  // no impact form on any other peek
  await go(`#ticket/${encodeURIComponent(ids.t1a)}`);
  await soon(`DRAWER.kind === 'ticket' && !!document.querySelector('#drawer-body section.attrs')`, 'a ticket\'s peek');
  assert.equal(await p.ev(`document.querySelectorAll('#drawer-body select[data-impact]').length`), 0, 'no impact form on a ticket\'s peek');
  // a legacy head, cold: rewritten to the peek over its home, Goals (kit-268)
  await go('#goal/upkeep');
  await soon(`location.hash === '#goals?p=goal%2Fupkeep' && ${PEEK_KEYS}.includes('What it covers')`, 'Upkeep\'s peek, over Goals');
  assert.equal(await p.ev(`document.querySelectorAll('#drawer-body select[data-impact]').length`), 0, 'no impact form on Upkeep\'s peek');
});
