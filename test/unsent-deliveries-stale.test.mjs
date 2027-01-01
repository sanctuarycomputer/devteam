// delivery-unsent (metrics) looks at every record in run/sent, and those are never cleaned up: on a busy
// box hundreds per project, most of windows long closed. Each such window missing from the cached pane
// table asked tmux for a fresh one, one `tmux list-panes` per record, about 6% of the box's CPU. Now a
// pass asks for a fresh table at most once per session, and a record of a window tmux's server says is
// gone is marked gone and skipped after, while a line still unsent in a live window is raised as before.
// Gone is an answer from the server only: a list it can't read (a C locale's "_" for a tab), no server,
// a socket it can't reach or no answer at all mark nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bareProject, json, write } from './lib/kit.mjs';

const CHILD = `const lib = process.argv[2] + '/docs/devteam/scripts/lib';
const st = await import(lib + '/state.mjs');
await st.init();
const { unsentDeliveries } = await import(lib + '/panes.mjs');
console.log(JSON.stringify(unsentDeliveries(Date.now())));
`;
const RULE = '─'.repeat(100);
const box = (text) => ['● Done.', '', RULE, `❯ ${text}`, RULE, '  ⏵⏵ bypass permissions on (shift+tab to cycle)'];
const LIVE_TEXT = 'a line the kit typed into the live window and nobody sent';
const NEW_TEXT = 'a new line typed into a window opened again under an old name';
// A stand-in tmux, its state in state.json: sessions (name -> window names, index = place), screens
// (target -> lines), mode (underscore: a list printed with "_" for its separators; noserver; connect),
// race (session -> a record written into run/sent as its list is asked, a delivery landing meanwhile).
// "=name" matches exactly, a bare name by prefix, as tmux does. Every call is logged.
const TMUX = (dir) => `#!/usr/bin/env node
const fs = require('node:fs');
const dir = ${JSON.stringify(dir)};
const st = JSON.parse(fs.readFileSync(dir + '/state.json', 'utf8'));
const argv = process.argv.slice(2).filter((a) => a !== '-u');
fs.appendFileSync(dir + '/tmux.log', argv.join(' ') + '\\n');
const opt = (f) => { const i = argv.indexOf(f); return i === -1 ? null : argv[i + 1]; };
const fail = (msg, code = 1) => { process.stderr.write(msg + '\\n'); process.exit(code); };
const session = (t) => { const s = t.replace(/:.*$/, ''); return s.startsWith('=') ? (s.slice(1) in st.sessions ? s.slice(1) : null) : Object.keys(st.sessions).find((n) => n.startsWith(s)) ?? null; };
if (argv[0] === 'list-panes') {
  if (st.mode === 'noserver') fail('no server running on /tmp/tmux-1000/default');
  if (st.mode === 'connect') fail('error connecting to /tmp/tmux-1000/default (Permission denied)');
  const t = opt('-t');
  if (t.replace(/^=/, '') === 'devteam-mute') fail('server exited unexpectedly', 2);
  const s = session(t);
  if (!s) fail("can't find session: " + t.replace(/^=/, ''));
  const race = st.race?.[s];
  if (race) { fs.writeFileSync(race.file, JSON.stringify(race.rec)); delete st.race[s]; fs.writeFileSync(dir + '/state.json', JSON.stringify(st)); }
  const rows = st.sessions[s].map((name, index) => {
    const v = { window_index: index, window_name: name, pane_active: 1, pane_dead: 0, pane_current_command: 'claude' };
    const line = opt('-F').replace(/#\\{([^}]+)\\}/g, (_, k) => String(v[k] ?? ''));
    return st.mode === 'underscore' ? line.replace(/[\\t|]/g, '_') : line;
  });
  process.stdout.write(rows.join('\\n') + '\\n');
  process.exit(0);
}
if (argv[0] === 'capture-pane') { process.stdout.write((st.screens[opt('-t')] ?? []).join('\\n') + '\\n'); process.exit(0); }
if (argv[0] === 'display-message') { process.stdout.write(opt('-t') + '\\n'); process.exit(0); }
process.exit(1);
`;

function project(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-unsent-stale-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = bareProject(base, 'stale');
  const log = path.join(base, 'tmux.log');
  write(path.join(base, 'bin', 'tmux'), TMUX(base));
  fs.chmodSync(path.join(base, 'bin', 'tmux'), 0o755);
  write(path.join(base, 'child.mjs'), CHILD);
  const sentDir = path.join(root, 'docs/devteam/run/sent');
  const file = (key) => path.join(sentDir, `${encodeURIComponent(key)}.json`);
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const state = { sessions: { 'devteam-live': ['live'] }, screens: { 'devteam-live:0': box(LIVE_TEXT) }, mode: null, race: {} };
  return {
    file,
    state,
    sent: (key, rec) => write(file(key), JSON.stringify(rec)),
    read: (key) => json(fs.readFileSync(file(key), 'utf8')),
    ago,
    // one metrics pass: what it raised, and the list-panes calls it made
    pass: () => {
      fs.writeFileSync(path.join(base, 'state.json'), JSON.stringify(state));
      fs.rmSync(log, { force: true });
      const r = spawnSync(process.execPath, [path.join(base, 'child.mjs'), root], { cwd: root, encoding: 'utf8', timeout: 120000, env: { ...process.env, HOME: base, PATH: `${path.join(base, 'bin')}${path.delimiter}${process.env.PATH}` } });
      assert.equal(r.status, 0, `${r.error ?? ''}${r.stderr}`);
      const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
      return { found: json(r.stdout.trim().split('\n').at(-1)), lists: calls.filter((c) => c.startsWith('list-panes')) };
    },
  };
}

