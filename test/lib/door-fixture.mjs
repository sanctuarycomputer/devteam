// Tickets with a one-way door, their plans and plan reviews, in a fixture project, with question and
// answer lines as the kit wrote them: for the tests of a door's earlier answers (ask's re-ask check and
// what a refused approve-plan says).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP } from './answer-words-fixture.mjs';
import { line, monoFixture, write } from './kit.mjs';

// the owner's real answer to q-20261206-205506955 (devteam-dev), beside their pick of "No"
export const WORDS = "You should aim to detect this, and I'll tweak if necessary via a shift click of thread. Your goal is to be as intelligence and magically autonomous as possible from the jump";

export function doorFixture(name) {
  const F = monoFixture(name);
  const { old, g } = F;
  const goal = (title) => F.ok(old, ['goal', 'add', '--title', title, '--from', F.ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', `${title}: the goal`], SUP).split('\n')[0].trim()], SUP).trim();
  const feature = (id, goals) => F.ok(old, ['feature', 'add', id, '--json', JSON.stringify({ title: id, goals, stories: [{ id: `${id.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })], SUP);
  // a ticket with a committed plan and an approved spec
  const ticket = (id, feat, doors) => {
    F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: feat, component: 'api', kind: 'build', size: 'S', risk: 'high', serves: [`${feat.toUpperCase()}-S1`], depends_on: [], touches: [`api/${id}/**`], done_when: ['its suite passes in CI'], notes: 'n', one_way_doors: doors })], SUP);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, path.join(old, '.worktrees', id), 'origin/main'], old);
    write(path.join(old, '.worktrees', id, 'docs/devteam/project/tickets', id, 'spec.md'), '# spec\n');
    bind(id);
    g(['push', '-q', 'origin', `ticket/${id}`], path.join(old, '.worktrees', id));
    F.ok(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'spec ok'], SUP);
    return id;
  };
  // the plan and its approving review as committed now, with the goal-level door and the pick they name
  const bind = (id, { goal: gd, pick, words } = {}) => {
    const w = path.join(old, '.worktrees', id);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    const picked = pick ? `- One-way door ${pick[0]}: ${pick[1]}\n` : '';
    write(path.join(tdir, 'plan.md'), `# plan\n\n## TL;DR\n\n- build it\n\n## Doors\n\n${picked}\n## T1\n\n- a step\n`);
    g(['add', '-A'], w);
    g(['commit', '-q', '--allow-empty', '-m', `${id}: plan`], w);
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: w, encoding: 'utf8' }).trim();
    write(path.join(tdir, 'reviews/plan-1.md'), `# plan review\n\n- Reviewer: reviewer-a\n${picked}${gd ? `- Goal-level door: ${gd} covers this plan\n` : ''}${words ? [words].flat().map((w) => `- Owner's words: ${w} cover this plan\n`).join('') : ''}\nVerdict: APPROVE ${sha}\n`);
    g(['add', '-A'], w);
    g(['commit', '-q', '--allow-empty', '-m', `${id}: plan review`], w);
  };
  // act --class approve-plan, citing q, or bare
  const plan = (id, q, cite) => F.run(old, ['act', '--class', 'approve-plan', ...(q ? ['--approved', q] : []), ...(cite !== undefined ? ['--cite', cite] : []), '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok'], SUP);
  // a line as the kit would have written it agoMs ago
  const hand = (by, o, agoMs) => {
    const d = new Date(Date.now() - agoMs);
    const id = o.id ?? `q-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${by}`;
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `${by}-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  // a door asked minAgo minutes ago, and the owner's answer a half minute later (none: still open)
  const door = (o, minAgo, a) => {
    const id = hand('supervisor', { type: 'question', kind: 'one-way-door', recommendation: 'Yes', ...o }, minAgo * 60000);
    if (a) hand('owner', { type: 'question', op: 'set', id, ...(typeof a === 'string' ? { answer: a, choice: a } : a) }, minAgo * 60000 - 30000);
    return id;
  };
  const ask = (flags, question, ...more) => F.run(old, ['ask', '--kind', 'one-way-door', ...flags, '--question', question, '--recommendation', 'Yes', ...RATE, ...more], SUP);
  const view = (id) => JSON.parse(F.ok(old, ['questions', '--id', id, '--json']))[0];
  // what a refusal or a warning offers: the answer it says to cite, and the ask ready to paste
  const pointsAt = (r) => /act --class approve-plan --refs \S+ --approved (q-\d{8}-\d{9}-\w+)/.exec(r.err)?.[1] ?? null;
  const pasteable = (r) => /\n {2}(ask --kind one-way-door [^\n]*)(?:\n|$)/.exec(r.err)?.[1] ?? null;
  // run the printed ask as bash reads it, with the <…> the kit left for the supervisor written in (rec, question)
  const paste = (r, why, { rec, question } = {}) => {
    const cmd = pasteable(r);
    assert.ok(cmd, `${why}: no ask to paste\n${r.err}`);
    const printed = execFileSync('bash', ['-c', `printf '%s\\0' ${cmd}`], { encoding: 'utf8' }).split('\0').slice(0, -1);
    const argv = printed.map((x) => (x.startsWith('<write') && rec ? rec : x.startsWith('<reword') && question ? question : x));
    // the recommendation the supervisor writes goes into the choices marked "approves", as the refusal says
    if (rec) { const i = argv.indexOf('--choices'); if (i >= 0) argv[i + 1] = JSON.stringify([...JSON.parse(argv[i + 1]), { label: rec, approves: true }]); else argv.push('--choices', JSON.stringify([{ label: rec, approves: true }, { label: 'No' }])); }
    if (rec || question) refused(F.run(old, printed, SUP), /this still has a <…> the kit left for you to write/, `${why}: unfilled`);
    const asked = F.run(old, argv, SUP);
    assert.equal(asked.status, 0, `${why}: the pasted ask\n${cmd}\n${asked.err}`);
    return { printed, argv, v: view(firstId(asked.out)) };
  };
  const refused = (r, re, why) => { assert.notEqual(r.status, 0, `${why}: ${r.out}`); assert.match(r.err, re, `${why}: ${r.err}`); };
  const ok = (r, why) => { assert.equal(r.status, 0, `${why}: ${r.err}`); return firstId(r.out); };
  return { F, old, goal, feature, ticket, bind, plan, door, hand, ask, view, pointsAt, pasteable, paste, refused, ok };
}
