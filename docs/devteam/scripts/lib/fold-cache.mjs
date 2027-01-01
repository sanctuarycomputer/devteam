/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FULL_SHA } from './base.mjs';
import { HOME_CWD } from './base.mjs';
import { NO_STAMP } from './log-sync.mjs';
import { RANK } from './state.mjs';
import { atCommit } from './base.mjs';
import { atKey } from './base.mjs';
import { blobsById } from './base.mjs';
import { die } from './base.mjs';
import { dieThrows } from './base.mjs';
import { durableLogDir } from './log.mjs';
import { durableText } from './log-sync.mjs';
import { execFileSync } from 'node:child_process';
import { firstLine } from './reviews.mjs';
import { fold } from './log.mjs';
import { gitCommonDirOf } from './base.mjs';
import { gitTimed } from './base.mjs';
import { here } from './state.mjs';
import { isObj } from './canvas-command.mjs';
import { isPlanFile } from './log.mjs';
import { kitCodeBytes } from './log-sync.mjs';
import { ladder } from './links.mjs';
import { liveLogDir } from './log.mjs';
import { logFileText } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mainSha } from './log.mjs';
import { parseLines } from './log.mjs';
import { plannerQuestionsOutside } from './log-sync.mjs';
import { prefetchAt } from './base.mjs';
import { projectDir } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { realPath } from './state.mjs';
import { runDir } from './state.mjs';
import { setDieThrows } from './base.mjs';
import { sha256 } from './lens.mjs';
import { threadLinesKitKey } from './log-sync.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// The folded log, kept across processes (kit-2384). Every command that reads the whole log folded every line of it;
// with this it takes back the state an earlier command folded and folds only the lines appended since.
//
// The store is one file of two JSON lines and an end mark, run/cache/fold-state.json. The first, the head, is short: it
// says what was folded (each log file's stats, main's blob, and the length and hash of its text) and decides, with the
// lines appended since, whether the state after it can be used; only then is the state read, from the same open file.
// Whenever that isn't certain the log is folded whole, as it always was (foldLog), and the store written again:
//   another kit or owner_only list, a file gone, cut or changed before its end, a line half written;
//   among the appended lines: a goal's (holds and moves read other goals and the clock), the owner's words in parts, one
//   dated at or before the last line folded, or a new line of an id the kept lines hold or name already.
// It holds the log as the main checkout has it, and only a command there writes it. Another checkout uses it when its own
// copies hold all that was folded. A cache, never a record: deleting it costs one slow read. Like run/log, it is the
// machine user's: anything running as that user could write either.

export const foldStoreFile = () => path.join(runDir, 'cache', 'fold-state.json');
// Appended lines are folded again by each command until they pass this much; then the store is written with them in it.
export const FOLD_REWRITE = 256 * 1024;
// A line dated ahead of the clock makes every later one start over, so for time order alone the store is written once in this.
export const FOLD_ORDER_WAIT_MS = 10 * 60000;
// A writer's temp file this old is a killed writer's.
export const FOLD_TEMP_OLD_MS = 2 * 60000;
// A file changed this recently can change again and keep its size and times, so its stats alone aren't trusted.
export const FOLD_YOUNG_MS = 2000;
// The longest state kept: Node makes no string over about 512 MB, and the state is read back as one.
export const FOLD_MAX_BYTES = 400 * 1024 * 1024;
const FOLD_END = 'end\n';

const foldLogPath = (f) => `${projectRel}/log/${f}`;
const foldLandedFile = (f) => path.join(durableLogDir(), f);
const isFileAt = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const endsWhole = (b) => b.length === 0 || b[b.length - 1] === 10;
const newlinesIn = (b) => { let n = 0; for (let i = b.indexOf(10); i >= 0; i = b.indexOf(10, i + 1)) n++; return n; };

// The kit's code as one hash, which everything kept between commands is keyed by. cli.mjs reads it from the note it keeps per
// install, made again only when a module changes; a kit started without that (its modules loaded one by one) makes the same.
export function codeKey() {
  const noted = globalThis[Symbol.for('devteam.code')];
  if (typeof noted === 'string' && /^[0-9a-f]{64}$/.test(noted)) return noted;
  const lib = path.join(here, 'lib');
  return sha256(kitCodeBytes(fs.existsSync(lib) ? lib : here));
}

