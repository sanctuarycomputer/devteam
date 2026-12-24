// metrics --json on a project the size of devteam-dev's (kit-1815): how long it takes, how many git
// processes it starts, that batching its reads changes no answer, that --trace says where the time went,
// and that a merge landing while it runs raises nothing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gitShim, json, write } from './lib/kit.mjs';
import { recordsFixture, SUP } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const made = [];
after(() => { for (const F of made) F.done(); });
const PROJ = 'docs/devteam/project';
const HOUR = 3600000;

// A fleet of n merged tickets in a linked repo whose records are in home: each with a spec, a plan and ten
// reviews on home's main, proofs for two in five, and a merge on the repo's main with its act; and a log
// of about a hundred lines a ticket. Written as files and git fast-import streams, not by commands.
// Counts per ticket are devteam-dev's on 2026-12-16 (902 tickets, 9,748 reviews, 92,000 log lines, 48 MB).
function bigFleet(name, n) {
  const F = recordsFixture(name);
  made.push(F);
  const { old, g } = F;
  const T0 = Date.now() - 2 * HOUR;
  const span = 25 * 24 * HOUR; // within a month of now, so the window the tier counts read holds them all
  const at = (i, k) => T0 - span + Math.floor((i / n) * span) + k * 60000;
  const ids = Array.from({ length: n }, (_, i) => `console-${String(i + 10).padStart(4, '0')}-t`);
  const blob = (s) => crypto.createHash('sha1').update(`blob ${Buffer.byteLength(s)}\0${s}`).digest('hex');
  const words = (seed, bytes) => { let s = ''; for (let k = 0; s.length < bytes; k++) s += `${crypto.createHash('sha1').update(`${seed}:${k}`).digest('hex')} `; return s.slice(0, bytes); };
  const spec = (id) => `# ${id}\n\n${words(`spec ${id}`, 6000)}\n`;
  const plan = (id) => `# ${id}\n\n## TL;DR\n\n- x (Task 1)\n\n### Task 1\n\n- Model: fast\n\n### Task 2\n\n- Model: strong\n\n${words(`plan ${id}`, 6000)}\n`;
  const importInto = (cwd, ref, stream) => execFileSync('git', ['fast-import', '--quiet', '--force'], { cwd, input: stream.join(''), maxBuffer: 1 << 28, stdio: ['pipe', 'ignore', 'inherit'] });
  const data = (s) => `data ${Buffer.byteLength(s)}\n${s}\n`;
  const who = (ms) => `committer t <t@t> ${Math.floor(ms / 1000)} +0000\n`;
  // the records, home's main: the specs and plans in one commit (what each first review read), then the reviews
  const tip = g(['rev-parse', 'HEAD'], old);
  const records = ['commit refs/heads/main\nmark :1\n', who(T0 - span - HOUR), data('records: drafts'), `from ${tip}\n`];
  for (const id of ids) for (const [f, t] of [['spec.md', spec(id)], ['plan.md', plan(id)]]) records.push(`M 100644 inline ${PROJ}/tickets/${id}/${f}\n`, data(t));
  importInto(old, 'main', records);
  const drafts = g(['rev-parse', 'refs/heads/main'], old);
  // the code: one merge commit a ticket, on the link's trunk
  const code = []; let mark = 0;
  const trunk = g(['rev-parse', 'HEAD'], F.console);
  ids.forEach((id, i) => {
    const prev = mark ? `:${mark}` : trunk;
    code.push(`commit refs/heads/tmp\nmark :${++mark}\n`, who(at(i, 90)), data(`${id}: work`), `from ${prev}\n`, `M 100644 inline src/${id}.js\n`, data(id));
    const p2 = mark;
    code.push(`commit refs/heads/trunk\nmark :${++mark}\n`, who(at(i, 95)), data(`Merge pull request #${i} from o/ticket/${id}`), `from ${prev}\n`, `merge :${p2}\n`, `M 100644 inline src/${id}.js\n`, data(id));
  });
  importInto(F.console, 'trunk', code);
  g(['update-ref', '-d', 'refs/heads/tmp'], F.console);
  g(['reset', '-q', '--hard', 'trunk'], F.console);
  g(['push', '-q', 'origin', 'trunk'], F.console);
  g(['fetch', '-q', 'origin'], F.console);
  const heads = new Map(g(['log', '--first-parent', '--merges', '--format=%P %s', 'trunk'], F.console).split('\n').map((l) => [/ticket\/(\S+)$/.exec(l)[1], l.split(' ')[1]]));
  const reviews = ['commit refs/heads/main\nmark :1\n', who(T0), data('records: reviews'), `from ${drafts}\n`];
  ids.forEach((id, i) => {
    const day = new Date(at(i, 60)).toISOString().slice(0, 16);
    for (const f of ['spec-1', 'spec-2', 'plan-1', 'plan-2', 'task-1', 'task-2', 'task-3', 'final-1', 'final-2', 'final-3']) {
      const ok = !f.endsWith('-1') || i % 3 !== 0;
      reviews.push(`M 100644 inline ${PROJ}/tickets/${id}/reviews/${f}.md\n`, data(`# ${f}\n\n- Reviewer: r ${f}\n- Date: ${day}Z\n- Records: ${drafts}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${ok ? '' : '| F1 | Important | worker.md §4 | x | weak-check: y | fixed |\n'}\n${words(`${f} ${id}`, 4000)}\n\nVerdict: ${ok ? 'APPROVE' : 'CHANGES'} ${heads.get(id)}\n`));
    }
    if (i % 5 < 2) reviews.push(`M 100644 inline ${PROJ}/tickets/${id}/reviews/proofs/p.tap\n`, data('TAP version 13\n'));
  });
  importInto(old, 'main', reviews);
  g(['reset', '-q', '--hard', 'main'], old);
  g(['push', '-q', 'origin', 'main'], old);
  g(['fetch', '-q', 'origin'], old);
  // the log
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  const P = { phase: 'h', message: 'm', act: 'a', observation: 'o', gate: 'r' };
  let tick = 0;
  const line = (by, ms, o) => { const d = new Date(ms + (tick++ % 1000)); return `${JSON.stringify({ v: 1, id: o.id ?? `${P[o.type]}-${stamp(d)}-${by}`, type: o.type, op: 'new', at: d.toISOString(), by, ...o })}\n`; };
  const sup = [];
  ids.forEach((id, i) => {
    const pad = (k, b) => words(`${id} ${k}`, b);
    sup.push(line('supervisor', at(i, 0), { type: 'ticket', id, title: `${id} ${pad('title', 60)}`, kind: 'chore', feature: 'chores', component: 'console', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`src/${id}.js`], done_when: [pad('done', 400)], notes: pad('notes', 900) }));
    const own = [];
    let from = 'starting';
    for (let k = 0; k < 24; k++) {
      const to = k < 6 ? 'spec' : k < 12 ? 'plan' : k < 20 ? 'build' : k < 22 ? 'verify' : 'final-review';
      const self = k === 5 || k === 11 ? { selfcheck: { stage: to, ok: true, draft: blob(to === 'spec' ? spec(id) : plan(id)), rules: ['worker.md §4'], failed: [], ticks: [{ rule: 'worker.md §4', evidence: pad(k, 150) }] } } : {};
      own.push(line(id, at(i, k * 3), { type: 'phase', from, to, sha: drafts, note: pad(`p${k}`, 180), ...self })); from = to;
    }
    for (let k = 0; k < 20; k++) (k % 2 ? own : sup).push(line(k % 2 ? id : 'supervisor', at(i, k * 4 + 1), { type: 'message', to: k % 2 ? 'supervisor' : id, kind: 'info', text: pad(`m${k}`, 450) }));
    for (let k = 0; k < 13; k++) sup.push(line('supervisor', at(i, k * 5 + 2), { type: 'act', class: 'note', what: pad(`a${k}`, 300), refs: [id], reversible: true }));
    sup.push(line('supervisor', at(i, 95) + 30000, { type: 'act', class: 'merge-word', what: `merged ticket/${id} at ${heads.get(id)}`, refs: [id], reversible: false }));
    for (let k = 0; k < 8; k++) own.push(line(id, at(i, k * 5 + 3), { type: 'observation', source: 'observe', kind: 'note', subject: id, detail: pad(`o${k}`, 300), severity: 1, valence: 1 }));
    for (let k = 0; k < 9; k++) own.push(line(id, at(i, k * 5 + 4), { type: 'gate', gate: 'test', ok: true, seconds: 10 + k, sha: drafts, detail: pad(`g${k}`, 100) }));
    own.push(line(id, at(i, 96), { type: 'phase', from, to: 'done', sha: drafts }));
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), own.join(''));
  });
  const month = (l) => JSON.parse(l).at.slice(0, 7);
  const by = new Map();
  for (const l of sup.sort((a, b) => (JSON.parse(a).at < JSON.parse(b).at ? -1 : 1))) by.set(month(l), (by.get(month(l)) ?? '') + l);
  for (const [m, text] of by) fs.writeFileSync(path.join(dir, `supervisor-${m}.jsonl`), `${fs.existsSync(path.join(dir, `supervisor-${m}.jsonl`)) ? cliRead(fs.readFileSync, fs, path.join(dir, `supervisor-${m}.jsonl`), 'utf8') : ''}${text}`.split('\n').filter(Boolean).sort((a, b) => (JSON.parse(a).at < JSON.parse(b).at ? -1 : 1)).join('\n') + '\n');
  F.land();
  return { ...F, ids };
}
const preload = (js) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(js)}` });
const metrics = (F, extra = {}, args = []) => { const r = F.runIn(F.old, ['metrics', '--json', ...args], {}, extra); assert.equal(r.status, 0, r.err); return r; };
// fn with the kit's batched reads off, and the run's read cache on only for the read-only commands, as
// before them: every command then reads git as it did
function asBefore(F, fn) {
  const dir = path.join(F.old, 'docs/devteam/scripts');
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => f.endsWith('.mjs'));
  const kept = new Map();
  for (const [re, to] of [
    [/^(export )?const batchedReads = .*;$/m, '$1const batchedReads = () => false;'],
    // the split package sets them through setters
    [/^  if \(.*\) \{ (gitReadCache = new Map\(\); reviewMemo = new Map\(\);|setGitReadCache\(\(new Map\(\)\)\); setReviewMemo\(\(new Map\(\)\)\);) \}$/m, '  if (GIT_READ_ONLY.has(command)) { $1 }'],
  ]) {
    const hits = files.filter((f) => re.test(cliRead(fs.readFileSync, fs, f, 'utf8')));
    assert.equal(hits.length, 1, `the kit has ${re} once`);
    const [file] = hits;
    assert.equal(cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter((l) => new RegExp(re.source).test(l)).length, 1, `${re} once`);
    if (!kept.has(file)) kept.set(file, cliRead(fs.readFileSync, fs, file, 'utf8'));
    fs.writeFileSync(file, cliRead(fs.readFileSync, fs, file, 'utf8').replace(re, to));
  }
  try { return fn(); } finally { for (const [f, src] of kept) fs.writeFileSync(f, src); }
}
const count = (spy) => spy.calls().split('\n').filter(Boolean).length;
let few;
const ten = () => (few ??= bigFleet('ten', 10));

// On devteam-dev (902 tickets) a run started 1,597 git processes, 262 of its 351 seconds. The count is the limit,
// as seconds move with the box's load: the same for 10 tickets as for 30, so no read is made once a ticket.
test('metrics starts as many git processes for 30 tickets as for 10, and at most 80', () => {
  const run = (n) => {
    const F = n === 10 ? ten() : bigFleet('thirty', n);
    metrics(F); // the first run keeps each merge's date (git-facts.json), one process a merge; a supervisor's runs come after one
    const spy = gitShim(F);
    const m = json(metrics(F, spy.env).out);
    assert.equal(m.tickets_merged, n);
    assert.deepEqual(['spec', 'plan', 'task', 'final'].map((s) => m.reviews.by_stage[s].first_passes), [n, n, n, n], 'every review is read');
    assert.equal(m.reviews.by_stage.plan.self_checked.first_passes, n, 'every draft is matched to its self-check');
    assert.ok(m.model_tiers.tickets >= n / 2, `the plans are read: ${m.model_tiers.tickets}`);
    return spy.calls().split('\n').filter(Boolean);
  };
  const few = run(10), many = run(30);
  assert.equal(many.length, few.length, `${few.length} git processes for 10 tickets, ${many.length} for 30`);
  assert.ok(many.length <= 80, `${many.length} git processes`);
  const mains = many.filter((c) => /^log .*--first-parent.*--since=/.test(c));
  assert.ok(mains.length > 1 && mains.every((c) => /^log [0-9a-f]{40} /.test(c)), `each main's merges are read at the commit it was resolved to: ${mains.join('; ')}`);
});

