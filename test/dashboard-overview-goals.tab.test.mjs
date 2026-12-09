import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { DATA_PATCH, goalsFixture, openOn, pulseFixture } from './lib/dashboard-overview-goals-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(here, '..', 'apps', 'dashboard', 'lib-dist', 'lib');
const GOALS_BLOCK = path.join(LIB, 'goals-block.js'), HELLO = path.join(LIB, 'overview-hello.js'), SCORE = path.join(LIB, 'overview-score.js');
// with no lib-dist/ build, the module cases skip locally; under CI the file fails
const UNBUILT = [GOALS_BLOCK, HELLO, SCORE].every((f) => fs.existsSync(f)) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };
// A press on the panel's tabs that comes before a hashchange is routed (input first, under load) acts on the head in
// force: after thGo's own entry (a card's ×) it acts on the new head, not the one before; after a fresh entry (a nav
// link) it leaves the router to bring back the remembered panel (CI inbox-panel 4; final-4 F4-1).
test('a tab press before the hashchange acts on the head in force', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-th-sync-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env } = goalsFixture(base, 'th-sync');
  const { p, soon, go } = await openOn(later, root, env, { init: { data: DATA_PATCH(), hello: { pulse: pulseFixture() } } });
  // kit-712 (dashboard-shell@4): Threads is a button of the Inbox filter (#th-pane .seg), which writes th=threads; the
  // press is the same one, a click in the same task as the hash change
  const TAB = (id) => `document.querySelector('#th-pane .seg [data-thf="${id}"]')`;
  await go('#goals?th=open');
  await soon(`TH.th === 'open' && !!${TAB('threads')} && JSON.parse(localStorage.getItem('devteam.threads.open') || 'null')?.th === 'open'`, 'the panel open on Threads, remembered');
  // a fresh entry (a nav link), then a press in the same task: the panel stays as remembered, never closed or forgotten
  await p.ev(`location.hash = '#overview'; ${TAB('threads')}.click(); void 0`);
  await soon(`location.hash === '#overview?th=open' && TH.th === 'open' && !document.querySelector('#overview').hidden`, 'Overview with the remembered panel');
  assert.equal(await p.ev(`JSON.parse(localStorage.getItem('devteam.threads.open') || 'null')?.th`), 'open', 'the remembered panel is kept');
  // thGo's own entry, then a press in the same task: the press acts on th=inbox, so Threads is a change
  await p.ev(`thGo({ th: 'inbox' }); ${TAB('threads')}.click(); void 0`);
  // kit-712: the filter's press writes th=threads (was th=open from the tab)
  await soon(`location.hash === '#overview?th=threads' && TH.th === 'threads'`, 'the press acted on the new head: back on Threads');
});
