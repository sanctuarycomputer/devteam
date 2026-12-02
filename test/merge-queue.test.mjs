// The merge queue (merge <ticket> --queue): the supervisor signs one exact head, and the kit's runner
// (merge-queue run <repo>) waits for the forge's checks, lands it with merge itself at that head,
// takes it again when main moved under it, and messages the supervisor and the worker how it went. A
// head that moved after the signature voids it. Each test is a fixture with bare origins, forge git
// unless it says github (a gh first on PATH). The runner is run in the foreground here
// (DEVTEAM_TEST_MERGE_QUEUE_NO_START), except in the test of the runner merge --queue starts itself.
// Run with TMUX unset: no fixture here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { multiFixture, write, json, review } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const FG = { DEVTEAM_TEST: '1', DEVTEAM_TEST_MERGE_QUEUE_NO_START: '1', DEVTEAM_TEST_MERGE_QUEUE_POLL_MS: '100' };
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';

// as in merge-main-moved.test.mjs: a gate that moves origin's main to its parked "advance" commit
const mover = (bare, branch, clone) => `git --git-dir='${bare}' update-ref refs/heads/${branch} refs/heads/advance && git -C '${clone}' fetch -q origin ${branch}`;
function park(F, bare, branch, file) {
  const other = path.join(F.base, `advance-${path.basename(bare)}`);
  F.g(['clone', '-q', '-b', branch, bare, other], F.base);
  write(path.join(other, file), 'moved\n');
  F.g(['add', '-A'], other);
  F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'main moves'], other);
  F.g(['push', '-q', 'origin', 'HEAD:refs/heads/advance'], other);
  return F.g(['rev-parse', 'HEAD'], other);
}
// A ticket ready to merge (spec, plan, verification, a final review at the head, both approvals),
// pushed from a worktree of `co` based on origin's `branch`; returns { sha, w }.
function ready(F, id, co, branch, files, extra = {}) {
  F.ticket(id, { touches: Object.keys(files).map((f) => `${f.split('/')[0]}/**`), ...extra });
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, `origin/${branch}`], co);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  for (const [f, text] of Object.entries(files)) write(path.join(w, f), text);
  F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--', 'ok'], SUP);
  F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
  return { sha: F.g(['rev-parse', 'HEAD'], w), w };
}
const tipOf = (F, co, branch) => { F.g(['fetch', '-q', 'origin'], co); return F.g(['rev-parse', `origin/${branch}`], co); };
const parentsOf = (F, co, sha) => F.g(['rev-list', '--parents', '-n', '1', sha], co).split(' ').slice(1);
const acts = (F) => json(F.okIn(F.old, ['log', '--type', 'act', '--json']));
const mergeActs = (F, id) => acts(F).filter((a) => a.class === 'merge-word' && (a.refs ?? []).includes(id));
const queueActs = (F, id) => acts(F).filter((a) => a.class === 'merge-queue' && (a.refs ?? []).includes(id));
const messages = (F, to) => json(F.okIn(F.old, ['messages', '--to', to, '--json']));
const openToSupervisor = (F) => json(F.okIn(F.old, ['messages', '--open', '--to', 'supervisor', '--json']));
const queue = (F) => json(F.okIn(F.old, ['merge-queue', 'list', '--json'], SUP));
const homeGates = (F, gates) => F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates });

test('a queued head lands: the request names the head, the signature is an act, the runner merges it at that head, and both sides are told', () => {
  const F = multiFixture('mq-lands');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'true' });
    const { sha, w } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const req = F.okIn(w, ['send', 'supervisor', 'ready to merge', '--kind', 'merge-request', '--sha', sha], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
    const main0 = tipOf(F, F.old, 'main');
    // no --sha: the head the worker's request names
    const said = F.okIn(F.old, ['merge', id, '--queue'], SUP, FG);
    assert.match(said, new RegExp(`queued ticket/${id} at ${sha.slice(0, 12)} \\(a-`));
    const [sig] = queueActs(F, id);
    assert.equal(sig.what, `queued ticket/${id} at ${sha} to merge`);
    assert.equal(sig.created_by, 'supervisor');
    assert.deepEqual(queue(F).map((e) => [e.ticket, e.sha, e.act]), [[id, sha, sig.id]]);
    assert.deepEqual(mergeActs(F, id), [], 'queueing lands nothing');
    assert.equal(tipOf(F, F.old, 'main'), main0);
    // the request is answered by the queue's word to the worker
    assert.ok(messages(F, id).some((m) => m.re === req && /queued to merge/.test(m.text)), 'the worker is told, re its request');
    assert.ok(!openToSupervisor(F).some((m) => m.id === req), 'the request is no longer open');
    // and its next move is the queue's, quiet, not a word owed by the supervisor
    const move = json(F.okIn(F.old, ['moves', '--json'])).moves.find((m) => m.subject === `ticket:${id}`);
    assert.equal(move?.move, 'merge-queued', JSON.stringify(move));
    assert.equal(move.quiet, 'queue');
    assert.deepEqual(move.ref, { kind: 'a', id: sig.id });
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`));
    assert.deepEqual(parentsOf(F, F.old, tipOf(F, F.old, 'main')), [main0, sha], 'one merge of the signed head onto main');
    assert.equal(mergeActs(F, id).length, 1);
    assert.match(mergeActs(F, id)[0].what, new RegExp(`; queued as ${sig.id}`), 'the landing names its signature');
    assert.deepEqual(queue(F), [], 'the queue is empty');
    assert.ok(messages(F, 'supervisor').some((m) => m.kind === 'info' && m.created_by === 'supervisor' && new RegExp(`^merge queue: merged ticket/${id} at ${sha.slice(0, 12)}`).test(m.text)), 'the supervisor is told');
    assert.ok(messages(F, id).some((m) => /^merge queue: merged/.test(m.text)), 'the worker is told');
    // the runner ended with its queue, and released its lock
    assert.equal(fs.existsSync(path.join(F.old, 'docs/devteam/run/merge-queue/home.runner')), false);
  } finally { F.done(); }
});

test('main moves between merge\'s checks and its landing: the runner takes it again, and it lands onto the moved main', () => {
  const F = multiFixture('mq-main-moved');
  const id = 'api-01-a';
  try {
    const homeOrigin = F.g(['config', '--get', 'remote.origin.url'], F.old);
    homeGates(F, { test: { cmd: mover(homeOrigin, 'main', F.old) } });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const adv = park(F, homeOrigin, 'main', 'api/moved.txt');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const r = F.runIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(r.err, /main moved since the checks/, 'the first landing was refused for the moved main');
    assert.match(r.out, /main moved under it; taking it again \(1 of 3\)/);
    assert.match(r.out, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`));
    assert.deepEqual(parentsOf(F, F.old, tipOf(F, F.old, 'main')), [adv, sha], 'landed onto the main it was checked on the second time');
    assert.equal(mergeActs(F, id).length, 1);
    assert.deepEqual(queue(F), []);
    assert.ok(!openToSupervisor(F).some((m) => m.created_by === 'supervisor'), 'a landing leaves nothing open');
  } finally { F.done(); }
});