test('metrics --trace says on stderr where the time went, each finding kind under the part that raised it', () => {
  const F = ten();
  const clock = preload(`const t = ${Date.now()}; Date.now = () => t;`);
  const plain = metrics(F, clock);
  const r = metrics(F, clock, ['--trace']);
  const drop = (s) => { const { memory, ...m } = json(s); return m; };
  assert.deepEqual(drop(r.out), drop(plain.out), 'stdout is as without it');
  assert.doesNotMatch(plain.err, /metrics trace/);
  const rows = r.err.split('\n').map((l) => /^metrics trace: +([\d.]+) s  git +(\d+) in ([\d.]+) s  ([^:]+?)(?:: (.*))?$/.exec(l)).filter(Boolean).map((m) => ({ s: Number(m[1]), git: Number(m[2]), part: m[4], kinds: (m[5] ?? '').split(' ').filter(Boolean) }));
  assert.ok(rows.length > 1, `a trace line for each part, and a total: ${r.err.slice(0, 300)}`);
  const total = rows.pop();
  assert.equal(total.part, 'total');
  for (const p of ['tickets', 'reviews', 'model tiers', 'merges', 'next moves']) assert.ok(rows.some((x) => x.part === p), `a line for ${p}`);
  const { findings, acknowledged } = json(r.out);
  assert.deepEqual([...new Set(rows.flatMap((x) => x.kinds))].sort(), [...new Set([...findings, ...acknowledged].map((x) => x.kind))].sort(), 'every kind raised is under a part');
  assert.ok(Math.abs(rows.reduce((a, x) => a + x.s, 0) - total.s) < 0.2, 'the parts add up to the total');
  assert.equal(rows.reduce((a, x) => a + x.git, 0), total.git);
  assert.ok(total.git > 0);
});

