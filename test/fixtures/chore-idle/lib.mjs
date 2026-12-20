// The fixture behind test/chore-idle*.test.mjs (kit-177): a project with real chore branches on a bare
// origin, whose old questions and answers are lines written by hand, as the kit writes them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { json, line, write } from '../../lib/kit.mjs';
import { moveErrors, project } from '../../lib/kit-1202-next-moves-goal-rows.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const D = 24 * H;
const iso = (ms) => new Date(ms).toISOString();
const ago = (ms) => iso(Date.now() - ms);
let seq = 0;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const CHOICES = ['Land it', 'Keep it', 'Drop it'];
const ASK = 'Ask the owner: land, keep or drop';

function chores(name) {
  const P = project(name);
  const { F } = P;
  const { old, g } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  const settings0 = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const C = {
    P, F, old, g,
    // chore-<slug> with one commit past main, made `days` days ago, here and on origin
    branch: (slug, days = 4) => {
      const dir = path.join(F.base, `mk-${slug}`);
      g(['worktree', 'add', '-q', '-b', `chore-${slug}`, dir, 'main'], old);
      C.commit(dir, slug, days);
      g(['push', '-q', 'origin', `chore-${slug}`], old);
      g(['worktree', 'remove', '--force', dir], old);
    },
    commit: (dir, slug, days) => {
      const at = ago(days * D);
      fs.writeFileSync(path.join(dir, `${slug}.md`), `${slug} ${++seq}\n`);
      execFileSync('git', ['add', '-A'], { cwd: dir });
      execFileSync('git', ['commit', '-qm', `chore-${slug}: ${slug} work`], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
    },
    set: (o = {}, forge = 'git') => fs.writeFileSync(sf, settings0.replace('"forge": "git"', `"forge": "${forge}"${Object.entries(o).map(([k, v]) => `, ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join('')}`)),
    run: (args, env = {}) => F.run(old, args, { ...SUP, ...env }),
    ok: (args, env = {}) => { const r = C.run(args, env); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out.trim(); },
    no: (args, re, env = {}) => {
      const before = C.lines();
      const r = C.run(args, env);
      assert.notEqual(r.status, 0, `${args.join(' ')} is refused, and it said: ${r.out}`);
      assert.match(r.err, re);
      assert.deepEqual(C.lines(), before, `${args.join(' ')} wrote nothing`);
    },
    owner: (args) => { const r = F.run(old, args, {}); assert.equal(r.status, 0, `owner ${args.join(' ')}: ${r.err}`); return r.out; },
    log: (type) => json(C.run(['log', '--type', type, '--json']).out),
    // the log's decision, question and act lines: what a refused command must not add to
    lines: () => { const dir = path.join(old, 'docs/devteam/run/log'); return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n')).filter((l) => /"type":"(decision|question|act)"/.test(l)); },
    q: (id) => json(C.ok(['questions', '--id', id, '--json']))[0],
    tick: (env) => C.ok(['observe-metrics'], env),
    moves: (env) => json(C.ok(['moves', '--json'], env)).moves,
    one: (slug, ms = C.moves()) => {
      const xs = ms.filter((m) => m.subject === `chore:${slug}`);
      assert.equal(xs.length, 1, `chore:${slug} has one move: ${JSON.stringify(xs)}`);
      assert.deepEqual(moveErrors(xs[0]), [], JSON.stringify(xs[0]));
      return xs[0];
    },
    // a line as the kit writes it, agoMs ago, in its writer's month file
    hand: (o, agoMs, by = 'supervisor') => {
      const d = new Date(Date.now() - agoMs + (++seq % 900));
      const id = o.id ?? `${{ question: 'q', message: 'm', decision: 'd', act: 'a' }[o.type]}-${stamp(d)}-${by}`;
      const dir = path.join(old, 'docs/devteam/run/log');
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, ['supervisor', 'owner'].includes(by) ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
      return id;
    },
    // a chore-idle question as chore ask writes it, asked agoMs ago, its deadline a day after
    idleQ: (blocks, agoMs, more = {}) => C.hand({ type: 'question', kind: 'owner-decision', class: 'chore-idle', question: 'It has had no progress for 3 days. Land it, keep it, or drop it?', options: [], choices: CHOICES.map((label) => ({ label })), recommendation: 'Drop it', default: 'Drop it', deadline: ago(agoMs - D), blocks: [].concat(blocks), stake: 1, urgency: 1, why_asked: { rung: 2, ceiling: 3, reasons: ['below-rung'] }, ...more }, agoMs),
    answer: (id, choice, agoMs) => C.hand({ type: 'question', op: 'set', id, answer: choice, choice }, agoMs, 'owner'),
    pr: (slug, days = 4) => { const f = path.join(old, `docs/devteam/run/pr/chore-${slug}.md`); write(f, `# ${slug}\n\nA chore.\n`); const t = new Date(Date.now() - days * D); fs.utimesSync(f, t, t); return f; },
    // every open idle question withdrawn, so the next ones have room
    withdraw: () => { for (const q of json(C.ok(['questions', '--json'])).filter((x) => x.class === 'chore-idle')) C.ok(['withdraw', q.id, '--reason', 'test']); },
    drops: () => C.log('decision').filter((d) => d.class === 'chore-drop'),
  };
  return C;
}
// days (with the fraction) between an ISO time and now
const daysAgo = (at) => (Date.now() - Date.parse(at)) / D;
const near = (at, days, what) => assert.ok(Math.abs(daysAgo(at) - days) < 0.05, `${what}: ${at} is ${daysAgo(at).toFixed(2)} days ago, not ${days}`);

export { ASK, CHOICES, D, H, ago, chores, near };