test('a head that moves after the signature voids it: nothing lands, it leaves the queue, and the worker is told to ask again', () => {
  const F = multiFixture('mq-head-moved');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'true' });
    const { sha, w } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    write(path.join(w, 'api/y.js'), 'unsigned\n');
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'more'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
    const moved = F.g(['rev-parse', 'HEAD'], w);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, new RegExp(`moved from ${sha.slice(0, 12)} to ${moved.slice(0, 12)} after it was queued`));
    assert.equal(tipOf(F, F.old, 'main'), main0, 'nothing landed');
    assert.deepEqual(mergeActs(F, id), []);
    assert.deepEqual(queue(F), []);
    assert.ok(messages(F, id).some((m) => /send a new merge-request/.test(m.text)), 'the worker is told');
    // the old head can't be queued again, and the new one only by its own signature
    const again = F.runIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    assert.notEqual(again.status, 0);
    assert.match(again.err, /a head that moved after the request is a new request/);
    // merge --head refuses the same way, outside the queue
    const direct = F.runIn(F.old, ['merge', id, '--head', sha], SUP, FG);
    assert.notEqual(direct.status, 0);
    assert.match(direct.err, new RegExp(`is ${moved.slice(0, 12)}, not ${sha.slice(0, 12)} \\(--head\\)`));
    assert.deepEqual(mergeActs(F, id), []);
  } finally { F.done(); }
});

test('a queued head merge refuses goes back to the supervisor as an open blocked message, and to the worker; it leaves the queue', () => {
  const F = multiFixture('mq-refused');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'false' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, new RegExp(`ticket/${id} at ${sha.slice(0, 12)} \\(a-[^)]+\\) did not land and left the queue: gate test failed at ${sha.slice(0, 12)}`));
    assert.equal(tipOf(F, F.old, 'main'), main0);
    assert.deepEqual(mergeActs(F, id), []);
    assert.deepEqual(queue(F), []);
    const open = openToSupervisor(F).filter((m) => m.created_by === 'supervisor');
    assert.equal(open.length, 1, 'one open message for the supervisor');
    assert.equal(open[0].kind, 'blocked');
    assert.equal(open[0].ticket, id);
    assert.ok(messages(F, id).some((m) => /did not land: gate test failed/.test(m.text)), 'the worker is told');
    // the supervisor's ruling to the worker, naming it, closes it
    F.okIn(F.old, ['send', id, 'fix the test gate', '--kind', 'ruling', '--re', open[0].id], SUP);
    assert.ok(!openToSupervisor(F).some((m) => m.id === open[0].id));
  } finally { F.done(); }
});

test('drop voids a signature: the runner lands nothing for it', () => {
  const F = multiFixture('mq-drop');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'true' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    assert.match(F.okIn(F.old, ['merge-queue', 'drop', id, '--reason', 'owner asked to hold'], SUP, FG), /took api-01-a out of the merge queue/);
    assert.deepEqual(queue(F), []);
    assert.equal(queueActs(F, id).length, 2, 'the signature and its drop');
    // an entry put back by hand isn't a signature: the newest merge-queue act is the drop
    const sig = queueActs(F, id)[0];
    write(path.join(F.old, 'docs/devteam/run/merge-queue/home.json'), JSON.stringify({ entries: [{ ticket: id, sha, act: sig.id, args: [], queued_at: sig.created_at, tries: 0 }] }));
    F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.equal(tipOf(F, F.old, 'main'), main0, 'nothing landed');
    assert.deepEqual(mergeActs(F, id), []);
    assert.deepEqual(queue(F), []);
    // a signature whose entry is gone from the file is still dropped, by its act, from the log; an
    // older act that a newer signature replaced is refused, and dropping the newer one voids it alone
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const older = queueActs(F, id).filter((a) => a.what.startsWith('queued ')).pop();
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha, '--no-gates'], SUP, FG);
    const again = queueActs(F, id).filter((a) => a.what.startsWith('queued ')).pop();
    assert.notEqual(again.id, older.id);
    putQueue(F, []);
    const stale = F.runIn(F.old, ['merge-queue', 'drop', older.id], SUP, FG);
    assert.notEqual(stale.status, 0);
    assert.match(stale.err, new RegExp(`${older.id} no longer holds \\(${again.id} signs ticket/${id} again\\)`));
    assert.match(F.okIn(F.old, ['merge-queue', 'drop', again.id], SUP, FG), new RegExp(`took ${again.id} out of the merge queue`));
    assert.ok(queueActs(F, id).some((a) => a.what.startsWith(`voided ${again.id} `) && /dropped by the supervisor/.test(a.what)), 'the drop voids the act it names');
    const none = F.runIn(F.old, ['merge-queue', 'drop', id], SUP, FG);
    assert.notEqual(none.status, 0, 'nothing left to drop');
    putQueue(F, [{ act: again.id, tries: 0 }]);
    F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.equal(tipOf(F, F.old, 'main'), main0, 'the entry written back after the drop landed nothing');
    assert.deepEqual(mergeActs(F, id), []);
  } finally { F.done(); }
});

