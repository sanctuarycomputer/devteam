// The kit's own graph gate (devteam.mjs validate) judges the shared ticket graph as well as its
// commit, so a fail then pass at one sha may be the graph changing (a supervisor narrowing a new
// ticket's touches), not a flake. Its lines carry graph, a hash of the state it read (home's main,
// each readable repo link's main, and the folded tickets, features, goals and merge-word acts), and
// metrics counts a flip only at the same commit and the same graph; a line of such a gate without one
// (written before the field, or with the graph changing under it) is unknown and never a flip. The
// settings class a gate first, by the command they give it (a shell comment names nothing); a name
// they don't hold is classed by its lines. Every other gate flips by its commit alone, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, multiFixture, line, json, write, review } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SETTINGS = 'docs/devteam/project/settings.md';
const VALIDATE = 'node docs/devteam/scripts/devteam.mjs validate';
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HASH = /^[0-9a-f]{16}$/;
const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
const sha = (c) => c.repeat(40);
const G = (c) => c.repeat(16);
const gateLines = (dir) => { const d = path.join(dir, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'gate').sort((a, b) => a.at.localeCompare(b.at)); };

// settings' gates: two that run validate (a string and an {cmd}), one that doesn't, and two that only
// look as if they did (another tool's validate, and validate in a shell comment); a # inside quotes
// is text, so the last one does run validate
const GATES = { devteam: VALIDATE, test: 'true', graph: { cmd: VALIDATE }, npmv: 'npm run validate --if-present', commented: `true # ${VALIDATE}`, quoted: `echo "a #b"; ${VALIDATE}` };
function fixture(name, links = null) {
  const F = threadsFixture(name);
  editSettings(F.old, (j) => { j.gates = GATES; if (links) j.links = { ...(j.links ?? {}), ...links }; });
  F.g(['commit', '-qam', 'gates'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  F.sup(['feature', 'add', 'flaky', '--json', JSON.stringify({ title: 'Fg', goals: [F.goal], stories: [{ id: 'FG-S1', text: 'gates read right', release: 'v1.0.0' }] })]);
  const ticket = (id, touches) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'flaky', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['FG-S1'], depends_on: [], touches, done_when: ['its test passes in CI'] })]);
  return { F, ticket };
}