test('stale delivery records: one fresh pane table per session per pass, marked gone and skipped after; a live window still raised', (t) => {
  const P = project(t);
  P.state.sessions['devteam-race'] = ['other'];
  P.state.sessions['devteam-stacksbot'] = ['w'];
  P.sent('devteam-live:live', { text: LIVE_TEXT, at: P.ago(10) });
  // months of old records: windows closed in a session still up, and a whole session gone
  for (let i = 0; i < 30; i++) P.sent(`devteam-live:old-${i}`, { text: `old line ${i}`, at: P.ago(60 * 24 * 40 + i) });
  for (let i = 0; i < 10; i++) P.sent(`devteam-closed:w-${i}`, { text: `closed line ${i}`, at: P.ago(60 * 24 * 40 + i) });
  // tmux didn't answer for this one: that says nothing about the window, so it is never marked
  P.sent('devteam-mute:w', { text: 'mute line', at: P.ago(60) });
  // a session whose name starts another's: never read from that other one's windows
  P.sent('devteam-stacks:w', { text: 'stacks line', at: P.ago(60) });
  // a newer delivery lands while the pass looks at the old one: the new record is kept as written
  P.sent('devteam-race:w', { text: 'race old', at: P.ago(60 * 24) });
  P.state.race['devteam-race'] = { file: P.file('devteam-race:w'), rec: { text: 'race new', at: P.ago(1) } };

  const first = P.pass();
  assert.deepEqual(first.found.map((f) => f.name), ['live'], 'the live window\'s unsent line is raised');
  assert.equal(first.found[0].pressed, false);
  assert.ok(first.found[0].min >= 9, `its age: ${first.found[0].min} min`);
  // per session at most the cached ask and one fresh one, however many of its windows are gone (was one per record)
  const per = (s) => first.lists.filter((c) => c.includes(`=${s} `)).length;
  assert.ok(per('devteam-live') <= 2, `devteam-live: ${per('devteam-live')} list-panes for 31 records`);
  assert.ok(per('devteam-closed') <= 2, `devteam-closed: ${per('devteam-closed')} list-panes for 10 records`);
  assert.ok(first.lists.every((c) => / -t =devteam-/.test(c)), `every list names its session exactly: ${first.lists.join(' | ')}`);
  for (let i = 0; i < 30; i++) assert.ok(P.read(`devteam-live:old-${i}`).gone, `old-${i} marked gone`);
  for (let i = 0; i < 10; i++) assert.ok(P.read(`devteam-closed:w-${i}`).gone, `closed w-${i} marked gone`);
  assert.ok(P.read('devteam-stacks:w').gone, 'devteam-stacks is gone, whatever devteam-stacksbot has');
  assert.equal(P.read('devteam-mute:w').gone, undefined, 'unknown is not gone');
  assert.equal(P.read('devteam-live:live').gone, undefined, 'the live window\'s record is untouched');
  assert.equal(P.read('devteam-live:old-0').text, 'old line 0', 'a mark keeps the record as it was');
  assert.deepEqual(P.read('devteam-race:w'), { text: 'race new', at: P.state.race['devteam-race'].rec.at }, 'a newer record is never marked');

  const second = P.pass();
  assert.deepEqual(second.found.map((f) => f.name), ['live'], 'still raised while the line is in the box');
  assert.ok(!second.lists.some((c) => c.includes('devteam-closed')), `a gone record costs no tmux call: ${second.lists.join(' | ')}`);
  assert.ok(second.lists.filter((c) => c.includes('=devteam-live ')).length <= 1, `only the live window's lookup: ${second.lists.join(' | ')}`);

  // the window opened again under a marked name, and a line typed into it that was never sent: raised
  P.state.sessions['devteam-live'] = ['live', 'old-0'];
  P.state.screens['devteam-live:1'] = box(NEW_TEXT);
  P.sent('devteam-live:old-0', { text: NEW_TEXT, at: P.ago(10) });
  assert.deepEqual(P.pass().found.map((f) => f.name).sort(), ['live', 'old-0'], 'a new delivery to a recreated window is raised');
  assert.equal(P.read('devteam-live:old-0').gone, undefined, 'and its record is not marked');
});

test('a list tmux printed with "_" for its separators, no server, or a socket it cannot reach: nothing is marked gone', (t) => {
  const P = project(t);
  for (let i = 0; i < 3; i++) P.sent(`devteam-live:old-${i}`, { text: `old line ${i}`, at: P.ago(60 * 24 * 40) });
  P.sent('devteam-closed:w', { text: 'closed line', at: P.ago(60 * 24 * 40) });
  P.sent('devteam-live:live', { text: LIVE_TEXT, at: P.ago(10) });
  const marked = () => ['devteam-live:old-0', 'devteam-live:old-1', 'devteam-live:old-2', 'devteam-closed:w', 'devteam-live:live'].filter((k) => P.read(k).gone);
  for (const mode of ['noserver', 'connect', 'underscore']) {
    P.state.mode = mode;
    const r = P.pass();
    // a session the server itself says it hasn't is gone whatever its lists look like; no window of one it has is
    assert.deepEqual(marked(), mode === 'underscore' ? ['devteam-closed:w'] : [], `${mode}: nothing marked`);
    assert.deepEqual(r.found, [], `${mode}: nothing raised on a table that can't be read`);
  }
  // the same records, the server answering: marked, and the live line raised
  P.state.mode = null;
  assert.deepEqual(P.pass().found.map((f) => f.name), ['live']);
  assert.deepEqual(marked(), ['devteam-live:old-0', 'devteam-live:old-1', 'devteam-live:old-2', 'devteam-closed:w']);
});
