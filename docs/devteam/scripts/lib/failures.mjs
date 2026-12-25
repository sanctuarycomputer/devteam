/* imports start */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HUB_ACTIONS } from './dashboard/data.mjs';
import { HUB_PORT } from './dashboard/data.mjs';
import { SCRUB_RULES } from './probes.mjs';
import { UNSAFE_TEXT_ALL } from './links.mjs';
import { dashboardActions } from './dashboard/routes.mjs';
import { die } from './base.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { here } from './state.mjs';
import { isObj } from './canvas-command.mjs';
import { logGet } from './log-sync.mjs';
import { nowIso } from './base.mjs';
import { out } from './base.mjs';
import { repo } from './repos.mjs';
import { requestGrant } from './dashboard/data.mjs';
import { requestPerson } from './dashboard/data.mjs';
import { rest } from './state.mjs';
import { runDir } from './state.mjs';
import { safeUploadName } from './hub/operator.mjs';
import { sha256 } from './lens.mjs';
import { threadsNeedGateway } from './hub/operator.mjs';
/* imports end */
// ===== failed owner actions: kept for the machine's operator =====
// Owner, 2026-12-12: "ensure the necessary error logging and tracing is in place". An owner action a
// dashboard or the hub refused or failed, an upload either refused, and a failure the page saw before
// or around a send (POST /api/action-failure, /operator/action-failure) are one JSON line each, so the
// operator sees what the owner only saw flash by. A dashboard's file is its run/action-failures.jsonl
// (listed in RUN_KNOWN); the hub's ~/.devteam/hub-<port>-action-failures.jsonl. Each line:
// { at, source: 'server' | 'page', by: 'owner' | 'member' | 'computer' | 'local', by_id?, port, repo,
// action, id?, thread?, question?, goal?, client?, status, error, cause?, stderr?, words_size?, files?,
// file_type?, page_at?, body_bytes? }. by: a request with a person (x-devteam-person) is a member's, with
// by_id a hash of their id (never a name or an email); one with only a computer's mark (x-devteam-grant)
// is the computer's; with neither it is the owner's on a box and local elsewhere.
// No text that came from the input is kept (failureScrub): whatever an error or stderr quotes is cut,
// in any quotes, since the kit quotes the values it refuses; then every run of FAILURE_RUN characters it
// shares with the body's strings, every short word of the owner's standing whole, and every file name
// and path. What is left is the kit's own words about it: result.note "[cut]" does not match ….
// A page's report carries no text of its own: a status, whose reason is the server's own line, or one of
// FAILURE_PAGE_SAID, and as its cause the id of the send it follows from.
// The file moves to .1 past 5 MB. Server lines with a 400 or 403, and a page's reports, are at most 30 a
// minute per sender and 120 a minute in all. Writing never fails or holds up the action: every error of
// its own is swallowed. Read with `devteam.mjs failures`; machine status counts the last 24 hours
// (failed-sends=).
export const ACTION_FAILURES_MAX = 5 * 1024 * 1024;
export const actionFailuresFile = () => path.join(runDir, 'action-failures.jsonl');
export const hubFailuresFile = () => path.join(os.homedir(), '.devteam', `hub-${HUB_PORT}-action-failures.jsonl`);
// the owner's words in a body, by key: for the size bucket, and for the short ones cut out whole
export const FAILURE_WORDS = ['text', 'answer', 'choice', 'notes', 'note', 'reason', 'rule', 'outcome', 'title', 'subject', 'result', 'value'];
export const FAILURE_RUN = 12;
// an id the kit or the page makes, in its exact shape: q-, t-, u-, d-, a-, o- or m- with a real day and time and
// its writer (a role, or a ticket this project has), g- (a goal), ot- (a thread with the operator), c-<hex> (a
// Send), pending-1. Anything else is not kept.
export const FAILURE_ROLES = ['owner', 'supervisor', 'responder', 'operator'];
export const failureWhen = (d, t) => {
  const at = Date.parse(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}.${t.slice(6)}Z`);
  return Number.isFinite(at) && new Date(at).toISOString().replace(/[-:.TZ]/g, '') === `${d}${t}` && d >= '20200101' && d <= '20991231';
};
export function failureWriter(w) {
  if (FAILURE_ROLES.includes(w)) return true;
  try { return logGet(w)?.type === 'ticket'; } catch { return false; }
}
export function failureId(v) {
  if (typeof v !== 'string' || v.length > 120) return undefined;
  if (/^c-[0-9a-f]{16,32}$/.test(v) || /^pending-\d{1,6}$/.test(v)) return v;
  let m = /^[qtudaom]-(\d{8})-(\d{9})-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(v);
  if (m) return failureWhen(m[1], m[2]) && failureWriter(m[3]) ? v : undefined;
  m = /^(?:g-(\d{8})-(\d{9})|ot-(\d{8})-(\d{9})-[0-9a-f]{6})$/.exec(v);
  return m && failureWhen(m[1] ?? m[3], m[2] ?? m[4]) ? v : undefined;
}
export const failureClean = (s) => String(s ?? '').replace(UNSAFE_TEXT_ALL, ' ');
export function failureIds(b) {
  if (!isObj(b)) return {};
  const o = {};
  const id = failureId(b.id);
  if (id) o.id = id;
  if (id && /^o?t-/.test(id)) o.thread = id;
  if (id && id.startsWith('g-')) o.goal = id;
  const q = id && id.startsWith('q-') ? id : typeof b.answering === 'string' ? failureId(b.answering.split(':')[0]) : undefined;
  if (q) o.question = q;
  for (const k of ['thread', 'question', 'goal']) if (!o[k] && failureId(b[k])) o[k] = b[k];
  if (failureId(b.client)) o.client = b.client;
  return o;
}
// every string in a value, however deep (no recursion: a body can nest thousands deep), and every key of its
// objects that is no plain field name; whatever its shape
export function failureStrings(v) {
  const acc = [];
  const todo = [v];
  while (todo.length) {
    const x = todo.pop();
    if (typeof x === 'string') { if (x.trim()) acc.push(x); } else if (Array.isArray(x)) { for (const y of x) todo.push(y); } else if (isObj(x)) for (const [k, y] of Object.entries(x)) { if (!/^[A-Za-z_][\w-]{0,39}$/.test(k)) acc.push(k); todo.push(y); }
  }
  return acc;
}
export const wordsSize = (n) => (n < 100 ? '<100B' : n < 500 ? '100-499B' : n < 2000 ? '500-1999B' : n < 10000 ? '2-10KB' : '10KB+');
// A file's type, only from this list of common ones; any other ending is "other" (an ending can be a word of the
// owner's: "John.Divorce"), and none is ''
export const FAILURE_FILE_TYPES = new Set(['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif', 'svg', 'bmp', 'tif', 'tiff', 'ico', 'avif', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'pages', 'numbers', 'key', 'csv', 'tsv', 'txt', 'md', 'json', 'yaml', 'yml', 'xml', 'html', 'htm', 'css', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'py', 'rb', 'go', 'rs', 'java', 'c', 'h', 'cpp', 'sh', 'sql', 'log', 'zip', 'gz', 'tgz', 'tar', 'rar', '7z', 'mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'eml', 'ics', 'vcf', 'epub', 'psd', 'ai', 'sketch', 'fig', 'ttf', 'otf', 'woff', 'woff2']);
export const fileExt = (name) => { const e = path.extname(String(name ?? '')).toLowerCase(); return !e || e === '.' ? '' : FAILURE_FILE_TYPES.has(e.slice(1)) ? e : 'other'; };
// One form for a message and for the words looked for in it, so neither an escape (\n, \u00e9, \"), a line
// break, a run of spaces nor a decomposed accent hides a match
export const failureFold = (s) => failureClean(String(s ?? '')
  .replace(/\\+u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\+x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\+[nrtbfv]/g, ' ').replace(/\\+(["'`/\\])/g, '$1'))
  .normalize('NFKC').replace(/\s+/g, ' ');
