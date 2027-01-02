// One owner answer, one use, with real processes (test/contracts/log-engine.md §3 to §5): commands that use one answer
// wait for each other, and what each may do is still today's check, made after the wait. Here: the lock itself, act,
// recurring, posted secrets, and that no command goes round it. acts-concurrent.pairs has every pair on one answer,
// .merges the pairs a merge begins, .landed what has already happened outside the log.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fleetFixture, line, until, write } from './lib/kit.mjs';
import { kitProbe } from './lib/kit-code.mjs';
import { answered, asked, fileOf, guardHeld, hand, heldThen, lastDecision, lines, logOf, moving, next, pair, read, remediable, runOf, sealed, shims, stamp, start, SUP, TAKEN } from './lib/acts-concurrent.mjs';
import { chore, DAY, HOUR, iso, NOW, setup as recurring, wchore, ymd } from './lib/kit-1202-recurring-chores.mjs';

let F;
before(() => { F = fleetFixture('acts-concurrent', { home: true }); });
after(() => F.done());
const cut = (q, what) => ['act', '--class', 'scope-cut', '--approved', q, '--', what];

// ---- the lock ----
test('two acts on one answer: the second waits, and is refused with today\'s words', async () => {
  const q = answered(F, 'scope-cut');
  const { x, y, added } = await pair(F, cut(q, 'cut it'), cut(q, 'cut it too'));
  assert.equal(x.code, 0, x.err);
  assert.equal(y.code, 1, y.out);
  assert.match(y.err, new RegExp(`${q} already approved an act \\(a-\\S+\\); ask again for another`));
  assert.deepEqual(added.map((l) => l.what), ['cut it']);
});

test('two acts that would both have passed their checks before either saved: one is saved, the other refused', async () => {
  const q = answered(F, 'scope-cut'), h = await guardHeld(F);
  const two = ['a', 'b'].map((w) => start(F, cut(q, w)));
  // each waits by now: for the guard, its checks done, or for the other's answer lock
  await until(() => two.every((j) => j.waits() || j.code !== null), 'both to wait');
  assert.deepEqual(two.map((j) => j.code), [null, null], two.map((j) => j.err).join('\n'));
  h.let();
  await Promise.all(two.map((j) => j.done));
  assert.equal(lines(F).filter((l) => l.type === 'act' && l.approved_by === q).length, 1, 'one act on the answer');
  assert.deepEqual(two.map((j) => j.code).sort(), [0, 1]);
  assert.match(two.find((j) => j.code === 1).err, /already approved an act/);
});

test('a decision and its act: the act waits until the decide has finished, its promise too, and both go through', async () => {
  const q = answered(F, 'scope-cut');
  const x = start(F, ['decide', '--class', 'scope-cut', '--approved', q, '--', 'cut it'], { late: true });
  const made = () => lines(F).find((l) => l.type === 'decision' && l.approved_by === q)?.id;
  await until(() => made() || x.code !== null, 'the decision to be saved');
  assert.equal(x.code, null, x.err);
  const y = start(F, ['act', '--decision', made(), '--', 'cut as decided']);
  await until(() => y.waits() || y.begun() || y.code !== null, 'the act to wait');
  const ahead = y.begun() || y.code !== null;
  x.settle();
  await Promise.all([x.done, y.done]);
  assert.equal(ahead, false, 'act went ahead before the decide had finished');
  assert.deepEqual([x.code, y.code], [0, 0], x.err + y.err);
  assert.equal(lines(F).filter((l) => l.type === 'act' && l.decision === made()).length, 1);
});

test('a command that waited too long says it was only waiting and can be run again, having done nothing', async () => {
  const q = answered(F, 'scope-cut'), x = start(F, cut(q, 'late'), { hold: true });
  await until(() => x.begun() || x.code !== null, 'act to begin');
  const was = lines(F).length, y = await start(F, cut(q, 'late'), { env: { FAST: F.old } }).done;
  assert.equal(y.code, 1, y.out);
  assert.match(y.err, new RegExp(`only waiting for another command that uses the same answer \\(${q}\\).*nothing was done, and this can be run again`));
  assert.equal(lines(F).length, was);
  x.go();
  await x.done;
  assert.equal(x.code, 0, x.err);
  assert.match((await start(F, cut(q, 'late')).done).err, /already approved an act/, 'run again, it goes on to its check');
});

test('two answers: neither waits', async () => {
  const [q, r] = [answered(F, 'scope-cut'), answered(F, 'scope-cut')];
  const { x, y } = await pair(F, cut(q, 'a'), cut(r, 'b'), { waits: false });
  assert.deepEqual([x.code, y.code], [0, 0], x.err + y.err);
});

test('a command given two answers takes them in the order of their names, whichever way they are typed', async () => {
  const [q, r] = [answered(F, 'scope-cut'), answered(F, 'scope-cut')]; // q is the earlier name
  const d = hand(F, { type: 'decision', class: 'scope-cut', what: 'w', rationale: 'r', refs: [], reversible: true, authority: 'owner', approved_by: q });
  const x = start(F, cut(q, 'first'), { hold: true });
  await until(() => x.begun() || x.code !== null, 'act to begin');
  const y = start(F, ['act', '--approved', r, '--decision', d, '--', 'both']); // names r first
  await until(() => y.waits() || y.begun() || y.code !== null, 'the second to wait');
  const dir = path.join(runOf(F), 'log-holds', `answer-${r}`);
  const taken = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /^\d+$/.test(f));
  x.go();
  await Promise.all([x.done, y.done]);
  assert.equal(taken, false, `${r} was taken before ${q}`);
});

// ---- act decides again when what it rests on moved ----
test('act looks again for a self-check, for a signal when it names one, and for a new commit of the draft it approves', async () => {
  const at = () => new Date(), id = 'ops-92-draft', ref = `refs/heads/ticket/${id}`;
  const add = (o) => () => fs.appendFileSync(fileOf(F, 'supervisor'), line({ op: 'new', at: at().toISOString(), by: 'supervisor', id: `${o.type[0]}-${stamp(at())}-supervisor`, ...o }));
  const seen = add({ type: 'observation', source: 'supervisor', subject: 'project', kind: 'note', detail: 'x', source_key: 'a-signal' });
  hand(F, { type: 'ticket', id, feature: 'chores', title: 'x', component: 'ops', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ops/x'], done_when: ['x'] });
  const wt = path.join(F.old, '.worktrees', id), spec = path.join(wt, `docs/devteam/project/tickets/${id}/spec.md`);
  const commit = (text) => { write(spec, text); F.g(['add', '-A'], wt); F.g(['commit', '-qm', 'spec'], wt); };
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'HEAD'], F.old);
  commit('# spec\n');
  seen();
  const rounds = {}, WHY = ['--no-selfcheck', 'a test fixture: no worker draft to check'];
  for (const [name, args, move] of [
    ['a self-check', () => cut(answered(F, 'scope-cut'), 'x'), add({ type: 'phase', ticket: id, phase: 'spec', selfcheck: { stage: 'spec', draft: 'x', pass: true } })],
    ['a signal, naming none', () => cut(answered(F, 'scope-cut'), 'x'), seen],
    ['a signal, naming one', () => [...cut(answered(F, 'scope-cut'), 'x').slice(0, -2), '--signal', 'a-signal', '--', 'x'], seen],
    ['a new draft', () => ['act', '--class', 'approve-spec', '--refs', id, ...WHY, '--', 'ok'], () => commit('# spec 2\n')],
  ]) {
    const typed = args(), h = await guardHeld(F), x = start(F, typed);
    await until(() => x.waits() || x.code !== null, `act to wait (${name})`);
    move();
    h.let();
    await x.done;
    assert.equal(x.code, 0, `${name}: ${x.err}`);
    rounds[name] = lastDecision(F).rounds;
  }
  assert.deepEqual(rounds, { 'a self-check': 2, 'a signal, naming none': 1, 'a signal, naming one': 2, 'a new draft': 2 });
  assert.equal(lines(F).findLast((l) => l.type === 'act' && l.class === 'approve-spec').selfcheck.draft, F.g(['rev-parse', `${ref}:docs/devteam/project/tickets/${id}/spec.md`], F.old), 'the draft approved is the one there now');
});

