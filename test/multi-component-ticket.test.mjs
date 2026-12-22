// A chore, spike or fix ticket may name several components (components: [..]) in place of one
// (component): one piece of work across the lines it names (kit-1373). Each check drives the real CLI
// in a fixture project whose lines are api, web and ops, or cuts one function out and runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, json, monoFixture, testDir, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ALL = ['api', 'web', 'ops'];
const MULTI = 'api-01-runner-cap';
const src = (f) => cliRead(fs.readFileSync, fs, path.join(kit, f), 'utf8');

// a fixture project with lines, the log fixture as its live log, and settings
function project(name, settings = {}) {
  const F = monoFixture(`mc-${name}`);
  F.lines(F.STD, settings);
  const live = path.join(F.old, 'docs/devteam/run/log');
  const log = (file, o) => { fs.mkdirSync(live, { recursive: true }); fs.appendFileSync(path.join(live, file), `${JSON.stringify({ v: 1, ...o })}\n`); };
  for (const l of cliRead(fs.readFileSync, fs, path.join(testDir, 'fixtures/multi-component-ticket/supervisor-2026-12.jsonl'), 'utf8').split('\n').filter(Boolean)) log('supervisor-2026-12.jsonl', JSON.parse(l));
  const body = (id, o = {}) => JSON.stringify({ title: id, feature: 'chores', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['api/x.rb', 'web/x.js'], done_when: ['its test passes in CI'], notes: 'n', ...o });
  const stamp = (ms) => new Date(ms).toISOString();
  return {
    ...F,
    add: (id, o) => F.run(F.old, ['ticket', 'add', id, '--json', body(id, o)], SUP),
    sup: (args) => F.ok(F.old, args, SUP),
    // a ticket line as a hand wrote it: what the writer refuses, validate still meets
    hand: (id, o) => log('supervisor-2026-12.jsonl', { id, type: 'ticket', op: 'new', at: stamp(Date.now() - 60000), by: 'supervisor', ...JSON.parse(body(id, o)) }),
    handFeature: (id, stories) => log('supervisor-2026-12.jsonl', { id, type: 'feature', op: 'new', at: stamp(Date.now() - 90000), by: 'supervisor', title: id, goals: [], stories }),
    handSet: (id, o) => log('supervisor-2026-12.jsonl', { id, type: 'ticket', op: 'set', at: stamp(Date.now() - 30000), by: 'supervisor', ...o }),
    // a running worker: its phase line and its worktree
    running: (id) => {
      const at = Date.now() - 30000;
      log(`${id}.jsonl`, { id: `h-${stamp(at).replace(/-/g, '').replace('T', '-').replace(/[:.Z]/g, '')}-${id}`, type: 'phase', op: 'new', at: stamp(at), by: id, from: null, to: 'build' });
      F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, path.join(F.old, '.worktrees', id), 'origin/main'], F.old);
    },
    ready: () => json(F.ok(F.old, ['ready', '--json'], SUP)),
    validate: () => F.run(F.old, ['validate']).out,
  };
}

// one top-level piece of devteam.mjs, run with only what it is given
const piece = (head, end, scope, want) => {
  const D = src('scripts/devteam.mjs');
  const i = D.indexOf(`\n${head}`) + 1;
  assert.ok(i > 0, `devteam.mjs has ${head}`);
  return vm.runInNewContext(`${D.slice(i, D.indexOf(end, i) + end.length)}\n;(${want})`, scope);
};
const COMPONENTS_OF = 'const componentsOf = ';

