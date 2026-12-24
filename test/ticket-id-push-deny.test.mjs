// A ticket id (ticket/<id>) or plan feature (plan/<feature>) that the session's own deny rules
// (worker_denied_commands, deniedFor) would stop it pushing is refused where it is made: under an
// owner's git push*main* (the default until it named main only as a whole ref), an id with "main" in
// it (domain, maintain) could never be pushed by its worker. One already on main only warns. Each check cuts the helpers out of devteam.mjs, or drives
// the real CLI in a fixture project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, monoFixture, multiFixture } from './lib/kit.mjs';
import { setup, wchore } from './lib/kit-1202-recurring-chores.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const D = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
// an owner's broad rule: git push*main* refuses any push whose words hold "main"
const DEFAULTS = ['gh pr merge*', 'gh api*', 'git push*main*', 'git push*--force*', 'git push*-f *', 'git push*+*'];
const LEGACY = DEFAULTS;
// the kit's default: main only as a whole ref
const SHIPPED = ['gh pr merge*', 'gh api*', 'git push* main*', "git push*'main*", 'git push*"main*', 'git push*:main*', 'git push*{main*', 'git push*,main*', 'git push*(main*', 'git push*=main*', 'git push*\\main*', 'git push*;main*', 'git push*|main*', 'git push*&main*', 'git push*}main*', 'git push*`main*', 'git push*)main*', 'git push*/main', 'git push*/main *', "git push*/main'*", 'git push*/main"*', 'git push*/main;*', 'git push*/main>*', 'git push*/main<*', 'git push*/main}*', 'git push*/main,*', 'git push*/main|*', 'git push*/main&*', 'git push*/main)*', 'git push*/main\\*', 'git push*/main`*', 'git push*/main$*', 'git push*/main{*', 'git push*heads/main*', 'git push*--force*', 'git push*-f *', 'git push*+*'];

// deniedFor through pushDeniedWords, as the kit has them, run with nothing else
const helpers = () => {
  const i = D.indexOf('\nfunction deniedFor(');
  const end = '\nconst ticketMainBranch = ';
  assert.ok(i > 0 && D.indexOf(end, i) > i, 'devteam.mjs has deniedFor and the push-deny helpers after it');
  return vm.runInNewContext(`${D.slice(i, D.indexOf(end, i))}\n;({ denyGlob, pushDeniedBy, pushDeniedWords, planPushDeniedFails, recurringIdRefused })`, {});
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
    F.lines(F.STD, { worker_denied_commands: LEGACY });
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
    F.edit((j) => { j.worker_denied_commands = LEGACY; });
    F.g(['commit', '-qam', 'the owner\'s broad push rule'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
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
    F.lines(F.STD, { worker_denied_commands: LEGACY });
    const live = path.join(F.old, 'docs/devteam/run/log');
    fs.mkdirSync(live, { recursive: true });
    const id = 'ops-135-rspec-vs-main-right-run';
    fs.appendFileSync(path.join(live, 'supervisor-2026-12.jsonl'), `${JSON.stringify({ v: 1, id, type: 'ticket', op: 'new', at: new Date(Date.now() - 60000).toISOString(), by: 'supervisor', ...JSON.parse(body(id)) })}\n`);
    const r = F.run(F.old, ['validate']);
    assert.equal(r.status, 0, `validate passes: ${r.err || r.out}`);
    assert.match(`${r.out}\n${r.err}`, new RegExp(`${id}: ticket/${id} would be refused by the worker deny rule \`git push\\*main\\*\`: name it without \`main\`; its worker can't push its own branch, so the supervisor supersedes it with a renamed ticket, or pushes ticket/${id} for it`));
  } finally { F.done(); }
});

