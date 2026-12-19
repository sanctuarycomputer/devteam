// live-view@1's fake (test/contracts/live-view.md §13): a dashboard that serves the contract's views from
// a fixture, with the position, the age, the fake log's own position, a failing route and the prompts
// settable, for the tests of the page, the hub and the measures; and the contract's rules as functions a
// consumer may test its own code against. Node built-ins only.
//
// Not a dashboard: no log, no build, no overlay, no sampler. Its "log" is a position the test sets
// (set({ log })), and every answer is the fixture's with the contract's fields laid over it.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMITS = Object.freeze({
  staleMs: 15000, greyMs: 90000, batchBytes: 2048, batchEveryMs: 30000, batchesPerMinute: 120, samplesMax: 50,
  waitMs: 25000, waits: 8, retry: 3, frameHoldMs: 30000, cacheLineBytes: 2048, cacheIdsMax: 50, digestMax: 64,
});
export const KINDS = Object.freeze([
  'inbox', 'hello', 'threads', 'recent', 'data', 'hub-counts', 'prompt', 'samples',
  'live-prompts', 'live-samples', 'live-refresh', 'live-agree', 'live-memory',
]);
export const CACHE_KINDS = Object.freeze(['live-prompts', 'live-samples', 'live-refresh', 'live-agree', 'live-memory']);
export const SURFACES = Object.freeze(['inbox-list', 'inbox-count', 'thread-card', 'hub-tab']);
export const ROUTES = Object.freeze(['/api/inbox', '/api/hello', '/api/threads', '/api/recent', '/api/data']);
export const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'live-view');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export const isTime = (v) => typeof v === 'string' && TIME.test(v) && new Date(v).toISOString() === v;
export const isSha = (v) => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v);
export const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isDigest = (v) => typeof v === 'string' && /^[0-9a-f]+$/.test(v) && v.length <= LIMITS.digestMax;
const isBoolOrNull = (v) => v === null || typeof v === 'boolean';
const ms = (t) => Date.parse(t);
const bytes = (v) => Buffer.byteLength(typeof v === 'string' ? v : JSON.stringify(v));
// A batch's size as sent: its compact JSON (§11).
export const batchBytes = (batch) => bytes(batch);

