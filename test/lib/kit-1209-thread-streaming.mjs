// kit-1209: test/thread-streaming.test.mjs's world and shared code, for its files (test/thread-streaming.test.mjs, test/thread-streaming.measure.test.mjs, test/thread-streaming.page.test.mjs, test/thread-streaming.age.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, threadsFixture } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { soonIn, POLL_FAST } from './dashboard-page.mjs';
import { cliRead } from './cli-source.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const RESPONDER = { DEVTEAM_ROLE: 'responder' };
export const ago = (ms) => new Date(Date.now() - ms).toISOString();

// the fixture, its record file and its served copy, and the helpers every case below uses
export async function streaming(name) {
  const F = threadsFixture(name);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const file = path.join(F.old, 'docs/devteam/run/thread-working.json');
  const rec = () => (fs.existsSync(file) ? JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8')) : {});
  // written whole, then renamed in (as the kit's writeJsonAtomic): the dashboard never reads it half-written (kit-1271)
  const setRec = (T, f) => { const m = rec(); m[T] = f(m[T]); fs.writeFileSync(`${file}.tmp`, JSON.stringify(m)); fs.renameSync(`${file}.tmp`, file); };
  const served = async (T) => (await (await fetch(`http://127.0.0.1:${port}/api/threads`)).json()).working?.[T];
  const thread = (title) => {
    const T = F.owner(['thread', 'new', `First words on ${title}`, '--title', title]).split('\n')[0];
    return { T, U: JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id };
  };
  const turns = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns;
  // every line of the live log, of any type
  const logLines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).reduce((n, f) => n + cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).length, 0);
  const part = (T, n, words, role = SUP) => F.owner(['thread', 'reply', T, '--part', String(n), words], role);
  const refused = (T, n, words, role = SUP) => F.fails(['thread', 'reply', T, '--part', String(n), words], role);
  const after = (T, words, role = SUP) => F.owner(['thread', 'reply', T, '--after-parts', ...(words === undefined ? [] : [words])], role);
  return { F, dash, port, file, rec, setRec, served, thread, turns, logLines, part, refused, after, done: async () => { await dash.stop(); F.done(); } };
}


// kit-718 (QT-S7): the open thread draws a reply's parts after the typing dot (qt-stream's tlTyping), headless Chrome
// over a real dashboard. One fixture, one dashboard and one Chrome per test; each thread is opened at #talk/<t>.
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-streaming.test.mjs (on Node 18 the page tests skip)
export const J = JSON.stringify;
export const PARTIAL = `document.querySelector('#tl-c-turns [data-tl-partial]')`;
export const DOT = `document.querySelector('#tl-c-turns .tl-typing')`;
export const META = `((m) => { if (!m) return null; const c = m.cloneNode(true); c.querySelectorAll('[data-copy-link]').forEach((b) => b.remove()); return c.textContent.trim(); })(${PARTIAL}?.querySelector(':scope > .meta'))`;

export async function streamPage(t, name) {
  const later = cleanup(t);
  const S = await streaming(name);
  later(() => S.done());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
  const soon = soonIn(p);
  const opened = (T) => soon(`typeof TL !== 'undefined' && TL.have > 0 && !document.getElementById('tl-card').hidden && document.getElementById('tl-card').dataset.key === ${J(T)} && !!document.querySelector('#tl-c-turns .tl-turn.owner')`, `${T} open`);
  const go = async (T) => { await p.send('Page.navigate', { url: `http://127.0.0.1:${S.port}/#talk/${T}` }); await opened(T); };
  // n reads of /api/threads after now, so "stays" means the page has read the file again
  const reads = async (n) => { const s0 = await p.ev('TL.seq'); await soon(`TL.have >= ${s0 + n}`, `${n} more reads`); };
  // a record by hand: the replier alive (pid null), its beat fresh
  const live = (U, o) => ({ by: 'supervisor', stage: 'responding', turn: U, at: ago(70000), beat: new Date().toISOString(), pid: null, ...o });
  return { S, p, soon, go, reads, live, port: S.port };
}


export async function pageWorld(t) {
  const { S, p, soon, go, reads, live, port } = await streamPage(t, 'streams-page-checks');
  return { S, p, soon, go, reads, live, port };
}