// ack and observe-metrics (kit-1881): their read phases read as metrics reads, and decide and write as before.
const findingsCache = (F) => path.join(F.old, 'docs/devteam/run/cache/findings.json');
const MOVE_KINDS = ['no-next-move', 'move-owed', 'move-stalled'];
// what only a batched read asks: a draft's id in a batch, or a tree listed with its object ids (kit-1815's C3)
const batched = (spy) => spy.calls().split('\n').filter((c) => / --batch-check$/.test(c) || (/^ls-tree .* -r -t /.test(c) && !/--name-only/.test(c)));
test('ack of a current finding starts no more than a tenth over the git processes metrics starts', () => {
  const F = ten();
  const spy = gitShim(F);
  metrics(F);
  spy.reset();
  const m = json(metrics(F, spy.env).out);
  const calls = count(spy);
  const f = m.findings.find((x) => !MOVE_KINDS.includes(x.kind));
  assert.ok(f, 'a finding to set aside');
  fs.rmSync(findingsCache(F), { force: true }); // so ack collects the findings itself, as when the last run is a tick old
  spy.reset();
  const r = F.runIn(F.old, ['ack', f.kind, String(f.subject), '--reason', 'looked'], SUP, spy.env);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /set aside/);
  assert.ok(count(spy) <= calls * 1.1, `ack starts ${count(spy)} git processes, metrics ${calls}`);
});

