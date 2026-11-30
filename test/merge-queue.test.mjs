// The merge queue (merge <ticket> --queue): the supervisor signs one exact head, and the kit's runner
// (merge-queue run <repo>) waits for the forge's checks, lands it with merge itself at that head,
// takes it again when main moved under it, and messages the supervisor and the worker how it went. A
// head that moved after the signature voids it. Each test is a fixture with bare origins, forge git
// unless it says github (a gh first on PATH). The runner is run in the foreground here
// (DEVTEAM_TEST_MERGE_QUEUE_NO_START), except in the test of the runner merge --queue starts itself.
// Run with TMUX unset: no fixture here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
function ready(F, id, co, branch, files) {
  F.ticket(id, { touches: Object.keys(files).map((f) => `${f.split('/')[0]}/**`) });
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
    const run = F.okIn(F.old, ['merge-queue', 'run', 'home'], SUP, FG);
    assert.match(run, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)}`));
    assert.deepEqual(parentsOf(F, F.old, tipOf(F, F.old, 'main')), [main0, sha], 'one merge of the signed head onto main');
    assert.equal(mergeActs(F, id).length, 1);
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
    assert.match(run, new RegExp(`ticket/${id} at ${sha.slice(0, 12)} did not land and left the queue: gate test failed at ${sha.slice(0, 12)}`));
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
