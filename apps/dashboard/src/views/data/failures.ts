// kit-1706: the page's failure reports (index.html:11403-11477, PR #1292 with 499babe3e's privacy rules), moved as is
// but for the types: `DATA` is shell.DATA, `presence` the shared client, each read at the call as the page reads its globals.
import { presence } from '../../shared/presence';
import { shell } from '../shell/state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// A failure this page saw, kept on the server for the box's operator (POST /api/action-failure, the
// server's run/action-failures.jsonl; devteam.mjs failures reads it): one report per failure,
// fire-and-forget. It never says anything in words that came from a server or from what was typed: where
// a server answered, its status alone (the server's own line has the reason), else one of the server's
// own short list (FAILURE_PAGE_SAID there). cause: the Send id of the earlier failure this one follows
// from (a second Send after the first one's thread-new was refused). The composer's own checks (too
// long, files still uploading) are the owner's to fix, and report nothing.
export const FAIL_SAID: Loose = { net: 'no answer from the server', start: 'not sent: the thread it was for was never started', upload: 'the upload was cut off', page: 'the page failed before sending' };
export function reportFailure({ action, said = 'net', cause, status, id, client, files }: Loose = {}) {
  try {
    const safe = (v: Loose) => typeof v === 'string' && /^[A-Za-z0-9][\w.:-]{0,119}$/.test(v);
    const b: Loose = { action: /^[a-z][a-z0-9-]{0,39}$/.test(action || '') ? action : 'unknown' };
    if (Number.isInteger(status) && status >= 100 && status <= 599) b.status = status; else b.message = FAIL_SAID[said] || FAIL_SAID.net;
    if (safe(cause)) b.cause = cause;
    if (safe(id)) { b.id = id; if (/^o?t-/.test(id)) b.thread = id; else if (id.startsWith('q-')) b.question = id; else if (id.startsWith('g-')) b.goal = id; }
    if (safe(client)) b.client = client;
    if (Number.isInteger(files) && files >= 0 && files <= 100) b.files = files;
    b.at = new Date().toISOString();
    postFailure(b);
  } catch {}
}
// A report the server couldn't take (down, or signed out) waits in this tab's sessionStorage, the newest
// 20, and goes once a request works again (a press, another report, or the page's regular read): failures
// while the dashboard was down still reach the operator. A bad one (400, 429) is not kept. The queue is this
// project's and this person's (failWho): found under any other, it is dropped, never sent as theirs. While
// the page doesn't know yet who it is (before its first read, or presence's welcome), it is left alone.
const FAIL_Q = 'devteam:action-failures';
export const failWho = () => { let project = '', person = ''; try { project = String((shell.DATA as Loose)?.project ?? ''); } catch {} try { person = String(presence.you()?.id ?? ''); } catch {} return { key: JSON.stringify([location.host, project, person]), known: !!(project && person) }; };
// Reports made before the page knows who it is wait here, in memory, until it does (the newest 20)
const FAIL_HELD: Loose[] = [];
function failTake(): Loose[] | null {
  try {
    const w = failWho();
    if (!w.known) return null;
    const q = JSON.parse(sessionStorage.getItem(FAIL_Q) || 'null');
    sessionStorage.removeItem(FAIL_Q);
    return [...(q && q.who === w.key && Array.isArray(q.items) ? q.items : []), ...FAIL_HELD.splice(0)];
  } catch { return []; }
}
export function failQueue(...more: Loose[]) {
  const had = failTake();
  if (!had) return void FAIL_HELD.splice(0, Infinity, ...[...FAIL_HELD, ...more].slice(-20));
  try { sessionStorage.setItem(FAIL_Q, JSON.stringify({ who: failWho().key, items: [...had, ...more].sort((x, y) => String(x.at).localeCompare(String(y.at))).slice(-20) })); } catch {}
}
// true once the server has it, or will never take it (400, 413, 429); false while it can't: down (a network failure or
// a 5xx), or refused for now (401: signed out; 403: the box not letting this page in, three times at most)
async function postFailureOnce(b: Loose) {
  // tries: how often a 403 refused it; the third time it is dropped, since a box that won't let this page in
  // now may never (sent without it)
  const { tries = 0, ...body } = b;
  try {
    const r = await fetch('/api/action-failure', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
    if (r.status === 403) { b.tries = tries + 1; return b.tries >= 3; }
    return r.ok || !(r.status >= 500 || r.status === 401);
  } catch { return false; }
}
async function postFailure(b: Loose) {
  // signed out: this page is about to load again, so the report waits for the sign-in
  if (b.status === 401) return void failQueue(b);
  if (await postFailureOnce(b)) flushFailures(); else failQueue(b);
}
// One at a time, so a server that still refuses them is asked once, and the rest wait as they are.
let flushingFailures = false;
export async function flushFailures() {
  if (flushingFailures) return;
  flushingFailures = true;
  try {
    for (;;) {
      const [b, ...rest] = failTake() ?? [];
      if (!b) return;
      if (rest.length) failQueue(...rest);
      if (!await postFailureOnce(b)) return void failQueue(b);
    }
  } finally { flushingFailures = false; }
}