test('metrics answers as it did one read at a time: the findings, their order and every other figure', () => {
  const F = ten();
  // answers that differ by ticket: a draft changed since its self-check, reviews naming a short or unknown commit, a plan gone
  const at = (i, f) => path.join(F.old, PROJ, 'tickets', F.ids[i], f);
  const edit = (p, a, b) => { const s = cliRead(fs.readFileSync, fs, p, 'utf8'); assert.match(s, a); fs.writeFileSync(p, s.replace(a, b)); };
  for (const i of [3, 4]) write(at(i, 'plan.md'), '# changed\n\n- Model: strong\n');
  F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'drafts changed'], F.old);
  const changed = F.g(['rev-parse', 'HEAD'], F.old);
  for (const i of [3, 4]) edit(at(i, 'reviews/plan-1.md'), /Records: \w{40}/, `Records: ${changed}`);
  edit(at(5, 'reviews/spec-1.md'), /Records: \w{40}/, `Records: ${'0'.repeat(40)}`);
  edit(at(6, 'reviews/spec-1.md'), /- Records: \w{40}\n([^]*)Verdict: (\w+) (\w{10})\w{30}/, '$1Verdict: $2 $3');
  fs.rmSync(at(7, 'plan.md'));
  F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'reviews changed'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
  const spy = gitShim(F);
  const clock = preload(`const t = ${Date.now()}; Date.now = () => t;`);
  const answer = () => { spy.reset(); const { memory, ...m } = json(metrics(F, { ...clock, ...spy.env }).out); return m; };
  answer();
  const now = answer();
  const calls = count(spy);
  const before = asBefore(F, answer);
  assert.ok(count(spy) > calls + 15, `read one at a time it starts ${count(spy)}, not ${calls}`);
  assert.equal(now.reviews.by_stage.plan.self_checked.first_passes, 8, 'the two changed drafts are unchecked');
  assert.ok(now.findings.length > 2, 'there are findings to compare');
  assert.deepEqual(now.findings, before.findings, 'the same findings, in the same order');
  assert.deepEqual(now, before, 'and every other figure the same');
});