test('a plan\'s merge: its new denied ids fail; one on main, one it supersedes, and a clean one do not', () => {
  const { planPushDeniedFails } = helpers();
  const s = { worker_denied_commands: DEFAULTS };
  const L = (o) => JSON.stringify({ v: 1, type: 'ticket', by: 'plan-f', ...o });
  const mb = (o) => (o.component === 'console' ? 'trunk' : 'main');
  const text = [
    L({ id: 'ops-10-domain-model', op: 'new', component: 'ops' }),
    L({ id: 'ops-11-maintain-x', op: 'new', component: 'ops' }),
    L({ id: 'ops-12-dmodel', op: 'new', component: 'ops' }),
    L({ id: 'ops-11-maintain-x', op: 'set', superseded_by: 'ops-12-dmodel' }),
    L({ id: 'ops-09-main-old', op: 'new', component: 'ops' }),
    L({ id: 'console-13-trunk-x', op: 'new', component: 'console' }),
    L({ id: 'ops-14-trunk-x', op: 'new', component: 'ops' }),
    'not json',
  ].join('\n');
  const fails = planPushDeniedFails(text, new Map([['ops-09-main-old', {}]]), s, 'plan/f', mb);
  assert.equal(fails.length, 2, fails.join('\n'));
  assert.match(fails[0], /^ticket\/ops-10-domain-model would be refused by the worker deny rule `git push\*main\*`: name it without `main`; rename it on plan\/f/);
  assert.match(fails[1], /^ticket\/console-13-trunk-x would be refused by the worker deny rule `git push\*trunk\*`/);
  assert.equal(planPushDeniedFails(L({ id: 'ops-10-domain-model', op: 'new', component: 'ops' }), new Map(), { worker_denied_commands: ['gh api*'] }, 'plan/f', mb).length, 0, 'the owner\'s rules decide');
});

test('a recurring worker chore named with a deny word: refused in words naming the rule and the owner\'s rename', () => {
  const { recurringIdRefused } = helpers();
  const s = { worker_denied_commands: DEFAULTS };
  assert.equal(recurringIdRefused('ops', 'ci-main', s, 'main'), 'ticket/ops-NN-recurring-ci-main would be refused by the worker deny rule `git push*main*`: name it without `main`; its chore tickets are named for the job, so the owner renames the job ci-main (recurring-edit)');
  assert.match(recurringIdRefused('console', 'trunk-sync', s, 'trunk'), /`git push\*trunk\*`/);
  assert.equal(recurringIdRefused('ops', 'bump-pins', s, 'main'), null);
  assert.equal(recurringIdRefused('ops', 'ci-main', { worker_denied_commands: ['gh api*'] }, 'main'), null);
});

test('recurring start of such a job dies with that one message, validate warns up front, and a clean job starts', () => {
  const T = setup('push-deny', { 'deps-maintenance': wchore({ every: '1d' }), pins: wchore({ every: '1d' }) });
  T.edit((j) => { j.worker_denied_commands = LEGACY; });
  T.g(['commit', '-qam', 'the owner\'s broad push rule']);
  T.g(['push', '-q', 'origin', 'main']);
  const r = T.dt(['recurring', 'start', 'deps-maintenance']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /^devteam: ticket\/ops-NN-recurring-deps-maintenance would be refused by the worker deny rule `git push\*main\*`: name it without `main`; its chore tickets are named for the job, so the owner renames the job deps-maintenance \(recurring-edit\)$/m);
  assert.equal(T.ticketsOf('deps-maintenance').length, 0, 'no ticket written');
  const v = T.dt(['validate']);
  assert.match(v.text, /recurring deps-maintenance: ticket\/ops-NN-recurring-deps-maintenance would be refused/);
  assert.doesNotMatch(v.text, /recurring pins:/);
  T.ok(['recurring', 'start', 'pins']);
  assert.equal(T.ticketsOf('pins').length, 1);
});