test('forge github: the runner waits while the forge\'s checks run, then lands with gh pr merge --match-head-commit at the signed head', () => {
  const F = multiFixture('mq-github-pending');
  const id = 'console-01-a';
  try {
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links, console: { ...links.console, forge: 'github', gates: { test: 'true' } } } });
    const { sha } = ready(F, id, F.console, 'trunk', { 'src/main.js': 'changed\n' });
    // pr view answers CI pending on its first three reads (sign, then two looks), green after
    const bin = path.join(F.base, 'bin-gh');
    const log = path.join(F.base, 'gh.log');
    const count = path.join(F.base, 'views');
    const pr = (state) => JSON.stringify({ number: 7, headRefOid: sha, title: `${id}: work`, body: '## One-way doors\n\nNone.\n', isDraft: false, state: 'OPEN', mergeStateStatus: 'CLEAN', url: 'https://example.test/pr/7', statusCheckRollup: [{ __typename: 'CheckRun', name: 'ci', status: state === 'SUCCESS' ? 'COMPLETED' : 'IN_PROGRESS', conclusion: state === 'SUCCESS' ? 'SUCCESS' : '' }] });
    write(path.join(F.base, 'pending.json'), pr('PENDING'));
    write(path.join(F.base, 'green.json'), pr('SUCCESS'));
    write(path.join(bin, 'gh'), `#!/bin/sh\necho "$@" >> "${log}"\nif [ "$1 $2" = "pr view" ]; then echo x >> "${count}"; n=$(wc -l < "${count}"); if [ "$n" -le 3 ]; then exec cat "${F.base}/pending.json"; fi; exec cat "${F.base}/green.json"; fi\n[ "$1 $2" = "pr merge" ] && exit 0\nexit 1\n`);
    fs.chmodSync(path.join(bin, 'gh'), 0o755);
    const env = { ...FG, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    const calls = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, env);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'console'], SUP, env);
    assert.match(run, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)} in console`));
    const merges = calls().filter((c) => c.startsWith('pr merge '));
    assert.equal(merges.length, 1);
    assert.match(merges[0], new RegExp(`^pr merge 7 --merge --match-head-commit ${sha}( |$)`));
    const firstMerge = calls().findIndex((c) => c.startsWith('pr merge '));
    assert.ok(calls().slice(0, firstMerge).filter((c) => c.startsWith('pr view')).length > 3, 'it merged only after the checks went green');
    assert.equal(mergeActs(F, id).length, 1);
    assert.deepEqual(queue(F), []);
  } finally { F.done(); }
});

test('merge --queue starts its own runner, which lands the head and ends', async () => {
  const F = multiFixture('mq-detached');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'true' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    assert.match(F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, { DEVTEAM_TEST: '1' }), /its runner started/);
    const lock = path.join(F.old, 'docs/devteam/run/merge-queue/home.runner');
    let landed = false;
    for (let i = 0; i < 600 && !(landed && !fs.existsSync(lock)); i++) {
      await new Promise((r) => setTimeout(r, 100));
      landed = mergeActs(F, id).length === 1;
    }
    assert.ok(landed, `the runner landed it (run/merge-queue/home.log: ${fs.readFileSync(path.join(F.old, 'docs/devteam/run/merge-queue/home.log'), 'utf8').slice(-800)})`);
    assert.equal(fs.existsSync(lock), false, 'and ended, releasing its lock');
    assert.deepEqual(queue(F), []);
  } finally { F.done(); }
});

const queueFile = (F, name = 'home') => path.join(F.old, `docs/devteam/run/merge-queue/${name}.json`);
const lockFile = (F, name = 'home') => path.join(F.old, `docs/devteam/run/merge-queue/${name}.runner`);
const putQueue = (F, entries, name = 'home') => write(queueFile(F, name), JSON.stringify({ entries }));
const toSupervisor = (F) => messages(F, 'supervisor').filter((m) => m.created_by === 'supervisor' && /^merge queue: /.test(m.text));
// a gate that runs a shell script, written to the fixture's base
const script = (F, name, body) => { const f = path.join(F.base, `${name}.sh`); write(f, `#!/bin/sh\n${body}\n`); return { cmd: `sh '${f}'` }; };
const kitAs = (F, args) => `cd '${F.old}' && DEVTEAM_ROLE=supervisor DEVTEAM_TEST=1 DEVTEAM_TEST_MERGE_QUEUE_NO_START=1 '${process.execPath}' '${F.kitDT}' ${args}`;
const startOf = (pid) => { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 2).split(' ')[19]; };

