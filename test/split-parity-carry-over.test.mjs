// The parity report and the carry-over entries (kit-1753): a commit that changed an old page and added an
// entry naming it is listed as waiting on the entry's ticket, not as unacknowledged. The entry's shape is in
// test/split/ledger/carry-over/README.md. Each case is a small repository of merged tickets, and report
// reads it. No test suite runs here.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitOf, isClean, report } from './split/parity.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-carry-over-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

const INDEX = 'docs/devteam/dashboard/index.html', HUB = 'docs/devteam/dashboard/hub.html';
const FOLDER = 'test/split/ledger/carry-over';
const PORT = 'kit-9-port-menu';
const entry = (pages) => JSON.stringify({ pages });
const named = { [`${FOLDER}/menu.json`]: entry({ [INDEX]: PORT }) };

let n = 0;
// main: the page ledger's baseline, then one merged pull request per [ticket, its files]
function main(...tickets) {
  const dir = path.join(tmp, `repo-${++n}`);
  fs.mkdirSync(dir);
  const git = (...a) => { const out = gitOf(dir)(['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...a]); assert.notEqual(out, null, `git ${a.join(' ')}`); return out.trim(); };
  const commit = (files, message) => { for (const [f, text] of Object.entries(files)) write(path.join(dir, f), text); git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', message); };
  git('init', '-q', '-b', 'main');
  commit({ [INDEX]: 'index 0', [HUB]: 'hub 0' }, 'start');
  commit({ 'test/split/parity.mjs': '' }, 'baseline');
  const at = [];
  for (const [ticket, files, gone = []] of tickets) {
    git('checkout', '-q', '-b', `ticket/${ticket}-${at.length}`);
    for (const f of gone) git('rm', '-q', f);
    commit(files, ticket);
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', `Merge pull request #${at.length + 1} from someone/ticket/${ticket}`, `ticket/${ticket}-${at.length}`);
    at.push(git('rev-parse', 'HEAD'));
  }
  return { dir, at };
}
// everything but the page commits is clean; ledger: files at the source
async function parity({ dir, at }, ledger = {}) {
  const work = path.join(tmp, `work-${++n}`), sha = at.at(-1);
  for (const side of ['source', 'tree']) fs.mkdirSync(path.join(work, side, 'test'), { recursive: true });
  for (const [f, text] of Object.entries(ledger)) write(path.join(work, 'source', f), text);
  write(path.join(work, 'build.json'), JSON.stringify({ sha, files: [], split: { ok: true, stale: [] }, verify: { clean: true, problems: [] }, startup: { runs: 1, source_ms: 100, tree_ms: 100, ratio: 1, bound: 1.1, ok: true } }));
  write(path.join(work, 'parts/files.json'), JSON.stringify({ part: 'files', source: { files: [], tests: [] }, tree: { files: [], tests: [] } }));
  const r = await report({ sha, repo: dir, work, mainRef: 'main' });
  return { r, pc: r.page_commits, md: fs.readFileSync(path.join(work, 'parity.md'), 'utf8') };
}
const waits = (commit, ...open) => [{ commit, open: open.map(([page, ticket]) => ({ page, ticket })) }];

test('W1: a page change whose own pull request added an entry naming the page is listed as waiting on the ticket, not as unacknowledged', async () => {
  const m = main(['kit-3-menu', { [INDEX]: 'index 1', ...named }]);
  const { r, pc, md } = await parity(m);
  assert.deepEqual(pc.unacknowledged, []);
  assert.deepEqual(pc.unported, waits(m.at[0], [INDEX, PORT]));
  assert.equal(r.counts.unacknowledged_page_commits, 0);
  assert.equal(r.counts.unported_page_commits, 1);
  assert.match(md, /^- Unacknowledged page commits: 0; acknowledged, not ported: 1$/m);
  assert.ok(md.includes(`## Acknowledged, not ported (1)\n\n- ${m.at[0]}: ${INDEX} → ${PORT}\n`), md);

  // two entries may name one page: both tickets are waited for
  const two = main(['kit-3-menu', { [INDEX]: 'index 1', ...named, [`${FOLDER}/more.json`]: entry({ [INDEX]: 'kit-10-port-more' }) }], [PORT, {}]);
  assert.deepEqual((await parity(two)).pc.unported, waits(two.at[0], [INDEX, 'kit-10-port-more']));
});

test('W2: a page the entry does not name, and a commit that added no usable entry, stay unacknowledged', async () => {
  const both = main(['kit-3-menu', { [INDEX]: 'index 1', [HUB]: 'hub 1', ...named }]);
  const { pc } = await parity(both);
  assert.deepEqual(pc.unacknowledged, [{ commit: both.at[0], pages: [HUB] }], 'the page the entry leaves out');
  assert.deepEqual(pc.unported, waits(both.at[0], [INDEX, PORT]), 'the page it names');
  const done = main(['kit-3-menu', { [INDEX]: 'index 1', [HUB]: 'hub 1', ...named }], [PORT, {}]);
  assert.deepEqual((await parity(done)).pc.ported, [], 'one page of two ported: the commit is not');

  const later = { [INDEX]: 'index 2' };
  for (const [what, files, gone] of [
    ['no entry', later],
    ["an earlier change's entry, edited", { ...later, [`${FOLDER}/menu.json`]: entry({ [INDEX]: 'kit-10-port-more' }) }],
    ["an earlier change's entry, renamed", { ...later, [`${FOLDER}/other.json`]: named[`${FOLDER}/menu.json`] }, [`${FOLDER}/menu.json`]],
    ['an entry in a folder below', { ...later, [`${FOLDER}/old/b.json`]: entry({ [INDEX]: PORT }) }],
    ['an entry for another page', { ...later, [`${FOLDER}/b.json`]: entry({ [HUB]: PORT }) }],
    ['an id that is not full', { ...later, [`${FOLDER}/b.json`]: entry({ [INDEX]: 'kit-9' }) }],
    ['no id', { ...later, [`${FOLDER}/b.json`]: entry({ [INDEX]: null }) }],
    ['no pages', { ...later, [`${FOLDER}/b.json`]: '{}' }],
    ['not JSON', { ...later, [`${FOLDER}/b.json`]: '{' }],
  ]) {
    const m = main(['kit-3-menu', { [INDEX]: 'index 1', ...named }], ['kit-4-later', files, gone]);
    const p = (await parity(m)).pc;
    assert.deepEqual(p.unacknowledged, [{ commit: m.at[1], pages: [INDEX] }], what);
    assert.deepEqual(p.unported, waits(m.at[0], [INDEX, PORT]), `${what}: the first change still waits on its own ticket`);
  }
});

test('W3: an acknowledged page change keeps the report from being clean until its ticket merges, after it', async () => {
  const change = ['kit-3-menu', { [INDEX]: 'index 1', ...named }];
  const open = await parity(main(change));
  assert.equal(open.r.clean, false);
  assert.match(open.md, /: not clean\n/);
  assert.equal(isClean({ ...open.r, page_commits: { ...open.r.page_commits, unported: [] } }), true, 'nothing else makes it unclean');

  const m = main(change, [PORT, {}]);
  const ported = await parity(m);
  assert.deepEqual(ported.pc.ported, [m.at[0]]);
  assert.deepEqual([ported.pc.unacknowledged, ported.pc.unported], [[], []]);
  assert.equal(ported.r.clean, true, ported.md);

  for (const [what, k, ...tickets] of [
    ['its ticket merged before it', 1, [PORT, {}], change],
    ['it names its own ticket', 0, [PORT, change[1]]],
  ]) {
    const e = main(...tickets);
    const { r, pc } = await parity(e);
    assert.deepEqual(pc.unported, waits(e.at[k], [INDEX, PORT]), what);
    assert.equal(r.clean, false, what);
  }
});

test("W4: the page ledger's own entry for a commit is read instead of its carry-over entry", async () => {
  const m = main(['kit-3-menu', { [INDEX]: 'index 1', ...named }]);
  const ledger = (pages) => ({ [`test/split/ledger/pages/${m.at[0]}.json`]: JSON.stringify({ commit: m.at[0], pages }) });
  assert.deepEqual((await parity(m, ledger({ [INDEX]: 'kit-11-took-over' }))).pc.unported, waits(m.at[0], [INDEX, 'kit-11-took-over']));
});
