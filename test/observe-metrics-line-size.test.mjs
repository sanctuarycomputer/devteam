// observe-metrics on a big fleet: a log line is at most 4096 bytes (LINE_MAX), and what the tick
// writes from the fleet's own words (a goal's title in a finding's detail, ten stuck items' titles
// in the stuck-work digest) has no cap of its own. Such a line is fitted, never refused: an
// observation keeps what fits of its detail and names a file in run/observations/ with the whole
// text; the digest names as many items as fit and counts the rest. And one line the log still
// refuses costs that line alone, never the run's other writes. Fixture projects drive the real CLI.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

function project(name, settings = {}) {
  const F = fleetFixture(`omls-${name}`);
  fixtures.push(F);
  const { old, g } = F;
  if (Object.keys(settings).length) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "git", ${Object.entries(settings).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}`));
    g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  }
  const sup = (args) => F.ok(old, args, SUP);
  // every raw line of the log, from every file in run/log
  const rawLines = () => {
    const dir = path.join(old, 'docs/devteam/run/log');
    return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean));
  };
  return { F, old, sup, rawLines };
}
// a long title of plain words, n characters
const longTitle = (lead, n) => `${lead} ${'and the part after that '.repeat(Math.ceil(n / 24))}`.slice(0, n).trim();

test('observe-metrics: a finding whose detail would pass 4096 bytes is written fitted, the whole text in a file it names', () => {
  // owed at once: an undefined goal's ask-definition is a high move-owed finding, its detail the goal's title
  const P = project('finding', { next_move_owed_minutes: 0 });
  const O = first(P.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the goal came from']));
  const title = longTitle('Make the long goal hold', 3600);
  const G = first(P.sup(['goal', 'add', '--title', title, '--from', O]));
  const r = P.F.run(P.old, ['observe-metrics'], SUP);
  assert.equal(r.status, 0, r.err);
  assert.doesNotMatch(r.err, /over 4096 bytes|was not written/, r.err);
  assert.match(r.out, /^recorded \d+ spend line\(s\) and [1-9]\d* new observation\(s\)/m, r.out);
  const obs = json(P.sup(['log', '--type', 'observation', '--json', '--tail', '1000000'])).filter((o) => o.detector === 'metrics' && o.kind === 'move-owed' && String(o.subject).startsWith(`goal:${G} `));
  assert.equal(obs.length, 1, JSON.stringify(obs.map((o) => [o.kind, o.subject])));
  const [o] = obs;
  const m = /… \(whole text: (docs\/devteam\/run\/observations\/[0-9a-f]{16}\.txt)\)$/.exec(o.detail);
  assert.ok(m, o.detail.slice(-200));
  assert.ok(o.detail.startsWith(title.slice(0, 1000)), 'it keeps what fits of the detail');
  assert.ok(cliRead(fs.readFileSync, fs, path.join(P.old, m[1]), 'utf8').includes(title), 'the file holds the whole text');
  const raw = P.rawLines().find((l) => l.includes(`"id":"${o.id}"`));
  assert.ok(Buffer.byteLength(raw) + 1 <= 4096, `${Buffer.byteLength(raw)} bytes`);
});

test('observe-metrics: the stuck-work digest with long titles clips them, names ten and counts the rest', () => {
  const P = project('digest');
  const O = first(P.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the goal came from']));
  const G = first(P.sup(['goal', 'add', '--title', 'Many', '--outcome', 'Many holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does Many hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', O]));
  P.sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
  P.F.ok(P.old, ['goal', 'decide', G, 'approve', '--force']);
  P.sup(['feature', 'add', 'many', '--json', JSON.stringify({ title: 'Feature many', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'MANY-S1', text: 'it works', release: 'v1.0.0' }] })]);
  const dir = path.join(P.old, 'docs/devteam/run/log');
  for (let i = 1; i <= 12; i++) {
    const id = `ch-${String(i).padStart(2, '0')}-many`;
    P.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: longTitle(`Part ${i}`, 600), feature: 'many', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]);
    // a worker's build phase line, 50 h old: stalled past twice the stall hours
    const d = new Date(Date.now() - 50 * H);
    fs.appendFileSync(path.join(dir, `${id}.jsonl`), line({ id: `h-${stamp(d)}-${id}`, type: 'phase', op: 'new', at: d.toISOString(), by: id, from: 'starting', to: 'build' }));
  }
  const r = P.F.run(P.old, ['observe-metrics'], SUP);
  assert.equal(r.status, 0, r.err);
  assert.doesNotMatch(r.err, /over 4096 bytes|was not written/, r.err);
  const qs = json(P.sup(['questions', '--all', '--json'])).filter((q) => q.class === 'stuck-work' && q.status === 'open');
  assert.equal(qs.length, 1, 'the digest is asked');
  const [q] = qs;
  assert.match(q.question, /: 12 items waiting/);
  const lines = q.context.split('\n\n')[0].split('\n');
  const named = lines.length - 1;
  assert.equal(named, 10);
  for (const l of lines.slice(0, 10)) assert.match(l, /^- Part \d+.*…: /, 'a title clipped');
  assert.equal(lines.at(-1), `- +${12 - named} more`);
  const raw = P.rawLines().find((l) => l.includes(`"id":"${q.id}"`));
  assert.ok(Buffer.byteLength(raw) + 1 <= 4096, `${Buffer.byteLength(raw)} bytes`);
  // the next run finds the same list asked: nothing withdrawn, nothing asked again
  P.F.ok(P.old, ['observe-metrics'], SUP);
  assert.deepEqual(json(P.sup(['questions', '--all', '--json'])).filter((x) => x.class === 'stuck-work').map((x) => [x.id, x.status]), [[q.id, 'open']]);
});