test('the queue file is only an index: flags written into it never reach merge, and an entry naming no signature lands nothing', () => {
  const F = multiFixture('mq-index');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'false' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const [sig] = queueActs(F, id);
    const spec = acts(F).find((a) => a.class === 'approve-spec');
    // every flag the queue can carry, written in by hand beside the signature, and an entry naming an act that signs nothing
    putQueue(F, [{ act: spec.id, ticket: id, sha, args: ['--no-gates'], tries: 0 }]);
    assert.match(F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG), new RegExp(`${spec.id} no longer holds, so it left the queue and nothing landed for it: ${spec.id} is not a merge-queue signature`));
    assert.equal(tipOf(F, F.old, 'main'), main0, 'nothing landed');
    // an act the supervisor writes by hand in the class is no signature unless its words read back
    // exactly: a flag the queue doesn't carry, --force without its hold, the hold without --force
    for (const words of [`queued ticket/${id} at ${sha} to merge (--no-gates --frobnicate)`, `queued ticket/${id} at ${sha} to merge (--force)`, `queued ticket/${id} at ${sha} to merge forcing park held as 0123456789ab`, `queued ticket/${id} at ${sha} to merge  (--no-gates)`]) {
      F.okIn(F.old, ['act', '--class', 'merge-queue', '--refs', id, '--', words], SUP);
      const hand = queueActs(F, id).pop();
      putQueue(F, [{ act: hand.id, tries: 0 }]);
      assert.match(F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG), new RegExp(`${hand.id} no longer holds, so it left the queue and nothing landed for it: ${hand.id} is not a merge-queue signature`), words);
    }
    // the last hand-written act is newer than the signature, which it no longer is (it signs nothing)
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const sig2 = queueActs(F, id).filter((a) => a.what.startsWith('queued ') && a.what === `queued ticket/${id} at ${sha} to merge`).pop();
    putQueue(F, [{ act: sig2.id, ticket: id, sha, args: ['--no-gates', '--force'], flags: ['--no-gates'], tries: 0 }]);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, /did not land and left the queue: gate test failed/, 'the gate ran: --no-gates from the file never reached merge');
    void sig;
    assert.equal(tipOf(F, F.old, 'main'), main0, 'nothing landed');
    assert.deepEqual(mergeActs(F, id), []);
    assert.deepEqual(queue(F), []);
  } finally { F.done(); }
});

test('a refusal voids its signature: the entry written back lands nothing even once the gate passes, and queueing again is a new signature', () => {
  const F = multiFixture('mq-void');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'false' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const saved = fs.readFileSync(queueFile(F), 'utf8');
    const [sig] = queueActs(F, id);
    F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    const voids = queueActs(F, id).filter((a) => a.what.startsWith(`voided ${sig.id} `));
    assert.equal(voids.length, 1, 'the refusal is logged as voiding the signature');
    homeGates(F, { test: 'true' });
    const main1 = tipOf(F, F.old, 'main');
    write(queueFile(F), saved);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, new RegExp(`${sig.id} \\(ticket/${id} at ${sha.slice(0, 12)}\\) no longer holds, so it left the queue and nothing landed for it: ${voids[0].id}: voided`));
    assert.equal(tipOf(F, F.old, 'main'), main1, 'the written-back entry landed nothing');
    assert.deepEqual(mergeActs(F, id), []);
    assert.ok(toSupervisor(F).some((m) => m.text.includes(sig.id) && /no longer holds/.test(m.text)), 'the supervisor is told, by the act');
    // the role-less owner's terminal signs, but starts no runner, and can't run one
    assert.match(F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], {}, { DEVTEAM_TEST: '1' }), /no runner started: only the supervisor's session starts one/);
    assert.equal(fs.existsSync(lockFile(F)), false);
    const roleless = F.runIn(F.old, ['merge-queue', 'run', 'home'], {}, FG);
    assert.notEqual(roleless.status, 0);
    assert.match(roleless.err, /only the supervisor's session \(DEVTEAM_ROLE=supervisor\) runs it/);
    const sigs = queueActs(F, id).filter((a) => a.what.startsWith('queued '));
    assert.equal(sigs.length, 2, 'queueing again was a new signature');
    assert.match(F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG), new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`));
    assert.equal(mergeActs(F, id).length, 1);
  } finally { F.done(); }
});

test('a head signed again while the runner is inside merge on the older one stays queued and lands; the older one leaves by its act, with its own message', () => {
  const F = multiFixture('mq-resign');
  const id = 'api-01-a';
  try {
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    // the gate, inside the runner's merge of the first signature, signs the same head again with
    // --no-gates, and fails: the second signature lands with no gate run
    homeGates(F, { test: script(F, 'resign', `${kitAs(F, `merge ${id} --queue --sha ${sha} --no-gates`)} >&2; exit 1`) });
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const [a] = queueActs(F, id);
    // the same head and flags again is the same signature
    assert.match(F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG), new RegExp(`is queued already \\(${a.id}\\)`));
    assert.equal(queueActs(F, id).length, 1);
    const main0 = tipOf(F, F.old, 'main');
    const r = F.runIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.equal(r.status, 0, r.err || r.out);
    const b = queueActs(F, id).find((x) => x.what === `queued ticket/${id} at ${sha} to merge (--no-gates)`);
    assert.ok(b, `the second signature (${r.err})`);
    assert.match(`${r.out}\n${r.err}`, /fail: gate test failed/, 'the first signature\'s merge ran its gate, and failed');
    // the older signature leaves by its act, said as superseded: the newer one is the supervisor's answer
    assert.match(r.out, new RegExp(`${a.id} \\(ticket/${id} at ${sha.slice(0, 12)}\\) no longer holds, so it left the queue and nothing landed for it: ${b.id} signs ticket/${id} again`));
    assert.match(r.out, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`));
    assert.deepEqual(parentsOf(F, F.old, tipOf(F, F.old, 'main')), [main0, sha]);
    assert.equal(mergeActs(F, id).length, 1);
    assert.deepEqual(queue(F), []);
    assert.equal(toSupervisor(F).filter((m) => m.kind === 'blocked').length, 0);
    assert.ok(toSupervisor(F).some((m) => m.text.includes(a.id) && /no longer holds/.test(m.text)), 'the supervisor is told the older act left');
    assert.ok(!queueActs(F, id).some((x) => x.what.startsWith(`voided ${b.id} `)), 'nothing voided the newer signature');
  } finally { F.done(); }
});