// A file's id as git stores it, read a piece at a time
export function foldBlobId(p, shaLength, chunk = Buffer.allocUnsafe(1 << 16)) {
  const fd = fs.openSync(p, 'r');
  try {
    const h = crypto.createHash(shaLength === 64 ? 'sha256' : 'sha1').update(`blob ${fs.fstatSync(fd).size}\0`);
    for (let n; (n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0;) h.update(chunk.subarray(0, n));
    return h.digest('hex');
  } finally { fs.closeSync(fd); }
}
// Main's { oid, type } of each log file at sha, by path, null for one main lacks; or null when git can't say. Asked in one
// call (cat-file --batch-check) and remembered for the process by sha: a later fold at the same main asks nothing.
export function mainLogIds(sha, names) {
  const asked = [...names].filter((f) => !/[\n\r]/.test(f));
  const seen = (mainLogIds.seen ??= new Map());
  const key = `${gitCommonDirOf()}\0${sha}`;
  let known = seen.get(key);
  // a file read at this main since (a write's showAt between two folds, a thread fold's prefetch) is known
  // without asking git: null, main has none; a blob, its id (main's fold found these in atCommit too)
  for (const f of asked) {
    const k = atKey(sha, foldLogPath(f));
    if (known?.has(foldLogPath(f)) || !atCommit.has(k)) continue;
    if (!known) seen.set(key, (known = new Map()));
    const o = atCommit.get(k);
    known.set(foldLogPath(f), o ? { oid: o.oid, type: 'blob' } : null);
  }
  const need = asked.filter((f) => !known?.has(foldLogPath(f)));
  if (need.length) {
    let text = null;
    try { text = gitTimed(() => execFileSync('git', ['cat-file', '--batch-check=%(objectname) %(objecttype)'], { cwd: HOME_CWD, input: `${need.map((f) => `${sha}:${foldLogPath(f)}`).join('\n')}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })); } catch {}
    // a whole answer: one line per file asked, each ended by a newline; anything else marks nothing
    const got = text?.endsWith('\n') ? text.slice(0, -1).split('\n') : null;
    if (got && got.length === need.length) {
      if (!known) seen.set(key, (known = new Map()));
      need.forEach((f, i) => { const [oid, type] = got[i].split(' '); known.set(foldLogPath(f), FULL_SHA.test(oid ?? '') && type ? { oid, type } : null); });
    }
  }
  return known && asked.every((f) => known.has(foldLogPath(f))) ? new Map(asked.map((f) => [foldLogPath(f), known.get(foldLogPath(f))])) : null;
}
// Each of these files' text as logFileText gives it, main's copies read in one git call and let go once used. missed: main
// has the file and git didn't give its text, so the text may lack lines.
function* logTexts(names, sha, ids, ownId) {
  const hints = new Map();
  if (sha) for (const f of names) { const e = ids.get(foldLogPath(f)); if (!e || e.type !== 'blob') hints.set(f, null); else if (ownId(f) === e.oid) hints.set(f, e.oid); }
  const asked = sha ? names.filter((f) => !hints.has(f)) : [];
  if (asked.length) prefetchAt(sha, asked.map(foldLogPath), HOME_CWD, ids);
  const before = durableText.atMain;
  try {
    for (const f of names) {
      durableText.atMain = hints;
      const text = logFileText(f) ?? '';
      const k = sha ? atKey(sha, foldLogPath(f)) : null, o = k ? atCommit.get(k) : null;
      if (k) { atCommit.delete(k); if (o) blobsById.delete(`${gitCommonDirOf()}\0${o.oid}`); }
      yield { f, text, missed: asked.includes(f) && !o };
    }
  } finally { durableText.atMain = before; }
}

// The main checkout's commands write the store, and trust a landed copy by its stats
const atMainCheckout = () => realPath(projectDir) === realPath(path.join(mainRoot, 'docs', 'devteam', 'project'));
// The constitution's owner_only list, which decides whether a supervisor's line on a lesson counts. One that can't be read
// throws here, and ends no command: a fold may not need it.
function ownerOnlyText() {
  const was = dieThrows;
  setDieThrows(true);
  try { return JSON.stringify(ladder().owner_only ?? []); } finally { setDieThrows(was); }
}
function statsOf(f) {
  const now = Date.now();
  let young = false;
  const st = (p) => { try { const x = fs.statSync(p, { bigint: true }); if (Number(x.mtimeMs) > now - FOLD_YOUNG_MS || Number(x.ctimeMs) > now - FOLD_YOUNG_MS) young = true; return `${x.size}:${x.mtimeNs}:${x.ctimeNs}:${x.ino}`; } catch { return '-'; } };
  const l = isPlanFile(f) ? '-' : st(path.join(liveLogDir(), f));
  return { l, d: st(foldLandedFile(f)), y: young || undefined };
}

// The store, opened once: its head, and how to read the state after it from the same open file, so a store another command
// renames into place meanwhile is never mixed in. null: none, or not one this kit wrote whole.
function openFoldStore() {
  let fd;
  try { fd = fs.openSync(foldStoreFile(), 'r'); } catch { return null; }
  const close = () => { try { fs.closeSync(fd); } catch {} };
  try {
    const parts = [];
    let size = 0, nl = -1;
    while (nl < 0) {
      const b = Buffer.allocUnsafe(1 << 16), n = fs.readSync(fd, b, 0, b.length, size);
      if (!n) break;
      const i = b.subarray(0, n).indexOf(10);
      if (i >= 0) nl = size + i;
      parts.push(b.subarray(0, n));
      size += n;
    }
    const head = nl < 0 ? null : JSON.parse(Buffer.concat(parts).toString('utf8', 0, nl));
    const ok = isObj(head) && head.v === 1 && typeof head.kit === 'string' && typeof head.owner === 'string' && typeof head.last === 'string' && Number.isFinite(head.at) && Number.isSafeInteger(head.bytes) && isObj(head.files)
      && Object.values(head.files).every((e) => isObj(e) && ['l', 'd', 'own', 'main', 'h'].every((k) => typeof e[k] === 'string') && Number.isSafeInteger(e.n) && Number.isSafeInteger(e.c));
    if (!ok) { close(); return null; }
    const state = () => {
      const from = nl + 1, want = head.bytes + 1 + FOLD_END.length;
      if (fs.fstatSync(fd).size !== from + want) return null;
      let b = Buffer.allocUnsafe(want);
      for (let at = 0, n; at < want; at += n) if (!(n = fs.readSync(fd, b, at, want - at, from + at))) return null;
      if (b.toString('latin1', head.bytes) !== `\n${FOLD_END}`) return null;
      // the bytes go before the parse, which needs as much again: with both held it peaked above the whole fold
      const text = b.toString('utf8', 0, head.bytes);
      b = null;
      try { return foldStateFrom(JSON.parse(text)); } catch { return null; }
    };
    return { head, state, close };
  } catch { close(); return null; }
}

// What JSON leaves out: hidden properties (the fold's own marks on holds, goals and questions) and keys set to undefined, at
// any depth. Each object with one is noted by its path, with its keys in order and its hidden values.
function foldMarks(root, name, marks) {
  const walk = (v, at) => {
    if (v === null || typeof v !== 'object') return;
    const own = Object.entries(Object.getOwnPropertyDescriptors(v)).filter(([k]) => !(Array.isArray(v) && k === 'length'));
    if (own.some(([, d]) => !d.enumerable || d.value === undefined)) marks.push({ root: name, at, keys: own.map(([k, d]) => (d.enumerable ? [k] : [k, 1])), hidden: Object.fromEntries(own.filter(([, d]) => !d.enumerable).map(([k, d]) => [k, d.value])) });
    for (const [k, d] of own) walk(d.value, [...at, k]);
  };
  walk(root, []);
}
function putMark(root, m) {
  let o = root;
  for (const k of m.at) o = o[k];
  const was = new Map(m.keys.map(([k, hid]) => [k, hid ? m.hidden[k] : o[k]]));
  for (const k of Object.keys(o)) delete o[k];
  for (const [k, hid] of m.keys) { if (hid) Object.defineProperty(o, k, { value: was.get(k) }); else o[k] = was.get(k); }
}
// Each field's rank is most often that of who made the object: only the objects where it isn't are written.
const RANKLESS = new Set(['created_at', 'created_by', 'updates', '__asked', 'hold_by']);
const ranksAsMade = (o) => Object.fromEntries(Object.keys(o).filter((k) => !RANKLESS.has(k)).map((k) => [k, RANK[writerClass(o.created_by)]]));
function rankedAsMade(o, r) {
  const made = RANK[writerClass(o.created_by)];
  let n = 0;
  for (const k of Object.keys(o)) { if (RANKLESS.has(k)) continue; if (r[k] !== made) return false; n++; }
  return Object.keys(r).length === n;
}
function foldStateFrom(j) {
  const objects = new Map(j.objects.map((o) => [o.id, o]));
  for (const m of j.marks) putMark(m.root[0] === 'o' ? objects.get(m.root[1]) : j.holdLines[m.root[1]], m);
  return { ...j, objects, ranks: new Map(j.ranks), aliases: new Map(j.aliases), named: new Set(j.named), files: new Map(j.files) };
}

// The few raw lines hello reads (helloPulse and movesCacheNow): the first, each writer's newest and newest phase, and the
// newest that says something moved. Once each, by time, file and line, so a fold that goes on gives the same ones.
export function helloPicks(lines) {
  const picks = new Map();
  const pick = (k, l, better) => { if (!picks.has(k) || better(l, picks.get(k))) picks.set(k, l); };
  const later = (a, b) => a.at >= b.at;
  for (const l of lines) {
    if (l.by !== 'owner') pick('first', l, (a, b) => a.at < b.at);
    pick(`by ${l.by}`, l, later);
    if (l.type === 'phase') pick(`phase ${l.by}`, l, later);
    if (l.by === 'owner' || !((l.type === 'observation' && l.kind !== 'reading') || l.type === 'spend' || (l.type === 'phase' && l.from === l.to))) pick('moved', l, later);
  }
  return [...new Set(picks.values())].sort((a, b) => a.at.localeCompare(b.at) || a.__file.localeCompare(b.__file) || a.__line - b.__line);
}
const isPlannerAsk = (l) => l.op === 'new' && l.type === 'question' && writerClass(l.by) === 'planner';
export const byTypeOf = (objects) => { const m = new Map(); for (const o of objects.values()) { if (!m.has(o.type)) m.set(o.type, []); m.get(o.type).push(o); } return m; };
export const lateValue = (o, k, make) => Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => { const value = make(); Object.defineProperty(o, k, { configurable: true, enumerable: true, writable: true, value }); return value; } });

// Takes the kept state back and folds the lines appended since onto it → { log }, readLog's whole answer; or { why } when the
// log has to be folded whole, with what was learned on the way: the files' stats, taken before any text was read, main's ids.
export function continueFold(names) {
  const files = [...names].sort();
  const sha = projectInRepo && mainRef() ? mainSha() : null;
  const stats = new Map(files.map((f) => [f, statsOf(f)]));
  const tried = { sha, stats, head: null };
  const no = (why) => ({ ...tried, why });
  if (files.some((f) => /[\n\r]/.test(f))) return no('file');
  const kept = openFoldStore();
  if (!kept) return no('none');
  try {
    const head = (tried.head = kept.head);
    if (head.kit !== threadLinesKitKey()) return no('key');
    try { if (head.owner !== ownerOnlyText()) return no('list'); } catch { return no('list'); }
    const ids = sha ? mainLogIds(sha, names) : null;
    if (sha && !ids) return no('git');
    tried.ids = ids;
    if (Object.keys(head.files).some((f) => !names.has(f))) return no('file');
    const owns = new Map();
    // '-': none, or one that can't be read (gone meanwhile, a checkout being updated), which then counts as none
    const idOf = (p) => { try { return isFileAt(p) ? foldBlobId(p, sha?.length ?? 40) : '-'; } catch { return '-'; } };
    const ownId = (f) => { if (!owns.has(f)) owns.set(f, idOf(foldLandedFile(f))); return owns.get(f); };
    const mainsOwn = atMainCheckout();
    const same = (f) => {
      const e = Object.hasOwn(head.files, f) ? head.files[f] : null, s = stats.get(f);
      return !!e && !e.y && e.l === s.l && e.main === (ids?.get(foldLogPath(f))?.oid ?? '-') && (mainsOwn ? e.d === s.d : e.own === ownId(f));
    };
    const sums = new Map(), tails = new Map(), lines = [];
    let grown = 0;
    for (const f of files) if (same(f)) sums.set(f, head.files[f]);
    for (const { f, text, missed } of logTexts(files.filter((x) => !sums.has(x)), sha, ids, ownId)) {
      if (missed) return no('git');
      const e = Object.hasOwn(head.files, f) ? head.files[f] : { n: 0, h: sha256(''), c: 0 };
      const b = Buffer.from(text);
      if (!endsWhole(b)) return no('half');
      if (b.length < e.n || sha256(b.subarray(0, e.n)) !== e.h) return no('text');
      const added = b.subarray(e.n);
      const r = parseLines(added.toString('utf8'), f, { validate: false, firstLine: e.c + 1 });
      tails.set(f, r);
      for (const l of r.lines) lines.push(l);
      sums.set(f, { n: b.length, h: added.length ? sha256(b) : e.h, c: e.c + newlinesIn(added) });
      grown += added.length;
    }
    if (lines.some((l) => l.type === 'goal')) return no('goal');
    if (lines.some((l) => l.words_part !== undefined || l.words_whole !== undefined)) return no('words');
    if (lines.some((l) => l.at.localeCompare(head.last) <= 0)) return no('order');
    const st = kept.state();
    if (!st) return no('state');
    const unknown = new Set(st.ignoredSet.filter((i) => i.why === 'set on an unknown id').map((i) => i.line.id));
    const made = new Set();
    for (const l of lines) {
      if (l.op !== 'new') continue;
      if (st.objects.has(l.id) || unknown.has(l.id) || st.named.has(l.id) || (isPlannerAsk(l) && made.has(l.id))) return no('id');
      made.add(l.id);
    }
    for (const l of lines) if (l.op === 'set' && st.objects.has(l.id) && !st.ranks.has(l.id)) st.ranks.set(l.id, ranksAsMade(st.objects.get(l.id)));
    const folded = fold(lines, st);
    const info = new Map();
    for (const f of files) {
      const was = st.files.get(f) ?? { errors: [], unknown: [], tail: null }, r = tails.get(f);
      const first = was.tail?.first ?? r?.lines[0]?.at;
      info.set(f, r ? { errors: [...was.errors, ...r.errors], unknown: [...was.unknown, ...r.unknown], tail: first === undefined ? null : { first, last: r.lines.at(-1)?.at ?? was.tail?.last } } : was);
    }
    const plannerAsks = [...st.plannerAsks, ...lines.filter(isPlannerAsk)], hello = helloPicks([...st.hello, ...lines]);
    if (grown > FOLD_REWRITE) keepFold({ ...tried, why: 'grown', folded, sums, info, lines, whole: true, ownId, before: st });
    const { objects, ignored, holdLines, span } = folded;
    plannerQuestionsOutside(plannerAsks, objects, ignored);
    const log = { lines: null, objects, errors: files.flatMap((f) => info.get(f).errors), ignored, unknown: files.flatMap((f) => info.get(f).unknown), byType: byTypeOf(objects), tails: new Map(files.filter((f) => info.get(f).tail).map((f) => [f, info.get(f).tail])), span, holdLines, helloLines: hello };
    // Raw lines are parsed when one is first asked for, each file cut where the fold read to: a line appended since is in
    // neither. A file changed before that place would give lines the objects don't hold, so the command stops.
    lateValue(log, 'lines', () => {
      const all = [];
      for (const { f, text } of logTexts(files, sha, ids, ownId)) {
        const e = sums.get(f), b = Buffer.from(text);
        if (b.length < e.n || sha256(b.subarray(0, e.n)) !== e.h) die(`the log file ${f} was changed while this command ran, so its lines no longer match what was read: run the command again`);
        for (const l of parseLines(b.toString('utf8', 0, e.n), f, { validate: false }).lines) all.push(l);
      }
      return all;
    });
    return { log };
  } finally { kept.close(); }
}

// Whether a whole fold that started over for why may be kept, before its texts are measured for it
export function mayKeepFold({ why, head }) {
  if (process.env.DEVTEAM_ROLE === 'operator' || NO_STAMP || !atMainCheckout()) return false;
  const age = why === 'order' && head ? Date.now() - head.at : -1;
  return !(age >= 0 && age < FOLD_ORDER_WAIT_MS);
}
// A file's text as the head notes it, or null for one that doesn't end in a newline: a line half written is never kept
export const foldSum = (text) => { const b = Buffer.from(text ?? ''); return endsWhole(b) ? { n: b.length, h: sha256(b), c: newlinesIn(b) } : null; };

// Writes the store → true when it did. folded: fold's answer, before plannerQuestionsOutside takes objects from it. sums and
// info: each file's text and its errors, lines set aside and first and last time. lines: the ones folded now; before: the
// kept state they were folded onto. Nothing is kept of a log whose fold can change with no line added (a move on Upkeep, a
// goal's line ahead of the clock, a planner's question written twice), nor of a read that missed main's text. Nothing here
// ends the command: its fold is whole without the store.
export function keepFold(o) { try { return keptFold(o); } catch { return false; } }
function keptFold({ why, head, sha, ids, stats, folded, sums, info, lines, whole, ownId, before = null }) {
  const { objects, ignored, holdLines, span, keep } = folded;
  if (!whole || (sha && !ids) || !mayKeepFold({ why, head }) || keep.clock || keep.twice || span.last === null) return false;
  const files = [...stats.keys()];
  if (files.some((f) => !sums.get(f)) || files.reduce((n, f) => n + sums.get(f).n, 0) > FOLD_MAX_BYTES * 3 / 4) return false;
  const now = Date.now();
  if (lines.some((l) => l.type === 'goal' && Date.parse(l.at) > now)) return false;
  const entry = (f) => { const { l, d, y } = stats.get(f), { n, h, c } = sums.get(f); return { l, d, own: ownId(f), main: ids?.get(foldLogPath(f))?.oid ?? '-', n, h, c, y }; };
  const entries = Object.fromEntries(files.map((f) => [f, entry(f)]));
  // a landed copy that changed while it was read, or before its id was made just now: the two may not be the same file's
  if (files.some((f) => statsOf(f).d !== stats.get(f).d)) return false;
  let owner;
  try { owner = ownerOnlyText(); } catch { return false; }
  const named = new Set(before?.named);
  for (const l of lines) if (l.op === 'set') for (const k of ['approved', 'made_in']) if (typeof l[k] === 'string') named.add(l[k]);
  for (const id of named) if (objects.has(id)) named.delete(id);
  const marks = [];
  for (const o of objects.values()) if (o.type === 'goal' || o.type === 'question') foldMarks(o, ['o', o.id], marks);
  holdLines.forEach((h, i) => foldMarks(h, ['h', i], marks));
  const ranks = [...keep.ranks].filter(([id, r]) => !rankedAsMade(objects.get(id), r));
  const others = { ranks, marks, aliases: [...keep.aliases], plannerAsks: [...(before?.plannerAsks ?? []), ...lines.filter(isPlannerAsk)], named: [...named], ignoredNew: ignored.slice(0, keep.ignoredNew), ignoredSet: ignored.slice(keep.ignoredNew), holdLines, span, files: [...info], hello: helloPicks([...(before?.hello ?? []), ...lines]) };
  return writeFoldStore({ v: 1, kit: threadLinesKitKey(), owner, files: entries, last: span.last, at: now }, [...objects.values()], others);
}
// One writer at a time: the temp file has one name, made only where there is none. In parts, so the whole state is never
// held as text beside itself; the head's place for its length is filled once that is known.
function writeFoldStore(head, objects, others) {
  const file = foldStoreFile(), temp = `${file}.tmp`;
  let fd = null, ino = null;
  const mine = () => { try { return fs.lstatSync(temp, { bigint: true }).ino === ino; } catch { return false; } };
  // by writeSync, not writeFileSync: a test that has the disk refuse a log line knows it by its text, which is in here too
  const write = (text) => { const b = Buffer.from(text); for (let at = 0; at < b.length;) at += fs.writeSync(fd, b, at); return b.length; };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { fd = fs.openSync(temp, 'wx', 0o600); } catch (e) {
      if (e.code !== 'EEXIST' || !(Date.now() - fs.lstatSync(temp).mtimeMs > FOLD_TEMP_OLD_MS)) return false;
      fs.rmSync(temp, { force: true });
      fd = fs.openSync(temp, 'wx', 0o600);
    }
    ino = fs.fstatSync(fd, { bigint: true }).ino;
    const room = 12, open = `${JSON.stringify(head).slice(0, -1)},"bytes":`;
    write(`${open}${' '.repeat(room)}}\n`);
    let bytes = 0;
    const put = (text) => { bytes += write(text); if (bytes > FOLD_MAX_BYTES) throw new Error('the state is too long to keep'); };
    put('{"objects":[');
    for (let i = 0; i < objects.length; i += 2000) put(`${i ? ',' : ''}${JSON.stringify(objects.slice(i, i + 2000)).slice(1, -1)}`);
    put(']');
    for (const [k, v] of Object.entries(others)) put(`,${JSON.stringify(k)}:${JSON.stringify(v)}`);
    put('}');
    write(`\n${FOLD_END}`);
    fs.writeSync(fd, String(bytes).padEnd(room), Buffer.byteLength(open));
    if (!mine()) return false;
    fs.renameSync(temp, file);
    return true;
  } catch {
    if (ino !== null && mine()) fs.rmSync(temp, { force: true });
    return false;
  } finally { if (fd !== null) fs.closeSync(fd); }
}