// upper and lower case alike, one unit for one unit, so positions hold
export const failureLower = (s) => { const l = s.toLowerCase(); return l.length === s.length ? l : s.replace(/[A-Z]+/g, (x) => x.toLowerCase()).replace(/[^\x00-\x7f]/g, (c) => { const x = c.toLowerCase(); return x.length === 1 ? x : c; }); };
// what is compared: lower case, and a hyphen or underscore as a space (my_plan, my-plan and my plan alike)
export const failureKey = (s) => failureLower(s).replace(/[-_]/g, ' ');
// Whatever s quotes, cut: "…", '…', `…`, “…”, „…“, ‘…’, «…», ‹…›. An apostrophe inside a word (wasn't, the
// box's) opens nothing. A quote that never closes is cut to the end, where the value was cut off.
export function failureUnquote(s) {
  const close = { '"': '"', "'": "'", '`': '`', '“': '”', '„': '“”', '‘': '’', '«': '»', '‹': '›' };
  const word = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  let o = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const ends = close[c];
    if (!ends || (c === "'" && (word(s[i - 1]) || (s[i + 1] === 's' && !word(s[i + 2]))))) { o += c; continue; }
    let j = i + 1;
    while (j < s.length && !(ends.includes(s[j]) && !((s[j] === "'" || s[j] === '’') && word(s[j + 1])))) j += s[j] === '\\' ? 2 : 1;
    o += j === i + 1 ? `${c}${s[j]}` : `${c}[cut]${s[j] ?? ''}`;
    i = j;
  }
  return o;
}
// The kit's own words in s, and none of the input's: words (every string of the body), short (strings cut whole
// wherever they stand as words, when under FAILURE_RUN: every string of the body), names (file names). Then its last max bytes, SCRUB_RULES, and paths.
export const FAILURE_ID_TOKENS = /(?<![\w-])(?:[a-z]{1,2}-\d{8}-\d{9}(?:-[a-z0-9]+)*|c-[0-9a-f]{16,32}|pending-\d{1,6})(?![\w-])/g;
export function failureScrub(s, { words = [], short = [], names = [] } = {}, max = 2000) {
  let t = failureFold(failureUnquote(String(s ?? '').slice(-65536)));
  const ext = (n) => `[file${fileExt(n) ? ` ${fileExt(n)}` : ''}]`;
  for (const n of [...new Set(names.map(failureFold))].sort((x, y) => y.length - x.length)) if (n.trim().length >= 3) t = t.split(n.trim()).join(ext(n));
  const low = failureKey(t);
  const hit = new Uint8Array(t.length);
  const runs = new Map();
  for (let i = 0; i + FAILURE_RUN <= low.length; i++) { const k = low.slice(i, i + FAILURE_RUN); const at = runs.get(k); if (at) at.push(i); else runs.set(k, [i]); }
  if (runs.size) {
    // the runs' first two characters, so a 4 MB body is mostly stepped over
    const starts = new Uint8Array(65536);
    const two = (x, i) => ((x.charCodeAt(i) * 31 + x.charCodeAt(i + 1)) & 65535);
    for (const k of runs.keys()) starts[two(k, 0)] = 1;
    for (const w of [...words, ...names]) {
      const f = failureKey(failureFold(w));
      for (let i = 0; i + FAILURE_RUN <= f.length; i++) {
        if (!starts[two(f, i)]) continue;
        const k = f.slice(i, i + FAILURE_RUN);
        const at = runs.get(k);
        if (at) { for (const j of at) hit.fill(1, j, j + FAILURE_RUN); runs.delete(k); }
      }
    }
  }
  const wordAt = (i) => i >= 0 && i < t.length && /[\p{L}\p{N}]/u.test(t[i]);
  const shorts = new Set(short.map((w) => failureKey(failureFold(w).trim())).filter((w) => w.length >= 2 && w.length < FAILURE_RUN));
  if (shorts.size) for (let i = 0; i < low.length; i++) {
    if (wordAt(i - 1) && wordAt(i)) continue;
    for (let n = FAILURE_RUN - 1; n >= 2; n--) if (i + n <= low.length && !(wordAt(i + n - 1) && wordAt(i + n)) && shorts.has(low.slice(i, i + n))) { hit.fill(1, i, i + n); break; }
  }
  // the kit's own ids stay (failureId: exact shapes only), whatever the body holds
  for (const m of t.matchAll(FAILURE_ID_TOKENS)) if (failureId(m[0])) hit.fill(0, m.index, m.index + m[0].length);
  // a run that stops inside a word takes the rest of it
  for (let i = 1; i < hit.length; i++) if (!hit[i] && hit[i - 1] && wordAt(i - 1) && wordAt(i)) hit[i] = 1;
  for (let i = hit.length - 2; i >= 0; i--) if (!hit[i] && hit[i + 1] && wordAt(i + 1) && wordAt(i)) hit[i] = 1;
  let o = '';
  for (let i = 0; i < t.length; i++) if (!hit[i]) o += t[i]; else if (!hit[i - 1]) o += '[cut]';
  t = o.trim();
  const b = Buffer.from(t, 'utf8');
  // a cut start may hold part of a token: up to the first space goes too
  if (b.length > max) t = `…${b.subarray(b.length - max).toString('utf8').replace(/^�+/, '').replace(/^\S*\s?/, '')}`;
  for (const [re, to] of SCRUB_RULES) t = t.replace(re, to);
  return t.replace(/(?<![\w.:-])(?:~|\.{1,2})?(?:\/[^\s/'"`<>()[\]{}]+)+\/([^\s/'"`<>()[\]{}]+)/g, (_, base) => ext(base));
}
// The promise checked on the line itself, after every cut: no run of FAILURE_CHECK characters of any string the
// request held (folded as the scrub folds them) is anywhere in what the line says. The kit's own ids are no
// owner's words, nor are the kit's own (failureKitWord), and a run with no letter or digit says nothing.
export const FAILURE_CHECK = 6;
export const FAILURE_WITHHELD = "[withheld: matched the owner's words]";
// A word the kit's own scripts use is no sign of a leak: a short shared run made only of such whole words ("the
// owner", "thread") says nothing (FAILURE_KIT_WORDS), while one with a digit, a longer one, or a part of any word
// the kit never uses (a name, "hunter2x"), is a run. The scripts beside this one are read once, without holding anything up (failureVocabLoad, before
// the first line is written), and each word looked up once; until they are read, no word is the kit's.
export let failureVocab = null;
export let failureVocabLoading = null;
export const failureVocabLoad = () => (failureVocabLoading ??= (async () => {
  let text = '';
  try { text = (await Promise.all((await fs.promises.readdir(here)).filter((f) => /\.m?js$/.test(f)).map((f) => fs.promises.readFile(path.join(here, f), 'utf8')))).join('\n').toLowerCase(); } catch {}
  failureVocab = { text, seen: new Map() };
})());
export const failureKitWord = (w) => {
  if (!failureVocab?.text) return false;
  if (!failureVocab.seen.has(w)) {
    const T = failureVocab.text;
    const letter = (c) => c !== undefined && /\p{L}/u.test(c);
    let found = false;
    for (let at = T.indexOf(w); at >= 0 && !found; at = T.indexOf(w, at + 1)) found = !letter(T[at - 1]) && !letter(T[at + w.length]);
    failureVocab.seen.set(w, found);
  }
  return failureVocab.seen.get(w);
};
// A run the line shares with a word, made only of the kit's own words, is no sign only while it is short: at most
// FAILURE_KIT_WORDS whole words, measured as far as the two go on agreeing (FAILURE_KIT_REACH characters each way
// at most; past that it is a leak). So "the owner" is the kit's, and "the owner asked for this thread" is a quote.
export const FAILURE_KIT_WORDS = 3;
export const FAILURE_KIT_REACH = 64;
export function failureLeaks(texts, words) {
  // each run of the line, with where it is
  const seen = new Map();
  for (const x of texts) {
    if (typeof x !== 'string') continue;
    const f = failureLower(failureFold(x)).replace(FAILURE_ID_TOKENS, (m) => (failureId(m) ? ' '.repeat(m.length) : m)).replace(/[-_]/g, ' ');
    for (let i = 0; i + FAILURE_CHECK <= f.length; i++) { const k = f.slice(i, i + FAILURE_CHECK); if (!seen.has(k)) seen.set(k, []); seen.get(k).push([f, i]); }
  }
  if (!seen.size) return false;
  const letter = (c) => c !== undefined && /\p{L}/u.test(c);
  // the run around a shared window (line f at i, word w at k), widened to whole words on the line's side
  const kitOnly = (f, i, w, k) => {
    let a = 0;
    while (a < FAILURE_KIT_REACH && i - a > 0 && k - a > 0 && f[i - a - 1] === w[k - a - 1]) a++;
    let b = FAILURE_CHECK;
    while (b < FAILURE_CHECK + FAILURE_KIT_REACH && i + b < f.length && k + b < w.length && f[i + b] === w[k + b]) b++;
    if (a === FAILURE_KIT_REACH || b === FAILURE_CHECK + FAILURE_KIT_REACH) return false;
    let from = i - a;
    while (letter(f[from - 1]) && letter(f[from])) from--;
    let to = i + b;
    while (letter(f[to - 1]) && letter(f[to])) to++;
    const ws = f.slice(from, to).match(/\p{L}+/gu) ?? [];
    return ws.length <= FAILURE_KIT_WORDS && ws.every((t) => t.length > 1 && failureKitWord(t));
  };
  for (const w of words) {
    if (failureId(w)) continue;
    const f = failureKey(failureFold(w));
    for (let k = 0; k + FAILURE_CHECK <= f.length; k++) {
      const key = f.slice(k, k + FAILURE_CHECK);
      const at = seen.get(key);
      if (!at || !/[\p{L}\p{N}]/u.test(key)) continue;
      if (/\p{N}/u.test(key) || !at.every(([line, i]) => kitOnly(line, i, f, k))) return true;
    }
  }
  return false;
}
// the words looked for: at most 64 KB a string and 256 KB in all; past that the line says nothing of what was
// said (FAILURE_WITHHELD), since it can't be checked
export const FAILURE_STRING_MAX = 64 * 1024;
export const FAILURE_WORDS_MAX = 256 * 1024;
// A message as the page is shown it: no warning line, no "devteam: " before each line, one line. A command's
// stderr that says no more than its error is not kept twice.
export const failurePlain = (s) => String(s ?? '').split('\n').filter((l) => l.trim() && !/^devteam: warning:/.test(l)).map((l) => l.replace(/^devteam: /, '')).join(' ').replace(/\s+/g, ' ').trim();
// Where a message too big to check was refused, kept only in this strict shape: field names the kit's own
// (FAILURE_KEYS and a review's rows), dotted, or a row's index; at least two parts, so a lone word is never one
export const FAILURE_PATH = /(?:^|\s)([a-z_]+(?:\.[a-z_]+|\[\d{1,6}\])+)(?=[\s:])/;
export const failurePath = (e) => {
  const m = FAILURE_PATH.exec(String(e ?? ''));
  return m && m[1].split(/[.[\]]/).filter((x) => x && !/^\d+$/.test(x)).every((x) => FAILURE_KEYS.has(x) || ['rows', 'row', 'v', 'question'].includes(x)) ? m[1] : undefined;
};
export function actionFailureLine(o, raw = null) {
  let b = null;
  let over = typeof raw === 'string' && raw.length > FAILURE_WORDS_MAX;
  if (typeof raw === 'string' && raw && !over) { try { b = JSON.parse(raw); } catch {} }
  const words = over ? [] : b !== null ? failureStrings(b) : typeof raw === 'string' && raw ? [raw] : [];
  const own = isObj(b) ? FAILURE_WORDS.flatMap((k) => failureStrings(b[k])) : [];
  const files = isObj(b) && Array.isArray(b.files) ? b.files : [];
  const names = [...files.flatMap((f) => (isObj(f) ? [f.name, f.path] : [f])), ...(o.scrub ?? [])].filter((x) => typeof x === 'string' && x).flatMap((n) => [n, safeUploadName(n)]);
  let total = 0;
  for (const w of [...words, ...names]) { total += w.length; if (w.length > FAILURE_STRING_MAX) over = true; }
  if (total > FAILURE_WORDS_MAX) over = true;
  const cut = { words, short: words, names };
  const said = own.join('\n');
  // a body too big to read for its words still gives its id, from its first 4 KB
  const head = over && typeof raw === 'string' ? /"id"\s*:\s*"([^"\\]{1,120})"/.exec(raw.slice(0, 4096))?.[1] : undefined;
  const rec = {
    at: nowIso(), source: o.source ?? 'server', by: o.by ?? 'local', ...(o.byId ? { by_id: o.byId } : {}), port: o.port ?? null, repo: o.repo ?? null,
    action: failureClean(o.action ?? '?').slice(0, 60),
    ...failureIds(over ? { id: head } : b), ...(o.ids ?? {}),
    status: Number.isInteger(o.status) ? o.status : null,
    // a message the kit made with none of the owner's words in it (kitSaid: a length, a field's name) is kept as it is
    error: o.error === null || o.error === undefined ? null : o.kitSaid ? failureClean(o.error).slice(0, 2000) : over ? FAILURE_WITHHELD : failureScrub(o.error, cut),
    ...(failureId(o.cause) ? { cause: o.cause } : {}),
    ...(o.stderr && !over && failurePlain(o.stderr) !== failurePlain(o.error) ? { stderr: failureScrub(o.stderr, cut) } : {}),
    ...(said ? { words_size: wordsSize(Buffer.byteLength(said)) } : over ? { words_size: wordsSize(Buffer.byteLength(raw ?? '')) } : {}),
    ...(isObj(b) && Array.isArray(b.files) ? { files: files.length } : Number.isInteger(o.files) ? { files: o.files } : {}),
    ...(o.fileType ? { file_type: o.fileType } : {}),
    ...(o.pageAt ? { page_at: o.pageAt } : {}),
    ...(Number.isInteger(o.bodyBytes) ? { body_bytes: o.bodyBytes } : {}),
    ...(o.limited ? { limited: true } : {}),
    ...(Number.isInteger(o.heldBack) && o.heldBack > 0 ? { held_back: o.heldBack } : {}),
  };
  if (typeof o.field === 'string' && (FAILURE_KEYS.has(o.field) || o.field === 'other')) rec.field = o.field;
  if (/^missing or invalid fields\b/.test(String(o.error ?? '')) && b !== null && !over) rec.shape = failureShape(b);
  if (o.kitSaid && !rec.stderr) { /* the kit's own words alone */ } else if (over && rec.error !== null) {
    rec.withheld = 'too-big';
    const where = failurePath(o.error);
    if (where) rec.where = where;
  } else if (failureLeaks([rec.error, rec.stderr], [...words, ...names])) {
    // what is kept: where it was (a leading field path) and the rule it broke, each only if it too is clean
    const e = String(rec.error ?? '');
    const where = /^([A-Za-z_][\w.[\]-]{0,80})\s/.exec(e)?.[1];
    const rule = / ((?:does not match|must be|is not one of|is none of|must match) [^"'`]{0,120})$/.exec(e)?.[1];
    rec.error = FAILURE_WITHHELD;
    delete rec.stderr;
    rec.withheld = 'matched';
    if (where && !failureLeaks([where], [...words, ...names])) rec.where = where;
    if (rule && !failureLeaks([rule], [...words, ...names])) rec.rule = rule;
  }
  return `${JSON.stringify(rec)}\n`;
}
// Who sent a request, for a line: a member by a hash of their id, else a computer by a hash of its
// grant's, else the owner on a box, local elsewhere
export function failureBy(req) {
  let p = null;
  let g = null;
  try { p = requestPerson(req); } catch {}
  try { g = requestGrant(req); } catch {}
  if (p && !p.bad) return { by: 'member', byId: sha256(String(p.id)).slice(0, 12) };
  if (p?.bad) return { by: 'member', byId: 'unreadable' };
  if (g) return { by: 'computer', byId: g.bad ? 'unreadable' : sha256(String(g.id)).slice(0, 12) };
  const browser = !!(req?.headers?.origin || req?.headers?.['sec-fetch-site']);
  return { by: threadsNeedGateway() && browser ? 'owner' : 'local', ...(browser ? {} : { bare: true }) };
}
// the limits a minute, per sender and in all, by file: server lines with a 400 or 403, and a page's reports
export const FAILURE_SENDER_RATE = 30;
export const FAILURE_ALL_RATE = 120;
export const failureTimes = new Map();
export function failureRateOk(key, max, now = Date.now()) {
  const t = (failureTimes.get(key) ?? []).filter((x) => now - x < 60000);
  const ok = t.length < max;
  if (ok) t.push(now);
  failureTimes.set(key, t);
  if (failureTimes.size > 2000) for (const [k, v] of failureTimes) if (!v.some((x) => now - x < 60000)) failureTimes.delete(k);
  return ok;
}
// the sender's own limit first, so one past it spends nothing of everyone's
export const failureSender = (req) => { const b = failureBy(req); return b.byId ?? `${b.bare ? 'bare:' : ''}${req?.socket?.remoteAddress ?? '?'}`; };
export const failureAllowed = (key, req) => failureRateOk(`${key}|from|${failureSender(req)}`, FAILURE_SENDER_RATE) && failureRateOk(`${key}|all`, FAILURE_ALL_RATE);
export const failureHeldBack = new Map();
// o.req: the request, for by and the limits
export function appendActionFailure(file, o, raw = null) {
  setImmediate(() => { failureVocabLoad().then(() => appendActionFailureNow(file, o, raw), () => appendActionFailureNow(file, o, raw)); });
}
// Past a sender's limit (failureAllowed), a refusal is not kept; a failure of the kit's own (a 5xx, or a command
// that failed: it has stderr) still is, collapsed: one line a minute for each action and status, the first
// marked limited, each later one saying how many it stands for (held_back); failures and the count fold them
export function appendActionFailureNow(file, o, raw = null) {
  try {
    const { bare, ...by } = o.req ? failureBy(o.req) : {};
    const extra = {};
    if (o.source !== 'page' && !failureAllowed(file, o.req)) {
      if (!(o.status >= 500 || o.stderr)) return;
      const k = `${file}|${o.action}|${o.status}`;
      const now = Date.now();
      const h = failureHeldBack.get(k);
      if (h && now - h.at < 60000) { h.n += 1; return; }
      failureHeldBack.set(k, { at: now, n: 0 });
      if (failureHeldBack.size > 500) for (const [x, v] of failureHeldBack) if (now - v.at >= 60000) failureHeldBack.delete(x);
      Object.assign(extra, { limited: true }, h?.n ? { heldBack: h.n } : {});
    }
    const line = actionFailureLine({ ...by, ...o, ...extra }, raw);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { if (fs.statSync(file).size > ACTION_FAILURES_MAX) fs.renameSync(file, `${file}.1`); } catch {}
    fs.appendFileSync(file, line);
  } catch {}
}
// what a throw after the command began says: it may have done its work already
export const ACTION_UNSURE = 'something failed after this was started, so it may or may not have been saved: reload the page and look before you send it again';
// The error a server sent the page, from the JSON (or text) it sent
export const sentError = (payload) => { try { const j = JSON.parse(String(payload)); if (isObj(j) && typeof j.error === 'string') return j.error; } catch {} return String(payload ?? '').slice(0, 2000); };
// A page's report of a failure it saw: exactly these keys, each within its bounds, or null. Nothing the
// page says in words is kept but one of FAILURE_PAGE_SAID, and that only with no status: where a server
// answered, its own line has the reason. An id, or a cause (the earlier send's id), of no known shape is dropped.
// at: when the page saw it, for a report it kept while the server was down and sends later (page_at)
export const PAGE_FAILURE_KEYS = new Set(['action', 'message', 'cause', 'status', 'id', 'thread', 'question', 'goal', 'client', 'files', 'at']);
export const FAILURE_PAGE_SAID = ['no answer from the server', 'not sent: the thread it was for was never started', 'the upload was cut off', 'the page failed before sending'];
export const FAILURE_PAGE_OTHER = 'a failure the page gave no known reason for';
// A body a check refused, described without a value: each top-level key the kit knows (any other is "other"),
// its JSON type and size; and the field the check refused, found by trying the action again with that field
// left out or set to a plain value of the kit's own (FAILURE_SAMPLES): the first that makes it pass
export const FAILURE_KEYS = new Set(['id', 'ids', 'text', 'title', 'subject', 'frame', 'files', 'client', 'shown', 'answering', 'spot', 'outcome', 'at', 'answer', 'choice', 'decline', 'notes', 'reason', 'note', 'kind', 'mode', 'op', 'autonomy', 'scope', 'slug', 'name', 'value', 'key', 'result', 'sha256', 'state', 'saved_at', 'grant', 'from_sources', 'values', 'digest', 'option', 'escape', 'link', 'message', 'status', 'cause', 'question', 'goal', 'thread']);
export const FAILURE_SAMPLES = { id: ['t-20260101-000000000-owner', 'q-20260101-000000000-supervisor', 'g-20260101-000000000', 'ot-20260101-000000000-abcdef'], text: ['x'], title: ['x'], answer: ['x'], notes: ['x'], reason: ['x'], note: ['x'], outcome: ['x'], files: [[]], client: [`c-${'0'.repeat(32)}`], choice: ['x', null] };
export function failureShape(b) {
  if (!isObj(b)) return { body: Array.isArray(b) ? 'array' : b === null ? 'null' : typeof b };
  const o = {};
  let other = 0;
  for (const [k, v] of Object.entries(b)) {
    if (!FAILURE_KEYS.has(k)) { other++; continue; }
    const type = Array.isArray(v) ? `array of ${v.length}` : v === null ? 'null' : typeof v;
    let n = 0;
    try { n = Buffer.byteLength(JSON.stringify(v) ?? ''); } catch {}
    o[k] = `${type} ${wordsSize(n)}`;
  }
  if (other) o.other = `${other} key${other === 1 ? '' : 's'}`;
  return o;
}
export function failureField(act, b) {
  if (!isObj(b) || typeof act !== 'function') return null;
  const ok = (x) => { try { const a = act(x); return Array.isArray(a) && a.every((y) => typeof y === 'string' && !y.includes('\0')); } catch { return false; } };
  for (const k of Object.keys(b)) { const c = { ...b }; delete c[k]; if (ok(c)) return FAILURE_KEYS.has(k) ? k : 'other'; }
  for (const [k, vs] of Object.entries(FAILURE_SAMPLES)) for (const v of vs) if (ok({ ...b, [k]: v })) return k;
  return null;
}
export const refusedFields = (field) => (field ? `missing or invalid fields: ${field}` : 'missing or invalid fields');
// the actions a page may report: the dashboard's and the hub's, by name; any other is kept as 'other'
export const FAILURE_ROUTES = ['secret', 'review-draft', 'review-answer', 'pane-answer', 'owner-setting', 'fleet-check', 'upload'];
export function failureAction(a) {
  if (FAILURE_ROUTES.includes(a)) return true;
  try { if (Object.hasOwn(HUB_ACTIONS, a)) return true; } catch {}
  try { return Object.hasOwn(dashboardActions().ACTIONS, a); } catch { return false; }
}
export function pageFailure(b) {
  if (!isObj(b) || Object.keys(b).some((k) => !PAGE_FAILURE_KEYS.has(k))) return null;
  if (typeof b.action !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(b.action)) return null;
  const given = (v) => v !== undefined && v !== null;
  if (given(b.status) && !(Number.isInteger(b.status) && b.status >= 100 && b.status <= 599)) return null;
  if (!given(b.status) && !(typeof b.message === 'string' && b.message)) return null;
  if (given(b.files) && !(Number.isInteger(b.files) && b.files >= 0 && b.files <= 100)) return null;
  if (given(b.at) && !(typeof b.at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/.test(b.at) && Math.abs(Date.now() - Date.parse(b.at)) < 7 * 86400000)) return null;
  const ids = {};
  for (const k of ['id', 'thread', 'question', 'goal', 'client']) if (failureId(b[k])) ids[k] = b[k];
  const error = given(b.status) ? null : FAILURE_PAGE_SAID.includes(b.message) ? b.message : FAILURE_PAGE_OTHER;
  return { action: failureAction(b.action) ? b.action : 'other', error, cause: failureId(b.cause) ?? null, status: b.status ?? null, ids, files: b.files ?? undefined, pageAt: b.at ?? undefined };
}
export const pageFailureRateOk = (file, req) => failureAllowed(`${file}|page`, req);
// The lines of a failures file (and its .1), oldest first, those at or after since (ms). Read from the
// end, 64 KB at a time, stopping at the first line older than since: a day's count reads only the day.
export function readActionFailures(file, since = -Infinity) {
  const rows = [];
  for (const f of [file, `${file}.1`]) {
    let fd;
    try { fd = fs.openSync(f, 'r'); } catch { continue; }
    let older = false;
    try {
      let pos = fs.fstatSync(fd).size;
      let rest = Buffer.alloc(0);
      while (pos > 0 && !older) {
        const n = Math.min(65536, pos);
        pos -= n;
        const buf = Buffer.alloc(n);
        fs.readSync(fd, buf, 0, n, pos);
        let chunk = Buffer.concat([buf, rest]);
        // the first line may be cut: keep it for the next read, unless this read reached the start
        const nl = pos > 0 ? chunk.indexOf(10) : -1;
        rest = nl >= 0 ? chunk.subarray(0, nl) : Buffer.alloc(0);
        if (nl >= 0) chunk = chunk.subarray(nl + 1);
        else if (pos > 0) { rest = chunk; continue; }
        const lines = chunk.toString('utf8').split('\n').filter((l) => l.trim()).reverse();
        for (const l of lines) {
          let o = null;
          try { o = JSON.parse(l); } catch {}
          if (!isObj(o)) continue;
          if (Date.parse(o.at) >= since) rows.push(o);
          else { older = true; break; }
        }
      }
    } finally { try { fs.closeSync(fd); } catch {} }
    if (older) break;
  }
  // (ISO times sort as strings; compared plainly, not by locale, for speed)
  return rows.sort((a, b) => { const x = String(a.at); const y = String(b.at); return x < y ? -1 : x > y ? 1 : 0; });
}
// failures [--since <iso>] [--json] [--hub]: this repo's failed owner actions (or, with --hub, the
// machine's hub's), newest last; a read, the operator's included. Writes nothing. Every field shown
// is one line, with no control, C1 or bidi character: a page's message can't move the terminal.
export const FAILURES_SHOWN = 200;
export function cmdFailures() {
  const sinceText = flagStr('since');
  const since = sinceText === undefined ? -Infinity : Date.parse(sinceText);
  if (Number.isNaN(since)) die(`failures: --since ${failureClean(sinceText)} is no time (an ISO time, such as 2026-12-12T09:00:00Z)`);
  // all are read: a late report's server line, or its cause, can be from before since
  const all = readActionFailures(flags.hub ? hubFailuresFile() : actionFailuresFile());
  const rows = all.filter((r) => !(Date.parse(r.at) < since));
  const clean = (v) => (typeof v === 'string' ? failureClean(v) : Array.isArray(v) ? v.map(clean) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [failureClean(k), clean(x)])) : v);
  if (flags.json) return out(JSON.stringify(rows.map(clean), null, 2));
  if (!rows.length) return out(`no failed owner actions${sinceText ? ` since ${failureClean(sinceText)}` : ''}`);
  const one = (v) => failureClean(v).replace(/\s+/g, ' ').trim();
  // a cause is the id of an earlier send: its own line's reason is shown with it, the server's before the page's
  // (the lines by Send id and id, read once)
  const byRef = new Map();
  for (const r of all) for (const k of new Set([r.client, r.id])) if (typeof k === 'string' && k) { const l = byRef.get(k); if (l) l.push(r); else byRef.set(k, [r]); }
  const reasonOf = (id) => { const l = byRef.get(id) ?? []; const r = l.find((x) => x.source === 'server') ?? l.find((x) => x.error || x.status); return r ? `: ${r.error ? one(r.error) : r.source === 'page' ? `the page saw a ${r.status}` : `the server answered ${r.status}`}` : ''; };
  const pairs = failurePairs(all);
  // the newest FAILURES_SHOWN of them, and how many came before
  const groups = failureGroups(rows, pairs);
  if (groups.length > FAILURES_SHOWN) out(`… and ${groups.length - FAILURES_SHOWN} more before these (--since or --json for them)`);
  for (const { r, last, n } of groups.slice(-FAILURES_SHOWN)) {
    const ids = ['thread', 'question', 'goal', 'id', 'client'].filter((k) => r[k] && !(k === 'id' && [r.thread, r.question, r.goal].includes(r.id))).map((k) => `${k}=${one(r[k])}`).join(' ');
    const said = r.error ? one(r.error) : pairs.has(r) ? `the page saw a ${r.status}; the server's own line (${one(pairs.get(r).at)}) has the reason` : `${r.status}${r.by === 'local' ? '' : ' from the gateway'}, no server line`;
    out(`${one(r.at)} ${one(r.source)} ${one(r.by ?? '?')}${r.by_id ? `:${one(r.by_id)}` : ''} ${one(r.action)} ${Number.isInteger(r.status) ? r.status : '-'}${n > 1 ? ` ×${n}${last !== r ? ` (the last at ${one(last.at)})` : ''}` : ''}${ids ? ` ${ids}` : ''}: ${said}${r.where || r.rule ? ` (${[r.where && `at ${one(r.where)}`, r.rule && one(r.rule)].filter(Boolean).join(', ')})` : ''}${r.cause ? ` (after ${one(r.cause)}${reasonOf(r.cause)})` : ''}${r.stderr && one(r.stderr) !== one(r.error) ? ` | stderr: ${one(r.stderr).slice(-300)}` : ''}`);
  }
  // a line whose message matched the owner's words keeps none of it: say how many, so a run of them is seen
  const held = rows.filter((r) => r.withheld).length;
  if (held) out(`${held} of these withheld their message (it matched the owner's words, or the request was too big to check): the action, status, ids and any field and rule above are what is known`);
}
// Which server line each page report is a copy of (page line → server line), each server line at most once:
// the same Send id and status; a Send id whose answer the page never got; else, where either has no Send id, the
// same action and status, and the same question, goal and id where the report has one, or a body cut off (413),
// which a page sees as no answer. All but the first within five minutes of when the page saw it (page_at: a report
// can come late; one Send's id and status match whenever the clocks say). A report left over is a failure no server has: a 502 or a
// 401 the gateway answered, an upload it refused, a request that never arrived.
export function failurePairs(rows) {
  const pairs = new Map();
  const taken = new Set();
  const WINDOW = 5 * 60000;
  // the server's lines, each time read once: by Send id, and by action and status, oldest first
  const byClient = new Map();
  const byAct = new Map();
  const add = (m, k, e) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); };
  // (and by action, status and each of question, goal and id it has, so a report about one looks only at its own)
  for (const s of rows) {
    if (s.source === 'page') continue;
    const t = Date.parse(s.at);
    const e = { s, t: Number.isFinite(t) ? t : Infinity };
    if (s.client) add(byClient, s.client, e);
    add(byAct, `${s.action}|${s.status}`, e);
    for (const k of ['question', 'goal', 'id']) if (s[k]) add(byAct, `${s.action}|${s.status}|${k}|${s[k]}`, e);
  }
  for (const l of [...byClient.values(), ...byAct.values()]) l.sort((x, y) => x.t - y.t);
  // a report is of when the page saw it, or of when it came (the page's clock may be off)
  const when = (p) => [...new Set([p.page_at, p.at].map((x) => Date.parse(x)).filter(Number.isFinite))];
  const near = (e, p) => when(p).some((w) => Math.abs(e.t - w) < WINDOW);
  const none = (p) => !Number.isInteger(p.status);
  // the same thing asked about: each of question, goal and id the report has (a pending- id is the page's own)
  const about = (s, p) => ['question', 'goal', 'id'].every((k) => !p[k] || /^pending-/.test(p[k]) || s[k] === p[k]);
  const take = (p, e) => { pairs.set(p, e.s); taken.add(e.s); };
  const pages = rows.filter((p) => p.source === 'page');
  // one Send, by its id and status: whenever the clocks say
  for (const p of pages) {
    if (!p.client) continue;
    const e = (byClient.get(p.client) ?? []).find((x) => !taken.has(x.s) && x.s.status === p.status);
    if (e) take(p, e);
  }
  // one Send whose answer the page never got
  for (const p of pages) {
    if (pairs.has(p) || !p.client || !none(p)) continue;
    const e = (byClient.get(p.client) ?? []).find((x) => !taken.has(x.s) && near(x, p));
    if (e) take(p, e);
  }
  // no Send id on one side: the same action and status (a body cut off, 413, for no answer), the same thing
  // asked about, and near in time: only the lines in the window are looked at. A server line that names nothing
  // (no question, goal, id, thread or Send id: a refusal before the body was read, such as a secret's, an Origin or
  // grant 403, a body cut off, bad JSON) is that report's whatever the report names; one that names another
  // question stays apart
  const bare = (s) => !['question', 'goal', 'id', 'thread', 'client'].some((k) => s[k]);
  const first = (l, p, ok, best) => {
    for (const w of when(p)) {
      let lo = 0;
      let hi = l.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid].t <= w - WINDOW) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < l.length && l[i].t < w + WINDOW && (!best || l[i].t < best.t); i++) {
        const e = l[i];
        if (!taken.has(e.s) && !(p.client && e.s.client) && ok(e.s)) { best = e; break; }
      }
    }
    return best;
  };
  for (const p of pages) {
    if (pairs.has(p)) continue;
    const ask = ['question', 'goal', 'id'].find((k) => p[k] && !/^pending-/.test(p[k]));
    const key = `${p.action}|${none(p) ? 413 : p.status}`;
    let best = first(byAct.get(`${key}${ask ? `|${ask}|${p[ask]}` : ''}`) ?? [], p, (s) => about(s, p), null);
    if (!best && ask) best = first(byAct.get(key) ?? [], p, bare, null);
    if (best) take(p, best);
  }
  return pairs;
}
// Lines that say the same (source, action, status, error, what it was about, Send id, paired or not) less than
// FAILURE_SAME_MS after the last of them are one, counted ×n (a refused autosave every 2 s is one failure, not
// hundreds); held_back adds the lines a limit collapsed. In order: [{ r: the first, last, n }]
export const FAILURE_SAME_MS = 10 * 60000;
export function failureGroups(rows, pairs = new Map()) {
  const out = [];
  const open = new Map();
  for (const r of rows) {
    const k = `${r.source}\0${r.action}\0${r.status}\0${r.error ?? ''}\0${r.id ?? r.thread ?? r.question ?? r.goal ?? ''}\0${r.client ?? ''}\0${pairs.has(r)}`;
    const t = Date.parse(r.at);
    const n = 1 + (Number.isInteger(r.held_back) && r.held_back > 0 ? r.held_back : 0);
    const g = open.get(k);
    if (g && t - g.t < FAILURE_SAME_MS) { g.n += n; g.t = t; g.last = r; continue; }
    const ng = { r, last: r, n, t };
    open.set(k, ng);
    out.push(ng);
  }
  return out;
}
// How many failed owner actions a failures file holds from the last 24 hours, each once (failurePairs); null
// when it can't be read
export function failedSendsCount(file, now = Date.now()) {
  try {
    // a day more is read, for the server lines of reports that came late
    const all = readActionFailures(file, now - 48 * 3600000);
    const pairs = failurePairs(all);
    return failureGroups(all.filter((r) => Date.parse(r.at) >= now - 24 * 3600000 && !pairs.has(r))).length;
  } catch { return null; }
}