test('carried flags: they ride on the signature, use up nothing at signing, and reach merge only at the signed head; --force covers only the hold it was signed over', () => {
  const F = multiFixture('mq-carried');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'false' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const other = ready(F, 'api-02-b', F.old, 'main', { 'api/y.js': 'y\n' });
    const main0 = tipOf(F, F.old, 'main');
    // --force with nothing held is refused; more than one answer too
    const noHold = F.runIn(F.old, ['merge', id, '--queue', '--sha', sha, '--force'], SUP, FG);
    assert.notEqual(noHold.status, 0);
    assert.match(noHold.err, /no hold to force/);
    const two = F.runIn(F.old, ['merge', id, '--queue', '--sha', sha, '--approved', 'q-1', 'q-2'], SUP, FG);
    assert.notEqual(two.status, 0);
    assert.match(two.err, /the queue carries one id/);
    F.okIn(F.old, ['merge', 'api-02-b', '--queue', '--sha', other.sha, '--approved', 'q-20990101-000000000-owner', '--no-gates'], SUP, FG);
    const [sig] = queueActs(F, 'api-02-b');
    assert.equal(sig.what, `queued ticket/api-02-b at ${other.sha} to merge (--approved q-20990101-000000000-owner --no-gates)`);
    assert.equal(sig.approved_by, undefined, 'the signature uses up no answer');
    // the head moves: the flags never reach a merge of the new head
    write(path.join(other.w, 'api/z.js'), 'unsigned\n');
    F.g(['add', '-A'], other.w); F.g(['commit', '-qm', 'more'], other.w); F.g(['push', '-q', 'origin', 'ticket/api-02-b'], other.w);
    assert.match(F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG), /after it was queued/);
    assert.equal(tipOf(F, F.old, 'main'), main0);
    assert.deepEqual(mergeActs(F, 'api-02-b'), []);
    assert.ok(queueActs(F, 'api-02-b').some((a) => a.what.startsWith(`voided ${sig.id} `)), 'the moved head voided it');
    // --force over a park: lands only while the hold is the one it was signed over
    homeGates(F, { test: 'true' });
    // the owner's park, with no reason (as --owner usually is)
    F.okIn(F.old, ['goal', 'hold', 'upkeep', 'park', '--owner']);
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha, '--force'], SUP, FG);
    const [forced] = queueActs(F, id);
    assert.match(forced.what, new RegExp(`^queued ticket/${id} at ${sha} to merge \\(--force\\) forcing park held as [0-9a-f]{12}$`));
    // lifted and set again in exactly the same words: a new hold all the same
    F.okIn(F.old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    F.okIn(F.old, ['goal', 'hold', 'upkeep', 'park', '--owner']);
    const main1 = tipOf(F, F.old, 'main');
    const later = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(later, /the holds changed since \(now park\), so its --force covers nothing now/);
    assert.equal(tipOf(F, F.old, 'main'), main1, 'a hold set after the signature is not forced');
    assert.deepEqual(mergeActs(F, id), []);
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha, '--force'], SUP, FG);
    assert.match(F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG), new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`));
    assert.match(mergeActs(F, id)[0].what, /with --force/);
  } finally { F.done(); }
});

test('a drop logged while the runner\'s merge runs its gates stops it before it lands', () => {
  const F = multiFixture('mq-drop-inflight');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: script(F, 'drop', `${kitAs(F, `merge-queue drop ${id} --reason 'owner said hold'`)} >&2; exit 0`) });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const r = F.runIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(r.err, /--queued-act a-\S+ no longer holds/);
    assert.match(r.out, /no longer holds, so it left the queue and nothing landed for it: a-\S+: took ticket\/api-01-a/);
    assert.equal(tipOf(F, F.old, 'main'), main0, 'nothing landed');
    assert.deepEqual(mergeActs(F, id), []);
    assert.equal(toSupervisor(F).filter((m) => m.kind === 'blocked').length, 0, 'a drop is the supervisor\'s own: no blocked message');
  } finally { F.done(); }
});

test('a merge that runs past its bound is stopped, and the head leaves the queue as a refusal', () => {
  const F = multiFixture('mq-merge-timeout');
  const id = 'api-01-a';
  try {
    const pidFile = path.join(F.base, 'gate.pid');
    homeGates(F, { test: script(F, 'slow', `echo $$ > '${pidFile}'; sleep 20`) });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const t0 = Date.now();
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, { ...FG, DEVTEAM_TEST_MERGE_QUEUE_MERGE_MS: '4000' });
    assert.ok(Date.now() - t0 < 18000, 'stopped at its bound, not when the gate ended');
    assert.match(run, /merge did not finish within 0 minutes and was stopped; see whether ticket\/api-01-a reached main/);
    // its gate stopped with it, and its worktree removed
    const gatePid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    const up = () => { try { process.kill(gatePid, 0); return !/^\S+ \(.*\) Z/.test(fs.readFileSync(`/proc/${gatePid}/stat`, 'utf8')); } catch { return false; } };
    let alive = up();
    for (let i = 0; alive && i < 30; i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); alive = up(); }
    assert.equal(alive, false, `the gate (pid ${gatePid}) was stopped with the merge`);
    assert.doesNotMatch(F.g(['worktree', 'list', '--porcelain'], F.old), /tmp-merge-/, 'no merge worktree left');
    assert.deepEqual(mergeActs(F, id), []);
    assert.deepEqual(queue(F), []);
  } finally { F.done(); }
});

test('the runner\'s lock: a live runner holds it; a stale beat or a pid that is another process now is taken over, and list says so', () => {
  const F = multiFixture('mq-lock');
  const id = 'api-01-a';
  let sleeper = null;
  let fake = null;
  try {
    homeGates(F, { test: 'true' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const iso = (ms) => new Date(Date.now() + ms).toISOString();
    // live: this test's own process, its start time, a beat due in the future
    write(lockFile(F), JSON.stringify({ pid: process.pid, pstart: startOf(process.pid), start: iso(0), beat: iso(0), until: iso(600000), on: null }));
    assert.match(F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG), /is going already/);
    assert.match(F.okIn(F.old, ['merge-queue', 'list'], SUP), new RegExp(`runner pid ${process.pid}$`));
    // the same process, its beat past due: stale
    write(lockFile(F), JSON.stringify({ pid: process.pid, pstart: startOf(process.pid), start: iso(0), beat: iso(-700000), until: iso(-1000), on: null }));
    assert.match(F.okIn(F.old, ['merge-queue', 'list'], SUP), new RegExp(`runner pid ${process.pid} is stale`));
    // a live, unrelated pid (as after a restart), beat fresh, but not the process that took the lock
    sleeper = spawn('sleep', ['120'], { stdio: 'ignore' });
    write(lockFile(F), JSON.stringify({ pid: sleeper.pid, pstart: '1', start: iso(0), beat: iso(0), until: iso(600000), on: null }));
    assert.match(F.okIn(F.old, ['merge-queue', 'list'], SUP), new RegExp(`runner pid ${sleeper.pid} is stale`));
    // a merge of the same act still going (left by a killed runner): the new runner waits for it
    const [sig] = queueActs(F, id);
    fake = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 3000)', 'merge', id, '--queued-act', sig.id], { stdio: 'ignore' });
    const t0 = Date.now();
    const took = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(took, new RegExp(`a merge of ${sig.id} is still running \\(pid ${fake.pid}\\); waiting for it`));
    assert.ok(Date.now() - t0 >= 2000, 'it waited for the other merge to end');
    assert.match(took, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`), 'taken over, and landed');
    assert.equal(fs.existsSync(lockFile(F)), false);
  } finally { if (sleeper) sleeper.kill('SIGKILL'); if (fake) fake.kill('SIGKILL'); F.done(); }
});

