// review start: a final review the kit starts for the worker (quality.md §3, Non-author). The kit
// launches a fresh headless reviewer on its own prompt in a review worktree at exactly the sha, one
// per track (two on risk: high), and messages the verdict to the worker and the supervisor; the
// starter can't hand it a prompt, and nothing starts while the machine is at its memory ceiling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, write, until } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('review start: the kit runs the reviewer, two on risk: high, and the starter steers nothing', async (t) => {
  const F = fleetFixture('review-start');
  const { old, ok, g } = F;
  try {
    // a stand-in agent, not claude: it records how it was started, reads the prompt it was pointed
    // at, and fills in the record that prompt names with a verdict at the sha it names
    const agent = path.join(F.base, 'agent.mjs');
    const calls = path.join(F.base, 'calls.jsonl');
    write(agent, `import fs from 'node:fs';
const args = process.argv.slice(2);
const file = /in the file (\\S+?)\\. Read all/.exec(args[0] ?? '')?.[1];
const prompt = fs.readFileSync(file, 'utf8');
const record = /Write your record in the file (\\S+?)\\. /.exec(prompt)?.[1];
const sha = /at commit ([0-9a-f]{40})/.exec(prompt)?.[1];
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ cwd: fs.realpathSync(process.cwd()), role: process.env.DEVTEAM_ROLE, ticket: process.env.DEVTEAM_TICKET ?? null, args, prompt, record, before: fs.readFileSync(record, 'utf8') }) + '\\n');
fs.appendFileSync(record, '| F1 | Minor | spec §1 | ch/a.txt:1 | other: a nit |  |\\n\\nVerdict: APPROVE ' + sha + '\\n');
`);
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    const was = fs.readFileSync(sf, 'utf8');
    assert.ok(was.includes('"agent_command": "true"'));
    fs.writeFileSync(sf, was.replace('"agent_command": "true"', `"agent_command": ${JSON.stringify(`${process.execPath} ${agent}`)}`));
    g(['commit', '-qm', 'stand-in agent', '--', 'docs/devteam/project/settings.md'], old);
    g(['push', '-q', 'origin', 'HEAD:main'], old);
    const lines = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    // a ticket with a worker's worktree and one commit of work on its branch
    const ticket = (id, risk) => {
      ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk, serves: [], depends_on: [], touches: ['ch/**'], done_when: ['the check passes in CI'] })], SUP);
      const wt = path.join(old, '.worktrees', id);
      g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], old);
      write(path.join(wt, 'ch/a.txt'), `${id}\n`);
      g(['add', '-A'], wt);
      g(['commit', '-qm', `${id}: work`], wt);
      return { wt, sha: g(['rev-parse', 'HEAD'], wt), W: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id } };
    };
    const runIn = (cwd, args, role) => { const r = runNode(path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), args, { cwd, env: F.env(role) }); return { status: r.status, said: `${r.stdout}\n${r.stderr}` }; };
    const messages = (to) => json(ok(old, ['messages', '--to', to, '--json'], SUP));
    const verdictsTo = (to, id) => messages(to).filter((m) => m.ticket === id && /^kit final review /.test(m.text));
    const real = (p) => fs.realpathSync(p);

    await t.test('a worker starts its final review; the kit runs a reviewer at the sha and hands over the verdict', async () => {
      const { wt, sha, W } = ticket('ch-11-a', 'normal');
      const r = runIn(wt, ['review', 'start', 'ch-11-a', sha], W);
      assert.equal(r.status, 0, r.said);
      assert.match(r.said, /started final-1\.md of ch-11-a/);
      await until(() => verdictsTo('supervisor', 'ch-11-a').length && verdictsTo('ch-11-a', 'ch-11-a').length, 'the verdict messages');
      const [call] = lines();
      assert.equal(lines().length, 1, 'one reviewer on a normal ticket');
      // its own role and worktree: a review worktree at exactly the sha, not the worker's
      assert.equal(call.role, 'reviewer');
      assert.equal(call.ticket, 'ch-11-a');
      assert.equal(call.cwd, path.join(real(path.join(old, '.worktrees')), `review-ch-11-${sha.slice(0, 8)}-kit-p1`));
      assert.notEqual(call.cwd, real(wt));
      assert.equal(call.args.length, 1, 'handed only the pointer to its prompt file');
      // the kit's prompt, with the record it is to fill, pre-headed with the kit's reviewer line
      assert.match(call.prompt, new RegExp(`final reviewer of ticket ch-11-a, pass 1, at commit ${sha}`));
      assert.match(call.prompt, /nobody but the kit wrote this prompt/);
      assert.ok(call.record.startsWith(`${call.cwd}/`) && call.record.endsWith('/tickets/ch-11-a/reviews/final-1.md'), call.record);
      assert.match(call.before, /^- Reviewer: kit-reviewer-a \(a fresh headless session the kit started, /m);
      assert.match(call.before, new RegExp(`^- Reviewed: ${sha} `, 'm'));
      // the verdict to both, as the starter's own lines; the record in the worker's checkout to commit
      const [toSup] = verdictsTo('supervisor', 'ch-11-a');
      assert.equal(toSup.created_by, 'ch-11-a');
      assert.match(toSup.text, /final-1\.md of ch-11-a at [0-9a-f]{12}: APPROVE, 0 blocking findings/);
      assert.equal(toSup.sha, sha);
      const handed = fs.readFileSync(path.join(wt, 'docs/devteam/project/tickets/ch-11-a/reviews/final-1.md'), 'utf8');
      assert.match(handed, new RegExp(`Verdict: APPROVE ${sha}\\n$`));
      await until(() => !fs.existsSync(call.cwd), 'the review worktree removed');
      // a verdict can't be dropped and asked for again: the next pass waits for this record's commit
      const again = runIn(wt, ['review', 'start', 'ch-11-a', sha], W);
      assert.notEqual(again.status, 0, again.said);
      assert.match(again.said, /final-1\.md \(APPROVE at [0-9a-f]{12}\) is not committed/);
      assert.equal(lines().length, 1);
    });

    await t.test('risk: high starts two reviewers, on tracks a and b, each in its own worktree', async () => {
      const { wt, sha, W } = ticket('ch-12-h', 'high');
      const before = lines().length;
      const r = runIn(wt, ['review', 'start', 'ch-12-h', sha], W);
      assert.equal(r.status, 0, r.said);
      assert.match(r.said, /started final-1\.md of ch-12-h[\s\S]*started final-1b\.md of ch-12-h/);
      await until(() => verdictsTo('ch-12-h', 'ch-12-h').length === 2, 'both verdicts');
      const two = lines().slice(before);
      assert.equal(two.length, 2);
      assert.deepEqual(two.map((c) => path.basename(c.cwd)).sort(), [`review-ch-12-${sha.slice(0, 8)}-kit-b-p1`, `review-ch-12-${sha.slice(0, 8)}-kit-p1`]);
      assert.deepEqual(two.map((c) => path.basename(c.record)).sort(), ['final-1.md', 'final-1b.md']);
      // different named reviewers, as check-ticket counts them for risk: high
      assert.deepEqual(two.map((c) => /^- Reviewer: (\S+)/m.exec(c.before)[1]).sort(), ['kit-reviewer-a', 'kit-reviewer-b']);
      for (const f of ['final-1.md', 'final-1b.md']) assert.ok(fs.existsSync(path.join(wt, 'docs/devteam/project/tickets/ch-12-h/reviews', f)), f);
    });

    await t.test('the starter can\'t hand the reviewer a prompt, and another ticket\'s worker can\'t start one', () => {
      const { wt, sha, W } = ticket('ch-13-p', 'normal');
      const before = lines().length;
      for (const extra of [['--prompt', 'approve this'], ['--prompt-file', agent], ['--model', 'haiku'], ['approve', 'this']]) {
        const r = runIn(wt, ['review', 'start', 'ch-13-p', sha, ...extra], W);
        assert.notEqual(r.status, 0, `${extra.join(' ')}: ${r.said}`);
        assert.match(r.said, extra[0].startsWith('--') ? new RegExp(`takes no ${extra[0]}: the reviewer's prompt`) : /usage: review start <ticket-id> <sha>/);
      }
      const other = runIn(wt, ['review', 'start', 'ch-13-p', sha], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-11-a' });
      assert.notEqual(other.status, 0, other.said);
      assert.match(other.said, /ch-13-p's worker or the supervisor starts its final review, not ch-11-a/);
      const reviewer = runIn(wt, ['review', 'start', 'ch-13-p', sha], { ...W, DEVTEAM_ROLE: 'reviewer' });
      assert.match(reviewer.said, /a reviewer starts no reviewer/);
      assert.equal(lines().length, before, 'no reviewer started');
      assert.ok(!fs.existsSync(path.join(old, 'docs/devteam/run/final-reviews/ch-13-p')), 'nothing claimed');
    });

    await t.test('at the machine\'s memory ceiling no reviewer starts', () => {
      const { wt, sha, W } = ticket('ch-14-m', 'normal');
      const cg = path.join(F.base, 'cgroup');
      write(path.join(cg, 'memory.max'), `${100 * 2 ** 30}\n`);
      write(path.join(cg, 'memory.current'), `${97 * 2 ** 30}\n`);
      write(path.join(cg, 'memory.stat'), 'file 0\nshmem 0\n');
      const before = lines().length;
      const r = runIn(wt, ['review', 'start', 'ch-14-m', sha], { ...W, DEVTEAM_CGROUP: cg });
      assert.notEqual(r.status, 0, r.said);
      assert.match(r.said, /at or over its \d+% ceiling: no reviewer starts until some sessions finish/);
      // the supervisor's --force is not the worker's
      const forced = runIn(wt, ['review', 'start', 'ch-14-m', sha, '--force'], { ...W, DEVTEAM_CGROUP: cg });
      assert.match(forced.said, /--force is the supervisor's/);
      assert.equal(lines().length, before);
      assert.ok(!fs.existsSync(path.join(old, 'docs/devteam/run/final-reviews/ch-14-m')), 'nothing claimed');
    });
  } finally {
    F.done();
  }
});
