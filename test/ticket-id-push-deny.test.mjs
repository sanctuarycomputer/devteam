// A ticket id (ticket/<id>) or plan feature (plan/<feature>) that the session's own deny rules
// (worker_denied_commands, deniedFor) would stop it pushing is refused where it is made: under the
// default git push*main*, an id with "main" in it (domain, maintain) could never be pushed by its
// worker. One already on main only warns. Each check cuts the helpers out of devteam.mjs, or drives
// the real CLI in a fixture project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, monoFixture, multiFixture } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const D = fs.readFileSync(path.join(kit, 'scripts/devteam.mjs'), 'utf8');
const DEFAULTS = ['gh pr merge*', 'gh api*', 'git push*main*', 'git push*--force*', 'git push*-f *', 'git push*+*'];

// deniedFor through pushDeniedWords, as the kit has them, run with nothing else
const helpers = () => {
  const i = D.indexOf('\nfunction deniedFor(');
  const end = '\nconst ticketMainBranch = ';
  assert.ok(i > 0 && D.indexOf(end, i) > i, 'devteam.mjs has deniedFor and the push-deny helpers after it');
  return vm.runInNewContext(`${D.slice(i, D.indexOf(end, i))}\n;({ denyGlob, pushDeniedBy, pushDeniedWords })`, {});
};

test('the glob is Claude Code\'s: * any run, the rest literal, the whole command', () => {
  const { denyGlob } = helpers();
  assert.ok(denyGlob('git push*main*', 'git push -u origin ticket/ops-135-rspec-vs-main-right-run'));
  assert.ok(denyGlob('git push*main*', 'git push origin main'));
  assert.ok(!denyGlob('git push*main*', 'git push -u origin ticket/ops-01-clean'));
  assert.ok(!denyGlob('git push*.x*', 'git push origin ticket/a-01-bxc'), 'a dot is a dot, not any character');
  assert.ok(!denyGlob('push*', 'git push origin x'), 'the whole command, from its start');
});

test('the helper: main and domain refused under the default, a clean id passes, a trunk repo refuses trunk', () => {
  const { pushDeniedBy, pushDeniedWords } = helpers();
  const s = { worker_denied_commands: DEFAULTS };
  assert.equal(pushDeniedBy(DEFAULTS, 'main', 'ticket/ops-135-rspec-vs-main-right-run'), 'git push*main*');
  assert.equal(pushDeniedBy(DEFAULTS, 'main', 'ticket/api-03-domain-model'), 'git push*main*');
  assert.equal(pushDeniedBy(DEFAULTS, 'main', 'plan/maintenance'), 'git push*main*');
  assert.equal(pushDeniedBy(DEFAULTS, 'main', 'ticket/api-04-clean-up'), null);
  assert.equal(pushDeniedBy(DEFAULTS, 'trunk', 'ticket/console-05-trunk-tidy'), 'git push*trunk*');
  assert.equal(pushDeniedBy(DEFAULTS, 'main', 'ticket/console-05-trunk-tidy'), null, 'trunk is only refused in a repo on trunk');
  assert.equal(pushDeniedWords(s, 'main', 'ticket/ops-135-rspec-vs-main-right-run'), 'ticket/ops-135-rspec-vs-main-right-run would be refused by the worker deny rule `git push*main*`: name it without `main`');
  assert.equal(pushDeniedWords(s, 'main', 'ticket/api-04-clean-up'), null);
  assert.equal(pushDeniedWords({ worker_denied_commands: ['gh api*'] }, 'main', 'ticket/api-03-domain-model'), null, 'the owner\'s rules decide, not a word list');
});

const body = (id, o = {}) => JSON.stringify({ title: id, feature: 'chores', component: id.split('-')[0], kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id.split('-')[0]}/**`], done_when: ['its test passes in CI'], notes: 'n', ...o });

test('ticket add refuses an id with main or domain in it and takes a clean one', () => {
  const F = monoFixture('push-deny-add');
  try {
    F.lines(F.STD);
    for (const id of ['ops-135-rspec-vs-main-right-run', 'api-03-domain-model']) {
      const r = F.run(F.old, ['ticket', 'add', id, '--json', body(id)], SUP);
      assert.notEqual(r.status, 0, `${id} is refused`);
      assert.match(r.err, new RegExp(`ticket/${id} would be refused by the worker deny rule \`git push\\*main\\*\`: name it without \`main\``));
    }
    F.ok(F.old, ['ticket', 'add', 'api-04-clean-up', '--json', body('api-04-clean-up')], SUP);
    const f = F.run(F.old, ['feature', 'add', 'maintenance', '--json', JSON.stringify({ title: 'Maintenance', goals: [], stories: [] })], SUP);
    assert.notEqual(f.status, 0, 'a feature whose plan branch its planner could not push');
    assert.match(f.err, /plan\/maintenance would be refused by the worker deny rule `git push\*main\*`/);
  } finally { F.done(); }
});

test('a repo on trunk: a ticket in it with trunk in its id is refused; the same word in home (on main) is not', () => {
  const F = multiFixture('push-deny-trunk');
  try {
    const r = F.runIn(F.old, ['ticket', 'add', 'console-05-trunk-tidy', '--json', body('console-05-trunk-tidy', { touches: ['src/**'] })], SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /ticket\/console-05-trunk-tidy would be refused by the worker deny rule `git push\*trunk\*`: name it without `trunk`/);
    F.ticket('console-06-tidy');
    F.okIn(F.old, ['ticket', 'add', 'api-07-trunk-tidy', '--json', body('api-07-trunk-tidy')], SUP);
  } finally { F.done(); }
});

test('a ticket already on main with such an id: validate warns with the fix, and does not fail', () => {
  const F = monoFixture('push-deny-onmain');
  try {
    F.lines(F.STD);
    const live = path.join(F.old, 'docs/devteam/run/log');
    fs.mkdirSync(live, { recursive: true });
    const id = 'ops-135-rspec-vs-main-right-run';
    fs.appendFileSync(path.join(live, 'supervisor-2026-12.jsonl'), `${JSON.stringify({ v: 1, id, type: 'ticket', op: 'new', at: new Date(Date.now() - 60000).toISOString(), by: 'supervisor', ...JSON.parse(body(id)) })}\n`);
    const r = F.run(F.old, ['validate']);
    assert.equal(r.status, 0, `validate passes: ${r.err || r.out}`);
    assert.match(`${r.out}\n${r.err}`, new RegExp(`${id}: ticket/${id} would be refused by the worker deny rule \`git push\\*main\\*\`: name it without \`main\`; its worker can't push its own branch, so the supervisor supersedes it with a renamed ticket, or pushes ticket/${id} for it`));
  } finally { F.done(); }
});

test('the kit refuses or warns at every place a name is made or a session starts', () => {
  for (const at of [
    /if \(sub === 'add'\) \{ const w = pushDeniedWords\(/, // ticket add, feature add
    /fails\.push\(`\$\{w\}; rename it on \$\{branch\} and ask again`\)/, // a plan's merge
    /if \(w && role === 'planner' && !ran\) die\(/, // a planner's first start
  ]) assert.match(D, at);
});
