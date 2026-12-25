// The artifact viewer harness's setup wait (kit-1879): a page whose first reads are slow (a busy box, a low priority)
// is waited for past 20 s, and the wait says so; one that never finishes fails in the harness's own words, naming the
// read that had not answered, before the test's limit. The slow box is made here by holding the page's own reads
// (visit's opts.hold), so nothing loads the machine, and let go on the wait's own first line, not by a clock, so
// a stall of this process changes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { canDrive } from './lib/chrome.mjs';
import { harness, setupWait, SETUP, UNREAD } from './fixtures/artifact-viewer/harness.mjs';

// The shortest limit a test on the harness has: a case's (harness.mjs's sub), and test/run.mjs's shortest watchdog.
const SHORTEST = 120000;

test("the setup wait gives up before any test's own limit, with time left to say why", () => {
  assert.equal(SETUP.say, 20000, 'it says so once it passes 20 s');
  const most = SETUP.max + SETUP.words;
  assert.ok(most <= SHORTEST - 20000, `it takes up to ${most} ms of the shortest limit's ${SHORTEST}`);
});

test('past its first bound the wait says on stderr what is missing, then how long it took', async () => {
  // ready only once it was asked what is missing, however slow this machine is
  let asked = false;
  const real = process.stderr.write, out = [];
  const p = { ev: async (e) => (e === 'ready' ? asked : ((asked = true), '/api/data (no answer yet)')) };
  process.stderr.write = (s) => { out.push(String(s)); return true; };
  try { await setupWait(p, 'ready', 'setup: a page', { say: 100 }); } finally { process.stderr.write = real; }
  assert.equal(out.length, 2, JSON.stringify(out));
  assert.match(out[0], /^devteam harness: setup: a page: still waiting after \d+\.\d s; missing: \/api\/data \(no answer yet\)\n$/);
  assert.match(out[1], /^devteam harness: setup: a page: took \d+\.\d s\n$/);
});

test('a tab that answers nothing ends the wait at its own limit, in its own words', { timeout: 20000 }, async () => {
  const p = { ev: () => new Promise(() => {}) };
  await assert.rejects(setupWait(p, 'ready', 'setup: a page', { say: 100, max: 300, words: 100, log: () => {} }),
    /^AssertionError.*: timed out after \d+\.\d s: setup: a page; missing: unknown: the tab gave no answer in 0\.1 s; the tab is at "the tab gave no answer in 0\.1 s"; last: the tab gave no answer in /);
});

test('a page connection that closed ends the wait at once, saying what it waited for', { timeout: 20000 }, async () => {
  let asks = 0;
  const p = { ev: async () => { asks++; throw Object.assign(new Error('the page connection closed'), { code: 'DEVTEAM_PAGE_GONE' }); } };
  const e = await setupWait(p, 'ready', 'setup: a page', { say: 100, max: 300, log: () => {} }).then(() => null, (x) => x);
  assert.equal(e?.message, 'setup: a page: the page connection closed');
  assert.equal(asks, 1);
});

test('a page whose scripts have not run yet is missing its own reads: a viewer tab never /api/data', () => {
  // evaluated in a stand-in for a page still loading: no class set, no DATA, no TL, nothing answered
  const at = (pathname) => vm.runInNewContext(UNREAD, { URL, location: { pathname }, document: { readyState: 'loading', documentElement: { classList: { contains: () => false } } }, performance: { getEntriesByType: () => [] } });
  assert.equal(at('/'), "the page's load (loading), /api/data (no answer yet), /api/threads (no answer yet)");
  assert.equal(at('/view/artifact/viewer-a'), "the page's load (loading), /api/threads (no answer yet)");
});

test('the harness waits for a slow setup, and names what a stuck one is missing', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { visit, sub } = await harness(t, 'artifact-viewer-setup-wait');
  const NAME = 'setup: the dashboard and its threads read';
  const words = 30000; // a loaded machine's page can take over 5 s to say what it is missing, and these cases read that

  // What the wait says, and the held read let go once it has said what is missing: asked again until the wait ends,
  // since a reload's old page may still be up when it is first asked.
  const letGo = (said) => {
    let again;
    return (s, p) => {
      said.push(s);
      clearInterval(again);
      if (p) (again = setInterval(() => p.ev('window.__letGo?.(); void 0').catch(() => {}), 200)).unref();
    };
  };

  await sub('a first /api/data that takes over 20 s fails nothing, and the wait says how long it took', async () => {
    const said = [];
    await visit('#library', { hold: '/api/data', setup: { words, log: letGo(said) } });
    assert.equal(said.length, 2, JSON.stringify(said));
    assert.match(said[0], new RegExp(`^${NAME}: still waiting after \\d+\\.\\d s; missing: .*/api/data \\(no answer yet\\)`)); // and /api/threads, which the page reads once it has drawn the data
    const took = Number(new RegExp(`^${NAME}: took (\\d+\\.\\d) s$`).exec(said[1])?.[1]);
    assert.ok(took >= 20, said[1]);
  });

  await sub("a reload's reads are waited for the same way", async () => {
    const said = [];
    const V = await visit('#library', { hold: '/api/data', setup: { say: 500, words, log: letGo(said) } });
    said.length = 0;
    await V.reload();
    assert.equal(said.length, 2, JSON.stringify(said));
    assert.match(said[1], /^setup: the page reloaded and read: took \d+\.\d s$/);
  });

  for (const [path, hash, opts] of [
    ['/api/data', '#library', {}],
    ['/api/threads', '#library', {}],
    ['/api/threads', '', { path: 'view/artifact/viewer-a' }],
  ]) {
    await sub(`${opts.path ? 'the viewer tab' : 'the dashboard'} with ${path} never answered fails, and says so`, async () => {
      const e = await visit(hash, { ...opts, hold: path, setup: { max: 5000, words } }).then(() => null, (x) => x);
      assert.ok(e, 'the setup that never finished passed');
      const missing = /^timed out after \d+\.\d s: setup: the (?:dashboard|viewer tab) and its threads read; missing: (.*?); the tab is at /.exec(e.message)?.[1];
      assert.ok(missing?.includes(`${path} (no answer yet)`), e.message);
      // a viewer tab reads no /api/data, so it is never what one is missing
      if (opts.path) assert.ok(!missing.includes('/api/data'), e.message);
    });
  }
});