test('ack refuses as it did: no such finding, no reason, a budget spent', () => {
  const F = ten();
  const spy = gitShim(F);
  const m = json(metrics(F).out);
  const f = m.findings.find((x) => !MOVE_KINDS.includes(x.kind));
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const settings = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const cases = [
    [/no current finding idle-capacity "not raised"/, ['ack', 'idle-capacity', 'not raised', '--reason', 'looked']],
    [/^devteam: usage: ack <finding-kind>/, ['ack', f.kind, String(f.subject)]],
    [/set aside 0 time\(s\) already \(ack_budget\)/, ['ack', f.kind, String(f.subject), '--reason', 'looked'], () => fs.writeFileSync(sf, settings.replace(/"forge": "git"/, '"forge": "git", "ack_budget": 0'))],
  ];
  try {
    for (const [said, args, set] of cases) {
      set?.();
      const run = () => { fs.rmSync(findingsCache(F), { force: true }); spy.reset(); const r = F.runIn(F.old, args, SUP, spy.env); return { status: r.status, err: r.err, out: r.out, batched: batched(spy).length }; };
      const now = run();
      const before = asBefore(F, run);
      assert.equal(now.status, 1, `${args.join(' ')}: ${now.out}`);
      assert.match(now.err, said);
      assert.deepEqual({ ...now, batched: 0 }, { ...before, batched: 0 }, `${args.join(' ')} refuses as before`);
      if (args.includes('--reason')) assert.ok(now.batched > 0 && before.batched === 0, `${args.join(' ')} reads in batches now: ${now.batched}, before: ${before.batched}`);
    }
  } finally { fs.writeFileSync(sf, settings); }
});

