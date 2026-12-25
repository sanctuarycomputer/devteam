// signal tune, the replay's tuning suggestions and signals --tuning (kit-1318, salience-settings@1). signal
// tune writes a signal-tuning decision, from main's value to the one given, and prints the settings chore's
// edit; it refuses what merge's binding (tuningBindingFails, kit-1304) refuses, by the same rules. Each test
// reads its own log (DEVTEAM_RUN), every line written by hand at a set distance before the time the file
// starts, so none asserts a real-clock window. main's settings are committed for each test as it needs them.
// No tmux, no Chrome.
// Run: env -u TMUX node --test --test-concurrency=2 test/signal-tune.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const F = fleetFixture('signal-tune');
after(() => F.done());
const NOW = Date.now(), MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const iso = (t) => new Date(t).toISOString();
const SETTINGS = path.join(F.old, 'docs/devteam/project/settings.md');
const SENSORS = { site: { url: 'https://site.example.test/' }, api: { url: 'https://api.example.test/' } };
// the kit's defaults, as settings gives them when salience is unset
const DEF = JSON.parse(F.ok(F.old, ['settings', '--json'])).salience;
const sal = (o = {}) => ({ ...structuredClone(DEF), ...o });
// main's settings as edit leaves them, committed and pushed
const onMain = (edit) => {
  const text = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8'), m = text.match(/```json devteam\s*\n([\s\S]*?)\n```/), j = JSON.parse(m[1]);
  edit(j);
  fs.writeFileSync(SETTINGS, text.replace(m[1], () => JSON.stringify(j, null, 2)));
  F.g(['commit', '-q', '--allow-empty', '-am', 'settings'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let nth = 0;
const LETTER = { observation: 'o', act: 'a', decision: 'd', question: 'q', turn: 'u', thread: 't' };
// a log of its own (DEVTEAM_RUN), each line as its writer's file holds it
function world(name) {
  const run = path.join(F.old, '.runs', name);
  const dir = path.join(run, 'log');
  const write = (by, o, t) => {
    const file = path.join(dir, `${by}${['supervisor', 'owner'].includes(by) ? `-${iso(t).slice(0, 7)}` : ''}.jsonl`);
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(file, line({ ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, at: iso(t), by }));
  };
  let landings = 0;
  const W = {
    put(by, type, body, t) {
      nth += 1;
      const id = `${LETTER[type]}-${iso(t).slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`;
      write(by, { id, type, op: 'new', ...body }, t);
      return id;
    },
    // a later line on a record (op set), as an owner's correction writes it
    set: (by, type, id, body, t) => write(by, { id, type, op: 'set', ...body }, t),
    // every line in the log, as written
    lines: () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []),
    tunings: () => W.lines().filter((o) => o.type === 'decision' && o.class === 'signal-tuning'),
    // the owner's ask on a key (0.67 alone); o sets its inputs
    ask: (key, t, o = {}) => W.put('owner', 'observation', { source: 'owner', subject: 'app', kind: 'ask', detail: 'make the form one page', source_key: key, ...o }, t),
    explain: (key, t, scope = 'no-action') => W.put('supervisor', 'decision', { class: 'signal-explain', scope, what: `looked at ${key}`, reversible: true, authority: 'constitution', signals: [key] }, t),
    // a thread about a Settings row (or the project), and a turn in it
    thread: (t, row) => W.put('owner', 'thread', { subject: row ? { kind: 'page', view: `#settings?key=${row}`, label: row } : 'project', title: 'a note', status: 'open' }, t),
    turn: (by, thread, t, text = 'Lower the act bar a little.') => W.put(by, 'turn', { thread, text }, t),
    // a signal-tuning decision as signal tune writes it
    decide: (key, from, to, t, extra = {}) => W.put('supervisor', 'decision', { class: 'signal-tuning', what: `tune ${key}`, rationale: 'because', reversible: true, authority: 'constitution', tuning: { key, from, to, ...extra } }, t),
    // a decision merge carried out at t: the settings chore's merge, then the signal-tuning act naming its sha
    carried(key, from, to, t, extra = {}) {
      const d = W.decide(key, from, to, t - HOUR, extra);
      const sha = (++landings).toString(16).padStart(40, 'c');
      const m = W.put('supervisor', 'act', { class: 'merge-chore', what: `merged chore-settings at ${sha}`, refs: ['chore-settings'], reversible: false }, t - 1);
      const a = W.put('supervisor', 'act', { class: 'signal-tuning', decision: d, what: `changed ${key} as ${d} decided, by merging chore-settings at ${sha}`, refs: ['chore-settings', m], reversible: true }, t);
      return { d, a, sha };
    },
    run: (args) => { const r = F.run(F.old, args, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_RUN: run }); return { ...r, text: `${r.out}\n${r.err}` }; },
    tune: (key, to, ...rest) => W.run(['signal', 'tune', key, '--to', JSON.stringify(to), '--because', 'the replay says so', ...rest]),
  };
  return W;
}
// signal tune wrote one decision; refused, it names the rule and writes nothing
const wrote = (W, r, n) => { assert.equal(r.status, 0, `signal tune should write: ${r.text}`); assert.equal(W.tunings().length, n, `${n} signal-tuning decisions`); return W.tunings().at(-1); };
const refused = (W, r, re, n) => { assert.match(r.text, re, `refused naming ${re}`); assert.notEqual(r.status, 0, 'and exits non-zero'); assert.equal(W.tunings().length, n, 'writing nothing'); };
const checkOf = (W, name) => JSON.parse(W.run(['sensor', 'status', '--json']).out.replace(/^[^[]*/, '')).find((s) => s.name === name).check;

test("salience U1: signal tune writes a signal-tuning decision from main's value to the one given, with its reason and evidence, and prints the settings chore's edit", () => {
  onMain((j) => { j.sensors = SENSORS; delete j.salience; delete j.production_sensors; });
  const W = world('u1-writes');
  const ask = W.ask('quiet', NOW - DAY, { clarity: 0.3 });
  const to = sal({ act: 0.4 });
  const r = W.tune('salience', to, '--evidence', ask);
  const d = wrote(W, r, 1);
  assert.deepEqual(d.tuning, { key: 'salience', from: DEF, to, evidence: [ask] }, "from is main's value (unset: the kit's default), to the value given");
  assert.equal(d.by, 'supervisor');
  assert.equal(d.rationale, 'the replay says so');
  assert.match(r.out, new RegExp(`^${d.id}: tune salience: salience\\.act 0\\.45 to 0\\.4$`, 'm'), 'names each value it moves');
  const edit = r.out.split('\n').find((l) => l.startsWith('  "salience": '));
  assert.ok(edit, `prints the settings chore's edit: ${r.out}`);
  assert.deepEqual(JSON.parse(edit.slice('  "salience": '.length)), to, "the edit is the whole value, as merge compares it");
  assert.match(r.out, /^next: .*\.worktrees\/chore-settings.*chore pr settings.*merge --chore settings/m, 'and how it lands');
  // a first mark, from main's {} (the kit's default)
  const C = checkOf(W, 'site');
  const m = wrote(W, W.tune('production_sensors', { site: { check: C } }, '--evidence', ask), 2);
  assert.deepEqual(m.tuning, { key: 'production_sensors', from: {}, to: { site: { check: C } }, evidence: [ask] });
});

test('salience U1: signal tune refuses a value outside SALIENCE_BOUNDS, a step too big and bad input, naming the rule, and writes nothing', () => {
  onMain((j) => { j.sensors = SENSORS; delete j.salience; delete j.production_sensors; });
  const W = world('u1-bounds');
  refused(W, W.tune('salience', sal({ act: 0.3 })), /settings salience\.act is 0\.3: a number from 0\.35 to 0\.5, the kit's range/, 0);
  refused(W, W.tune('production_sensors', { ghost: { check: 'sha256:x' } }), /settings production_sensors\.ghost: names no sensor in settings\.sensors/, 0);
  refused(W, W.tune('salience', sal({ act: 0.38 })), /salience\.act moves 0\.07 \(0\.45 to 0\.38\): at most 0\.05 in one change/, 0);
  refused(W, W.tune('salience', sal({ throttle: { ...DEF.throttle, wakes_per_hour: 11 } })), /salience\.throttle\.wakes_per_hour moves 5 \(6 to 11\): at most 3\.8 in one change/, 0);
  refused(W, W.tune('salience', sal()), /changes nothing: salience on main is already that value/, 0);
  refused(W, W.run(['signal', 'tune', 'salience', '--to', '{"act":', '--because', 'x']), /--to is the setting's whole value as JSON/, 0);
  refused(W, W.run(['signal', 'tune', 'salience', '--to', '[0.4]', '--because', 'x']), /--to is the setting's whole value as JSON/, 0);
  refused(W, W.run(['signal', 'tune', 'salience', '--to', JSON.stringify(sal({ act: 0.4 }))]), /signal tune needs --because/, 0);
  refused(W, W.run(['signal', 'tune', 'telemetry_kinds', '--to', '{}', '--because', 'x']), /usage: signal tune <production_sensors\|salience>/, 0);
  refused(W, W.tune('salience', sal({ act: 0.4 }), '--evidence', 'o-20261201-000000001-nobody'), /--evidence o-20261201-000000001-nobody: no such record in the log/, 0);
  refused(W, W.tune('salience', sal({ act: 0.4 }), '--from-turn', 'u-20261201-000000001-owner'), /from_turn u-20261201-000000001-owner is no turn in the log/, 0);
});

test('salience U1: signal tune refuses a value changed within 7 days, outside the exemptions: an unmark, a stale re-mark and a first mark go through', () => {
  onMain((j) => { j.sensors = SENSORS; j.salience = { act: 0.4 }; delete j.production_sensors; });
  const W = world('u1-pace');
  const C = checkOf(W, 'site'), CA = checkOf(W, 'api');
  const { d: landed } = W.carried('salience', DEF, sal({ act: 0.4 }), NOW - 3 * DAY);
  refused(W, W.tune('salience', { act: 0.35 }), new RegExp(`salience\\.act changed 3 days ago \\(${landed}, landed by a-\\S+\\): a value changes at most once in 7 days`), 1);
  wrote(W, W.tune('salience', { act: 0.4, orient: 0.28 }), 2); // another leaf is not paced by act's change
  // a mark landed a day ago: changing that entry is paced, a first mark of another is not, an unmark is exempt
  onMain((j) => { j.production_sensors = { site: { check: C } }; });
  W.carried('production_sensors', {}, { site: { check: C } }, NOW - DAY);
  refused(W, W.tune('production_sensors', { site: { check: C, confirm_with: ['api'] }, api: { check: CA } }), /production_sensors\.site changed 1 days ago .*: a value changes at most once in 7 days/, 3);
  wrote(W, W.tune('production_sensors', { site: { check: C }, api: { check: CA } }), 4);
  wrote(W, W.tune('production_sensors', {}), 5);
  // the site's check changed on main: its mark is stale, and its re-mark is exempt
  onMain((j) => { j.sensors = { ...SENSORS, site: { url: 'https://site.example.test/v2/' } }; });
  const C2 = checkOf(W, 'site');
  assert.notEqual(C2, C, 'the check moved');
  wrote(W, W.tune('production_sensors', { site: { check: C2 } }), 6);
});

test("salience U1: signal tune refuses a change over the owner's tweak, which holds until they change it (past 30 days too)", () => {
  onMain((j) => { j.sensors = SENSORS; j.salience = { act: 0.4 }; delete j.production_sensors; });
  const W = world('u1-hold');
  const th = W.thread(NOW - 41 * DAY, 'salience'), u = W.turn('owner', th, NOW - 41 * DAY);
  const { d } = W.carried('salience', DEF, { act: 0.4 }, NOW - 40 * DAY, { from_turn: u });
  refused(W, W.tune('salience', { act: 0.42 }), new RegExp(`salience\\.act was set by the owner's turn ${u} \\(${d}, 40 days ago\\): the supervisor leaves it as the owner set it until the owner changes it`), 1);
  // the owner's new turn carries a change past the hold and the step
  const u2 = W.turn('owner', th, NOW - HOUR, 'Make it 0.48.');
  const t = wrote(W, W.tune('salience', { act: 0.48 }, '--from-turn', u2), 2);
  assert.equal(t.tuning.from_turn, u2);
});

test("salience U1: --from-turn must be the owner's turn, in that row's thread, at most 7 days old, cited by no other decision, and no older than the turn behind the value", () => {
  onMain((j) => { j.sensors = SENSORS; j.salience = { act: 0.4 }; delete j.production_sensors; });
  const W = world('u1-turn');
  const row = W.thread(NOW - 9 * DAY, 'salience'), other = W.thread(NOW - 9 * DAY, null);
  const to = { act: 0.47 }; // a step of 0.07: only the owner's tweak carries it
  const sup = W.turn('supervisor', row, NOW - HOUR);
  refused(W, W.tune('salience', to, '--from-turn', sup), new RegExp(`from_turn ${sup} was written by supervisor: only the owner's own turn is their tweak`), 0);
  const elsewhere = W.turn('owner', other, NOW - HOUR);
  refused(W, W.tune('salience', to, '--from-turn', elsewhere), new RegExp(`from_turn ${elsewhere} is in ${other}, which is not about the Settings row salience`), 0);
  const old = W.turn('owner', row, NOW - 8 * DAY);
  refused(W, W.tune('salience', to, '--from-turn', old), new RegExp(`from_turn ${old} is 8 days old: the owner's tweak is carried out within 7 days of their turn`), 0);
  const cited = W.turn('owner', row, NOW - 2 * HOUR);
  const before = W.decide('salience', { act: 0.4 }, { act: 0.46 }, NOW - HOUR, { from_turn: cited });
  refused(W, W.tune('salience', to, '--from-turn', cited), new RegExp(`from_turn ${cited} is cited by ${before} too: one turn of the owner's carries one tuning`), 1);
  // the owner set act with a newer turn: an older one can't change it
  const older = W.turn('owner', row, NOW - 5 * DAY), newer = W.turn('owner', row, NOW - 3 * DAY);
  W.carried('salience', DEF, { act: 0.4 }, NOW - 2 * DAY, { from_turn: newer });
  refused(W, W.tune('salience', to, '--from-turn', older), new RegExp(`salience\\.act was set by the owner's newer turn ${newer} .*: .*from_turn ${older} is older`), 2);
  // the owner's own fresh turn carries it; the decision quotes their words beside what it changes
  const fresh = W.turn('owner', row, NOW - MIN, 'Raise act to 0.47 please.');
  const d = wrote(W, W.tune('salience', to, '--from-turn', fresh), 3);
  assert.equal(d.tuning.from_turn, fresh);
  assert.match(d.what, /salience\.act 0\.4 to 0\.47/, 'what names each value it moves');
  assert.match(d.what, /"Raise act to 0\.47 please\."/, "and quotes the owner's turn it carries out");
});

// the settings chore's PR, off origin/main, with salience set to v; its PR text in the world's run folder
const choreSettings = (run, v) => {
  const w = path.join(F.old, '.worktrees', 'pr-chore-settings');
  F.g(['fetch', '-q', 'origin'], F.old);
  F.g(['worktree', 'add', '-q', '-B', 'chore-settings', w, 'origin/main'], F.old);
  const f = path.join(w, 'docs/devteam/project/settings.md'), text = cliRead(fs.readFileSync, fs, f, 'utf8'), m = text.match(/```json devteam\s*\n([\s\S]*?)\n```/), j = JSON.parse(m[1]);
  j.salience = v;
  fs.writeFileSync(f, text.replace(m[1], () => JSON.stringify(j, null, 2)));
  F.g(['commit', '-qam', 'settings'], w);
  F.g(['push', '-q', '-f', 'origin', 'chore-settings'], w);
  F.g(['worktree', 'remove', '--force', w], F.old);
  fs.mkdirSync(path.join(run, 'pr'), { recursive: true });
  fs.writeFileSync(path.join(run, 'pr', 'chore-settings.md'), '# chore-settings: tune salience\n\n## One-way doors\n\nNone.\n');
};

test('salience U1: merge refuses what signal tune refuses, line for line: one rule, two callers', () => {
  onMain((j) => { j.sensors = SENSORS; j.salience = { act: 0.4 }; delete j.production_sensors; });
  const W = world('u1-merge');
  W.carried('salience', DEF, { act: 0.4 }, NOW - 3 * DAY);
  // three values, three rules: act paced, orient's step, wakes_per_hour's step
  const to = { act: 0.42, orient: 0.24, throttle: { wakes_per_hour: 11 } };
  const r = W.tune('salience', to);
  const lines = r.text.split('\n').filter((l) => l.startsWith('  refused: ')).map((l) => l.slice('  refused: '.length));
  assert.equal(lines.length, 3, `signal tune refuses each value on its own line: ${r.text}`);
  // the same change, decided by hand, in the settings chore: merge refuses each with the same words
  const d = W.decide('salience', { act: 0.4 }, to, NOW - HOUR);
  choreSettings(path.join(F.old, '.runs', 'u1-merge'), to);
  const m = W.run(['merge', '--chore', 'settings', '--dry-run']);
  assert.notEqual(m.status, 0, `merge refuses it: ${m.text}`);
  for (const l of lines) assert.ok(m.text.includes(l.replace('(the decision)', `(${d})`)), `merge says it too: ${l}\n${m.text}`);
  // and the other way: merge refuses nothing signal tune let through, each line the same words
  const theirs = m.text.split('\n').filter((l) => l.startsWith('fail: ')).map((l) => l.slice('fail: '.length).replace(`(${d})`, '(the decision)'));
  assert.deepEqual(theirs.sort(), [...lines].sort(), `merge's refusals are signal tune's: ${m.text}`);
});

test('salience U1: merge lands the decision signal tune wrote, once the settings chore carries exactly its edit', () => {
  onMain((j) => { j.sensors = SENSORS; j.salience = { act: 0.4 }; delete j.production_sensors; });
  const W = world('u1-lands');
  const to = { act: 0.42 };
  choreSettings(path.join(F.old, '.runs', 'u1-lands'), to);
  const none = W.run(['merge', '--chore', 'settings', '--dry-run']);
  assert.notEqual(none.status, 0, `no decision, no merge: ${none.text}`);
  const r = W.tune('salience', to);
  wrote(W, r, 1);
  const edit = r.out.split('\n').find((l) => l.startsWith('  "salience": '));
  assert.deepEqual(JSON.parse(edit.slice('  "salience": '.length)), to, 'the chore carries the printed edit');
  const m = W.run(['merge', '--chore', 'settings', '--dry-run']);
  assert.equal(m.status, 0, `merge would land it: ${m.text}`);
  assert.match(m.out, /would merge/);
});

test("salience U1: signal tune is the supervisor's, reads from on main only, caps its reason, checks --from-turn's form, names the open decisions on the key and refuses a main value that isn't an object", () => {
  onMain((j) => { j.sensors = SENSORS; j.salience = { act: 0.4 }; delete j.production_sensors; });
  const W = world('u1-more');
  const w = F.run(F.old, ['signal', 'tune', 'salience', '--to', JSON.stringify({ act: 0.42 }), '--because', 'x'], { DEVTEAM_ROLE: 'worker', DEVTEAM_RUN: path.join(F.old, '.runs', 'u1-more') });
  refused(W, { ...w, text: `${w.out}\n${w.err}` }, /signal tune: the supervisor does this/, 0);
  refused(W, W.run(['signal', 'tune', 'salience', '--to', JSON.stringify({ act: 0.42 }), '--because', 'x'.repeat(501)]), /--because is at most 500 characters/, 0);
  refused(W, W.tune('salience', { act: 0.42 }, '--from-turn', 'turn-1'), /--from-turn is the owner's turn, a u-… id/, 0);
  const r = W.tune('salience', { act: 0.3 });
  refused(W, r, /^devteam: signal tune: refused, as merge would refuse it; nothing written:$/m, 0);
  assert.match(r.text, /^  refused: settings salience\.act is 0\.3: /m, 'each failure on its own line');
  // from is main's value: an edit in the working tree that never reached main changes nothing
  const text = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8');
  assert.ok(text.includes('"act": 0.4'), text);
  fs.writeFileSync(SETTINGS, text.replace('"act": 0.4', '"act": 0.45'));
  let first;
  try { first = wrote(W, W.tune('salience', { act: 0.42 }), 1); } finally { fs.writeFileSync(SETTINGS, text); }
  assert.deepEqual(first.tuning.from, { act: 0.4 }, "from is main's value, not the working tree's");
  // a second decision on the key names the first, not carried out
  const r2 = W.tune('salience', { act: 0.43 });
  wrote(W, r2, 2);
  assert.match(r2.out, new RegExp(`^open signal-tuning decisions on salience, not carried out: ${first.id}; merge carries`, 'm'));
  onMain((j) => { j.salience = 5; });
  refused(W, W.tune('salience', { act: 0.42 }), /salience on main is 5, not an object: fix it by hand/, 2);
});

// replay suggestions: main's salience now, the log's last 30 days
const suggestions = (W) => { const r = W.run(['signals', '--replay', '--days', '30', '--json']); assert.equal(r.status, 0, r.text); return JSON.parse(r.out).suggestions ?? []; };
const replayText = (W) => { const r = W.run(['signals', '--replay', '--days', '30']); assert.equal(r.status, 0, r.text); return r.out; };
const at = (W, p) => suggestions(W).find((s) => s.path === p);

test('salience U2: a clear ask under act suggests act - 0.05, with the ask as evidence, inside SALIENCE_BOUNDS', () => {
  onMain((j) => { delete j.salience; });
  const W = world('u2-down');
  const faint = W.ask('faint', NOW - 2 * DAY, { clarity: 0.3 });
  W.ask('loud', NOW - DAY);
  assert.deepEqual(at(W, 'salience.act'), { key: 'salience', path: 'salience.act', from: 0.45, to: 0.4, why: 'a clear ask stayed under act', evidence: [faint], command: `signal tune salience --to '${JSON.stringify(sal({ act: 0.4 }))}' --because "a clear ask stayed under act" --evidence ${faint}` });
  const text = replayText(W);
  assert.match(text, new RegExp(`^4\\. Tuning suggestions, from main's salience now: 1$`, 'm'));
  assert.match(text, new RegExp(`^     salience\\.act 0\\.45 to 0\\.4: a clear ask stayed under act \\(${faint}\\)$`, 'm'));
  assert.deepEqual(text.split('\n').slice(-3).map((l) => l.slice(0, 8)), ['check 1,', 'check 2,', 'check 3,'], 'the checks still end the report');
  // an ask over act alone suggests nothing
  const L = world('u2-loud');
  L.ask('loud', NOW - DAY);
  assert.deepEqual(suggestions(L), [], 'no ask under act, no suggestion');
  // at the kit's least act (0.35), nothing lower
  onMain((j) => { j.salience = { act: 0.35 }; });
  const B = world('u2-floor');
  B.ask('faint', NOW - DAY, { clarity: 0.3 });
  assert.equal(at(B, 'salience.act'), undefined, 'no suggestion past the range');
  assert.match(replayText(B), /salience\.act is 0\.35, the kit's least: no lower suggestion/);
});

test('salience U2: over half the keys woken at act answered --no-action suggests act + 0.05, up to the kit\'s most', () => {
  onMain((j) => { delete j.salience; });
  const W = world('u2-up');
  const keys = ['one', 'two', 'three'];
  keys.forEach((k, n) => W.ask(k, NOW - (5 - n) * DAY));
  const no = [W.explain('one', NOW - 5 * DAY + HOUR), W.explain('two', NOW - 4 * DAY + HOUR)];
  W.explain('three', NOW - 3 * DAY + HOUR, 'reason'); // an explanation is no --no-action
  assert.deepEqual(at(W, 'salience.act'), { key: 'salience', path: 'salience.act', from: 0.45, to: 0.5, why: '2 of 3 keys woken at act answered --no-action', evidence: no, command: `signal tune salience --to '${JSON.stringify(sal({ act: 0.5 }))}' --because "2 of 3 keys woken at act answered --no-action" --evidence ${no.join(',')}` });
  // half is not over half
  const H = world('u2-half');
  ['a', 'b'].forEach((k, n) => H.ask(k, NOW - (5 - n) * DAY));
  H.explain('a', NOW - 5 * DAY + HOUR);
  assert.equal(at(H, 'salience.act'), undefined, 'one of two is not over half');
  // a --no-action from before the key crossed answers nothing
  const E = world('u2-early');
  E.explain('x', NOW - 6 * DAY); E.ask('x', NOW - 5 * DAY);
  assert.equal(at(E, 'salience.act'), undefined, 'an answer before the wake');
  // at 0.48 the step stops at the kit's most, 0.5
  onMain((j) => { j.salience = { act: 0.48 }; });
  const M = world('u2-most');
  M.ask('one', NOW - 2 * DAY); M.explain('one', NOW - 2 * DAY + HOUR);
  assert.equal(at(M, 'salience.act').to, 0.5, 'clamped to the range');
});

test('salience U2: wakes deferred by the hourly cap on most days suggest wakes_per_hour + 2', () => {
  onMain((j) => { delete j.salience; });
  const D0 = Math.floor(NOW / DAY) * DAY;
  // n days, each with seven keys crossing act inside one hour: wakes_per_hour (6) wake, the seventh waits
  const capped = (name, n) => {
    const W = world(name), late = [];
    for (let d = 1; d <= n; d++) for (let k = 0; k < 7; k++) { const id = W.ask(`k${d}-${k}`, D0 - d * DAY + 10 * HOUR + k * MIN); if (k === 6) late.push(id); }
    return { W, late };
  };
  const { W, late } = capped('u2-cap', 16);
  const s = at(W, 'salience.throttle.wakes_per_hour');
  assert.ok(s, 'suggested');
  assert.deepEqual({ ...s, command: undefined }, { key: 'salience', path: 'salience.throttle.wakes_per_hour', from: 6, to: 8, why: 'wakes deferred by the hourly cap on 16 of 30 days', evidence: late.reverse(), command: undefined });
  assert.match(replayText(W), /^     salience\.throttle\.wakes_per_hour 6 to 8: wakes deferred by the hourly cap on 16 of 30 days \(/m);
  // 15 of 30 is not most
  assert.equal(at(capped('u2-cap-15', 15).W, 'salience.throttle.wakes_per_hour'), undefined, 'half the days is not most');
});

test("salience U2: an act cut that would leave orient over act - 0.05 waits for orient, and wakes_per_hour stops at the kit's most", () => {
  onMain((j) => { j.salience = sal({ act: 0.4, orient: 0.35 }); });
  const O = world('u2-orient');
  O.ask('faint', NOW - DAY, { clarity: 0.1 });
  assert.equal(at(O, 'salience.act'), undefined, 'no act cut under orient');
  assert.match(replayText(O), /^     salience\.act to 0\.35 would leave orient \(0\.35\) over act − 0\.05: lower orient first$/m);
  onMain((j) => { j.salience = sal({ throttle: { ...DEF.throttle, wakes_per_hour: 20 } }); });
  const D0 = Math.floor(NOW / DAY) * DAY;
  const W = world('u2-cap-most');
  for (let d = 1; d <= 16; d++) for (let k = 0; k < 21; k++) W.ask(`m${d}-${k}`, D0 - d * DAY + 10 * HOUR + k * MIN);
  assert.equal(at(W, 'salience.throttle.wakes_per_hour'), undefined, 'no suggestion past the range');
  assert.match(replayText(W), /salience\.throttle\.wakes_per_hour is 20, the kit's most: no higher suggestion/);
  // one --no-action naming two woken keys is evidence once
  onMain((j) => { delete j.salience; });
  const T = world('u2-twice');
  T.ask('p', NOW - 3 * DAY); T.ask('q', NOW - 3 * DAY + MIN);
  const both = T.put('supervisor', 'decision', { class: 'signal-explain', scope: 'no-action', what: 'looked at p and q', reversible: true, authority: 'constitution', signals: ['p', 'q'] }, NOW - 2 * DAY);
  assert.deepEqual(at(T, 'salience.act').evidence, [both], 'each id once');
  // the printed command names at most 20 ids, and says so
  const V = world('u2-many');
  for (let k = 0; k < 21; k++) V.ask(`f${k}`, NOW - DAY - k * MIN, { clarity: 0.3 });
  const many = at(V, 'salience.act');
  assert.equal(many.evidence.length, 21);
  assert.equal(many.command.split('--evidence ')[1].split(',').length, 20);
  assert.match(replayText(V), /^       \(the command's --evidence names the first 20 of 21\)$/m);
});

test('salience U3: signals --tuning lists every signal-tuning decision (key, from, to, reason, from_turn) and whether a merge carried it out', () => {
  onMain((j) => { j.sensors = SENSORS; delete j.salience; delete j.production_sensors; });
  const W = world('u3');
  const th = W.thread(NOW - 3 * DAY, 'salience'), u = W.turn('owner', th, NOW - 3 * DAY);
  const { d: done, a: by, sha } = W.carried('salience', DEF, sal({ act: 0.4 }), NOW - 2 * DAY, { from_turn: u });
  const open = W.decide('production_sensors', {}, { site: { check: 'sha256:x' } }, NOW - DAY);
  // an act written by hand carries nothing out
  W.put('supervisor', 'act', { class: 'signal-tuning', decision: open, what: 'changed it', refs: [], reversible: true }, NOW - DAY + MIN);
  const listed = () => { const l = W.run(['signals', '--tuning', '--json']); assert.equal(l.status, 0, l.text); const j = JSON.parse(l.out); assert.ok(Array.isArray(j.tunings), `signals --tuning --json lists the decisions: ${l.out.slice(0, 200)}`); return j.tunings; };
  assert.deepEqual(listed().map((x) => [x.id, x.key, x.paths, x.from_turn, x.carried_by]), [[done, 'salience', ['salience.act'], u, by], [open, 'production_sensors', ['production_sensors.site'], null, null]], 'every decision, oldest first, and the act that carried it out');
  // one signal tune writes is listed too
  onMain((j) => { j.salience = sal({ act: 0.4 }); });
  const r = W.tune('salience', sal({ act: 0.4, orient: 0.28 }));
  assert.equal(r.status, 0, r.text);
  const mine = W.tunings().at(-1).id;
  const rows = listed();
  assert.deepEqual(rows.map((x) => [x.id, x.carried_by]), [[done, by], [open, null], [mine, null]]);
  assert.deepEqual([rows[0].from, rows[0].to, rows[0].reason], [DEF, sal({ act: 0.4 }), 'because']);
  const text = W.run(['signals', '--tuning']).out;
  assert.match(text, new RegExp(`^${done} \\S+ salience: salience\\.act 0\\.45 to 0\\.4; because: "because"; the owner's turn ${u}; carried out by ${by} \\(chore-settings at ${sha.slice(0, 12)}\\)$`, 'm'));
  assert.match(text, new RegExp(`^${open} \\S+ production_sensors: production_sensors\\.site none to \\{"check":"sha256:x"\\}; because: "because"; not carried out$`, 'm'));
  assert.match(text, new RegExp(`^${mine} \\S+ salience: salience\\.orient 0\\.3 to 0\\.28; because: "the replay says so"; not carried out$`, 'm'));
});

test('salience U3: signals --tuning stands alone, says when there are none, and gives the evidence, the carrying act\'s time, a reason from what and a correction', () => {
  onMain((j) => { j.sensors = SENSORS; delete j.salience; delete j.production_sensors; });
  const W = world('u3-more');
  const none = W.run(['signals', '--tuning']);
  assert.equal(none.status, 0, none.text);
  assert.equal(none.out.trim(), 'no signal-tuning decisions');
  assert.deepEqual(JSON.parse(W.run(['signals', '--tuning', '--json']).out), { tunings: [] });
  for (const extra of [['--replay'], ['--at', iso(NOW)], ['--all'], ['--days', '30'], ['stray']]) {
    const r = W.run(['signals', '--tuning', ...extra]);
    assert.notEqual(r.status, 0, `--tuning ${extra.join(' ')} refuses: ${r.text}`);
    assert.match(r.text, /usage: signals --tuning \[--json\]/);
  }
  // a word before the flag is a positional: --tuning stays true, and the positional alone refuses it
  const first = W.run(['signals', 'stray', '--tuning']);
  assert.notEqual(first.status, 0, `a positional before --tuning refuses: ${first.text}`);
  assert.match(first.text, /usage: signals --tuning \[--json\]/);
  const ask = W.ask('k', NOW - 3 * DAY);
  const { d, a } = W.carried('salience', DEF, sal({ act: 0.4 }), NOW - 2 * DAY, { evidence: [ask] });
  const bare = W.put('supervisor', 'decision', { class: 'signal-tuning', what: 'tune by hand', reversible: true, authority: 'constitution', tuning: { key: 'salience', from: DEF, to: sal({ act: 0.42 }) } }, NOW - DAY);
  W.set('owner', 'decision', bare, { corrected: { reason: 'not that' } }, NOW - DAY + MIN);
  const rows = JSON.parse(W.run(['signals', '--tuning', '--json']).out).tunings;
  assert.deepEqual(rows.map((x) => [x.id, x.evidence, x.carried_by, x.carried_at, x.reason, x.corrected]), [[d, [ask], a, iso(NOW - 2 * DAY), 'because', false], [bare, [], null, null, 'tune by hand', true]]);
  assert.match(W.run(['signals', '--tuning']).out, new RegExp(`^${bare} \\S+ salience: salience\\.act 0\\.45 to 0\\.42; because: "tune by hand"; not carried out; corrected$`, 'm'));
});

test("salience U4: help's observe section lists signal tune and signals --tuning with their flags", () => {
  const help = F.ok(F.old, ['help']);
  assert.match(help, /^ {2}signal tune <production_sensors\|salience> --to '<value as json>' --because "…" \[--evidence <ids>\] \[--from-turn <u-id>\] {3}\S/m);
  assert.match(help, /^ {2}signals --tuning \[--json\] {3}\S/m);
  assert.match(help, /^ {2}signals --replay \[--days n\] \[--json\] {3}.*tuning suggestions/m);
});