test('flaky-gate: a graph gate flips only at the same commit and graph; old lines are unknown; settings class first; other gates unchanged', () => {
  // a repo link (never cloned here) whose settings run validate under lv, and give devteam, home's
  // validate gate's name, a plain command
  const { F } = fixture('flaky-graph-stats', { console: { kind: 'repo', title: 'Console', remote: '/nonexistent/console.git', gates: { lv: VALIDATE, devteam: 'true' } } });
  try {
    const file = path.join(F.logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
    let n = 0;
    const gate = (g, s, ok, graph, repo) => {
      const d = new Date(Date.now() - 3600000 + (n++) * 1000);
      const stamp = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
      fs.appendFileSync(file, line({ id: `r-${stamp}-supervisor`, type: 'gate', op: 'new', at: d.toISOString(), by: 'supervisor', gate: g, ok, ms: 1000, sha: s, tests_total: 0, tests: [], ...(repo ? { repo } : {}), ...(graph ? { graph } : {}) }));
    };
    const snap = F.snapLog();
    const flaky = () => {
      const m = json(F.sup(['metrics', '--json']));
      return { gates: Object.fromEntries(m.gates.flaky_gates.map((x) => [x.gate, x.commits])), graphed: m.gates.flaky_gates.filter((x) => x.graph).map((x) => x.gate).sort(), found: Object.fromEntries(m.findings.filter((f) => f.kind === 'flaky-gate').map((f) => [f.subject, f])) };
    };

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
    // a gate no settings hold, whose lines carry graph (a worker's own gate run): classed by its lines
    gate('check', sha('f'), false, G('5'));
    gate('check', sha('f'), true, G('6'));
    gate('check', sha('9'), false);
    gate('check', sha('9'), true);
    // settings first: another tool's validate, and validate only in a shell comment, are plain gates,
    // whatever their lines carry
    gate('npmv', sha('6'), false, G('1'));
    gate('npmv', sha('6'), true, G('2'));
    gate('commented', sha('5'), false, G('1'));
    gate('commented', sha('5'), true, G('2'));
    // validate with a # in quotes before it is still validate: old lines unknown
    gate('quoted', sha('4'), false);
    gate('quoted', sha('4'), true);
    // per repo: the link's own validate gate, old lines only, is unknown; the link's plain devteam
    // flips by its commit, though home's devteam runs validate
    gate('lv', sha('3'), false, null, 'console');
    gate('lv', sha('3'), true, null, 'console');
    gate('devteam', sha('2'), false, null, 'console');
    gate('devteam', sha('2'), true, null, 'console');
    let r = flaky();
    assert.deepEqual(r.gates, { test: 1, npmv: 1, commented: 1, devteam: 1 }, "a changed graph or an unknown one is no flip; a gate its own repo's settings give no validate flips by its commit");
    assert.deepEqual(r.graphed, [], "the link's plain devteam flip is no graph gate's");
    assert.match(r.found.devteam.detail, /^failed then passed at the same commit 1 time\(s\)/);
    assert.match(r.found.test.detail, /^failed then passed at the same commit 1 time\(s\)/, 'a plain gate says the commit alone');
    assert.match(r.found.test.suggestion, /--junit/);

    // the same commit and the same graph: still flaky, and said so
    gate('devteam', sha('b'), false, G('3'));
    gate('devteam', sha('b'), true, G('3'));
    gate('check', sha('8'), true, G('7'));
    gate('check', sha('8'), false, G('7'));
    r = flaky();
    assert.deepEqual(r.gates, { test: 1, npmv: 1, commented: 1, devteam: 2, check: 1 }, 'a fail and a pass at one commit and one graph is a flake');
    assert.deepEqual(r.graphed, ['check', 'devteam']);
    assert.match(r.found.devteam.detail, /^failed then passed at the same commit and graph 2 time\(s\)/, 'a graph gate says the commit and the graph');
    assert.doesNotMatch(r.found.devteam.suggestion, /--junit/, 'and no junit hunt for validate');
    assert.match(r.found.test.detail, /^failed then passed at the same commit 1 time\(s\)/);
    F.restoreLog(snap);
  } finally {
    F.done();
  }
});

test('flaky-gate: gate, gate --all, test-proof and a gate a PR adds record the graph a validate gate read, and nothing on any other gate', () => {
  const { F, ticket } = fixture('flaky-graph-write');
  try {
    ticket('web-01-a', ['src/a/**']);
    const last = () => gateLines(F.old).at(-1);
    const run = (args) => F.run(F.old, args, SUP);

    run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]);
    const g1 = last().graph;
    assert.match(g1 ?? '', HASH, 'a validate gate carries the graph it read');
    run(['gate', 'devteam', '--', 'node', 'docs/devteam/scripts/devteam.mjs', 'validate']);
    assert.equal(last().graph, g1, 'the same graph, the same hash (argv or one sh string alike)');
    run(['gate', 'test', '--', 'true']);
    assert.equal(last().graph, undefined, 'any other gate carries none');
    // settings first: a name they give another command records none whatever runs under it
    run(['gate', 'npmv', '--', 'sh', '-c', VALIDATE]);
    assert.equal(last().gate, 'npmv');
    assert.equal(last().graph, undefined, 'npmv is not a graph gate in settings');
    // a name they don't hold: the command decides, and a comment names nothing
    run(['gate', 'mine', '--', 'sh', '-c', `true # ${VALIDATE}`]);
    assert.equal(last().gate, 'mine');
    assert.equal(last().graph, undefined, 'validate in a comment runs nothing');
    run(['gate', 'mine', '--', 'sh', '-c', `${VALIDATE}; true`]);
    assert.equal(last().graph, g1, 'validate followed by more in one sh string is the graph gate');

    // the supervisor adds a ticket: the graph is another
    ticket('web-02-b', ['src/b/**']);
    run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]);
    const g2 = last().graph;
    assert.match(g2 ?? '', HASH);
    assert.notEqual(g2, g1, 'a changed graph, another hash');

    // main moves (a merge elsewhere, a fetch): another hash with the log unchanged
    write(path.join(F.old, 'notes.txt'), 'moved\n');
    F.g(['add', 'notes.txt'], F.old); F.g(['commit', '-qm', 'main moves'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
    run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]);
    const g3 = last().graph;
    assert.match(g3 ?? '', HASH);
    assert.notEqual(g3, g2, 'main moved, another hash');
    // a merge-word act (what merged, which validate reads) is another graph too
    {
      const d = new Date();
      const stamp = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
      fs.appendFileSync(path.join(F.logDir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ id: `a-${stamp}-supervisor`, type: 'act', op: 'new', at: d.toISOString(), by: 'supervisor', class: 'merge-word', what: 'merged web-01-a at 0000000', refs: [], reversible: false }));
    }
    run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]);
    assert.match(last().graph ?? '', HASH);
    assert.notEqual(last().graph, g3, 'a merge-word act, another hash');
    // and each other thing validate reads: a feature's stories, a goal, a question, the D4 scope
    const now = () => { run(['gate', 'devteam', '--', 'sh', '-c', VALIDATE]); return last().graph; };
    const seen = new Set([g1, g2, g3, last().graph]);
    const moved = (what) => { const h = now(); assert.match(h ?? '', HASH, what); assert.ok(!seen.has(h), `${what}: another hash`); seen.add(h); return h; };
    F.sup(['feature', 'set', 'flaky', '--json', JSON.stringify({ stories: [{ id: 'FG-S1', text: 'gates read right', release: 'v1.0.0' }, { id: 'FG-S2', text: 'and say so', release: 'v1.0.0' }] })]);
    moved('a story added to a feature');
    F.sup(['goal', 'set', F.goal, '--priority', '2']);
    moved('a goal changed');
    F.sup(['ask', '--question', 'Keep the flaky gate keyed by graph?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--stake', '1', '--urgency', '1']);
    const unscoped = moved('a question asked');
    const scoped = (env) => { F.run(F.old, ['gate', 'devteam', '--', 'sh', '-c', VALIDATE], { ...SUP, ...env }); return gateLines(F.old).at(-1).graph; };
    const s1 = scoped({ DEVTEAM_GATE_TICKET: 'web-01-a' });
    assert.match(s1 ?? '', HASH);
    assert.notEqual(s1, unscoped, "a gate scoped to a ticket's D4 reads another graph than an unscoped one");
    assert.equal(scoped({ DEVTEAM_TICKET: 'web-01-a' }), s1, "the session's ticket is the same scope");
    assert.notEqual(scoped({ DEVTEAM_GATE_TICKET: 'web-02-b' }), s1, 'another ticket, another scope');
    assert.equal(now(), unscoped, 'and unscoped again, the same as before');

    // the graph changes while the gate runs: which it read is unknown, so none
    run(['gate', 'devteam', '--', 'sh', '-c', `${VALIDATE}; node docs/devteam/scripts/devteam.mjs ticket set web-02-b --json '{"touches":["src/b/x/**"]}'`]);
    assert.equal(last().gate, 'devteam');
    assert.equal(last().graph, undefined, 'changed under the run: no graph');

    // gate --all runs settings' gates: the validate ones carry graph, the rest none
    run(['gate', '--all']);
    const all = Object.fromEntries(gateLines(F.old).slice(-Object.keys(GATES).length).map((o) => [o.gate, o.graph ?? null]));
    assert.deepEqual(Object.keys(all), Object.keys(GATES));
    assert.match(all.devteam ?? '', HASH, 'gate --all: the validate gate carries graph');
    assert.notEqual(all.devteam, g3, 'the touches set in the run above count');
    assert.equal(all.graph, all.devteam, 'an object spec ({cmd}) is read too');
    assert.deepEqual([all.test, all.npmv, all.commented], [null, null, null], 'none on a plain gate');
    assert.equal(all.quoted, all.devteam, 'a # in quotes is text: validate runs, and the line carries graph');
    const g4 = all.devteam;

    // test-proof runs a configured gate: graph on the validate one, none on another
    run(['test-proof', '--ticket', 'web-01-a', '--gate', 'devteam']);
    assert.equal(last().gate, 'devteam');
    assert.ok(last().proof, 'a test-proof line');
    assert.match(last().graph ?? '', HASH, 'test-proof: the validate gate carries graph');
    assert.notEqual(last().graph, g4, "test-proof runs a configured gate scoped to its ticket's D4");
    assert.equal(scoped({ DEVTEAM_GATE_TICKET: 'web-01-a' }), gateLines(F.old).filter((o) => o.proof).at(-1).graph, 'the same graph as a gate scoped to that ticket');
    run(['test-proof', '--ticket', 'web-01-a', '--gate', 'test']);
    assert.equal(last().gate, 'test');
    assert.ok(last().proof);
    assert.equal(last().graph, undefined, 'test-proof: none on another gate');

    // a PR that adds gates: the added validate one carries graph, the added plain one none
    const w = path.join(F.old, '.worktrees', 'chore-more-gates');
    F.g(['worktree', 'add', '-q', '-b', 'chore-more-gates', w, 'origin/main'], F.old);
    editSettings(w, (j) => { j.gates = { ...j.gates, validate2: VALIDATE, plain2: 'true' }; });
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'more gates'], w); F.g(['push', '-q', 'origin', 'chore-more-gates'], w);
    F.g(['worktree', 'remove', '--force', w], F.old);
    write(path.join(F.old, 'docs/devteam/run/pr/chore-more-gates.md'), '# chore-more-gates: x\n\n## One-way doors\n\nNone.\n');
    // (this fixture's graph fails validate, so the added gate fails and merge refuses: its line is written first)
    const m = run(['merge', '--chore', 'more-gates', '--dry-run']);
    assert.match(`${m.out}\n${m.err}`, /adds gates validate2, plain2/);
    const added = Object.fromEntries(gateLines(F.old).filter((o) => ['validate2', 'plain2'].includes(o.gate)).map((o) => [o.gate, o.graph ?? null]));
    assert.ok('validate2' in added && 'plain2' in added, `both added gates ran: ${m.out}\n${m.err}`);
    assert.match(added.validate2 ?? '', HASH, 'a gate a PR adds that runs validate carries graph');
    assert.equal(added.plain2, null, 'an added plain gate none');

    // and the lines it wrote are the log's own: log-check passes them
    const lc = run(['log-check']);
    assert.equal(lc.status, 0, lc.err || lc.out);
  } finally {
    F.done();
  }
});