// Each check pushes `<path>: <why>`; a missing key is "missing", so a removed field always says so.
function need(o, key, ok, why, errs, at = '') {
  if (!isObj(o) || !Object.hasOwn(o, key)) { errs.push(`${at}${key}: missing`); return false; }
  if (!ok(o[key])) { errs.push(`${at}${key}: ${why}`); return false; }
  return true;
}
// §2, §3: the position and the age, at the top level of every view.
function positionErrors(o, errs, at = '') {
  need(o, 'pos', isCount, 'not a whole number 0 or more', errs, at);
  need(o, 'main', (v) => v === null || isSha(v), 'not a sha or null', errs, at);
  need(o, 'as_of', isTime, 'not a time', errs, at);
  need(o, 'stale', (v) => typeof v === 'boolean', 'not a boolean', errs, at);
  need(o, 'newest_at', (v) => v === null || isTime(v), 'not a time or null', errs, at);
}
// §8: a prompt's record, wherever it is served.
function promptErrors(p, errs, at = '') {
  if (!isObj(p)) { errs.push(`${at || 'prompt'}: not an object`); return; }
  need(p, 'digest', isDigest, `not 1 to ${LIMITS.digestMax} hex characters`, errs, at);
  const f = need(p, 'first_seen', isTime, 'not a time', errs, at);
  const s = need(p, 'shown_at', isTime, 'not a time', errs, at);
  const c = need(p, 'cleared_at', (v) => v === null || isTime(v), 'not a time or null', errs, at);
  if (f && s && ms(p.shown_at) - ms(p.first_seen) < 2000) errs.push(`${at}shown_at: less than 2 s after first_seen (two looks)`);
  if (s && c && p.cleared_at !== null && ms(p.cleared_at) < ms(p.shown_at)) errs.push(`${at}cleared_at: before shown_at`);
}
const promptList = (list, errs, at) => {
  if (!Array.isArray(list)) { errs.push(`${at}: not a list`); return; }
  list.forEach((p, i) => promptErrors(p, errs, `${at}[${i}].`));
};
// §11: one sample, strict (an input: nothing but its own fields).
const SAMPLE_KEYS = ['at', 'surface', 'lag_ms', 'agree', 'marked', 'prompt'];
function sampleErrors(s, errs, at, keys = SAMPLE_KEYS) {
  if (!isObj(s)) { errs.push(`${at}: not an object`); return; }
  for (const k of Object.keys(s)) if (!keys.includes(k)) errs.push(`${at}${k}: not a field here`);
  if (keys.includes('at')) need(s, 'at', isTime, 'not a time', errs, at);
  need(s, 'surface', (v) => SURFACES.includes(v), `not one of ${SURFACES.join(', ')}`, errs, at);
  need(s, 'lag_ms', (v) => v === null || isCount(v), 'not a whole number or null', errs, at);
  need(s, 'agree', isBoolOrNull, 'not a boolean or null', errs, at);
  need(s, 'marked', isBoolOrNull, 'not a boolean or null', errs, at);
  if (need(s, 'prompt', (v) => v === null || isObj(v), 'not an object or null', errs, at) && s.prompt !== null) {
    const p = s.prompt;
    for (const k of Object.keys(p)) if (!['digest', 'event', 'at'].includes(k)) errs.push(`${at}prompt.${k}: not a field here`);
    need(p, 'digest', isDigest, 'not a digest', errs, `${at}prompt.`);
    need(p, 'event', (v) => v === 'drawn' || v === 'gone', 'not drawn or gone', errs, `${at}prompt.`);
    need(p, 'at', isTime, 'not a time', errs, `${at}prompt.`);
  }
}
const countOf = (o, key, errs, at = '') => need(o, key, isCount, 'not a whole number 0 or more', errs, at);
const idList = (o, key, errs, max = Infinity) => need(o, key, (v) => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'string' && x.length > 0), `not a list of ids${max < Infinity ? ` (at most ${max})` : ''}`, errs);
const withIds = (o, key, errs, extra) => need(o, key, (v) => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string' && x.id.length > 0 && (!extra || extra(x))), 'not a list of objects with an id', errs);

const SHAPES = {
  // §5
  inbox(o, errs) {
    need(o, 'v', (v) => v === 1, 'not 1', errs);
    positionErrors(o, errs);
    if (need(o, 'build', isObj, 'not an object', errs)) {
      need(o.build, 'pos', isCount, 'not a whole number 0 or more', errs, 'build.');
      need(o.build, 'main', (v) => v === null || isSha(v), 'not a sha or null', errs, 'build.');
      need(o.build, 'as_of', isTime, 'not a time', errs, 'build.');
    }
    const q = withIds(o, 'questions', errs, (x) => typeof x.placed === 'boolean');
    const l = withIds(o, 'lessons', errs);
    if (countOf(o, 'count', errs) && q && l && o.count !== o.questions.length + o.lessons.length) errs.push('count: not questions plus lessons');
  },
  // §6 (hello's other fields are today's and are not read here)
  hello(o, errs) {
    // before a count's source has answered once, it and its age are null, and so is inbox (§6)
    const AGES = ['questions_as_of', 'prompts_as_of', 'threads_as_of'];
    const pe = [];
    positionErrors(o, pe);
    for (const e of pe) if (!(e.startsWith('as_of:') && o.as_of === null && AGES.every((k) => o[k] === null))) errs.push(e);
    const n = ['inbox', 'questions', 'prompts'].map((k) => need(o, k, (v) => v === null || isCount(v), 'not a whole number 0 or more, or null', errs)).every(Boolean);
    const starting = n && (o.questions === null || o.prompts === null);
    if (starting && o.inbox !== null) errs.push('inbox: not null while questions or prompts is');
    if (n && !starting && o.inbox !== o.questions + o.prompts) errs.push('inbox: not questions plus prompts');
    const ages = AGES.map((k) => need(o, k, (v) => v === null || isTime(v), 'not a time or null', errs)).every(Boolean);
    if (n && ages) for (const k of ['questions', 'prompts']) if ((o[k] === null) !== (o[`${k}_as_of`] === null)) errs.push(`${k}_as_of: null exactly when ${k} is`);
    need(o, 'child_as_of', (v) => v === null || isTime(v), 'not a time or null', errs);
    const set = ages ? AGES.map((k) => o[k]).filter((t) => t !== null) : [];
    if (set.length && isTime(o.as_of) && o.as_of !== oldest(set)) errs.push('as_of: not the oldest of the three counts\' ages');
    if (Object.hasOwn(o, 'prompt_sessions')) promptList(o.prompt_sessions, errs, 'prompt_sessions');
    if (Object.hasOwn(o, 'supervisor_question') && o.supervisor_question !== null) promptErrors(o.supervisor_question, errs, 'supervisor_question.');
  },
  // §7
  threads(o, errs) {
    positionErrors(o, errs);
    need(o, 'supervisor', isObj, 'not an object', errs);
    need(o, 'threads', Array.isArray, 'not a list', errs);
    if (isObj(o.supervisor)) {
      if (Object.hasOwn(o.supervisor, 'prompts')) promptList(o.supervisor.prompts, errs, 'supervisor.prompts');
      if (Array.isArray(o.supervisor.prompts) && o.supervisor.prompts.length === 0) errs.push('supervisor.prompts: an empty list (left out when no prompt is up)');
      if (o.supervisor.question != null) promptErrors(o.supervisor.question, errs, 'supervisor.question.');
    }
  },
  recent(o, errs) {
    positionErrors(o, errs);
    need(o, 'recent', (v) => v === 1, 'not 1', errs);
    need(o, 'events', Array.isArray, 'not a list', errs);
  },
  data(o, errs) { positionErrors(o, errs); },
  // §9
  'hub-counts'(o, errs) {
    need(o, 'devteam', (v) => v === 'hub-counts', 'not hub-counts', errs);
    const n = ['inbox', 'questions', 'prompts'].map((k) => countOf(o, k, errs)).every(Boolean);
    if (n && o.inbox !== o.questions + o.prompts) errs.push('inbox: not questions plus prompts');
    if (need(o, 'threads', isObj, 'not an object', errs)) for (const k of ['you', 'waiting', 'ready']) countOf(o.threads, k, errs, 'threads.');
    need(o, 'pos', isCount, 'not a whole number 0 or more', errs);
    need(o, 'main', (v) => v === null || isSha(v), 'not a sha or null', errs);
    need(o, 'as_of', isTime, 'not a time', errs);
    need(o, 'held', (v) => typeof v === 'boolean', 'not a boolean', errs);
  },
  prompt(o, errs) { promptErrors(o, errs); },
  // §11
  samples(o, errs) {
    if (!isObj(o)) { errs.push('batch: not an object'); return; }
    for (const k of Object.keys(o)) if (!['v', 'samples'].includes(k)) errs.push(`${k}: not a field here`);
    need(o, 'v', (v) => v === 1, 'not 1', errs);
    if (need(o, 'samples', (v) => Array.isArray(v) && v.length >= 1 && v.length <= LIMITS.samplesMax, `not a list of 1 to ${LIMITS.samplesMax}`, errs)) o.samples.forEach((s, i) => sampleErrors(s, errs, `samples[${i}].`));
    if (batchBytes(o) > LIMITS.batchBytes) errs.push(`batch: ${batchBytes(o)} bytes, over ${LIMITS.batchBytes}`);
  },
  // §12, a line each
  'live-prompts'(o, errs) {
    need(o, 'at', isTime, 'not a time', errs);
    if (!need(o, 'event', (v) => ['shown', 'cleared', 'backoff'].includes(v), 'not shown, cleared or backoff', errs)) return;
    if (o.event === 'backoff') { for (const k of ['pass_ms', 'panes', 'every_ms']) countOf(o, k, errs); return; }
    need(o, 'digest', isDigest, 'not a digest', errs);
    need(o, 'first_seen', isTime, 'not a time', errs);
    need(o, 'shown_at', isTime, 'not a time', errs);
    if (o.event === 'cleared') { need(o, 'cleared_at', isTime, 'not a time', errs); need(o, 'stayed', (v) => typeof v === 'boolean', 'not a boolean', errs); }
  },
  'live-samples'(o, errs) {
    need(o, 'at', isTime, 'not a time', errs);
    need(o, 'from', (v) => v === 'page' || v === 'hub', 'not page or hub', errs);
    need(o, 'drawn_at', isTime, 'not a time', errs);
    const s = { ...o };
    for (const k of ['v', 'at', 'from', 'drawn_at']) delete s[k];
    sampleErrors(s, errs, '', SAMPLE_KEYS.filter((k) => k !== 'at'));
  },
  'live-refresh'(o, errs) {
    need(o, 'what', (v) => v === 'hello' || v === 'data', 'not hello or data', errs);
    const a = need(o, 'start', isTime, 'not a time', errs);
    const b = need(o, 'end', isTime, 'not a time', errs);
    if (a && b && ms(o.end) < ms(o.start)) errs.push('end: before start');
    need(o, 'outcome', (v) => ['ok', 'failed', 'killed'].includes(v), 'not ok, failed or killed', errs);
    countOf(o, 'ms', errs);
  },
  'live-agree'(o, errs) {
    need(o, 'at', isTime, 'not a time', errs);
    if (need(o, 'build', isObj, 'not an object', errs)) {
      need(o.build, 'pos', isCount, 'not a whole number 0 or more', errs, 'build.');
      need(o.build, 'main', (v) => v === null || isSha(v), 'not a sha or null', errs, 'build.');
    }
    countOf(o, 'compared', errs);
    idList(o, 'mismatch', errs, LIMITS.cacheIdsMax);
    idList(o, 'unseen', errs, LIMITS.cacheIdsMax);
    if (Object.hasOwn(o, 'more') && o.more !== true) errs.push('more: not true');
  },
  'live-memory'(o, errs) {
    need(o, 'at', isTime, 'not a time', errs);
    for (const k of ['heap', 'rss', 'overlay_bytes', 'sampler_bytes']) countOf(o, k, errs);
  },
};

// Every way `value` breaks the shape of `kind` (§5 to §12); [] when it is one.
export function shapeErrors(kind, value) {
  if (!Object.hasOwn(SHAPES, kind)) return [`kind: ${kind} is not a kind of live-view@1`];
  if (!isObj(value)) return [`${kind}: not an object`];
  const errs = [];
  if (CACHE_KINDS.includes(kind)) {
    need(value, 'v', (v) => v === 1, 'not 1', errs);
    if (bytes(value) > LIMITS.cacheLineBytes) errs.push(`line: ${bytes(value)} bytes, over ${LIMITS.cacheLineBytes}`);
  }
  SHAPES[kind](value, errs);
  return errs;
}

// The oldest of some times (§6's as_of).
export const oldest = (times) => times.reduce((a, b) => (ms(b) < ms(a) ? b : a));

// §3: whether a view says it is stale, given the log's own position now.
export function isStale(view, log, now = Date.now()) {
  if (view.refreshFailed) return true;
  const at = view.pos === log.pos && view.main === log.main;
  return !at && now - ms(view.as_of) > LIMITS.staleMs;
}

// §9: the counts a hub tab shows, from the frame's post (with `received`, when it arrived, in ms) and
// hello's answer; either may be null. A new answer (one of §9's or §6's shape) beats an old peer's; one
// that breaks the shape is taken as an old peer's.
export function hubCounts(frame, hello, now = Date.now()) {
  const f = isObj(frame) && shapeErrors('hub-counts', (({ received: _r, ...x }) => x)(frame)).length === 0 ? frame : null;
  const h = isObj(hello) && shapeErrors('hello', hello).length === 0 && isCount(hello.questions) && isCount(hello.prompts) ? hello : null;
  if (f || h) {
    const pick = f && (!h || ms(f.as_of) > ms(h.as_of)) ? ['frame', f] : ['hello', h];
    return { from: pick[0], red: pick[1].questions, amber: pick[1].prompts, as_of: pick[1].as_of };
  }
  // both old peers: today's rule, the frame's post for 30 s from its arrival, then the list's
  if (isObj(frame) && isCount(frame.inbox) && now - frame.received < LIMITS.frameHoldMs) return { from: 'frame', red: frame.inbox, amber: null, as_of: null };
  if (isObj(hello) && isCount(hello.inbox)) return { from: 'hello', red: hello.inbox, amber: null, as_of: null };
  return { from: null, red: null, amber: null, as_of: null };
}

// §10: a hub tab's age beside its counts: no text at 15 s or under, "20 s" under a minute, then whole
// minutes rounded down; grey past 90 s.
export function tabAge(asOf, now = Date.now()) {
  const age = now - ms(asOf);
  if (!(age > LIMITS.staleMs)) return { text: null, grey: false };
  const text = age < 60000 ? `${Math.floor(age / 1000)} s` : `${Math.floor(age / 60000)} min`;
  return { text, grey: age > LIMITS.greyMs };
}

// The fixture the fake serves: each route's answer, from test/fixtures/live-view/<name>.json.
export function loadFixture(dir = FIXTURES) {
  const read = (n) => JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8'));
  return { inbox: read('inbox'), hello: read('hello'), threads: read('threads'), recent: read('recent'), data: read('data') };
}

const etagOf = (route, body) => {
  const { as_of: _a, questions_as_of: _q, prompts_as_of: _p, threads_as_of: _t, ...rest } = body;
  return `"${crypto.createHash('sha256').update(`${route}|${JSON.stringify(rest)}`).digest('hex').slice(0, 24)}"`;
};
const nowIso = (now) => new Date(now()).toISOString();

// Start the fake on an OS-chosen loopback port. `fixture` is loadFixture()'s shape; `now` the clock;
// `waitMs` hello's wait (25 s by the contract, shorter in a test). Returns { url, port, set, state,
// samples, close }. set(patch) takes any of:
//   pos, main     the views' position              log      the fake log's own { pos, main }
//   as_of         the views' age (a time)          ages     hello's { questions_as_of, prompts_as_of, threads_as_of }
//   refreshFailed the last refresh failed          fail     { '<route>': <status> } answers that route so
//   prompts       a list of prompt records (§8), or null before the sampler's first pass
//   questions     hello's questions count, or null before the first Inbox read
export async function startLiveViewFake({ fixture = loadFixture(), now = () => Date.now(), waitMs = LIMITS.waitMs } = {}) {
  const fx = JSON.parse(JSON.stringify(fixture));
  const state = {
    pos: fx.inbox.pos, main: fx.inbox.main, as_of: nowIso(now), log: { pos: fx.inbox.pos, main: fx.inbox.main },
    ages: {}, refreshFailed: false, fail: {}, prompts: fx.hello.prompt_sessions ?? [], questions: fx.hello.questions,
  };
  const samples = [];
  const batchTimes = [];
  const waiting = new Set();

  const stale = () => isStale(state, state.log, now());
  const live = (base) => ({ ...base, pos: state.pos, main: state.main, as_of: state.as_of, stale: stale() });
  function body(route) {
    if (route === '/api/inbox') return live(fx.inbox);
    if (route === '/api/threads') {
      // supervisor.prompts is present only when a prompt is up, as today's route sends it (§7)
      const { prompts: _p, ...supervisor } = fx.threads.supervisor;
      return live({ ...fx.threads, supervisor: state.prompts?.length ? { ...supervisor, prompts: state.prompts } : supervisor });
    }
    if (route === '/api/recent') return live(fx.recent);
    if (route === '/api/data') return live(fx.data);
    // a count set to null is one whose source hasn't answered yet (§6)
    const ages = { questions_as_of: state.questions === null ? null : state.as_of, prompts_as_of: state.prompts === null ? null : state.as_of, threads_as_of: state.as_of, ...state.ages };
    const prompts = state.prompts === null ? null : state.prompts.length;
    const set = Object.values(ages).filter((t) => t !== null);
    const asOf = set.length ? oldest(set) : null;
    // hello's stale reads the as_of it serves, the oldest of its counts' ages (§3)
    const helloStale = asOf === null ? state.refreshFailed : isStale({ ...state, as_of: asOf }, state.log, now());
    return { ...live(fx.hello), questions: state.questions, prompts, inbox: state.questions === null || prompts === null ? null : state.questions + prompts, prompt_sessions: state.prompts ?? [], ...ages, as_of: asOf, stale: helloStale };
  }
  const heads = (b, etag) => ({ etag, 'cache-control': 'private, no-cache', 'x-devteam-pos': String(b.pos), ...(b.main ? { 'x-devteam-main': b.main } : {}), ...(b.as_of ? { 'x-devteam-as-of': b.as_of } : {}) });
  function answer(res, route, ifNoneMatch) {
    const b = body(route);
    const tag = etagOf(route, b);
    if (ifNoneMatch === tag) { res.writeHead(304, heads(b, tag)); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json', ...heads(b, tag) });
    return res.end(JSON.stringify(b));
  }
  const counts = () => { const b = body('/api/hello'); return `${b.questions}|${b.inbox}|${b.prompts}`; };
  const wake = () => {
    const c = counts();
    for (const w of [...waiting]) if (w.counts !== c) { waiting.delete(w); clearTimeout(w.timer); answer(w.res, '/api/hello', null); }
  };
  const send = (res, status, obj, extra = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...extra }); res.end(JSON.stringify(obj)); };

  function sample(req, res) {
    const origin = req.headers.origin;
    const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    if (origin !== undefined ? origin !== `http://${req.headers.host}` : !loopback) return send(res, 403, { error: 'not from this dashboard' });
    if (String(req.headers['content-type'] ?? '').split(';')[0].trim() !== 'application/json') return send(res, 415, { error: 'not JSON' });
    if (Number(req.headers['content-length']) > LIMITS.batchBytes) { res.setHeader('connection', 'close'); req.resume(); return send(res, 413, { error: 'over 2 KB' }); }
    const chunks = [];
    let n = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      n += c.length;
      if (n > LIMITS.batchBytes) { over = true; res.setHeader('connection', 'close'); send(res, 413, { error: 'over 2 KB' }); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      let batch;
      try { batch = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'not JSON' }); }
      const errs = shapeErrors('samples', batch);
      if (errs.length) return send(res, 400, { error: errs[0] });
      const t = now();
      while (batchTimes.length && t - batchTimes[0] >= 60000) batchTimes.shift();
      if (batchTimes.length >= LIMITS.batchesPerMinute) return send(res, 429, { error: 'too many batches' });
      batchTimes.push(t);
      for (const s of batch.samples) samples.push({ v: 1, at: nowIso(now), from: origin === undefined ? 'hub' : 'page', drawn_at: s.at, surface: s.surface, lag_ms: s.lag_ms, agree: s.agree, marked: s.marked, prompt: s.prompt });
      res.writeHead(204);
      return res.end();
    });
  }

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://fake');
    if (u.pathname === '/api/live-sample') return req.method === 'POST' ? sample(req, res) : send(res, 405, { error: 'POST only' });
    if (req.method !== 'GET' || !ROUTES.includes(u.pathname)) return send(res, 404, { error: 'not here' });
    // same-origin reads only, as /api/threads and /api/recent today (§5)
    const site = req.headers['sec-fetch-site'];
    if (u.pathname !== '/api/hello' && u.pathname !== '/api/data' && site !== undefined && site !== 'same-origin') return send(res, 403, { error: "not for another site's page" });
    if (state.fail[u.pathname]) return send(res, state.fail[u.pathname], { error: 'the fake was told to fail' });
    if (u.pathname === '/api/hello' && u.searchParams.has('wait')) {
      const tag = etagOf('/api/hello', body('/api/hello'));
      if (u.searchParams.get('wait') !== tag) return answer(res, '/api/hello', null);
      if (waiting.size >= LIMITS.waits) return send(res, 429, { retry: LIMITS.retry }, { 'retry-after': String(LIMITS.retry) });
      const w = { res, counts: counts() };
      w.timer = setTimeout(() => { waiting.delete(w); answer(res, '/api/hello', tag); }, waitMs);
      waiting.add(w);
      res.on('close', () => { if (waiting.delete(w)) clearTimeout(w.timer); });
      return undefined;
    }
    return answer(res, u.pathname, req.headers['if-none-match']);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`, port, state, samples,
    waiting: () => waiting.size,
    set(patch) {
      for (const [k, v] of Object.entries(patch)) state[k] = v;
      wake();
    },
    close: () => new Promise((resolve) => {
      for (const w of waiting) clearTimeout(w.timer);
      waiting.clear();
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}
