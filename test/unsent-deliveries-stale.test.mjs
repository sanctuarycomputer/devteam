// delivery-unsent (metrics) looks at every record in run/sent, and those are never cleaned up: on a busy
// box hundreds per project, most of windows long closed. Each such window missing from the cached pane
// table asked tmux for a fresh one, one `tmux list-panes` per record, about 6% of the box's CPU. Now a
// pass asks for a fresh table at most once per session, and a record of a window tmux says is gone is
// marked gone and skipped after, while a line still unsent in a live window is raised as before.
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
const LIVE_TEXT = 'a line the kit typed into the live window and nobody sent';
// A stand-in tmux: every call logged; session "devteam-live" has one window, "live", whose input box
// holds LIVE_TEXT; "devteam-closed" is gone (tmux says so); "devteam-mute" never answers properly.
const TMUX = (log) => `#!/bin/sh
printf '%s\\n' "$*" >> '${log}'
[ "$1" = "-u" ] && shift
case "$1" in
  list-panes)
    case "$*" in
      *devteam-live*) printf '0\\tlive\\t1\\t0\\tclaude\\n'; exit 0 ;;
      *devteam-mute*) echo "server exited unexpectedly" >&2; exit 2 ;;
      *) echo "can't find session: devteam-closed" >&2; exit 1 ;;
    esac ;;
  capture-pane)
    printf '%s\\n' '● Done.' '' '${RULE}' '❯ ${LIVE_TEXT}' '${RULE}' '  ⏵⏵ bypass permissions on (shift+tab to cycle)'
    exit 0 ;;
  display-message) echo "devteam-live:live"; exit 0 ;;
esac
exit 1
`;

function project(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-unsent-stale-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = bareProject(base, 'stale');
  const log = path.join(base, 'tmux.log');
  write(path.join(base, 'bin', 'tmux'), TMUX(log));
  fs.chmodSync(path.join(base, 'bin', 'tmux'), 0o755);
  write(path.join(base, 'child.mjs'), CHILD);
  const sentDir = path.join(root, 'docs/devteam/run/sent');
  const file = (key) => path.join(sentDir, `${encodeURIComponent(key)}.json`);
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  return {
    file,
    sent: (key, rec) => write(file(key), JSON.stringify(rec)),
    read: (key) => json(fs.readFileSync(file(key), 'utf8')),
    ago,
    // one metrics pass: what it raised, and the list-panes calls it made
    pass: () => {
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
  P.sent('devteam-live:live', { text: LIVE_TEXT, at: P.ago(10) });
  // months of old records: windows closed in a session still up, and a whole session gone
  for (let i = 0; i < 30; i++) P.sent(`devteam-live:old-${i}`, { text: `old line ${i}`, at: P.ago(60 * 24 * 40 + i) });
  for (let i = 0; i < 10; i++) P.sent(`devteam-closed:w-${i}`, { text: `closed line ${i}`, at: P.ago(60 * 24 * 40 + i) });
  // tmux didn't answer for this one: that says nothing about the window, so it is never marked
  P.sent('devteam-mute:w', { text: 'mute line', at: P.ago(60) });

  const first = P.pass();
  assert.deepEqual(first.found.map((f) => f.name), ['live'], 'the live window\'s unsent line is raised');
  assert.equal(first.found[0].pressed, false);
  assert.ok(first.found[0].min >= 9, `its age: ${first.found[0].min} min`);
  // per session at most the cached ask and one fresh one, however many of its windows are gone (was one per record)
  const per = (s) => first.lists.filter((c) => c.includes(s)).length;
  assert.ok(per('devteam-live') <= 2, `devteam-live: ${per('devteam-live')} list-panes for 31 records`);
  assert.ok(per('devteam-closed') <= 2, `devteam-closed: ${per('devteam-closed')} list-panes for 10 records`);
  for (let i = 0; i < 30; i++) assert.ok(P.read(`devteam-live:old-${i}`).gone, `old-${i} marked gone`);
  for (let i = 0; i < 10; i++) assert.ok(P.read(`devteam-closed:w-${i}`).gone, `closed w-${i} marked gone`);
  assert.equal(P.read('devteam-mute:w').gone, undefined, 'unknown is not gone');
  assert.equal(P.read('devteam-live:live').gone, undefined, 'the live window\'s record is untouched');
  assert.equal(P.read('devteam-live:old-0').text, 'old line 0', 'a mark keeps the record as it was');

  const second = P.pass();
  assert.deepEqual(second.found.map((f) => f.name), ['live'], 'still raised while the line is in the box');
  assert.ok(!second.lists.some((c) => c.includes('devteam-closed')), `a gone record costs no tmux call: ${second.lists.join(' | ')}`);
  assert.ok(second.lists.filter((c) => c.includes('devteam-live')).length <= 1, `only the live window's lookup: ${second.lists.join(' | ')}`);

  // a new delivery to a window of a gone record's name is a new record, looked at again
  P.sent('devteam-live:old-0', { text: 'old line 0', at: P.ago(10) });
  assert.equal(P.pass().found.length, 1, 'a window not there is never raised');
  assert.ok(P.read('devteam-live:old-0').gone, 'and the new record is marked in its turn');
});