test('observe-metrics writes the lines it wrote before', () => {
  const F = ten();
  const run = path.join(F.old, 'docs/devteam/run');
  const saved = path.join(F.base, 'run-before-observe');
  fs.rmSync(saved, { recursive: true, force: true });
  fs.cpSync(run, saved, { recursive: true });
  const spy = gitShim(F);
  const clock = preload(`const t = ${Date.now()}; Date.now = () => t;`);
  const tick = () => {
    fs.rmSync(run, { recursive: true, force: true });
    fs.cpSync(saved, run, { recursive: true });
    const logs = () => new Map(fs.readdirSync(path.join(run, 'log'), { recursive: true }).filter((f) => f.endsWith('.jsonl')).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(run, 'log', f), 'utf8')]));
    const had = logs();
    spy.reset();
    const r = F.runIn(F.old, ['observe-metrics'], { ...SUP, DEVTEAM_PROBE_BUDGET_MS: '1' }, { ...clock, ...spy.env });
    assert.equal(r.status, 0, r.err);
    const lines = [...logs()].flatMap(([f, text]) => text.slice((had.get(f) ?? '').length).split('\n').filter(Boolean).map((l) => `${f} ${l}`));
    return { out: r.out, lines, calls: count(spy), batched: batched(spy).length };
  };
  const now = tick();
  const before = asBefore(F, tick);
  assert.ok(now.lines.some((l) => /"source":"metrics"/.test(l)), `it writes the findings' observations: ${now.lines.length} lines`);
  assert.deepEqual(now.lines, before.lines, 'the same lines');
  // what the tick's 1 ms network budget left out depends on time, not on the reads
  const said = (out) => out.replace(/; \d+ (repo )?link\(s\) [^;]*\(time budget\)[^;]*/g, '');
  assert.equal(said(now.out), said(before.out));
  assert.ok(now.batched > 0 && before.batched === 0 && now.calls < before.calls, `its read phases read in batches: ${now.calls} git processes, ${before.calls} before`);
});

// The commands whose read phases get metrics' kept and batched reads: a new one is added here on purpose.
// None merges, validates, checks a ticket, gates, grants or approves.
test('only the read-only commands, ack and observe-metrics get the kept and batched reads', () => {
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '../docs/devteam/scripts');
  const src = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.mjs')).map((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8')).join('\n');
  const gate = /^(?:export )?const batchedReads = \(\) => !!gitReadCache && \(GIT_READ_ONLY\.has\(command\) \|\| (\[[^\]]*\])\.includes\(command\)\);$/m.exec(src);
  assert.ok(gate, 'batchedReads names its commands, past the read-only ones, in one list');
  const ro = /^(?:export )?const GIT_READ_ONLY = new Set\((\[[^\]]*\])\);$/m.exec(src);
  assert.ok(ro, 'GIT_READ_ONLY is one list');
  const list = (s) => JSON.parse(s.replace(/'/g, '"'));
  assert.deepEqual([...list(ro[1]), ...list(gate[1])].sort(), ['ack', 'graph', 'metrics', 'observe-metrics', 'ready', 'status', 'waits']);
});

