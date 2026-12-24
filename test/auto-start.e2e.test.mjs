// Auto-start (auto_start_ready, supervisor.md §5) end to end on a fleet: auto-start-tick starts a
// ready ticket as worker <id> would, with a for: auto-start act that says why, only with the setting
// on and room under the memory ceiling; wait wakes once on room freed, and says what was started;
// fleet status says whether it is on; worker --for auto-start refuses what the rules rule out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, hasTmux, until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const G = 1024 ** 3;
const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('auto-start: off starts nothing; on, a stable ready ticket starts once there is room, and wait says so', { skip: !hasTmux && 'no tmux' }, async () => {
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
  const M = { ...SUP, DEVTEAM_CGROUP: cg, DEVTEAM_MEMINFO: path.join(F.base, 'none'), DEVTEAM_LOADAVG: loadFile, DEVTEAM_HOST_CPUS: '12' };
  const ticket = (id, extra = {}) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], ...extra })], SUP);
  const settings = (patch) => {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), ...patch }, null, 2)));
  };
  const stateFile = path.join(old, 'docs/devteam/run/auto-start.json');
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, stateFile, 'utf8'));
  // the tick's clocks, moved back: every ready ticket seen ready on every tick for 10 minutes
  const age = () => { const s = state(); for (const t of Object.values(s.tickets)) { t.first -= 10 * 60000; } fs.writeFileSync(stateFile, JSON.stringify(s)); };
  const autoActs = () => json(ok(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && a.for === 'auto-start');
  try {
    ticket('ch-01-a');
    ticket('ch-02-b');
    ticket('ch-03-c', { depends_on: ['ch-01-a'] });
    ticket('ch-04-d');
    ticket('ch-05-e', { touches: ['ch/ch-04-d/**'] });
    ok(old, ['ticket', 'hold', 'ch-02-b', '--reason', 'the owner wants to see the first', '--for', 'ch-01-a', '--whole', 'it is one change'], SUP);
    ok(old, ['ticket', 'hold', 'ch-04-d', '--reason', 'kept for the quiet-rule checks below', '--for', 'ch-01-a', '--whole', 'it is one change'], SUP);
    ok(old, ['ticket', 'hold', 'ch-05-e', '--reason', 'kept for the quiet-rule checks below', '--for', 'ch-01-a', '--whole', 'it is one change'], SUP);
    // the log so far, back-dated past the quiet time (the holds above are the supervisor's moves)
    const logDir = path.join(old, 'docs/devteam/run/log');
    const backdate = () => {
      const back = new Date(Date.now() - 20 * 60000).toISOString();
      for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
        const p = path.join(logDir, f);
        fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => (l ? JSON.stringify({ ...JSON.parse(l), at: back }) : l)).join('\n'));
      }
    };
    backdate();
    // off (the default): fleet status says so, and a tick reads nothing, writes nothing and starts nothing
    use(20 * G);
    assert.match(ok(old, ['fleet', 'status', '--no-fetch'], SUP), /^auto-start: off \(the supervisor starts every ticket\)$/m);
    assert.equal(ok(old, ['auto-start-tick'], M), '');
    assert.equal(autoActs().length, 0);
    assert.ok(!fs.existsSync(stateFile), 'off: no auto-start state');
    assert.match(run(old, ['worker', 'ch-01-a', '--for', 'auto-start', '--why', 'x'], M).err, /auto-start: auto_start_ready is off; nothing was started/);

    settings({ auto_start_ready: 'when-freed' });
    assert.match(ok(old, ['fleet', 'status', '--no-fetch'], SUP), /^auto-start: on, when-freed/m);
    // when-freed: ch-01-a never waited for room, so nothing starts
    ok(old, ['auto-start-tick'], M); age();
    assert.equal(state().idle, 'no ready ticket has been ready and stable with room');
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
    assert.match(state().blocked_why, /^load 18\.0 \(5-minute average\), not 10% under auto_start_max_load 18/);
    load(6);
    // memory back under: room freed, ch-01-a starts (it waited), never the held one or the one whose dep isn't merged
    use(33 * G);
    const said = ok(old, ['auto-start-tick'], M);
    assert.match(said, /^auto-start: starting ch-01-a: ready 1\d min, after it waited for room; 1\/no cap workers with it; load 6\.0, under 18; memory at 69%, under its 80% ceiling$/m);
    // nothing ready besides the start: no room-freed wake, its started wake follows
    assert.match(said, /^auto-start: room freed; starting ch-01-a, the one ready ticket$/m);
    // the start runs detached from the tick; the next tick, once its act is in, says it started
    await until(() => autoActs().length === 1, 'the detached start of ch-01-a');
    await until(() => !fs.readdirSync(path.join(old, 'docs/devteam/run/starting')).length, 'its start to finish');
    assert.match(ok(old, ['auto-start-tick'], M), /^auto-start: started ch-01-a: ready 1\d min/m);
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
    assert.match(w, /^auto-start started ch-01-a:$/m);
    assert.doesNotMatch(w, /room freed/);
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

    // The supervisor's moves, read from the log: a fresh release, a fresh hold and a fresh start of its
    // own each hold auto-start back; with them back-dated, the same start goes
    const quiet = /auto-start: the supervisor started, ended, held or released something in the last few minutes; nothing was started/;
    settings({ auto_start_ready: 'always' });
    backdate();
    ok(old, ['ticket', 'release', 'ch-04-d'], SUP);
    assert.match(run(old, ['worker', 'ch-04-d', '--for', 'auto-start', '--why', 'x'], M).err, quiet, 'a fresh release');
    backdate();
    ok(old, ['ticket', 'hold', 'ch-03-c', '--reason', 'r', '--for', 'ch-01-a', '--whole', 'it is one change'], SUP);
    assert.match(run(old, ['worker', 'ch-04-d', '--for', 'auto-start', '--why', 'x'], M).err, quiet, 'a fresh hold');
    backdate();
    // A start in flight, before its phase line or act (the supervisor's worker <id> in its worktree_setup):
    // its marker counts it as running, a slot under max_active_tickets and touching its files, and as
    // the supervisor's move now. ch-02-b (held, so off ready's list) takes the slot; ch-05-e the files.
    const starting = path.join(old, 'docs/devteam/run/starting');
    fs.mkdirSync(starting, { recursive: true });
    const flying = (id) => fs.writeFileSync(path.join(starting, `${id}.json`), JSON.stringify({ name: id, role: 'worker', id, by: 'supervisor', at: new Date().toISOString(), pid: process.pid }));
    // max_active_tickets applies as on main (an askable setting), so it is committed and pushed there
    const onMain = (patch) => { settings(patch); F.g(['commit', '-qm', 'cap', '--', 'docs/devteam/project/settings.md'], old); F.g(['push', '-q', 'origin', 'main'], old); };
    const n = json(ok(old, ['ready', '--json'], SUP)).active.length;
    onMain({ auto_start_ready: 'always', max_active_tickets: n + 1 });
    flying('ch-02-b');
    assert.match(run(old, ['worker', 'ch-04-d', '--for', 'auto-start', '--why', 'x'], M).err, new RegExp(`auto-start: ${n + 1}/${n + 1} workers, at max_active_tickets; nothing was started`), 'the start in flight takes the last slot');
    fs.rmSync(path.join(starting, 'ch-02-b.json'));
    onMain({ auto_start_ready: 'always', max_active_tickets: null });
    flying('ch-05-e');
    assert.match(run(old, ['worker', 'ch-04-d', '--for', 'auto-start', '--why', 'x'], M).err, /auto-start: ch-04-d's touches overlap ch-05-e, still running; nothing was started/, 'and touches its files');
    fs.rmSync(path.join(starting, 'ch-05-e.json'));
    // with no hold or release fresh, the supervisor's own worker <id> (its act) holds it back too
    ticket('ch-06-f');
    backdate();
    ok(old, ['worker', 'ch-06-f'], SUP);
    assert.match(run(old, ['worker', 'ch-04-d', '--for', 'auto-start', '--why', 'x'], M).err, quiet, "the supervisor's own start");
    backdate();
    // the control: nothing fresh, and the same start goes
    ok(old, ['worker', 'ch-04-d', '--for', 'auto-start', '--why', 'the quiet-rule control'], M);
  } finally { F.done(); }
});
