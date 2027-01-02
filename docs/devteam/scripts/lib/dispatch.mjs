/* imports start */
import fs from 'node:fs';
import { COMMANDS } from './state.mjs';
import { GIT_READ_ONLY } from './help.mjs';
import { HELP } from './state.mjs';
import { OPERATOR_READS } from './help.mjs';
import { OPERATOR_SUBCOMMANDED } from './help.mjs';
import { asList } from './state.mjs';
import { citeTargets } from './questions.mjs';
import { command } from './state.mjs';
import { decisionFor } from './questions.mjs';
import { deliverNudges } from './sessions.mjs';
import { die } from './base.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { freeSpends } from './engine/guard.mjs';
import { holdSpends } from './engine/guard.mjs';
import { hookCommandEvents } from './observe.mjs';
import { logGet } from './log-sync.mjs';
import { out } from './base.mjs';
import { positional } from './state.mjs';
import { replyNow } from './base.mjs';
import { setGitReadCache } from './base.mjs';
import { setReviewMemo } from './reviews.mjs';
import { supervisorOnly } from './log.mjs';
/* imports end */
/* dispatch start */
// What this command uses up, as the names of its locks (log-engine@1 §5): the owner's answer it was given, or the one
// the decision it carries out rests on, else that decision. Any command given --approved or --decision counts, so a new
// one can't miss it; only the reads named here take none.
export function spendNames(cmd = command, pos = positional, f = flags) {
  if (['check-pr', 'check-ticket'].includes(cmd) || (cmd === 'merge' && f['dry-run'])) return [];
  const cited = asList(f.approved).flatMap((x) => String(x).split(/[\s,]+/));
  if (cmd === 'recurring' && pos[0] === 'apply') cited.push(String(pos[1] ?? ''));
  const names = cited.filter((x) => /^q-[\w-]+$/.test(x)).map((x) => `answer-${x}`);
  const id = asList(f.decision).join(' ');
  const d = /^d-[\w-]+$/.test(id) ? logGet(id) : null;
  if (d?.type === 'decision') names.push(/^q-[\w-]+$/.test(d.approved_by ?? '') ? `answer-${d.approved_by}` : `decision-${id}`);
  return names;
}
export function dispatch() {
if (!command || command === 'help' || command === '--help') out(HELP);
else if (!COMMANDS[command]) die(`unknown command "${command}"\n${HELP}`);
// A cloud box's operator (process/operator.md) looks after the machine and reads every repo. Any other
// role the kit doesn't know reads as the supervisor, so this one may only look.
else if (process.env.DEVTEAM_ROLE === 'operator' && !['recover', 'machine', 'operator-thread'].includes(command) && !OPERATOR_READS.has(OPERATOR_SUBCOMMANDED.has(command) && positional[0] ? `${command} ${positional[0]}` : command)) die(`${command}: the operator only reads; this is for the repo's supervisor or its owner`);
else {
  const busy = holdSpends(spendNames());
  if (busy) die(`${command}: only waiting for another command that uses the same ${busy.startsWith('answer-') ? 'answer' : 'decision'} (${busy.replace(/^(answer|decision)-/, '')}), which has not finished: nothing was done, and this can be run again`);
  // --decision names the decision a command's act carries out; check it before the command does anything.
  if (flags.decision !== undefined) {
    if (!flagStr('decision')) die('--decision needs a decision id (d-…)');
    // a ticket's filing may cite the question that decided it, and a planner cites one for a ticket it adds: ticket refile and ticket add check those
    const files = command === 'ticket' && ['add', 'refile'].includes(positional[0]);
    if (command !== 'act' && !(files && flagStr('decision').startsWith('q-'))) {
      const targets = citeTargets();
      if (!targets) die(`${[command, positional[0]].filter(Boolean).join(' ')} logs no act; --decision is for act, merge, ticket add|set, withdraw, goal hold, worker, planner, fleet, link and remediate`);
      if (!files || positional[0] === 'refile') supervisorOnly('--decision');
      const d = decisionFor(flagStr('decision'));
      if (!(d.refs ?? []).some((r) => targets.includes(r))) die(`${d.id} is about ${(d.refs ?? []).join(', ') || 'nothing in particular (it named no --refs)'}; this ${command} is about ${targets.slice(0, 4).join(', ')}${targets.length > 4 ? ', …' : ''}. Decide with --refs naming it, or act without --decision`);
    }
  }
  // lifecycle-events@1: what this command fires before it runs; before-merge may refuse it
  const hookRefusal = hookCommandEvents('before', command);
  if (hookRefusal) die(hookRefusal);
  // tests only (kit-1621): DEVTEAM_TEST_HOOK_PAUSE=<file> holds the command once its before-events are done,
  // tracing { stub: "paused" }, until that file exists (60 s at most), so a test can write as another process meanwhile
  const pauseFile = process.env.DEVTEAM_TEST ? process.env.DEVTEAM_TEST_HOOK_PAUSE : '';
  if (pauseFile) {
    if (process.env.DEVTEAM_TEST_HOOK_TRACE) fs.appendFileSync(process.env.DEVTEAM_TEST_HOOK_TRACE, `${JSON.stringify({ stub: 'paused', command })}\n`);
    const held = new Int32Array(new SharedArrayBuffer(4));
    for (let i = 0; i < 1200 && !fs.existsSync(pauseFile); i++) Atomics.wait(held, 0, 0, 50);
  }
  if (GIT_READ_ONLY.has(command)) { setGitReadCache((new Map())); setReviewMemo((new Map())); }
  const r = COMMANDS[command]();
  // tests only (kit-1621): DEVTEAM_TEST_HOOK_DEFER=<ms>[:exit=<n>|:reject|:die] settles the command's
  // promise <ms> later, tracing { stub: "resolved" } then, and sets that exit code, rejects or dies
  const defer = process.env.DEVTEAM_TEST ? /^(\d+)(?::exit=(\d+)|:(reject)|:(die))?$/.exec(process.env.DEVTEAM_TEST_HOOK_DEFER ?? '') : null;
  const settled = !defer ? r : new Promise((resolve, reject) => setTimeout(() => {
    if (process.env.DEVTEAM_TEST_HOOK_TRACE) fs.appendFileSync(process.env.DEVTEAM_TEST_HOOK_TRACE, `${JSON.stringify({ stub: 'resolved', command })}\n`);
    if (defer[4]) die('a test death (DEVTEAM_TEST_HOOK_DEFER)');
    if (defer[2]) process.exitCode = Number(defer[2]);
    if (defer[3]) reject(new Error('a test rejection (DEVTEAM_TEST_HOOK_DEFER)')); else resolve(r);
  }, Number(defer[1])));
  if (GIT_READ_ONLY.has(command)) setReviewMemo((null));
  // done: the dashboard has its answer, then the supervisor is told
  // a command that set a failing exit code (preview start when the app died) answers from its exit
  // after a command that neither died nor set a failing exit code: the dashboard's reply, then its events
  Promise.resolve(settled).finally(freeSpends).then(() => { if (!process.exitCode) { replyNow(); hookCommandEvents('after', command); } deliverNudges(); }, (e) => die(e?.message ?? String(e)));
}
}
/* dispatch end */