test('heads land in the order they were signed, whatever the file\'s order', () => {
  const F = multiFixture('mq-order');
  try {
    homeGates(F, { test: 'true' });
    const one = ready(F, 'api-01-a', F.old, 'main', { 'api/x.js': 'x\n' });
    const two = ready(F, 'api-02-b', F.old, 'main', { 'api/y.js': 'y\n' });
    F.okIn(F.old, ['merge', 'api-02-b', '--queue', '--sha', two.sha], SUP, FG);
    F.okIn(F.old, ['merge', 'api-01-a', '--queue', '--sha', one.sha], SUP, FG);
    // merge's own check of --queued-act: that act, exactly, with no flag more and for no other ticket
    const [sigB] = queueActs(F, 'api-02-b');
    const extra = F.runIn(F.old, ['merge', 'api-02-b', '--head', two.sha, '--queued-act', sigB.id, '--no-gates'], SUP, FG);
    assert.notEqual(extra.status, 0);
    assert.match(extra.err, new RegExp(`--queued-act ${sigB.id} signs ticket/api-02-b at ${two.sha.slice(0, 12)}, not this merge`));
    const other = F.runIn(F.old, ['merge', 'api-01-a', '--head', one.sha, '--queued-act', sigB.id], SUP, FG);
    assert.notEqual(other.status, 0);
    assert.match(other.err, new RegExp(`--queued-act ${sigB.id} signs ticket/api-02-b at ${two.sha.slice(0, 12)}, not this merge`));
    assert.deepEqual([...mergeActs(F, 'api-01-a'), ...mergeActs(F, 'api-02-b')], [], 'neither landed');
    const q = JSON.parse(fs.readFileSync(queueFile(F), 'utf8')).entries;
    putQueue(F, [...q].reverse());
    assert.deepEqual(queue(F).map((e) => e.ticket), ['api-02-b', 'api-01-a']);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.ok(run.indexOf('merged ticket/api-02-b') >= 0 && run.indexOf('merged ticket/api-02-b') < run.indexOf('merged ticket/api-01-a'), run);
    assert.ok(mergeActs(F, 'api-02-b')[0].created_at < mergeActs(F, 'api-01-a')[0].created_at);
  } finally { F.done(); }
});

test('the supervisor\'s wait starts a runner for a queue that has none, which lands it', async () => {
  const F = multiFixture('mq-wait');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'true' });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    assert.equal(fs.existsSync(lockFile(F)), false, 'no runner yet');
    F.runIn(F.old, ['wait', '--minutes', '0.05'], SUP, { DEVTEAM_TEST: '1', DEVTEAM_TEST_MERGE_QUEUE_POLL_MS: '100' });
    let landed = false;
    for (let i = 0; i < 600 && !(landed && !fs.existsSync(lockFile(F))); i++) {
      await new Promise((r) => setTimeout(r, 100));
      landed = mergeActs(F, id).length === 1;
    }
    assert.ok(landed, 'the runner wait started landed it');
    assert.deepEqual(queue(F), []);
  } finally { F.done(); }
});

