// A page connection that closes under a test (kit-1718): the call says why, a wait on it ends at once, and a
// test's first load is tried once more with a fresh Chrome, saying so.
import { test } from 'node:test';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import assert from 'node:assert/strict';
import { RETRIED, canDrive, cleanup, endIfGone, firstLoad, openChrome, pageGone } from './lib/chrome.mjs';
import { until } from './lib/kit.mjs';
import { soonIn } from './lib/dashboard-threads-sidebar-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const CLOSED = "Chrome's page connection closed \\(code 1006, (hung up by Chrome's side|connection lost: (ECONNRESET|EPIPE)); ";
const opened = async (t) => {
  const later = cleanup(t);
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  return { chrome, p };
};
// fetch as f answers it (given the real one) until the test ends; what the helper asks Chrome goes through it
const fetchAs = (t, f) => { const real = globalThis.fetch; globalThis.fetch = (u, o) => f(real, u, o); t.after(() => { globalThis.fetch = real; }); };
// the wait's error, and that it ended on the close: within 10 s of it (the look at Chrome takes at most about
// 4 s), where the wait's own limit is 60 s
const ends = async (p, drop) => {
  const wait = soonIn(p, 60000)('false', 'the thing waited for').then(() => null, (e) => e);
  await drop();
  const t0 = Date.now();
  const e = await wait;
  const ms = Date.now() - t0;
  assert.ok(pageGone(e), `the wait ended on the close: ${e?.message}`);
  assert.ok(ms < 10000, `the wait ended ${ms} ms after the close`);
  return e.message;
};

test('a wait on a page whose Chrome died ends at once, naming the signal', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome, p } = await opened(t);
  // Chrome's list refused at once, so only waiting for the exit, which node hears of after the close, can name it
  fetchAs(t, async () => { throw new Error('refused'); });
  const said = await ends(p, () => process.kill(chrome.pid, 'SIGKILL'));
  assert.match(said, new RegExp(`^the thing waited for: Runtime\\.evaluate: ${CLOSED}Chrome exited: SIGKILL[;)]`));
  // and every call after it, the same way
  await assert.rejects(p.send('Page.enable'), (e) => pageGone(e) && /^Page\.enable: .*Chrome exited: SIGKILL/.test(e.message));
});

test('a wait on a page whose Chrome shut down in order names its exit, not the tab it dropped first', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome, p } = await opened(t);
  assert.match(await ends(p, () => process.kill(chrome.pid, 'SIGINT')), new RegExp(`^the thing waited for: Runtime\\.evaluate: ${CLOSED}Chrome exited: 0[;)]`));
});

test('a wait on a page whose tab closed ends at once, saying Chrome still runs without the tab', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome, p } = await opened(t);
  await p.send('Page.navigate', { url: 'data:text/html,<title>kit-1718</title>' });
  // closed from outside, as Chrome itself would: this page's own calls never asked for it
  const base = `http://127.0.0.1:${cliRead(fs.readFileSync, fs, path.join(chrome.tmp, '../DevToolsActivePort'), 'utf8').split('\n')[0]}`;
  const id = await until(async () => (await (await fetch(`${base}/json/list`)).json()).find((x) => x.url.startsWith('data:'))?.id, 'the tab listed at its page');
  // the first look still lists the tab, as Chrome can for a moment after it closed
  const before = await (await fetch(`${base}/json/list`)).json();
  let looks = 0;
  fetchAs(t, (real, u, o) => (String(u).endsWith('/json/list') && looks++ === 0 ? { json: async () => before } : real(u, o)));
  const said = await ends(p, () => fetch(`${base}/json/close/${id}`));
  assert.match(said, new RegExp(`^the thing waited for: Runtime\\.evaluate: ${CLOSED}Chrome running, the tab not listed[;)]`));
});

test("a wait on a page whose connection Node's own client failed ends at once, naming it, with the tab still listed", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const later = cleanup(t);
  const chrome = await openChrome();
  later(() => chrome.close());
  // the page's connection goes through a relay of the test's, which then sends the client a frame no server may
  // send (a reserved opcode): the client fails the connection itself, with Chrome and the tab as they were
  let toClient = null;
  const relay = net.createServer((c) => {
    toClient = c;
    const up = net.connect(Number(cliRead(fs.readFileSync, fs, path.join(chrome.tmp, '../DevToolsActivePort'), 'utf8').split('\n')[0]), '127.0.0.1');
    for (const [a, b] of [[c, up], [up, c]]) { a.on('data', (d) => b.write(d)); a.on('close', () => b.destroy()); a.on('error', () => {}); }
  });
  await new Promise((r) => relay.listen(0, '127.0.0.1', r));
  later(() => new Promise((r) => { relay.close(r); toClient?.destroy(); }));
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    const r = await real(u, o);
    if (!String(u).includes('/json/new')) return r;
    const target = await r.json();
    return { json: async () => ({ ...target, webSocketDebuggerUrl: target.webSocketDebuggerUrl.replace(/:\d+\//, `:${relay.address().port}/`) }) };
  };
  let p;
  try { p = await chrome.newPage(); } finally { globalThis.fetch = real; }
  later(() => p.close());
  assert.equal(await p.ev('1 + 1'), 2);
  const said = await ends(p, () => { toClient.write(Buffer.from([0x83, 0x00])); });
  t.diagnostic(said);
  assert.match(said, /^the thing waited for: Runtime\.evaluate: Chrome's page connection closed \(code 1006, hung up by Node's client; Chrome running, the tab still listed[;)]/);
});

test('pages opened at once each know which side hung up', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  if (Number(process.versions.node.split('.')[0]) < 24) return t.skip('this Node names no port for a WebSocket');
  const { chrome } = await opened(t);
  const pages = await Promise.all([1, 2, 3, 4].map(() => chrome.newPage()));
  process.kill(chrome.pid, 'SIGKILL');
  for (const p of pages) assert.match(await p.ev('1').then(() => 'answered', (e) => e.message), new RegExp(`^Runtime\\.evaluate: ${CLOSED}`));
});