test('A1 the log fixture: a three-component ticket is a good line, validates, and shows in status with all three', () => {
  const P = project('fixture');
  try {
    const check = P.run(P.old, ['log-check']);
    assert.equal(check.status, 0, `log-check: ${check.out} ${check.err}`);
    assert.doesNotMatch(P.validate(), new RegExp(MULTI), 'validate has nothing to say about it');
    const rows = json(P.ok(P.old, ['status', '--json'])).tickets;
    const t = rows.find((r) => r.id === MULTI);
    assert.deepEqual(t?.components, ALL);
    assert.equal(t.component, 'api', 'the first is the one its id starts with');
    assert.ok(!('components' in rows.find((r) => r.id === 'web-02-label')), 'a ticket with one keeps the row it had');
    const text = P.ok(P.old, ['status']).split('\n');
    assert.match(text.find((l) => l.includes(MULTI)), /\(api, web, ops\)$/);
    assert.doesNotMatch(text.find((l) => l.includes('web-02-label')), /\(web\)/);
  } finally { P.done(); }
});

test('A2 the cap: a running one counts once in each of its components', () => {
  const P = project('counts', { max_active_per_component: 1 });
  try {
    P.running(MULTI);
    const r = P.ready();
    assert.deepEqual(r.active_per_component, { api: 1, web: 1, ops: 1 });
    assert.equal(r.active.length, 1, 'and is one worker');
    assert.match(P.ok(P.old, ['ready'], SUP), /web-02-label .*\(component at cap\)/);
    const m = json(P.ok(P.old, ['moves', '--json'], SUP)).moves.find((x) => x.subject === 'ticket:web-02-label');
    assert.equal(m.move, 'waits-for-slot');
  } finally { P.done(); }
});

test('A3 the cap: one waits while any of its components is full', () => {
  const P = project('waits', { max_active_per_component: 1 });
  try {
    P.running('web-02-label');
    assert.deepEqual(P.ready().ready.find((x) => x.id === MULTI).components, ALL);
    assert.match(P.ok(P.old, ['ready'], SUP), new RegExp(`${MULTI} .*\\(component at cap\\)`));
    const m = json(P.ok(P.old, ['moves', '--json'], SUP)).moves.find((x) => x.subject === `ticket:${MULTI}`);
    assert.equal(m.move, 'waits-for-slot');
  } finally { P.done(); }
});

test('A3b the tickets that can start now leave it out too', () => {
  const c = piece(COMPONENTS_OF, '\n', {}, 'componentsOf');
  const scope = { componentsOf: c, effectivePriorities: () => new Map(), overlapsActive: () => [], capOf: Number, readyOrderBy: () => () => 0 };
  const startable = piece('function startableNow(', '\n}\n', scope, 'startableNow');
  const several = { id: MULTI, component: 'api', components: ALL, kind: 'chore' }, web = { id: 'web-02-label', component: 'web', kind: 'chore' };
  const ts = new Map([several, web].map((t) => [t.id, t]));
  const ids = (ready, active, cap) => [...startable(ready, active, ts, { max_active_per_component: cap })].map((t) => t.id);
  assert.deepEqual(ids([several], ['web-02-label'], 1), [], 'web is full');
  assert.deepEqual(ids([web], [MULTI], 1), [], 'it fills web');
  assert.deepEqual(ids([several], ['web-02-label'], 2), [MULTI]);
});

test('A4 auto-start holds it back too, and names the full component', () => {
  const D = src('scripts/devteam.mjs');
  const region = D.slice(D.indexOf('/* auto-start start */'), D.indexOf('/* auto-start end */'));
  const { refusal } = vm.runInNewContext(`${region}\n;({ refusal: autoStartRefusal })`);
  const now = Date.parse('2026-12-15T12:00:00Z');
  const row = { id: MULTI, component: 'api', components: ALL, kind: 'chore', mode: 'build' };
  const input = { now, mode: 'always', ready: [row], active: ['ops-09-x'], perComponent: { ops: 1 }, caps: { max_active_tickets: null, max_active_per_component: 1 }, memory: { inUse: 1, max: 10, ceiling: 0.8 }, load: { avg5: 1, max: 18 }, fleet: null, launched: [], tickets: { [MULTI]: { first: now - 600000, last: now - 60000, waited: true } } };
  assert.match(String(refusal(MULTI, input)), /1\/1 workers in ops, at max_active_per_component/);
});

