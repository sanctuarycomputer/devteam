// IT-1 (interactive threads): the page's words for a turn routed to a thread's own agent (final
// review B, F2). The send's words (sent to, held for, waits for, couldn't start) are read by tlSend's one
// expression into { session, who }, and the card says them plainly: "this thread's agent", never its
// raw session-t-… id and never "the agent on session-t-…", for a turn the page sent and for one landed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { cliRead } from './lib/cli-source.mjs';

// kit-1769: the page is the app's now. tlSend is lib/thread-send.ts's and tCardState lib/threads-core-rules.ts's, as the
// dashboard's build compiles them to apps/dashboard/lib-dist/: html holds thread-send's (with none, each test skips;
// under CI the file fails)
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const html = UNBUILT ? '' : cliRead(fs.readFileSync, fs, new URL('lib/thread-send.js', LIB), 'utf8');
const MIN = 60000;
const T = 't-20261205-000000000-owner';
const S = `session-${T}`;
const who = "this thread's agent";

test("IT-1 card: tlSend reads a thread agent's send words: sent, starting, at work, waits, couldn't start, not taken", { skip: UNBUILT }, () => {
  const fn = html.slice(html.indexOf('function tlSend('), html.indexOf('\n}\n', html.indexOf('function tlSend(')));
  const at = fn.indexOf('TL.typed[p.real] =');
  const rhs = fn.slice(at + 'TL.typed[p.real] ='.length, fn.indexOf(';\n', at));
  const typed = (said) => JSON.parse(JSON.stringify(vm.runInNewContext(`(${rhs})`, { out: { out: `${T}\n${said}\n` } })));
  assert.deepEqual([
    typed(`sent to ${who}`),
    typed(`held for ${who}: it is starting, and the turn is typed once it is idle (in 2 minutes at most)`),
    typed(`held for ${who}: it is at work, and the turn is typed once it is idle (in 2 minutes at most)`),
    typed(`waits for ${who}: 3 thread sessions are live and every one is mid-task, the hard ceiling (session_max_live 2 plus 1); it starts once there is room, and the turn is typed then`),
    typed(`not delivered: ${who} couldn't start (its setup failed: worktree_setup failed in /x); the supervisor gets it if there's no reply in 5 minutes`),
    typed(`not delivered: ${who}'s terminal didn't take it, and it couldn't be held; the supervisor gets it if there's no reply in 5 minutes`),
    typed("sent to the supervisor's pane"),
  ], [
    { session: 'typed', who }, { session: 'starting', who }, { session: 'busy', who }, { session: 'waits', who }, { session: 'failed', who }, { session: 'missed', who }, true,
  ]);
});

test("IT-1 card: the card's line for a thread agent's turn, in plain words, with no raw id", { skip: UNBUILT }, async () => {
  // the lib wired with threadsCoreState alone, as the block loaded by itself in vm
  const lib = await import(new URL('lib/threads-core-rules.js', LIB).href);
  const { threadsCoreState } = await import(new URL('views/threads-core/state.js', LIB).href);
  lib.wireThreadsCore({ threadsCoreState });
  const card = lib.tCardState;
  const turn = (minAgo, more = {}) => ({ turns: [{ by: 'owner', at: new Date(Date.now() - minAgo * MIN).toISOString(), text: 'hi', ...more }] });
  const pend = turn(0, { id: undefined });
  const landed = (minAgo) => turn(minAgo, { id: 'u-20261205-000000001-owner', routed_to: 'session', routed_session: S });
  const got = [
    card(pend, Date.now(), { session: 'typed', who }, true, null),
    card(pend, Date.now(), { session: 'starting', who }, true, null),
    card(pend, Date.now(), { session: 'busy', who }, true, null),
    card(pend, Date.now(), { session: 'waits', who }, true, null),
    card(pend, Date.now(), { session: 'failed', who }, true, null),
    // landed: the route names the session; the page's own send says its state
    card(landed(0), Date.now(), { session: 'waits', who }, true, null),
    // landed with no send of the page's own (another tab, a reload)
    card(landed(0), Date.now(), undefined, true, null),
    card(landed(11), Date.now(), undefined, true, null),
  ];
  assert.deepEqual(got, [
    "Sent to this thread's agent.",
    "Held for this thread's agent: it is starting, and your words reach it as soon as it is ready.",
    "Held for this thread's agent: it is at work, and your words reach it once it pauses (in 2 minutes at most).",
    "Waiting: this thread's agent can't start yet, because the machine is full or the fleet is paused. Your words reach it once there is room.",
    "This thread's agent couldn't start; the thread says why, and the supervisor is told if there's no reply in 5 minutes.",
    "Waiting: this thread's agent can't start yet, because the machine is full or the fleet is paused. Your words reach it once there is room.",
    "Sent to this thread's agent; it replies here.",
    "This thread's agent hasn't replied yet; the supervisor has been told.",
  ]);
  for (const g of got) assert.doesNotMatch(g, /session-t-|the agent on/);
});
