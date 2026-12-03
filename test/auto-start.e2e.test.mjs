// Auto-start (auto_start_ready, supervisor.md §5) end to end on a fleet: auto-start-tick starts a
// ready ticket as worker <id> would, with a for: auto-start act that says why, only with the setting
// on and room under the memory ceiling; wait wakes once on room freed, and says what was started;
// fleet status says whether it is on; worker --for auto-start refuses what the rules rule out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, hasTmux } from './lib/kit.mjs';

const G = 1024 ** 3;
const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('auto-start: off starts nothing; on, a stable ready ticket starts once there is room, and wait says so', { skip: !hasTmux && 'no tmux' }, () => {
  const F = fleetFixture('auto-start');
  const { old, ok, run } = F;
  const cg = fs.mkdtempSync(path.join(F.base, 'cgroup-'));
  const use = (inUse, max = 48 * G) => {
    fs.writeFileSync(path.join(cg, 'memory.max'), `${max}\n`);
    fs.writeFileSync(path.join(cg, 'memory.current'), `${Math.round(inUse + G)}\n`);
    fs.writeFileSync(path.join(cg, 'memory.stat'), `anon ${Math.round(inUse)}\nfile ${G}\n`);
  };
  // 12 CPUs by the cgroup's cpu.max, and a load average the test sets (/proc/loadavg's form)
  fs.writeFileSync(path.join(cg, 'cpu.max'), '1200000 100000\n');
  const loadFile = path.join(F.base, 'loadavg');
  const load = (five) => fs.writeFileSync(loadFile, `${five} ${five} ${five} 3/900 12345\n`);
  load(6);
  const M = { ...SUP, DEVTEAM_CGROUP: cg, DEVTEAM_MEMINFO: path.join(F.base, 'none'), DEVTEAM_LOADAVG: loadFile };
  const ticket = (id, extra = {}) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], ...extra })], SUP);
  const settings = (patch) => {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    const text = fs.readFileSync(sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), ...patch }, null, 2)));
  };
  const stateFile = path.join(old, 'docs/devteam/run/auto-start.json');
  const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  // the tick's clocks, moved back: every ready ticket seen ready on every tick for 10 minutes
  const age = () => { const s = state(); for (const t of Object.values(s.tickets)) { t.first -= 10 * 60000; } fs.writeFileSync(stateFile, JSON.stringify(s)); };
  const autoActs = () => json(ok(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && a.for === 'auto-start');
  try {
    ticket('ch-01-a');
    ticket('ch-02-b');
    ticket('ch-03-c', { depends_on: ['ch-01-a'] });
    ok(old, ['ticket', 'hold', 'ch-02-b', '--reason', 'the owner wants to see the first', '--for', 'ch-01-a', '--whole', 'it is one change'], SUP);
    // the holds above are the supervisor's: back-date them past the quiet time
    const logDir = path.join(old, 'docs/devteam/run/log');
    const back = new Date(Date.now() - 20 * 60000).toISOString();
    for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
      const p = path.join(logDir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l ? JSON.stringify({ ...JSON.parse(l), at: back }) : l)).join('\n'));
    }
    // off (the default): fleet status says so, and a tick starts nothing even with room
    use(20 * G);
    assert.match(ok(old, ['fleet', 'status', '--no-fetch'], SUP), /^auto-start: off \(the supervisor starts every ticket\)$/m);
    ok(old, ['auto-start-tick'], M); age();
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    assert.equal(autoActs().length, 0);
    assert.equal(state().idle, 'auto_start_ready is off');
    assert.match(run(old, ['worker', 'ch-01-a', '--for', 'auto-start', '--why', 'x'], M).err, /auto-start: auto_start_ready is off; nothing was started/);

    settings({ auto_start_ready: 'when-freed' });
    assert.match(ok(old, ['fleet', 'status', '--no-fetch'], SUP), /^auto-start: on, when-freed/m);
    // when-freed: ch-01-a never waited for room, so nothing starts
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    assert.equal(autoActs().length, 0);
    // memory over the ceiling: it waits for room, and the supervisor isn't woken yet
    use(40 * G);
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    assert.equal(state().blocked, true);
    // memory back under while the load is at its default ceiling (1.5 x 12 CPUs): no room freed, nothing starts
    use(33 * G);
    load(18);
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    assert.equal(state().blocked, true);
    assert.match(state().blocked_why, /^load 18\.0 \(5-minute average\), at or over auto_start_max_load 18/);
    load(6);
    // memory back under: room freed, ch-01-a starts (it waited), never the held one or the one whose dep isn't merged
    use(33 * G);
    const said = ok(old, ['auto-start-tick'], M);
    assert.match(said, /^auto-start: started ch-01-a: ready 1\d min, after it waited for room; 1\/no cap workers with it; load 6\.0, under 18; memory at 69%, under its 80% ceiling$/m);
    assert.match(said, /^auto-start: room freed: 1 ready; started ch-01-a$/m);
    const [a] = autoActs();
    assert.match(a.what, /^made worker ch-01-a in \S+, by the kit's auto-start: ready 1\d min, after it waited for room/);
    assert.deepEqual(a.refs, ['ch-01-a']);
    assert.ok(fs.existsSync(path.join(old, '.worktrees/ch-01-a')));
    // wait wakes on it once, says why and what was started. The stand-in agent (true) has exited, a
    // high finding that wakes first: the room wake waits behind it, unreported, for the next wait
    const W = { ...M, DEVTEAM_TEST_WAIT_CYCLE_MS: '2000' };
    assert.match(ok(old, ['wait', '--minutes', '1'], W), /agent-exited ch-01-a/);
    ok(old, ['ack', 'agent-exited', 'ch-01-a', '--reason', 'the test stand-in agent exits at once'], SUP);
    const w = ok(old, ['wait', '--minutes', '1'], W);
    assert.match(w, /^room freed: 1 ready; auto-start started ch-01-a:$/m);
    assert.match(w, /^ {2}auto-start started ch-01-a: ready .*; park it if it shouldn't run/m);
    // reported once: the next wait has nothing of it
    assert.doesNotMatch(ok(old, ['wait', '--minutes', '1'], W), /room freed|auto-start started/);
    // the next tick starts nothing more: one start, and only the rules allow
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    assert.equal(autoActs().length, 1);
    // by hand: refused while the supervisor's own act is fresh, for a held ticket, and for one already started
    assert.match(run(old, ['worker', 'ch-02-b', '--for', 'auto-start', '--why', 'x'], M).err, /auto-start: ch-02-b is not on ready's list/);
    assert.match(run(old, ['worker', 'ch-01-a', '--for', 'auto-start', '--why', 'x'], M).err, /auto-start: ch-01-a is not on ready's list/);
    assert.match(run(old, ['worker', 'ch-01-a', '--for', 'other', '--why', 'x'], M).err, /--for takes auto-start/);
  } finally { F.done(); }
});