// A git that, at the first call matching `when`, runs `land` and then is git. The clock the kit reads moves 4
// minutes on once the merge is there, as a loaded box's run does, past the 2 minutes a merge has for its act.
function landing(F, when, land, ahead = 0) {
  const dir = path.join(F.base, 'landing'), flag = path.join(dir, 'landed');
  fs.rmSync(dir, { recursive: true, force: true });
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(path.join(dir, 'land.sh'), land);
  write(path.join(dir, 'git'), `#!/bin/sh\ncase "$*" in ${when}) if mkdir "${flag}" 2>/dev/null; then PATH="\${PATH#*:}" sh "${dir}/land.sh" >"${dir}/out" 2>&1 && touch "${dir}/done"; fi ;; esac\nexec "${real}" "$@"\n`);
  fs.chmodSync(path.join(dir, 'git'), 0o755);
  return { env: { PATH: `${dir}${path.delimiter}${process.env.PATH}`, ...preload(`import fs from 'node:fs'; const now = Date.now; Date.now = () => now() + ${ahead * 60000} + (fs.existsSync(${JSON.stringify(flag)}) ? 240000 : 0);`) }, landed: () => assert.ok(fs.existsSync(path.join(dir, 'done')), `landed during the run: ${fs.existsSync(flag) ? cliRead(fs.readFileSync, fs, path.join(dir, 'out'), 'utf8') : 'git never asked'}`) };
}
test('merged-without-merge: a merge and its act that land while metrics runs raise nothing; one with no act still raises', () => {
  const F = recordsFixture('merge-mid-run');
  made.push(F);
  const { old, g } = F;
  const raised = (extra) => json(metrics(F, extra).out).findings.filter((x) => x.kind === 'merged-without-merge' && !/a push to main/.test(x.detail)).map((x) => x.subject);
  const later = (min) => preload(`const now = Date.now; Date.now = () => now() + ${min * 60000};`);
  let n = 0;
  fs.mkdirSync(path.join(old, 'docs/devteam/run/log'), { recursive: true });
  // a branch ready on home, and the script that merges it to main, its act logged or not
  const ready = (act) => {
    const b = `side-${++n}`;
    g(['checkout', '-q', '-b', b], old); write(path.join(old, `${b}.txt`), b); g(['add', '-A'], old); g(['commit', '-qm', b], old); g(['checkout', '-q', 'main'], old);
    const log = path.join(old, 'docs/devteam/run/log', `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
    const at = new Date(Date.now() + 5000 * n).toISOString();
    const row = JSON.stringify({ v: 1, id: `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, type: 'act', op: 'new', at, by: 'supervisor', class: 'merge-chore', what: `merged ${b} at ${g(['rev-parse', b], old)}`, refs: [], reversible: false });
    return { act: () => fs.appendFileSync(log, `${row}\n`), land: `set -e\ncd "${old}"\ngit merge -q --no-ff -m "Merge ${b}" ${b}\ngit push -q origin main\n${act ? `printf '%s\\n' '${row}' >> "${log}"\n` : ''}` };
  };
  // main is read for the merges by its first-parent log: the merge and its act land just before that read
  const both = landing(F, '"log "*"--first-parent"*"--since="*', ready(true).land);
  assert.deepEqual(raised(both.env), [], 'a merge and its act between the log\'s read and main\'s');
  both.landed();
  assert.deepEqual(raised(later(10)), [], 'nor on the next run, which reads the act');
  // the merge is on main when the run starts, and its act is logged after the log was read
  const late = ready(false);
  execFileSync('sh', ['-c', late.land], { stdio: 'ignore' });
  const acted = landing(F, '"log "*"--first-parent"*"--since="*', ':\n');
  assert.deepEqual(raised(acted.env), [], 'a merge just before the run, whose act came after the log was read');
  acted.landed();
  late.act(); // so neither is raised below
  execFileSync('sh', ['-c', ready(false).land], { stdio: 'ignore' });
  // the two minutes only delay it: no act ever names this one, and the first look past them does
  const unnamed = [`home:${g(['rev-parse', 'HEAD'], old).slice(0, 12)}`];
  const landedAt = Number(g(['show', '-s', '--format=%ct', 'HEAD'], old)) * 1000;
  const look = (s) => raised(preload(`Date.now = () => ${landedAt + s * 1000};`));
  assert.deepEqual(look(119), [], 'a merge with no act waits two minutes');
  assert.deepEqual(look(121), unnamed, 'and is raised at the first look after them');
  assert.deepEqual(raised(later(10)), unnamed, 'and at every look after: ten minutes on, it is still raised');
});
