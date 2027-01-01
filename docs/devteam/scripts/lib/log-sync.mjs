/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DRAIN_RETIRED } from './log.mjs';
import { ENVELOPE } from './log.mjs';
import { HOME_CWD } from './base.mjs';
import { KIT_ID } from './ask.mjs';
import { KIT_WORDS } from './ask.mjs';
import { LINE_MAX } from './log.mjs';
import { LINK_KINDS } from './links.mjs';
import { OUTSIDE_WRITER } from './log.mjs';
import { PLANNER_TURNS_MAX } from './threads.mjs';
import { RESPONDER_GIT } from './responder.mjs';
import { RESPONDER_GROUP_RUN } from './responder.mjs';
import { SCHEMA } from './state.mjs';
import { SINK_RE } from './secrets.mjs';
import { SOURCE_RE } from './secrets.mjs';
import { TURN_ID } from './threads.mjs';
import { TYPES } from './state.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { acksList } from './acks.mjs';
import { appendSynced } from './engine/guard.mjs';
import { artifactSource } from './artifacts.mjs';
import { asList } from './state.mjs';
import { atCommit } from './base.mjs';
import { atKey } from './base.mjs';
import { blobsById } from './base.mjs';
import { boundTo } from './answers.mjs';
import { byTypeOf } from './fold-cache.mjs';
import { canonical } from './settings.mjs';
import { capBytes300 } from './observe.mjs';
import { checkLine } from './log.mjs';
import { command } from './state.mjs';
import { commonDir } from './state.mjs';
import { continueFold } from './fold-cache.mjs';
import { copyGrant } from './secrets.mjs';
import { decideAndAppend } from './engine/guard.mjs';
import { detailCloseAt } from './decide.mjs';
import { detailCloseHours } from './decide.mjs';
import { die } from './base.mjs';
import { durableLogDir } from './log.mjs';
import { encodedBytes } from './threads.mjs';
import { envGrant } from './dashboard/data.mjs';
import { envPerson } from './dashboard/data.mjs';
import { escapeRe } from './box-pins.mjs';
import { features } from './graph.mjs';
import { fingerprint } from './artifacts.mjs';
import { firstLine } from './reviews.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fold } from './log.mjs';
import { foldBlobId } from './fold-cache.mjs';
import { foldSum } from './fold-cache.mjs';
import { git } from './base.mjs';
import { gitCommonDirOf } from './base.mjs';
import { gitReadCache } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { gitSpent } from './base.mjs';
import { gitTimed } from './base.mjs';
import { gitTreeIds } from './base.mjs';
import { goalOrderText } from './decide.mjs';
import { guardedWrite } from './engine/guard.mjs';
import { helloPicks } from './fold-cache.mjs';
import { here } from './state.mjs';
import { hours } from './base.mjs';
import { inResponderWorktree } from './responder.mjs';
import { isDetailQ } from './decide.mjs';
import { isObj } from './canvas-command.mjs';
import { isPlanFile } from './log.mjs';
import { keepFold } from './fold-cache.mjs';
import { lateValue } from './fold-cache.mjs';
import { linkChangedCache } from './check-ticket.mjs';
import { liveLogDir } from './log.mjs';
import { loadSettings } from './settings.mjs';
import { logFileFor } from './log.mjs';
import { logWriter } from './log.mjs';
import { mainLogIds } from './fold-cache.mjs';
import { mainRef } from './log.mjs';
import { mainSha } from './log.mjs';
import { mayKeepFold } from './fold-cache.mjs';
import { memo } from './graph.mjs';
import { mergeShaCache } from './repos.mjs';
import { nearlySameQuestion } from './ask.mjs';
import { notSaved } from './answers.mjs';
import { nowIso } from './base.mjs';
import { onLogFile } from './engine/guard.mjs';
import { onWholeLog } from './engine/answer.mjs';
import { out } from './base.mjs';
import { outsideDirs } from './log.mjs';
import { ownEntry } from './canvas-command.mjs';
import { ownerChannel } from './log.mjs';
import { parseLines } from './log.mjs';
import { personOk } from './dashboard/data.mjs';
import { planFeature } from './log.mjs';
import { prefetchAt } from './base.mjs';
import { previewUpHere } from './previews.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { questionHold } from './secrets.mjs';
import { quoteData } from './links.mjs';
import { readJson } from './base.mjs';
import { readPreviews } from './previews.mjs';
import { readText } from './base.mjs';
import { redactLink } from './links.mjs';
import { redactUrl } from './links.mjs';
import { responderGit } from './responder.mjs';
import { rest } from './state.mjs';
import { reviewMemo } from './reviews.mjs';
import { reviewStatus } from './review-pages.mjs';
import { runDir } from './state.mjs';
import { sameAnswer } from './questions.mjs';
import { sayRefusal } from './engine/guard.mjs';
import { seedOwnerCursor } from './sessions.mjs';
import { sessionBranch } from './log.mjs';
import { setMainLogCache } from './repos.mjs';
import { setMainRefCache } from './log.mjs';
import { setSettingsCache } from './settings.mjs';
import { sha256 } from './lens.mjs';
import { showAt } from './base.mjs';
import { sinkWarning } from './secrets.mjs';
import { sinkWords } from './secrets.mjs';
import { sourceWords } from './secrets.mjs';
import { spawnSync } from 'node:child_process';
import { supervisorOnly } from './log.mjs';
import { supervisorWayOut } from './log.mjs';
import { syncFile } from './engine/guard.mjs';
import { threadQuestion } from './threads.mjs';
import { tickets } from './graph.mjs';
import { tryLock } from './log.mjs';
import { turnUses } from './threads.mjs';
import { underGuard } from './engine/guard.mjs';
import { warn } from './base.mjs';
import { writeJsonAtomic } from './probes.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// Before judging a PR (check-pr, merge): main as origin has it now, and nothing read from the old
// one kept. A push to main from another clone since this checkout last fetched would otherwise be
// left out of the landing tree, the settings in force and the registry acts.
// Settings, the log's memos (landing, coverage), main's log and merge shas are all re-read.
// A fetch that fails refuses the run, dry runs included: judging the last-fetched main would pass
// a PR against a main that may have moved. A checkout with no origin remote has nowhere to fetch
// from, so its own main is the one in force and nothing is fetched.
// A PR in another repo (R) also needs that repo's main as its origin has it now: home's main
// holds the settings and lines that judge it, R's the tree it lands on. Either fetch failing refuses.
export function fetchMain(R = null) {
  if (!commonDir) return;
  if (git(['config', '--get', 'remote.origin.url']) !== null) {
    const b = loadSettings().main_branch;
    const f = gitRun(['fetch', '--quiet', 'origin', b]);
    if (f.status !== 0) die(`could not fetch origin ${b}: ${redactUrl(firstLine(f.err)) || `exit ${f.status}`}; refusing to judge against a stale main`);
    setMainRefCache((undefined));
    setSettingsCache((undefined));
    dropLogCache();
    setMainLogCache((undefined));
    mergeShaCache.clear();
    linkChangedCache.clear();
  }
  if (R && R.name !== 'home') fetchLinkMain(R);
}
// Another repo's main, fetched into its checkout by the same rule as home's: skipped when the
// checkout has no origin, refused when the fetch fails, so nothing is judged, read or started on a
// stale main. (repo() matches a checkout to its link by origin, so the skip is home's rule kept.)
// The refspec is named: the checkout's remote.origin.fetch is any session's to blank, and the fetch
// would then leave a moved origin/<main> in place.
// start (kit-790): a branch a session's new worktree is for, in home or another repo. Main and that
// branch are read from origin by sha, and the shas returned ({ main, branch: null when origin has
// none }): a start never takes a local ref's word for either. With no origin to read, it refuses.
export function fetchLinkMain(R, refusing = 'refusing to judge against a stale main', { start = null } = {}) {
  const rb = R.settings.main_branch;
  const no = (why) => die(`could not fetch origin ${rb} in ${R.name}: ${why}; ${refusing}`);
  if (R.git(['config', '--get', 'remote.origin.url'], R.root) === null) {
    if (start) no('it has no origin url');
    return;
  }
  // git fetches from the first of several urls, and repo() checks the last
  const urls = start && R.git(['config', '-z', '--get-all', 'remote.origin.url'], R.root)?.split('\0').filter(Boolean);
  if (start && !urls) no('git could not read its origin urls');
  if (start && urls.length > 1) no(`its origin has ${urls.length} urls (git config --get-all remote.origin.url), and only one can be the repo checked; keep one`);
  if (!start) {
    const fr = gitRun(['fetch', '--quiet', 'origin', `+refs/heads/${rb}:refs/remotes/origin/${rb}`], R.root);
    if (fr.status !== 0) no(redactUrl(firstLine(fr.err)) || `exit ${fr.status}`);
    R.resetCaches();
    return;
  }
  // in its own process group, so a hung transport goes with it at the deadline
  const toOrigin = (args) => {
    const r = spawnSync(process.execPath, ['-e', RESPONDER_GROUP_RUN, '--', '120000', 'git', ...RESPONDER_GIT, ...args], { cwd: R.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 130000 });
    if (r.status !== 0) no(r.status === 124 ? 'it did not answer in time' : redactUrl(firstLine(r.stderr).replace(/^fatal: /, '')) || `exit ${r.status}`);
    return String(r.stdout ?? '');
  };
  // by its exact name: rev-parse would fall back to a branch called refs/remotes/origin/<b>
  const tracked = (b) => { const r = responderGit(['show-ref', '--verify', '--hash', `refs/remotes/origin/${b}`], R.root); return r.status === 0 ? r.stdout.trim() : null; };
  for (let tries = 1; ; tries += 1) {
    // Read before origin is: a session here that pushes meanwhile moves its tracking ref after that,
    // so setting it from this value refuses, and origin is read again (kit-856).
    const was = { [rb]: tracked(rb), [start]: tracked(start) };
    const at = {};
    // ls-remote matches a pattern against the end of a ref's name, so only an exact name counts
    for (const [sha, ref] of toOrigin(['ls-remote', 'origin', `refs/heads/${rb}`, `refs/heads/${start}`]).split('\n').map((l) => l.split('\t'))) {
      for (const b of [rb, start]) if (/^[0-9a-f]{40,64}$/.test(sha) && ref === `refs/heads/${b}`) at[b] = sha;
    }
    if (!at[rb]) no(`origin has no ${rb}`);
    const held = [rb, start].filter((b) => at[b]);
    // Into no ref: a fetch writes through a symbolic tracking ref, moving the branch it names. The
    // tracking refs are set below, by sha, without following one.
    toOrigin(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', ...held.map((b) => `refs/heads/${b}`)]);
    for (const b of held) if (responderGit(['cat-file', '-e', `${at[b]}^{commit}`], R.root, { GIT_NO_LAZY_FETCH: '1' }).status !== 0) no(`${at[b].slice(0, 8)} did not arrive`);
    const moved = held.find((b) => {
      const set = responderGit(['update-ref', '--no-deref', `refs/remotes/origin/${b}`, at[b], was[b] ?? '0'.repeat(at[b].length)], R.root);
      if (set.status !== 0 && tracked(b) === was[b]) no(redactUrl(firstLine(set.stderr).replace(/^fatal: /, '')) || `exit ${set.status}`);
      return set.status !== 0;
    });
    if (!moved) {
      R.resetCaches();
      return { main: at[rb], branch: at[start] ?? null };
    }
    if (tries === 3) no(`origin/${moved} here kept moving while it was read`);
  }
}
// In a read-only command, full ref names resolve from one for-each-ref listing (a dashboard
// refresh asked git about each ticket branch separately: ~90 processes). Anything else, and every
// command that writes, asks git directly.
export let refCommits = null;
export function resolveCommit(ref, cwd = HOME_CWD) {
  // only an exact ref name is in the listing: main~1 or x^{} is rev-parse's to answer
  if (gitReadCache && ref.startsWith('refs/') && !/[~^@:]/.test(ref)) {
    if (!refCommits || refCommits.cache !== gitReadCache) refCommits = { cache: gitReadCache, byRepo: new Map() };
    const k = cwd ?? '';
    if (!refCommits.byRepo.has(k)) {
      const listing = git(['for-each-ref', '--format=%(refname)%00%(objecttype)%00%(objectname)%00%(*objecttype)%00%(*objectname)'], cwd);
      // a listing that failed says nothing about any ref: ask for each one instead of calling them all gone
      let map = null;
      if (listing !== null) {
        map = new Map();
        for (const line of listing.split('\n')) {
          const [name, type, sha, ptype, psha] = line.split('\0');
          if (name) map.set(name, type === 'commit' ? sha : ptype === 'commit' ? psha : undefined);
        }
      }
      refCommits.byRepo.set(k, map);
    }
    const map = refCommits.byRepo.get(k);
    if (map) {
      if (!map.has(ref)) return null;
      const sha = map.get(ref);
      if (sha !== undefined) return sha;
    }
  }
  return git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], cwd);
}

// The durable copy of a file: main's committed version or this checkout's, whichever extends the
// other (this checkout may not have pulled yet, or may be a plan branch that is ahead).
export function durableText(file) {
  const p = path.join(durableLogDir(), file);
  // Inside a fold, what foldLog learned of this file against main's tree (kit-1383): null, main has no
  // such file; an object id, the checkout copy hashed to main's blob, so main's text is this copy's own
  // (as showAt gives it plus a newline), read with no git call. The copy is hashed again as read: one
  // changed since reads main's below, as it would with no hint.
  const atMain = durableText.atMain;
  const hint = atMain?.get(file);
  if (hint === null) return readText(p);
  const bytes = () => (fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null);
  if (hint) {
    const b = bytes();
    if (b && crypto.createHash(hint.length === 64 ? 'sha256' : 'sha1').update(`blob ${b.length}\0`).update(b).digest('hex') === hint) return `${b.toString('utf8').replace(/\n$/, '')}\n`;
  }
  // In a fold, main's blob as bytes: when the checkout copy is missing or a byte prefix of it ending at a
  // whole character, main's text is the answer, and only it is decoded (a big file held twice as text
  // was most of a fold's peak when the checkout is behind main)
  const sha = projectInRepo && mainRef() ? mainSha() : null;
  const o = atMain && sha ? atCommit.get(atKey(sha, `${projectRel}/log/${file}`)) : undefined;
  if (o) {
    const b = bytes();
    const m = o.bytes;
    const mainText = () => { const t = m.toString('utf8'); return m.length && m[m.length - 1] === 10 ? t : `${t}\n`; };
    if (b === null) return mainText();
    const mlen = m.length && m[m.length - 1] === 10 ? m.length : m.length + 1;
    if (b.length <= m.length && (b.length === 0 || b[b.length - 1] < 0x80) && m.compare(b, 0, b.length, 0, b.length) === 0) return mainText();
    if (b.length === mlen && b[b.length - 1] === 10 && m.compare(b, 0, m.length, 0, m.length) === 0) return mainText();
  }
  const local = readText(p);
  const shown = sha ? showAt(sha, `${projectRel}/log/${file}`) : null;
  const main = shown === null ? null : `${shown}\n`;
  if (main === null) return local;
  if (local === null || main.startsWith(local)) return main;
  return local;
}

// The line appendLog writes for these fields, with every field it adds: the envelope (id, op, at,
// by, the owner's channel) and, on the owner's answer, the hash of the question as it stands
// (questionView). A command checking a line's size before it writes builds it here too (lineFits),
// so the check and the write never disagree.
export function logLineFor(fields, by, id, at = nowIso()) {
  const type = fields.type;
  if (type === 'question' && fields.op === 'set' && writerClass(by) === 'owner' && fields.answer !== undefined) {
    const q = logGet(fields.id);
    if (q?.type === 'question') fields = { ...fields, question_hash: questionHash(q) };
  }
  const line = { v: 1, id: fields.id ?? id, type, op: fields.op ?? 'new', at, by, ...(by === 'owner' ? { channel: fields.channel ?? ownerChannel() } : {}) };
  for (const [k, val] of Object.entries(fields)) if (!ENVELOPE.includes(k) && val !== undefined) line[k] = val;
  // which of the box's people gave it (kit-252, personHeader): the owner's lines alone, of a type
  // that has person, and here so that lineFits counts it as appendLog writes it
  const person = by === 'owner' && SCHEMA.$defs.types[type]?.properties?.person ? envPerson() : null;
  if (person) line.person = person;
  // which computer posted it (kit-74, personHeader): the owner's new lines alone (a set, such as a
  // turn's typed_at stamp, never re-marks a record), of a type that has via
  const grant = by === 'owner' && line.op === 'new' && SCHEMA.$defs.types[type]?.properties?.via ? envGrant() : null;
  if (grant) Object.assign(line, { via: `grant:${grant.id}`, via_label: grant.label, owner_act: grant.owner_act });
  return line;
}
// Whether these fields' line fits LINE_MAX, built as appendLog will, with a placeholder id of the
// real shape (u-00000000-000000000-owner) where the log would mint one.
export const lineFits = (fields, by) => Buffer.byteLength(`${JSON.stringify(logLineFor(fields, by, `${SCHEMA['x-id'].prefix[fields.type]}-00000000-000000000-${by}`))}\n`) <= LINE_MAX;
// The owner's pick of a label writes it twice on the answer line (choice, and answer as "<label> —
// <words>"), so a recommendation the card draws as a choice is asked only when that line, at its
// largest, fits LINE_MAX with room for the owner's note (PICK_NOTE_ROOM bytes) and a standing rule
// (PICK_RULE_ROOM: the dashboard's rule box builds one within it) beside it.
export const PICK_NOTE_ROOM = 1000;
export const PICK_RULE_ROOM = 600;
export const pickLineBytes = (label, cls) => Buffer.byteLength(`${JSON.stringify({
  v: 1, id: 'q-00000000-000000000-supervisor', type: 'question', op: 'set', at: '2026-01-01T00:00:00.000Z', by: 'owner', channel: 'dashboard',
  answer: `${label} — ${'x'.repeat(PICK_NOTE_ROOM)}`, choice: label, autonomy: { class: cls ?? '', rung: 3, scope: 'x'.repeat(100) },
  standing_rule: 'x'.repeat(PICK_RULE_ROOM), question_hash: '0'.repeat(16), person: { id: 'x'.repeat(64), name: 'x'.repeat(80) },
})}\n`);
// the most bytes a label may take, as JSON spells it, for pickLineBytes to fit
export const pickLabelMax = (cls) => Math.floor((LINE_MAX - pickLineBytes('', cls)) / 2);

