// What a command that decides or writes reads from git is as it was before metrics' batched reads, and a
// ticket's merge made while metrics runs is never raised, while one no act names is, two minutes on (kit-1815).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gitShim, json, write } from './lib/kit.mjs';
import { readyInHome, recordsFixture, SUP } from './lib/multirepo-home-fixture.mjs';

const made = [];
after(() => { for (const F of made) F.done(); });
const preload = (js) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(js)}` });
const metrics = (F, extra = {}, args = []) => { const r = F.runIn(F.old, ['metrics', '--json', ...args], {}, extra); assert.equal(r.status, 0, r.err); return r; };
// fn with the kit's batched reads off, and the run's read cache on only for the read-only commands, as
// before them: every command then reads git as it did
function asBefore(F, fn) {
  const dir = path.join(F.old, 'docs/devteam/scripts');
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => f.endsWith('.mjs'));
  const kept = new Map();
  for (const [re, to] of [
    [/^(export )?const batchedReads = .*;$/m, '$1const batchedReads = () => false;'],
    // the split package sets them through setters
    [/^  if \(.*\) \{ (gitReadCache = new Map\(\); reviewMemo = new Map\(\);|setGitReadCache\(\(new Map\(\)\)\); setReviewMemo\(\(new Map\(\)\)\);) \}$/m, '  if (GIT_READ_ONLY.has(command)) { $1 }'],
  ]) {
    const hits = files.filter((f) => re.test(fs.readFileSync(f, 'utf8')));
    assert.equal(hits.length, 1, `the kit has ${re} once`);
    const [file] = hits;
    assert.equal(fs.readFileSync(file, 'utf8').split('\n').filter((l) => new RegExp(re.source).test(l)).length, 1, `${re} once`);
    if (!kept.has(file)) kept.set(file, fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(re, to));
  }
  try { return fn(); } finally { for (const [f, src] of kept) fs.writeFileSync(f, src); }
}
// one home with a ticket ready to merge, for both tests
let one;
const home = () => { if (!one) { const F = recordsFixture('read-gate'); made.push(F); one = { F, id: 'console-01-a', T: readyInHome(F, 'console-01-a') }; } return one; };

// The ruling on kit-1815: what a command that decides or writes reads from git is as it was.
test('merge, validate, check-ticket, gate, ticket set, act and worker read git as before the batched reads', () => {
  const { F, T, id } = home();
  const { old } = F;
  F.ticket('console-02-b', { touches: ['other/**'] });
  const spy = gitShim(F);
  F.okIn(old, ['worker', 'console-02-b'], SUP);
  const commands = [
    ['merge', id, '--dry-run'], ['validate'], ['check-ticket', id, '--sha', T.code, '--title', `${id}: ${id}`],
    ['gate', 'test', '--', 'true'], ['ticket', 'set', id, '--json', '{"notes":"again"}'], ['act', '--class', 'note', '--refs', id, '--', 'looked'],
    ['worker', 'console-02-b'],
  ];
  const reads = (args) => {
    spy.reset();
    fs.rmSync(path.join(old, 'docs/devteam/run/cache/git-facts.json'), { force: true }); // each run asks afresh
    const r = F.runIn(old, args, SUP, spy.env);
    assert.equal(r.status, 0, `${args[0]}: ${r.err} ${r.out}`);
    // the same question in another run: commits, dates and process ids are this run's own
    return spy.calls().replace(/\(\d+\.[a-z0-9]+\.[0-9a-f]+\)/g, '(<start>)').replace(/\b[0-9a-f]{40}\b/g, '<sha>').replace(/\b\d{6,}\b/g, '<n>').replace(/(devteam-console-)\w{6}\b/g, '$1<tmp>');
  };
  // both launches of the worker find its branch made and its worktree gone
  const reset = (args) => { if (args[0] === 'worker') F.okIn(old, ['worker', 'console-02-b', '--remove', '--force'], SUP); };
  for (const args of commands) {
    reset(args);
    const before = asBefore(F, () => reads(args));
    reset(args);
    const now = reads(args);
    assert.ok(before.length > 0, `${args[0]} reads git`);
    assert.deepEqual(now, before, `${args.join(' ')} reads git as before`);
  }
});