test('validate --plan: a plan\'s new ticket with a deny word is an error; superseded by a rename, it passes; plain validate only warns', () => {
  const F = monoFixture('push-deny-plan');
  try {
    F.lines(F.STD, { worker_denied_commands: LEGACY });
    const plan = path.join(F.old, 'docs/devteam/project/log/plan-chores.jsonl');
    fs.mkdirSync(path.dirname(plan), { recursive: true });
    const at = (ago) => new Date(Date.now() - ago).toISOString();
    const line = (o) => fs.appendFileSync(plan, `${JSON.stringify({ v: 1, by: 'plan-chores', ...o })}\n`);
    const bad = 'ops-135-rspec-vs-main-right-run';
    line({ id: bad, type: 'ticket', op: 'new', at: at(90000), ...JSON.parse(body(bad)) });
    const r = F.run(F.old, ['validate', '--plan', 'chores']);
    assert.notEqual(r.status, 0, 'validate --plan refuses it');
    assert.match(`${r.out}\n${r.err}`, new RegExp(`${bad}: ticket/${bad} would be refused by the worker deny rule \`git push\\*main\\*\`: name it without \`main\``));
    const plain = F.run(F.old, ['validate']);
    assert.equal(plain.status, 0, `plain validate only warns: ${plain.err || plain.out}`);
    assert.match(`${plain.out}\n${plain.err}`, /its worker can't push its own branch/);
    line({ id: 'ops-136-rspec-vs-trunk-run', type: 'ticket', op: 'new', at: at(60000), ...JSON.parse(body('ops-136-rspec-vs-trunk-run')) });
    line({ id: bad, type: 'ticket', op: 'set', at: at(30000), superseded_by: 'ops-136-rspec-vs-trunk-run' });
    const ok = F.run(F.old, ['validate', '--plan', 'chores']);
    assert.equal(ok.status, 0, `renamed and superseded, it passes: ${ok.err || ok.out}`);
    assert.doesNotMatch(`${ok.out}\n${ok.err}`, /would be refused by the worker deny rule/);
  } finally { F.done(); }
});

test('a planner\'s first start is refused and a worker start warns, in makeSession', () => {
  // both need tmux and a launch; the lines themselves are pinned here, the helpers they call are driven above
  assert.match(D, /const w = pushDeniedWords\(s, mb, branch\);\n\s+if \(w && role === 'planner' && !ran\) die\(/);
  assert.match(D, /fails\.push\(\.\.\.planPushDeniedFails\(text, onMain, loadSettings\(\), branch\)\)/);
});

test('the default names main only as a whole ref: every push to main is refused, a branch that holds the word pushes', () => {
  const { denyGlob, pushDeniedBy } = helpers();
  const shipped = /worker_denied_commands: (\[[^\]]*\])/.exec(D);
  assert.ok(shipped, 'the default is in the kit');
  assert.deepEqual(new Function(`return ${shipped[1]};`)(), SHIPPED, 'the shipped default is the one tested here');
  const src = /\nfunction deniedFor\(rules, mb\) \{[\s\S]*?\n\}\n/.exec(D);
  const deniedFor = new Function(`${src[0]}; return deniedFor;`)();
  const refused = (cmd, mb = 'main') => deniedFor(SHIPPED, mb).some((r) => denyGlob(r, cmd));
  for (const cmd of ['git push origin main', 'git push -u origin main', 'git push origin HEAD:main', 'git push origin HEAD:refs/heads/main', 'git push origin refs/heads/main', 'git push origin main:main',
    'git push origin +main', 'git push origin main ticket/api-01-x', 'git push origin ticket/api-01-x main', "git push origin 'main'", 'git push origin "main"', 'git push --force origin ticket/api-01-x', 'git push origin HEAD:main --no-verify']) {
    assert.ok(refused(cmd), `refused: ${cmd}`);
  }
  for (const cmd of ['git push -u origin ticket/client-140-remaining', 'git push origin ticket/api-03-domain-model', 'git push -u origin plan/maintenance', 'git push origin ticket/ops-135-rspec-vs-main-right-run', 'git push origin ticket/api-09-x-main']) {
    assert.ok(!refused(cmd), `pushes: ${cmd}`);
  }
  assert.ok(refused('git push origin trunk', 'trunk') && refused('git push origin HEAD:trunk', 'trunk') && refused('git push origin main', 'trunk'), "a repo on trunk: its main branch and main both refused");
  assert.ok(!refused('git push -u origin ticket/console-05-trunk-tidy', 'trunk'), 'a branch that holds trunk pushes in a repo on trunk');
  assert.equal(pushDeniedBy(SHIPPED, 'main', 'ticket/client-140-remaining'), null, 'cocoon\'s client-140 pushes under the default');
  assert.equal(pushDeniedBy(SHIPPED, 'main', 'plan/main'), 'git push*/main', 'a planner feature named main is still refused where it is made');
});

test('the default refuses main however the shell spells it: quoted refspecs, tab, newline, CR, glued punctuation; on trunk too', () => {
  const { denyGlob, pushDeniedBy } = helpers();
  const src = /\nfunction deniedFor\(rules, mb\) \{[\s\S]*?\n\}\n/.exec(D);
  const deniedFor = new Function(`${src[0]}; return deniedFor;`)();
  const refused = (cmd, mb = 'main') => deniedFor(SHIPPED, mb).some((r) => denyGlob(r, cmd));
  const spellings = (m) => [
    `git push origin "HEAD:${m}"`, `git push origin 'HEAD:${m}'`, `git push origin "refs/heads/${m}"`, `git push origin 'HEAD:refs/heads/${m}'`,
    `git push origin\t${m}`, `git push origin HEAD:${m}\t-q`, `git push origin \\\n${m}`, `git push origin HEAD:${m}\n`, `git push origin ${m}\r`,
    `git push origin ${m}""`, `git push origin ''${m}`, `git push origin {${m},}`, `git push origin ${m}>/dev/null`, `git push origin HEAD:${m};`,
    `git push origin HEAD:${m}&&echo ok`, `git push origin refs/heads/${m}:refs/heads/${m}`, `git push origin refs/heads/${m}>/dev/null`, `git push origin \\${m}`,
    `git push origin "refs/heads/${m}"\t-q`, `git push origin refs/heads/${m}\n`, `git push origin refs/heads/${m};`,
    `git push origin \${X}${m}`, `git push origin \`true\`${m}`, `git push origin $(true)${m}`,
    `git push origin HEAD:refs/heads/${m}$X`, `git push origin HEAD:refs/heads/${m}\${X}`, `git push origin refs/heads/${m}$(true)`, `git push origin refs/heads/${m}{,}`,
    `git push origin HEAD:${m}$X`, `git push origin HEAD:${m}{,}`, `git push origin ${m}$X`, `git push origin ${m}{,}`,
    `git push origin 'refs/heads/${m}*'`, `git push origin refs/heads/${m}*`, `git push origin "refs/heads/${m}*"`, `git push origin 'refs/heads/${m}*:refs/heads/${m}*'`,
  ];
  for (const cmd of spellings('main')) assert.ok(refused(cmd), `refused: ${JSON.stringify(cmd)}`);
  for (const cmd of spellings('trunk')) assert.ok(refused(cmd, 'trunk'), `refused on trunk: ${JSON.stringify(cmd)}`);
  for (const cmd of spellings('main')) assert.ok(refused(cmd, 'trunk'), `main still refused on trunk: ${JSON.stringify(cmd)}`);
  for (const b of ['ticket/client-140-remaining', 'ticket/api-03-domain-model', 'ticket/api-05-maintain-db', 'plan/maintenance', 'ticket/api-09-x-main', 'ticket/ops-135-rspec-vs-main-right-run']) {
    for (const cmd of [`git push -u origin ${b}`, `git push origin ${b}`, `git push origin HEAD:${b}`, `git push origin "${b}"`, `git push -u origin\t${b}`]) assert.ok(!refused(cmd), `pushes: ${JSON.stringify(cmd)}`);
    assert.equal(pushDeniedBy(SHIPPED, 'main', b), null, `${b} is a name the kit takes`);
  }
  assert.ok(!refused('git push -u origin ticket/console-05-trunk-tidy', 'trunk') && !refused('git push origin plan/trunkline', 'trunk'), 'a branch that holds trunk pushes in a repo on trunk');
  // fail closed: a ref that only starts with the word after a character no ticket or plan branch holds is refused too
  assert.ok(refused('git push origin HEAD:maintenance') && refused('git push origin maintenance'), 'a bare or :-prefixed maintenance is refused (workers push ticket/ and plan/ branches)');
});

test('under the default, ticket add and feature add take ids that hold main; a feature named main is refused', () => {
  const F = monoFixture('push-deny-default');
  try {
    F.lines(F.STD);
    F.ok(F.old, ['ticket', 'add', 'api-140-remaining', '--json', body('api-140-remaining')], SUP);
    F.ok(F.old, ['ticket', 'add', 'api-03-domain-model', '--json', body('api-03-domain-model')], SUP);
    F.ok(F.old, ['feature', 'add', 'maintenance', '--json', JSON.stringify({ title: 'Maintenance', goals: [], stories: [] })], SUP);
    const f = F.run(F.old, ['feature', 'add', 'main', '--json', JSON.stringify({ title: 'Main', goals: [], stories: [] })], SUP);
    assert.notEqual(f.status, 0, 'plan/main is a push its planner could not make');
    assert.match(f.err, /plan\/main would be refused by the worker deny rule `git push\*\/main`/);
  } finally { F.done(); }
});