// The owner's own words are never refused for being long (kit: long owner answers). One log line
// holds at most LINE_MAX bytes, so words that won't fit go whole into parts first: lines on the same
// record, each { words_part: { sha256, n, of, text } }, written before the line they belong to.
// That line holds the words' start, cut with "…", and words_whole { field, sha256, bytes, parts };
// the fold puts the whole words back in the field (wholeWords) once every part is there and they
// hash to sha256, so every reader (questions, questionView, the reading's --cite, search, the
// dashboard, threads) sees them whole. An older kit sets the parts aside and reads the start.
// Only the owner's lines carry them, and only on these fields: a question's answer and a goal's
// decision notes.
export const WORDS_FIELDS = { question: ['answer'], goal: ['decision.notes'] };
export const OWNER_WORDS_MAX = 200000; // bytes of one answer or note, whole
// The dashboard's own limit, in characters as a text box counts them (a JavaScript string's length):
// any text within it is within OWNER_WORDS_MAX, at most three bytes a character.
export const OWNER_WORDS_CHARS = 50000;
export const WORDS_PART_BYTES = 2400; // a part's text as the line holds it (JSON-escaped)
export const wordsGet = (fields, field) => field.split('.').reduce((o, k) => (isObj(o) ? o[k] : undefined), fields);
export const wordsSet = (fields, field, val) => {
  const [k, sub] = field.split('.');
  return sub ? { ...fields, [k]: { ...fields[k], [sub]: val } } : { ...fields, [k]: val };
};
// The owner's words as plain advice when even the whole of them can't be kept: how much to cut.
export const wordsTooLong = (bytes) => `That is too long to keep: ${bytes.toLocaleString('en-US')} bytes, and the most one answer or note holds is ${OWNER_WORDS_MAX.toLocaleString('en-US')} (about ${OWNER_WORDS_CHARS.toLocaleString('en-US')} characters). Shorten it by about ${(bytes - OWNER_WORDS_MAX).toLocaleString('en-US')} character${bytes - OWNER_WORDS_MAX === 1 ? '' : 's'}, or put the rest in a file and drop it in.`;
// The lines that keep fields with the owner's words in field whole: { line, parts }, parts written
// first. The line as given when it fits; null when even the words cut to nothing leave the line too
// long (what else is on it, a pick, a rule or files, is the caller's to name).
// The line's claim links go before anything is hashed, cut or sized (settledClaimLinks): in the words
// and in every other field on the line (said, a standing rule), so the size checked here is the size
// appendLog writes, and a line it would refuse is refused before any part is written. appendLog
// redacts each line again, and a cut can only end a link, never make one, so no part and no start
// changes there: a link across a part boundary is never written, and the joined parts hash to sha256.
export function wordsLines(fields, by, field) {
  if (lineFits(fields, by)) return { line: fields, parts: [] };
  if (writerClass(by) !== 'owner' || !(WORDS_FIELDS[fields.type] ?? []).includes(field) || typeof wordsGet(fields, field) !== 'string' || !wordsGet(fields, field)) return null;
  fields = settledClaimLinks(fields);
  if (fields === null) die(CLAIM_UNSETTLED);
  const whole = wordsGet(fields, field);
  if (lineFits(fields, by)) return { line: fields, parts: [] };
  const bytes = Buffer.byteLength(whole);
  if (bytes > OWNER_WORDS_MAX) die(wordsTooLong(bytes));
  const sum = sha256(Buffer.from(whole));
  const texts = [];
  let cur = '', curBytes = 0;
  for (const c of whole) {
    const k = encodedBytes(c);
    if (curBytes + k > WORDS_PART_BYTES && cur) { texts.push(cur); cur = ''; curBytes = 0; }
    cur += c;
    curBytes += k;
  }
  if (cur) texts.push(cur);
  const marker = { field, sha256: sum, bytes, parts: texts.length };
  // the most of the words' start the line takes beside everything else on it
  const chars = [...whole];
  const withHead = (n) => wordsSet({ ...fields, words_whole: marker }, field, `${chars.slice(0, n).join('').trimEnd()}…`);
  if (!lineFits(withHead(0), by)) return null;
  let lo = 0, hi = chars.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lineFits(withHead(m), by)) lo = m; else hi = m - 1; }
  const parts = texts.map((text, i) => ({ type: fields.type, op: 'set', id: fields.id, words_part: { sha256: sum, n: i + 1, of: texts.length, text } }));
  for (const p of parts) if (!lineFits(p, by)) die(`a part of the words would not fit a log line (${fields.id}); nothing was written`);
  // appendLog's own redaction must leave every part as cut, or the parts would not hash to sha256
  for (const p of parts) if (redactClaimLinks(p.words_part.text) !== p.words_part.text) die(`a part of the words would change as it is written (${fields.id}); nothing was written`);
  return { line: withHead(lo), parts };
}
// Claim links redacted to the rule's fixed point, in every string of fields: one pass can leave a
// link a second pass still matches (?x%23y#<token> takes two, each "%23" in the query one more), and
// each pass rescans the whole text, so the rounds are bounded as resolveQuestionThreads' are. null
// when the text still changes after CLAIM_ROUNDS passes: the caller refuses it, nothing written.
export const CLAIM_ROUNDS = 8;
export function settledClaimLinks(fields) {
  let x = fields, was = JSON.stringify(x);
  for (let i = 0; i < CLAIM_ROUNDS; i++) {
    const y = redactClaimLinks(x), now = JSON.stringify(y);
    if (now === was) return x;
    x = y;
    was = now;
  }
  return null;
}
export const CLAIM_UNSETTLED = `That has a box claim link (/auth/claim) with more encoded # signs ("%23") before its end than the kit can safely hide, so nothing was saved. Remove the link, or everything after "/auth/claim" in it, and send it again.`;
// What the owner reads when a line of theirs is over LINE_MAX by over bytes (one wordsLines can't
// keep in parts: a short field, never their answer or decision notes): what to cut, and that nothing
// was saved. A byte is a plain letter; others take more.
export const ownerTooLong = (over) => `That is too long to keep in one entry, so nothing was saved. Shorten it by about ${over.toLocaleString('en-US')} characters (fewer if it has accented letters, emoji, quotation marks or line breaks, which take more room), or put the detail in a file and drop it in.`;
// The fold's side (fold): every owner's part, by record, writer and sum; and the whole words a line's
// words_whole names, or null while a part is missing or they don't hash to it.
export function wordsPartsOf(lines) {
  const parts = new Map();
  for (const l of lines) {
    if (l.op !== 'set' || !isObj(l.words_part) || writerClass(l.by) !== 'owner') continue;
    const p = l.words_part;
    const k = `${l.id}\0${l.by}\0${p.sha256}`;
    if (!parts.has(k)) parts.set(k, new Map());
    if (!parts.get(k).has(p.n)) parts.get(k).set(p.n, p);
  }
  return parts;
}
export function wordsWhole(l, parts) {
  const w = l.words_whole;
  if (!isObj(w) || writerClass(l.by) !== 'owner' || !(WORDS_FIELDS[l.type] ?? []).includes(w.field)) return null;
  const got = parts.get(`${l.id}\0${l.by}\0${w.sha256}`);
  if (!got || !Number.isSafeInteger(w.parts) || w.parts < 1) return null;
  let text = '';
  for (let n = 1; n <= w.parts; n++) { const p = got.get(n); if (!p || p.of !== w.parts || typeof p.text !== 'string') return null; text += p.text; }
  return Buffer.byteLength(text) === w.bytes && sha256(Buffer.from(text)) === w.sha256 ? text : null;
}

// A box's claim and invite links carry their token after the fragment (/auth/claim#<token>): one
// pasted into a turn, an answer or a pane answer would sit in the log, in threads.jsonl and in a
// pane for anyone on the box to reuse. The token goes, the link's shape stays (/auth/claim#…). The
// rule covers these forms the gateway would still route with the token intact: a query before the
// fragment, %23 for #, the whole link percent-encoded, a backslash or %5C for a slash, and up to
// four '.' or %2e segments between auth and claim (kit-1532). The query is capped at 2,048
// characters and the dot segments at four, so a long run of claim paths is read in near-linear
// time (test/org-access.invites.test.mjs times it). An x/.. pair, a fifth dot segment or a longer
// query is not covered: only the token's holder writes one. It is cloud/gateway.mjs's CLAIM_LINK byte for
// byte (test/org-access.invites.test.mjs compares them). A redacted link doesn't match, so it is
// idempotent. Strings anywhere in an object or array, keys kept.
export function redactClaimLinks(v, depth = 0) {
  const CLAIM_LINK = /((?:[\\/]|%2F|%5C)auth(?:[\\/]|%2F|%5C)(?:(?:\.|%2E)(?:[\\/]|%2F|%5C)){0,4}claim(?:\?[^\s#"'<>`]{0,2048})?(?:#|%23))(?!…)[^\s"'<>`)\]}…]+/gi;
  if (typeof v === 'string') return v.replace(CLAIM_LINK, '$1…');
  if (!v || typeof v !== 'object' || depth >= 8) return v;
  if (Array.isArray(v)) return v.map((x) => redactClaimLinks(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactClaimLinks(x, depth + 1)]));
}

// Whether the role this process claims agrees with who it writes as (kit-1819): the role never wins
// over the folder. DEVTEAM_ROLE=supervisor where the writer is a ticket, a plan or a thread's session
// (a ticket's or plan's variable set, or any of their branches checked out, as a plain cd into the
// worktree leaves the supervisor's shell) disagrees; the supervisor's own writer agrees. Every other role agrees too, with no git read.
// Told by the variables and the branch's kind, as logWriter reads them, but never through it: logWriter
// dies on a name it can't write as (session/x, plan/owner), and a look at a pane (paneWaitingIn) must not.
export function writerAgrees() {
  if (process.env.DEVTEAM_ROLE !== 'supervisor') return true;
  return inResponderWorktree() || !(process.env.DEVTEAM_TICKET || process.env.DEVTEAM_FEATURE || sessionBranch().kind);
}
// The refusal for a writer that disagrees with its role. appendLog asks it before every line; a command
// that does work before its first line (a gate's run, a park's closed previews) asks it before that work
// too, so what would be refused at the end is refused at the start (kit-1851). Nothing where they agree.
export function refuseDisagreeingWriter() {
  if (!writerAgrees()) die(`nothing is written: DEVTEAM_ROLE is supervisor, but this ${process.env.DEVTEAM_TICKET || process.env.DEVTEAM_FEATURE ? 'session' : 'checkout'} writes as ${logWriter()}, and the role never decides who a line is from${supervisorWayOut()}`);
}
// Append one object. Under the file's lock: catch a live file up with the durable copy if that is
// ahead, drop a half-written last line, stamp a time after the file's last line (ids unique, lines
// ordered even if the clock steps back), validate exactly what will be read back, write one line.
// unless (round 20): read with the file as it is under the lock, before the line is written; what it returns, when
// anything, is returned as { held } and nothing is written (a Send already taken: thread new|say --client)
export function appendLog(fields, by = logWriter(), { unless = null } = {}) {
  // kit-1819: before anything is touched (the owner cursor, the file, a pane after it), a supervisor's
  // role that would write as a ticket, a plan or a thread's session writes nothing, whatever by says
  refuseDisagreeingWriter();
  // kit-1417: an outside writer is a file, never a session. Its lines come from the outside path alone, which
  // runs as the supervisor and names the writer in by; a session (its ticket, or its branch) of such a name writes nothing
  const b = process.env.DEVTEAM_TICKET ? null : sessionBranch();
  const me = b ? (b.kind === 'ticket' ? b.name : '') : process.env.DEVTEAM_TICKET;
  if (OUTSIDE_WRITER.test(me) || (writerClass(by) === 'outside' && logWriter() !== 'supervisor')) die(`log line refused: an outside writer's lines belong in outside/${OUTSIDE_WRITER.test(me) ? me : by}.jsonl, and only the supervisor's outside commands write there, never a session of its own`);
  fields = redactClaimLinks(fields);
  const type = fields.type;
  // tests only: whether this write came while a read phase's caches were still on (readsAtOneSha)
  if (process.env.DEVTEAM_TEST_READ_CACHE_TRACE) process.stderr.write(`log write ${type}: read cache ${gitReadCache || reviewMemo ? 'on' : 'off'}\n`);
  // the supervisor's first line on a machine with no owner cursor would move the no-cursor floor past
  // what the owner wrote before it: pin the floor first (seedOwnerCursor)
  if (by === 'supervisor') seedOwnerCursor();
  if (!TYPES.includes(type)) die(`unknown log type ${type}`);
  if (type === 'act' && fields.class === 'drain') die(DRAIN_RETIRED);
  const f = planFeature(by);
  if (f && fields.op === 'set' && ['feature', 'ticket'].includes(type)) {
    const cur = logGet(fields.id);
    if (cur && (type === 'feature' ? cur.id : cur.feature) !== f) die(`${by} may only change the feature "${f}" and its tickets`);
  }
  const file = logFileFor(by, type);
  const prefix = SCHEMA['x-id'].prefix[type];
  const build = (at) => {
    // a deadline counted from the line's own time (a planner's question: ask)
    if (typeof fields.deadline === 'function') return build0(at, { ...fields, deadline: fields.deadline(at) });
    return build0(at, fields);
  };
  const build0 = (at, fields) => {
    // the owner's answer binds to the question as it stands (logLineFor adds its hash)
    const line = logLineFor(fields, by, `${prefix}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${by}`, at);
    const text = `${JSON.stringify(line)}\n`;
    const parsed = JSON.parse(text);
    const errs = checkLine(parsed, file);
    if (errs.length) die(`log line refused: ${errs.join('; ')}`);
    // the owner reads this one on the dashboard: what to shorten and by how much, in their terms
    if (Buffer.byteLength(text) > LINE_MAX) die(writerClass(by) === 'owner' ? ownerTooLong(Buffer.byteLength(text) - LINE_MAX) : `log line is over ${LINE_MAX} bytes; put detail in a file and reference its path`);
    return { parsed, text };
  };
  build(nowIso());
  const planner = isPlanFile(file);
  const dir = planner ? durableLogDir() : liveLogDir();
  const target = path.join(dir, file);
  // the file's own folder, which holds its lock too: an outside writer's is outside/ under the log's
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let result;
  let held = null;
  // log-engine@1: the project's guard, then this file's own lock, which keeps out a kit before the guard. What
  // refuses the line in here is thrown, and said once both are let go. No write rewrites the file: one killed in
  // the middle would leave less than was there.
  const save = () => {
    let cur = readText(target) ?? '';
    const made = !fs.existsSync(target);
    if (!planner) {
      const durable = durableText(file);
      if (durable && durable.length > cur.length && durable.startsWith(cur)) {
        guardedWrite(() => appendSynced(target, durable.slice(cur.length)));
        cur = durable;
      }
    }
    if (cur && !cur.endsWith('\n')) {
      cur = cur.slice(0, cur.lastIndexOf('\n') + 1);
      guardedWrite(() => fs.truncateSync(target, fs.readFileSync(target).lastIndexOf(10) + 1));
    }
    if (unless) { held = unless(cur) ?? null; if (held) return; }
    let lastAt = '';
    try {
      const tail = cur.trimEnd().split('\n').pop();
      lastAt = tail ? JSON.parse(tail).at ?? '' : '';
    } catch {
      lastAt = '';
    }
    let t = Date.now();
    if (lastAt && Date.parse(lastAt) >= t) t = Date.parse(lastAt) + 1;
    result = build(new Date(t).toISOString());
    // a new file is made, and its folder synced, before its line: once the line is synced nothing is left to fail
    if (made) guardedWrite(() => { fs.closeSync(fs.openSync(target, 'a')); syncFile(path.dirname(target)); });
    guardedWrite(() => appendSynced(target, result.text), 1);
  };
  try {
    underGuard(() => onLogFile(target, save));
  } catch (e) { sayRefusal(e); }
  dropLogCache();
  if (held) return { held };
  return result.parsed;
}

// The id appendLog would give this writer's next line of a type, for a line that others saved in the same hold name.
// Asked under the guard: no line in the file is dated after its last, so no id there has a later time.
export function mintId(type, by) {
  const last = (readText(path.join(isPlanFile(logFileFor(by, type)) ? durableLogDir() : liveLogDir(), logFileFor(by, type))) ?? '').trimEnd().split('\n').pop();
  let after = 0;
  try { after = Date.parse(JSON.parse(last).at) + 1 || 0; } catch {}
  const at = new Date(Math.max(Date.now(), after)).toISOString();
  return `${SCHEMA['x-id'].prefix[type]}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${by}`;
}
// The live file and the durable copy of one log file as one text: whichever extends the other, else
// the durable one with the live lines it lacks.
export function mergeLogText(live, durable) {
  if (live === null) return durable ?? '';
  if (durable === null || live.startsWith(durable)) return live;
  if (durable.startsWith(live)) return durable;
  const have = new Set(durable.split('\n'));
  return durable + live.split('\n').filter((l) => l && !have.has(l)).map((l) => `${l}\n`).join('');
}

export function logFileText(file) {
  return mergeLogText(isPlanFile(file) ? null : readText(path.join(liveLogDir(), file)), durableText(file));
}

export let logCache = null;
export function setLogCache(v) { return (logCache = v); }
// Every fold this process holds goes: readLog's and threadLog's (a write, a fetch, a wait for a picture)
export function dropLogCache() { logCache = threadLogCache = null; }
export function readLog() {
  if (logCache) return logCache;
  // folds, not calls: wait's trace counts them (kit-594)
  readLog.reads = (readLog.reads ?? 0) + 1;
  // Tests only (kit-600): with DEVTEAM_TEST_FOLD_TRACE set to a file, each fold readLog or threadLog
  // makes appends {"cmd","pid","fold"} (readLog's its "nice" too), so a test can see which process
  // folded (wait folds in none) and at what priority
  if (process.env.DEVTEAM_TEST_FOLD_TRACE) try { fs.appendFileSync(process.env.DEVTEAM_TEST_FOLD_TRACE, `${JSON.stringify({ cmd: command ?? null, pid: process.pid, fold: 'read', nice: os.getPriority() })}\n`); } catch {}
  return (logCache = foldLog());
}
// What a thread command reads (show, reply, say, working, list --waiting): threads, turns, questions
// and messages (handoffs, marks and the replies that close them), and nothing else. Every log file is
// read and merged as readLog reads it (or its parse kept, below), but a line the kit wrote of another
// type is skipped before it is parsed, so these objects fold exactly as in readLog's: the fold builds each from its own id's
// lines alone, and only a goal's lines read another type's. A command that needs another type still
// calls readLog. The full fold when one is made already, which holds these too.
export const THREAD_TYPES = ['thread', 'turn', 'question', 'message'];
export let threadLogCache = null;
export const threadLog = () => {
  if (logCache) return logCache;
  if (threadLogCache) return threadLogCache;
  // the fold trace, as readLog writes it (kit-600)
  if (process.env.DEVTEAM_TEST_FOLD_TRACE) try { fs.appendFileSync(process.env.DEVTEAM_TEST_FOLD_TRACE, `${JSON.stringify({ cmd: command ?? null, pid: process.pid, fold: 'thread' })}\n`); } catch {}
  return (threadLogCache = foldLog(threadSkips));
};
// A line threadLog leaves unparsed: one that starts as appendLog writes every line ({"v":1,"id":…,
// "type":…), of another type, with an id none of THREAD_TYPES could share (theirs start t-, u-, q-, m-;
// a ticket or feature id may too, and so is kept), and with no "id" or "type" key after those (JSON
// keeps a repeated key's last value) nor a \u escape (which could spell either). Anything else is parsed.
export const THREAD_SKIP = /^\{"v":1,"id":"([^"\\]*)","type":"([a-z]+)",/;
export function threadSkips(raw) {
  const m = THREAD_SKIP.exec(raw);
  if (!m || THREAD_TYPES.includes(m[2]) || /^[tuqm]-/.test(m[1])) return false;
  const rest = raw.slice(m[0].length);
  return !rest.includes('"id"') && !rest.includes('"type"') && !raw.includes('\\u');
}
// threadLog's parse of each log file, kept across processes in run/cache/thread-lines.json, so a
// thread command parses only what was written since (a reply appends a line or two to one file). An
// entry stands while its file's checkout copy (size and mtime) and main's blob of it are as they
// were, and its live copy is either as it was too (nothing read) or starts with exactly the bytes
// parsed before (their hash): logs are append-only (appendLog only appends, catches a file up with a
// copy that extends it, or cuts a half-written line, which shortens it), so then only the lines after
// them are parsed. That holds only where the live file was the whole text (logFileText's merge gave
// it unchanged); any other change, an edit anywhere in what was parsed among them, reads the file
// again. The store is keyed by this kit's code and schema, which decide what a parse keeps, and one
// whose entries aren't the shape this writes is no store. A cache of parsing, never a record:
// deleting it costs one slow read. Written whole (a temp file renamed, removed if the write fails)
// when a file was read in full, or when the lines appended since it was written pass LINES_REWRITE
// (parsing a few new lines again costs less than writing the store); never by the box operator,
// which only reads. The file is the machine user's, like run/log itself: anything running as that
// user could write lines into either.
export const threadLinesFile = () => path.join(runDir, 'cache', 'thread-lines.json');
export const LINES_REWRITE = 256 * 1024;
export let threadLinesKit = null;
// The kit's code, for a key that changes with it: every .mjs file under dir (the scripts folder: the
// single file, or the package's launcher, cli.mjs and lib/), in order of its path from dir, each as
// its path then its bytes. Dot folders and node_modules are not the kit's code; a folder or file that
// can't be read is left out
export function kitCodeBytes(dir) {
  const out = [];
  const walk = (rel) => {
    let es = [];
    try { es = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return; }
    for (const e of es.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile() && e.name.endsWith('.mjs')) { let b; try { b = fs.readFileSync(path.join(dir, r)); } catch { continue; } out.push(Buffer.from(`${r}\0`), b, Buffer.from('\0')); }
    }
  };
  walk('');
  return Buffer.concat(out);
}
export const threadLinesKitKey = () => (threadLinesKit ??= sha256(Buffer.concat([kitCodeBytes(here), Buffer.from(JSON.stringify(SCHEMA))])));
// A kept entry as threadParsed writes one for file f: its keys, its parse (each line a log line of
// f's, each error and set-aside a string) and, where it may grow, the size, hash and newline count
export const keptEntry = (e, f) => isObj(e) && typeof e.d === 'string' && typeof e.l === 'string'
  && Array.isArray(e.lines) && e.lines.every((l) => isObj(l) && ['id', 'type', 'op', 'at', 'by'].every((k) => typeof l[k] === 'string') && l.__file === f && Number.isSafeInteger(l.__line))
  && Array.isArray(e.errors) && e.errors.every((x) => typeof x === 'string') && Array.isArray(e.unknown) && e.unknown.every((x) => typeof x === 'string')
  && (e.size === undefined || (Number.isSafeInteger(e.size) && Number.isSafeInteger(e.nl) && typeof e.hash === 'string'));