test('a close the test asked for is said as that, with no look at Chrome', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome, p } = await opened(t);
  const [q, r] = [await chrome.newPage(), await chrome.newPage()];
  let looks = 0;
  fetchAs(t, (real, u, o) => { looks++; return real(u, o); });
  // (Chrome may hang up before it answers Page.close: that call's own fate says nothing here)
  for (const [what, page, drop] of [['Page.close', p, () => p.send('Page.close').catch(() => {})], ["the page's close()", q, () => q.close()], ["the browser's close()", r, () => chrome.close()]]) {
    assert.match(await ends(page, drop), /^the thing waited for: Runtime\.evaluate: Chrome's page connection closed \(code \d+, [^;]+; closed by the test\)$/, what);
  }
  assert.equal(looks, 0);
});

test("a drop nothing was waiting on keeps its cause after the test's own close", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome, p } = await opened(t);
  process.kill(chrome.pid, 'SIGKILL');
  await until(() => chrome.proc.signalCode, 'Chrome gone'); // its timer holds the loop, which the unref'd Chrome doesn't
  await new Promise((r) => setTimeout(r, 300)); // the socket's close, which nothing outside the helper is told of
  p.close();
  await assert.rejects(p.ev('1'), /Chrome exited: SIGKILL/);
});

test('a page that closes with nothing calling it costs no look at Chrome', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome } = await opened(t);
  let looks = 0;
  fetchAs(t, (real, u, o) => { looks++; return real(u, o); });
  process.kill(chrome.pid, 'SIGKILL');
  await until(() => chrome.proc.signalCode, 'Chrome gone'); // its timer holds the loop, which the unref'd Chrome doesn't
  await new Promise((r) => setTimeout(r, 300)); // the socket's close, and any look it would start
  assert.equal(looks, 0);
});

test('a wait on a live page reads an evaluation that throws as not yet, and goes on until it holds', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { p } = await opened(t);
  assert.equal(await soonIn(p, 20000)("(window.__n = (window.__n || 0) + 1) < 3 ? (() => { throw new Error('not yet'); })() : 'held'", 'the third try'), 'held');
  assert.equal(await p.ev('window.__n'), 3);
  // and any error but a closed connection leaves a wait to go on
  assert.equal(endIfGone(new Error('Runtime.evaluate: not yet'), 'the thing waited for'), undefined);
});

test('a Page.close Chrome refused is no close the test asked for: a drop after it is looked up', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 50000 }, async (t) => {
  const { chrome, p } = await opened(t);
  // params that are no object: Chrome answers with an error, and the page lives on
  await assert.rejects(p.send('Page.close', 'refused'), /Page\.close: Message may have object 'params'/);
  assert.equal(await p.ev('1 + 1'), 2);
  fetchAs(t, async () => { throw new Error('refused'); });
  assert.match(await ends(p, () => process.kill(chrome.pid, 'SIGKILL')), new RegExp(`^the thing waited for: Runtime\\.evaluate: ${CLOSED}Chrome exited: SIGKILL[;)]`));
});

// firstLoad on loads of the test's own making (no Chrome)
const gone = async () => { throw Object.assign(new Error("the page: Runtime.evaluate: Chrome's page connection closed (code 1006; Chrome exited: SIGSEGV)"), { code: 'DEVTEAM_PAGE_GONE' }); };
const tried = async (...loads) => {
  const said = [];
  let n = 0;
  const r = await firstLoad({ diagnostic: (m) => said.push(m) }, () => loads[n++]()).then((v) => ({ v }), (e) => ({ e: e.message }));
  return { ...r, n, said };
};
test('a first load whose connection closed is tried once more, and the close is said', async () => {
  assert.deepEqual(await tried(gone, async () => 'loaded'), { v: 'loaded', n: 2, said: [`${RETRIED}: the page: Runtime.evaluate: Chrome's page connection closed (code 1006; Chrome exited: SIGSEGV)`] });
  assert.equal(RETRIED, 'FIRST LOAD RETRIED (page connection closed)', 'the words a search of CI logs looks for');
});
test('a first load whose connection closes twice fails, and one that fails otherwise is never tried again', async () => {
  const twice = await tried(gone, gone, async () => 'a third load');
  assert.equal(twice.n, 2);
  assert.match(twice.e, /page connection closed/);
  assert.deepEqual(await tried(async () => { throw new Error('timed out: the page'); }, async () => 'loaded'), { e: 'timed out: the page', n: 1, said: [] });
  assert.deepEqual(await tried(async () => 'loaded'), { v: 'loaded', n: 1, said: [] });
});
