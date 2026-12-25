import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json } from './lib/kit.mjs';
import { findings, fixture, UNDER } from './lib/recovery-fixture.mjs';
import { IDLE, acts, heldFor, idleOut, setting, suspended, tick, waiting } from './lib/kit-1205-suspend-idle-sessions.mjs';

test('a line the kit typed into the pane a moment ago keeps its window, though the pane still reads idle', { skip: !hasTmux }, () => {
  const F = fixture('suspend-typed');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    // what typeNow records right after its keys, before the agent echoes anything
    const sent = path.join(F.root, 'docs/devteam/run/sent');
    fs.mkdirSync(sent, { recursive: true });
    fs.writeFileSync(path.join(sent, `${encodeURIComponent(`${F.session}:demo-01-a`)}.json`), JSON.stringify({ text: '[devteam ruling m-1 from supervisor] go', at: new Date().toISOString() }));
    tick(F);
    assert.equal(suspended(F).length, 0, 'just typed into: not suspended');
    assert.ok(F.windows().includes('demo-01-a'));
  } finally { F.done(); }
});

// a worker that has waited on the supervisor's word for three hours, its window open
const longWaiting = (F, id) => {
  const at = new Date(Date.now() - 3 * 3600000).toISOString();
  F.worker(id, { started: false, at });
  F.logLine(id, { type: 'phase', from: null, to: 'starting' }, at);
  F.logLine(id, { type: 'phase', from: 'starting', to: 'awaiting-word' }, at);
  return F.agent(id, IDLE);
};

test('a suspended session waiting on the supervisor still counts as running: no fleet-idle once it is suspended', { skip: !hasTmux }, () => {
  const F = fixture('suspend-fleet-idle');
  try {
    setting(F, 60);
    longWaiting(F, 'demo-01-a');
    idleOut();
    const kinds = () => json(F.run(['metrics', '--json'], UNDER(F)).stdout).findings.map((f) => f.kind);
    assert.ok(!kinds().includes('fleet-idle'), 'its window open: a wait on the supervisor, not an idle fleet');
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    assert.ok(!kinds().includes('fleet-idle'), `suspended, still waiting on the supervisor: ${JSON.stringify(kinds())}`);
  } finally { F.done(); }
});

test('stale-worker on a suspended session: said while no line is held to wake it, quiet once one is', { skip: !hasTmux }, () => {
  const F = fixture('suspend-stale');
  try {
    setting(F, 60);
    longWaiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    // the word came some other way and it is back in build, silent an hour, with nothing sent to it
    F.logLine('demo-01-a', { type: 'phase', from: 'awaiting-word', to: 'build' }, new Date(Date.now() - 3600000).toISOString());
    const stale = () => findings(F).find((f) => f.kind === 'stale-worker' && f.subject === 'demo-01-a');
    assert.match(JSON.stringify(stale() ?? null), /it is suspended with no line held to wake it/);
    // its move: a line resumes it, not a resume by hand
    const move = F.run(['moves']).stdout.split('\n').find((l) => l.includes('demo-01-a') || l.includes('Send it its next step'));
    assert.match(F.run(['moves']).stdout, /Send it its next step \(suspended: the line you send resumes it\)/, move);
    assert.doesNotMatch(F.run(['moves']).stdout, /Resume the worker/);
    F.run(['send', 'demo-01-a', 'carry on']);
    assert.equal(stale(), undefined, 'a line held for it wakes it: not stale');
  } finally { F.done(); }
});

test('a suspend is not one of the supervisor\'s own calls: the autonomy score does not count it', { skip: !hasTmux }, () => {
  const F = fixture('suspend-calls');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    const alone = () => { const d = json(F.run(['dashboard-data']).stdout); return d.autonomy.decisions.this_week.alone; };
    const before = alone();
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    assert.equal(alone(), before, 'decided alone: unchanged by the tick\'s suspend');
  } finally { F.done(); }
});

test('a suspended session whose worktree is gone is ended, its held line let go and said in the log; a later line is not promised a resume', { skip: !hasTmux }, () => {
  const F = fixture('suspend-no-worktree');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    F.run(['send', 'demo-01-a', 'the word: go ahead', '--kind', 'ruling']);
    assert.equal(heldFor(F, 'demo-01-a').length, 1);
    fs.rmSync(path.join(F.root, '.worktrees', 'demo-01-a'), { recursive: true, force: true });
    const said = tick(F);
    assert.match(said, /ended demo-01-a: it was suspended and its worktree is gone/);
    assert.ok(acts(F).some((a) => /^ended worker demo-01-a: suspended, and its worktree is gone/.test(a.what)), 'one ended act');
    assert.equal(heldFor(F, 'demo-01-a').length, 0, 'its held line let go');
    const dropped = json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'held-dropped');
    assert.match(JSON.stringify(dropped), /the word: go ahead/);
    assert.deepEqual(F.relaunched(), []);
    assert.doesNotMatch(F.run(['status']).stdout, /suspended:/);
    assert.ok(!findings(F).some((f) => f.kind === 'suspended-not-woken'));
    const again = F.run(['send', 'demo-01-a', 'are you there']);
    assert.doesNotMatch(again.stderr, /session is suspended/);
    assert.match(again.stderr, /not delivered/);
  } finally { F.done(); }
});
