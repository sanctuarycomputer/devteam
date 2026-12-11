// The kit's own graph gate (devteam.mjs validate) judges the shared ticket graph as well as its
// commit, so a fail then pass at one sha may be the graph changing (a supervisor narrowing a new
// ticket's touches), not a flake. Its lines carry graph, a hash of the state it read, and metrics
// counts a flip only at the same commit and the same graph; a line of such a gate without one
// (written before the field, or with the graph changing under it) is unknown and never a flip.
// Every other gate flips by its commit alone, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, line, json } from './lib/kit.mjs';

const SETTINGS = 'docs/devteam/project/settings.md';
const VALIDATE = 'node docs/devteam/scripts/devteam.mjs validate';
const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
const sha = (c) => c.repeat(40);
const G = (c) => c.repeat(16);

function fixture(name) {
  const F = threadsFixture(name);
  editSettings(F.old, (j) => { j.gates = { devteam: VALIDATE, test: 'true', graph: { cmd: VALIDATE } }; });
  F.g(['commit', '-qam', 'gates'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  F.sup(['feature', 'add', 'flaky', '--json', JSON.stringify({ title: 'Fg', goals: [F.goal], stories: [{ id: 'FG-S1', text: 'gates read right', release: 'v1.0.0' }] })]);
  const ticket = (id, touches) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'flaky', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['FG-S1'], depends_on: [], touches, done_when: ['its test passes in CI'] })]);
  return { F, ticket };
}

test('flaky-gate: a graph gate flips only at the same commit and graph; old lines are unknown; other gates unchanged', () => {
  const { F } = fixture('flaky-graph-stats');
  try {
    const file = path.join(F.logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
    let n = 0;
    const gate = (g, s, ok, graph) => {
      const d = new Date(Date.now() - 3600000 + (n++) * 1000);
      const stamp = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
      fs.appendFileSync(file, line({ id: `r-${stamp}-supervisor`, type: 'gate', op: 'new', at: d.toISOString(), by: 'supervisor', gate: g, ok, ms: 1000, sha: s, tests_total: 0, tests: [], ...(graph ? { graph } : {}) }));
    };
    const snap = F.snapLog();
    const flaky = () => { const m = json(F.sup(['metrics', '--json'])); return { gates: Object.fromEntries(m.gates.flaky_gates.map((x) => [x.gate, x.commits])), found: m.findings.filter((f) => f.kind === 'flaky-gate').map((f) => f.subject).sort() }; };

    // the incident: devteam fails at a commit on a D4 overlap, the supervisor narrows the touches, and
    // it passes at the same commit with the graph changed
    gate('devteam', sha('a'), false, G('1'));
    gate('devteam', sha('a'), true, G('2'));
    // old lines, without graph: unknown, never a flip, alone or beside a line with one
    gate('devteam', sha('c'), false);
    gate('devteam', sha('c'), true);
    gate('devteam', sha('d'), false, G('4'));
    gate('devteam', sha('d'), true);
    // a gate settings run validate under, with only old lines: unknown too
    gate('graph', sha('7'), false);
    gate('graph', sha('7'), true);
    // another gate flips by its commit alone, as before
    gate('test', sha('e'), false);
    gate('test', sha('e'), true);
    // a gate no settings run validate under, whose lines carry graph (a worker's own gate run): the same
    gate('check', sha('f'), false, G('5'));
    gate('check', sha('f'), true, G('6'));
    gate('check', sha('9'), false);
    gate('check', sha('9'), true);
    let r = flaky();
    assert.deepEqual(r.gates, { test: 1 }, 'only the test gate flipped: a changed graph or an unknown one is no flip');
    assert.deepEqual(r.found, ['test']);

    // the same commit and the same graph: still flaky
    gate('devteam', sha('b'), false, G('3'));
    gate('devteam', sha('b'), true, G('3'));
    gate('check', sha('8'), true, G('7'));
    gate('check', sha('8'), false, G('7'));
    r = flaky();
    assert.deepEqual(r.gates, { test: 1, devteam: 1, check: 1 }, 'a fail and a pass at one commit and one graph is a flake');
    assert.deepEqual(r.found, ['check', 'devteam', 'test']);
    F.restoreLog(snap);
  } finally {
    F.done();
  }
});

test('flaky-gate: a graph gate records the graph it read; a change under it records none; other gates record none', () => {
  const { F, ticket } = fixture('flaky-graph-write');
  try {
    ticket('web-01-a', ['src/a/**']);
    const gates = () => fs.readdirSync(F.logDir).flatMap((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'gate').sort((a, b) => a.at.localeCompare(b.at));
    const last = () => gates().at(-1);
    const run = (args) => F.run(F.old, args, F.SUP);

    run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]);
    const g1 = last().graph;
    assert.match(g1 ?? '', /^[0-9a-f]{16}$/, 'a validate gate carries the graph it read');
    run(['gate', 'devteam', '--', 'node', 'docs/devteam/scripts/devteam.mjs', 'validate']);
    assert.equal(last().graph, g1, 'the same graph, the same hash (argv or one sh string alike)');
    run(['gate', 'test', '--', 'true']);
    assert.equal(last().graph, undefined, 'any other gate carries none');

    // the supervisor adds a ticket: the graph is another
    ticket('web-02-b', ['src/b/**']);
    run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]);
    const g2 = last().graph;
    assert.match(g2 ?? '', /^[0-9a-f]{16}$/);
    assert.notEqual(g2, g1, 'a changed graph, another hash');
    run(['gate', 'devteam', '--', 'sh', '-c', `${VALIDATE}; true`]);
    assert.equal(last().graph, g2, 'validate followed by more in one sh string is still the graph gate');

    // the graph changes while the gate runs: which it read is unknown, so none
    run(['gate', 'devteam', '--', 'sh', '-c', `${VALIDATE}; node docs/devteam/scripts/devteam.mjs ticket set web-02-b --json '{"touches":["src/b/x/**"]}'`]);
    assert.equal(last().gate, 'devteam');
    assert.equal(last().graph, undefined, 'changed under the run: no graph');

    // gate --all runs settings' gates: the validate one carries graph, the other none
    run(['gate', '--all']);
    const all = gates().slice(-3);
    assert.deepEqual(all.map((o) => o.gate), ['devteam', 'test', 'graph']);
    assert.match(all[0].graph ?? '', /^[0-9a-f]{16}$/, 'gate --all: the validate gate carries graph');
    assert.notEqual(all[0].graph, g2, 'the touches set in the run above count');
    assert.equal(all[1].graph, undefined);
    assert.equal(all[2].graph, all[0].graph, 'an object spec ({cmd}) is read too');
    // and the lines it wrote are the log's own: log-check passes them
    const lc = run(['log-check']);
    assert.equal(lc.status, 0, lc.err || lc.out);
  } finally {
    F.done();
  }
});
