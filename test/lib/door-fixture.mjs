// Tickets with a one-way door, their plans and plan reviews, in a fixture project: for the tests of a
// door answer that took another branch than the recommendation (act --carries).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP } from './answer-words-fixture.mjs';
import { line, monoFixture, write } from './kit.mjs';

// the door's choices: the recommendation, a way of the owner's own that the question doesn't mark
// "approves" (OWN), and a plain No
export const OWN = 'Detect them yourself';
export const YN = JSON.stringify([{ label: 'Yes: only my marked sensors count' }, { label: OWN, approves: false }, { label: 'No' }]);
// the owner's real answer to q-20261206-205506955 (devteam-dev). They picked "No" beside it, which is
// never carried (authority A3, round 5): the fixture's owner picks OWN beside the same words
export const WORDS = "You should aim to detect this, and I'll tweak if necessary via a shift click of thread. Your goal is to be as intelligence and magically autonomous as possible from the jump";
// what the supervisor quotes: all of WORDS (never a part)
export const QUOTE = WORDS;
// a whole sentence of WORDS: a part, never carried
export const PART = "You should aim to detect this, and I'll tweak if necessary via a shift click of thread";
// distinct words for each door, so ask's re-ask check never takes one for another
export const ASKS = ['Should only you decide which sensors watch production, marking each one?', 'Do checkout alerts page the owner before the on-call engineer?', 'Is the billing database moved to the new region in one cutover?', 'Must exported invoices drop the legacy tax column for good?', 'Will archived workspaces be deleted after the retention window?', 'Can the mobile client stop reading the old session cookie?', 'Does the public API remove the deprecated v1 search endpoint?', 'Should customer uploads move to the cold storage bucket permanently?', 'Is the shared login domain retired once the new one is live?', 'Are nightly report emails stopped for accounts with no logins this year?', 'Does the webhook signer switch to the new key with no overlap?', 'Will guest checkout be removed from the storefront for good?', "Does the weekly report email go out on Mondays instead of Fridays?", "Are guest accounts removed after ninety days without a login?", "Does the search index drop results older than five years?", "Is the old webhook format turned off for every partner at once?", "Do refunds above the limit need a second approver from finance?", "Is the staging database wiped and rebuilt from production each night?", "Do shared links expire after thirty days by default?", "Is the legacy admin panel taken offline once the new one ships?"];

// a fixture project, with the hands each test below works with
export function doorFixture(name) {
  const F = monoFixture(name);
  const { old, g } = F;
  let n = 0;
  const ticket = (id, feature = 'chores', doors = ['which sensors watch production']) => {
    F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature, component: 'api', kind: feature === 'chores' ? 'chore' : 'build', size: 'S', risk: 'high', serves: feature === 'chores' ? [] : [`${feature.toUpperCase()}-S1`], depends_on: [], touches: [`api/${id}/**`], done_when: ['its suite passes in CI'], notes: 'n', one_way_doors: doors })], SUP);
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], old);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- detect the production sensors and let the owner tweak them\n\n## T1\n\n- a step\n');
    g(['add', '-A'], w);
    g(['commit', '-qm', `${id}: plan`], w);
    g(['push', '-q', 'origin', `ticket/${id}`], w);
    F.ok(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'spec ok'], SUP);
    return id;
  };
  const ask = (id) => firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', id, '--question', ASKS[n++], '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
  // the owner answers another way: their own way, with their words beside it
  const no = (q) => F.ok(old, ['answer', q, WORDS, '--choice', OWN]);
  // the plan (and its approving plan review) as committed on the ticket branch: a carries line each, or none
  const bind = (id, { tldr = 'detect the production sensors and let the owner tweak them', plan: pq, review: rq, goal, pick, notIn, planLines = [], reviewLines = [], file = 'plan-1.md', verdict = 'APPROVE' } = {}) => {
    const w = path.join(old, '.worktrees', id);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    const carry = (qq) => (qq ? `- One-way door ${qq[0]}: carries "${qq[1]}"\n` : '');
    const picked = pick ? `- One-way door ${pick[0]}: ${pick[1]}\n` : '';
    write(path.join(tdir, 'plan.md'), `# plan\n\n## TL;DR\n\n- ${tldr}\n\n## Doors\n\n${carry(pq)}${picked}${planLines.map((l) => `${l}\n`).join('')}\n## T1\n\n- a step\n`);
    g(['add', '-A'], w);
    g(['commit', '-q', '--allow-empty', '-m', `${id}: plan`], w);
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: w, encoding: 'utf8' }).trim();
    write(path.join(tdir, 'reviews', file), `# plan review\n\n- Reviewer: reviewer-a\n${carry(rq)}${picked}${reviewLines.map((l) => `${l}\n`).join('')}${notIn ? `- One-way door ${notIn[0]}: not in this plan — ${notIn[1]}\n` : ''}${goal ? `- Goal-level door: ${goal} covers this plan\n` : ''}\nVerdict: ${verdict} ${sha}\n`);
    g(['add', '-A'], w);
    g(['commit', '-q', '--allow-empty', '-m', `${id}: plan review`], w);
  };
  // the plan changed after its review: the review approves an earlier plan
  const touch = (id) => {
    const w = path.join(old, '.worktrees', id);
    fs.appendFileSync(path.join(w, 'docs/devteam/project/tickets', id, 'plan.md'), '\n- one more step, added after the review\n');
    g(['commit', '-qam', `${id}: plan changed`], w);
  };
  const plan = (id, q, ...more) => F.run(old, ['act', '--class', 'approve-plan', '--approved', q, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', ...more, '--', 'plan ok'], SUP);
  // a line as the kit would have written it agoMs ago (as threadsFixture's hand)
  const logDir = path.join(old, 'docs/devteam/run/log');
  const hand = (by, o, agoMs) => {
    const d = new Date(Date.now() - agoMs);
    const id = o.id ?? `q-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${by}`;
    fs.appendFileSync(path.join(logDir, `${by}-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  // the ready-to-paste way (d) a refusal prints, read by bash as pasted, then asked
  const pasteD = (r, why) => {
    const cmd = /\n {2}(ask --kind one-way-door [^\n]*)(?:\n|$)/.exec(r.err)?.[1];
    assert.ok(cmd, `${why}: no (d) printed\n${r.err}`);
    const argv = execFileSync('bash', ['-c', `printf '%s\\0' ${cmd}`], { encoding: 'utf8' }).split('\0').slice(0, -1);
    const asked = F.run(old, argv, SUP);
    assert.equal(asked.status, 0, `${why}: the pasted (d) asks\n${cmd}\n${asked.err}`);
    return { argv, id: firstId(asked.out) };
  };
  const refused = (r, re, why) => { assert.notEqual(r.status, 0, `${why}: ${r.out}`); assert.match(r.err, re, why); };
  // the question ask() asked last
  const lastAsk = () => ASKS[n - 1];
  return { F, old, g, ticket, ask, lastAsk, no, bind, touch, plan, logDir, hand, refused, pasteD };
}
