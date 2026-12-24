/* imports start */
import fs from 'node:fs';
import { ANSWERING } from '../threads.mjs';
import { ARTIFACT_AT } from '../artifacts.mjs';
import { BOUND_ASK_REFUSED } from '../answers.mjs';
import { CLIENT_TURN } from '../threads.mjs';
import { FILES_TOO_LONG } from '../hub/operator.mjs';
import { LINE_MAX } from '../log.mjs';
import { LINK_ID } from '../links.mjs';
import { OUTCOME_MAX } from '../threads.mjs';
import { PERSON_TOO_LONG } from '../dashboard/data.mjs';
import { PLANNER_TURNS_MAX } from '../threads.mjs';
import { RESPONDER_OVERDUE_MS } from '../responder.mjs';
import { SCHEMA } from '../state.mjs';
import { SESSION_HOLD_MAX_MS } from '../responder.mjs';
import { SESSION_OVERDUE_MS } from '../responder.mjs';
import { SUBJECT_REF } from '../threads.mjs';
import { THREAD_OPEN_MAX } from '../threads.mjs';
import { THREAD_TITLE_MAX } from '../threads.mjs';
import { TURN_ENCODED_MAX } from '../threads.mjs';
import { TURN_ID } from '../threads.mjs';
import { TURN_MAX } from '../threads.mjs';
import { TURN_REF } from '../threads.mjs';
import { UNDELIVERED_FILE } from '../state.mjs';
import { UNFILED_ASKS_WHY } from '../sessions.mjs';
import { UNSAFE_TEXT } from '../links.mjs';
import { UNSAFE_TEXT_ALL } from '../links.mjs';
import { answers } from '../dashboard/data.mjs';
import { answersTurn } from '../responder.mjs';
import { appendLog } from '../log-sync.mjs';
import { argv } from '../state.mjs';
import { artifactSubjectNow } from '../artifact-notes.mjs';
import { artifactUnchangedOnMain } from '../artifact-notes.mjs';
import { asList } from '../state.mjs';
import { askLine } from '../ask.mjs';
import { boundWriter } from '../responder.mjs';
import { byTime } from '../log-sync.mjs';
import { capBytes } from '../threads.mjs';
import { choresOpenFor } from '../goals.mjs';
import { clauseAt } from '../answers.mjs';
import { command } from '../state.mjs';
import { commonDir } from '../state.mjs';
import { dashboardActions } from '../dashboard/routes.mjs';
import { deliverOwnerTurn } from '../threads.mjs';
import { deliveredWords } from '../threads.mjs';
import { die } from '../base.mjs';
import { dieThrows } from '../base.mjs';
import { dropLogCache } from '../log-sync.mjs';
import { droppedPaths } from '../sessions.mjs';
import { encodedBytes } from '../threads.mjs';
import { envGrant } from '../dashboard/data.mjs';
import { envPerson } from '../dashboard/data.mjs';
import { filesFlag } from '../hub/operator.mjs';
import { flagStr } from '../state.mjs';
import { flags } from '../state.mjs';
import { flushHeld } from '../panes.mjs';
import { frameProblem } from '../artifacts.mjs';
import { grantTurnWhy } from '../dashboard/data.mjs';
import { heldPending } from '../panes.mjs';
import { heldWords } from '../sessions.mjs';
import { holdForSuspended } from '../accounts.mjs';
import { holdLine } from '../panes.mjs';
import { inInbox } from '../decide.mjs';
import { isObj } from '../canvas-command.mjs';
import { isSpot } from '../threads.mjs';
import { json } from '../base.mjs';
import { keptProofBody } from '../answers.mjs';
import { lineFits } from '../log-sync.mjs';
import { listFlag } from '../state.mjs';
import { logGet } from '../log-sync.mjs';
import { logLineFor } from '../log-sync.mjs';
import { logObjects } from '../log-sync.mjs';
import { logTurns } from '../responder.mjs';
import { logWriter } from '../log.mjs';
import { markShot } from '../artifacts.mjs';
import { markThreadWorking } from '../threads.mjs';
import { notePlannerSeen } from '../log-sync.mjs';
import { nowIso } from '../base.mjs';
import { nudgeSupervisor } from '../sessions.mjs';
import { openHandoffs } from '../responder.mjs';
import { openThreadCount } from '../threads.mjs';
import { out } from '../base.mjs';
import { owedTurns } from '../responder.mjs';
import { ownDashboardPort } from '../sessions.mjs';
import { ownerLineOpen } from '../recover.mjs';
import { ownerTooLong } from '../log-sync.mjs';
import { ownerTurnLine } from '../threads.mjs';
import { ownerTurnProofProblem } from '../sessions.mjs';
import { ownerTurnsRead } from '../answers.mjs';
import { paneAsking } from '../panes.mjs';
import { pendingOpen } from '../responder.mjs';
import { plannerSaw } from '../threads.mjs';
import { plannerThreads } from '../log-sync.mjs';
import { plural } from '../questions.mjs';
import { positional } from '../state.mjs';
import { proofBody } from '../hub/operator.mjs';
import { questions } from '../log-sync.mjs';
import { quoteData } from '../links.mjs';
import { readLog } from '../log-sync.mjs';
import { redactClaimLinks } from '../log-sync.mjs';
import { remediationAnswers } from '../remediation.mjs';
import { reservedFor } from '../answers.mjs';
import { reservedWords } from '../answers.mjs';
import { resolvePane } from '../sessions.mjs';
import { responderOverdue } from '../responder.mjs';
import { responderQueue } from '../responder.mjs';
import { responderRoute } from '../responder.mjs';
import { responderWindow } from '../responder.mjs';
import { rest } from '../state.mjs';
import { routeObjects } from '../responder.mjs';
import { runDir } from '../state.mjs';
import { runPath } from '../state.mjs';
import { seenPlaces } from '../log-sync.mjs';
import { sendLine } from '../sessions.mjs';
import { sessionFloorFresh } from '../panes.mjs';
import { sessionLineTaken } from '../panes.mjs';
import { sessionOverdue } from '../responder.mjs';
import { sessionPathProblem } from '../answers.mjs';
import { sessionThreadOf } from '../log.mjs';
import { sessionTurnAt } from '../threads.mjs';
import { sessionWords } from '../responder.mjs';
import { setDieThrows } from '../base.mjs';
import { sh } from '../base.mjs';
import { sha256 } from '../lens.mjs';
import { shotAnswers } from '../artifacts.mjs';
import { shotSweep } from '../artifacts.mjs';
import { signedTurnProblem } from '../answers.mjs';
import { spotProblem } from '../threads.mjs';
import { spotShot } from '../artifacts.mjs';
import { spotShotsGone } from '../artifacts.mjs';
import { spotWords } from '../artifacts.mjs';
import { startSessionWatch } from '../responder.mjs';
import { startThreadSession } from '../responder.mjs';
import { subjectIds } from '../threads.mjs';
import { subjectKey } from '../threads.mjs';
import { subjectProblem } from '../threads.mjs';
import { subjectWords } from '../threads.mjs';
import { supervisorAnswered } from '../responder.mjs';
import { supervisorOnly } from '../log.mjs';
import { supervisorThreadCap } from '../threads.mjs';
import { supervisorWayOut } from '../log.mjs';
import { threadDataFrame } from '../threads.mjs';
import { threadLog } from '../log-sync.mjs';
import { threadOpen } from '../threads.mjs';
import { threadOwner } from '../threads.mjs';
import { threadSessionBusy } from '../responder.mjs';
import { threadSessionName } from '../responder.mjs';
import { threadSessionNotice } from '../responder.mjs';
import { threadSessionUp } from '../responder.mjs';
import { threadTitle } from '../threads.mjs';
import { threadViewOf } from '../threads.mjs';
import { threadViews } from '../threads.mjs';
import { threadsNeedGateway } from '../hub/operator.mjs';
import { tmuxSession } from '../base.mjs';
import { tmuxTarget } from '../base.mjs';
import { turnClause } from '../answers.mjs';
import { turnDecisionWhy } from '../answers.mjs';
import { turnFiles } from '../artifact-notes.mjs';
import { turnGist } from '../responder.mjs';
import { turnGrant } from '../dashboard/data.mjs';
import { turnText } from '../threads.mjs';
import { typeLock } from '../log.mjs';
import { typeNow } from '../sessions.mjs';
import { uncapped } from '../threads.mjs';
import { undeliveredTurns } from '../threads.mjs';
import { unfiledOwnerAsks } from '../sessions.mjs';
import { unseenTurn } from '../log-sync.mjs';
import { viaWords } from '../dashboard/data.mjs';
import { viewSpots } from '../threads.mjs';
import { waitingWords } from '../responder.mjs';
import { warn } from '../base.mjs';
import { withLock } from '../log.mjs';
import { wordsFrom } from '../threads.mjs';
import { writeJsonAtomic } from '../probes.mjs';
import { writerClass } from '../log.mjs';
/* imports end */
// The first line new, say and ask print is the id (the dashboard reads it); for an owner turn a
// second says whether it was typed into the supervisor's pane.
export function cmdThread() {
  const [sub, id] = positional;
  // IT-1: the owner's own turn as the box's gateway signed it (ownerTurnSignature), when the dashboard
  // put the signature on stdin: checked for this dashboard and exactly this press (the dashboard's own
  // action, run again on the signed body, makes these arguments), its nonce taken once in the log,
  // then kept on the turn line (and a new thread's line). With none the turn is written unsigned,
  // as before: it is the owner's in every way but one, it never settles an owner's-word question
  // (answer --from-turn on a thread ask --paths question).
  const turnProof = () => {
    if (process.env.DEVTEAM_TURN_PROOF !== 'stdin' || process.stdin.isTTY) return null;
    let given = null;
    try { given = JSON.parse(fs.readFileSync(0, 'utf8') || 'null'); } catch {}
    const p = isObj(given) ? given.proof : null;
    const no = (w) => die(`thread ${sub}: the gateway's signature on this turn doesn't hold: ${w}; nothing was written`);
    const w = ownerTurnProofProblem(p, Date.now(), `thread-${sub}`);
    if (w) no(w);
    const body = proofBody(p);
    let want = null;
    try { want = body ? dashboardActions().ACTIONS[`thread-${sub}`]?.(body) ?? null : null; } catch {}
    if (!want || JSON.stringify(want) !== JSON.stringify([command, ...argv])) no('the gateway signed another press than this one');
    if (p.port !== ownDashboardPort()) no('that signature is for another dashboard');
    if ([...readLog().objects.values()].some((o) => ['turn', 'thread'].includes(o.type) && o.proof?.nonce === p.nonce)) no('that press was taken already');
    return { port: p.port, ts: p.ts, nonce: p.nonce, sig: p.sig, body: p.body, route: `thread-${sub}` };
  };
  // a proof kept only where the line still fits the log's line limit: a long turn with files may not,
  // and is then kept unsigned, saying so
  // review 15: --shown <u-id>, the newest turn the owner's view of the thread showed (the dashboard
  // sends it with every turn): what their words bind to is judged against it (plannerSaw)
  const shownFlag = (t, by) => {
    if (flags.shown === undefined) return null;
    if (by !== 'owner') die("--shown goes with the owner's own turn (thread say, thread reopen): the newest turn their view showed");
    if (Array.isArray(flags.shown) || flags.shown === true) die('--shown=<u-id>: one turn id, then the words (or the words after --)');
    const id = flagStr('shown');
    const u = TURN_ID.test(id ?? '') ? threadLog().objects.get(id) : null;
    if (u?.type !== 'turn' || u.thread !== t.id) die(`--shown ${id ?? ''}: not a turn in ${t.id}; give the newest turn the thread showed you (thread show ${t.id})`);
    return id;
  };
  // fix 16: --answering=<q-id>:<hash>, the question the owner's compose box showed as its answering
  // chip, with the hash of its words as shown (the dashboard sends it unless they dismissed the chip;
  // thread show prints it for a terminal). Their words bind to that question, or to none (plannerSaw);
  // a value that doesn't hold is never a refusal of their words, which then bind to none
  const answeringFlag = (by) => {
    if (flags.answering === undefined) return null;
    if (by !== 'owner') die("--answering goes with the owner's own turn (thread new, say, reopen): the question their words answer, as thread show gives it");
    if (Array.isArray(flags.answering) || flags.answering === true) die('--answering=<q-id>:<hash>: one question, then the words (or the words after --)');
    const m = ANSWERING.exec(flagStr('answering') ?? '');
    if (!m) die(`--answering ${flagStr('answering') ?? ''}: <q-id>:<hash>, the question your words answer and the hash of its words as shown (thread show <t-id> prints both)`);
    return { id: m[1], hash: m[2] };
  };
  // fix 19 (final N's minor): the page's own id for one Send (--client=c-<hex>), kept on the owner's turn: the
  // same Send again (a resend after a network error, the first having landed) gives back the turn it wrote
  const clientFlag = (by) => {
    if (flags.client === undefined) return null;
    if (by !== 'owner') die("--client goes with the owner's own turn (thread new, say, reopen): the page's id for one Send");
    const c = flagStr('client');
    if (!CLIENT_TURN.test(c ?? '')) die(`--client ${c ?? ''}: c- and 16 to 32 hex digits, the page's id for one Send`);
    return c;
  };
  // IT-2: --spot=<json>, the composer's spot chip: an artifact's or a preview's element, checked as a subject is
  const spotFlag = (by) => {
    if (flags.spot === undefined) return null;
    if (by !== 'owner') die("--spot goes with the owner's own turn (thread say): the spot they shift-clicked");
    let s;
    try { s = uncapped(JSON.parse(flagStr('spot'))); } catch { die('--spot is JSON: {"kind":"artifact","slug":"…","at":"main","anchor":{…}}'); }
    const p = spotProblem(s);
    if (p) die(`--spot: ${p}`);
    return s;
  };
  // round 20 (finals O and P): the id binds what that Send sent, the words and the question picked (client_hash, kept
  // beside it): the same id with other words or another pick is refused, never answered with the first Send's turn,
  // so nothing the owner sent is silently dropped; the page makes a new id then. Checked on the fold, and again under
  // the log's lock on the owner's file as it is then (sentUnder), so two requests with one id never both write.
  // (round 21, final Q's N1 and N2: and the files it carried, each by its name, the dropped file's real path and its
  // size, and for thread new what the thread is about, its subject and title, so the same id from another card's new
  // thread, or with other files, is refused too)
  const clientHashOf = (words, answering, files = null, about = null) => sha256(JSON.stringify([String(words ?? ''), answering?.id ?? null, (files ?? []).map((f) => [String(f.name), String(f.path), f.bytes]), about])).slice(0, 16);
  const sentAs = (had, client, hash) => {
    if (!had) return null;
    if (typeof had.client_hash === 'string' && had.client_hash !== hash) die(`--client ${client}: this Send id was already used for other words or another question picked (${had.id} in ${had.thread}); nothing new was written. Send it as a new Send: the page makes a new id`);
    return had;
  };
  const sentBefore = (client, hash, thread = null) => (client ? sentAs([...threadLog().objects.values()].find((o) => o.type === 'turn' && o.created_by === 'owner' && o.client === client && (thread === null || o.thread === thread)) ?? null, client, hash) : null);
  const sentUnder = (client, thread = null) => (cur) => {
    if (!client) return null;
    for (const l of cur.split('\n')) {
      if (!l.includes(`"client":"${client}"`)) continue;
      let x;
      try { x = JSON.parse(l); } catch { continue; }
      if (x.type === 'turn' && (x.op ?? 'new') === 'new' && x.client === client && writerClass(x.by) === 'owner' && (thread === null || x.thread === thread)) return x;
    }
    return null;
  };
  // kit-1611: the proof as kept: the signed press with the words this line holds cut out (keptProofBody rebuilds
  // it), never a second copy of them; a press that can't be rebuilt byte for byte (words that aren't the line's,
  // a body JSON.stringify wouldn't write) keeps its body whole, as before. A thread's line takes its first turn's words.
  const keptProof = (proof, words) => {
    if (!proof || typeof proof.body !== 'string' || typeof words !== 'string' || !words) return proof;
    let b = null;
    try { b = JSON.parse(Buffer.from(proof.body, 'base64').toString('utf8')); } catch {}
    if (!isObj(b) || typeof b.text !== 'string' || b.text.trim() !== words) return proof;
    // a box capability (a live token) the page didn't cut from the title, subject or spot stays in base64, never in plain text
    const fields = { ...b, text: '' };
    if (JSON.stringify(uncapped(fields)) !== JSON.stringify(fields)) return proof;
    const lead = b.text.slice(0, b.text.length - b.text.trimStart().length), trail = b.text.slice(lead.length + words.length);
    const { body, ...rest } = proof;
    const kept = { ...rest, press: { ...b, text: { ...(lead ? { lead } : {}), ...(trail ? { trail } : {}) } } };
    return keptProofBody(kept, words) === body ? kept : proof;
  };
  const withProof = (line, proof, by, words = line.text) => {
    if (!proof) return line;
    const signed = { ...line, proof: keptProof(proof, words) };
    if (lineFits(signed, by)) return signed;
    warn(`the gateway's signature on this ${line.type} doesn't fit in one log line beside its words, so it is kept unsigned: it won't settle an owner's-word question (say it in fewer words to bind it)`);
    return line;
  };
  // IT-2: an owner's turn for a thread's session (only signed ones are typed there) or with a spot fits with its proof, or is refused
  const keptSigned = (by, proof, route, spot) => by === 'owner' && (!!spot || (!!proof && route?.to === 'session'));
  const fitsSigned = (lines, proof, spot, by, words) => lines.map((l) => (proof ? { ...l, proof: keptProof(proof, l.text ?? words) } : l)).filter((full) => !lineFits(full, by)).slice(0, 1).forEach((full) => {
    const over = (Buffer.byteLength(`${JSON.stringify(logLineFor(full, by, `${SCHEMA['x-id'].prefix[full.type]}-00000000-000000000-${by}`))}\n`) - LINE_MAX).toLocaleString('en-US');
    die(spot ? `That message is too long to keep with the spot you pointed at and the gateway's signature: the spot's own parts (what the page said of the element) take ${Buffer.byteLength(JSON.stringify(spot)).toLocaleString('en-US')} bytes, kept twice. Shorten your words by about ${over} characters, or point at a smaller element. Nothing was saved.` : `That message is too long to keep with the gateway's signature, which a turn to this thread's agent always carries: shorten it by about ${over} characters. Nothing was saved.`);
  });
  // An owner's turn typed into the supervisor's pane, or held for it; one no terminal took is
  // recorded (UNDELIVERED_FILE, under its lock; entries over 7 days dropped) for the card and
  // undeliveredTurns. The words say which.
  // A turn routed to the responder (kit-104): typed into its pane when it was idle, else queued
  // (typed into neither pane); never recorded as undelivered, since responder-overdue reaches the
  // supervisor once it is RESPONDER_OVERDUE_MS old.
  // typed_at (metrics' latency): when a turn reached a pane, stamped on it as it is typed at once, so a
  // slow reply can be blamed on the kit's hop (the turn's at to here) or the agent's (here to the
  // reply). A held or queued turn (typed later, by another process, or never) carries none. Written
  // after the typing, so the agent never waits on it; a refusal or a lock timed out (die, thrown
  // here) is dropped, so a stamp never fails the turn already written and typed.
  const stamped = (u, typed) => {
    if (typed === true) {
      const at = nowIso();
      setDieThrows((true));
      try { appendLog({ type: 'turn', op: 'set', id: u.id, typed_at: at }, u.by); } catch {} finally { setDieThrows((false)); }
    }
    return typed;
  };
  const deliver = (t, u, words, files, route = { to: 'supervisor' }) => {
    words = redactClaimLinks(words);
    // IT-1: the thread's own session (routing rule 3), started or woken for it. Its turn is typed when
    // the session is idle (no busy marker, its pane quiet SESSION_SILENCE_MS) and held while it isn't,
    // typed after SESSION_HOLD_MAX_MS whatever the pane shows; the owner's next turn releases what
    // was held before it (all typed then, in order, for the harness's input box to queue). Under the
    // pane's typing lock, as every kit write is (typeNow, flushHeld).
    if (route.to === 'session' && writerClass(route.session) === 'session') {
      const who = sessionWords(route.session);
      // IT-2: the one gate to a thread's own session: where a gateway signs, only a turn it signed (as logged) is typed or held
      if (threadsNeedGateway()) {
        const unsigned = (dropLogCache(), signedTurnProblem(readLog().objects.get(u?.id) ?? { ...u, proof: null }));
        if (unsigned) return `not delivered: ${who} is typed only the owner's turns the gateway signed, and this one isn't (${unsigned}); it stays in the thread, and the supervisor gets it if there's no reply in ${SESSION_OVERDUE_MS / 60000} minutes`;
      }
      const r = startThreadSession(t.id);
      const turnMs = (() => { const m = /^u-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(\d{3})-/.exec(String(u?.id ?? '')); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) : Date.now(); })();
      const key = `${tmuxSession()}:${route.session}`;
      const line = ownerTurnLine(t, words, files, turnGrant(u), sessionTurnAt(t, u));
      // no room now (the hard ceiling, a drained or parked fleet, memory at its ceiling): the turn is
      // held for the session's window, said in the thread, and the tick starts the session once there is room
      if (r.problem && r.wait) {
        if (!holdLine(key, tmuxTarget(route.session), line, droppedPaths(files), { session_busy: true, session_wait: true }, turnMs)) return `not delivered: ${who} couldn't start (${r.problem}), and the turn couldn't be held; the supervisor gets it if there's no reply in ${SESSION_OVERDUE_MS / 60000} minutes`;
        threadSessionNotice(t.id, `Your message waits: this thread's agent can't start yet (${r.problem}). It starts and reads your message once there is room.`);
        return `waits for ${who}: ${r.problem}; it starts once there is room, and the turn is typed then`;
      }
      // it couldn't start (its worktree, its setup): said in the thread, and its next start tries again
      if (r.problem) {
        threadSessionNotice(t.id, `This thread's agent couldn't start: ${r.problem}. Your next message tries again; the supervisor gets this one if there's no reply in ${SESSION_OVERDUE_MS / 60000} minutes.`);
        return `not delivered: ${who} couldn't start (${r.problem}); the supervisor gets it if there's no reply in ${SESSION_OVERDUE_MS / 60000} minutes`;
      }
      const before = heldPending(key);
      // typed at once under the typing lock with no owner's floor, nothing asked and nobody's words in its box; else held below
      if (!r.made && !r.starting && !before && !threadSessionBusy(r.target)) {
        const now = typeLock.run(r.target, (outer) => !(outer && ownerLineOpen(r.target)) && !paneAsking(r.target) && !sessionLineTaken(r.target) && typeNow(r.target, line, droppedPaths(files)));
        const typed = stamped(u, !now.busy && now.value === true);
        if (typed === true) return `sent to ${who}`;
      }
      // held under the turn's own time: a turn written while this one's start ran is held after it
      if (!holdLine(key, r.target, line, droppedPaths(files), { session_busy: true }, turnMs)) return `not delivered: ${who}'s terminal didn't take it, and it couldn't be held; the supervisor gets it if there's no reply in ${SESSION_OVERDUE_MS / 60000} minutes`;
      // the owner's next turn releases what was held before it, unless this turn started the session:
      // what is held then came after it
      // IT-2: and its floor, under the typing lock, unless someone is typing (sessionFloorFresh) or has words in its box
      if (before && !r.made && !r.starting) {
        typeLock.run(r.target, () => !sessionFloorFresh(r.target) && !sessionLineTaken(r.target) && sh('tmux', ['set-option', '-p', '-u', '-t', r.target, '@devteam-owner-floor']));
        flushHeld(key, { release: true });
      } else flushHeld(key);
      // the timer: a watcher of its own types it once the session is idle, or at SESSION_HOLD_MAX_MS
      if (heldPending(key)) startSessionWatch(t.id);
      if (heldPending(key) && !r.made && !r.starting && threadSessionUp(route.session, r.target) !== 'starting' && sessionLineTaken(r.target)) return `held for ${who}: someone's words are in its terminal's input box (or it shows no box the kit can read), not sent; the turn is typed once the box reads empty`;
      return heldPending(key) ? `held for ${who}: ${r.made || r.starting || threadSessionUp(route.session, r.target) === 'starting' ? 'it is starting, and' : 'it is at work, and'} the turn is typed once it is idle (in ${SESSION_HOLD_MAX_MS / 60000} minutes at most)` : `sent to ${who}`;
    }
    // A turn routed to a session (kit-109): typed into that session's pane alone, never recorded as
    // undelivered (session-overdue reaches the supervisor once it is SESSION_OVERDUE_MS old)
    if (route.to === 'session') {
      const who = sessionWords(route.session);
      let typed = stamped(u, deliverOwnerTurn(t, words, files, tmuxTarget(route.session), turnGrant(u)));
      if (typed === true) return `sent to ${who}`;
      // a suspended session: the turn's line is held for its window, which wakes it (accounts-tick)
      if (!typed && holdForSuspended(route.session, ownerTurnLine(t, words, files, turnGrant(u)), droppedPaths(files))) typed = 'held-suspended';
      // every hold names whose terminal it is, so the card can say which session has the turn
      if (typed) { const h = heldWords(typed, `${who}'s`); return h.includes(`${who}'s terminal`) ? h : `${h} (${who}'s terminal)`; }
      return `not delivered: ${who}'s terminal didn't take it; the turn stays with it, and the supervisor gets it if there's no reply in ${SESSION_OVERDUE_MS / 60000} minutes`;
    }
    if (route.to === 'responder') {
      if (route.delivered === 'queued') return 'the responder is busy; it takes this next';
      const pane = responderWindow().target;
      const typed = stamped(u, deliverOwnerTurn(t, words, files, pane, turnGrant(u)));
      if (typed === true) return 'sent to the responder';
      if (typed) return heldWords(typed, "the responder's");
      return `not delivered to the responder: ${resolvePane(pane).problem ?? 'the typing failed'}; it stays owed, and the supervisor takes it once it is ${RESPONDER_OVERDUE_MS / 60000} minutes old`;
    }
    const typed = stamped(u, deliverOwnerTurn(t, words, files, undefined, turnGrant(u)));
    if (typed === 'kept') return 'kept with the note: Hand over sends it to the session drawing it';
    if (typed === false) withLock(UNDELIVERED_FILE, () => {
      const m = undeliveredTurns(Date.now(), { entries: true });
      for (const [k, v] of Object.entries(m)) if (!(Date.now() - Date.parse(v?.at) <= 7 * 86400000)) delete m[k];
      m[u.id] = { thread: t.id, at: u.at };
      writeJsonAtomic(UNDELIVERED_FILE, m);
    });
    return deliveredWords(typed);
  };
  // Who writes a reply from this session: the responder (its own turns), the supervisor, or null
  // where supervisorOnly would refuse one. The one place both reply and working's own-turn rule ask,
  // so the two stay in step.
  const replyWriter = () => (logWriter() === 'responder' ? 'responder' : logWriter() !== 'supervisor' || ['worker', 'planner'].includes(process.env.DEVTEAM_ROLE) ? null : 'supervisor');
  // Who holds a turn, as the stage names it (the session's writer, the responder included): null for
  // the owner's terminal and the dashboard, which never hold one.
  const sessionBy = () => {
    if (!process.env.DEVTEAM_ROLE || process.env.DEVTEAM_CHANNEL === 'dashboard') return null;
    return logWriter();
  };
  // the holder spoke (or the owner closed the thread): its stage goes
  // a failed clear never fails a command already written (a retry would post twice): the card ignores a record older than the reply anyway
  const spoke = (t) => { try { markThreadWorking(t.id, null); } catch {} };
  // files alone (kit-171): with no words, the turn's words name the count (the log needs words), as
  // the pane line does (droppedWords). The files are read first only then, so every other refusal
  // comes in its usual order.
  const alone = (i) => (!wordsFrom(i) && flags.files !== undefined ? filesFlag() : undefined);
  const filled = (i, early) => (early ? `${plural(early.length, 'file')} dropped` : wordsFrom(i));
  // routed_to (and delivered, the responder's) for an owner's turn line (kit-104)
  const routedFields = (r) => ({ routed_to: r.to, ...(r.to === 'responder' ? { delivered: r.delivered } : {}), ...(r.to === 'session' ? { routed_session: r.session } : {}) });
  // kit-108: a supervisor's or responder's turn is asked for (solicited) when its thread owes an owner
  // turn, when the responder's open promise is there (pendingOpen, kit-104: the supervisor takes it over,
  // the responder keeps it), when (the supervisor's) a handoff for it is open, or when it names with --re
  // the writer's own pending turn there, not yet followed up. One nothing asked for names at least one ref, and every
  // question: and goal: ref it names (an ask's --goal too) is on subject: the thread's subject, the
  // subject's goal, or what the thread already named. --off-subject "<why>" lets it through, kept on
  // the turn. A reply to an owed owner turn is never refused, whatever it names.
  const reOf = (t, by, objects) => {
    if (flags.re === undefined) return undefined;
    const uid = flagStr('re');
    if (!TURN_ID.test(uid ?? '')) die('--re <u-id>: your own pending turn in this thread that this follows up');
    const u = objects.get(uid);
    if (u?.type !== 'turn' || u.thread !== t.id || u.created_by !== by || u.pending !== true) die(`--re ${uid}: not your pending turn in this thread (a reply you wrote in ${t.id} with --pending)`);
    const done = logTurns(t.id, objects).find((x) => x.re === uid);
    if (done) die(`--re ${uid}: already followed up (by ${done.id}); name what this one is about with --refs instead`);
    return uid;
  };
  const offSubjectFlag = () => {
    if (flags['off-subject'] === undefined) return undefined;
    const why = (flagStr('off-subject') ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
    if (!why) die('--off-subject "<why>": say why this turn is about something other than its thread');
    if (Buffer.byteLength(why) > OUTCOME_MAX) die(`--off-subject is at most ${OUTCOME_MAX} bytes`);
    return why;
  };
  // --no-ask "<why>": words that read as an ask of the owner and aren't one; the why is kept on the turn
  const noAskFlag = () => {
    if (flags['no-ask'] === undefined) return undefined;
    const why = (flagStr('no-ask') ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
    if (!why) die('--no-ask "<why>": say why these words ask the owner nothing that needs an answer');
    if (Buffer.byteLength(why) > OUTCOME_MAX) die(`--no-ask is at most ${OUTCOME_MAX} bytes`);
    return why;
  };
  const onSubject = (t, objects) => {
    const on = new Set();
    const s = t.subject;
    if (isObj(s) && s.kind === 'item' && typeof s.ref === 'string' && SUBJECT_REF.test(s.ref)) {
      on.add(s.ref);
      const k = s.ref.slice(0, s.ref.indexOf(':'));
      // a ticket and its feature are no thread types (threadLog): read from the whole log
      const o = (k === 'ticket' ? readLog().objects : objects).get(s.ref.slice(k.length + 1));
      if (k === 'question' && o?.type === 'question' && typeof o.goal === 'string') on.add(`goal:${o.goal}`);
      if (k === 'ticket' && o?.type === 'ticket') for (const g of readLog().objects.get(o.feature)?.goals ?? []) on.add(`goal:${g}`);
    }
    for (const u of logTurns(t.id, objects)) {
      for (const r of Array.isArray(u.refs) ? u.refs : []) on.add(r);
    }
    for (const o of objects.values()) if (o.type === 'question' && o.thread === t.id) on.add(`question:${o.id}`);
    return on;
  };
  // dies when the turn is unasked-for and names nothing, or something off subject; asks: the turn asks a
  // question of its own (thread ask), which is what it names
  // implied, when given, gets the --re a responder's follow-up of its open promise carries unnamed
  // made (kit-761): the --made ref, which becomes the subject as the reply is written, so is on it
  const askedFor = (t, by, objects, { refs = [], re, off, goal, asks = false, implied, made = null } = {}) => {
    if (owedTurns(t.id, objects).some((o) => !['ticket', 'planner'].includes(writerClass(by)) || answersTurn(o, by))) return;
    // the responder's open promise there (pendingOpen, kit-104): the supervisor's to take over; the
    // responder's to keep, as a follow-up of that turn, held to the subject as a --re one is (task-3 F1)
    const promise = by === 'owner' ? null : pendingOpen(logTurns(t.id, objects), t, objects);
    if (promise && by === 'supervisor') return;
    if (promise && by === 'responder' && !re) { re = promise.id; if (implied) implied.re = re; }
    // an open handoff to the supervisor for this thread, as kit-104 reads one (openHandoffs: not settled
    // by a supervisor turn after it, named by no message's or question's re), never one it sent itself
    if (!re && by === 'supervisor') {
      const h = openHandoffs(objects).get(t.id);
      if (h && objects.get(h)?.created_by !== 'supervisor') return;
    }
    if (off !== undefined) return;
    const elsewhere = by !== 'supervisor' ? 'hand it to the supervisor (send supervisor "…" --kind handoff --thread <t-id>)' : 'start its own thread (thread new --subject \'{"kind":"item","ref":"question:q-…"}\' -- "<words>")';
    const remedies = `name what it is about with --refs <type>:<id>; if it follows up your pending turn, --re <u-id>; if it is about something else, ${elsewhere}; or say why it belongs here with --off-subject "<why>"`;
    const waits = `nothing in ${t.id} is waiting on you (no owner turn owed${by === 'supervisor' ? ', no open handoff' : ''}, no --re)`;
    if (!re && !refs.length && !asks) die(`${waits}: ${remedies}`);
    const on = onSubject(t, objects);
    const off2 = [...refs, ...(goal ? [`goal:${goal}`] : [])].filter((r) => /^(question|goal):/.test(r) && !on.has(r) && r !== made);
    // a follow-up (--re) is asked for, but stays on its thread's subject unless it says why not
    if (off2.length && re) die(`${off2.join(', ')} ${off2.length === 1 ? 'is' : 'are'} off this thread's subject: a follow-up (--re) is about what its thread is about; if it is about something else, ${elsewhere}; or say why it belongs here with --off-subject "<why>"`);
    if (off2.length) die(`${off2.join(', ')} ${off2.length === 1 ? 'is' : 'are'} off this thread's subject, and ${waits}: ${remedies}`);
  };
  // the News thread (kit-1475): its first turn is news, and no --made reply has given it another subject since
  const isNews = (x, objects) => {
    const first = logTurns(x.id, objects)[0];
    return first?.news === true && first.created_by === 'supervisor' && x.made_in === undefined;
  };
  // one open thread per subject (kit-97): the open thread on this subject; none for no subject. News stands beside
  // it, so it is never that thread, except to a News thread being reopened (self), which any open one holds back
  const openOn = (subject, objects, self = null) => {
    const key = subject ? subjectKey(subject) : null;
    const all = self !== null && isNews(self, objects);
    return key === null ? undefined : [...objects.values()].find((x) => x.type === 'thread' && x.status !== 'resolved' && x.subject && subjectKey(x.subject) === key && (all || !isNews(x, objects)));
  };
  // kit-336: the line that opens a thread on its subject (new's, reopen's), written only while no other
  // is open on it: the log read fresh and the line written under one lock every writer takes (appendLog's
  // own is per file, and the owner's and the supervisor's lines go to two). refusal(had) is the message.
  // Its limits outlast the 15 s appendLog may wait under it, so a holder at work is never taken for dead.
  // sent(): the turn this very Send already wrote (#830's --client), read first, so a resend is given its turn, not refused.
  // self: the thread a reopen opens (openOn).
  const openWith = (subject, refusal, write, sent = () => null, self = null) => {
    if (!subject) return write();
    fs.mkdirSync(runDir, { recursive: true });
    // a die in here throws until the lock is let go (die exits, past withLock's finally), then is said
    const was = dieThrows;
    let r;
    setDieThrows((true));
    try {
      r = withLock(runPath('thread-subject'), () => {
        dropLogCache();
        const held = sent();
        if (held) return { line: { held } };
        const had = openOn(subject, threadLog().objects, self);
        return had ? { no: refusal(had) } : { line: write() };
      }, { staleMs: 25000, waitMs: 30000 });
    } catch (e) { r = { no: e.message }; } finally { setDieThrows((was)); }
    if (r.no) die(r.no);
    return r.line;
  };
  const sayThere = (had) => `${had.id} is already open on this subject: say it there (thread say ${had.id} "<words>")`;
  // kit-108: the supervisor's own thread, about a question or a goal: a thread line and a first turn,
  // both by supervisor, the subject the turn's ref; nothing typed into any pane (the owner moves next)
  const supervisorThread = () => {
    supervisorOnly('thread new');
    if (flags.files !== undefined) die("--files go with the owner's own turn");
    if (flags.subject === undefined) die('owner commands don\'t run in an agent session (DEVTEAM_ROLE=supervisor), and a thread of your own needs --subject: thread new --subject \'{"kind":"item","ref":"question:q-…"}\' --title "<line>" -- "<words>", about a question or a goal');
    let subject;
    try { subject = uncapped(JSON.parse(flagStr('subject'))); } catch { die('--subject is JSON: {"kind":"item","ref":"question:q-…"}'); }
    const p = subjectProblem(subject);
    if (p) die(`--subject: ${p}`);
    if (subject.kind !== 'item' || !/^(question|goal):/.test(subject.ref)) die('--subject: you start a thread about a question or a goal: {"kind":"item","ref":"question:q-…"} or {"kind":"item","ref":"goal:g-…"}');
    const [kind, sid] = [subject.ref.slice(0, subject.ref.indexOf(':')), subject.ref.slice(subject.ref.indexOf(':') + 1)];
    if (logGet(sid)?.type !== kind) die(`--subject: no ${kind} ${sid} in the log (${kind === 'question' ? 'questions --json' : 'goal list'})`);
    const words = turnText(wordsFrom(1));
    const given = uncapped(flagStr('title'));
    if (given !== undefined && given.length > THREAD_TITLE_MAX) die(`--title is at most ${THREAD_TITLE_MAX} characters`);
    if (given !== undefined && UNSAFE_TEXT.test(given)) die('--title is one line of plain text');
    const title = threadTitle(given ?? words);
    if (!title) die('--title: the thread needs a name');
    const replyThere = (had) => `${had.id} is already open on this subject: say it there (thread reply ${had.id} "<words>" --refs ${subject.ref})`;
    const had = openOn(subject, readLog().objects);
    if (had) die(replyThere(had));
    const capped = supervisorThreadCap(threadViews(readLog().objects));
    if (capped) die(capped);
    const noAsk = noAskFlag();
    const line = { type: 'turn', thread: 't-00000000-000000000-supervisor', text: words, refs: [subject.ref], no_ask: noAsk };
    if (!lineFits(line, 'supervisor')) die('That first turn is too long with its link; shorten it.');
    // its first words ask nothing no Inbox question holds, as a reply's (supervisor.md §6): a thread
    // about a question shows that one
    if (noAsk === undefined) {
      const left = unfiledOwnerAsks(words, kind === 'question' && questions().find((q) => q.id === sid)?.status === 'open' ? [sid] : []);
      if (left.length) die(`these first words ask the owner ${left.length === 1 ? 'something' : `${left.length} things`} no Inbox question holds, and ${UNFILED_ASKS_WHY}:\n${left.slice(0, 8).map((l) => `  - ${l}`).join('\n')}\nAsk it first (ask), then start the thread about that question (--subject '{"kind":"item","ref":"question:<q-id>"}'); or, when the words ask nothing the owner must answer, --no-ask "<why>"`);
    }
    // the cap again under openWith's lock, on the log it has just read fresh: two at once passed the first look
    const t = openWith(subject, replyThere, () => {
      const over = supervisorThreadCap(threadViews(readLog().objects));
      if (over) die(over);
      return appendLog({ type: 'thread', title, subject }, 'supervisor');
    });
    appendLog({ ...line, thread: t.id }, 'supervisor');
    return out(t.id);
  };
  if (sub === 'new') {
    // the owner's, or the supervisor's own (kit-108); never the responder's, a worker's or a planner's
    const role = process.env.DEVTEAM_ROLE;
    if (role && role !== 'supervisor') die(`thread new: only the owner and the supervisor start threads (DEVTEAM_ROLE=${role}); ${role === 'responder' ? 'hand it over: send supervisor "…" --kind handoff --thread <t-id>' : 'tell the supervisor: send supervisor "…"'}`);
    if (role === 'supervisor') return supervisorThread();
    if (flags.re !== undefined || flags['off-subject'] !== undefined) die('--re goes with a reply (thread reply), and so does --off-subject: never the owner\'s own turn');
    if (flags.spot !== undefined) die("--spot goes with thread say: a new thread's spot is its --subject (spot 1)");
    const { by } = threadOwner();
    const proof = turnProof();
    const answering = answeringFlag(by);
    const client = clientFlag(by);
    const early = alone(1);
    const words = turnText(filled(1, early));
    let subject;
    if (flags.subject !== undefined) {
      try { subject = uncapped(JSON.parse(flagStr('subject'))); } catch { die('--subject is JSON: {"kind":"item","ref":"goal:g-…","quote":"…"}'); }
      const p = subjectProblem(subject);
      if (p) die(`--subject: ${p}`);
    }
    let frame;
    if (flags.frame !== undefined) {
      try { frame = uncapped(JSON.parse(flagStr('frame'))); } catch { die('--frame is JSON: {"w":1400,"h":860,"hash":""}'); }
      const p = frameProblem(frame, subject);
      if (p) die(`--frame: ${p}`);
    }
    // a viewer names a thread from its capture (button "Buy now"), so a title is cut of a capability too
    const given = uncapped(flagStr('title'));
    if (given !== undefined && given.length > THREAD_TITLE_MAX) die(`--title is at most ${THREAD_TITLE_MAX} characters`);
    if (given !== undefined && UNSAFE_TEXT.test(given)) die('--title is one line of plain text');
    // a new thread of files alone is named by its first file, as words name it
    const title = threadTitle(given ?? (early ? early[0].name : words));
    if (!title) die('--title: the thread needs a name');
    const files = early ?? filesFlag();
    // the Send's id with what it sent: its words, pick and files, and the thread's subject and title as given
    const sent = client ? { client, client_hash: clientHashOf(words, answering, files, [subject === undefined ? null : subjectKey(subject), given ?? null]) } : {};
    { const had = sentBefore(client, sent.client_hash); if (had) { out(had.thread); return out(`already taken: this Send (${client}) started ${had.thread} with ${had.id}; nothing new was written`); } }
    // a second on an open subject is refused, naming the one to say it in (and again as it is written: openWith)
    const had = openOn(subject, readLog().objects);
    if (had) die(sayThere(had));
    const n = openThreadCount();
    if (n >= THREAD_OPEN_MAX) die(`${n} threads are open, the most a project keeps: resolve some first (thread list --open)`);
    // routed before either line is written (kit-104), and both lines checked with the route on the
    // turn's: a refused first turn leaves no thread with none
    const route = responderRoute({ subject });
    // with the owner's name on both (kit-252) too, which only files made too long before
    // (round 20, final O's minor: with the Send's id, which the turn carries too)
    const turn0 = { type: 'turn', thread: `t-00000000-000000000-${by}`, text: words, files, ...routedFields(route), ...sent };
    if ((files || (by === 'owner' && (envPerson() || envGrant()))) && !(lineFits({ type: 'thread', title, subject, frame }, by) && lineFits(turn0, by))) die(files ? FILES_TOO_LONG : PERSON_TOO_LONG);
    // round 20 (final O's minor): words that won't fit one line beside the Send's id are refused here, before the
    // thread line, so a refused first turn never leaves a thread with none (which would hold its subject)
    if (client && !lineFits(turn0, by)) die(ownerTooLong(Buffer.byteLength(`${JSON.stringify(logLineFor(turn0, by, `u-00000000-000000000-${by}`))}\n`) - LINE_MAX));
    // what the kit saw, taken before the thread line, and left off if the turn won't hold it beside the
    // gateway's signature (plannerSaw), which keeps the signature
    const saw = by === 'owner' ? plannerSaw({ id: null, subject }, turn0, keptProof(proof, words), null, answering) : {};
    // IT-2: both lines keep the signature whole (keptSigned), the turn's session named as it will be
    if (keptSigned(by, proof, route, isSpot(subject) ? subject : null)) fitsSigned([{ type: 'thread', title, subject, frame }, { ...turn0, ...routedFields(route.to === 'session' && route.own && !route.session ? { ...route, session: threadSessionName(`t-00000000-000000000-${by}`) } : route), ...saw }], proof, isSpot(subject) ? subject : null, by, words);
    const t = openWith(subject, sayThere, () => appendLog(withProof({ type: 'thread', title, subject, frame }, proof, by, words), by, { unless: sentUnder(client) }), () => sentBefore(client, sent.client_hash));
    if (t.held) { sentAs(t.held, client, sent.client_hash); out(t.held.thread); return out(`already taken: this Send (${client}) started ${t.held.thread} with ${t.held.id}; nothing new was written`); }
    // IT-1: rule 3's session is named for the thread just written
    if (route.to === 'session' && route.own && !route.session) route.session = threadSessionName(t.id);
    const u = appendLog(withProof({ type: 'turn', thread: t.id, text: words, files, ...routedFields(route), ...sent, ...saw }, proof, by), by, { unless: sentUnder(client) });
    // (two requests with one id at once: the other took it between this thread's line and its turn)
    if (u.held) { sentAs(u.held, client, sent.client_hash); warn(`${t.id} was started, but another request with this Send's id (${client}) wrote its turn first (${u.held.id} in ${u.held.thread}): resolve ${t.id}`); out(u.held.thread); return out(`already taken: this Send (${client}) started ${u.held.thread} with ${u.held.id}; nothing new was written`); }
    out(t.id);
    return out(deliver(t, u, words, files, route));
  }
  // say is the owner's and reply the supervisor's or the responder's, never one falling through to the
  // other: a reply with no DEVTEAM_ROLE is still the supervisor's (as ask is), so it never lands in the
  // owner's file. The responder writes its own; anyone else goes through supervisorOnly.
  // kit-797: a reply handed over a paragraph at a time. thread reply <t> --part <n> "<words>" puts the
  // words on the thread's working record (markThreadWorking), never in the log; --after-parts writes
  // the turn, those parts and its own last words joined, as any reply. Both are the replying
  // session's: the owner's terminal and the dashboard never hold a turn (sessionBy).
  const streamed = sub === 'reply' && (flags.part !== undefined || flags['after-parts'] !== undefined);
  if (sub === 'say' && (flags.part !== undefined || flags['after-parts'] !== undefined)) die('--part and --after-parts go with a reply (thread reply), not the owner\'s own turn');
  if (streamed && !sessionBy()) die('thread reply --part and --after-parts: run by the agent session replying (DEVTEAM_ROLE supervisor or responder), never the owner\'s terminal or the dashboard');
  if (streamed && flags.part !== undefined && flags['after-parts'] !== undefined) die('--part or --after-parts: a part, or the turn after the parts, never both');
  // the newest owner turn, by the log's own writers, and whether the caller may respond to it (as thread working)
  const ownerTurnOf = (t, by) => {
    const ts = [...threadLog().objects.values()].filter((o) => o.type === 'turn' && o.thread === t.id).sort(byTime);
    const turn = ts.filter((u) => u.created_by === 'owner').pop();
    if (!turn) die(`${t.id} has no owner turn yet: nothing to respond to`);
    const last = ts[ts.length - 1];
    if (last.created_by !== 'owner' && by !== 'supervisor' && last.created_by !== by) die(`nothing to respond to: the last turn is ${last.created_by}'s`);
    return turn;
  };
  if (streamed && flags.part !== undefined) {
    const by = logWriter() === 'responder' ? 'responder' : (supervisorOnly('thread reply --part'), replyWriter());
    if (!by) die('thread reply --part: the supervisor or the responder (DEVTEAM_ROLE)');
    for (const f of ['refs', 'pending', 're', 'off-subject', 'anyway', 'files', 'no-ask', 'made']) if (flags[f] !== undefined) die(`--${f} goes on --after-parts, with the turn: a part is words only`);
    const [nv, ...after] = asList(flags.part);
    if (!/^[1-9]\d{0,2}$/.test(String(nv ?? ''))) die('--part <n> "<words>": the part\'s number, from 1 (at most 999), then its words');
    const given = [after.join(' ').trim(), wordsFrom(2)].filter(Boolean);
    if (given.length > 1) die('--part <n> "<words>": the words once, after n or after the thread id, not both');
    if (!given.length) die('say something: a part\'s words go after its number (--part <n> "<words>")');
    const t = threadOpen(id, by);
    const turn = ownerTurnOf(t, by);
    const r = markThreadWorking(t.id, { by, stage: 'responding', turn: turn.id }, { part: { n: Number(nv), words: given[0] } });
    if (r.refused) die(r.refused);
    return out(r.same ? `part ${r.same} already taken: ${t.id}` : `part ${r.taken} taken: ${t.id} (${r.bytes} of ${TURN_MAX} bytes)`);
  }
  if (sub === 'say' || sub === 'reply') {
    const sessionWriter = sub === 'reply' && ['ticket', 'planner', 'session'].includes(writerClass(logWriter())) ? logWriter() : null;
    const by = sub === 'say' ? threadOwner().by : sub === 'reply' && logWriter() === 'responder' ? 'responder' : sessionWriter ?? (supervisorOnly('thread reply'), replyWriter());
    const proof = sub === 'say' ? turnProof() : null;
    const session = by === sessionWriter && !!sessionWriter;
    // IT-1: an owner thread's own session (session-<thread id>), which replies in that thread alone
    const threadSession = session && writerClass(by) === 'session';
    // --asks: that session's clarifying question of the owner (what they meant, which option)
    if (flags.asks !== undefined && !threadSession) die("--asks is a thread's own session's: a clarifying question of the owner it needs to go on; the supervisor asks with thread ask");
    // refused before its value is read: a reply's --files is wrong whatever it holds
    if (flags.files !== undefined && by !== 'owner') die("--files go with the owner's own turn");
    if (threadSession && id !== sessionThreadOf(by)) die(`you are ${sessionThreadOf(by)}'s session: you reply there only; for anything else, send supervisor "…" --kind handoff --thread ${sessionThreadOf(by)}`);
    const t = threadOpen(id, by);
    // kit-109: a session replies only in a thread its subject binds to it, live or not (a parked
    // session resumed may still answer)
    if (session && !threadSession && boundWriter(t.subject) !== by) die(`this thread isn't about your work; send supervisor instead (send supervisor "…")${supervisorWayOut()}`);
    // --after-parts: the session's own parts for the newest owner turn, then its last words, if any
    let joined;
    let own = null;
    let ownTurn = null;
    if (streamed) {
      const last = [flagStr('after-parts') ?? '', wordsFrom(2)].map((x) => x.trim()).filter(Boolean);
      if (last.length > 1) die('--after-parts "<last words>": the words once, after the flag or after the thread id, not both');
      ownTurn = ownerTurnOf(t, by);
      own = markThreadWorking(t.id, { by, stage: 'responding', turn: ownTurn.id }, { own: true });
      if (!own) die(`no parts of yours in ${t.id} for the owner's newest turn (none taken, the owner wrote since, or they went stale): write the whole reply with thread reply ${t.id} "<words>"`);
      joined = last.length ? `${own.partial}\n\n${last[0]}` : own.partial;
    }
    // --pending (a reply that says work follows) is a reply's; --anyway is the responder's alone
    if (flags.pending && by === 'owner') die('--pending goes with a reply (thread reply), not the owner\'s own turn');
    if (flags.anyway && by !== 'responder' && !session) die("--anyway is the responder's and a session's in a thread about its work: it replies after the supervisor answered only to add something new");
    if (by === 'owner' && (flags.re !== undefined || flags['off-subject'] !== undefined)) die('--re goes with a reply (thread reply), and so does --off-subject: never the owner\'s own turn');
    const shown = shownFlag(t, by);
    const answering = answeringFlag(by);
    const client = clientFlag(by);
    const spot = spotFlag(by);
    const early = by === 'owner' ? alone(2) : undefined;
    // --asks "<words>": the words are the flag's own (or after the thread id, not both)
    const asked = threadSession && typeof flags.asks !== 'undefined' && flags.asks !== true ? flagStr('asks').trim() : '';
    if (asked && wordsFrom(2)) die('--asks "<words>": the words once, after the flag or after the thread id, not both');
    const words = turnText(joined ?? (asked || filled(2, early)));
    const refs = flags.refs !== undefined ? listFlag('refs') : [];
    if (refs.length && by !== 'supervisor' && by !== 'responder' && !session) die("--refs are on the supervisor's turns, the responder's and a session's in a thread about its work: what it did, as <type>:<id>");
    if (refs.length > 8) die('--refs names at most 8 things');
    for (const r of refs) if (!TURN_REF.test(r) || Buffer.byteLength(r) > 120) die(`--refs ${r}: each is <type>:<id> (goal:g-…, ticket:checkout-04, act:a-…, question:q-…), at most 120 bytes`);
    // a question named must be one in the log: a reply showing a question that isn't there shows
    // nothing (d-20261121-072341505-supervisor, final-16b B4)
    for (const r of refs) if (r.startsWith('question:') && threadLog().objects.get(r.slice('question:'.length))?.type !== 'question') die(`--refs ${r} names no question in the log: name one asked (questions --json), or leave it out`);
    // fix 17 (final I P3): a planner names only a question it asked; the supervisor's, or another
    // planner's, is the supervisor's to put in front of the owner (log-check fails such a turn)
    if (writerClass(by) === 'planner') for (const r of refs) if (r.startsWith('question:') && threadLog().objects.get(r.slice('question:'.length))?.created_by !== by) die(`--refs ${r}: that question isn't one you asked; name only your own questions (the supervisor names its own, or hand it over: send supervisor "…" --kind handoff --thread ${t.id})`);
    // kit-761: --made <kind>:<id>, the goal, ticket or question this reply made in answer to the owner's newest turn
    // here: the thread takes it as its subject, and is proposed for resolving, as the reply is written
    let made = null;
    if (flags.made !== undefined) {
      if (by === 'owner') die("--made goes with the supervisor's reply (thread reply), never the owner's own turn");
      if (by !== 'supervisor') die(`only the supervisor makes a goal, a ticket or a question; hand it over (send supervisor "…" --kind handoff --thread ${t.id})`);
      if (Array.isArray(flags.made) || argv.filter((a) => a === '--made' || a.startsWith('--made=')).length > 1) die('--made names one thing: <kind>:<id>, what your reply made');
      if (flags.pending) die('--made goes on the reply that finishes the work, never a --pending one: it proposes resolving (reply --pending now, then --made --re <that reply> when it is made)');
      const ref = flagStr('made') ?? '';
      const m = /^(goal|ticket|question):(.+)$/.exec(ref);
      if (!m || !TURN_REF.test(ref)) die('--made is a goal, a ticket or a question: goal:<id>, ticket:<id>, question:<id>');
      // the thread as read (tt) and the whole log: the reason it can't take the object, or null; again under the lock
      const why = (all, tt) => {
        const o = all.get(m[2]);
        if (o?.type !== m[1]) return `--made: no ${m[1]} ${m[2]} in the log`;
        if (['artifact', 'preview'].includes(tt.subject?.kind)) return 'a note on an artifact or a preview keeps its spot: name what you made with --refs';
        const ownerAt = [...all.values()].filter((x) => x.type === 'turn' && x.thread === tt.id && x.created_by === 'owner').map((x) => String(x.created_at)).sort().pop();
        if (!ownerAt) return `no turn of the owner's in ${tt.id} asked for it: name what you made with --refs`;
        if (o.created_by !== 'supervisor') return `you didn't make ${ref}: --made names what your reply made`;
        if (!(String(o.created_at) > ownerAt)) return `${ref} was made before the owner's newest turn here: name it with --refs`;
        if (tt.subject?.kind === 'item' && tt.subject.ref === ref) return `${ref} is already its subject`;
        return null;
      };
      const all = readLog().objects;
      { const w = why(all, t); if (w) die(w); }
      if (!refs.includes(ref)) { if (refs.length >= 8) die('--refs names at most 8 things, --made among them'); refs.push(ref); }
      const o = all.get(m[2]);
      const title = String((m[1] === 'question' ? o.question : o.title) ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
      made = { ref, why, outcome: capBytes(`Made the ${m[1]} ${m[2]}: ${title}`, OUTCOME_MAX) };
    }
    const files = early ?? filesFlag();
    // (round 21: the Send's id binds its files too)
    const clientHash = client ? clientHashOf(words, answering, files, spot ?? null) : undefined;
    { const had = sentBefore(client, clientHash, t.id); if (had) { out(had.id); return out(`already taken: this Send (${client}) is ${had.id}; nothing new was written`); } }
    const objects0 = by === 'owner' ? null : threadLog().objects;
    if (by !== 'owner' && plannerThreads(objects0).has(t.id)) {
      // review 14: the supervisor's kit stamps the planner's turns here first, so its reply sits below
      // the ones it read (notePlannerSeen writes nothing for any other writer)
      notePlannerSeen();
      // and a planner keeps at most PLANNER_TURNS_MAX turns here unseen by the supervisor's kit: past
      // them, readers hold its turns back (seenPlaces), so the next waits for the kit to read
      if (writerClass(by) === 'planner') {
        const seen = seenPlaces(objects0);
        const unseen = [...objects0.values()].filter((o) => o.type === 'turn' && o.thread === t.id && o.created_by === by && unseenTurn(o, seen)).length;
        if (unseen >= PLANNER_TURNS_MAX) die(`${unseen} of your turns in ${t.id} wait for the supervisor's kit to read them, the most a thread shows unread: say the rest once it has (thread show ${t.id} shows them placed), or send the supervisor what you have`);
      }
    }
    const re = by === 'owner' ? undefined : reOf(t, by, objects0);
    const off = by === 'owner' ? undefined : offSubjectFlag();
    const noAsk = by === 'supervisor' || by === 'responder' ? noAskFlag() : undefined;
    // words at the encoded cap fit a line alone, not always with eight links or ten files: the line
    // as appendLog will build it, checked here so the refusal says what to do about it
    // the owner's turn is routed before its line is written (kit-104), and the size check sees the route
    const route = by === 'owner' ? responderRoute(t, routeObjects(t.subject)) : null;
    const line0 = { type: 'turn', thread: t.id, text: words, refs: refs.length ? refs : undefined, files, pending: by !== 'owner' && flags.pending ? true : undefined, ...(route ? routedFields(route) : {}), re, off_subject: off, no_ask: noAsk, asks: threadSession && flags.asks ? true : undefined, client: client ?? undefined, client_hash: clientHash, spot: spot ?? undefined };
    // what the kit saw (plannerSaw), left off a turn it won't fit beside the gateway's signature
    const line = { ...line0, ...(by === 'owner' ? plannerSaw(t, line0, keptProof(proof, line0.text), shown, answering) : {}) };
    if ((refs.length || line.pending || re || off || noAsk) && !lineFits(line, by)) die('That reply is too long with its links; shorten it.');
    if (files && !lineFits(line, by)) die(FILES_TOO_LONG);
    // the owner's turn carries their name from a server (kit-252): a turn at the page's cap with a
    // long name is refused here, saying so, rather than at the log's line limit
    if (!files && by === 'owner' && (envPerson() || envGrant()) && !lineFits(line, by)) die(PERSON_TOO_LONG);
    if (keptSigned(by, proof, route, spot)) fitsSigned([line], proof, spot, by);
    if (by !== 'owner') {
      const objects = threadLog().objects;
      if ((by === 'responder' || (session && !threadSession)) && !flags.anyway && supervisorAnswered(t.id, objects, by)) die(`the supervisor has answered this (thread show ${t.id}): reply only to add something new, with --anyway`);
      // every ask of the owner is an Inbox question, linked to this thread (supervisor.md §6): a reply
      // whose words ask the owner something no question holds is refused, saying what to do.
      // --no-ask "<why>" lets through words that read as an ask and aren't one ("Anything else?")
      if (by === 'supervisor' || by === 'responder') {
        // a question shown covers an ask only while it is open, or when it was asked in this thread
        // the Inbox's questions are read (the whole log) only when the reply shows one
        const named = refs.filter((r) => r.startsWith('question:')).map((r) => r.slice('question:'.length));
        const qs = new Map(named.length ? questions().map((q) => [q.id, q]) : []);
        const shown = named.filter((q) => qs.get(q)?.status === 'open' || qs.get(q)?.thread === t.id);
        const left = noAsk ? [] : unfiledOwnerAsks(words, shown);
        if (left.length) die(`this reply asks the owner ${left.length === 1 ? 'something' : `${left.length} things`} no Inbox question holds, and ${UNFILED_ASKS_WHY}:\n${left.slice(0, 8).map((l) => `  - ${l}`).join('\n')}\n${by === 'responder' ? `Hand ${left.length === 1 ? 'it' : 'them'} to the supervisor to ask here (send supervisor "…" --kind handoff --thread ${t.id}): only it asks the owner` : `Ask ${left.length === 1 ? 'it' : 'each'} here with thread ask ${t.id} --question "…" (an Inbox question that links back to this thread), or decide what is your call and say what you decided`}; show one already asked with --refs question:<q-id> or its q-… id in the line; or, when the words ask nothing the owner must answer, --no-ask "<why>"`);
      }
      const implied = {};
      // a thread's own session speaks in its thread whenever it has something to say (IT-1)
      if (!threadSession) askedFor(t, by, objects, { refs, re, off, implied, made: made?.ref });
      // written as the follow-up it is, so show marks it and reOf sees the turn followed up (task-3-2 F2-1)
      if (implied.re) { line.re = implied.re; if (!lineFits(line, by)) die('That reply is too long with its links; shorten it.'); }
      // the owner's turns this reply answers, before it is written: on stderr, so the id stays the first line out
      for (const o of owedTurns(t.id, objects).filter((o) => answersTurn(o, by))) process.stderr.write(`answering ${o.id}${viaWords(o) ? ` (owner${viaWords(o)})` : ''}: "${turnGist(o.text)}"\n`);
      // and the responder's open promise it closes (pendingOpen), so the supervisor sees it takes that
      // work over: the responder's follow-up is refused after it (final-3 F2, final-3b F1)
      if (by === 'supervisor') {
        const ts = logTurns(t.id, objects);
        const p = pendingOpen(ts, objects.get(t.id), objects);
        if (p && !pendingOpen([...ts, { created_by: 'supervisor', created_at: nowIso() }], objects.get(t.id), objects)) process.stderr.write(`taking over ${p.id}: "${turnGist(p.text)}"\n`);
      }
    }
    // every guard passed: the parts are taken under the lock just before the turn is written (kit-797); with
    // --made, under the subject lock too, after its guards there, so a refusal there keeps them (task-3 F1)
    const take = () => { if (own) { const r = markThreadWorking(t.id, { by, stage: 'responding', turn: ownTurn.id }, { take: own }); if (r?.refused) die(r.refused); } };
    // kit-799: once taken, the parts are gone; a write that fails after the take (appendLog dies, say its lock
    // timed out) says so, and how to post the reply again. die throws in here, so it is caught (and, inside
    // openWith's lock, said by it after the lock is let go)
    const write = () => {
      take();
      const append = () => appendLog(withProof(line, proof, by), by, { unless: by === 'owner' ? sentUnder(client, t.id) : null });
      if (!own) return append();
      const was = dieThrows;
      setDieThrows((true));
      try { return append(); } catch (e) {
        setDieThrows((was));
        die(`your parts in ${t.id} were taken and no turn was written (${e?.message ?? e}): post the reply again, all of it, with thread reply ${t.id} "<words>" and the flags you gave it`);
      } finally { setDieThrows((was)); }
    };
    // kit-761: the reply and the subject's move, under the subject lock (kit-336), while no other thread is open on
    // the new subject and this one is as it was read: its subject unchanged, and open
    const u = !made ? write() : openWith({ kind: 'item', ref: made.ref }, (had) => `${had.id} is already open on this subject: say it there (thread reply ${had.id} "<words>" --refs ${made.ref})`, () => {
      // the guards again on the log as it is now (spec-1 F8): the subject it replaces is the one read here
      const all = readLog().objects;
      const now = all.get(t.id);
      if (now?.type !== 'thread' || now.status === 'resolved') die(`${t.id} was resolved while this reply was written: nothing was written`);
      { const w = made.why(all, now); if (w) die(w); }
      const x = write();
      appendLog({ type: 'thread', op: 'set', id: t.id, subject: { kind: 'item', ref: made.ref }, subject_was: now.subject ?? null, made_in: x.id, ready: { outcome: made.outcome, at: nowIso() } }, 'supervisor');
      return x;
    });
    if (u.held) { sentAs(u.held, client, clientHash); out(u.held.id); return out(`already taken: this Send (${client}) is ${u.held.id}; nothing new was written`); }
    out(u.id);
    if (made) out(`proposed resolving ${t.id}: ${made.outcome}`);
    if (by === 'owner') out(deliver(t, u, words, files, route));
    // a session's reply leaves the thread's working mark alone: it is the supervisor's or the responder's
    else if (!own && (!session || threadSession)) spoke(t);
    return;
  }
  // an Inbox question in every respect (ask's flags, checks and refusals), asked in this thread, and
  // a turn that names it: the card shows the question with the Inbox's own controls
  if (sub === 'ask') {
    supervisorOnly('thread ask');
    const t = threadOpen(id, 'supervisor');
    if (flags.re !== undefined) die('--re goes with thread reply: a question is never a follow-up');
    const off = offSubjectFlag();
    // The question is written first (the turn names its id), so the turn's words are checked before
    // it: a question the log took and a turn it then refused would leave a question no turn shows.
    // askLine writes the question as given, so its first TURN_MAX bytes are the turn's words.
    // --turn: a question about the owner's turn (turn authority). The turn is the owner's and in this
    // thread, what they wrote after it is read first (seen), and the thread's turn opens by quoting it.
    // --owner-said with it lifts a held remediation with a whole clause of that turn, said after the no.
    let about = null;
    let lead = '';
    // kit-165: a recurring-edit question cites the owner's turn only to ask a declined job again in a
    // thread they started after the decline; askLine runs that exception's checks (reask, never about)
    const reask = flags.turn !== undefined && flagStr('class') === 'recurring-edit' ? flagStr('turn') : undefined;
    if (reask !== undefined) {
      if (!TURN_ID.test(reask ?? '')) die("thread ask --turn <u-id>: the owner's turn the question is about");
      for (const k of ['seen-turn', 'at', 'owner-said']) if (flags[k] !== undefined) die(`thread ask --${k}: a recurring-edit question cites the owner's turn with --turn alone`);
    } else if (flags.turn !== undefined) {
      const uid = flagStr('turn');
      if (!TURN_ID.test(uid ?? '')) die("thread ask --turn <u-id>: the owner's turn the question is about");
      const u = logGet(uid);
      if (u?.type !== 'turn') die(`--turn ${uid}: no such turn`);
      if (u.created_by !== 'owner') die(`--turn ${uid}: that turn is the ${u.created_by}'s; a question is about the owner's words`);
      if (u.thread !== t.id) die(`--turn ${uid}: that turn is in ${u.thread}, not ${t.id}; ask in its own thread`);
      // fix 17 (the operator's design call after finals I and J): a bound turn never blocks an instruction:
      // its words may be the owner's instruction, recorded as planning.md §5 says (a question about the turn,
      // settled by its clauses, --said). fix 19 (a chip is a reservation, not a label for life): but while the
      // question its write carried the chip for is open (bound, or one the kit couldn't bind: planner_unlinked),
      // only a plain instruction is recorded from it. Anything decision-shaped (another kind than clarification,
      // any --class, owner-only ones included, a choice that approves, an approval, a change, secrets, an ack, a
      // one-way-door or owner-only reason, or lifting their no on a remediation with --owner-said) waits until
      // that question is recorded or closed; then the turn is free, and settles one decision at most
      {
        const kind = flagStr('kind') ?? (flagStr('class') === 'one-way-door' ? 'one-way-door' : 'owner-decision');
        const approving = (() => { try { return [].concat(flags.choices === undefined ? [] : JSON.parse(String(flags.choices))).some((c) => isObj(c) && c.approves !== undefined); } catch { return false; } })();
        const why = kind !== 'clarification' ? `--kind ${kind}` : BOUND_ASK_REFUSED.find((k) => flags[k] !== undefined) ? `--${BOUND_ASK_REFUSED.find((k) => flags[k] !== undefined)}` : approving ? 'a choice that approves' : asList(flags.reasons).some((r) => ['one-way-door', 'owner-only'].includes(r)) ? 'a one-way-door or owner-only reason' : flags['owner-said'] !== undefined ? '--owner-said: lifting their no on a remediation' : null;
        const kept = why ? reservedFor(u) : null;
        if (kept) die(`--turn ${uid}: a question about it records only their plain instruction (--kind clarification, no --class, nothing it approves) while ${kept} is open: ${reservedWords(u, kept, why)}`);
        const one = why ? turnDecisionWhy(u, null) : null;
        if (one) die(`--turn ${uid}: ${one}`);
      }
      if (flags.at !== undefined && flags['owner-said'] === undefined) die('--at goes with --owner-said: which match of a repeated clause');
      about = { about_turn: uid };
      if (flags['owner-said'] !== undefined) {
        // kit-74: a computer's turn, without owner:act, lifts nothing
        { const g = grantTurnWhy(u, uid, '--turn'); if (g) die(g); }
        if (flagStr('class') !== 'production-remediation' || ['trust', 'proposal'].includes(flagStr('kind'))) die("--owner-said with --turn lifts the owner's no on a production-remediation question (not a trust or proposal one); this one has no hold to lift");
        const c = turnClause(u.text, flagStr('owner-said'), clauseAt());
        if (c.why) die(`--owner-said: ${c.why}`);
        const blocks = asList(flags.blocks);
        const rem = blocks.find((b) => b.startsWith('remediation:'));
        const no = rem ? remediationAnswers(rem, blocks.find((b) => b.startsWith('release:')) ?? null).filter((a) => !a.run).pop() : null;
        if (no && !(u.created_at > no.at)) die(`--turn ${uid}: the turn is older than the owner's no (${no.id}, ${no.at}); only words said after it lift it`);
        Object.assign(about, { owner_said: c.said, owner_said_turn: uid, owner_said_at: c.said_at });
      }
      about.seen = ownerTurnsRead(t.id, u);
      const flat = Array.from(String(u.text).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim());
      lead = `About your message: "${flat.slice(0, 80).join('')}${flat.length > 80 ? '…' : ''}"\n`;
    } else for (const k of ['seen-turn', 'at']) if (flags[k] !== undefined) die(`thread ask --${k} goes with --turn <u-id>`);
    // IT-1: --paths <p,…>: the exact paths the owner asked, in the turn named, to have changed (the
    // owner's word in a thread). Only a turn the box's gateway signed for the owner binds them.
    if (flags.paths !== undefined) {
      if (!about || reask !== undefined) die("thread ask --paths goes with --turn <u-id>: the owner's turn that asked for the change, and the exact paths it covers");
      const paths = [...new Set(listFlag('paths').flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean))];
      if (!paths.length || paths.length > 50) die('--paths names 1 to 50 paths, comma-separated');
      for (const x of paths) { const why = sessionPathProblem(x); if (why) die(`--paths ${x}: each is a path in the repo, ${why}`); }
      const why = signedTurnProblem(logGet(about.about_turn));
      if (why) die(`thread ask --turn ${about.about_turn} --paths: only a turn the box's gateway signed for the owner binds paths, and this one doesn't hold (${why}); ask the owner in the Inbox instead (thread ask without --paths, or ask)`);
      about.paths = paths;
    }
    if (encodedBytes(capBytes(`${lead}${flagStr('question') ?? ''}`, TURN_MAX)) > TURN_ENCODED_MAX) die('this question has too many quotation marks, backslashes or control characters to keep in one log line; ask it with fewer');
    // whether the question was asked for, once its own words are known to fit (kit-108)
    askedFor(t, 'supervisor', readLog().objects, { off, goal: flagStr('goal'), asks: true });
    const q = askLine({ thread: t.id, about, reask });
    // the question's turn answers every owed owner turn before it, as a reply does (final-1b F1): named
    // on stderr before it is written, so the supervisor sees each one, the responder's included
    for (const o of owedTurns(t.id).filter((o) => answersTurn(o, 'supervisor'))) process.stderr.write(`answering ${o.id}${viaWords(o) ? ` (owner${viaWords(o)})` : ''}: "${turnGist(o.text)}"\n`);
    // its turn sits below the planner's turns the supervisor's kit had before it (review 14)
    if (plannerThreads(readLog().objects).has(t.id)) notePlannerSeen();
    appendLog({ type: 'turn', thread: t.id, text: capBytes(`${lead}${q.question}`, TURN_MAX), question: q.id, off_subject: off }, 'supervisor');
    out(q.id);
    spoke(t);
    return;
  }
  // The supervisor's proposal, for a one-click accept; the owner's next turn, resolve or reopen clears
  // it. With no DEVTEAM_ROLE this checkout's commands are the supervisor's (logWriter), as ask's are.
  if (sub === 'ready') {
    supervisorOnly('thread ready');
    const t = threadOpen(id, 'supervisor');
    const outcome = (flagStr('outcome') ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
    if (!outcome) die('thread ready needs --outcome "<one line: how it ended>"');
    if (Buffer.byteLength(outcome) > OUTCOME_MAX) die(`--outcome is at most ${OUTCOME_MAX} bytes`);
    // kit-239: --no-change "<why>" proposes an artifact note that needed no change to its page; the
    // reason joins the outcome, which is what the owner's card shows, and the line says noshot
    let why = null;
    if (flags['no-change'] !== undefined) {
      if (!(isObj(t.subject) && t.subject.kind === 'artifact')) die(`--no-change is for a thread on an artifact; ${t.id} isn't one, so propose it without`);
      why = (flagStr('no-change') ?? '').replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
      if (!why) die('--no-change "<why>": say why the note needed no change to the page');
      const said = `${outcome} (no change to the page: ${why})`;
      if (Buffer.byteLength(said) > OUTCOME_MAX) die(`--outcome with --no-change's reason is at most ${OUTCOME_MAX} bytes`);
      // nothing to picture: the page is as the owner saw it (kit-147's picture never runs for it)
      appendLog({ type: 'thread', op: 'set', id: t.id, ready: { outcome: said, at: nowIso() }, noshot: 'no-change' }, 'supervisor');
      out(`proposed resolving ${t.id}: ${said}`);
      spoke(t);
      return;
    }
    // kit-239: an artifact note is proposed only once main shows the change, before any picture is taken
    const still = artifactUnchangedOnMain(t.subject);
    if (still) die(`${t.id} is a note on the artifact ${still}, and main's copy is still the one the owner noted: the change isn't on main yet. Land it first, then propose; if the note needed no change to the page, thread ready ${t.id} --outcome "<line>" --no-change "<why>"`);
    // an artifact note's proposal carries the kit's picture of the spot: no picture, no line (kit-147)
    if (t.subject?.kind === 'artifact') return (async () => {
      const before = threadViewOf(t.id);
      const answers = shotAnswers(before, t);
      const r = await markShot(before, { kind: 'ready' });
      // a refusal from here ends the process (die) or throws: either way the pictures go
      let written = false;
      process.once('exit', () => { if (!written) for (const f of r.files) fs.rmSync(f, { force: true }); });
      // the picture takes seconds: the owner may have closed the thread meanwhile
      dropLogCache();
      const now = threadOpen(t.id, 'supervisor');
      if (shotAnswers(threadViewOf(t.id), now) !== answers) die(`${t.id} changed while its picture was taken (a new turn of the owner's, a hand-over or a mark): read it, then propose again`);
      appendLog({ type: 'thread', op: 'set', id: t.id, ready: { outcome, at: nowIso() }, shot: r.shot }, 'supervisor');
      written = true;
      try { shotSweep(t.id, Date.now()); } catch (e) { warn(`old pictures not removed: ${e.message}`); }
      out(`proposed resolving ${t.id}: ${outcome}`);
      for (const l of r.lines) out(l);
      spoke(t);
    })();
    // a new proposal replaces a standing one: the newest ready line is the one the card shows
    appendLog({ type: 'thread', op: 'set', id: t.id, ready: { outcome, at: nowIso() } }, 'supervisor');
    out(`proposed resolving ${t.id}: ${outcome}`);
    spoke(t);
    return;
  }
  // The supervisor takes a mark back (its own proposal, or a session's addressed mark), saying why; the
  // session whose mark it was is told (kit-147).
  if (sub === 'unready') {
    supervisorOnly('thread unready');
    const t = threadOpen(id, 'supervisor');
    const reason = uncapped((flagStr('reason') ?? '').trim());
    if (UNSAFE_TEXT.test(reason)) die('--reason is one line');
    if (Buffer.byteLength(reason) < 12 || Buffer.byteLength(reason) > 300) die('--reason is 12 to 300 bytes');
    const v = threadViewOf(t.id);
    if (!v.check) die(`${t.id} has nothing to check: ${v.subject?.kind === 'artifact' ? 'no proposal or addressed mark stands' : "only an artifact note's mark is withdrawn"}`);
    appendLog({ type: 'thread', op: 'set', id: t.id, ready: null, unready: { at: nowIso(), reason } }, 'supervisor');
    if (v.check === 'addressed' && v.addressed.by !== 'supervisor') {
      sendLine({ to: v.addressed.by, kind: 'info', thread: t.id, from: 'supervisor', kit: true, text: `Your mark on ${t.id} was withdrawn: ${reason}. Fix it and mark it again: \`devteam.mjs artifact notes ${LINK_ID.test(String(v.subject?.slug)) ? v.subject.slug : '<slug>'}${typeof v.subject?.at === 'string' && ARTIFACT_AT.test(v.subject.at) ? ` --at ${v.subject.at}` : ''}\`.` });
      out(`withdrew ${v.addressed.by}'s mark on ${t.id}, and told ${v.addressed.by}`);
    } else out(`withdrew your own mark on ${t.id}`);
    spoke(t);
    return;
  }
  // Resolving is the owner's: their status and outcome (always written, null for none, so a reopened
  // thread resolved again keeps no old outcome), and an observation the loop reads with the rest.
  if (sub === 'resolve') {
    const { by } = threadOwner();
    const t = threadOpen(id, 'owner');
    const v = threadViewOf(t.id);
    let outcome = flags.outcome !== undefined ? (flagStr('outcome') ?? '').replace(/\s+/g, ' ').trim() : '';
    if (flags.accept && flags['accept-addressed']) die('--accept takes the supervisor\'s proposal and --accept-addressed a session\'s mark: one of them');
    if (flags.accept) {
      if (!v.ready) die(`${t.id} has no proposal from the supervisor to accept; resolve it with your own --outcome`);
      // --at names the proposal the owner saw (the dashboard always sends it), as answer's --seen does
      if (flags.at !== undefined && flagStr('at') !== v.ready.at) die('The supervisor changed its proposal; read it again.');
      outcome = v.ready.outcome;
    }
    // the session's mark on an artifact note, bound to the one the owner read
    if (flags['accept-addressed']) {
      if (typeof flags.at !== 'string') die('--accept-addressed needs --at <the addressed note\'s time>, so you accept the note you read');
      // a mark of that time that no longer stands: withdrawn, handed over again, or the owner wrote since
      if (!v.addressed && logObjects('message').some((m) => m.kind === 'addressed' && m.thread === t.id && m.created_at === flags.at)) die('The note changed; read it again');
      if (!v.addressed) die(`${t.id} has no addressed note to accept`);
      if (flags.at !== v.addressed.at) die('The note changed; read it again');
      outcome = v.addressed.note;
    }
    if (UNSAFE_TEXT.test(outcome)) die('--outcome is one line of plain text');
    if (Buffer.byteLength(outcome) > OUTCOME_MAX) die(`--outcome is at most ${OUTCOME_MAX} bytes`);
    appendLog({ type: 'thread', op: 'set', id: t.id, status: 'resolved', outcome: outcome || null }, by);
    appendLog({ type: 'observation', source: 'owner', subject: `thread:${t.id}`, kind: 'thread-resolved', detail: outcome || 'resolved', refs: [t.id, ...subjectIds(t.subject)] }, by);
    out(`resolved ${t.id}${outcome ? `: ${outcome}` : ''}`);
    // IT-2: its spots' pictures (thread show --shot) go with it
    spotShotsGone(t.id);
    // still in the Inbox: a detail question closed unanswered has left it (inInbox)
    const open = v.questions.filter((q) => { const x = questions().find((y) => y.id === q.id); return x ? inInbox(x) : q.status === 'open'; });
    if (open.length) out(`${plural(open.length, 'question')} asked in it ${open.length === 1 ? 'is' : 'are'} still open in the Inbox: ${open.map((q) => q.id).join(', ')}`);
    for (const c of commonDir ? choresOpenFor(t.id) : []) out(`${c.title} is still open; the supervisor will land it or close it`);
    spoke(t);
    return nudgeSupervisor(`[devteam thread ${t.id} resolved by owner] devteam.mjs thread show ${t.id}`);
  }
  if (sub === 'reopen') {
    const { by } = threadOwner();
    const t = logGet(id ?? '');
    if (t?.type !== 'thread') die(`no thread ${id ?? '(none given)'}`);
    // round 21 (final R's minor): a reopen with words takes the page's Send id, as say does: the same Send again (its
    // response lost, so the page resends it, as a reopen or, the thread now open, as a say) gives back its turn
    const client = clientFlag(by);
    const words0 = wordsFrom(2);
    if (client && !words0) die('--client goes with the words of a reopen: a reopen with none writes no turn');
    // IT-2: a reopen's words as the gateway signed them (it signs /api/thread-reopen as it does say and new)
    const proof = words0 ? turnProof() : null;
    const taken = (had) => { out(`reopened ${t.id}`); return out(`already taken: this Send (${client}) is ${had.id} in ${t.id}; nothing new was written`); };
    const hash0 = client ? clientHashOf(turnText(words0), answeringFlag(by)) : undefined;
    { const had = sentBefore(client, hash0, t.id); if (had) return taken(had); }
    if (t.status !== 'resolved') die(`${t.id} is open`);
    if (flags.re !== undefined || flags['off-subject'] !== undefined) die('--re goes with a reply (thread reply), and so does --off-subject: never the owner\'s own turn');
    const shown = shownFlag(t, by);
    const answering = answeringFlag(by);
    // reopening takes words, never files: said so, not dropped without a word
    if (flags.files !== undefined) die("--files go with the owner's own turn");
    const words = words0;
    if (words) turnText(words);
    // a thread the supervisor started counts toward its own cap, never the owner's: no cap refuses the owner's reopen of it
    const n = t.created_by === 'supervisor' ? 0 : openThreadCount();
    if (n >= THREAD_OPEN_MAX) die(`${n} threads are open, the most a project keeps: resolve some first (thread list --open)`);
    // its words routed before either line is written (kit-104), as the thread will be once open
    const route = words ? responderRoute(t) : null;
    // kit-336: not while another is open on its subject; the page shows the owner these words, so they name it by its title
    const openNow = (had) => (had.id === t.id ? `${t.id} is open` : `"${had.title}" is already open on this subject: reply there, or resolve it first (${had.id})`);
    const line = words ? { type: 'turn', thread: t.id, text: words, ...routedFields(route), ...(client ? { client, client_hash: hash0 } : {}) } : null;
    const saw = words && by === 'owner' ? plannerSaw(t, line, keptProof(proof, line.text), shown, answering) : {};
    if (words && keptSigned(by, proof, route, null)) fitsSigned([{ ...line, ...saw }], proof, null, by);
    const st = openWith(t.subject, openNow, () => appendLog({ type: 'thread', op: 'set', id: t.id, status: 'open' }, by, { unless: sentUnder(client, t.id) }), () => sentBefore(client, hash0, t.id), t);
    if (st.held) { sentAs(st.held, client, hash0); return taken(st.held); }
    const u = words ? appendLog(withProof({ ...line, ...saw }, proof, by), by, { unless: sentUnder(client, t.id) }) : null;
    if (u?.held) { sentAs(u.held, client, hash0); return taken(u.held); }
    out(`reopened ${t.id}`);
    if (words) return out(deliver(t, u, words, undefined, route));
    return nudgeSupervisor(`[devteam thread ${t.id} reopened by owner] devteam.mjs thread show ${t.id}`);
  }
  // The session holding the owner's turn says it is on it; the card says so until it replies.
  if (sub === 'working') {
    const by = sessionBy();
    if (!by) die('thread working: run by the agent session that holds the turn (DEVTEAM_ROLE set, not the dashboard); the owner\'s card shows it');
    if (flags.done) {
      const t = logGet(id ?? '');
      if (t?.type !== 'thread') die(`no thread ${id ?? '(none given)'} (devteam.mjs thread list)`);
      return out(markThreadWorking(t.id, null) ? `cleared: ${t.id}` : `cleared: ${t.id} (nothing was set)`);
    }
    const t = threadOpen(id, by);
    // the log's own writers, not the view's (which names every non-owner turn supervisor)
    const ts = [...threadLog().objects.values()].filter((o) => o.type === 'turn' && o.thread === t.id).sort(byTime);
    const turn = ts.filter((u) => u.created_by === 'owner').pop();
    if (!turn) die(`${t.id} has no owner turn yet: nothing to respond to`);
    // the owner's newest turn, or the caller's own reply after it (reply first, keep working); the
    // supervisor takes any open thread the owner wrote in (a turn handed on to it)
    const last = ts[ts.length - 1];
    const mine = replyWriter();
    if (last.created_by !== 'owner' && !(by === 'supervisor' && mine === 'supervisor') && last.created_by !== mine) die(`nothing to respond to: the last turn is ${last.created_by}'s`);
    markThreadWorking(t.id, { by, stage: 'responding', turn: turn.id });
    return out(`responding: ${t.id} (the owner's card says so until you reply; run this again every few minutes of longer work)`);
  }
  if (sub === 'show') {
    // the box's operator reads a thread (OPERATOR_READS) and writes nothing: --shot draws and keeps a picture
    if (flags.shot !== undefined && process.env.DEVTEAM_ROLE === 'operator') die('thread show --shot: the operator only reads, and --shot keeps a picture under run/spots; thread show <t-id> [--json] gives each spot\'s fields');
    const t = threadLog().objects.get(id ?? '');
    if (t?.type !== 'thread') die(`no thread ${id ?? '(none given)'}`);
    // the supervisor's kit stamps a planner's turns it reads here (review 14), as questions does, so
    // its reply after this sits below them
    if (plannerThreads(threadLog().objects).has(t.id)) notePlannerSeen();
    const v = threadViewOf(t.id, threadLog().objects);
    // A session that may reply, reading an owner's newest turn, has picked it up; the show never
    // fails for it (the pickup takes no lock it would wait on). The supervisor reading a turn routed to
    // the responder or a session hasn't, until that one is overdue and the turn is its to take (kit-1604).
    const theirs = (u) => {
      const { objects } = threadLog();
      const h = objects.get(openHandoffs(objects).get(t.id));
      if (h && h.created_at > objects.get(u.id)?.created_at) return false; // handed to it since
      const late = u.routed_to === 'responder' ? responderOverdue(objects) : u.routed_to === 'session' ? sessionOverdue(u.routed_session, objects) : null;
      return late !== null && !late.some((o) => o.thread === t.id);
    };
    try {
      const by = sessionBy();
      const last = v.turns[v.turns.length - 1];
      if (by && replyWriter() && ['supervisor', 'responder'].includes(process.env.DEVTEAM_ROLE) && v.status === 'open' && last?.by === 'owner' && !(by === 'supervisor' && theirs(last))) markThreadWorking(t.id, { by, stage: 'picked-up', turn: last.id }, { pickup: true });
    } catch {}
    // IT-2: the thread's spots, numbered; --shot <n> draws one (spotShot) and prints only that
    const spots = viewSpots(v);
    if (flags.shot !== undefined) {
      const n = Number(flagStr('shot'));
      const sp = Number.isInteger(n) ? spots.find((x) => x.n === n) : null;
      if (!sp) die(`no spot ${flagStr('shot') ?? ''} in ${v.id}: its spots are ${spots.length ? spots.map((x) => x.n).join(', ') : 'none'} (thread show ${v.id})`);
      return spotShot(v, sp).then((said) => out(said));
    }
    if (flags.json) return json({ ...v, spots });
    // an overdue turn the responder has is now the supervisor's to take: show says so, as list --waiting does
    // an artifact note with a session is that session's (artifact-notes-1), in the words the card uses
    out(`${v.id} · ${v.status}${v.status === 'open' ? ` · ${v.waiting === 'session' ? `with ${v.with}` : waitingWords(v, v.waiting === 'responder' && responderOverdue(threadLog().objects).some((o) => o.thread === v.id))}` : ''}`);
    // a thread the supervisor started names what it is about; its title is the supervisor's own words, still data
    out(v.started_by === 'supervisor' ? `The supervisor started this thread about: ${quoteData(v.subject?.ref ?? '')}. Its title, as written: ${quoteData(v.title)}` : threadDataFrame(v));
    const moved = v.subject?.kind === 'artifact' ? artifactSubjectNow(v.subject) : null;
    if (moved) out(moved);
    // the owner's words are theirs, as in your session; your own turns are yours. A session's title is
    // a ticket's, read from the whole log only when a session wrote here (sessionWords).
    const lines = threadLog().objects;
    for (const u of v.turns) {
      // the responder's turns name it (the view keeps them on the supervisor's side); a pending one says so
      // an owner turn names its route (kit-104), so the responder can see which turns are the supervisor's
      // a planner's turn the supervisor's kit hasn't seen: the time its line gives, marked so (it sits newest)
      out(`${u.unseen ? `${u.said_at} (unseen by the supervisor's kit; shown newest)` : u.at} ${u.writer === 'responder' ? 'responder' : ['ticket', 'planner'].includes(writerClass(u.writer)) ? `${sessionWords(u.writer)} (${u.writer})` : u.by === 'owner' && viaWords(u) ? `owner${viaWords(u)}` : u.by} (${u.id})${lines.get(u.id)?.pending === true ? ' (pending)' : ''}${typeof lines.get(u.id)?.re === 'string' ? ` (following up ${lines.get(u.id).re})` : ''}${u.routed_to === 'session' && typeof u.routed_session === 'string' ? `, routed to ${sessionWords(u.routed_session)} (${u.routed_session})` : u.routed_to ? `, routed to the ${u.routed_to}` : ''}${u.question ? `, asking ${u.question}` : ''}${u.answers ? (u.answered ? `, answered ${u.answers}${u.sent_for ? ` (sent while answering ${u.sent_for}; if it wasn't your answer to ${u.answers}: answer ${u.answers} --unrebind)` : ''}` : `, sent while ${u.answers} was open (the supervisor decides if it answers it)`) : u.unlinked ? `, not linked: ${u.unlinked_why === 'overflow' ? "too long to link; the supervisor will read it" : 'the question changed or a newer turn arrived'} (${u.unlinked})` : u.unused ? `, not used for ${u.unused}: it was recorded from another turn or closed, and nothing was recorded from this one` : ''}${typeof lines.get(u.id)?.off_subject === 'string' ? `, off subject: ${quoteData(lines.get(u.id).off_subject)}` : ''}${typeof lines.get(u.id)?.no_ask === 'string' ? `, no ask: ${quoteData(lines.get(u.id).no_ask)}` : ''}:`);
      // its own line breaks, a tab as the space it stands for, and nothing else a terminal acts on
      // (an escape, a bidi override, a CR)
      out(u.text.replace(/\t/g, ' ').replace(UNSAFE_TEXT_ALL, (c) => (c === '\n' ? c : '')).split('\n').map((l) => `  ${l}`).join('\n'));
      for (const l of turnFiles(u)) out(l);
      if (u.refs.length) out(`  refs: ${u.refs.join(', ')}`);
      for (const sp of spots.filter((x) => x.turn === u.id)) out(spotWords(sp, v.id));
    }
    if (v.planner_held) out(`${v.planner_held} more of the planner's turns ${v.planner_held === 1 ? 'waits' : 'wait'} for the supervisor's kit to read ${v.planner_held === 1 ? 'it' : 'them'}, then ${v.planner_held === 1 ? 'shows' : 'show'} here`);
    for (const q of v.questions) out(`question ${q.id}: ${q.status}${q.answer ? `, ${quoteData(q.answer)}` : ''}`);
    // fix 16: the question the owner's next words would answer, as the dashboard's chip shows it, and how to send it from a terminal
    if (v.answering) out(`answering: ${v.answering.id} ${quoteData(v.answering.question)}; the owner's words answer it only when sent with it: thread say ${v.id} --shown=${v.turns.at(-1)?.id ?? '<u-id>'} --answering=${v.answering.id}:${v.answering.hash} -- "<words>"`);
    // fix 18: other open questions named since the owner's last turn, any of which the owner may pick instead
    for (const c of (v.answering?.choices ?? []).slice(1)) out(`  or answering: ${c.id} ${quoteData(c.question)}: --answering=${c.id}:${c.hash}`);
    if (v.ready) out(`you proposed resolving it (${v.ready.at}): ${quoteData(v.ready.outcome)}; the owner accepts it, or says not yet`);
    if (v.status === 'resolved') out(`resolved by the owner${v.outcome ? `: ${quoteData(v.outcome)}` : ''}`);
    return;
  }
  if (sub === 'list') {
    if (flags.with !== undefined && (typeof flags.with !== 'string' || !LINK_ID.test(flags.with) || flags.with === 'owner')) die('--with <session>: supervisor, responder, plan-<feature> or a ticket id');
    if (flags.with !== undefined) for (const k of ['waiting', 'all', 'open', 'responder']) if (flags[k]) die(`--with lists a session's notes: it takes no --${k}`);
    if (flags.responder && !flags.waiting) die('--responder goes with --waiting: thread list --waiting --responder');
    if (flags.responder) {
      const objs = threadLog().objects;
      const q = responderQueue(objs);
      if (flags.json) return json(q);
      if (!q.length) return out('no turn is waiting on the responder');
      for (const x of q) out(`${x.turn} in ${x.thread} (${Math.max(0, Math.round((Date.now() - Date.parse(x.at)) / 60000))} min)${viaWords(objs.get(x.turn))} "${turnGist(x.text)}"`);
      return;
    }
    const objects = threadLog().objects;
    let vs = threadViews(objects).sort((a, b) => b.activity_at.localeCompare(a.activity_at));
    const row = (x, words) => `${x.id} [${x.status}${words ? `, ${words}` : ''}${x.started_by === 'supervisor' ? ', from the supervisor' : ''}] ${quoteData(x.title)}${x.subject ? ` (${(subjectWords(x.subject) || ` a ${x.subject.kind}`).trim()})` : ''} · ${plural(x.turns.length, 'turn')}${x.ready ? ' · proposed for resolving' : ''}`;
    if (flags.waiting) {
      // the supervisor's: an owed turn routed to it (or with no route) or an open handoff naming the
      // thread; then the threads the responder has, marked so and never also as the supervisor's
      // (kit-104). --json lists the supervisor's only, each with its open handoff's id or null.
      const handoffs = openHandoffs(objects);
      const late = new Set(responderOverdue(objects).map((o) => o.thread));
      const open = vs.filter((x) => x.status === 'open');
      const mine = open.filter((x) => x.waiting === 'supervisor' || handoffs.has(x.id));
      const theirs = open.filter((x) => (x.waiting === 'responder' || (x.waiting === 'session' && x.subject?.kind !== 'artifact' && typeof x.with === 'string')) && !handoffs.has(x.id));
      if (flags.json) return json(mine.map((x) => ({ ...x, handoff: handoffs.get(x.id) ?? null })));
      if (!mine.length) out('no thread is waiting on the supervisor');
      for (const x of mine) out(row(x, `waiting on the supervisor${handoffs.has(x.id) ? ` · handoff ${handoffs.get(x.id)}` : ''}`));
      for (const x of theirs) out(row(x, x.waiting === 'session' ? `${sessionWords(x.with)} has it` : waitingWords(x, late.has(x.id))));
      return;
    }
    // a session's notes: handed to it, not yet marked or resolved, the oldest hand-over first
    if (flags.with !== undefined) vs = vs.filter((x) => x.handed && x.with === flags.with).sort((a, b) => a.handed.at.localeCompare(b.handed.at));
    if (!flags.all) vs = vs.filter((x) => x.status === 'open');
    if (flags.json) return json(vs);
    if (flags.with !== undefined && !vs.length) return out(`no notes are with ${flags.with}`);
    if (!vs.length) return out(flags.all ? 'no threads' : 'no open threads');
    // --with: where each note is, which artifact notes takes as --at
    const where = (x) => (flags.with !== undefined && typeof x.subject.at === 'string' && ARTIFACT_AT.test(x.subject.at) ? ` · at ${x.subject.at}` : '');
    for (const x of vs) out(row(x, x.status === 'open' ? (x.waiting === 'session' ? `with ${x.with}` : waitingWords(x)) : '') + where(x));
    return;
  }
  die('usage: thread new "<first words>" [--title "<line>"] [--subject \'<json>\'] [--files <json>] [--answering=<q-id>:<hash>]   |   thread say <t-id> "<words>" [--files <json>] [--spot \'<json>\'] [--shown=<u-id>] [--answering=<q-id>:<hash>] [--client=c-<hex>]   (the owner\'s; --shown: the newest turn your view showed; --answering: the question your words answer, as thread show prints it)   |   thread new --subject \'{"kind":"item","ref":"question:q-…"}\' [--title "<line>"] [--no-ask "<why>"] -- "<words>"   (the supervisor\'s own, about a question or goal)   |   thread reply <t-id> "<words>" [--refs <type>:<id>…] [--pending] [--re <u-id>] [--made <goal|ticket|question>:<id>] [--off-subject "<why>"] [--no-ask "<why>"] [--anyway]   (the supervisor\'s or the responder\'s; --anyway the responder\'s; --made the supervisor\'s: what the reply made becomes the subject, proposed resolving)   |   thread reply <t-id> --part <n> "<words>"   then   thread reply <t-id> --after-parts ["<last words>"] [reply\'s flags]   (a reply a paragraph at a time, from the replying session)   |   thread ask <t-id> [--turn <u-id> [--seen-turn <u-id>] [--owner-said "<whole clauses>" [--at <n>]]] --question "…" [--off-subject "<why>"] <ask\'s flags>   |   thread ready <t-id> --outcome "<line>" [--no-change "<why>"]   |   thread resolve <t-id> [--outcome "<line>" | --accept [--at <when it was proposed>] | --accept-addressed --at <when it was marked>]   |   thread reopen <t-id> ["<words>"] [--shown=<u-id>] [--answering=<q-id>:<hash>] [--client=c-<hex>]   |   thread working <t-id> [--done]   (the session holding the owner\'s turn)   |   thread show <t-id> [--json | --shot <n>]   (--shot: a picture of spot n of an artifact, drawn now)   |   thread list [--waiting [--responder] | --with <session> | --open | --all] [--json]   (words may also follow --)');
}

// ===== review questions: an agent-drawn page the owner answers with a result =====
//
// When the owner must decide many rows (matches, mappings, links between two lists), the agent
// draws the page: a self-contained HTML document, with optional data (rows, options, proposals)
// and an optional JSON schema for the result, committed in the PR it is working on. `ask --kind
// review` pins all three to one commit and their sha256s. The owner's own process accepts a result
// only while those bytes still hash to the question line, validates it, recomputes what was kept,
// writes run/questions/<qid>/result.json and logs the answer with that file's sha256. `result` and
// `declined` are owner-only fields, so no agent line can supply them. The static checks here
// catch mistakes early; they are not what keeps a page off the network (a page is only ever shown
// in a sandboxed frame whose policy allows no network).

