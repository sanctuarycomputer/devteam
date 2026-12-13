// kit-1209: test/thread-bar.test.mjs's world and shared code, for its files (test/thread-bar.test.mjs, test/thread-bar.edges.test.mjs, test/thread-bar.measure.test.mjs, test/thread-bar.meta.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, threadsFixture } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { soonIn, POLL_FAST, FRAMES } from './dashboard-page.mjs';

export const J = JSON.stringify;
export const MIN = 60000;
export const idOf = (out) => out.split('\n')[0].trim();

// The fixture: threads with and without a proposal, one with a long chat, one hand-written with turns 40, 25 and 20
// minutes old (the owner, the supervisor, a planner), one to respond in, one resolved, one about a goal. Each test
// builds only the threads it names (each is CLI calls, and CI kills a file past 300 s).
export function fixture(only) {
  const F = threadsFixture('thread-bar');
  const plain = (title, ...replies) => { const id = idOf(F.owner(['thread', 'new', title, '--title', title])); replies.forEach((r, i) => F.sup(['thread', 'reply', id, r, ...(i ? ['--off-subject', 'a long chat for the test'] : [])])); return id; };
  const proposed = (title, outcome) => { const id = plain(title, 'Done, I think.'); F.sup(['thread', 'ready', id, '--outcome', outcome]); return id; };
  const make = {
    N: () => plain('Where do we start?', ...Array.from({ length: 24 }, (_, i) => `Reply ${i + 1}: a line of words long enough to take a row of the chat.`)),
    NR: () => plain('No proposal here', 'Noted.'),
    N3: () => plain('Three lines', 'Noted.'),
    NB: () => plain('Many bytes', 'Noted.'),
    P: () => proposed('Can this one close?', 'Shipped the fix'),
    PA: () => proposed('Accept this one', 'Accept me'),
    PR: () => proposed('Resolve with words', 'Proposed words'),
    PF: () => proposed('Resolve with a file', 'The proposal, as the outcome'),
    PO: () => proposed('Opens on its proposal', 'Opens on its proposal'),
    PB: () => proposed('Back, then the list', 'Still proposed'),
    PW: () => proposed('Withdrawn while typing', 'To be withdrawn'),
    NP: () => plain('Proposed while replying', 'Noted.'),
    PX: () => proposed('Resolved elsewhere', 'Done elsewhere'),
    NT: () => plain('Reopened in the terminal', 'Noted.'),
    PH: () => proposed('A file with the polls held', 'Held proposal'),
    W: () => plain('Are you there?'),
    // a thread about a goal, its card floating beside the goal on Goals, with a proposal
    G: () => { const id = idOf(F.owner(['thread', 'new', 'About this goal', '--title', 'About this goal', '--subject', J({ kind: 'item', ref: `goal:${F.goal}` })])); F.sup(['thread', 'reply', id, 'On it.']); F.sup(['thread', 'ready', id, '--outcome', 'The goal is clear']); return id; },
    R: () => { const id = plain('A done thing', 'Done.'); F.owner(['thread', 'resolve', id, '--outcome', 'All sorted']); return id; },
    M: () => {
      const id = F.hand('owner', { type: 'thread', title: 'Who said what' }, 41 * MIN);
      F.hand('owner', { type: 'turn', thread: id, text: 'How is it going?' }, 40 * MIN);
      F.hand('supervisor', { type: 'turn', thread: id, text: 'Going well.' }, 25 * MIN);
      F.hand('plan-dash', { type: 'turn', thread: id, text: 'The planner, here.' }, 20 * MIN);
      return id;
    },
  };
  const X = {};
  for (const k of only ?? Object.keys(make)) X[k] = make[k]();
  const files = path.join(F.base, 'files');
  fs.mkdirSync(files, { recursive: true });
  X.file = path.join(files, 'log.txt');
  fs.writeFileSync(X.file, 'the log\n');
  return { F, X };
}

export async function open(t, F, { width = 1440, height = 900 } = {}) {
  const later = cleanup(t);
  later(() => F.done());
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `${POLL_FAST}; try { localStorage.removeItem("devteam.threads.open"); } catch {}` });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=threads` });
  const soon = soonIn(p);
  await soon('document.readyState === "complete" && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page and its threads read');
  // a thread opened in the panel, at rest
  const go = async (id) => {
    await p.ev(`void (location.hash = ${J(`#overview?th=threads&t=${id}`)})`);
    await soon(`TL.open === ${J(id)} && !document.getElementById('tl-card').hidden && document.getElementById('tl-card').classList.contains('in-panel') && !!document.querySelector('#tl-c-turns .tl-turn') && !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.closest?.('#threads'))`, `${id} open in the panel`);
    await p.ev(FRAMES);
  };
  const type = (sel, v) => p.ev(`(() => { const f = document.querySelector(${J(sel)}); f.focus(); f.value = ${J(v)}; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const posts = (url, id) => p.ev(`(window.__posts ?? []).filter((x) => x.url === ${J(url)} && JSON.parse(x.body).id === ${J(id)}).map((x) => JSON.parse(x.body))`);
  const setFiles = async (sel, paths) => {
    for (let i = 0; ; i++) {
      const { root } = await p.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      assert.ok(nodeId, `no ${sel}`);
      try { return void await p.send('DOM.setFileInputFiles', { nodeId, files: paths }); } catch (e) { if (i >= 2 || !/Could not find node/.test(e.message)) throw e; }
    }
  };
  return { p, soon, go, type, posts, setFiles, port };
}

// What the bar shows: which side (reply: the reply box shown and no outcome box; resolve: the outcome box shown in a
// .tl-ready panel and the reply box not shown), and its parts' boxes.
export const SIDE = `(() => {
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const reply = vis(document.getElementById('tl-c-text')), out = document.getElementById('tl-outcome'), res = vis(out) && !!out.closest('.tl-ready');
  return reply && !res ? 'reply' : res && !reply ? 'resolve' : reply && res ? 'both' : 'none';
})()`;
export const BAR = '#tl-card > .tl-compose';
export const BTN = '#tl-c-ready .cb-row > button';


export async function barWorld(t) {
  const { F, X } = fixture(['N', 'NR', 'N3', 'NB', 'P', 'PA', 'PR', 'PF', 'PO', 'PB', 'PW', 'NP', 'PX', 'NT', 'PH']);
  const P = await open(t, F);
  return { F, X, P };
}