// forge github: a pr view stand-in that answers from a file the test rewrites
function ghStandIn(F, sha, id) {
  const bin = path.join(F.base, 'bin-gh');
  const log = path.join(F.base, 'gh.log');
  const pr = (state, ci) => JSON.stringify({ number: 7, headRefOid: sha, title: `${id}: work`, body: '## One-way doors\n\nNone.\n', isDraft: false, state, mergeStateStatus: 'CLEAN', url: 'https://example.test/pr/7', statusCheckRollup: [{ __typename: 'CheckRun', name: 'ci', status: ci, conclusion: ci === 'COMPLETED' ? 'SUCCESS' : '' }] });
  const now = path.join(F.base, 'pr.json');
  write(path.join(bin, 'gh'), `#!/bin/sh\necho "$@" >> "${log}"\n[ "$1 $2" = "pr view" ] && exec cat "${now}"\n[ "$1 $2" = "pr merge" ] && exit 0\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  return { set: (state, ci) => write(now, pr(state, ci)), env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` }, merges: () => fs.readFileSync(log, 'utf8').split('\n').filter((c) => c.startsWith('pr merge ')), views: () => fs.readFileSync(log, 'utf8').split('\n').filter((c) => c.startsWith('pr view ')).length };
}
test('forge github: checks still running after the wait bound give the head up as a refusal; a PR merged outside the queue is said as merged, not blocked', () => {
  const F = multiFixture('mq-github-giveup');
  const id = 'console-01-a';
  try {
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links, console: { ...links.console, forge: 'github', gates: { test: 'true' } } } });
    const { sha } = ready(F, id, F.console, 'trunk', { 'src/main.js': 'changed\n' });
    const gh = ghStandIn(F, sha, id);
    gh.set('OPEN', 'IN_PROGRESS');
    const env = { ...FG, ...gh.env, DEVTEAM_TEST_MERGE_QUEUE_WAIT_MS: '1500' };
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, env);
    const [sig] = queueActs(F, id);
    // no runner past the bound: the wait counts from a runner's first look, not from the signature,
    // so the runner looks several times before it gives up
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
    const views0 = gh.views();
    const run = F.okIn(F.old, ['merge-queue', 'run', 'console'], SUP, env);
    assert.ok(gh.views() - views0 >= 5, `the runner looked ${gh.views() - views0} times before giving up`);
    assert.match(run, /did not land and left the queue: the forge's checks were still running 0 minutes after a runner first looked at it/);
    assert.equal(gh.merges().length, 0);
    assert.ok(queueActs(F, id).some((a) => a.what.startsWith(`voided ${sig.id} `)));
    assert.equal(toSupervisor(F).filter((m) => m.kind === 'blocked').length, 1);
    // queued again, then merged by hand on the forge before the runner looks
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, env);
    gh.set('MERGED', 'COMPLETED');
    assert.match(F.okIn(F.old, ['merge-queue', 'run', 'console'], SUP, env), /is merged already \(by hand, or by a runner that stopped before it said so\)/);
    assert.equal(toSupervisor(F).filter((m) => m.kind === 'blocked').length, 1, 'no second blocked message');
    assert.equal(gh.merges().length, 0);
    assert.deepEqual(queue(F), []);
  } finally { F.done(); }
});

test('a runner whose lock another runner took stops after the merge it is in, and lands nothing more', () => {
  const F = multiFixture('mq-lost-lock');
  try {
    const iso = (ms) => new Date(Date.now() + ms).toISOString();
    // the gate, inside the first merge, hands the lock to another live runner (this test's process)
    const theirs = JSON.stringify({ pid: process.pid, pstart: startOf(process.pid), start: iso(0), beat: iso(0), until: iso(600000), on: null });
    write(path.join(F.base, 'theirs.json'), theirs);
    homeGates(F, { test: script(F, 'steal', `cp '${path.join(F.base, 'theirs.json')}' '${lockFile(F)}'; exit 0`) });
    const one = ready(F, 'api-01-a', F.old, 'main', { 'api/x.js': 'x\n' });
    const two = ready(F, 'api-02-b', F.old, 'main', { 'api/y.js': 'y\n' });
    F.okIn(F.old, ['merge', 'api-01-a', '--queue', '--sha', one.sha], SUP, FG);
    F.okIn(F.old, ['merge', 'api-02-b', '--queue', '--sha', two.sha], SUP, FG);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, /merged ticket\/api-01-a/);
    assert.match(run, /the lock on home's merge queue is another runner's now: this one stops/);
    assert.deepEqual(mergeActs(F, 'api-02-b'), [], 'nothing more landed');
    assert.deepEqual(queue(F).map((e) => e.ticket), ['api-02-b'], 'the second head is still queued, for the runner that holds the lock');
    assert.equal(fs.readFileSync(lockFile(F), 'utf8'), theirs, 'and the other runner\'s lock is left as it is');
  } finally { F.done(); }
});

test('an unforced signature never lands over a hold set while its merge runs', () => {
  const F = multiFixture('mq-hold-during-gates');
  const id = 'api-01-a';
  try {
    // the gate: the owner parks Upkeep (the chore's goal) while the merge runs, then the gate passes
    homeGates(F, { test: script(F, 'park', `cd '${F.old}' && env -u DEVTEAM_ROLE '${process.execPath}' '${F.kitDT}' goal hold upkeep park --owner >&2; exit 0`) });
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' });
    const main0 = tipOf(F, F.old, 'main');
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    const r = F.runIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(`${r.out}\n${r.err}`, /goal is parked now, and the signature forced no hold: nothing landed/);
    assert.equal(tipOf(F, F.old, 'main'), main0, 'nothing landed');
    assert.deepEqual(mergeActs(F, id), []);
  } finally { F.done(); }
});

