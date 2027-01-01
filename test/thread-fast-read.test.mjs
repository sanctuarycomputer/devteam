// Thread commands read threads alone (threadLog): show, reply, say, working and list skip every line
// of another type before it is parsed, and keep each file's parse in run/cache/thread-lines.json, so
// a later command reads only the files written since. What they print, refuse and write must be what
// the whole log's fold gives: each case runs the kit as it is and the kit with threadLog put back to
// readLog (FULL), and compares every byte. Then, on a log of 24 MB live and landed, a reply spends
// well under half a whole fold's time on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { kitDecl } from './lib/kit-code.mjs';
import { editKit } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('thread commands: the same as the whole fold, and quick on a big log', async (t) => {
  const F = threadsFixture('fastread');
  t.after(() => F.done());
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  // FULL: the same kit in a folder of its own, its threadLog the whole fold
  const KIT = path.join(F.old, 'docs/devteam'), FULL_KIT = path.join(F.base, 'full/docs/devteam');
  fs.cpSync(KIT, FULL_KIT, { recursive: true, filter: (f) => !/[\\/](project|run)([\\/]|$)/.test(f.slice(KIT.length)) });
  editKit(FULL_KIT, kitDecl(FULL_KIT, 'threadLog').text, 'const threadLog = () => readLog();');
  const FULL = path.join(FULL_KIT, 'scripts/devteam.mjs');
  // the supervisor's pane is none here: a turn is recorded as not delivered, by both kits alike.
  // FULL runs as itself (DEVTEAM_OWN_KIT): a kit run in another kit's repo is otherwise handed to that one
  const run = (script, args, role = {}) => { const e = F.env(role); delete e.DEVTEAM_SUPERVISOR; if (script === FULL) e.DEVTEAM_OWN_KIT = '1'; return runNode(script, args, { cwd: F.old, env: e }); };
  const store = path.join(F.old, 'docs/devteam/run/cache/thread-lines.json');
  // a read: both kits, every byte of stdout and stderr and the status
  const same = (args, role = {}) => {
    const a = run(FULL, args, role);
    const b = run(DT, args, role);
    assert.deepEqual({ status: b.status, out: b.stdout, err: b.stderr }, { status: a.status, out: a.stdout, err: a.stderr }, args.join(' '));
    return b;
  };
  // a refusal: both kits refuse it alike (the log put back between them, should one write)
  const refused = (args, role, why) => {
    const snap = F.snapLog();
    const once = (script) => { try { const r = run(script, args, role); return { status: r.status, out: r.stdout, err: r.stderr }; } finally { F.restoreLog(snap); } };
    const a = once(FULL);
    const b = once(DT);
    assert.deepEqual(b, a, args.join(' '));
    assert.notEqual(b.status, 0, args.join(' '));
    assert.match(b.err, why);
  };
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const RESP = { DEVTEAM_ROLE: 'responder' };
  const ok = (args, role = {}) => { const r = run(DT, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim().split('\n')[0]; };

  const A = ok(['thread', 'new', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}`, quote: 'Launch checkout' }), '--', 'Narrow this to the EU launch']);
  ok(['thread', 'reply', A, 'On it: EU only.', '--refs', `goal:${F.goal}`, '--pending'], SUP);
  const q = ok(['thread', 'ask', A, '--kind', 'owner-decision', '--reasons', 'missing-info', '--question', 'Ship the EU launch first?', '--goal', F.goal], SUP);
  ok(['thread', 'say', A, 'Yes, and keep the old prices']);
  const B = ok(['thread', 'new', '--', 'Why is the dashboard slow?']);
  ok(['thread', 'reply', B, 'Looking at it.', '--pending'], RESP);
  const C = ok(['thread', 'new', '--', 'A thread a hand-written line resolves']);
  const D = ok(['thread', 'new', '--', 'A thread the responder hands over']);
  // a handoff from the responder, open (no supervisor turn after it), and the lines threadLog must
  // still read: a line of another type whose later "id" and "type" keys make it a set on a thread
  // (JSON keeps the last), a turn whose type is spelt with an escape, and a turn not in the kit's order
  F.hand('responder', { type: 'message', id: 'm-20000101-000000000-responder', kind: 'handoff', to: 'supervisor', thread: D, text: 'needs the supervisor' }, 30000, 'responder.jsonl');
  const at = (ago) => new Date(Date.now() - ago).toISOString();
  const raw = (file, text) => fs.appendFileSync(path.join(F.logDir, file), `${text}\n`);
  const month = new Date().toISOString().slice(0, 7);
  raw(`owner-${month}.jsonl`, `{"v":1,"id":"a-20000101-000000000-owner","type":"act","op":"set","at":"${at(20000)}","by":"owner","channel":"cli","id":"${C}","type":"thread","status":"resolved","outcome":null}`);
  raw(`supervisor-${month}.jsonl`, `{"v":1,"id":"u-20000101-000000001-supervisor","type":"t\\u0075rn","op":"new","at":"${at(15000)}","by":"supervisor","thread":"${B}","text":"spelt with an escape"}`);
  raw(`supervisor-${month}.jsonl`, JSON.stringify({ type: 'turn', v: 1, op: 'new', id: 'u-20000101-000000002-supervisor', at: at(10000), by: 'supervisor', thread: B, text: 'keys in another order' }));

  await t.test('show, list and their JSON match the whole fold byte for byte', () => {
    // FULL really is the whole fold: it keeps no thread parse, and the kit does
    fs.rmSync(store, { force: true });
    assert.equal(run(FULL, ['thread', 'list', '--all', '--json']).status, 0);
    assert.ok(!fs.existsSync(store), 'the whole fold keeps no thread parse');
    const views = JSON.parse(same(['thread', 'list', '--all', '--json']).stdout);
    assert.equal(views.find((v) => v.id === C).status, 'resolved', 'the set hidden behind an act line counts');
    assert.ok(views.find((v) => v.id === B).turns.some((u) => u.text === 'spelt with an escape'));
    for (const v of views) { same(['thread', 'show', v.id, '--json']); same(['thread', 'show', v.id]); }
    for (const args of [['--waiting'], ['--waiting', '--json'], ['--waiting', '--responder', '--json'], ['--open']]) same(['thread', 'list', ...args], SUP);
    assert.match(same(['thread', 'list', '--waiting'], SUP).stdout, new RegExp(`${D} .*handoff`));
    assert.ok(fs.existsSync(store), 'the parse is kept');
  });

  await t.test('a line written after the parse was kept is read, in the live file and on main', () => {
    // Every turn this case writes carries an id no clock gives. hand would build one from the time it
    // dates the line, and a line dated in the millisecond of a turn the kit wrote (the supervisor's
    // reply and ask above, some seconds ago) gets that turn's id, which both folds drop as a duplicate
    // (kit-1294). Each turn, once written, is the only line in the log with its id.
    let n = 0;
    const handId = () => `u-20000102-${String(++n).padStart(9, '0')}-supervisor`;
    const onlyLine = (id) => {
      const holds = fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter((l) => l.includes(`"id":"${id}"`)));
      assert.equal(holds.length, 1, `the turn written by hand, ${id}, is the only line with its id: ${holds.join(' | ')}`);
      return id;
    };
    // all in one file, named here: by their dates they could fall in two months' parts, and the edits below need them together
    const handTurn = (thread, text, ago) => onlyLine(F.hand('supervisor', { id: handId(), type: 'turn', thread, text }, ago, `supervisor-${month}.jsonl`));
    same(['thread', 'show', B, '--json']);
    const kept = handTurn(B, 'written by hand after the parse was kept', 5000);
    const seen = JSON.parse(same(['thread', 'show', B, '--json']).stdout).turns;
    assert.ok(seen.some((u) => u.id === kept && u.text === 'written by hand after the parse was kept'), `${kept} is read: ${seen.map((u) => u.id).join(' ')}`);
    // an edit anywhere in what was parsed, far (over 4 KB) before where the parse ended, is read:
    // the same size (only the mtime moves), then an edit and an append (the store written afresh
    // first, so it holds the lines that change)
    const sup = path.join(F.logDir, `supervisor-${month}.jsonl`);
    for (let i = 0; i < 40; i++) handTurn(D, `filler ${i} ${'x'.repeat(200)}`, 3900 - i);
    fs.rmSync(store);
    same(['thread', 'show', B, '--json']);
    const edit = (from, to) => { const was = cliRead(fs.readFileSync, fs, sup, 'utf8'); assert.ok(was.indexOf(from) >= 0 && was.length - was.indexOf(from) > 8192, from); fs.writeFileSync(sup, was.replace(from, to)); };
    const texts = (id) => JSON.parse(same(['thread', 'show', id, '--json']).stdout).turns.map((u) => u.text);
    edit('written by hand after the parse was kept', 'WRITTEN BY HAND AFTER THE PARSE WAS KEPT');
    assert.ok(texts(B).includes('WRITTEN BY HAND AFTER THE PARSE WAS KEPT'), 'an edit of the same size');
    fs.rmSync(store);
    same(['thread', 'show', B, '--json']);
    edit('keys in another order', 'KEYS IN ANOTHER ORDER');
    handTurn(B, 'and one more', 3000);
    const after = texts(B);
    assert.ok(after.includes('KEYS IN ANOTHER ORDER') && after.includes('and one more'), `an edit, then an append: ${after.join(' | ')}`);
    // a store whose kept lines aren't log lines is no store: the file is read again, nothing refused
    // (written afresh first, so every entry in it stands)
    fs.rmSync(store);
    assert.equal(run(DT, ['thread', 'show', B, '--json']).status, 0);
    const j = JSON.parse(cliRead(fs.readFileSync, fs, store, 'utf8'));
    j.files[path.basename(sup)].lines.push({});
    fs.writeFileSync(store, JSON.stringify(j));
    texts(B);
    same(['thread', 'list', '--waiting'], SUP);
    // landed: the checkout's copy and main's blob change, and the live file stays as it was
    F.land();
    same(['thread', 'show', B, '--json']);
    same(['thread', 'list', '--all', '--json']);
    // main moves on with this checkout's files untouched (a fetch): only main's blob of the file changed
    F.g(['clone', '-q', F.org, F.neu], F.base);
    const rel = `docs/devteam/project/log/supervisor-${month}.jsonl`;
    const d = new Date(Date.now() - 1000).toISOString();
    fs.appendFileSync(path.join(F.neu, rel), `${JSON.stringify({ v: 1, op: 'new', id: handId(), type: 'turn', at: d, by: 'supervisor', thread: B, text: 'landed from another clone' })}\n`);
    for (const args of [['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'chore-log'], ['push', '-q', 'origin', 'main']]) F.g(args, F.neu);
    F.g(['fetch', '-q', 'origin'], F.old);
    assert.ok(JSON.parse(same(['thread', 'show', B, '--json']).stdout).turns.some((u) => u.text === 'landed from another clone'));
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
    same(['thread', 'show', B, '--json']);
  });

  await t.test('every refusal and role check is the same', () => {
    refused(['thread', 'reply', A, 'x'], { DEVTEAM_ROLE: 'worker' }, /./);
    refused(['thread', 'reply', C, 'Done.'], RESP, /is resolved: the owner closed it/);
    refused(['thread', 'reply', A, 'Done.', '--anyway'], SUP, /--anyway is the responder's/);
    refused(['thread', 'reply', A, 'Also this.', '--refs', 'question:q-20000101-000000000-supervisor'], SUP, /names no question in the log/);
    refused(['thread', 'reply', A, 'Did that answer it?'], SUP, /no Inbox question holds/);
    refused(['thread', 'reply', B, 'Following up.', '--re', 'u-20000101-000000000-supervisor'], SUP, /not your pending turn in this thread/);
    refused(['thread', 'say', C, 'more'], {}, /is resolved; reopen it first/);
    refused(['thread', 'reply', 't-20000101-000000000-owner', 'x'], SUP, /no thread/);
    refused(['thread', 'working', B], {}, /run by the agent session/);
    refused(['thread', 'show', 't-20000101-000000000-owner', '--json'], {}, /no thread/);
  });

  await t.test('a reply writes what the whole fold would: the same answering and taking over', () => {
    // two copies of the log: one replied to by each kit, compared after
    const before = F.snapLog();
    const turnOf = (out) => out.split('\n')[0];
    const reply = (script) => { const r = run(script, ['thread', 'reply', A, 'EU first, old prices kept.', '--refs', `question:${q}`], SUP); assert.equal(r.status, 0, r.stderr); return { err: r.stderr, out: turnOf(r.stdout) }; };
    // the last line written since `before`, in whichever month's part the kit put it
    const wrote = () => fs.readdirSync(F.logDir).filter((f) => f.startsWith('supervisor-')).sort().flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f)).subarray(before.get(f)?.length ?? 0).toString('utf8').split('\n').filter(Boolean)).pop();
    const a = reply(FULL);
    const logA = wrote();
    assert.equal(JSON.parse(logA).text, 'EU first, old prices kept.', 'the line read is the reply');
    F.restoreLog(before);
    const b = reply(DT);
    const logB = wrote();
    assert.equal(b.err, a.err);
    const strip = (l) => { const o = JSON.parse(l); delete o.id; delete o.at; return o; };
    assert.deepEqual(strip(logB), strip(logA));
    assert.match(b.err, /answering u-/);
  });

  await t.test('on a big log, live and landed on main, a reply spends under half a whole fold\'s time on it', () => {
    // spend lines as appendLog writes the supervisor's, a second apart: the commonest shape in a fleet's log
    const file = path.join(F.logDir, 'supervisor-2000-01.jsonl');
    const rows = [];
    for (let i = 0; i < 60000; i++) {
      const d = new Date(Date.UTC(2000, 0, 1) + i * 1000).toISOString();
      const id = `s-${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      rows.push(JSON.stringify({ v: 1, id, type: 'spend', op: 'new', at: d, by: 'supervisor', who: 'supervisor', role: 'supervisor', phase: 'supervisor', through: d, usd: 0.6519, input_tokens: 20, output_tokens: 2122, cache_read_tokens: 563794, cache_write_tokens: 62072, by_model: { 'claude-opus-5-5': { usd: 0.6519, output_tokens: 2122 } } }));
    }
    fs.writeFileSync(file, `${rows.join('\n')}\n`);
    F.land();
    const ms = (script, args, role, status = 0) => { const s = process.hrtime.bigint(); const r = run(script, args, role); assert.equal(r.status, status, `${args.join(' ')}: ${r.stderr}`); return Number(process.hrtime.bigint() - s) / 1e6; };
    const reply = [];
    const full = [];
    const base = [];
    for (let i = 0; i < 3; i++) {
      ok(['thread', 'say', B, `Still slow (${i})`]);
      reply.push(ms(DT, ['thread', 'reply', B, `Checked (${i}).`], SUP));
      // the same reply read through the whole fold, on the same box at the same moment
      ok(['thread', 'say', B, `And again (${i})`]);
      full.push(ms(FULL, ['thread', 'reply', B, `Checked again (${i}).`], SUP));
      // what any command costs before it reads the log: node's start and the kit's load (a worker's reply, refused unread)
      base.push(ms(DT, ['thread', 'reply', B, 'x'], { DEVTEAM_ROLE: 'worker' }, 1));
    }
    const best = (xs) => Math.min(...xs);
    const [r, f, b] = [best(reply), best(full), best(base)];
    t.diagnostic(`a ${(fs.statSync(file).size / 1e6).toFixed(0)} MB file live and landed: thread reply ${r.toFixed(0)} ms, through the whole fold ${f.toFixed(0)} ms, a command that reads nothing ${b.toFixed(0)} ms`);
    // the same kit without threadLog spends as long as FULL past the start: the bound is a ratio of
    // the time spent on the log, so a loaded box slows both alike
    assert.ok(r - b < (f - b) / 2, `a reply spent ${(r - b).toFixed(0)} ms on the log, the whole fold ${(f - b).toFixed(0)} ms`);
  });
});