test("a holder of an answer that can't be seen is waited for at 9 minutes, and passed after 10", async () => {
  const h = await guardHeld(F), dir = path.join(runOf(F), 'log-guard'), top = fs.readdirSync(dir).filter((f) => /^\d+$/.test(f)).sort((a, b) => b - a)[0], mine = JSON.parse(read(path.join(dir, top)));
  h.let();
  const by = (q, minutes) => { const d = path.join(runOf(F), 'log-holds', `answer-${q}`); fs.mkdirSync(d, { recursive: true }); write(path.join(d, '1'), JSON.stringify({ ...mine, ns: 'another', up: os.uptime() + 3600 - minutes * 60, command: 'act' })); };
  const [q, r] = [answered(F, 'scope-cut'), answered(F, 'scope-cut')];
  by(q, 9); by(r, 10.1); // the 45 s x waits leave 15 s for a slow machine
  const x = await start(F, cut(q, 'x'), { env: { STEP: '1', UPMORE: '3600' } }).done, y = await start(F, cut(r, 'x'), { env: { UPMORE: '3600' } }).done;
  assert.equal(x.code, 1, x.out);
  assert.match(x.err, /only waiting for another command that uses the same answer/);
  assert.equal(y.code, 0, y.err);
});

test('act looks again when a line it rests on, main or the settings came while it waited, and not for another line', async () => {
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const push = (file, text, msg) => { write(file, text); F.g(['add', '-A'], F.old); F.g(['commit', '-qm', msg], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old); };
  const say = (o) => () => fs.appendFileSync(path.join(logOf(F), `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', at: new Date().toISOString(), by: 'supervisor', id: `${o.type[0]}-${stamp(new Date())}-supervisor`, ...o }));
  const moves = {
    act: say({ type: 'act', class: 'worker-slots', what: 'x', refs: [], reversible: true }),
    decision: say({ type: 'decision', class: 'scope-cut', what: 'w', rationale: 'r', refs: [], reversible: true, authority: 'constitution' }),
    question: say({ type: 'question', op: 'set', id: answered(F, 'scope-cut'), status: 'withdrawn', reason: 'x' }),
    knowledge: say({ type: 'knowledge', id: 'k-9001-x', kind: 'lesson', title: 'x', body: 'x' }),
    ticket: say({ type: 'ticket', id: 'ops-91-x', title: 'x' }),
    feature: say({ type: 'feature', id: 'feat-x', title: 'x' }),
    goal: say({ type: 'goal', op: 'set', id: 'g-20260101-000000000-supervisor', title: 'x' }),
    main: () => push(path.join(F.old, 'moved.md'), 'x\n', 'main moves'),
    settings: () => { const was = read(sf); write(sf, was.replace('"forge": "git"', '"forge": "git", "stale_days": 9')); assert.notEqual(read(sf), was); },
  };
  const rounds = {};
  for (const [name, move] of [['nothing it rests on', say({ type: 'phase', ticket: 'ops-91-x', phase: 'build' })], ...Object.entries(moves)]) {
    const q = answered(F, 'scope-cut'), h = await guardHeld(F), x = start(F, cut(q, name));
    await until(() => x.waits() || x.code !== null, `act to wait (${name})`);
    move();
    h.let();
    await x.done;
    assert.equal(x.code, 0, `${name}: ${x.err}`);
    rounds[name] = lastDecision(F).rounds;
  }
  assert.deepEqual(rounds, { 'nothing it rests on': 1, ...Object.fromEntries(Object.keys(moves).map((k) => [k, 2])) });
});

test('no forge call, fetch or tmux call under the guard, in the round that reads under it too', async () => {
  const q = answered(F, 'scope-cut'), s = shims(F);
  const other = JSON.stringify({ id: answered(F, 'scope-cut'), type: 'question', op: 'set', at: new Date(Date.now() - 1800e3).toISOString(), by: 'owner', channel: 'cli', answer: 'Yes' });
  const x = await start(F, cut(q, 'long'), { env: { ...s.on(), MOVE: other, MOVE_TO: path.join(logOf(F), `owner-${new Date().toISOString().slice(0, 7)}.jsonl`) } }).done;
  assert.equal(x.code, 0, x.err);
  assert.equal(lastDecision(F).rounds, 4, JSON.stringify(lastDecision(F)));
  assert.ok(s.calls().some((c) => c.startsWith('yes git')), 'the shim sees a call made under the guard');
  assert.deepEqual(s.underGuard(), []);
});

// ---- no command that writes under an answer goes round the lock ----
const LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'lib');
// Every function that reads an answer or a decision its command was given (reads), or writes a line that names one
// (writes), and how its command is typed; [] for one that is part of another or saves nothing. A new one fails here
// until it is added, and then its command must take the lock.
const USES = {
  cmdAct: ['act'], draftedAct: ['act'], cmdDecide: ['decide'], cmdMerge: ['merge', 'x'], linkByOwner: ['link', 'set'], graphEdit: ['ticket', 'set', 'x'],
  refiled: ['ticket', 'refile', 'x'], ticketRefile: ['ticket', 'refile', 'x'], decisionGiven: [],
  cmdMachine: ['machine', 'accounts'], cmdGoal: ['goal', 'set'], applyGoalOrder: ['goal', 'order'], cmdChore: ['chore', 'drop', 'x'], cmdRemediate: ['remediate', 'x'],
  citing: [], dispatch: [], cmdCheckPr: [], checkPr: [],
  goalMetApply: [], goalView: [], collectOoda: [], decisionRecords: [], linkIndex: [], // the owner's own yes as it is given, and four views
};
// who may name COMMANDS: only dispatch may run one
const NAMES = { 'dispatch.mjs: dispatch': 1, 'state.mjs: init': 0, 'state.mjs: CHORES': 0, 'engine/guard.mjs: commandWords': 0, 'hub/memory.mjs: recordMemory': 0, 'observe.mjs: plainLessonProblem': 0 };
// A script's code with its comments gone and, unless words, its quoted text and patterns too; what a template holds in
// \${…} is code, and stays. Lines keep their numbers.
// after a closing bracket, a pattern is one that is used at once: /x/.test(y), /x/g.exec(y)
const AFTER_BRACKET = /^\/(?![\s=*])(?:[^/\\[]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[a-z]*\.(test|exec)\(/;
function codeOf(text, words = false) {
  let out = '', i = 0, last = '';
  const put = (c) => { out += c; if (c.trim()) last = c; }, skip = (to) => { for (; i < to; i++) if (words || text[i] === '\n') out += text[i]; };
  const quoted = (q) => { let j = i + 1; while (j < text.length && text[j] !== q && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1; skip(j + 1); last = 'x'; };
  const template = () => { skip(i + 1); while (i < text.length && text[i] !== '`') { if (text[i] === '\\') skip(i + 2); else if (text.startsWith('${', i)) { skip(i + 2); put(' '); last = '{'; code(true); skip(i + 1); put(' '); } else skip(i + 1); } skip(i + 1); last = 'x'; };
  const pattern = () => { let j = i + 1, set = false; while (j < text.length && (set || text[j] !== '/')) { if (text[j] === '[') set = true; if (text[j] === ']') set = false; j += text[j] === '\\' ? 2 : 1; } skip(j + 1); last = 'x'; };
  function code(inner) {
    for (let deep = 0; i < text.length;) {
      const c = text[i];
      if (inner && c === '}' && !deep) return;
      if (text.startsWith('//', i)) { while (i < text.length && text[i] !== '\n') i++; continue; }
      if (text.startsWith('/*', i)) { const to = text.indexOf('*/', i) + 2; while (i < to) { if (text[i] === '\n') out += '\n'; i++; } continue; }
      if (c === "'" || c === '"') { quoted(c); continue; }
      if (c === '`') { template(); continue; }
      // a pattern, or a division: after x++ it divides
      const before = c === '/' ? out.slice(-12) : '';
      if (c === '/' && !/(\+\+|--)\s*$/.test(before) && (/[(,=:[!&|?{};+~%<>*-]/.test(last) || !last || /\b(return|typeof|case|in|of|throw|else|do|void|await|yield)\s*$/.test(before) || (/\)\s*$/.test(before) && AFTER_BRACKET.test(text.slice(i, text.indexOf('\n', i)))))) { pattern(); continue; }
      if (c === '{') deep++; else if (c === '}') deep--;
      put(c); i++;
    }
  }
  code(false);
  return out;
}
// read once for each text: the check below looks at the same scripts again and again
const seen = new Map();
const codeLines = (text) => { if (!seen.has(text)) seen.set(text, [codeOf(text, true).split('\n'), codeOf(text).split('\n')]); return seen.get(text); };
// what a set of sources does: { file: text } -> what each function reads, writes, runs
function sweep(files) {
  const all = Object.values(files).join('\n'), cmds = [...new Set([...all.matchAll(/COMMANDS_[A-Z]+ = \{([\s\S]*?)\n\};/g)].flatMap((m) => [...m[1].matchAll(/\b(cmd[A-Z]\w*)/g)].map((x) => x[1])))];
  const uses = new Set(), names = new Set(), runs = [], calls = [], lost = [];
  for (const [f, text] of Object.entries(files)) {
    let fn = '-';
    const [said, only] = codeLines(text), lines = text.split('\n');
    const count = (c) => only.join('\n').split(c).length;
    if (only.length !== lines.length || count('{') !== count('}') || count('(') !== count(')')) lost.push(f); // it lost its place in this script
    for (const [n, l] of lines.entries()) {
      fn = /^(?:export )?(?:async )?function\*? (\w+)/.exec(l)?.[1] ?? /^(?:export )?(?:const|let) (\w+) =/.exec(l)?.[1] ?? fn;
      const code = said[n] ?? '', bare = only[n] ?? '';
      if (/^import\b/.test(code)) continue;
      if (/\bflags\s*(\.|\?\.)\s*(approved|decision)\b|flagStr\(\s*['"`](approved|decision)['"`]|flags\s*(\?\.)?\[\s*['\"`](approved|decision)['\"`]|\{[^}]*\b(approved|decision)\b[^}]*\}\s*=\s*flags\b/.test(code)) uses.add(fn);
      if (/(?<!\.)\bapproved_by\s*[:,}]|\bapproved_by\s*=(?!=)|[{,]\s*approved: (?!true|false)/.test(bare) || /(^|[{,])\s*['"]approved_by['"]\s*:|\[\s*['"`]approved_by['"`]\s*\]\s*(:|=(?!=))/.test(code)) uses.add(fn);
      if (/\bCOMMANDS\b/.test(bare)) names.add(`${f}: ${fn}`);
      for (const [r] of bare.matchAll(/\bCOMMANDS\s*(?:\??\.\s*\w+|(?:\?\.)?\[[^\]]*\])\s*(?:\?\.)?\(/g)) runs.push(`${f}: ${fn} ${r}`);
      for (const [, c] of bare.matchAll(/(?<!function )\b(cmd[A-Z]\w*)\s*\(/g)) if (cmds.includes(c)) calls.push([fn, c]);
    }
  }
  return { cmds, uses: [...uses].sort(), names: [...names].sort(), runs, calls, lost };
}
const sources = () => Object.fromEntries(fs.readdirSync(LIB, { recursive: true }).filter((f) => f.endsWith('.mjs')).map((f) => [f, read(path.join(LIB, f))]));
const wanted = Object.entries(USES).filter(([, typed]) => typed.length);
// what is wrong with them: a use not listed, a command run past dispatch
function roundTheLock(files) {
  const s = sweep(files), locked = new Set(wanted.map(([f]) => f));
  return [
    ...s.uses.filter((f) => !Object.hasOwn(USES, f)).map((f) => `${f} uses an answer and is not listed`),
    ...s.names.filter((x) => !Object.hasOwn(NAMES, x)).map((x) => `${x} names COMMANDS`),
    ...s.runs.filter((r) => r !== 'dispatch.mjs: dispatch COMMANDS[command](').map((r) => `${r}) runs a command past dispatch`),
    ...s.calls.filter(([, c]) => locked.has(c)).map(([fn, c]) => `${fn} calls ${c} past dispatch`),
  ];
}

test('only dispatch runs a command, after it has taken the locks, and every function that uses an answer is known', () => {
  const files = sources(), s = sweep(files), d = files['dispatch.mjs'];
  assert.ok(s.cmds.length > 50, 'the commands were found');
  assert.deepEqual(s.lost, [], 'every script was read to its end');
  assert.deepEqual(roundTheLock(files), []);
  assert.deepEqual(Object.keys(USES).filter((f) => !s.uses.includes(f)), [], 'listed, and uses none any more');
  assert.equal(s.runs.length, 1);
  assert.ok(d.indexOf('holdSpends(spendNames())') > 0 && d.indexOf('holdSpends(spendNames())') < d.indexOf('COMMANDS[command]()'), 'dispatch takes the locks before it runs the command');
  // and it does see each way round
  for (const [body, why] of [
    ['const { approved } = flags;', /uses an answer/], ["const q = flags['approved'];", /uses an answer/], ['const q = flagStr("decision");', /uses an answer/],
    ["const q = positional[0]; appendLog({ type: 'act', class: 'x', what: 'x', approved_by: q });", /uses an answer/], ["const l = { type: 'act' }; l.approved_by = positional[0];", /uses an answer/],
    ["const q = positional[0]; appendLog({ type: 'act', class: 'x', what: `landed ${q}'s branch`, approved_by: q, refs: ['x'] });", /uses an answer/],
    ["const q = positional[0]; if (q) /it's/.test(q); appendLog({ type: 'act', class: 'x', what: 'x', approved_by: q });", /uses an answer/],
    ["let n = 1; const q = positional[0], half = n++ / 2; appendLog({ type: 'act', class: 'x', what: 'a/b', approved_by: q });", /uses an answer/],
    ["appendLog({ type: 'act', class: 'x', what: 'x', 'approved_by': positional[0] });", /uses an answer/],
    ["const q = positional[0];\n  appendLog({ type: 'act', class: 'x', what: 'x',\n    'approved_by': q,\n  });", /uses an answer/],
    ["const q = positional[0]; if (q)/it's/.test(q); appendLog({ type: 'act', class: 'x', what: 'x', approved_by: q });", /uses an answer/],
    ["const q = positional[0], n = (1 + 2) /2; appendLog({ type: 'act', class: 'x', what: 'a/b', approved_by: q });", /uses an answer/],
    ['COMMANDS.merge();', /names COMMANDS/], ["const run = COMMANDS['merge']; run();", /names COMMANDS/], ['cmdMerge();', /calls cmdMerge past dispatch/],
  ]) assert.match(roundTheLock({ ...files, 'new.mjs': `export function cmdNew() {\n  ${body}\n}\n` }).join('\n'), why, body);
});

test('each command that uses an answer or a decision takes its lock, and a read takes none', () => {
  const q = 'q-20260101-000000000-supervisor', r = 'q-20260102-000000000-supervisor';
  const d = (more) => hand(F, { type: 'decision', class: 'scope-cut', what: 'w', rationale: 'r', refs: [], reversible: true, ...more });
  const on = d({ authority: 'owner', approved_by: r }), its = d({ authority: 'constitution' });
  const cases = [['recurring', ['apply', q], {}, [`answer-${q}`]]]; // its answer is a plain argument
  for (const [, [c, ...pos]] of wanted) {
    cases.push([c, pos, { approved: q }, [`answer-${q}`]], [c, pos, { decision: on }, [`answer-${r}`]], [c, pos, { decision: its }, [`decision-${its}`]], [c, pos, { approved: q, decision: on }, [`answer-${q}`, `answer-${r}`]]);
  }
  cases.push(['a-new-command', [], { approved: [q, r] }, [`answer-${q}`, `answer-${r}`]], ['goal', ['set'], { approved: `${q},../../x,q-../../x` }, [`answer-${q}`]], ['act', [], { approved: 'k-0001-rule' }, []], ['check-pr', [], { approved: q }, []], ['check-ticket', [], { approved: q }, []], ['merge', ['x'], { approved: q, 'dry-run': true }, []]);
  const file = kitProbe(path.join(F.old, 'docs/devteam'), 'spends.mjs', { names: ['out', 'spendNames'], body: `out(JSON.stringify(JSON.parse(process.env.CASES).map(([c, p, f]) => spendNames(c, p, f))));` });
  const p = spawnSync(process.execPath, [file], { cwd: F.old, env: { ...F.env(SUP), CASES: JSON.stringify(cases) }, encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  assert.deepEqual(JSON.parse(p.stdout), cases.map((c) => c[3]));
});

// ---- remediate ----
test('a remediation taken over runs nothing; one that has run waits past 20 s for a busy guard, or takes a lost one again, and its act is written', async () => {
  const F = fleetFixture('acts-remediate', { home: true });
  try {
    const { ran, held, decided, saved, args } = remediable(F);
    const [q, d] = decided();
    const x = await heldThen(F, args(d), `answer-${q}`);
    assert.equal(x.code, 1, x.out);
    assert.match(x.err, TAKEN);
    assert.equal(fs.existsSync(ran), false, 'the script did not run');
    assert.deepEqual(fs.readdirSync(path.join(runOf(F), 'remediations')), [], 'its lock file is gone, so it can be run again');
    const folds = path.join(F.base, 'folds');
    const [, e] = decided(), y = start(F, args(e), { env: { FAST: held, EASE: '1', FOLDS: folds, DEVTEAM_TEST_FOLD_TRACE: path.join(F.base, 'fold-trace') } });
    await until(() => fs.existsSync(ran) || y.code !== null, 'the script to run');
    assert.equal(y.code, null, y.err);
    const h = await guardHeld(F);
    write(held, '');
    await until(() => y.waitedLong() || y.code !== null, 'its act to wait 25 s by its clock');
    assert.equal(y.code, null, y.err);
    h.let();
    await y.done;
    assert.equal(y.code, 0, y.err);
    assert.deepEqual(saved(), [[e], 1]);
    assert.ok(read(folds).includes('free'), 'the reads of the log were seen');
    assert.doesNotMatch(read(folds), /held/, 'the whole log was read under the guard');
    // its hold is found too old at the first write, as after the machine slept: it takes the guard again
    fs.rmSync(ran);
    const [, g] = decided(), z = await start(F, args(g), { env: { OLD: ran } }).done;
    assert.equal(z.code, 0, z.err);
    assert.deepEqual(saved(), [[e, g], 2]);
  } finally { F.done(); }
});

test("a remediation whose act can't be written says it ran and how to record it, and never runs twice; its reading waits on its own", async () => {
  const F = fleetFixture('acts-remediate-lines', { home: true });
  try {
    const log = fileOf(F, 'supervisor'), { ran, held, decided, saved, args } = remediable(F, `echo restarted by the script >&2; [ -e '${path.join(F.base, 'open')}' ] || chmod 444 '${log}'`), [, d] = decided();
    write(held, '');
    let x;
    try { x = await start(F, args(d)).done; } finally { fs.chmodSync(log, 0o644); }
    assert.equal(x.code, 1, x.out);
    assert.match(x.err, /restart-web ran \(ok\), but its act could not be written \(.*\): record it by hand, observe --subject project --kind note --detail "[^]*untrusted production data [^\n]*\nrestarted by the script/);
    assert.equal(read(ran), 'x');
    const again = await start(F, args(d)).done;
    assert.equal(again.code, 1, again.out);
    assert.match(again.err, /was carried out already \(or is running now\)/);
    assert.equal(read(ran), 'x', 'the script ran once');
    assert.deepEqual(saved(), [[], 0]);
    // the log gets busy between the act and its reading
    write(path.join(F.base, 'open'), '');
    fs.rmSync(ran); fs.rmSync(held);
    const [, e] = decided(), gate = path.join(F.base, 'between'), y = start(F, args(e), { env: { BETWEEN: gate, FAST: `${gate}-go`, EASE: '1' } });
    await until(() => fs.existsSync(ran) || y.code !== null, 'the script to run');
    write(gate, '');
    write(held, '');
    await until(() => fs.existsSync(`${gate}-let`) || y.code !== null, 'the act to be written');
    assert.deepEqual(saved(), [[e], 0], y.err);
    const h = await guardHeld(F);
    write(`${gate}-go`, '');
    await until(() => y.waitedLong() || y.code !== null, 'its reading to wait 25 s by its clock');
    assert.equal(y.code, null, y.err);
    h.let();
    await y.done;
    assert.equal(y.code, 0, y.err);
    assert.deepEqual(saved(), [[e], 1]);
    // and one whose reading can't be saved at all says so
    fs.rmSync(ran); fs.rmSync(held);
    const [, f] = decided(), stop = path.join(F.base, 'between-2'), z = start(F, args(f), { env: { BETWEEN: stop } });
    await until(() => fs.existsSync(ran) || z.code !== null, 'the script to run');
    write(stop, '');
    write(held, '');
    await until(() => fs.existsSync(`${stop}-let`) || z.code !== null, 'the act to be written');
    await sealed(log, () => { write(`${stop}-go`, ''); return z.done; });
    assert.equal(z.code, 0, z.err);
    assert.match(z.err, /warning: a-\S+ is saved, but not what restart-web printed \(/);
    assert.deepEqual(saved(), [[e, f], 1]);
  } finally { F.done(); }
});

// ---- secrets ----
// A post of two secrets, the first already in; while the last one's sink runs, `during` is run as a command.
// gate: a folder where each run of that sink leaves a mark, then waits for the file `go`.
let k = 0;
async function lastPost(during, gate = null) {
  k = next();
  const file = path.join(F.base, `during-${k}.json`), js = path.join(F.base, `during-${k}.mjs`), J = JSON.stringify;
  write(file, J(during));
  write(js, [
    "import fs from 'node:fs';", "import { spawnSync } from 'node:child_process';", 'fs.readFileSync(0);',
    `const a = JSON.parse(fs.readFileSync(${J(file)}, 'utf8'));`,
    `if (a) { const e = { ...process.env, DEVTEAM_TEST_HOOK_PAUSE: ${J(file)} }; delete e.DEVTEAM_ROLE; const r = spawnSync(process.execPath, [${J(path.join(F.old, 'docs/devteam/scripts/devteam.mjs'))}, ...a], { cwd: ${J(F.old)}, env: e, encoding: 'utf8' }); if (r.status) { console.error(r.stderr); process.exit(1); } }`,
    ...(gate ? [`fs.writeFileSync(${J(gate)} + '/begun-' + process.pid, '');`, `for (let i = 0; i < 1200 && !fs.existsSync(${J(path.join(gate, 'go'))}); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);`] : []), '',
  ].join('\n'));
  const sf = path.join(F.old, 'docs/devteam/project/settings.md'), sink = `${process.execPath} ${js}`;
  write(sf, read(sf).replace(/ "secret_commands": \[[^\]]*\],/, '').replace('"forge": "git",', () => `"forge": "git", "secret_commands": [${J(sink)}],`));
  write(path.join(F.old, '.gitignore'), `${read(path.join(F.old, '.gitignore')).replace(/^secrets\/\n/m, '')}secrets/\n`);
  F.g(['commit', '-qam', `sink ${k}`], F.old);
  F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  const q = F.ok(F.old, ['ask', '--kind', 'owner-action', '--question', `Post the keys for server ${k}`, '--secrets', J([{ name: 'FIRST', sink: 'file:secrets/first.txt' }, { name: 'LAST', sink: `stdin:${sink}` }]), '--stake', '1', '--urgency', '1'], SUP).split('\n')[0];
  F.ok(F.old, ['secret', 'post', q, '--json'], {}, J({ FIRST: 'one' }));
  return q;
}
const has = (c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0, real = has('sops') && has('age-keygen');
if (process.env.DEVTEAM_TEST_SOPS === '1') assert.ok(real, 'DEVTEAM_TEST_SOPS=1 but sops or age-keygen is not on PATH');
const sets = (q) => lines(F).filter((l) => l.type === 'question' && l.op === 'set' && l.id === q);
const answers = (q) => sets(q).filter((s) => s.answer !== undefined).map((s) => s.answer);

test("a question answered Can't right now while its last secret is stored keeps that answer", async () => {
  const q = await lastPost(null);
  write(path.join(F.base, `during-${k}.json`), JSON.stringify(['answer', q, "Can't right now"]));
  const x = await start(F, ['secret', 'post', q, '--json'], { role: {}, input: JSON.stringify({ LAST: 'two' }) }).done;
  assert.equal(x.code, 0, x.err);
  assert.deepEqual(answers(q), ["Can't right now"]);
  assert.deepEqual(sets(q).at(-1).secrets_posted.map((p) => p.name), ['FIRST', 'LAST']);
  assert.ok(lines(F).some((o) => o.type === 'observation' && (o.refs ?? []).includes(q) && /^warning: .* was answered while its secrets were being stored/.test(o.detail)), 'the warning is saved');
  assert.doesNotMatch(x.out, /is answered/);
  assert.match(x.out, new RegExp(`^posted LAST\\. ${q} was answered while its secrets were being stored, and that stands\\.$`, 'm'));
});

test('a question withdrawn while its last secret is stored stays withdrawn', async () => {
  const { q, x, go } = await storing();
  F.ok(F.old, ['withdraw', q, '--reason', 'not needed'], SUP);
  await go();
  assert.equal(x.code, 0, x.err);
  assert.deepEqual(answers(q), []);
  assert.match(x.out, new RegExp(`^posted LAST\\. ${q} was withdrawn while its secrets were being stored, and that stands\\.$`, 'm'));
});

test("Can't right now given while the finished post waits for a busy log stands too", async () => {
  const gate = fs.mkdtempSync(path.join(F.base, 'gate-')), q = await lastPost(null, gate);
  const x = start(F, ['secret', 'post', q, '--json'], { role: {}, input: JSON.stringify({ LAST: 'two' }) });
  await until(() => fs.readdirSync(gate).some((f) => f.startsWith('begun-')) || x.code !== null, 'the post to store its secret');
  assert.equal(x.code, null, x.err);
  const h = await guardHeld(F);
  write(path.join(gate, 'go'), '');
  await until(() => x.waits() || x.code !== null, 'the post to wait for the log');
  const at = new Date().toISOString();
  fs.appendFileSync(path.join(logOf(F), `owner-${at.slice(0, 7)}.jsonl`), line({ type: 'question', op: 'set', id: q, at, by: 'owner', channel: 'cli', answer: "Can't right now" }));
  h.let();
  await x.done;
  assert.equal(x.code, 0, x.err);
  assert.deepEqual(answers(q), ["Can't right now"]);
  assert.deepEqual(sets(q).at(-1).secrets_posted.map((p) => p.name), ['FIRST', 'LAST']);
});

test('a post whose line cannot be written says the secret is stored and to post again, and that works', async () => {
  const q = await lastPost(null), own = path.join(logOf(F), `owner-${new Date().toISOString().slice(0, 7)}.jsonl`), args = ['secret', 'post', q, '--json'], opts = { role: {}, input: JSON.stringify({ LAST: 'two' }) };
  fs.chmodSync(own, 0o444);
  let x;
  try { x = await start(F, args, opts).done; } finally { fs.chmodSync(own, 0o644); }
  assert.equal(x.code, 1, x.out);
  assert.match(x.err, /LAST stored, but not recorded \(.*\): post again to record it/);
  assert.deepEqual(answers(q), []);
  const y = await start(F, args, opts).done;
  assert.equal(y.code, 0, y.err);
  assert.deepEqual(answers(q), ['Posted 2 secrets']);
  // beside one that could not be stored, that one is named too
  write(path.join(F.base, `during-${k}.json`), JSON.stringify(['no-such-command']));
  const both = F.ok(F.old, ['ask', '--kind', 'owner-action', '--question', 'Post two more keys', '--secrets', JSON.stringify([{ name: 'GOOD', sink: 'file:secrets/good.txt' }, { name: 'BAD', sink: `stdin:${process.execPath} ${path.join(F.base, `during-${k}.mjs`)}` }]), '--stake', '1', '--urgency', '1'], SUP).split('\n')[0];
  let z;
  await sealed(own, async () => { z = await start(F, ['secret', 'post', both, '--json'], { role: {}, input: JSON.stringify({ GOOD: 'three', BAD: 'four' }) }).done; });
  assert.equal(z.code, 1, z.out);
  assert.match(z.err, /GOOD stored, but not recorded \(.*\): post again to record it\nnot posted:\n  - BAD → /);
});

// a finished post, stopped as it stores its secret until go()
async function storing() {
  const gate = fs.mkdtempSync(path.join(F.base, 'gate-')), q = await lastPost(null, gate), mark = path.join(gate, 'busy');
  const x = start(F, ['secret', 'post', q, '--json'], { role: {}, input: JSON.stringify({ LAST: 'two' }), env: moving(F, mark, { type: 'question', id: q, blocks: [] }) });
  await until(() => fs.readdirSync(gate).some((f) => f.startsWith('begun-')) || x.code !== null, 'the post to store its secret');
  assert.equal(x.code, null, x.err);
  return { q, x, busy: () => write(mark, ''), go: () => { write(path.join(gate, 'go'), ''); return x.done; } };
}

test('a finished post answers nothing when the log was too busy to check its question again', async () => {
  const { q, x, busy, go } = await storing();
  busy();
  await go();
  assert.equal(x.code, 0, x.err);
  assert.deepEqual(answers(q), []);
  assert.deepEqual(sets(q).findLast((l) => l.secrets_posted).secrets_posted.map((p) => p.name), ['FIRST', 'LAST']);
  assert.ok(lines(F).some((o) => o.type === 'observation' && (o.refs ?? []).includes(q) && /^warning: the log was too busy to check/.test(o.detail)), 'the warning is saved');
  assert.match(x.out, new RegExp(`^posted LAST\\. the log was too busy to check ${q} again, so posting its secrets does not answer it: if it is still open, it needs an answer\\.$`, 'm'));
});

test("a post after Can't right now, whose note or line cannot be written, never says to post again", async () => {
  const { q, x, go } = await storing();
  F.ok(F.old, ['answer', q, "Can't right now"], {});
  await sealed(fileOf(F, 'supervisor'), go);
  assert.equal(x.code, 0, x.err);
  assert.match(x.err, /LAST stored and recorded; only the note of the warning above could not be saved, so there is nothing to post again/);
  assert.deepEqual(sets(q).at(-1).secrets_posted.map((p) => p.name), ['FIRST', 'LAST']);
  const b = await storing();
  F.ok(F.old, ['answer', b.q, "Can't right now"], {});
  await sealed(fileOf(F, 'owner'), b.go);
  assert.equal(b.x.code, 1, b.x.out);
  assert.match(b.x.err, new RegExp(`LAST stored, but not recorded \\(.*\\): ${b.q} was answered meanwhile and takes no more posts, so tell the supervisor`));
  assert.doesNotMatch(b.x.err, /post again/);
});

test('a post whose log cannot be read either still says the secret is stored', async () => {
  const { q, x, go } = await storing();
  await sealed(fileOf(F, 'owner'), go, 0o000);
  assert.equal(x.code, 1, x.out);
  assert.match(x.err, /LAST stored, but not recorded \(.*\): post again to record it, or tell the supervisor if that is refused/);
  assert.deepEqual(answers(q), []);
});

test("an encrypted store posted after Can't right now, with another secret still to post, says it can't land on this answer", { skip: !real }, async () => {
  const key = spawnSync('age-keygen', { encoding: 'utf8' }).stdout, store = path.join(F.old, 'secrets/app.enc.env');
  write(path.join(F.old, '.gitignore'), `${read(path.join(F.old, '.gitignore')).replace(/^secrets\/\n/m, '')}secrets/*.dec\n`);
  write(store, 'SEED=1\n');
  assert.equal(spawnSync('sops', ['-e', '-i', '--age', /age1[a-z0-9]+/.exec(key)[0], '--input-type', 'dotenv', '--output-type', 'dotenv', store]).status, 0);
  F.g(['add', '-f', 'secrets/app.enc.env', '.gitignore'], F.old); F.g(['commit', '-qm', 'store'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
  write(path.join(F.old, 'secrets/app-age-key.dec'), key);
  const q = F.ok(F.old, ['ask', '--kind', 'owner-action', '--question', 'Post the store key', '--secrets', JSON.stringify([{ name: 'ONE', sink: 'sops:secrets/app.enc.env:ONE' }, { name: 'TWO', sink: 'file:secrets/two.txt' }]), '--stake', '1', '--urgency', '1'], SUP).split('\n')[0];
  const h = await guardHeld(F), x = start(F, ['secret', 'post', q, '--json'], { role: {}, input: JSON.stringify({ ONE: 'value-one-9' }) });
  await until(() => x.waits() || x.code !== null, 'the post to wait for the log');
  assert.equal(x.code, null, x.err);
  const at = new Date().toISOString();
  fs.appendFileSync(fileOf(F, 'owner'), line({ type: 'question', op: 'set', id: q, at, by: 'owner', channel: 'cli', answer: "Can't right now" }));
  h.let();
  await x.done;
  assert.equal(x.code, 0, x.err);
  assert.match(x.out, /^posted ONE\. \S+ was answered while its secrets were being stored, and that stands\. The encrypted store waits in chore-secret-\S+: it can't land on this answer, so ask again for its secrets\.$/m);
  assert.doesNotMatch(x.out + x.err, /value-one-9|AGE-SECRET-KEY/);
});

test('two posts of the last secret leave one answer', async () => {
  const gate = fs.mkdtempSync(path.join(F.base, 'gate-')), begun = () => fs.readdirSync(gate).filter((f) => f.startsWith('begun-')).length;
  const q = await lastPost(null, gate);
  const post = () => start(F, ['secret', 'post', q, '--json'], { role: {}, input: JSON.stringify({ LAST: 'two' }), env: { ANY_WAIT: '1' } });
  const x = post();
  await until(() => begun() === 1 || x.code !== null, 'the first post to store its secret');
  assert.equal(x.code, null, x.err);
  const y = post();
  await until(() => y.waits() || begun() === 2 || y.code !== null, 'the second post to wait for it');
  assert.equal(y.code, null, 'it had not been turned away before');
  write(path.join(gate, 'go'), '');
  const r = await Promise.all([x.done, y.done]);
  assert.ok(r.some((j) => j.code === 0), r.map((j) => j.err).join('\n'));
  assert.deepEqual(answers(q), ['Posted 2 secrets']);
});

// ---- recurring, and the old digests ----
for (const [job, made] of [['tidy', chore], ['pins', wchore]]) test(`recurring start asks the forge about an open run before its save, never under the guard: ${job === 'tidy' ? "the supervisor's" : "a worker's"}`, async () => {
  const at = NOW - 2 * DAY, was = `chore-recurring-${job}-${ymd(at)}`, T = recurring(`acts-forge-${job}`, { [job]: made({ every: '1d' }) }, { gh: true });
  try {
    T.addLine(job, { slot: iso(NOW - 10 * DAY), ref: was, at });
    T.prs({ [was]: [{ number: 9, closedAt: iso(NOW - DAY), mergedAt: null }] });
    const s = shims(T);
    // the log moves at each look, so its start line is decided in the round that reads under the guard
    const other = JSON.stringify({ id: `a-${stamp(new Date(NOW))}-supervisor`, type: 'act', op: 'new', at: iso(NOW - HOUR), by: 'supervisor', class: 'worker-slots', what: 'x', refs: [`recurring:${job}`], reversible: true });
    const env = { ...s.on(T.env().PATH), MOVE: other, MOVE_TO: path.join(logOf(T), `supervisor-${iso(NOW).slice(0, 7)}.jsonl`) };
    // what the forge says can't be kept: the check has no answer, and does not ask again itself
    const kept = path.join(runOf(T), 'recurring/prs.json');
    fs.mkdirSync(kept, { recursive: true });
    const x = start(T, ['recurring', 'start', job], { env });
    assert.equal((await x.done).code, 1);
    assert.match(x.err, new RegExp(`${job} is already started \\(${was}`));
    assert.deepEqual([s.underGuard(), s.calls().filter((c) => c.startsWith('no gh pr list')).length], [[], 1]);
    fs.rmdirSync(kept);
    T.ok(['recurring', 'start', job], env);
    assert.equal(lastDecision(T).rounds, 4, JSON.stringify(lastDecision(T)));
    assert.ok(s.calls().some((c) => c.startsWith('no gh pr list')), 'the shim saw the forge asked');
    assert.deepEqual(s.underGuard(), []);
  } finally { T.done(); }
});

test('recurring start and done look again: a job main dropped starts nothing, a run finished meanwhile is not finished twice', async () => {
  const T = recurring('acts-moved', { pins: wchore({ every: '1d' }), tidy: chore({ every: '1d' }) });
  try {
    const open = `chore-recurring-tidy-${ymd(NOW - DAY)}`, slot = iso(NOW - DAY);
    T.addLine('tidy', { slot, ref: open, at: NOW - DAY });
    const waiting = async (args, move) => {
      const h = await guardHeld(T), x = start(T, args);
      await until(() => x.waits() || x.code !== null, `${args.join(' ')} to wait`);
      assert.equal(x.code, null, x.err);
      move();
      h.let();
      return x.done;
    };
    const d = await waiting(['recurring', 'done', 'tidy', '--abandoned', 'no need'], () => T.addLine('tidy', { status: 'abandoned', slot, ref: open, at: Date.now() - 1000 }));
    assert.equal(d.code, 1, d.out);
    assert.match(d.err, new RegExp(`${open} was finished meanwhile \\(abandoned\\); nothing was logged`));
    assert.equal(T.runLines('tidy').filter((l) => l.run.status === 'abandoned').length, 1);
    // the merge of its own run ends it too: its act names the run's branch
    const next = `chore-recurring-tidy-${ymd(NOW)}`;
    T.addLine('tidy', { slot: iso(NOW - 1000), ref: next, at: Date.now() });
    const m = await waiting(['recurring', 'done', 'tidy', '--abandoned', 'no need'], () => T.mergeChore(next, Date.now()));
    assert.equal(m.code, 1, m.out);
    assert.match(m.err, new RegExp(`${next} was finished meanwhile \\(done\\); nothing was logged`));
    const main = (change) => { const f = path.join(T.old, 'docs/devteam/project/recurring.json'), jobs = JSON.parse(read(f)); change(jobs); write(f, `${JSON.stringify(jobs, null, 2)}\n`); T.g(['commit', '-qam', 'jobs']); T.g(['push', '-q', 'origin', 'HEAD:main']); T.g(['fetch', '-q', 'origin']); };
    const hands = await waiting(['recurring', 'start', 'pins'], () => main((jobs) => { jobs.pins = { ...jobs.tidy }; }));
    assert.equal(hands.code, 1, hands.out);
    assert.match(hands.err, /pins changed on main meanwhile: run it again/);
    main((jobs) => { jobs.pins = wchore({ every: '1d' }); });
    const s = await waiting(['recurring', 'start', 'pins'], () => main((jobs) => { delete jobs.pins; }));
    assert.equal(s.code, 1, s.out);
    assert.match(s.err, /no job pins on main/);
    assert.deepEqual(T.ticketsOf('pins'), []);
    T.addLine('tidy', { slot, ref: `chore-recurring-tidy-${ymd(NOW - 2 * DAY)}`, at: Date.now() });
    const gone = await waiting(['recurring', 'done', 'tidy', '--abandoned', 'no need'], () => main((jobs) => { delete jobs.tidy; }));
    assert.equal(gone.code, 1, gone.out);
    assert.match(gone.err, /no job tidy on main/);
  } finally { T.done(); }
});

test('recurring ticket decides again: a fix ticket written while it waited is not written twice', async () => {
  const T = recurring('acts-fix', { probe: { kind: 'check', title: 'A probe', what: 'it works', every: '1d', run: 'false', fail_after: 1 } });
  try {
    T.hand('supervisor', { type: 'observation', source: 'recurring', kind: 'recurring-run', subject: 'recurring:probe', detector: 'recurring', detail: 'probe: failed', severity: 2, valence: -1, source_key: 'recurring:probe:x', run: { status: 'fail', slot: iso(NOW - HOUR), seconds: 1, excerpt: 'no' } }, NOW - HOUR);
    const args = (id) => ['recurring', 'ticket', 'probe', '--id', id, '--touches', 'ops/**'], h = await guardHeld(T), x = start(T, args('ops-93-fix'));
    await until(() => x.waits() || x.code !== null, 'recurring ticket to wait');
    assert.equal(x.code, null, x.err);
    T.hand('supervisor', { type: 'ticket', feature: 'chores', id: 'ops-94-fix', title: 'Fix: A probe', component: 'ops', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ops/x'], done_when: ['x'] }, Date.now() - 2000);
    T.hand('supervisor', { type: 'act', class: 'add-ticket', what: 'added ticket ops-94-fix to fix the failing check probe', refs: ['ops-94-fix', 'recurring:probe'], reversible: true }, Date.now() - 1000);
    h.let();
    await x.done;
    assert.equal(x.code, 1, x.out);
    assert.match(x.err, /probe is already being fixed by ops-94-fix/);
    assert.deepEqual(lines(T).filter((l) => l.type === 'ticket' && /^ops-9[34]/.test(l.id)).map((l) => l.id), ['ops-94-fix']);
  } finally { T.done(); }
});

test('a recurring ticket or start whose later lines could not be saved says so, and how to finish', async () => {
  const T = recurring('acts-half', { probe: { kind: 'check', title: 'A probe', what: 'it works', every: '1d', run: 'false', fail_after: 1 }, pins: wchore({ every: '1d' }) });
  try {
    T.hand('supervisor', { type: 'observation', source: 'recurring', kind: 'recurring-run', subject: 'recurring:probe', detector: 'recurring', detail: 'probe: failed', severity: 2, valence: -1, source_key: 'recurring:probe:x', run: { status: 'fail', slot: iso(NOW - HOUR), seconds: 1, excerpt: 'no' } }, NOW - HOUR);
    const run = (args, env = {}) => start(T, args, { env }).done, acts = (id) => lines(T).filter((l) => l.type === 'act' && (l.refs ?? []).includes(id)).length, full = { NOROOM: '"type":"act"' };
    const x = await run(['recurring', 'ticket', 'probe', '--id', 'ops-93-fix', '--touches', 'ops/**'], full);
    assert.equal(x.code, 1, x.out);
    assert.match(x.out, /added ops-93-fix/);
    const [, cls, to, words] = /ops-93-fix is saved, but not the act that makes it probe's fix ticket.*: act --class (\S+) --refs (.*) -- "(.*)"/.exec(x.err) ?? assert.fail(x.err);
    assert.equal(acts('ops-93-fix'), 0);
    const y = await run(['act', '--class', cls, '--refs', ...to.split(' '), '--', words]);
    assert.equal(y.code, 0, y.err);
    assert.equal(acts('ops-93-fix'), 1);
    const s = await run(['recurring', 'start', 'pins'], full);
    assert.equal(s.code, 1, s.out);
    assert.match(s.err, /its ticket is saved, but not the act that added it or its started run: run recurring start pins again before its worker starts/);
    const [, t, log] = /, and log the act that added it: act --class add-ticket --refs (\S+ recurring:pins) -- "(.*)"/.exec(s.err) ?? assert.fail(s.err);
    assert.equal(T.runLines('pins').length, 0);
    const again = await run(['recurring', 'start', 'pins']);
    assert.equal(again.code, 0, again.err);
    assert.equal(T.ticketsOf('pins').length, 1);
    assert.equal(T.runLines('pins').length, 1);
    const added = await run(['act', '--class', 'add-ticket', '--refs', ...t.split(' '), '--', log]);
    assert.equal(added.code, 0, added.err);
    assert.equal(acts(T.ticketsOf('pins')[0].id ?? t.split(' ')[0]), 1);
  } finally { T.done(); }
});

test('old stuck-work questions are withdrawn in one save, but for one that closed meanwhile, and a busy log leaves them for the next look', async () => {
  const ask = () => asked(F, 'stuck-work'), [a, b, c] = [ask(), ask(), ask()], shut = (q) => sets(q).filter((l) => l.status === 'withdrawn').length;
  const file = kitProbe(path.join(F.old, 'docs/devteam'), 'close-stuck.mjs', { names: ['closeStuckQuestions'], body: 'closeStuckQuestions();' });
  const look = (env) => start(F, [], { file, env });
  const h = await guardHeld(F), x = look({ FAST: F.old });
  await x.done;
  assert.equal(x.code, 0, x.err);
  assert.deepEqual([shut(a), shut(b), shut(c)], [0, 0, 0], 'left for the next look');
  const y = look();
  await until(() => y.waits() || y.code !== null, 'the look to wait');
  hand(F, { type: 'question', op: 'set', id: a, status: 'withdrawn', reason: 'x' });
  h.let();
  await y.done;
  assert.equal(y.code, 0, y.err);
  assert.deepEqual([shut(a), shut(b), shut(c)], [1, 1, 1]);
});

// the job's worktrees, whatever day they were made on
const made = (T, job) => fs.readdirSync(path.join(T.old, '.worktrees')).filter((f) => f.startsWith(`chore-recurring-${job}-`));
test('recurring start that has made its worktree waits past 20 s for a busy guard, and its line is written, once', async () => {
  const T = recurring('acts-start', { tidy: chore({ every: '1d' }), mop: chore({ every: '1d' }) });
  try {
    const h = await guardHeld(T), x = start(T, ['recurring', 'start', 'tidy'], { env: { FAST: T.old, EASE: '1' } });
    await until(() => x.waitedLong() || x.code !== null, 'start to wait 25 s by its clock');
    assert.equal(x.code, null, x.err);
    assert.equal(made(T, 'tidy').length, 1, 'the worktree is made by then');
    h.let();
    await x.done;
    assert.equal(x.code, 0, x.err);
    assert.equal(T.runLines('tidy').filter((l) => l.run.status === 'started').length, 1);
    // its line there already when it saves
    const g = await guardHeld(T), y = start(T, ['recurring', 'start', 'mop']);
    await until(() => (y.waits() && made(T, 'mop').length) || y.code !== null, 'start to wait');
    assert.equal(y.code, null, y.err);
    T.addLine('mop', { slot: iso(NOW - HOUR), ref: made(T, 'mop')[0], at: Date.now() - 1000 });
    g.let();
    await y.done;
    assert.equal(y.code, 0, y.err);
    assert.equal(T.runLines('mop').filter((l) => l.run.status === 'started').length, 1);
  } finally { T.done(); }
});

test('recurring done that has removed the empty worktree waits past 20 s for a busy guard, and its line is written', async () => {
  const T = recurring('acts-done', { tidy: chore({ every: '1d' }) });
  try {
    T.ok(['recurring', 'start', 'tidy']);
    const h = await guardHeld(T), x = start(T, ['recurring', 'done', 'tidy', '--nothing', 'all tidy'], { env: { FAST: T.old, EASE: '1' } });
    await until(() => x.waitedLong() || x.code !== null, 'done to wait 25 s by its clock');
    assert.equal(x.code, null, x.err);
    assert.deepEqual(made(T, 'tidy'), [], 'the worktree is gone by then');
    // its line is written even if main drops the job now
    write(path.join(T.old, 'docs/devteam/project/recurring.json'), '{}\n'); T.g(['commit', '-qam', 'no jobs']); T.g(['push', '-q', 'origin', 'HEAD:main']); T.g(['fetch', '-q', 'origin']);
    h.let();
    await x.done;
    assert.equal(x.code, 0, x.err);
    assert.equal(T.runLines('tidy').filter((l) => l.run.status === 'nothing').length, 1);
  } finally { T.done(); }
});

test('no function of the lists still waits for this ticket', () => {
  const dir = path.join(LIB, '../../../../test/fixtures/log-writers');
  const waiting = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => Object.entries(JSON.parse(read(path.join(dir, f))).functions).filter(([, e]) => (e.tickets ?? []).includes('kit-2087')).map(([fn]) => `${f}: ${fn}`));
  assert.deepEqual(waiting, []);
});