test('a signed --force on a ticket whose feature names no goal covers only the fleet park it was signed over', () => {
  const F = multiFixture('mq-goalless');
  const id = 'api-01-a';
  try {
    homeGates(F, { test: 'true' });
    F.okIn(F.old, ['feature', 'add', 'legacy', '--json', JSON.stringify({ title: 'legacy', goals: [], stories: [{ id: 'L-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    const { sha } = ready(F, id, F.old, 'main', { 'api/x.js': 'x\n' }, { feature: 'legacy', kind: 'build' });
    F.okIn(F.old, ['fleet', 'park', '--owner']);
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha, '--force'], SUP, FG);
    assert.match(queueActs(F, id)[0].what, /forcing park held as [0-9a-f]{12}$/);
    // lifted and parked again the same way: a new hold
    F.okIn(F.old, ['fleet', 'unpark', '--owner']);
    F.okIn(F.old, ['fleet', 'park', '--owner']);
    const main1 = tipOf(F, F.old, 'main');
    const r = F.runIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(`${r.out}\n${r.err}`, /its --force covers nothing now/);
    assert.equal(tipOf(F, F.old, 'main'), main1, 'nothing landed');
    assert.deepEqual(mergeActs(F, id), []);
  } finally { F.done(); }
});

test('a queued ticket waits for a dependency that is queued too, and lands after it', () => {
  const F = multiFixture('mq-deps');
  try {
    homeGates(F, { test: 'true' });
    const a = ready(F, 'api-01-a', F.old, 'main', { 'api/x.js': 'x\n' });
    const b = ready(F, 'api-02-b', F.old, 'main', { 'api/y.js': 'y\n' }, { depends_on: ['api-01-a'] });
    // the dependent signed first, so the runner comes to it first
    F.okIn(F.old, ['merge', 'api-02-b', '--queue', '--sha', b.sha], SUP, FG);
    F.okIn(F.old, ['merge', 'api-01-a', '--queue', '--sha', a.sha], SUP, FG);
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.ok(run.indexOf('merged ticket/api-01-a') >= 0 && run.indexOf('merged ticket/api-01-a') < run.indexOf('merged ticket/api-02-b'), run);
    assert.ok(!queueActs(F, 'api-02-b').some((x) => x.what.startsWith('voided ')), 'the dependent was never refused and voided');
    assert.equal(toSupervisor(F).filter((m) => m.kind === 'blocked').length, 0);
  } finally { F.done(); }
});

test('a runner that dies on every start is started three times, then left stopped: the supervisor is told once and the move is owed; drop still works without the checkout', async () => {
  const F = multiFixture('mq-dies');
  const id = 'console-01-a';
  try {
    const { sha } = ready(F, id, F.console, 'trunk', { 'src/main.js': 'changed\n' });
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, FG);
    // the console checkout goes: the runner dies opening it
    fs.renameSync(F.console, `${F.console}-gone`);
    const log = path.join(F.old, 'docs/devteam/run/merge-queue/console.log');
    const deaths = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('devteam: ') && !l.startsWith('devteam: warning:')).length; } catch { return 0; } };
    const env = { DEVTEAM_TEST: '1', DEVTEAM_TEST_MERGE_QUEUE_POLL_MS: '100' };
    for (let k = 1; k <= 3; k++) {
      F.runIn(F.old, ['wait', '--minutes', '0.05'], SUP, env);
      for (let i = 0; i < 300 && deaths() < k; i++) await new Promise((r) => setTimeout(r, 100));
      assert.equal(deaths(), k, `start ${k} died (${fs.existsSync(log) ? fs.readFileSync(log, 'utf8').slice(-400) : 'no log'})`);
      for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 100)); let l = null; try { l = JSON.parse(fs.readFileSync(lockFile(F, 'console'), 'utf8')); } catch {} let up = false; try { if (l) { process.kill(l.pid, 0); up = true; } } catch {} if (!up) break; }
    }
    F.runIn(F.old, ['wait', '--minutes', '0.05'], SUP, env);
    F.runIn(F.old, ['wait', '--minutes', '0.05'], SUP, env);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(deaths(), 3, 'not started a fourth time');
    const told = toSupervisor(F).filter((m) => m.kind === 'blocked' && /ended 3 times in a row without finishing/.test(m.text));
    assert.equal(told.length, 1, 'told once');
    const move = json(F.okIn(F.old, ['moves', '--json'])).moves.find((m) => m.subject === `ticket:${id}`);
    assert.equal(move?.move, 'merge-queue-unserved', JSON.stringify(move));
    assert.equal(move.quiet, null);
    // the supervisor can still take it back on this machine
    assert.match(F.okIn(F.old, ['merge-queue', 'drop', id], SUP, FG), new RegExp(`took ${id} out of the merge queue`));
  } finally { try { fs.renameSync(`${F.console}-gone`, F.console); } catch {} F.done(); }
});

test('forge github: a merge that reports a real failure beside checks still running is refused at once, not at the wait bound', () => {
  const F = multiFixture('mq-github-mixed');
  const id = 'console-01-a';
  try {
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links, console: { ...links.console, forge: 'github', gates: { test: 'true' } } } });
    const r0 = ready(F, id, F.console, 'trunk', { 'src/main.js': 'changed\n' });
    // a real failure: verification.md gone at the head that is signed
    F.g(['rm', '-q', `docs/devteam/project/tickets/${id}/verification.md`], r0.w);
    F.g(['commit', '-qm', 'drop verification'], r0.w); F.g(['push', '-q', 'origin', `ticket/${id}`], r0.w);
    const sha = F.g(['rev-parse', 'HEAD'], r0.w);
    // pr view: green for the signature and the runner's look, the checks running again for merge's own read
    const bin = path.join(F.base, 'bin-gh');
    const count = path.join(F.base, 'views');
    const pr = (done) => JSON.stringify({ number: 7, headRefOid: sha, title: `${id}: work`, body: '## One-way doors\n\nNone.\n', isDraft: false, state: 'OPEN', mergeStateStatus: 'CLEAN', url: 'https://example.test/pr/7', statusCheckRollup: [{ __typename: 'CheckRun', name: 'ci', status: done ? 'COMPLETED' : 'IN_PROGRESS', conclusion: done ? 'SUCCESS' : '' }] });
    write(path.join(F.base, 'green.json'), pr(true));
    write(path.join(F.base, 'pending.json'), pr(false));
    write(path.join(bin, 'gh'), `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then echo x >> "${count}"; n=$(wc -l < "${count}"); if [ "$n" -le 2 ]; then exec cat "${F.base}/green.json"; fi; exec cat "${F.base}/pending.json"; fi\n[ "$1 $2" = "pr merge" ] && exit 0\nexit 1\n`);
    fs.chmodSync(path.join(bin, 'gh'), 0o755);
    const env = { ...FG, PATH: `${bin}${path.delimiter}${process.env.PATH}`, DEVTEAM_TEST_MERGE_QUEUE_WAIT_MS: '120000' };
    F.okIn(F.old, ['merge', id, '--queue', '--sha', sha], SUP, env);
    const t0 = Date.now();
    const run = F.okIn(F.old, ['merge-queue', 'run', 'console'], SUP, env);
    assert.ok(Date.now() - t0 < 60000, 'refused at once');
    assert.match(run, /did not land and left the queue: /);
    assert.equal(toSupervisor(F).filter((m) => m.kind === 'blocked').length, 1);
    assert.deepEqual(mergeActs(F, id), []);
  } finally { F.done(); }
});
