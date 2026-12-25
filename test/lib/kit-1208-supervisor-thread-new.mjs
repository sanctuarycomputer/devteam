// kit-1208: the helpers of test/supervisor-thread-new*.test.mjs, moved as they are from test/supervisor-thread-new.test.mjs :17-37
import fs from 'node:fs';
import path from 'node:path';
import { cliRead } from './cli-source.mjs';

export const RESPONDER = { DEVTEAM_ROLE: 'responder' };
export const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'demo-01-x' };
export const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'demo' };
export const T_ID = /^t-\d{8}-\d{9}-supervisor$/;
export const REMEDIES = [/--refs/, /--re /, /thread new --subject/, /--off-subject/];

// every line of the live log, parsed
export const logLines = (F) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
export const lineOf = (F, id) => logLines(F).find((o) => o.id === id && o.op === 'new');
export const subjectOf = (ref) => JSON.stringify({ kind: 'item', ref });
export const view = (F, t) => JSON.parse(F.owner(['thread', 'show', t, '--json']));
// a question asked by the supervisor, outside any thread
export const askQ = (F, words) => F.sup(['ask', '--question', words, '--goal', F.goal, '--stake', '1', '--urgency', '1']);
// a supervisor-started thread about a question, its id
export const supThread = (F, q, words = 'I recorded your answer; nothing more is needed.') => F.sup(['thread', 'new', '--subject', subjectOf(`question:${q}`), '--title', 'Your answer', '--', words]).split('\n')[0];
// an owner's thread about the goal, answered once by the supervisor, so nothing in it waits on the supervisor
export function quietThread(F, title = 'Launch checkout') {
  const T = F.owner(['thread', 'new', 'Narrow this to the EU', '--title', title]).split('\n')[0];
  F.sup(['thread', 'reply', T, 'Noted.']);
  return T;
}