// Each file's parse for threadLog (skip), from the store where it stands, else read; null when main's
// blobs can't be listed (then nothing is kept).
export function threadParsed(names, skip) {
  const atMain = projectInRepo && !!mainRef();
  const blobs = atMain ? gitTreeIds(mainSha(), [`${projectRel}/log`]) : new Map();
  if (!blobs) return null;
  // every key before any read: a line written between them is read again next time, never missed
  const st = (p) => { try { const x = fs.statSync(p); return `${x.size}:${x.mtimeMs}`; } catch { return '-'; } };
  const keys = new Map([...names].map((f) => [f, { d: `${st(path.join(durableLogDir(), f))}|${blobs.get(`${projectRel}/log/${f}`)?.oid ?? '-'}`, l: isPlanFile(f) ? '-' : st(path.join(liveLogDir(), f)) }]));
  let kept = {};
  try { const j = readJson(threadLinesFile()); if (j?.v === 1 && j.kit === threadLinesKitKey() && isObj(j.files) && Object.entries(j.files).every(([f, e]) => keptEntry(e, f))) kept = j.files; } catch {}
  const liveBytes = (f) => { const p = path.join(liveLogDir(), f); return fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null; };
  const newlines = (t) => t.split('\n').length - 1;
  const files = {};
  let changed = Object.keys(kept).some((f) => !names.has(f));
  let appended = 0;
  let whole = true; // every file read had main's text, where main has it
  const read = [];
  for (const f of names) {
    const k = keys.get(f);
    const e = Object.hasOwn(kept, f) && kept[f].d === k.d ? kept[f] : null;
    if (e && e.l === k.l) { files[f] = e; continue; }
    if (e?.size !== undefined && k.l !== '-') {
      const b = liveBytes(f);
      if (b && b.length >= e.size && b[b.length - 1] === 10 && sha256(b.subarray(0, e.size)) === e.hash) {
        const tail = b.subarray(e.size).toString('utf8');
        const r = parseLines(tail, f, { validate: false, skip, firstLine: e.nl + 1 });
        files[f] = { d: k.d, l: k.l, size: b.length, hash: sha256(b), nl: e.nl + newlines(tail), lines: [...e.lines, ...r.lines], errors: [...e.errors, ...r.errors], unknown: [...e.unknown, ...r.unknown] };
        appended += b.length - e.size;
        continue;
      }
    }
    read.push(f);
  }
  // main's copy of every file read in one git call, not one each
  if (atMain && read.length) prefetchAt(mainSha(), read.map((f) => `${projectRel}/log/${f}`));
  for (const f of read) {
    const b = isPlanFile(f) ? null : liveBytes(f);
    const live = b === null ? null : b.toString('utf8');
    const text = mergeLogText(live, durableText(f));
    const r = parseLines(text, f, { validate: false, skip });
    // main's text of a file it lists is remembered only once git gave it: without it, what was parsed is the
    // checkout's and the live copy's alone, and a kept parse of it would hide main's lines until the file changed
    const p = `${projectRel}/log/${f}`;
    if (blobs.get(p)?.type === 'blob' && !atCommit.get(atKey(mainSha(), p))) whole = false;
    // the live file was the whole text (it holds the checkout's copy), whole lines: what is appended to it is all that's new
    const grows = live !== null && text === live && (live === '' || live.endsWith('\n'));
    files[f] = { ...keys.get(f), ...(grows ? { size: b.length, hash: sha256(b), nl: newlines(live) } : {}), lines: r.lines, errors: r.errors, unknown: r.unknown };
    changed = true;
  }
  if (whole && (changed || appended > LINES_REWRITE) && process.env.DEVTEAM_ROLE !== 'operator') {
    try { writeJsonAtomic(threadLinesFile(), { v: 1, kit: threadLinesKitKey(), files }); } catch { try { fs.rmSync(`${threadLinesFile()}.${process.pid}.tmp`, { force: true }); } catch {} }
  }
  return files;
}
// planner-asks-1: on read, a planner's question names only what can be its own feature's work: no
// ticket the log knows as another feature's (whenever either line was written: a line's own time is
// its writer's word), no blocks entry that isn't a ticket, and a goal the log has. A ticket or goal
// drafted on the planner's branch, not yet in this log, is ask's to judge (askWriter), not the reader's.
export function plannerQuestionScope(q, objects) {
  const f = planFeature(q.created_by);
  for (const l of asList(q.links).filter(isObj)) {
    const ref = String(l.ref ?? '').replace(/^refs\/heads\//, '');
    const t = ref.startsWith('ticket/') ? objects.get(ref.slice('ticket/'.length)) : null;
    if (t?.type === 'ticket' && t.feature !== f) return `a link at ${ref}, a ticket of ${t.feature}`;
  }
  for (const id of [q.ticket, ...asList(q.blocks)].filter((x) => x !== undefined && x !== null)) {
    const t = objects.get(id);
    if (t?.type === 'ticket' && t.feature !== f) return `${id} is a ticket of ${t.feature}`;
    if ((t && t.type !== 'ticket') || /[:]|^chore-|^p-/.test(String(id))) return `${id} is no ticket`;
  }
  if (q.goal !== undefined && q.goal !== null && objects.get(q.goal)?.type !== 'goal') return `${q.goal} is no goal in the log`;
  return null;
}
export function plannerQuestionsOutside(lines, objects, ignored) {
  for (const [id, o] of objects) {
    if (o.type !== 'question' || writerClass(o.created_by) !== 'planner') continue;
    const why = plannerQuestionScope(o, objects);
    if (!why) continue;
    objects.delete(id);
    ignored.push({ line: lines.find((l) => l.op === 'new' && l.id === id), why: `a planner asks only about its own feature: ${why}`, refused: true });
  }
}
export function foldLog(skip = null) {
  const names = new Set();
  for (const d of [liveLogDir(), durableLogDir()]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.jsonl')) names.add(f);
  const lines = [];
  const errors = [];
  const unknown = [];
  // each file's first and last line's at: a writer appends in time order, so when it began and last
  // moved (log-unsynced reads these, not every line)
  const tails = new Map();
  // the state an earlier command folded, with only the lines appended since folded onto it (fold-cache.mjs); else why not
  const again = skip ? null : continueFold(names);
  if (again?.log) return again.log;
  const kept = skip ? threadParsed(names, skip) : null;
  // Main's copy of a file is read only where the checkout's differs (kit-1383): each checkout copy hashed
  // here as git stores a blob, against main's blob id (one cat-file --batch-check, kept for the process by
  // sha: a later fold at the same main asks git nothing for it), what durableText is told (atMain: the id of
  // a copy that is main's blob, null for a file main lacks), and the blobs of the rest in one git call, each
  // let go once its file is parsed. No ids: every blob, as before. Git calls: one --batch-check on the first fold
  // at a main and none on a later one (main's one --batch, or none), and one --batch for the copies that differ.
  const sha = !kept && projectInRepo && mainRef() ? mainSha() : null;
  const rel = (f) => `${projectRel}/log/${f}`;
  const atMain = new Map();
  let read = [];
  let ids = null;
  const local = new Map();
  // what the store needs of each file, when this fold may be kept: its text's length and hash, and what it gave
  const sums = again && mayKeepFold(again) ? new Map() : null;
  const info = new Map();
  let whole = true;
  // tests only (DEVTEAM_TEST_FOLD_BLOBS, below): the read blobs' ids, the prefetch's git calls, files parsed
  const trace = process.env.DEVTEAM_TEST_FOLD_BLOBS ? { oids: [], calls: 0, late: 0, parsed: [] } : null;
  if (sha) {
    const file = (f) => { const p = path.join(durableLogDir(), f); return fs.existsSync(p) && fs.statSync(p).isFile() ? p : null; };
    const asked = [...names].filter((f) => !/[\n\r]/.test(f));
    // the checkout copies' blob ids, taken before main's are asked: a copy that changes after this is
    // caught when durableText reads it, which hashes it again
    const chunk = Buffer.allocUnsafe(1 << 16);
    for (const f of asked) { const p = file(f); if (p) try { local.set(f, foldBlobId(p, sha.length, chunk)); } catch {} }
    const known = mainLogIds(sha, names);
    if (known) {
      ids = known;
      for (const f of asked) {
        const e = known.get(rel(f));
        if (!e || e.type !== 'blob') atMain.set(f, null);
        else if (local.get(f) === e.oid) atMain.set(f, e.oid);
      }
    }
    read = [...names].filter((f) => !atMain.has(f)).sort();
    const calls = gitSpent.calls;
    prefetchAt(sha, read.map(rel), HOME_CWD, ids);
    if (trace) Object.assign(trace, { calls: gitSpent.calls - calls, oids: read.map((f) => atCommit.get(atKey(sha, rel(f)))?.oid).filter(Boolean) });
  }
  durableText.atMain = atMain;
  try {
    for (const f of [...names].sort()) {
      const text = kept ? null : logFileText(f);
      const r = kept ? kept[f] : parseLines(text, f, { validate: false, skip });
      if (sums) sums.set(f, foldSum(text));
      if (sha) { const k = atKey(sha, rel(f)); const o = atCommit.get(k); if (!o && read.includes(f)) whole = false; atCommit.delete(k); if (o) blobsById.delete(`${gitCommonDirOf()}\0${o.oid}`); }
      if (sha && trace) { trace.parsed.push(f); trace.late += trace.parsed.filter((x) => read.includes(x) && atCommit.has(atKey(sha, rel(x)))).length; }
      if (r.lines.length) tails.set(f, { first: r.lines[0].at, last: r.lines.at(-1).at });
      if (sums) info.set(f, { errors: r.errors, unknown: r.unknown, tail: tails.get(f) ?? null });
      // one at a time: a list spread into a call is its arguments, and a long file has more than Node takes
      for (const l of r.lines) lines.push(l);
      for (const e of r.errors) errors.push(e);
      for (const u of r.unknown) unknown.push(u);
    }
  } finally { durableText.atMain = null; }
  // Tests only (kit-1383): with DEVTEAM_TEST_FOLD_BLOBS set to a file, each fold that reads main appends
  // {"pid","read","calls","late","held"}: the files whose main blob it asked git for, the git calls that took, how
  // many times a read blob was still held after its file was parsed, and how many log blobs it holds after the loop
  if (sha && trace) try { fs.appendFileSync(process.env.DEVTEAM_TEST_FOLD_BLOBS, `${JSON.stringify({ pid: process.pid, read, calls: trace.calls, late: trace.late, held: [...atCommit.keys()].filter((k) => k.startsWith(atKey(sha, rel('')))).length + trace.oids.filter((id) => blobsById.has(`${gitCommonDirOf()}\0${id}`)).length })}\n`); } catch {}
  const folded = fold(lines);
  const { objects, ignored, holdLines, span } = folded;
  if (sums) {
    const ownId = (f) => { const p = path.join(durableLogDir(), f); try { return local.get(f) ?? foldBlobId(p, sha?.length ?? 40); } catch { return '-'; } };
    keepFold({ ...again, ids, folded, sums, info, lines, whole, ownId });
  }
  // a thread fold (skip) leaves out the tickets and goals a planner's question is judged against
  if (!skip) plannerQuestionsOutside(lines, objects, ignored);
  // each type's objects in the fold's order, so a lookup by type doesn't scan every object
  const byType = byTypeOf(objects);
  const log = { lines, objects, errors, ignored, unknown, byType, tails, span, holdLines };
  lateValue(log, 'helloLines', () => helloPicks(lines));
  return log;
}
// The log's lines that hold mark (text as appendLog writes it, `"type":"problem"`), parsed, with no fold
// and no other line parsed, for a command that asks one thing of a long log (kit-1385). Every file a fold
// reads: main's lines (one git grep), the checkout's and the live file's, each once, main's first (where the
// checkout's copy and main's part ways, both; a fold takes the checkout's). null when git can't answer for
// main: the caller then reads the whole log.
export function logLinesWith(mark) {
  const dirs = [durableLogDir(), liveLogDir()].filter((d) => fs.existsSync(d));
  const texts = new Map(dirs.flatMap((d) => fs.readdirSync(d)).filter((f) => f.endsWith('.jsonl')).map((f) => [f, new Set()]));
  const add = (f, lines) => { for (const l of lines) if (l.includes(mark)) texts.get(f)?.add(l); };
  if (projectInRepo && mainRef()) {
    const r = gitTimed(() => spawnSync('git', ['grep', '-z', '-a', '-F', '--no-color', '--no-line-number', '--no-column', '--no-heading', '--no-break', '--full-name', '-e', mark, mainSha(), '--', `:(top)${projectRel}/log`], { cwd: HOME_CWD, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
    if (r.status !== 0 && r.status !== 1) return null;
    for (const l of r.stdout.split('\n').filter(Boolean)) { const i = l.indexOf('\0'); add(l.slice(0, i).split(`:${projectRel}/log/`)[1], [l.slice(i + 1)]); }
  }
  for (const d of dirs) for (const f of texts.keys()) {
    if (d === liveLogDir() && isPlanFile(f)) continue; // a plan's lines are its branch's, never a live file's
    const p = path.join(d, f);
    const b = fs.existsSync(p) ? fs.readFileSync(p) : null;
    if (b?.includes(mark)) add(f, b.toString('utf8').split('\n'));
  }
  return [...texts].flatMap(([f, ls]) => parseLines([...ls].join('\n'), f, { validate: false }).lines);
}
// What readLog folds, as one string: main's sha (the durable log is read at it, so a merge or a fetch
// that moves main changes it with no file in the checkout changed) and each log file's name, size and
// mtime under run/log and project/log. Equal means a fold would read the same lines.
export function logKey() {
  setMainRefCache((undefined));
  const parts = [`main ${mainSha() ?? '-'}`];
  for (const [tag, d] of [['run', liveLogDir()], ['project', durableLogDir()]]) {
    let names = [];
    try { names = fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).sort(); } catch {}
    for (const f of names) { try { const st = fs.statSync(path.join(d, f)); parts.push(`${tag}/${f} ${st.size} ${st.mtimeMs}`); } catch {} }
  }
  return parts.join('\n');
}
export const logObjects = (type) => (readLog().byType.get(type) ?? []).filter((o) => !(type === 'goal' && o.kind === 'upkeep'));
// The built-in Upkeep goal (planning.md §7), or null while it has no line yet (then it runs).
export const upkeepGoal = () => (readLog().byType.get('goal') ?? []).find((o) => o.kind === 'upkeep') ?? null;
// Every outside observation (outside@1), for the readers that ask for them: no fold does. The files are
// those of both outside folders and of main's, each read as foldLog reads a file (logFileText, then
// integrity), so a line in two copies counts once. Returns { observations, objects, errors, files }:
// the observations by when they happened (observed_at), the same by id, shaped as the fold shapes a record
// (created_at, created_by, updates), each with the latest sightings and last_seen_at set on it; and, as
// '<file>:<line>: <why>', each line no reader takes, a second line with one id (left out), a set on a
// record that isn't there, and an imported.id its system already has (both lines stay: dropping one would
// hide it). Each file's parse is kept in run/cache/outside-lines.json while its live copy, its checkout
// copy (size and mtime) and main's blob of it are as they were and the kit's code is the same: a cache of
// parsing, as threadParsed's, never a record. Not written by the box operator or a check (NO_STAMP). When git
// can't list main's files, or can't give one's text, what the two folders hold is read and nothing is kept, here
// or in the store: the next read asks again. A process reading twice with nothing changed gets the same answer.
export function outsideLog() {
  outsideLog.calls = (outsideLog.calls ?? 0) + 1;
  const sha = projectInRepo && mainRef() ? mainSha() : null;
  const blobs = sha ? gitTreeIds(sha, [`${projectRel}/log/outside`]) : new Map();
  const onMain = new Map([...(blobs ?? [])].filter(([p, e]) => e.type === 'blob' && p.endsWith('.jsonl')).map(([p, e]) => [p.slice(`${projectRel}/log/`.length), e.oid]));
  const files = [...new Set([...outsideDirs().flat(), ...onMain.keys()])].sort();
  // every key before any read: a line written between them is read again next time, never missed
  const st = (d, f) => { const x = fs.statSync(path.join(d, f), { throwIfNoEntry: false }); return x ? `${x.size}:${x.mtimeMs}` : '-'; };
  const keys = new Map(files.map((f) => [f, { d: `${st(durableLogDir(), f)}|${onMain.get(f) ?? '-'}`, l: st(liveLogDir(), f) }]));
  const key = JSON.stringify([...keys]);
  if (blobs && outsideLog.last?.key === key) return outsideLog.last.log;
  const store = path.join(runDir, 'cache', 'outside-lines.json');
  let kept = {};
  if (blobs && files.length) try { const j = readJson(store); if (j?.v === 1 && j.kit === threadLinesKitKey() && isObj(j.files)) kept = j.files; } catch {}
  const parsed = {};
  let changed = false;
  let whole = !!blobs; // every copy main has was read
  for (const f of files) {
    const k = keys.get(f), e = Object.hasOwn(kept, f) ? kept[f] : null;
    if (e && e.d === k.d && e.l === k.l && keptEntry(e, f)) { parsed[f] = e; continue; }
    outsideLog.parsed = (outsideLog.parsed ?? 0) + 1;
    const r = parseLines(logFileText(f), f, { validate: false });
    // main's text is remembered only once git's batch gave it, and what is remembered is what was just parsed
    if (onMain.has(f) && !atCommit.get(atKey(sha, `${projectRel}/log/${f}`))) whole = false;
    parsed[f] = { ...k, lines: r.lines, errors: r.errors, unknown: r.unknown };
    changed = true;
  }
  if (changed && whole && !NO_STAMP && process.env.DEVTEAM_ROLE !== 'operator') {
    try { writeJsonAtomic(store, { v: 1, kit: threadLinesKitKey(), files: parsed }); } catch { try { fs.rmSync(`${store}.${process.pid}.tmp`, { force: true }); } catch {} }
  }
  const errors = files.flatMap((f) => parsed[f].errors);
  const order = (...ks) => (a, b) => { for (const k of ks) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1; return 0; };
  const lines = files.flatMap((f) => parsed[f].lines).sort(order('at', '__file', '__line'));
  const at = (l) => `${l.__file}:${l.__line}`;
  const objects = new Map(), rows = new Map();
  for (const l of lines) {
    if (l.op !== 'new') continue;
    if (objects.has(l.id)) { errors.push(`${at(l)}: a second line with the id ${l.id}`); continue; }
    const { v, op, __file, __line, at: created_at, by: created_by, ...body } = l;
    objects.set(l.id, { ...body, created_at, created_by, updates: [] });
    if (!l.imported) continue;
    const row = JSON.stringify([l.imported.system, l.imported.id]);
    if (rows.has(row)) errors.push(`${at(l)}: ${l.imported.system}'s row ${JSON.stringify(l.imported.id)} is already imported, at ${rows.get(row)}`);
    else rows.set(row, at(l));
  }
  // after every new line: a set comes from another writer's file, whose clock may be behind
  for (const l of lines) {
    if (l.op !== 'set') continue;
    const o = objects.get(l.id);
    if (!o) { errors.push(`${at(l)}: a set on ${l.id}, which is no outside observation here`); continue; }
    const set = Object.fromEntries(['sightings', 'last_seen_at'].filter((k) => l[k] !== undefined).map((k) => [k, l[k]]));
    Object.assign(o, set);
    o.updates.push({ at: l.at, by: l.by, ...set });
  }
  const log = { observations: [...objects.values()].sort(order('observed_at', 'created_at', 'id')), objects, errors, files };
  outsideLog.last = whole ? { key, log } : null;
  return log;
}
// An outside observation's id (o-…-<outside writer>) the fold doesn't have is looked up among the outside
// lines: to show it or cite it, as data. It is an observation of provenance outside, so it answers, approves
// and grants nothing. No other id reads them.
export const logGet = (id) => readLog().objects.get(id) ?? (OUTSIDE_WRITER.test(/^o-\d{8}-\d{9}-(.+)$/.exec(id)?.[1] ?? '') ? outsideLog().objects.get(id) ?? null : null);
export const byTime = (a, b) => a.created_at.localeCompare(b.created_at);
// A message is handled when a reply cites it (--re), or when the supervisor routed it to the owner
// as a question that cites it (ask --re): then it waits on the owner, which the question shows.
// A handoff is closed only by the supervisor's re (kit-109, ruling a-20261123-051656528): a session's
// hand-written line naming its own handoff closes nothing. From the log, or from a fold's objects
// (openHandoffs), by one rule.
export const handledMessages = (objects = null) => {
  const xs = objects ? [...objects.values()].filter((o) => o.type === 'message' || o.type === 'question') : [...logObjects('message'), ...logObjects('question')];
  const handoffs = new Set(xs.filter((m) => m.type === 'message' && m.kind === 'handoff').map((m) => m.id));
  return new Set(xs.filter((x) => x.re && (!handoffs.has(x.re) || x.created_by === 'supervisor')).map((x) => x.re));
};

// What the owner saw: the question with every field it was asked with (later lines may only add
// the supervisor's status, reason and rating, and the owner's own fields). The rating (stake,
// urgency, settles, settles_if) orders the Inbox and is no part of what the owner decides, so the
// supervisor may rate again without reopening an answered question. The owner's answer records this
// hash, and an answer whose question no longer hashes the same answers nothing: the question was
// rewritten after the owner answered it (its line edited, or a backdated duplicate taking its
// place), so it is open again, and the owner answers what it says now.
export const QUESTION_RATING = ['stake', 'urgency', 'settles', 'settles_if'];
// A rating as the views and the order count it: 1, 2 or 3, else not rated. The log is checked in
// full only on write and in log-check, so a line written by hand could carry any number here, and
// the order multiplies what it reads: a stake of 99 would take the top of the Inbox.
export const ratingOf = (x) => ([1, 2, 3].includes(x) ? x : null);
// Every rating the question has carried: as asked, then each later rate. The fold keeps only the
// latest, and a rate can lower a question, so the card's ⋯ menu shows the trail.
export function ratingHistory(q) {
  const asked = Object.fromEntries(QUESTION_RATING.slice(0, 3).map((k) => [k, q.__asked && k in q.__asked ? q.__asked[k] : q[k]]));
  const entry = (at, by, r) => ({ at, by, ...(ratingOf(r.stake) ? { stake: r.stake } : {}), ...(ratingOf(r.urgency) ? { urgency: r.urgency } : {}), ...(Array.isArray(r.settles) ? { settles: r.settles.length } : {}) });
  const has = (e) => e.stake || e.urgency || e.settles !== undefined;
  return [{ ...entry(q.created_at, q.created_by, asked), asked: true }, ...q.updates.map((u) => entry(u.at, u.by, u))].filter(has);
}
// about_turn, seen, owner_said_turn and owner_said_at are written only when a question is asked and
// nobody may set them after (x-authority), so they're left out too: an older kit, which drops them
// as unknown, then hashes the question as this one does, and the owner's answer stands there (and
// stuck_items, the kit's own record of what its stuck-work question covers, for the same reason). The
// owner's pick and the supervisor's reading of words (and its void) come after the answer. detail
// (ask --detail) is the same: written only when asked, set by nobody after, so a rollback to a kit
// that drops it keeps an answered detail question answered (PR #961 H2).
export const QUESTION_LATER = ['detail', 'status', 'reason', ...QUESTION_RATING, 'answer', 'said', 'turn', 'autonomy', 'standing_rule', 'secrets_posted', 'result', 'declined', 'question_hash', 'files', 'about_turn', 'seen', 'owner_said_turn', 'owner_said_at', 'said_at', 'answer_seen', 'choice', 'reading', 'reading_void', 'reading_withdrawn', 'words_whole', 'words_part', 'corrected', 'stuck_items', 'rebind', 'rebind_void', 'not_answer'];
export const questionDigest = (q) => crypto.createHash('sha256').update(canonical(Object.fromEntries(Object.entries(q).filter(([k]) => !k.startsWith('__') && !['updates', 'created_at', 'created_by', 'channel', ...QUESTION_LATER].includes(k))))).digest('hex');
export const questionHash = (q) => questionDigest(q).slice(0, 16);
// planner-asks-1 (fix 17, final I): every hash this change keeps of a question's words (the answering
// chip's, --answering; the owner's turn's snapshot, planner_open; the supervisor's kit's first sight)
// is 128 bits, so a planner, who writes its question's context, can't search out a second wording
// with the same hash (about 2^64 tries, not 2^32). Main's question_hash on an answer stays 64 bits.
export const answeringHash = (q) => questionDigest(q).slice(0, 32);
// Whether a kept hash is still q's words: a 128-bit one, or a 64-bit one kept by the kit before fix 17
// (a first sight, or a snapshot on an owner's turn, written before the upgrade; the kit writes none now)
export const hashHolds = (h, q) => typeof h === 'string' && (h.length === 32 ? h === answeringHash(q) : h.length === 16 && h === questionHash(q));

// A one-way-door question: asked --kind one-way-door, or asked in the owner-only class one-way-door
// whatever its kind (ask now records those as kind one-way-door; older lines may not). Only the
// question is classified here: what it approves is still the owner's own answer on the fold
// (questionView's status "answered", bound to the question's hash), never a default or a line the
// supervisor wrote, and the class is hashed, so setting it after the answer reopens the question.
export const isDoorQuestion = (v) => v?.kind === 'one-way-door' || v?.class === 'one-way-door';
// A door answer approves the plan built on the recommendation only as recommended: an owner who
// chose otherwise said no to that plan (their pick of a marked alternative approves the plan built on
// it instead: doorPick). A door asked with no recommendation is the owner's open choice.
export const doorAgreed = (v) => !v.recommendation || v.matched === true;
// What a door's answer can approve a plan for: its one ticket, else any plan serving its goal, else none.
export const doorCovers = (v) => v.ticket || v.goal || null;
// The owner's own pick of another listed choice on a door, one the question marked "approves": true
// when it was asked: the label, or null. Only the owner's own pick counts: their choice on the card
// or answer --choice (a keyed choice, cli or dashboard, with no words beside it that could take it
// back), never an answer the supervisor recorded from chat or a turn, nor words it read. Picking a
// marked choice is the owner's yes to that choice, not a no to the plan; it approves the plan built
// on it once the plan and its approving review name it (DOOR_PICK_LINE).
export const doorPick = (v) => {
  if (v?.status !== 'answered' || doorAgreed(v)) return null;
  if (v.in_words !== false || typeof v.choice !== 'string' || String(v.words ?? '').trim()) return null;
  if (v.answered_by !== 'owner' || ['chat', 'thread'].includes(v.channel)) return null;
  const c = (v.choices ?? []).find((x) => isObj(x) && String(x.label ?? '').trim().toLowerCase() === v.choice.trim().toLowerCase());
  return c?.approves === true && !DECLINING_LABEL.test(String(c.label)) ? c.label : null;
};
// Only the owner's latest word on a door counts: a pick is undone once the same door was asked again
// (the same ticket and goal, nearly the same question, as ask's re-ask check reads it), while that
// re-ask is open, and once it is answered, whatever the answer; the re-ask is then the one to cite.
export const doorPickUndone = (v, all) => all.some((q) => q.id !== v.id && isDoorQuestion(q) && (q.ticket ?? null) === (v.ticket ?? null) && (q.goal ?? null) === (v.goal ?? null) && nearlySameQuestion(q.question, v.question) && String(q.asked_at ?? '') > String(v.asked_at ?? '') && (q.status === 'open' || q.status === 'answered'));
// The line a plan, and the plan review that approves it, carry for a pick: exactly
// "- One-way door <qid>: <choice>", the choice as labelled (case aside).
export const DOOR_PICK_LINE = /^-[ \t]*One-way door[ \t]+(q-\S+?):[ \t]*(.+?)[ \t]*$/gm;
export const doorPickNamed = (text, qid, pick) => [...String(text ?? '').matchAll(DOOR_PICK_LINE)].some((m) => m[1] === qid && m[2].trim().toLowerCase() === pick.trim().toLowerCase());
// A choice that declines reads as one: never marked "approves".
// A word list is never complete, so the plan reviewer checks too (quality.md §3); this catches the plain ones.
export const DECLINING_LABEL = /^\s*(no|nope|nah|not( now| yet)?|none|neither|don['’]?t|do not|do nothing|never|hold( off)?|wait|later|maybe( later)?|skip|decline|reject|cancel|stop|abort|revert|undo|pause|park( it)?|postpone|defer|delay|status quo|(keep|leave|stay)\b.*\b(as (it|they|things) (is|are|was|were|stand)|as is|unchanged|the same)|leave it)\b/i;

// The labels an answer to a question may pick, as the dashboard draws them: the choices, else the
// options, and the recommendation when no label is it.
export function questionLabels(q) {
  const norm = (x) => String(x ?? '').trim().toLowerCase();
  const drawn = (q.choices ?? []).length ? q.choices.map((c) => c?.label) : q.options ?? [];
  const named = drawn.filter((l) => typeof l === 'string');
  return q.recommendation && !named.some((l) => norm(l) === norm(q.recommendation)) ? [q.recommendation, ...named] : named;
}

// What ask and a refused approve-plan say about the owner's earlier door answers. Words only: none of
// this decides what approve-plan accepts (cmdAct does). An answer is named as one to cite only when
// approve-plan would accept it for that ticket or goal, and whether it covers the plan is left to the reader.
// Does text name a question by its id, as a whole token, with or without the writer.
export const namesDoor = (text, qid) => {
  const id = /^q-\d{8}-\d{9}/.exec(qid)?.[0] ?? qid;
  return String(text ?? '').includes(id) && new RegExp(`(^|[^\\w-])${escapeRe(id)}(?!\\d)`).test(text);
};
// Would approve-plan take door v's answer for this ticket (else, with no ticket, for any ticket serving
// the goal): doorFits its scope, doorApproves its answer.
export const doorFits = (v, { ticket, goal }) => (v.ticket ? v.ticket === ticket : !!v.goal && (ticket ? features().get(tickets().get(ticket)?.feature)?.goals ?? [] : [goal]).includes(v.goal));
export const doorApproves = (v, all) => v.status === 'answered' && (doorAgreed(v) || (!!doorPick(v) && !doorPickUndone(v, all)));
// The answered doors a text names by id, for one ticket or goal. cites, newest first: those approve-plan
// would accept; with none, the agreed doors that name one given no such answer (or ask nearly the same)
// and were answered after it: one step, never through a third door, and never a door asked --follows,
// which is a different decision. A door asked again since (nearly the same question, or naming it with
// --new-because), still open or answered another way, is never one to cite. other, with nothing to cite:
// that open re-ask, else the newest word on a named door; of: the named door it is about. no: the named
// doors answered another way. yes, with nothing named: the agreed doors of the ticket or goal, whatever
// their first word ("Stop it for good" may be the go-ahead, "No, keep them" a no): the reader is told to
// read each, and none is called a yes.
export function doorState(text, scope, all = questions()) {
  const doors = all.filter(isDoorQuestion);
  const after = (a, b, k = 'asked_at') => String(a[k] ?? '') > String(b[k] ?? '');
  const newest = (xs) => [...xs].sort((a, b) => (after(a, b) ? -1 : 1));
  const names = (a, b) => a.id !== b.id && !a.follows && [a.question, a.context, a.new_because].some((x) => namesDoor(x, b.id));
  const alike = (a, b) => a.id !== b.id && nearlySameQuestion(a.question, b.question);
  const another = (v) => v.status === 'answered' && !doorApproves(v, all);
  const undone = (v) => {
    const again = newest(doors.filter((q) => doorFits(q, scope) && ['open', 'answered'].includes(q.status) && after(q, v) && (alike(q, v) || (q.new_because && names(q, v)))))[0];
    return again && (again.status === 'open' || another(again)) ? again : null;
  };
  const yes = newest(doors.filter((v) => v.recommendation && doorFits(v, scope) && doorApproves(v, all)));
  const named = doors.filter((v) => v.status === 'answered' && namesDoor(text, v.id));
  const linked = yes.filter((m) => named.some((n) => !yes.includes(n) && after(m, n, 'answered_at') && (names(m, n) || alike(m, n))));
  const direct = yes.filter((v) => named.includes(v));
  const standing = (xs) => xs.filter((v) => !undone(v));
  const cites = standing(direct).length ? standing(direct) : standing(linked);
  const again = [...named, ...linked].map(undone).filter(Boolean);
  const no = named.filter(another);
  const other = cites.length ? null : again.find((q) => q.status === 'open') ?? newest([...again, ...no.filter((v) => doorFits(v, scope))])[0] ?? null;
  return { named, cites, no, other, of: named.find((v) => other && undone(v) === other) ?? named[0], yes: named.length ? [] : standing(yes) };
}
// How to cite it: the act, and each line its plan and review must carry.
export function doorCiteWords(v, ticket) {
  const t = ticket ? tickets().get(ticket) : null;
  const pick = doorAgreed(v) ? null : doorPick(v);
  return `act --class approve-plan --refs ${ticket ?? '<ticket>'} --approved ${v.id}${pick ? `, with "- One-way door ${v.id}: ${pick}" in the plan and its review` : ''}${v.ticket ? '' : `, with "- Goal-level door: ${v.id} covers this plan" in the plan review`}${t && !(t.one_way_doors ?? []).length ? ` (${ticket} lists no one-way door yet: add it to its one_way_doors first)` : ''}`;
}
// The owner's answer as quoted in a message: one cut short says so, and where the whole is.
export const answerSaid = (v) => { const a = String(v.answer ?? ''), c = capBytes300(a); return c === a ? quoteData(a) : `${quoteData(c)}… (cut; questions --id ${v.id})`; };
export const doorSaid = (v) => `${v.id}: ${quoteData(capBytes300(v.question))} ${answerSaid(v)}`;
export const doorCites = (cites, ticket) => cites.slice(0, 3).map((v) => `The owner answered ${doorSaid(v)}. If that covers this, cite it: ${doorCiteWords(v, ticket)}`).join('. ');
// The goal's agreed doors, when nothing names one: which of them allows the plan is the supervisor's to say.
// DOOR_LIST_MAX of them in full, those first named first (ask's doors like the question), then the newest;
// the rest by id, so no answer is left out of what is printed.
export const DOOR_LIST_MAX = 8;
export const doorListed = (yes, first = []) => [...first.map((id) => yes.find((v) => v.id === id)).filter(Boolean), ...yes.filter((v) => !first.includes(v.id))];
export const doorList = (yes, ticket, first = []) => {
  const all = doorListed(yes, first), shown = all.slice(0, DOOR_LIST_MAX), more = all.slice(DOOR_LIST_MAX);
  return `the owner answered these one-way doors of the same work; read each answer, and cite one only if it allows this plan (act --class approve-plan --refs ${ticket ?? '<ticket>'} --approved <id>, with "- Goal-level door: <id> covers this plan" in the plan review when it was asked for the goal):\n${shown.map((v) => `  - ${doorSaid(v)}${doorAgreed(v) ? '' : `, with "- One-way door ${v.id}: ${doorPick(v)}" in the plan and its review`}`).join('\n')}${more.length ? `\n  - and ${more.length} more, each one's question and answer in questions --id <id>: ${more.map((v) => v.id).join(', ')}` : ''}`;
};
// What the owner's answer to a door says: the label they picked (older lines have no choice key: the
// label the answer is, or opens with) and the words they typed beside it.
export function doorAnswerParts(v) {
  const answer = String(v.answer ?? '');
  const norm = (x) => String(x ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const label = questionLabels(v).filter((l) => norm(answer) === norm(l) || answer.startsWith(`${l} — `)).sort((a, b) => b.length - a.length)[0] ?? null;
  return { label, words: (label === null ? answer : norm(answer) === norm(label) ? '' : answer.slice(label.length + 3)).trim() };
}
// Whether any sentence of the owner's asks something, says they don't follow, or asks for something to be
// explained or checked: they are answered first, whatever else the words say.
export const DOOR_ASKS = /^((wait|hm+|ok(ay)?|but|so|and|also|sorry)\b[\s,]*)*((why|what|how|when|where|who|which)(['’]s|['’]re)?\s+(come|much|many|long|do|does|did|is|are|was|were|would|should|can|could|will|has|have|about|if|happens)\b|(is|are|can|could|will|would|should|does|did)(n['’]t)?\s+(you|we|i|they|he|she|it|this|that|there|the|my|our)\b|(do|have|has)(n['’]t)?\s+(you|we|i|they|he|she)\b)[^.!]*$/i;
export const DOOR_LOST = /\b(i|we) (don['’]?t|do not|didn['’]?t|can['’]?t) (\w+ )?(understand|follow|get (it|this|what))\b/i;
export const DOOR_EXPLAIN = /^((please|can you|could you|just|ok(ay)?|and|first)\b[\s,]*)*(explain\b|clarify\b|help me understand\b|tell me (more|what|why|how|if|whether)\b|walk me through\b|remind me\b|(double[- ]?check|check|confirm) ((that|this|it)( first| again)?[.!]*$|(if|whether|with)\b)|look into\b|find out\b)|\bso (that )?i can understand\b|\bask (me|this|it)\b.*\bagain\b|\bask\b.*\bto (confirm|check)\b/i;
export const doorAsksBack = (words) => /\?(?=[\s)"'”’\]]|$)/.test(words) || words.split(/(?<=[.!;…])\s+|\r?\n+/).some((x) => [DOOR_ASKS, DOOR_LOST, DOOR_EXPLAIN].some((re) => re.test(x.trim())));
// A plain refusal: the no alone, or a few words that each open as one ("don't worry about …" does not).
export const doorPlainNo = ({ label, words }) => (words ? words.split(/(?<=[.!;…])\s+|\r?\n+/).every((x) => DECLINING_LABEL.test(x) && !/^\s*don['’]?t (worry|know|think|mind|care)\b/i.test(x) && x.trim().split(/\s+/).length <= 8) : !label || DECLINING_LABEL.test(label));
// A word for bash, pasted as printed: bare when it is plain, else $'…' with \ and ' escaped and every
// control character (a line break, a CR, a tab, ESC) as \xNN, so the pasted line holds none of them.
export const shWord = (x) => (/^[\w@%+=:,./-]+$/.test(String(x)) ? String(x) : `$'${String(x).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\x00-\x1f\x7f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`)}'`);
// What the supervisor writes themselves in a printed ask; ask refuses one left as printed.
export const DOOR_FILL = '<write your recommendation, from the words the owner used>';
export const DOOR_REWORD = '<reword this question, in 300 characters at most: ';
export const doorUnfilled = (...xs) => xs.some((x) => [DOOR_FILL, DOOR_REWORD].some((m) => String(x ?? '').includes(m)));
// The same door asked once more, ready to paste, with the question's context and links and the owner's
// words whole. The recommendation is the label they picked, when it is another way to go ahead; else the
// supervisor writes it: the kit never says for the owner what their words come to. A question ask would
// refuse today is left to be reworded. Words over a field's limit go whole in the context; over the log line's, the rest goes first.
export function doorAskAgain(v) {
  const { label, words } = doorAnswerParts(v);
  const norm = (x) => String(x ?? '').trim().toLowerCase();
  const own = label && norm(label) !== norm(v.recommendation) && !DECLINING_LABEL.test(label) ? label : null;
  const reword = v.question.length > 300 || KIT_ID.test(v.question) || KIT_WORDS.test(v.question) || [...tickets().keys()].some((t) => new RegExp(`(?<![\\w-])${escapeRe(t)}(?![\\w-])`, 'i').test(v.question));
  const cut = (x, n) => (x.length > n ? `${x.slice(0, n - 1)}…` : x);
  const drawn = (v.choices ?? []).length ? v.choices.filter(isObj) : questionLabels(v).map((l) => (l.length > 120 ? { label: cut(l, 120), detail: cut(l, 600) } : { label: l }));
  const links = (v.links ?? []).filter((l) => l.preview === undefined || readPreviews().some((p) => p.name === l.preview)).map(({ sha256: _s, blob: _b, at: _a, ...l }) => l);
  const given = ({ old = true, details = true, list = true, whole = true }) => {
    const said = whole ? words : cut(words, 600);
    const detail = said && `In your words: "${said}"`;
    const fits = own && detail.length <= 600;
    const choices = drawn.map(({ approves: _, ...c }) => {
      const x = details ? c : { label: c.label };
      return norm(c.label) !== norm(own) ? { ...x, approves: false } : !detail ? x : { ...x, detail: fits ? detail : `In your words: "${cut(words, details ? 500 : 80)}" (more above)` };
    });
    return {
      ticket: v.ticket, goal: v.goal, question: reword ? `${DOOR_REWORD}${v.question}>` : v.question,
      context: [old && v.context, said && !(fits && list) && `Your earlier answer${label ? `, "${label}"` : ''}, in your words: "${said}"`, reword && `Asked before as ${v.id}.`].filter(Boolean).join('\n\n'),
      links: links.length ? links : null, new_because: 'you answered another way than I recommended, and a plan needs your yes to what it builds',
      recommendation: own ?? DOOR_FILL, choices: list && choices.length > 1 ? choices : null,
    };
  };
  const tries = [{}, { details: false }, { old: false }, { old: false, details: false }, { old: false, list: false }, { old: false, list: false, whole: false }].map(given);
  const g = tries.find((x) => Buffer.byteLength(JSON.stringify(x)) < LINE_MAX - 500) ?? tries.at(-1);
  return { own, reword, short: ['', "the choices' details", 'the earlier context', "the earlier context and the choices' details", 'the earlier context and the choices', `the earlier context, the choices and the end of their words, whole in questions --id ${v.id},`][tries.indexOf(g)], line: `ask --kind one-way-door ${Object.entries(g).filter(([, x]) => x).map(([k, x]) => `--${k.replace('_', '-')} ${shWord(typeof x === 'string' ? x : JSON.stringify(x))}`).join(' ')}` };
}
// The way on from a door the owner answered another way: it approves no plan as it stands.
export function doorAnotherWay(v) {
  const p = doorAnswerParts(v);
  if (doorAsksBack(p.words)) return `they asked you something: answer them in the thread of ${v.id} first; if you have answered them, ask with --new-because`;
  if (doorPlainNo(p)) return 'the no stands: re-plan without the door, or drop the ticket';
  const a = doorAskAgain(v);
  const write = [a.reword && `the question, which ask would refuse today (reword it, ${v.question.length} characters now and 300 at most, with no kit ids or words)`, !a.own && 'the recommendation, which only you can write from their words'].filter(Boolean);
  return `${a.own ? 'if their pick declines this' : 'if their words are a no'}, it stands: re-plan without the door, or drop the ticket. Otherwise ask once more${a.own ? ', with their pick as the recommendation' : ''}, pasting this as one line${write.length ? ` after filling in ${write.join(' and ')}: ask refuses the <…> as printed` : ''}${a.short ? ` (${a.short} left out to fit one log line)` : ''}:\n  ${a.line}\n`;
}
// The owner's newest word on a door with no answer to cite: open, or given another way.
export const doorOtherWords = (v) => (v.status === 'open' ? `${v.id} asks this one-way door again and is still open: wait for the owner's answer` : `The owner answered ${v.id} ${quoteData(capBytes300(v.question))} another way (${answerSaid(v)}): ${doorAnotherWay(v)}`);
// What an approve-plan refusal adds for ticket t: the answers to cite, else the owner's newest word on
// the doors the ticket names (or answered for it), else the goal's agreed doors.
export function doorNextWords(t, text) {
  const own = questions().filter((q) => isDoorQuestion(q) && q.ticket === t.id && q.status === 'answered').map((q) => q.id);
  const k = doorState([text, ...own].join('\n'), { ticket: t.id });
  return k.cites.length ? `. ${doorCites(k.cites, t.id)}` : k.other ? `. ${doorOtherWords(k.other)}` : k.yes.length ? `. Also, ${doorList(k.yes, t.id)}` : '';
}

// Folded questions in the shape the inbox uses.
export const laterSet = (q, k) => writerClass(q.created_by) !== 'planner' || (q.updates ?? []).some((u) => u[k] !== undefined);
// fix 19: an answer recorded with --rebind that the owner took back (answer --unrebind: rebind_void) doesn't count
export const rebindTaken = (q, u) => typeof u.rebind === 'string' && (q.updates ?? []).slice((q.updates ?? []).indexOf(u) + 1).some((x) => x.rebind_void === u.turn && writerClass(x.by) === 'owner');
// (round 20: and one the owner's own later answer to the question replaced: the turn is no longer its answer)
export const rebindSuperseded = (q, u) => typeof u.rebind === 'string' && (q.updates ?? []).slice((q.updates ?? []).indexOf(u) + 1).some((x) => x.answer !== undefined && writerClass(x.by) === 'owner');
export const ownerAnswerOf = (q) => q.updates.filter((u) => u.answer !== undefined && writerClass(u.by) === 'owner' && !rebindTaken(q, u)).pop();
export function questionView(q) {
  const hash = questionHash(q);
  const last = ownerAnswerOf(q);
  // An answer from before answers carried the hash (no question_hash) still counts, unless a
  // second line for the question exists: then nothing shows which one the owner saw.
  const rewritten = !!last && (last.question_hash ? last.question_hash !== hash : !!q.__duplicate);
  const ans = rewritten ? null : last;
  const st = q.updates.filter((u) => u.status !== undefined).pop();
  let status = 'open';
  let answer = null;
  let answeredBy = null;
  let answeredAt = null;
  if (ans) [status, answer, answeredBy, answeredAt] = ['answered', ans.answer, 'owner', ans.at];
  else if (st?.status === 'defaulted') [status, answer, answeredBy, answeredAt] = ['defaulted', q.default, 'supervisor (default)', st.at];
  else if (st?.status === 'withdrawn') [status, answeredAt] = ['withdrawn', st.at];
  const norm = (x) => String(x ?? '').trim().toLowerCase();
  const labels = questionLabels(q);
  const inLabels = (x) => labels.find((l) => norm(l) === norm(x)) ?? null;
  // An answer line with a choice key says what the owner picked (null: words alone); a line
  // without one (older, or the terminal, chat or a turn) is read by its leading label.
  const keyed = !!ans && Object.hasOwn(ans, 'choice');
  const choice = keyed ? ans.choice : null;
  const words = !keyed ? null : choice === null ? ans.answer : ans.answer.startsWith(`${choice} — `) ? ans.answer.slice(choice.length + 3) : '';
  // Words alone count as a choice only through the supervisor's reading, which is checked here
  // rather than trusted: of this answer, in the question's class, of a label in the set, resting on
  // the owner's own words, and not voided by the owner or withdrawn by the supervisor. Only the
  // question's own lines are read (this runs inside the fold), so a void takes effect from its time on.
  const collapse = (x) => String(x).replace(/\s+/g, ' ').trim();
  const wordChar = (c) => !!c && /[\p{L}\p{N}]/u.test(c);
  const wholeWords = (cite, text) => {
    const c = collapse(cite);
    const t = collapse(text);
    if (!c || [...c].length > 600) return false;
    for (let i = t.indexOf(c); i >= 0; i = t.indexOf(c, i + 1)) if (!wordChar(t.slice(0, i).match(/.$/su)?.[0]) && !wordChar(t.slice(i + c.length).match(/^./su)?.[0])) return true;
    return false;
  };
  const cancelled = (act) => q.updates.some((u) => (writerClass(u.by) === 'owner' && u.reading_void === act) || (writerClass(u.by) === 'supervisor' && u.reading_withdrawn === act));
  const counts = (r) => isObj(r) && ['choice', 'cite', 'class', 'of', 'act'].every((k) => typeof r[k] === 'string') && r.of === ans.at && !!inLabels(r.choice) && wholeWords(r.cite, ans.answer) && r.class === (q.class ?? q.kind) && !cancelled(r.act);
  const reading = keyed && choice === null ? q.updates.filter((u) => writerClass(u.by) === 'supervisor').map((u) => u.reading).find(counts) ?? null : null;
  // The answer's label as the label-reading checks take it: the pick, else a reading that counts.
  const label = keyed ? choice ?? (reading ? inLabels(reading.choice) : null) : answer === null ? null : String(answer).split(' — ')[0];
  // An answer agrees with the recommendation when it is that choice, with or without a note after
  // " — " (the dashboard sends "<label> — <note>"); a line with a choice key, when its label is.
  // Words alone never match until read, even when they say the recommendation.
  const agrees = (l) => !!q.recommendation && l !== null && norm(l) === norm(q.recommendation);
  let matched = !ans ? null : keyed ? agrees(label) : !!q.recommendation && [norm(ans.answer), norm(ans.answer.split(' — ')[0])].includes(norm(q.recommendation));
  // A review's recommendation is its proposals: it agrees only when the owner kept every one of
  // them, decided every row, and the result still verifies. Only the owner's lines count here.
  let review = null;
  if (q.kind === 'review' && q.review) {
    const own = q.updates.filter((u) => writerClass(u.by) === 'owner');
    const result = own.filter((u) => u.result !== undefined).pop()?.result ?? null;
    const declined = own.some((u) => u.declined === true);
    const resultStatus = reviewStatus(q, ans ? result : null, ans ? declined : false);
    review = { review: q.review, result: ans ? result : null, declined: ans ? declined : false, allow_partial: !!q.review.allow_partial, result_status: resultStatus };
    if (ans) matched = !review.declined && resultStatus === 'verified' && (result?.proposed ?? 0) > 0 && result.kept === result.proposed && result.undecided === 0;
  }
  // the owner's own agreement, for trust: a reading is the supervisor's, never the owner's
  const agreedByOwner = !ans ? null : keyed ? agrees(choice) : matched;
  return {
    id: q.id, kind: q.kind, class: q.class ?? null, scope: q.scope ?? null, ticket: q.ticket ?? null, re: q.re ?? null, sensor: q.sensor ?? null, thread: q.thread ?? null, asked_at: q.created_at,
    // planner-asks-1: a planner's own clarification names it (the card's Talk to the planner); the supervisor's names no one
    // fix 17: a planner's question carries the 128-bit hash of its words, which the dashboard's answering chip sends
    ...(writerClass(q.created_by) === 'planner' ? { asked_by: q.created_by, answering_hash: answeringHash(q) } : {}),
    question: q.question, context: q.context ?? '', options: q.options ?? [], choices: q.choices ?? [], links: q.links ?? [], goal: q.goal ?? null, change: isObj(q.change) && Array.isArray(q.change.order) ? null : q.change ?? null, ...(isObj(q.change) && Array.isArray(q.change.order) ? { order: q.change.order } : {}), met: q.met ?? null, rule_scope: q.rule_scope ?? null, recommendation: q.recommendation ?? '', confidence: q.confidence ?? null,
    default: q.default ?? null, deadline: q.deadline ? (writerClass(q.created_by) === 'planner' && (status === 'open' || plannerSeen().q[q.id]) ? plannerDeadline(q.id) : q.deadline) : null, blocks: q.blocks ?? [], stake: ratingOf(q.stake), urgency: ratingOf(q.urgency), settles: Array.isArray(q.settles) ? q.settles.filter((x) => typeof x === 'string') : [], settles_if: typeof q.settles_if === 'string' ? q.settles_if : null, settles_label: [...(q.choices ?? []).map((c) => c?.label), ...(q.options ?? [])].find((l) => sameAnswer(l, q.settles_if)) ?? null, rating_history: ratingHistory(q), approves: q.approves ?? [], evidence: q.evidence ?? [], note: q.note ?? null, new_because: q.new_because ?? null, ...(q.follows ? { follows: q.follows } : {}), no_default: q.no_default ?? null, why_asked: q.why_asked ?? null,
    secrets: (q.secrets ?? []).map((x) => ({ ...x, to: sinkWords(x.sink), sink_type: SINK_RE.exec(x.sink ?? '')?.[1] ?? null, warning: sinkWarning(x.sink), ...(x.from !== undefined ? { from_words: sourceWords(x), from_repo: SOURCE_RE.exec(x.from)?.[1] ?? null } : {}) })), secrets_posted: q.updates.filter((u) => u.secrets_posted !== undefined && writerClass(u.by) === 'owner').pop()?.secrets_posted ?? [],
    ...((q.secrets ?? []).some((x) => x.from !== undefined) ? { from_grant: (() => { const done = q.updates.filter((u) => u.secrets_posted !== undefined && writerClass(u.by) === 'owner').pop()?.secrets_posted ?? []; const open = (q.secrets ?? []).filter((x) => !done.some((p) => p.name === x.name)); return open.some((x) => x.from !== undefined) ? copyGrant(q.id, open) : undefined; })() } : {}),
    status, answer, answered_by: answeredBy, answered_at: answeredAt, matched, hash, rewritten,
    // which of the box's people answered (kit-252): only a well-formed one (personOk), else nobody named
    answered_person: ans && personOk(ans.person) ? { id: ans.person.id, name: ans.person.name } : null,
    labels, choice, words, in_words: keyed ? choice === null : null, label, reading, read_by: reading ? 'supervisor' : null, agreed_by_owner: agreedByOwner,
    // planner-asks-1: on a planner's question, an autonomy direction or standing rule counts only as an
    // answer set it, never as the asking line carried it (integrity refuses that line; this is the reader's own guard)
    autonomy: ans && laterSet(q, 'autonomy') ? (q.autonomy ?? null) : null, standing_rule: ans && laterSet(q, 'standing_rule') ? (q.standing_rule ?? null) : null, channel: ans?.channel ?? null, files: ans && Array.isArray(ans.files) ? ans.files.filter(isObj).map((f) => ({ name: String(f.name ?? ''), path: String(f.path ?? ''), bytes: Number.isInteger(f.bytes) ? f.bytes : 0 })) : [], said: ans?.said ?? null, turn: ans?.turn ?? null, said_at: ans?.said_at ?? null, answer_seen: ans?.answer_seen ?? null,
    about_turn: q.about_turn ?? null, seen: q.seen ?? null, owner_said: q.owner_said ?? null, owner_said_turn: q.owner_said_turn ?? null, owner_said_at: q.owner_said_at ?? null,
    // ask --acks: the finding the owner's own Yes sets aside (only where asked, so older views read the
    // same), or the findings, as a list, where the question names several (acksList)
    ...(isObj(q.acks) ? { acks: q.acks } : acksList(q.acks).length ? { acks: acksList(q.acks) } : {}),
    // ask --detail: never a wait (questionWaitsOn); only where asked, so older views read the same
    ...(isDetailQ(q) ? { detail: true } : {}),
    review: review?.review ?? null, result: review?.result ?? null, declined: review ? review.declined : null, allow_partial: review ? review.allow_partial : null, result_status: review?.result_status ?? null,
  };
}
// An owner-action card's fixed answers (kit-1085 gives it no recommendation), each with what the
// owner's pick of it means to what waits on the card: Done passes, Can't right now defers. Both
// spellings of the second are the kit's own: the dashboard writes the curly apostrophe, ask
// --choices the straight one (browserHandover). A pick is compared with these labels exactly.
export const OWNER_ACTION_CHOICES = Object.freeze([
  Object.freeze({ labels: Object.freeze(['Done']), outcome: 'pass' }),
  Object.freeze({ labels: Object.freeze(['Can’t right now', "Can't right now"]), outcome: 'defer' }),
]);
// The owner's pick on a question, as what waits on it reads it: 'pass', 'defer', 'no', or null when
// there is none to read. v is questionView's. Only the owner's own pick on the card or in their own
// terminal (a choice with no words in its place, never one recorded from chat or a thread) counts,
// or the supervisor's reading of their words that questionView still counts (a corrected one it
// drops). A question with a recommendation reads 'pass' for the pick that is it, as questionLabels
// spells a label (case and edge spaces aside), and 'no' for any other; an owner-action reads the
// outcome of the entry one of whose labels is the pick exactly. Anything else is null: open,
// defaulted, withdrawn, words alone or unread, an unkeyed older line, a label no entry has, or a
// question with neither. Nothing is read from the words: no pattern, no prefix. A detail question
// is null too: its answer has its own reader (detailOutcome), and the owner's later answer to it
// replaces the first in place (detailReanswer, a correction the view's choice doesn't show).
export function ownerPick(v) {
  if (!v || v.status !== 'answered' || v.answered_by !== 'owner') return null;
  if (v.detail) return null;
  const own = v.in_words === false && typeof v.choice === 'string' && !['chat', 'thread'].includes(v.channel);
  const read = v.in_words === true && v.read_by === 'supervisor' && typeof v.label === 'string';
  const label = own ? v.choice : read ? v.label : null;
  if (label === null) return null;
  if (v.kind === 'owner-action') return OWNER_ACTION_CHOICES.find((c) => c.labels.includes(label))?.outcome ?? null;
  const norm = (x) => String(x).trim().toLowerCase();
  return v.recommendation ? (norm(label) === norm(v.recommendation) ? 'pass' : 'no') : null;
}
// The inbox's view: each question with its goal's hold (never inside questionView, which the fold uses).
// A link item that names a registry link shows its kind's locator: a url link's url, a repo link's remote.
// An artifact link says where it opens now (an open question's only: each costs reads). Always on
// a copy, never the folded question's own link: its hash covers the links as asked.
export const resolveQuestionLinks = (ls, open = false) => { const reg = loadSettings().links ?? {}; return (ls ?? []).map((l) => { if (isObj(l) && l.preview !== undefined) return previewLinkNow(l); if (isObj(l) && l.artifact !== undefined) return open ? artifactLinkNow(l) : { ...l, href: null, changed: false, gone: false }; const r = l?.link ? ownEntry(reg, l.link) : null; const K = r ? LINK_KINDS[r.kind] : null; if (!K) return redactLink(l); const { text, ...where } = K.locator(r, l.link); return redactLink({ ...l, ...where }); }); };
// A preview link as this machine has it now: its port and state, never stored in the question.
export function previewLinkNow(l) {
  const r = readPreviews().find((x) => x.name === l.preview);
  if (!r) return { ...l, port: null, state: 'gone' };
  const up = previewUpHere()[r.name] ?? null;
  return { ...l, port: r.port, state: up === null ? 'checking' : up ? 'live' : 'down' };
}
// Where it was asked, while that source is there; else main, once it landed (with no notice if it
// landed as asked); else gone. changed: its files no longer hash to what the owner was asked about.
export function artifactLinkNow(l) {
  const src = artifactSource(l.at, l.artifact);
  const landed = !src && l.at !== 'main' ? artifactSource('main', l.artifact) : null;
  const at = src ? l.at : landed ? 'main' : null;
  const fp = src ? fingerprint(src.entries) : landed ? fingerprint(landed.entries) : null;
  const href = at === 'main' ? `#artifact/main/${l.artifact}` : at ? `#artifact/wt/${at}/${l.artifact}` : null;
  return { ...l, href, changed: !!at && !!l.sha256 && fp !== l.sha256, gone: !at };
}
// Why an answer to q can't bind to the artifacts it links (null when it can): a page that changed
// since it was asked, or that is no longer there, is not what the owner was asked about, so the
// owner's answer would approve something they didn't see. Checked when the owner answers and again
// when an answer is used to approve something. A caller that already resolved v's links
// (artifactLinkNow) passes them as now, so they are read once.
export const pinnedArtifact = (l) => isObj(l) && l.artifact !== undefined && l.sha256;
export function artifactLinksMoved(v, now = (v.links ?? []).filter(pinnedArtifact).map(artifactLinkNow)) {
  now = now.filter(pinnedArtifact);
  const changed = now.filter((l) => l.changed).map((l) => l.artifact);
  const gone = now.filter((l) => l.gone).map((l) => l.artifact);
  if (changed.length) return `${v.id} links the artifact ${changed.join(', ')}, which changed since it was asked; ask again about the page as it is now`;
  if (gone.length) return `${v.id} links the artifact ${gone.join(', ')}, which is no longer available; ask again`;
  return null;
}
// Once per read of the log (memo): a refresh asked for every question's view dozens of times. A new
// array each call, so a caller's sort never reorders another's. links_moved: why answer would refuse
// an open question (null otherwise, or when nothing moved), from the links resolved here.
export const questions = () => [...memo('questions', () => { notePlannerSeen(); return questionsNow(); })];
// detail_closes: an open one's { at, from, hours } (at and from null until its ticket merged or was superseded),
// so its card says plainly when it leaves the Inbox (detailCloseAt, round 9)
export const questionsNow = () => logObjects('question').map((q) => { const v = questionView(q); const links = resolveQuestionLinks(v.links, v.status === 'open'); return { ...v, links, links_moved: v.status === 'open' ? artifactLinksMoved(v, links) : null, goal_hold: questionHold(q), ...(v.detail && v.status === 'open' ? { detail_closes: detailCloseAt(v) ?? { at: null, from: null, hours: detailCloseHours() } } : {}), ...(v.thread ? { thread_title: logGet(v.thread)?.title ?? null } : {}), ...turnThread(v.turn), ...pendingTurnOf(v) }; });
// round 21 (final R F1), round 22 (finals S and T, F1), round 23 (finals U and V, F1): an open planner question the
// owner wrote to in a thread with its answering chip (a turn bound to it, planner_named) that its own answer hasn't been
// recorded from (round 24, finals W and X F1: a clause or thread ask --turn recorded from it for anything else leaves it
// pending, in every thread: the same turn may hold their answer too) and that the supervisor hasn't marked read as
// no answer to it (answer --not-answer, outside its own thread): pending_turns, every such turn in log order, in every thread (the planner's,
// or the question's own, own_thread), and pending_turn, the newest, so the card shows their words. The chip stays on
// for a question back to the planner or an aside as well, so the kit doesn't know it is their answer: the question
// stays the owner's (counted, with its countdown) until the supervisor reads each one, and its default can't apply
// while any is pending (answer --defaulted). A turn recorded as another question's answer (--rebind) is none. A turn
// kept for it at the overflow rung (planner_named '', no snapshot) is none either (final S N1): with no snapshot it
// can't be recorded from (turnAnswer); it is the owner's words in the planner's thread, which --defaulted holds for
// like any (unreadOwnerWords).
export const PENDING_TURN_TEXT = 600;
// round 23 (final U N2): owner turns in log order (their writer's file, the files by month), not by the times on them:
// a turn appended after the marked one is never cleared by the mark, whatever its stamp
export const turnLogPos = () => memo('turn-log-pos', () => { const m = new Map(); readLog().lines.forEach((l, i) => { if (l.type === 'turn' && l.op === 'new' && !m.has(l.id)) m.set(l.id, i); }); return m; });
export const turnPos = (u) => turnLogPos().get(u?.id) ?? -1;
export const ownThreadOf = (u, qid) => logGet(u?.thread)?.subject?.ref === `question:${qid}`;
// The supervisor's marks on planner question q (answer q --not-answer <u>), by thread: each thread's newest marked
// turn's place in the log. Only the supervisor's own line counts.
export function notAnswerThrough(q) {
  const m = new Map();
  for (const x of Array.isArray(q?.updates) ? q.updates : []) {
    const u = typeof x.not_answer === 'string' && writerClass(x.by) === 'supervisor' ? logGet(x.not_answer) : null;
    if (u?.type === 'turn' && turnPos(u) >= 0) m.set(u.thread, Math.max(m.get(u.thread) ?? -1, turnPos(u)));
  }
  return m;
}
// round 23 (finals U and V, F1): a mark reads the marked turn and the owner's turns before it in that thread only: a
// turn in another thread is still the supervisor's to read, and the mark never reaches it
export const markedRead = (u, q) => { const through = notAnswerThrough(q).get(u?.thread); return through !== undefined && turnPos(u) >= 0 && turnPos(u) <= through; };
export const pendingTurns = () => memo('pending-turns', () => {
  const objects = readLog().objects;
  const uses = turnUses(objects);
  const m = new Map();
  for (const u of objects.values()) {
    if (u.type !== 'turn' || u.created_by !== 'owner' || typeof u.created_at !== 'string') continue;
    const qid = boundTo(u);
    // round 27 (final AC N1): a turn in planner question q1's own thread recorded whole as another question's answer still
    // holds q1 (unreadOwnerWords, round 26), so it is listed on q1 too, spent_on that question (pendingShown): the card
    // says why q1 waits, and metrics and withdraw name it. As unreadOwnerWords reads it: written with q1 before them (or
    // with no snapshot, in q1's own thread), and not taken back for q1 by the owner (answer --unrebind)
    const spent = uses.whole.get(u.id);
    const own = spent ? inQuestionOf(u) : null;
    const oq = own && own !== spent.id ? objects.get(own) : null;
    if (oq?.type === 'question' && writerClass(oq.created_by) === 'planner' && !(oq.updates ?? []).some((x) => x.rebind_void === u.id && writerClass(x.by) === 'owner') && (!Array.isArray(u.planner_open) || ownerWroteSince(u, oq))) m.set(own, [...(m.get(own) ?? []), u]);
    // round 24 (finals W and X, F1): only q's own answer from it (q is then closed) or a whole-turn answer recorded for
    // another question (--rebind) takes it off q; an instruction's clause, a question about it (thread ask --turn) or a
    // correction (uses.used) never does, so a default never lands over an answer beside an instruction in one turn
    if (!qid || spent) continue;
    const q = objects.get(qid);
    // (a turn in the question's own thread is recorded, never marked: supervisor.md §6)
    if (q?.type !== 'question' || writerClass(q.created_by) !== 'planner' || (markedRead(u, q) && !ownThreadOf(u, qid))) continue;
    m.set(qid, [...(m.get(qid) ?? []), u]);
  }
  for (const xs of m.values()) xs.sort((a, b) => turnPos(a) - turnPos(b));
  return m;
});
// round 27 (final AC N1): the question a turn in qid's own thread was recorded for, whole, when it isn't qid: held on qid
export const spentOn = (u, qid) => { const w = ownThreadOf(u, qid) ? turnUses(readLog().objects).whole.get(u?.id) : null; return w && w.id !== qid ? w.id : null; };
export const pendingShown = (u, qid) => { const text = String(u.text ?? ''); const sp = spentOn(u, qid); return { id: u.id, thread: u.thread, thread_title: logGet(u.thread)?.title ?? null, at: u.created_at, text: text.length > PENDING_TURN_TEXT ? `${text.slice(0, PENDING_TURN_TEXT - 1)}…` : text, ...(ownThreadOf(u, qid) ? { own_thread: true } : inQuestionOf(u) ? { in_question: inQuestionOf(u), ...inQuestionWords(inQuestionOf(u)) } : {}), ...(sp ? { spent_on: sp, spent_on_words: inQuestionWords(sp).in_question_words ?? null } : {}) }; };
// round 25 (final Z N1): that other question's words, so the owner's card names its thread by what it asks, never its id
export const IN_QUESTION_WORDS = 80;
export const inQuestionWords = (id) => { const w = String(logGet(id)?.question ?? '').replace(/\s+/g, ' ').trim(); return w ? { in_question_words: w.length > IN_QUESTION_WORDS ? `${w.slice(0, IN_QUESTION_WORDS - 1)}…` : w } : {}; };
// round 24 (final X N1): a chip can bind in a third place, another open question's card thread (question:<q2>), which the
// card names as "q2's thread", never "the planner's thread"
export const inQuestionOf = (u) => { const r = logGet(u?.thread)?.subject?.ref; return typeof r === 'string' && r.startsWith('question:') ? r.slice('question:'.length) : null; };
export function pendingTurnOf(v) {
  if (v.status !== 'open' || !v.asked_by) return {};
  const ps = (pendingTurns().get(v.id) ?? []).map((u) => pendingShown(u, v.id));
  return ps.length ? { pending_turn: ps.at(-1), pending_turns: ps } : {};
}
// Where each pending turn is, for the supervisor: "<thread> (<u-id>, <q>'s own thread)", joined
export const pendingWhere = (ps, qid) => ps.map((p) => `${p.thread} (${p.id}${ownThreadOf(p, qid) ? `, ${qid}'s own thread` : ''}${spentOn(p, qid) ? `, recorded as ${spentOn(p, qid)}'s answer` : ''})`).join(' and in ');
// round 26 (final AB N1): the same turns as the owner reads them: their words (cut at IN_QUESTION_WORDS) and where, by the
// place's words (its own thread, the planner's, another question's by that question's words, else the thread's title)
export const pendingOwnerWords = (ps, qid) => ps.map((p) => {
  const v = pendingShown(p, qid);
  const w = String(v.text).replace(UNSAFE_TEXT_ALL, ' ').replace(/\s+/g, ' ').trim();
  const t = (x) => (x.length > IN_QUESTION_WORDS ? `${x.slice(0, IN_QUESTION_WORDS - 1)}…` : x);
  const where = v.own_thread ? 'its own thread' : logGet(p.thread)?.subject?.ref?.startsWith('planner:') ? "the planner's thread" : v.in_question_words ? `the thread on “${v.in_question_words}”` : `the thread “${t(String(v.thread_title ?? 'untitled').replace(UNSAFE_TEXT_ALL, ' '))}”`;
  return `“${t(w)}” in ${where}${v.spent_on ? ` (recorded for “${v.spent_on_words ?? 'another question'}”)` : ''}`;
}).join(', and ');
// round 28 (final AE F1): how the supervisor asks the owner about qid in its own thread so that their reply is recordable:
// a reply there that names no question leaves no chip (a card thread the owner started has none of its own, and one naming
// another question offers that one), and words sent with no chip bind to none, so --from-turn and --defaulted refuse them
export const nameThere = (qid, thread) => `naming ${qid} so their reply carries its chip: thread reply ${thread ?? '<t-id>'} "<your question about ${qid}>" --refs question:${qid}, then answer ${qid} "<their answer>" --from-turn <their reply>`;
// What the supervisor does with them: record each that answers it; mark a planner-thread one read; ask in its own
// (round 27, final AC N1: a turn recorded as another question's answer, spent_on, isn't recorded again: ask them there)
export const pendingMoves = (ps, qid) => {
  const spent = ps.filter((p) => spentOn(p, qid));
  const ask = spent.length ? `ask them in ${qid}'s own thread about ${qid} (${spent.map((p) => `${p.id} was recorded as ${spentOn(p, qid)}'s answer`).join(', ')}, and one turn settles one question) and record their reply, ${nameThere(qid, spent[0].thread)}` : '';
  const rec = ps.filter((p) => !spentOn(p, qid));
  if (!rec.length) return ask;
  const plan = rec.filter((p) => !ownThreadOf(p, qid));
  return `record their answer: answer ${qid} "<their answer>" --from-turn ${rec.length === 1 ? rec[0].id : '<u-id>'}${plan.length ? `; or, if a turn outside ${qid}'s own thread isn't their answer, mark it read: ${plan.map((p) => `answer ${qid} --not-answer ${p.id}`).join(', ')} (the question is theirs again, with a whole window), then answer them there` : ''}${plan.length < rec.length ? `; a turn in ${qid}'s own thread is recorded, never marked read: if it isn't their answer, ask them there, ${nameThere(qid, rec.find((p) => ownThreadOf(p, qid)).thread)}` : ''}${ask ? `; ${ask}` : ''}`;
};
// round 22 (finals S and T, F1): the supervisor read the owner's turn sent with a planner question's answering chip
// (pending), and it isn't their answer: a question back to the planner, an aside, an instruction. The mark is logged
// (not_answer) and reads that turn and the older ones in its thread (round 23: that thread only); once none is
// pending the question is fully back as the owner's: counted, and its default waits a whole window from the mark
// (plannerWaitFrom). A turn in the question's own thread is never marked (supervisor.md §6).
export function notAnswerMark(id, restWords) {
  supervisorOnly('answer --not-answer');
  // (as --from-turn: the supervisor's reading of the owner's words, never written from the owner's own terminal)
  if (process.env.DEVTEAM_ROLE !== 'supervisor') die('answer --not-answer: the supervisor does this, having read the owner\'s turn; in your own terminal, answer the question');
  const uid = flagStr('not-answer');
  for (const f of ['choice', 'in-words', 'defaulted', 'from-chat', 'from-turn', 'review-result', 'decline', 'files', 'autonomy', 'rule', 'rebind', 'seen-turn', 'said']) if (flags[f] !== undefined) die(`answer --not-answer marks the owner's turn read, not their answer: not with --${f}`);
  if (!id || restWords.length || !TURN_ID.test(uid ?? '')) die('usage: answer <qid> --not-answer <u-id>   (supervisor: the owner\'s turn sent with its answering chip, pending on it, read, and not their answer to it)');
  const q = logGet(id);
  if (q?.type !== 'question') die(`no question ${id}`);
  if (writerClass(q.created_by) !== 'planner') die(`answer --not-answer: ${id} is the supervisor's; only a planner's question shows the owner's turn as pending`);
  const v = questionView(q);
  if (v.status !== 'open') die(`${id} is already ${v.status}`);
  const ps = pendingTurns().get(id) ?? [];
  const p = ps.find((u) => u.id === uid);
  if (!p) die(`--not-answer ${uid}: ${ps.length ? `not a turn pending on ${id}; pending: ${pendingWhere(ps, id)}` : `nothing the owner sent with ${id}'s chip is pending (questions --id ${id})`}`);
  if (ownThreadOf(p, id)) die(`--not-answer ${uid}: it is in ${id}'s own thread (${p.thread}), where the owner's words are recorded, never marked read (supervisor.md §6): if it isn't their answer, ask them there, then record it (--from-turn)`);
  const newest = ps.filter((u) => u.thread === p.thread).at(-1);
  if (newest.id !== uid) die(`--not-answer ${uid}: the owner's newest turn sent with ${id}'s chip in ${p.thread} is ${newest.id}; read that too, then mark it`);
  appendLog({ type: 'question', op: 'set', id, not_answer: uid }, 'supervisor');
  const left = pendingTurns().get(id) ?? [];
  if (left.length) return out(`marked ${uid} read: not the owner's answer to ${id}. Still pending, so its default stays refused: ${pendingWhere(left, id)}; read ${left.length > 1 ? 'each' : 'it'} (thread show <thread>), then ${pendingMoves(left, id)}`);
  const v2 = questionView(logGet(id));
  return out(`marked ${uid} read: not the owner's answer to ${id}. ${id} is theirs again in the Inbox, and its default waits a whole window from now (${v2.deadline ?? 'its deadline'}); if they asked the planner something, it answers in ${p.thread}`);
}
// round 22 (finals S and T, F1): answer --defaulted never applies while a turn the owner sent with its chip is pending,
// in any thread (round 23): the kit can't tell an answer from a question back or an aside, so the supervisor records
// or marks each first (answer --not-answer, which gives the owner a whole window again); --seen-turn doesn't pass it
export function pendingDefaultWhy(id) {
  // (round 27: a turn spent on another question is refused after, by unreadOwnerWords, in its own words)
  const ps = writerClass(logGet(id)?.created_by) === 'planner' ? (pendingTurns().get(id) ?? []).filter((p) => !spentOn(p, id)) : [];
  return ps.length ? `the owner wrote in ${pendingWhere(ps, id)} with ${id}'s answering chip, and ${id}'s answer hasn't been recorded from ${ps.length > 1 ? 'them' : 'it'} (an instruction or a question recorded from a turn leaves it pending): read ${ps.length > 1 ? 'each' : 'it'} (thread show ${[...new Set(ps.map((p) => p.thread))].join(', thread show ')}); ${pendingMoves(ps, id)}; a default never passes ${ps.length > 1 ? 'them' : 'it'}` : null;
}
// planner-asks-1: the one reader of a planner's own times. A planner writes its lines' times (at,
// created_at) itself, so nothing orders or dates its question or turn by them: the order and time of
// those records are when the supervisor's kit first saw them, kept in the run directory (q: each of
// its questions' first sight, its hash then and the default window in force then; t: each of its
// turns' first sight). A stamp, once given, is kept: a question or turn never moves when a question
// closes. Inside a refold of the past (withLogAt) nothing is noted: that view sees none of today's
// questions open. since: when the file was begun; the planner turns already in the log then keep
// their line's time (there is no first sight of them to give), every later one gets its own.
export const plannerSeenFile = () => path.join(runDir, 'planner-questions-seen.json');
export let PAST_FOLD = false;
export function setPAST_FOLD(v) { return (PAST_FOLD = v); }
export const PLANNER_SEEN_KEEP_DAYS = 30;
// Only the supervisor's own kit writes it: never a planner's, worker's or responder's session, nor the
// owner's (whose turns read it, and treat a planner record it hasn't stamped as newest).
// log-check reads it and writes nothing (review 15 F): a check has no side effect, and judges a
// question not yet seen by the window in force now, which is what a first sight now would keep.
export let NO_STAMP = false;
export function setNO_STAMP(v) { return (NO_STAMP = v); }
export const trustedReader = () => !PAST_FOLD && !NO_STAMP && process.env.DEVTEAM_ROLE === 'supervisor' && logWriter() === 'supervisor';
// Parsed once while the file stays as it is (review 15 F: a dashboard pass asked for it per planner
// question): keyed by its inode, size and mtime, which every write (writeJsonAtomic's rename) changes.
// tp: the threads whose turn stamps were pruned (closed PLANNER_SEEN_KEEP_DAYS), each with the time
// their history ends; a planner turn there dated no later is placed at its line's time (turnAt).
export let plannerSeenCache = null;
export function plannerSeen() {
  let st = null;
  try { st = fs.statSync(plannerSeenFile()); } catch {}
  const key = st ? `${st.ino}:${st.size}:${st.mtimeMs}` : 'none';
  if (plannerSeenCache?.key === key) return plannerSeenCache.v;
  let m = {};
  try { if (st) m = JSON.parse(fs.readFileSync(plannerSeenFile(), 'utf8')); } catch {}
  const v = { q: isObj(m?.q) ? m.q : {}, t: isObj(m?.t) ? m.t : {}, tp: isObj(m?.tp) ? m.tp : {}, ...(typeof m?.since === 'string' ? { since: m.since } : {}) };
  plannerSeenCache = { key, v };
  return v;
}
export const namedQuestions = (o) => [...(typeof o.question === 'string' ? [o.question] : []), ...(Array.isArray(o.refs) ? o.refs.filter((r) => typeof r === 'string' && r.startsWith('question:')).map((r) => r.slice('question:'.length)) : [])];
// Stamp what is new, under the file's lock and on the file as it is then, so two of the supervisor's
// processes never drop each other's stamps (each only adds). A lock held elsewhere: stamp next read
// (a question's default only waits longer; a turn sits newest, where an owner's turn written meanwhile
// pins it, turnAt).
export function notePlannerSeen() {
  if (!trustedReader()) return plannerSeen();
  const { objects } = readLog();
  const open = [...objects.values()].filter((o) => o.type === 'question' && writerClass(o.created_by) === 'planner' && threadQuestion(o).status === 'open');
  // every turn of a planner's in a thread about its work (plannerThreads): each is placed by its first
  // sight, in the thread the owner reads (turnAt) and in what their words bind to (plannerSaw)
  const about = plannerThreads(objects);
  const turns = [...objects.values()].filter((o) => o.type === 'turn' && writerClass(o.created_by) === 'planner' && about.has(o.thread));
  const stamp = (m) => {
    const now = new Date().toISOString();
    const begun = typeof m.since !== 'string';
    const q = { ...m.q };
    // fix 18 (final K F2): when the file is begun (a fresh fleet, or a run directory lost or reset), each
    // question already open is placed at its own line's time, as the turns already there are (below), so
    // an honest planner's ask and the turn naming it keep their order and log-check passes them; but its
    // default still waits the whole window from now (wait_from), never from a time a planner wrote
    for (const o of open) if (!isObj(q[o.id]) || typeof q[o.id].at !== 'string') q[o.id] = { at: begun && typeof o.created_at === 'string' && o.created_at < now ? o.created_at : now, ...(begun ? { wait_from: now } : {}), hash: typeof q[o.id]?.hash === 'string' ? q[o.id].hash : answeringHash(o), wait: plannerDefaultWait() };
    else if (typeof q[o.id].hash !== 'string' || !Number.isFinite(q[o.id].wait)) q[o.id] = { ...q[o.id], hash: typeof q[o.id].hash === 'string' ? q[o.id].hash : answeringHash(o), wait: Number.isFinite(q[o.id].wait) ? q[o.id].wait : plannerDefaultWait() };
    // round 20: the owner took back an answer recorded with --rebind (answer --unrebind) after the window began: it
    // begins again from then (wait_from), so no default follows their take-back before they are asked
    for (const o of open) { const back = unrebindAt(o); if (Number.isFinite(back) && isObj(q[o.id]) && !(Date.parse(q[o.id].wait_from ?? q[o.id].at) >= back)) q[o.id] = { ...q[o.id], wait_from: new Date(back).toISOString() }; }
    // review 14 N5: a closed question's first sight goes once it is PLANNER_SEEN_KEEP_DAYS old (nothing
    // waits on it, and a closed question shows its line's deadline); a turn's stamp is kept for good,
    // since its place in the thread rests on it
    for (const id of Object.keys(q)) { const o = objects.get(id); if (o?.type === 'question' && threadQuestion(o).status !== 'open' && Date.parse(q[id]?.at ?? '') < Date.parse(now) - PLANNER_SEEN_KEEP_DAYS * 86400000) delete q[id]; }
    const t = { ...m.t };
    const tp = { ...(isObj(m.tp) ? m.tp : {}) };
    // a turn of a pruned thread's history (historicTurn) is placed by its line, never stamped again
    for (const o of turns) if (typeof t[o.id] !== 'string' && !historicTurn(o, { t, tp })) t[o.id] = begun && typeof o.created_at === 'string' && o.created_at < now ? o.created_at : now;
    // review 15 F: the turn stamps of a thread closed PLANNER_SEEN_KEEP_DAYS go too, leaving one time
    // per thread: where its history ends (the newest stamp or its close, whichever is later)
    for (const th of objects.values()) {
      if (th.type !== 'thread' || !about.has(th.id) || th.status !== 'resolved' || typeof tp[th.id] === 'string') continue;
      const closed = (th.updates ?? []).filter((u) => u.status === 'resolved').pop()?.at ?? th.created_at;
      if (!(Date.parse(closed ?? '') < Date.parse(now) - PLANNER_SEEN_KEEP_DAYS * 86400000)) continue;
      let end = String(closed);
      for (const o of turns) if (o.thread === th.id && typeof t[o.id] === 'string') { if (t[o.id] > end) end = t[o.id]; delete t[o.id]; }
      tp[th.id] = end;
    }
    return { since: begun ? now : m.since, q, t, ...(Object.keys(tp).length ? { tp } : {}) };
  };
  const m = plannerSeen();
  const next = stamp(m);
  // nothing of a planner's to note (no file is begun for none), or nothing new
  if (!Object.keys(next.q).length && !Object.keys(next.t).length && !next.tp) return m;
  const same = (x) => JSON.stringify({ since: m.since ?? next.since, q: x.q, t: x.t, tp: x.tp ?? {} });
  if (same(next) === same(m)) return m;
  // a run directory that can't be written (or a lock dir that can't be made) stamps nothing now: never a reader's failure
  try { fs.mkdirSync(path.dirname(plannerSeenFile()), { recursive: true }); return tryLock(plannerSeenFile(), () => { const n = stamp(plannerSeen()); writeJsonAtomic(plannerSeenFile(), n); return n; }) ?? m; } catch { return m; }
}
// A record's time for ordering and dating: a planner's from first sight (null until a trusted kit
// has seen it), anyone else's from its line.
export function trustedAt(o, seen = plannerSeen()) {
  if (writerClass(o?.created_by) !== 'planner') return o?.created_at ?? null;
  return o.type === 'question' ? seen.q[o.id]?.at ?? null : seen.t[o.id] ?? null;
}
// The pins the owner's turns put on a planner's turns (planner_turns, plannerSaw): a planner's turn the
// owner had before them, still unstamped, sits just before their turn, however late the supervisor's
// kit stamps it. With now, for a planner's turn neither stamped nor pinned: it is newest, as a reader
// shows it and as the owner's next words see it.
// The threads where a planner's turns are placed by first sight, as plannerSaw snapshots them: its
// plan's (planner:<feature>) and its questions' cards (question:<qid>). Elsewhere a turn sits at its
// line's time, as every turn on main.
export function plannerThreads(objects) {
  const ids = new Set();
  for (const t of objects.values()) {
    const ref = t.type === 'thread' && isObj(t.subject) && typeof t.subject.ref === 'string' ? t.subject.ref : '';
    if (ref.startsWith('planner:') || (ref.startsWith('question:') && writerClass(objects.get(ref.slice('question:'.length))?.created_by) === 'planner')) ids.add(t.id);
  }
  return ids;
}
// held (review 14 F2): in each such thread, the planner's turns past the PLANNER_TURNS_MAX oldest that
// no stamp or pin places yet. Readers leave them out (threadViews; the view counts them, planner_held)
// and so does what the owner's words bind to (plannerSaw), until the supervisor's kit stamps them, when
// they show at that first sight, after any owner's turn written meanwhile. So the owner never has more
// unplaced planner turns before them than their turn can pin, and a flood of them never moves past it.
// A planner's turn in the history of a thread whose stamps were pruned (seen.tp): unstamped, dated no
// later than where that history ends. It is placed at its line's time (turnAt). What the owner's words
// there bind to never rests on such a turn (plannerSaw: the naming must come after that history).
export const historicTurn = (o, seen) => writerClass(o?.created_by) === 'planner' && typeof seen?.tp?.[o.thread] === 'string' && typeof seen?.t?.[o.id] !== 'string' && typeof o.created_at === 'string' && o.created_at <= seen.tp[o.thread];
export function seenPlaces(objects, seen = plannerSeen()) {
  const pin = new Map();
  for (const u of objects.values()) {
    if (u.type !== 'turn' || u.created_by !== 'owner' || !Array.isArray(u.planner_turns) || typeof u.created_at !== 'string') continue;
    for (const id of u.planner_turns) if (typeof id === 'string' && !(pin.get(id) <= u.created_at)) pin.set(id, u.created_at);
  }
  const about = plannerThreads(objects);
  const unplaced = new Map();
  for (const o of objects.values()) {
    if (o.type !== 'turn' || writerClass(o.created_by) !== 'planner' || !about.has(o.thread) || typeof seen.t[o.id] === 'string' || pin.has(o.id) || historicTurn(o, seen)) continue;
    (unplaced.get(o.thread) ?? unplaced.set(o.thread, []).get(o.thread)).push(o);
  }
  const held = new Set();
  for (const ts of unplaced.values()) if (ts.length > PLANNER_TURNS_MAX) for (const o of ts.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id)).slice(PLANNER_TURNS_MAX)) held.add(o.id);
  return { ...seen, pin, about, held, now: new Date().toISOString() };
}
// A planner's turn no stamp or pin places yet: shown newest (turnAt), with the time its line gives
// marked unseen (threadView), never "now".
export const unseenTurn = (o, seen) => writerClass(o?.created_by) === 'planner' && !!seen?.about?.has(o.thread) && typeof seen?.t?.[o.id] !== 'string' && !seen?.pin?.has(o.id) && !historicTurn(o, seen);
export const PIN_BEFORE = (at) => new Date(Date.parse(at) - 1).toISOString();
// A turn's place in its thread, one order for what the owner reads (threadViews: thread show, the
// dashboard's thread and the Inbox card's) and what their words bind to (plannerSaw): a planner's turn
// at its first sight, or just before the first owner's turn written while it sat unstamped in the log,
// whichever is sooner; neither yet: newest (seen.now). Never at the time its line gives. Any other
// turn at its line's time.
export const turnAt = (o, seen) => {
  if (writerClass(o?.created_by) !== 'planner' || !seen?.about?.has(o.thread)) return o.created_at;
  const st = typeof seen?.t?.[o.id] === 'string' ? seen.t[o.id] : null;
  const pin = seen?.pin?.get(o.id);
  const p = pin ? PIN_BEFORE(pin) : null;
  if (!st && historicTurn(o, seen)) return p && p < o.created_at ? p : o.created_at;
  return st && p ? (st < p ? st : p) : st ?? p ?? seen?.now ?? o.created_at;
};
export const turnOrder = (seen) => (a, b) => turnAt(a, seen).localeCompare(turnAt(b, seen)) || a.created_at.localeCompare(b.created_at);
// Whether the owner's turn u was written with planner question q before them: by the kit's snapshot
// on the turn (plannerSaw: q was open in the log then), or, on a turn with none, written after the
// kit first saw q. Never by the time q's line gives.
// The snapshot on an owner's turn (plannerSaw): each open question as <qid>@<its hash then>, so what
// the owner had before them is known by its words too. Map of id to hash (null for an entry without).
export const sawOpen = (u) => new Map((Array.isArray(u?.planner_open) ? u.planner_open : []).filter((x) => typeof x === 'string').map((x) => { const i = x.indexOf('@'); return i < 0 ? [x, null] : [x.slice(0, i), x.slice(i + 1)]; }));
export function ownerWroteSince(u, q, seen = plannerSeen()) {
  if (Array.isArray(u?.planner_open)) return sawOpen(u).has(q.id);
  const at = trustedAt(q, seen);
  return at !== null && typeof u?.created_at === 'string' && u.created_at > at;
}
// Why the answer to planner question id can't be recorded now, or null: a trusted kit has seen it,
// and its words are the ones seen then (a line rewritten in place since changes its hash).
// How long a planner's default waits: the window ask gives every clarification without --deadline
// (question_default_after_hours), and never under the 15 minutes integrity holds its line to.
export const plannerDefaultWait = () => Math.max(Number(loadSettings().question_default_after_hours) * 3600000 || 0, 15 * 60000);
// The window a planner's question waits: the one in force when the supervisor's kit first saw it
// (kept with its stamp), so a later change to the setting moves neither its default nor log-check's
// judgment of it; the setting now for one not yet seen.
export const plannerWaitOf = (id, seen = plannerSeen()) => (Number.isFinite(seen.q[id]?.wait) && seen.q[id].wait >= 15 * 60000 ? seen.q[id].wait : plannerDefaultWait());
// When a planner's default can fire, the deadline every reader shows (questionView): its first sight
// plus that window, whatever deadline its line gives (backdated, or far ahead); not yet seen, the
// soonest it could (now plus the window), since the window counts only from the supervisor's kit's
// first sight, which a parked supervisor hasn't given yet.
// (fix 18: from wait_from when the first sight was the file's begin pass, which placed it at its line's time)
// (round 20: and from the owner's newest take-back of an answer recorded with --rebind, answer --unrebind: the
// question is open again then, and its default waits a whole window from it, as notePlannerSeen keeps in wait_from)
// (round 22, finals S and T F1: and from the supervisor's newest mark that the owner's turn sent with its chip wasn't
// their answer, answer --not-answer: the question is fully theirs again then, with a whole window)
// (round 25, final Y N1: and from the newest rebind that took a turn sent with its chip to another question, answer
// --from-turn --rebind: the supervisor said the turn wasn't its answer, a stronger claim than --not-answer, so the
// question is theirs again with a whole window, never defaulted the moment the rebind lands)
// (round 26, final AA F1: and the question whose own card thread the turn is in, whenever another question's whole
// answer is recorded from it, --rebind or not: that turn still holds it (unreadOwnerWords) until its own answer is
// recorded or it closes, and its countdown restarts from the record, as for the chip's question after a rebind)
export const reboundOffAt = (qid) => memo('rebound-off', () => {
  const m = new Map();
  const put = (c, at) => m.set(c, Math.max(m.get(c) ?? -Infinity, at));
  for (const [tid, w] of turnUses(readLog().objects).whole) {
    const u = logGet(tid);
    const c = w.rebind !== null ? boundTo(u) : null;
    const own = inQuestionOf(u);
    const at = Date.parse(w.at);
    if (!Number.isFinite(at)) continue;
    if (c && c !== w.id) put(c, at);
    if (own && own !== w.id) put(own, at);
  }
  return m;
}).get(qid) ?? -Infinity;
export const unrebindAt = (q) => Math.max(reboundOffAt(q?.id), ...(Array.isArray(q?.updates) ? q.updates : []).filter((x) => (typeof x.rebind_void === 'string' && writerClass(x.by) === 'owner') || (typeof x.not_answer === 'string' && writerClass(x.by) === 'supervisor')).map((x) => Date.parse(x.at)).filter(Number.isFinite));
// (round 21, final Q's N5: with no first sight kept for it, as for one pruned while it was answered, none: the soonest
// it could, now plus the window, as notePlannerSeen's next stamp, at now, then gives; never the take-back's, earlier)
export const plannerWaitFrom = (id, seen = plannerSeen()) => { if (!isObj(seen.q[id]) || typeof seen.q[id].at !== 'string') return NaN; const at = Date.parse(seen.q[id].wait_from ?? seen.q[id].at); const back = unrebindAt(logGet(id)); return Number.isFinite(back) && !(at >= back) ? back : at; };
export function plannerDeadline(id, seen = plannerSeen()) {
  const at = plannerWaitFrom(id, seen);
  return new Date((Number.isFinite(at) ? at : Date.now()) + plannerWaitOf(id, seen)).toISOString();
}
export function plannerQuestionMoved(id) {
  const s = notePlannerSeen().q[id];
  if (!s) return `${id} is a planner's question this kit hasn't seen open yet; the supervisor's kit reads it first`;
  return !hashHolds(s.hash, logGet(id)) ? `${id}'s words changed after this kit first saw them (${s.at}); nothing the owner said was to these words: withdraw it and have the planner ask again` : null;
}
// Where an answer from a thread was said: the cited turn's thread, which for an Inbox question is
// none of its own, so the answered card can link the owner to the words it used.
export function turnThread(uid) {
  const u = typeof uid === 'string' ? logGet(uid) : null;
  if (u?.type !== 'turn' || typeof u.thread !== 'string') return {};
  return { turn_thread: u.thread, turn_thread_title: logGet(u.thread)?.title ?? null };
}

// Why question q does not authorise the supervisor to change goal goalId (null when it does): it
// is a goal-change question about that goal, answered by the owner with its recommendation (an
// answer other than the recommendation declines or alters the change, so the supervisor asks again).
// The goal fields a goal-change question may propose, and that its answer then authorises exactly.
export const GOAL_CHANGE_FIELDS = ['title', 'outcome', 'measure', 'horizon', 'non_goals', 'preconditions', 'registry_precondition', 'priority', 'milestones', 'plan_after'];
export const goalFieldsOf = (l) => Object.fromEntries(Object.entries(l).filter(([k]) => GOAL_CHANGE_FIELDS.includes(k)));
// What question v lacks for goal set to apply its answer to goal goalId ('class', 'goal', 'change', or
// null): read by goalChangeProblem when the answer is spent, and by ask before the owner sees it.
export const goalChangeMissing = (v, goalId) => (v.class !== 'goal-change' ? 'class' : !v.goal || v.goal !== goalId ? 'goal' : !isObj(v.change) || !Object.keys(v.change).length ? 'change' : null);
export function goalChangeProblem(q, goalId, qid, l = null) {
  const v = q?.type === 'question' ? questionView(q) : null;
  if (!v) return `${qid} is not a question`;
  const missing = goalChangeMissing(v, goalId);
  if (missing === 'class') return `${v.id} was asked in class ${v.class ?? '(none)'}, not goal-change`;
  if (missing === 'goal') return `${v.id} is about ${v.goal ?? 'no goal'}, not ${goalId} (ask with --goal ${goalId})`;
  // A question asked before the exact-change rule (ask has required --change on these since) is
  // an earlier answer: the supervisor carries it forward with the change it says the owner chose,
  // logged as a carry-answer act the owner can correct, rather than asking the same thing again.
  const legacy = missing === 'change';
  if (legacy && !(l && l.carried)) return `${v.id} carries no change; carry the owner's earlier answer forward with goal set --approved ${v.id} --change '{…}'`;
  if (v.status !== 'answered') return `${v.id} is not answered by the owner (${v.status})`;
  if (!v.matched) return `${v.id} was answered "${v.answer}", not its recommendation${v.recommendation ? ` ("${v.recommendation}")` : ''}; ask again for the change the owner wants`;
  // the owner approved this change and no other: the set must be exactly it
  if (l && !legacy && canonical(goalFieldsOf(l)) !== canonical(v.change)) return `the set (${Object.keys(goalFieldsOf(l)).join(', ') || 'nothing'}) is not the change ${v.id} proposed`;
  return null;
}

// The goal order (planning.md §1, priority is the owner's): the goals named take priority 1..n in
// that order, and the live goals left out keep their relative place after them. goals: the goal
// objects as they stand (the log's, or the fold's at one line), Upkeep among them or not.
export const orderableGoal = (g) => g?.type === 'goal' && g.kind !== 'upkeep' && !['met', 'abandoned'].includes(g.status ?? 'draft');
// Why ids can't be ordered (null when they can): each a goal, named once, live, not Upkeep.
export function goalOrderRefusal(ids, goals) {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const seen = new Set();
  for (const id of ids) {
    const g = byId.get(id);
    if (seen.has(id)) return `${id} is named more than once`;
    seen.add(id);
    if (!g || g.type !== 'goal') return `no goal ${id}`;
    if (g.kind === 'upkeep') return 'Upkeep has no place in the goal order';
    if (g.status === 'met') return `${id} is met`;
    if (g.status === 'abandoned') return `${id} is let go`;
  }
  return null;
}
// The lines an order writes: every goal named, at its place; then each live goal left out that has
// a priority, numbered after them in its current order, only where its number changes.
export function goalOrderPlan(ids, goals) {
  const plan = ids.map((id, i) => ({ id, priority: i + 1 }));
  const rest = goals.filter((g) => orderableGoal(g) && !ids.includes(g.id) && typeof g.priority === 'number').sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  rest.forEach((g, j) => { if (g.priority !== ids.length + j + 1) plan.push({ id: g.id, priority: ids.length + j + 1 }); });
  return plan;
}
// Why the supervisor's line l on goal obj is not the owner's answer to order question q (null when
// it is): q is a goal-change question proposing an order, answered by the owner with its
// recommendation; l sets only priority, to the goal's place in that order's plan, once. The plan is
// made once per answer, at its first line, from the goals as they stood then (made by that time, not
// the fold's later ones); plans keeps it, and the goals already set under it.
export function goalOrderProblem(q, obj, l, plans, objects, appliedAt) {
  const v = questionView(q);
  if (v.class !== 'goal-change' || !v.order || v.order.length < 2) return `${v.id} proposes no goal order`;
  if (v.status !== 'answered') return `${v.id} is not answered by the owner (${v.status})`;
  if (!v.matched) return `${v.id} was answered "${v.answer}", not its recommendation ("${v.recommendation}")`;
  const shown = orderContextProblem(v, [...objects.values()].filter((o) => o.type === 'goal'));
  if (shown) return shown;
  // the answer is used once its act is written: a line after that is not part of applying it
  if (appliedAt.has(v.id) && appliedAt.get(v.id) < l.at) return `${v.id} was applied already`;
  const set = Object.keys(l).filter((k) => !ENVELOPE.includes(k) && !k.startsWith('__') && k !== 'approved');
  if (set.length !== 1 || set[0] !== 'priority') return `an order sets priority and nothing else (this sets ${set.join(', ') || 'nothing'})`;
  if (!plans.has(v.id)) {
    const goals = [...objects.values()].filter((o) => o.type === 'goal' && o.created_at <= l.at);
    const why = goalOrderRefusal(v.order, goals);
    plans.set(v.id, { why, plan: why ? null : new Map(goalOrderPlan(v.order, goals).map((p) => [p.id, p.priority])), done: new Set() });
  }
  const p = plans.get(v.id);
  if (p.why) return p.why;
  if (!orderableGoal(obj)) return obj.kind === 'upkeep' ? 'Upkeep has no place in the goal order' : `${obj.id} is ${obj.status === 'met' ? 'met' : 'let go'}`;
  if (!p.plan.has(obj.id)) return `the order leaves ${obj.id} where it is`;
  if (p.done.has(obj.id)) return `${v.id} already set ${obj.id}'s place`;
  if (l.priority !== p.plan.get(obj.id)) return `${obj.id}'s place in that order is ${p.plan.get(obj.id)}, not ${l.priority}`;
  p.done.add(obj.id);
  return null;
}
// Why order question v doesn't show the owner the order it proposes (null when it does): its context
// ends with exactly the list the kit writes for change.order (goalOrderText), each goal titled as it
// was when the question was asked. The owner's Yes is to what they read; a question whose list and
// order differ in an id, a title, a line or a word after it (a line written by hand) approves nothing.
export function orderContextProblem(v, goals) {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const shown = goalOrderText(v.order, (id) => goalTitleAt(byId.get(id), v.asked_at) ?? id);
  const ctx = String(v.context ?? '');
  // one list only: another before the kit's would show the owner two orders
  if (ctx.slice(0, Math.max(0, ctx.length - shown.length)).includes('The order proposed:')) return `${v.id}'s context shows another list before the kit's`;
  return ctx === shown || ctx.endsWith(`\n\n${shown}`) ? null : `${v.id}'s context doesn't end with the kit's list of the order it proposes (${v.order.join(' ')}), titled as the goals were when it was asked`;
}
// A goal's title at time at: its latest title set by then, else the title it was made with.
export function goalTitleAt(g, at) {
  if (!g) return null;
  const u = g.updates.filter((x) => x.title !== undefined && x.at <= at).pop();
  return u ? u.title : (g.__bornTitle ?? g.title);
}
// The supervisor applying the owner's answer to a goal-change --order question: exactly the order
// it proposed (ids, when given, must be it), once, on goals still live.
export function goalOrderApproved(qid, ids) {
  supervisorOnly('goal order --approved');
  return out(applyGoalOrder(() => {
    const goals = readLog().byType.get('goal') ?? [];
    const q = logGet(qid);
    if (q?.type !== 'question') die(`goal order --approved: ${qid} is not a question`);
    const v = questionView(q);
    if (v.class !== 'goal-change' || !v.order || v.order.length < 2) die(`goal order --approved: ${qid} proposes no order (a one-goal change is goal set <g-id> --approved ${qid})`);
    if (v.status !== 'answered') die(`goal order --approved: ${qid} is not answered by the owner (${v.status})`);
    if (!v.matched) die(`goal order --approved: ${qid} was answered "${v.answer}", not its recommendation ("${v.recommendation}"); ask again for the order the owner wants`);
    const shown = orderContextProblem(v, goals);
    if (shown) die(`goal order --approved: ${shown}; ask again`);
    if (goals.some((g) => g.updates.some((u) => u.approved === qid)) || calls().some((a) => a.approved_by === qid)) die(`goal order --approved: ${qid} already authorised a change; ask again for another`);
    if (ids.length && canonical(ids) !== canonical(v.order)) die(`goal order --approved: ${ids.join(' ')} is not the order ${qid} proposed (${v.order.join(' ')}); give none to apply it`);
    const why = goalOrderRefusal(v.order, goals);
    if (why) die(`goal order --approved: ${why}, so the order ${qid} proposed can't be applied as approved; ask again`);
    return v.order;
  }, 'supervisor', qid));
}
// The order written: one goal line per planned goal, then one act: the owner's own record of it
// (goal-order, never a call), or the supervisor's applying the owner's answer (goal-change, the
// owner-only class the answer was asked in, with approved_by). named refuses, or returns the ids in their
// order; it is asked again, and each place counted again, when another line on a goal, a question or a call lands
// before these are saved (log-engine@1 §4).
export function applyGoalOrder(named, by, approved = null) {
  let ids, title, r;
  const check = () => {
    ids = named();
    const goals = [...(readLog().byType.get('goal') ?? [])];
    const plan = goalOrderPlan(ids, goals);
    title = (id) => goals.find((g) => g.id === id)?.title ?? id;
    return [...plan.map((p) => ({ type: 'goal', op: 'set', id: p.id, priority: p.priority, ...(approved ? { approved } : {}) })),
      { type: 'act', class: by === 'owner' ? 'goal-order' : 'goal-change', what: `${approved ? `applied ${approved}: ` : ''}put the goals in order: ${ids.map((id, i) => `${i + 1}. ${title(id)}`).join(', ')}${plan.length > ids.length ? '; the rest after them, in their order' : ''}`, refs: plan.map((p) => p.id), reversible: true, ...(approved ? { approved_by: approved } : {}) }];
  };
  try { r = decideAndAppend({ ...onWholeLog((l) => ['goal', 'question', 'act', 'decision'].includes(l.type)), by, check, lines: (d) => d }); } catch (e) { return notSaved(e); }
  if (r.missing.length === 1 && r.missing[0].type === 'act') warn(`the order is saved, but not the act that records it (${r.why})`);
  else if (r.missing.length) die(`only part of the order was saved (${r.why}): ${approved ? `ask again for the order, since ${approved} is used` : 'give it again'}`);
  return ids.map((id, i) => `${i + 1} ${id} ${title(id)}`).join('\n');
}

// The owner's own standing rule for a class (scope class:<cls>, accepted, written by the owner):
// the latest one, from the Inbox, a terminal or chat alike (answer --from-chat --rule).
export const ownerRuleFor = (cls) => logObjects('knowledge').filter((k) => writerClass(k.created_by) === 'owner' && k.scope === `class:${cls}` && k.status === 'accepted').sort(byTime).pop() ?? null;
// The owner's own standing rule for one gate (scope gate:<name>): it approves changes to that gate's
// numbers only (gateLimitChanges), never its command, and never another gate. A supervisor's entry never counts.
export const ownerGateRuleFor = (gate) => logObjects('knowledge').filter((k) => writerClass(k.created_by) === 'owner' && k.scope === `gate:${gate}` && k.status === 'accepted').sort(byTime).pop() ?? null;
// The correction on an act, with who made it and when.
// The supervisor's calls: its decisions, and the acts that are their own decision (no decision
// field: mechanical acts, and acts logged before decisions existed). Trust is earned and lost on
// these. An owner's act (artifact-publish) is a record of what the owner did, never a call, and
// nor is the tick's tidy of a finished worktree (tidyFinishedWorktrees), which only follows a merge,
// nor its suspend of an idle session (suspendIdleSessions), which only follows a setting.
export const isTidyAct = (a) => a.class === 'worker-slots' && /^(?:removed worktree |suspended (?:worker|planner) )/.test(String(a.what ?? ''));
export const calls = () => [...logObjects('decision'), ...logObjects('act').filter((a) => !a.decision && a.created_by !== 'owner' && !isTidyAct(a))];
export const correctionOf = (a) => {
  const u = a.updates.filter((x) => x.corrected !== undefined).pop();
  // a repair answers the correction before it: one newer than the latest repair is unrepaired
  const r = a.updates.filter((x) => x.repaired !== undefined).pop();
  return u ? { ...u.corrected, by: u.by, at: u.at, channel: u.channel ?? null, repaired: r && r.at >= u.at ? a.repaired ?? null : null } : null;
};
// How much a goal matters to the project, 1 to 4: the supervisor's judgment against
// project/strategy.md (a goal-impact decision whose first ref is the goal; the latest one), or the
// value the owner gave when correcting one, which stands until the owner gives another. Computed
// here, never stored on the goal. A decision corrected with no value (a retro's) keeps its level
// until the supervisor judges again: a correction never drops a goal back to the unjudged 2.
export const IMPACT_WORDS = { 4: 'the project depends on it', 3: 'moves a number the project watches', 2: 'worth having', 1: 'housekeeping' };
// 1 to 4, else no impact: a line written by hand could carry any value, and "constructor" is a key of every object.
export const impactOf = (x) => ([1, 2, 3, 4].includes(x) ? x : null);
export const goalImpacts = () => memo('goalImpacts', () => {
  const by = new Map();
  for (const d of logObjects('decision').filter((x) => x.class === 'goal-impact' && impactOf(x.impact) && x.refs?.[0]).sort(byTime)) (by.get(d.refs[0]) ?? by.set(d.refs[0], []).get(d.refs[0])).push(d);
  const res = new Map();
  for (const [goal, ds] of by) {
    const o = ds.map((d) => ({ d, c: correctionOf(d) })).filter((x) => x.c && writerClass(x.c.by) === 'owner' && impactOf(x.c.impact)).sort((a, b) => a.c.at.localeCompare(b.c.at)).pop();
    const last = ds[ds.length - 1];
    const c = correctionOf(last);
    res.set(goal, o
      ? { level: o.c.impact, words: IMPACT_WORDS[o.c.impact], by: 'owner', rationale: o.c.reason, decision: o.d.id, at: o.c.at, rejudge: false }
      : { level: last.impact, words: IMPACT_WORDS[last.impact], by: 'supervisor', rationale: last.rationale ?? null, decision: last.id, at: last.created_at, rejudge: !!c, ...(c ? { correction: c.reason } : {}) });
  }
  return res;
});
export const goalImpact = (id) => goalImpacts().get(id) ?? null;