test("flaky-gate: merge's gates record the graph on a validate gate in a repo link, and a link's main moving is another graph", () => {
  const F = multiFixture('flaky-graph-merge');
  const { old, g, okIn, runIn, ticket } = F;
  try {
    const links0 = json(okIn(old, ['settings'])).links;
    const linkValidate = `node '${F.kitDT}' validate`;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates: { devteam: VALIDATE }, links: { ...links0, console: { ...links0.console, gates: { devteam: linkValidate, test: 'test -f src/main.js' } } } });
    // home's own graph gate, run twice, then after a commit lands on console's main: the link's main counts
    const homeGraph = () => { runIn(old, ['gate', 'devteam', '--', 'sh', '-c', VALIDATE], SUP); return gateLines(old).at(-1).graph; };
    const h1 = homeGraph();
    assert.match(h1 ?? '', HASH);
    assert.equal(homeGraph(), h1, 'nothing moved: the same hash');
    const other = path.join(F.base, 'console-other');
    g(['clone', '-q', F.consoleOrigin, other], F.base);
    write(path.join(other, 'package.json'), '{"moved":true}\n');
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'elsewhere'], other); g(['push', '-q', 'origin', 'trunk'], other);
    g(['fetch', '-q', 'origin'], F.console);
    assert.notEqual(homeGraph(), h1, "a repo link's main moved: another hash");

    // a console ticket merged: merge runs console's gates, the validate one with graph, the other without
    const id = 'console-01-a';
    ticket(id, { touches: ['src/**'] });
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
    const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n');
    write(path.join(w, 'src/main.js'), 'changed\n');
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w);
    write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', g(['rev-parse', 'HEAD'], w)));
    g(['add', '-A'], w); g(['commit', '-qm', 'review'], w); g(['push', '-q', 'origin', `ticket/${id}`], w);
    for (const c of ['approve-spec', 'approve-plan']) okIn(old, ['act', '--class', c, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    write(path.join(old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
    const before = gateLines(old).length;
    const m = runIn(old, ['merge', id], SUP);
    const ran = gateLines(old).slice(before).filter((o) => o.by === 'supervisor' && o.repo === 'console');
    const byGate = Object.fromEntries(ran.map((o) => [o.gate, o]));
    assert.ok(byGate.devteam && byGate.test, `merge ran console's gates: ${m.out}\n${m.err}`);
    assert.match(byGate.devteam.graph ?? '', HASH, "merge: the link's validate gate carries graph");
    assert.equal(byGate.test.graph, undefined, 'merge: a plain gate none');
  } finally {
    F.done();
  }
});