test('A5 validate, per component', async (t) => {
  const P = project('validate');
  try {
    P.lines({ ...P.STD, far: { link: 'far' } }, { links: { far: { kind: 'repo', title: 'Another repo', remote: path.join(P.base, 'far.git') } } });
    P.hand('api-10-good', { components: ['api', 'web'], touches: ['api/g.rb', 'web/g.js'] });
    P.hand('api-11-ghost', { components: ['api', 'ghost'], touches: ['api/a.rb'] });
    P.hand('api-12-out', { components: ['api', 'web'], touches: ['api/b.rb', 'web/b.js', 'ops/b.sh'] });
    P.hand('api-13-idle', { components: ['api', 'web'], touches: ['api/c.rb'] });
    P.hand('web-14-prefix', { components: ['api', 'web'], touches: ['api/d.rb', 'web/d.js'] });
    P.hand('api-15-build', { components: ['api', 'web'], touches: ['api/e.rb', 'web/e.js'], kind: 'build' });
    P.hand('api-16-far', { components: ['api', 'far'], touches: ['api/f.rb'] });
    P.hand('api-17-swap', { components: ['api', 'web'], touches: ['api/h.rb', 'web/h.js'] });
    P.handSet('api-17-swap', { components: ['web', 'api'] });
    P.hand('api-ops-30-near', { components: ['api-ops', 'web'], touches: ['api/i.rb', 'web/i.js'] });
    P.handSet('api-ops-30-near', { components: ['api', 'web'] });
    P.hand('api-18-wide', { components: ['api', 'web'], touches: ['api/i.rb', 'web/i.js'], touches_components: ['ops'] });
    P.hand('web-19-both', { component: 'web', touches: ['web/j.js', 'api/j.rb'] });
    P.handSet('web-19-both', { components: ['web', 'api'] });
    P.hand('api-20-kit', { components: ['api', 'home'], touches: ['api/k.rb'] });
    P.hand('api-22-nolead', { components: ['api', 'web'], touches: ['web/m.js'] });
    P.handFeature('runners', [{ id: 'RUN-S1', text: 'every runner is capped' }]);
    P.hand('api-21-story', { components: ['api', 'web'], touches: ['api/l.rb', 'web/l.js'], feature: 'runners', serves: ['RUN-S1'] });
    const out = P.validate();
    const says = (name, re) => t.test(name, () => assert.match(out, re));
    await t.test('a good one: nothing said', () => assert.doesNotMatch(out, /api-10-good: /));
    await says('each is declared', /api-11-ghost: component "ghost" is not declared/);
    await says('a touch in no named line', /api-12-out: touches "ops\/b\.sh" lies in ops's line, not api's or web's \(.*name every component in components on a chore, spike or fix/);
    await t.test('a touch in a named line is fine', () => assert.doesNotMatch(out, /api-12-out: touches "(api|web)/));
    await says('a named component with no touch', /api-13-idle: names component "web", but no touch lies in its line/);
    await says('the first with no touch', /api-22-nolead: names component "api", but no touch lies in its line/);
    await says('the id starts with the first', /web-14-prefix: id must start with its first component "api-"/);
    await says('a kind it isn\'t for', /api-15-build: components is for chore, spike and fix tickets/);
    await says('one repo', /api-16-far: component "far" is in another repo than api/);
    await says('a hand-written set that swaps the first', /api-17-swap: id must start with its first component "web-"/);
    await says('one that swaps it for a name the id starts with too', /api-ops-30-near: components now starts with "api", not "api-ops"/);
    await says('never with touches_components', /api-18-wide: touches_components goes with component, never with components/);
    await says('never both', /web-19-both: has both component and components/);
    await says('a story it serves spans its components', /story RUN-S1 spans api, web but has no integration ticket/);
    await says('a reserved one', /tickets api-20-kit: component "home" is reserved/);
  } finally { P.done(); }
});

test('A6 the writer', async (t) => {
  const P = project('writer');
  try {
    const no = (name, id, o, why) => t.test(name, () => { const r = P.add(id, o); assert.notEqual(r.status, 0, `${id} is refused`); assert.match(r.err, why); });
    const set = (id, o) => P.run(P.old, ['ticket', 'set', id, '--json', JSON.stringify(o)], SUP);
    await t.test('two or more are taken', () => { const r = P.add('api-20-ok', { components: ['api', 'web'] }); assert.equal(r.status, 0, r.err); });
    await t.test('a spike is taken too', () => { const r = P.add('api-41-spike', { components: ['api', 'web'], kind: 'spike' }); assert.equal(r.status, 0, r.err); });
    await t.test('a fix is a good line too, and validate takes it', () => {
      P.hand('api-42-fix', { components: ['api', 'web'], kind: 'fix' });
      const check = P.run(P.old, ['log-check']);
      assert.equal(check.status, 0, `log-check: ${check.out} ${check.err}`);
      assert.doesNotMatch(P.validate(), /api-42-fix: components is for/);
    });
    await no('both', 'api-21-both', { component: 'api', components: ['api', 'web'] }, /a ticket has one of component and components/);
    await no('neither', 'api-22-neither', {}, /a ticket has one of component and components/);
    await no('one', 'api-23-one', { components: ['api'] }, /components needs at least 2/);
    await no('one twice', 'api-24-twice', { components: ['api', 'api'] }, /components names an item more than once/);
    await no('a kind it isn\'t for', 'api-25-build', { components: ['api', 'web'], kind: 'build' }, /components is for chore, spike and fix tickets/);
    await no('with touches_components', 'api-26-wide', { components: ['api', 'web'], touches_components: ['ops'] }, /touches_components goes with component, never with components/);
    await no('a reserved one', 'api-27-home', { components: ['api', 'home'] }, /component "home" is reserved/);
    await t.test('set: the list may grow', () => { const r = set(MULTI, { components: ['api', 'web', 'ops', 'docs'] }); assert.equal(r.status, 0, r.err); });
    await t.test('set: the first can\'t be swapped', () => assert.match(set(MULTI, { components: ['web', 'api'] }).err, /keeps its first component, api/));
    await t.test('set: the first can\'t be dropped', () => assert.match(set(MULTI, { components: ['web', 'ops'] }).err, /keeps its first component, api/));
    await t.test('set: one component doesn\'t become several', () => assert.match(set('web-02-label', { components: ['web', 'api'] }).err, /supersede it/));
    await t.test('set: no kind it isn\'t for', () => assert.match(set(MULTI, { kind: 'build' }).err, /has components, which is for chore, spike and fix/));
    await t.test('set: one a hand wrote wrong can still be superseded', () => {
      P.hand('api-28-build', { components: ['api', 'web'], kind: 'build' });
      P.hand('api-29-wide', { components: ['api', 'web'], touches_components: ['ops'] });
      assert.match(set('api-28-build', { components: ALL }).err, /has components, which is for chore, spike and fix/, 'a longer list on a wrong kind');
      assert.match(set('api-29-wide', { components: ALL }).err, /has components: touches_components goes with component/, 'a longer list beside touches_components');
      for (const id of ['api-28-build', 'api-29-wide']) { const r = set(id, { superseded_by: MULTI }); assert.equal(r.status, 0, `${id}: ${r.err}`); }
    });
    await t.test('set: no touches_components', () => assert.match(set(MULTI, { touches_components: ['ops'] }).err, /has components: touches_components goes with component/));
  } finally { P.done(); }
});

test('A7 check-ticket and merge: the footprint', async (t) => {
  const P = project('footprint');
  try {
    write(path.join(P.base, 'body.md'), '## One-way doors\n\nNone.\n');
    const work = (id, o, files) => {
      P.hand(id, o);
      const w = path.join(P.old, '.worktrees', id);
      P.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], P.old);
      for (const f of files) write(path.join(w, f), 'x\n');
      P.g(['add', '-A'], w);
      P.g(['commit', '-qm', `${id}: work`], w);
      return w;
    };
    const check = (id, o, files) => { const w = work(id, o, files); return P.run(P.old, ['check-ticket', id, '--sha', P.g(['rev-parse', 'HEAD'], w), '--title', `${id}: work`, '--body-file', path.join(P.base, 'body.md')]).out; };
    const touches = ['api/r.rb', 'web/r.js', 'ops/r.sh'];
    await t.test('files in every named line pass', () => { const out = check('api-31-in', { components: ALL, touches }, touches); assert.match(out, /spec\.md missing/, 'it was checked'); assert.doesNotMatch(out, /outside the line|outside touches/); });
    await t.test('a file in no named line', () => assert.match(check('api-32-off', { components: ['api', 'web'], touches }, touches), /changes files outside the line of api, web: ops\/r\.sh \(ops's line\)/));
    await t.test('a named component with no touch opens nothing', () => assert.match(check('api-33-idle', { components: ['api', 'web'], touches: ['api/r.rb'] }, ['api/r.rb', 'web/r.js']), /changes files outside touches: web\/r\.js/));
    await t.test('a kind it isn\'t for: refused, and its line is the first one\'s alone', () => {
      const out = check('api-34-build', { components: ALL, touches, kind: 'build' }, touches);
      assert.match(out, /components is for chore, spike and fix tickets; this build ticket's line is api's alone/);
      assert.match(out, /changes files outside the line of api: /);
    });
    const moved = (id, o, list) => { const w = work(id, o, touches); P.handSet(id, { components: list }); return P.run(P.old, ['check-ticket', id, '--sha', P.g(['rev-parse', 'HEAD'], w), '--title', `${id}: work`, '--body-file', path.join(P.base, 'body.md')]).out; };
    await t.test('a hand-written set that converts one component is refused, and opens one line', () => {
      const out = moved('api-36-conv', { component: 'api', touches }, ALL);
      assert.match(out, /has both component and components: a ticket has one of the two/);
      assert.match(out, /changes files outside the line of api: /);
    });
    await t.test('a hand-written set that swaps the first is refused, and opens one line', () => {
      const out = moved('api-37-swap', { components: ALL, touches }, ['web', 'api', 'ops']);
      assert.match(out, /its id starts with another component than its first, web/);
      assert.match(out, /changes files outside the line of web: /);
    });
    await t.test('a set that swaps the first for a name the id starts with too is refused, and opens one line', () => {
      const out = moved('api-ops-39-near', { components: ['api-ops', 'web'], touches }, ALL);
      assert.match(out, /its id starts with another component than its first, api/);
      assert.match(out, /changes files outside the line of api: /);
    });
    await t.test('a new line whose first isn\'t the one its id starts with is refused, and opens that one\'s line', () => {
      const out = check('api-51-lead', { components: ['web', 'api'], touches }, touches);
      assert.match(out, /its id starts with another component than its first, web/);
      assert.match(out, /changes files outside the line of web: /);
    });
    await t.test('a hand-written set that drops the first is refused', () => assert.match(moved('api-38-drop', { components: ALL, touches }, ['web', 'ops']), /its id starts with another component than its first, web/));
    await t.test('merge records the refusal on each named component', () => {
      const w = work('api-35-sign', { components: ['api', 'web'], touches }, touches);
      P.g(['push', '-q', 'origin', 'ticket/api-35-sign'], w);
      write(path.join(P.old, 'docs/devteam/run/pr/ticket/api-35-sign.md'), '# api-35-sign: work\n\n## One-way doors\n\nNone.\n');
      for (let i = 0; i < 2; i++) assert.match(P.run(P.old, ['merge', 'api-35-sign', '--dry-run'], SUP).out, /outside the line of api, web/);
      const signs = json(P.ok(P.old, ['log', '--type', 'observation', '--json'])).filter((o) => o.kind === 'footprint-refusal');
      assert.deepEqual(signs.map((o) => o.subject), ['api', 'web']);
      const sha = P.g(['rev-parse', 'HEAD'], w);
      assert.deepEqual(signs.map((o) => o.source_key), [`footprint:api-35-sign:${sha}:api`, `footprint:api-35-sign:${sha}:web`]);
    });
    await t.test('a ticket with one component keeps its one key', () => {
      const w = work('web-40-one', { component: 'web', touches }, touches);
      P.g(['push', '-q', 'origin', 'ticket/web-40-one'], w);
      write(path.join(P.old, 'docs/devteam/run/pr/ticket/web-40-one.md'), '# web-40-one: work\n\n## One-way doors\n\nNone.\n');
      assert.match(P.run(P.old, ['merge', 'web-40-one', '--dry-run'], SUP).out, /outside the line of web/);
      const signs = json(P.ok(P.old, ['log', '--type', 'observation', '--json'])).filter((o) => o.kind === 'footprint-refusal' && o.refs?.includes('web-40-one'));
      assert.deepEqual(signs.map((o) => [o.subject, o.source_key]), [['web', `footprint:web-40-one:${P.g(['rev-parse', 'HEAD'], w)}`]]);
    });
  } finally { P.done(); }
});

test('A8 its worker gets every component\'s lessons', () => {
  const P = project('lessons');
  try {
    for (const c of ['web', 'ops']) {
      const id = P.sup(['knowledge', 'add', '--kind', 'fact', '--scope', `component:${c}`, '--statement', `the ${c} runner reads its cap from its own file`]).match(/k-\S+/)[0];
      P.sup(['knowledge', 'set', id, '--status', 'accepted']);
    }
    const text = P.ok(P.old, ['prompt', 'worker', MULTI], SUP);
    for (const c of ['web', 'ops']) assert.match(text, new RegExp(`the ${c} runner reads its cap`));
  } finally { P.done(); }
});

const componentsOf = () => piece(COMPONENTS_OF, '\n', {}, 'componentsOf');

test('A9 a reader that knows one component has the first, and the log never gets it', async (t) => {
  await t.test('a ticket with one comes out the very object the log gave', () => {
    const one = { id: 'web-02-label', component: 'web' }, several = { id: MULTI, components: ALL };
    const tickets = piece('const tickets = ', '\n', { memo: (_, f) => f(), logObjects: () => [one, several] }, 'tickets')();
    assert.equal(tickets.get('web-02-label'), one);
    assert.equal(tickets.get(MULTI).component, 'api');
    assert.ok(!('component' in several), 'the log\'s own object is left alone');
  });
  await t.test('a ticket with none is read as it was', () => assert.deepEqual([...componentsOf()({ id: 'x' })], [undefined]));
  await t.test('its repo is the first one\'s, from the log\'s own object too', () => {
    const link = piece('const repoOfTicketLink = ', '\n', { componentsOf: componentsOf(), componentLink: (c) => `the repo of ${c}`, committedComponents: () => ({}) }, 'repoOfTicketLink');
    assert.equal(link({ id: MULTI, components: ALL }), 'the repo of api');
  });
  await t.test('a research spike counts, from the log\'s own object too', () => {
    const is = piece('const isResearchSpike = ', '\n};\n', { componentsOf: componentsOf() }, 'isResearchSpike');
    assert.equal(is({ id: 'api-07-research-models', kind: 'spike', components: ALL }), true);
  });
  const P = project('lead');
  try {
    await t.test('a set of another field writes no component, and log-check passes', () => {
      P.sup(['ticket', 'set', MULTI, '--json', '{"notes":"said again"}']);
      const lines = cliRead(fs.readFileSync, fs, path.join(P.old, 'docs/devteam/run/log/supervisor-2026-12.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.type === 'ticket' && l.id === MULTI);
      assert.equal(lines.length, 2);
      assert.ok(lines.every((l) => !('component' in l)));
      assert.equal(P.run(P.old, ['log-check']).status, 0);
      assert.ok(!('component' in json(P.ok(P.old, ['ticket', 'show', MULTI]))));
    });
    await t.test('metrics counts it, by its first', () => {
      P.lines({ ...P.STD, api: { ...P.STD.api, shared: true } });
      for (const n of [41, 42, 43]) P.hand(`api-${n}-x`, { components: ['api', 'web'], touches: [`api/${n}.rb`, `web/${n}.js`], at: new Date(Date.now() - 60000).toISOString() });
      const f = json(P.ok(P.old, ['metrics', '--json'])).findings.find((x) => x.kind === 'line-pressure' && x.subject === 'api');
      assert.match(f?.detail ?? '', /[34] tickets planned against the shared component/);
    });
  } finally { P.done(); }
});

test('A10 what one name is copied from', async (t) => {
  const several = { id: MULTI, component: 'api', components: ALL };
  await t.test('an incident\'s suggested lesson is the project\'s', () => {
    const scope = { logObjects: () => [], liveDecision: () => true, fixedIncidents: () => [{ p: { id: 'p-1', title: 'x' }, resolved_at: '2026-12-01T00:00:00Z', outcome: { id: 'o-1', refs: [MULTI] } }], logGet: () => null, incidentDecisions: () => [], tickets: () => new Map([[MULTI, several]]), shq: String, DAY: 86400000 };
    assert.match(piece('function incidentDebt(', '\n}\n', scope, 'incidentDebt')()[0].explain[0], /--scope project /);
  });
  await t.test('a planner\'s numbers pass over a planned one whose first name ends in a number', () => {
    const scope = { tickets: () => new Map(), idBlocks: () => [], inFlightPlanTickets: () => [{ id: 'app-10-57-x', components: ['app-10', 'web'] }], componentsOf: componentsOf(), ticketNumber: piece('function ticketNumber(', '\n}\n', {}, 'ticketNumber') };
    assert.equal(piece('function reserveIdBlock(', '\n}\n', scope, 'reserveIdBlock')('f', 20).from, 58);
  });
  const P = project('copied');
  try {
    await t.test('a worker\'s link is proposed for each component', () => {
      P.ok(P.old, ['observe-link', '--url', 'https://r.example.com/runners', '--title', 'Runner docs', '--for', 'all'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: MULTI });
      const text = P.ok(P.old, ['orient', '--json'], SUP);
      for (const c of ALL) assert.match(text, new RegExp(`component:${c}`));
    });
    await t.test('a job proposed from repeated chores leaves the component to fill', () => {
      for (const n of [51, 52, 53]) P.hand(`api-${n}-again`, { title: 'Raise every runner cap again now', components: ['api', 'web'], touches: [`api/${n}.rb`, `web/${n}.js`] });
      assert.match(P.ok(P.old, ['orient'], SUP), /<the one component it is in>/);
    });
  } finally { P.done(); }
});

test('A11 released once a release of every component holds it', () => {
  const P = project('release');
  try {
    P.lines({ ...P.STD, api: { ...P.STD.api, release: { tag: 'api/v*' } }, web: { ...P.STD.web, release: { tag: 'api/v*' } }, ops: { ...P.STD.ops, release: { tag: 'ops/v*' } } });
    write(path.join(P.old, 'api/runner.yml'), 'cap: 2\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', `${MULTI}: the cap`], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    const stage = () => json(P.ok(P.old, ['status', '--json'])).tickets.find((r) => r.id === MULTI).stage;
    P.g(['tag', 'api/v1.0.0'], P.old);
    assert.equal(stage(), 'merged', "ops's release doesn't hold it yet");
    const progress = () => json(P.ok(P.old, ['dashboard-data'], SUP)).progress;
    assert.equal(progress().tickets.find((x) => x.id === MULTI).released_in, null, 'nor does progress say so');
    write(path.join(P.old, 'ops/later.sh'), 'later\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'later'], P.old);
    P.g(['push', '-q', 'origin', 'main'], P.old);
    P.g(['tag', 'ops/v1.0.0'], P.old);
    assert.equal(stage(), 'released');
    const { changelog, tickets } = progress();
    assert.equal(tickets.find((x) => x.id === MULTI).released_in, 'api/v1.0.0', 'named by the first');
    assert.deepEqual(changelog.releases.map((r) => r.tag).sort(), ['api/v1.0.0', 'ops/v1.0.0'], 'and the changelog has both');
  } finally { P.done(); }
});
