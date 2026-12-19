// kit-1883: threadParsed keeps each log file's parse in run/cache/thread-lines.json. A parse made while git
// could list main's copy of a file but not give its text holds only what this checkout has; kept, it would
// hide the lines main has beyond it until the file changed. So such a parse is never written to the store,
// one from an older kit is not trusted, and with git working a second read still asks git for no text.
// Each test names its checks (K1…) in kit-1883's acceptance table.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write, REAL_GIT } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';

const fixtures = [];
after(() => fixtures.forEach((F) => F.done()));

// A thread whose last turn is on main and not in this checkout, nor in the live log: the owner's file
// lands with the thread and its first turn; a second turn lands on main after it; the checkout stays
// one commit behind, and the live copy of that file is gone (as on a machine that never wrote it).
// The kit's git calls go through a shim of the test's, ahead of the real git on PATH: while the file
// T_GIT_FAIL holds a rule, the calls it names fail (batch: cat-file --batch; show: a show of a file under project/log/), and
// every call's arguments are appended to T_GIT_CALLS.
function project() {
  const F = threadsFixture('parse-kept', { home: true });
  fixtures.push(F);
  const id = F.owner(['thread', 'new', '--', 'First words, landed in this checkout']).split('\n')[0].trim();
  F.land();
  F.owner(['thread', 'say', id, 'Second words, landed on main only']);
  F.land();
  F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
  const live = path.join(F.old, 'docs/devteam/run/log');
  for (const f of fs.readdirSync(live).filter((x) => x.startsWith('owner-'))) fs.rmSync(path.join(live, f));
  const shim = path.join(F.base, 'git-shim');
  F.gitFail = path.join(F.base, 'git-fail');
  F.gitCalls = path.join(F.base, 'git-calls');
  write(path.join(shim, 'git'), `#!/bin/sh
echo "$*" >> "$T_GIT_CALLS"
if [ -f "$T_GIT_FAIL" ]; then
  while IFS= read -r rule; do
    case "$rule:$1" in
      batch:cat-file) if [ "$2" = --batch ]; then exit 128; fi ;;
      show:show) case "$2" in *:docs/devteam/project/log/*) exit 128 ;; esac ;;
    esac
  done < "$T_GIT_FAIL"
fi
exec "${REAL_GIT}" "$@"
`);
  fs.chmodSync(path.join(shim, 'git'), 0o755);
  // a turn landed on main and not in this checkout: written as the owner's kit writes it, committed on main's
  // head and pushed, the checkout put back where it was and the live copy taken away again
  F.landOnMain = (text) => {
    const at = F.g(['rev-parse', 'HEAD'], F.old);
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['reset', '-q', '--hard', 'origin/main'], F.old);
    F.hand('owner', { type: 'turn', thread: id, text }, 0);
    for (const f of fs.readdirSync(live).filter((x) => x.startsWith('owner-'))) {
      fs.appendFileSync(path.join(F.old, 'docs/devteam/project/log', f), fs.readFileSync(path.join(live, f)));
      fs.rmSync(path.join(live, f));
    }
    F.g(['add', '-A', 'docs/devteam/project/log'], F.old);
    F.g(['commit', '-qm', 'chore-log: log'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    F.g(['reset', '-q', '--hard', at], F.old);
  };
  // no parse kept yet: the commands above kept theirs
  F.store = path.join(F.old, 'docs/devteam/run/cache/thread-lines.json');
  fs.rmSync(F.store, { force: true });
  // thread show, in a process of its own, with git broken by these rules: what it printed, and the git calls it made
  F.show = (...rules) => {
    fs.rmSync(F.gitCalls, { force: true });
    if (rules.length) fs.writeFileSync(F.gitFail, rules.map((r) => `${r}\n`).join(''));
    const e = F.env({});
    delete e.DEVTEAM_SUPERVISOR;
    try {
      const r = runNode(path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ['thread', 'show', id], { cwd: F.old, cold: true, env: { ...e, PATH: `${shim}${path.delimiter}${e.PATH}`, T_GIT_FAIL: F.gitFail, T_GIT_CALLS: F.gitCalls } });
      assert.equal(r.status, 0, `thread show: ${r.stderr}`);
      const calls = fs.existsSync(F.gitCalls) ? fs.readFileSync(F.gitCalls, 'utf8').split('\n').filter(Boolean) : [];
      return { out: r.stdout, calls };
    } finally { fs.rmSync(F.gitFail, { force: true }); }
  };
  return F;
}
const FIRST = /First words, landed in this checkout/, SECOND = /Second words, landed on main only/, THIRD = /Third words, landed on main over a kept parse/;
// the calls that read a log file's text: a batch, or a show of one
const reads = (calls) => calls.filter((c) => /^cat-file\b/.test(c) || /^show \S*:docs\/devteam\/project\/log\//.test(c));

test('K1-K2 a parse made while git could not give main\'s text is not kept, and the next read has every landed line', () => {
  const F = project();
  const broken = F.show('batch', 'show');
  assert.ok(FIRST.test(broken.out) && !SECOND.test(broken.out), `the fixture: with git broken, only the checkout's turn shows: ${broken.out}`);
  const keptThen = fs.existsSync(F.store);
  const next = F.show();
  assert.ok(FIRST.test(next.out) && SECOND.test(next.out), `K1: with git working again, the next read shows every landed line: ${next.out}`);
  assert.ok(!keptThen, 'K2: a parse made while a file\'s text could not be read is not written to run/cache');
  // a store already there, then a turn lands on main: a read that can't see main's text reads the file again
  // (its key moved) and must leave the store as it was
  const before = fs.readFileSync(F.store);
  F.landOnMain('Third words, landed on main over a kept parse');
  const over = F.show('batch', 'show');
  assert.ok(FIRST.test(over.out) && !THIRD.test(over.out), `the fixture: with git broken, the checkout's turn shows and main's new one doesn't: ${over.out}`);
  const after = fs.readFileSync(F.store);
  assert.ok(THIRD.test(F.show().out), 'K1: over a kept parse, the read after a broken one shows every landed line');
  assert.deepEqual(after, before, 'K2: a read that could not see main\'s text leaves the store as it was');
});

test('K3-K4 a parse kept by an older kit is not trusted; with git working a second read asks git for no text', () => {
  const F = project();
  // and a file main doesn't list, only in the live log: there is no text of main's to miss
  F.hand('supervisor', { type: 'observation', subject: 'project', kind: 'note', detail: 'a file main does not have' }, 1000, 'supervisor-2000-01.jsonl');
  const first = F.show();
  assert.ok(SECOND.test(first.out), `the fixture: the first read shows both turns: ${first.out}`);
  assert.ok(fs.existsSync(F.store), 'K4: with git working, the first read keeps its parse, a file main lacks among it');
  const second = F.show();
  assert.ok(SECOND.test(second.out), 'the second read shows both turns');
  assert.deepEqual(reads(second.calls), [], `K4: with nothing changed, the second read asks git for no file's text: ${second.calls.join(' | ')}`);
  // counted: from main's log listing on, the listing is the read's only git call
  const listed = second.calls.findIndex((c) => /^ls-tree .* -- docs\/devteam\/project\/log\/$/.test(c));
  assert.ok(listed >= 0, `the fixture: the second read lists main's log: ${second.calls.join(' | ')}`);
  assert.deepEqual(second.calls.slice(listed + 1), [], `K4: with nothing changed, the second read makes no git call after listing main's log: ${second.calls.join(' | ')}`);
  // the store as an older kit would have left it from a failed read: the same keys, the landed turn missing
  const j = JSON.parse(fs.readFileSync(F.store, 'utf8'));
  const f = Object.keys(j.files).find((x) => x.startsWith('owner-'));
  const e = j.files[f];
  const lines = e.lines.filter((l) => !(l.type === 'turn' && SECOND.test(JSON.stringify(l))));
  assert.equal(lines.length, e.lines.length - 1, 'the fixture: the older kit\'s entry lacks exactly the landed turn');
  fs.writeFileSync(F.store, JSON.stringify({ ...j, kit: 'an older kit', files: { ...j.files, [f]: { ...e, lines } } }));
  assert.ok(SECOND.test(F.show().out), 'K3: a parse an older kit kept is not trusted: the read shows every landed line');
});
