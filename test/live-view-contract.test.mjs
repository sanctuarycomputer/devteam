// live-view@1 (test/contracts/live-view.md): the contract states what the design's contract section sets
// (C1 to C4, which read the document's own words); every fixture matches its shape, and a broken copy of
// each is refused (C5 to C7); the fake serves the views from a fixture and keeps the contract's rules
// (C8 to C13); the hub's and the tab's rules (C14); the cache files' line shapes (C15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  LIMITS, KINDS, CACHE_KINDS, ROUTES, FIXTURES, shapeErrors, isStale, hubCounts, tabAge, batchBytes, loadFixture, startLiveViewFake,
} from './lib/live-view-fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const contract = () => fs.readFileSync(path.join(here, 'contracts', 'live-view.md'), 'utf8');
const has = (text, needle) => assert.ok(text.includes(needle), `the contract says ${JSON.stringify(needle)}`);
// The text from the `## ` heading naming `word` to the next `## ` heading.
function section(md, word) {
  const hit = md.split(/^## /m).filter((p) => p.split('\n', 1)[0].includes(word));
  assert.equal(hit.length, 1, `one ## section names ${word}`);
  return hit[0];
}
const all = (md, word, needles) => { const s = section(md, word); for (const n of needles) has(s, n); };

test('C1: the position, its age and staleness', () => {
  const md = contract();
  has(md, 'live-view@1');
  all(md, 'versioning', ['`v: 1`', 'Additive changes keep it', '`live-view@2`', 'treats an answer that breaks its shape as a failed read']);
  all(md, 'The position', [
    '`pos`', '`main`', 'byte total', '`run/log/*.jsonl`', '**the plan logs (`plan-*-YYYY-MM.jsonl`) included**', 'Only the top level', '`run/log/outside/`', 'excluded',
    'compared for **equality only**', '**again from the start**', 'inode changed', 'decided by `as_of`',
  ]);
  all(md, 'Age and staleness', [
    '`as_of`', '**log-derived fields only**', "hello's `child_as_of`", '**re-stamped**', 'at least once a minute',
    'the re-stamp happens **after** that recomputation', '`stale`', 'more than 15 s old', 'its last refresh failed', '**the one the view serves**', '`newest_at`',
  ]);
});

test('C2: the headers, the 304 and /api/inbox', () => {
  const md = contract();
  all(md, 'Headers and 304', [
    '`x-devteam-pos`', '`x-devteam-main`', '`x-devteam-as-of`', '**absent when `as_of` is null**', 'on a **304 too**', '`x-devteam-stale` **keeps today\'s meaning**',
    'a failed or late build', 'If-None-Match', 'does **not** include `as_of`', '**changes when `stale` does**', 'On all five routes', "hello's `questions_as_of`, `prompts_as_of` and `threads_as_of`", '**An error answer carries none of them**',
  ]);
  all(md, '/api/inbox', ['`sec-fetch-site` other than `same-origin`: 403', 'a question from the build has `placed: true`', '"v": 1', '"build": { "pos", "main", "as_of" }', '**`placed: false`**', '`ownerLesson`', '`questions.length + lessons.length`', 'Prompts are **not** in it']);
});

test('C3: hello: its counts, their ages and the wait', () => {
  const md = contract();
  all(md, '/api/hello', [
    '**`inbox` exactly as today**', "the gateway's push", '`questions`', '`prompts`', '`inbox` is always `questions + prompts`',
    '`questions_as_of`', '`prompts_as_of`', '`threads_as_of`', '`child_as_of`', "**the oldest of the three counts' ages**",
    '`child_as_of` stands apart', '/api/hello?wait=<etag>`', '**a change of the counts**', '**25 s**', 'At most **8**', '**a ninth**', '`{ "retry": 3 }`', '`retry-after: 3`', "**before a count's source has answered once**", '`child_as_of` is null until the first child run',
  ]);
  all(md, '/api/threads, /api/recent and /api/data', ['`pos`, `main`, `as_of`, `stale` and `newest_at`', 'keep their shapes', '**`supervisor.prompts` present only when a prompt is up**']);
});

test('C4: prompts, hub counts, age on screen, samples and the caches', () => {
  const md = contract();
  all(md, 'Prompts', ['`digest`', '`first_seen`', '`shown_at`', '`cleared_at`', 'No pane text']);
  all(md, 'Hub counts', [
    '"devteam": "hub-counts"', '"held"', '**newest answer the page has**', '`held: true`', '**whichever has the later `as_of`**',
    'equal times take hello\'s', "**the older of those two answers' `as_of`**", 'from its newest `/api/threads` answer', "**An old peer's fallback.**", '`inbox` drawn red', 'held 30 s', '`FRAME_HOLD_MS`', "**taken as an old peer's**",
  ]);
  all(md, 'Age on screen', ['**"Showing data from 14:32. Catching up…"**', '**over 15 s**', '**greyed past 90 s**', '`"1 min"`', '`"20 s"` under a minute', 'whole minutes rounded down']);
  all(md, 'Samples', [
    '"samples"', '`inbox-list`', '`hub-tab`', '**at most one batch per 30 s**', '**at most 2 KB**', '2048 bytes', '`POST /api/live-sample`',
    '`POST /live-sample`', 'no `Origin` header', 'more than 120 batches in a minute', 'Every sender to a dashboard shares it', '405', '403', '415', '413', '400', '429', 'never moves `dataEpoch`',
  ]);
  all(md, 'The cache files', ['`live-prompts.jsonl`', '`live-samples.jsonl`', '`live-refresh.jsonl`', '`live-agree.jsonl`', '`live-memory.jsonl`', 'trimmed to 8 days', '`stayed`']);
});

// ---- C5 to C7: the fixtures and the shapes ----

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));
const kindOf = (file) => {
  const base = file.replace(/\.jsonl?$/, '');
  return KINDS.filter((k) => base === k || base.startsWith(`${k}-`)).sort((a, b) => b.length - a.length)[0] ?? null;
};
// Every fixture: [file, kind, value], a .jsonl's lines each.
function fixtures() {
  const out = [];
  for (const f of fs.readdirSync(FIXTURES).sort()) {
    const text = fs.readFileSync(path.join(FIXTURES, f), 'utf8');
    if (f.endsWith('.jsonl')) text.split('\n').filter(Boolean).forEach((l, i) => out.push([`${f}:${i + 1}`, kindOf(f), JSON.parse(l)]));
    else out.push([f, kindOf(f), JSON.parse(text)]);
  }
  return out;
}
const POSITION = ['pos', 'main', 'as_of', 'stale', 'newest_at'];
// The fields each kind must carry: a copy without one is refused, naming it.
const REQUIRED = {
  inbox: ['v', ...POSITION, 'build', 'questions', 'lessons', 'count'],
  hello: [...POSITION, 'inbox', 'questions', 'prompts', 'questions_as_of', 'prompts_as_of', 'threads_as_of', 'child_as_of'],
  threads: [...POSITION, 'supervisor', 'threads'],
  recent: [...POSITION, 'recent', 'events'],
  data: POSITION,
  'hub-counts': ['devteam', 'inbox', 'threads', 'questions', 'prompts', 'pos', 'main', 'as_of', 'held'],
  prompt: ['digest', 'first_seen', 'shown_at', 'cleared_at'],
  samples: ['v', 'samples'],
  'live-prompts': ['v', 'at', 'event'],
  'live-samples': ['v', 'at', 'from', 'drawn_at', 'surface', 'lag_ms', 'agree', 'marked', 'prompt'],
  'live-refresh': ['v', 'what', 'start', 'end', 'outcome', 'ms'],
  'live-agree': ['v', 'at', 'build', 'compared', 'mismatch', 'unseen'],
  'live-memory': ['v', 'at', 'heap', 'rss', 'overlay_bytes', 'sampler_bytes'],
};
// A value of another type, never one the contract allows in its place.
const wrongType = (v) => (v === null ? 'x' : Array.isArray(v) ? {} : typeof v === 'object' ? [] : typeof v === 'string' ? 42 : typeof v === 'number' ? '1' : 'true');

test('C5: every fixture is one of the contract\'s kinds and matches its shape; every kind has one', () => {
  const seen = new Set();
  for (const [f, kind, v] of fixtures()) {
    assert.ok(kind, `${f} is named for a kind of live-view@1`);
    assert.deepEqual(shapeErrors(kind, v), [], `${f} matches ${kind}`);
    seen.add(kind);
  }
  assert.deepEqual(KINDS.filter((k) => !seen.has(k)), [], 'every kind has a fixture');
});

test('C6: a copy without a field, or with one of the wrong type, is refused, naming the field', () => {
  for (const [f, kind, v] of fixtures()) {
    for (const key of REQUIRED[kind]) {
      if (!Object.hasOwn(v, key)) continue; // a backoff line has no digest, and so on: its own rules
      const gone = clone(v);
      delete gone[key];
      assert.ok(shapeErrors(kind, gone).some((e) => e.startsWith(`${key}: missing`)), `${f} without ${key} is refused, naming it`);
      const bad = clone(v);
      bad[key] = wrongType(v[key]);
      assert.ok(shapeErrors(kind, bad).some((e) => e.startsWith(`${key}:`)), `${f} with ${key} of another type is refused`);
    }
  }
  // every view kind carries the position: none passes without pos or main
  for (const [f, kind, v] of fixtures()) {
    if (!['inbox', 'hello', 'threads', 'recent', 'data', 'hub-counts'].includes(kind)) continue;
    for (const key of ['pos', 'main', 'as_of']) {
      const gone = clone(v);
      delete gone[key];
      assert.notDeepEqual(shapeErrors(kind, gone), [], `${f} without a position (${key}) is refused`);
    }
  }
});

const one = (file) => JSON.parse(fs.readFileSync(path.join(FIXTURES, file), 'utf8'));
const refused = (kind, v, why, label) => {
  const errs = shapeErrors(kind, v);
  assert.ok(errs.some((e) => e.includes(why)), `${label}: refused for "${why}" (got ${JSON.stringify(errs)})`);
};

test('C7: the contract\'s value rules: inbox sums, the oldest age, two looks, the 2 KB batch and the caps', () => {
  const hello = one('hello.json');
  refused('hello', { ...hello, inbox: hello.questions + hello.prompts + 1 }, 'inbox: not questions plus prompts', "hello's inbox not questions plus prompts");
  refused('hello', { ...hello, inbox: hello.questions }, 'inbox: not questions plus prompts', "hello's inbox without its prompts");
  refused('hello', { ...hello, as_of: hello.prompts_as_of }, "as_of: not the oldest", 'as_of not the oldest of the three');
  refused('hello', { ...hello, child_as_of: '2026-12-17T14:00:00.000Z', as_of: '2026-12-17T14:00:00.000Z', questions_as_of: hello.questions_as_of }, 'as_of: not the oldest', 'child_as_of made as_of older');
  const starting = one('hello-starting.json');
  refused('hello', { ...starting, inbox: 0 }, 'inbox: not null while questions or prompts is', 'a starting hello with an inbox');
  refused('hello', { ...starting, questions_as_of: hello.questions_as_of }, 'questions_as_of: null exactly when questions is', 'an age for a count not yet read');
  refused('hello', { ...hello, prompt_sessions: [{ ...hello.prompt_sessions[0], shown_at: hello.prompt_sessions[0].first_seen }] }, 'prompt_sessions[0].shown_at: less than 2 s', "a one-look prompt in hello's prompt_sessions");
  const threads = one('threads.json');
  refused('threads', { ...threads, supervisor: { ...threads.supervisor, prompts: [{ ...threads.supervisor.prompts[0], digest: 'X' }] } }, 'supervisor.prompts[0].digest:', "a bad prompt in /api/threads' supervisor.prompts");
  refused('threads', { ...threads, supervisor: { ...threads.supervisor, prompts: [] } }, 'supervisor.prompts: an empty list', "an empty supervisor.prompts");
  const hub = one('hub-counts.json');
  refused('hub-counts', { ...hub, inbox: hub.questions }, 'inbox: not questions plus prompts', "the frame's inbox not questions plus prompts");
  const inbox = one('inbox.json');
  refused('inbox', { ...inbox, count: inbox.count + 1 }, 'count: not questions plus lessons', "the inbox's count");
  refused('inbox', { ...inbox, questions: [{ id: 'q-1' }] }, 'questions: not a list', 'a question with no placed');
  const p = one('prompt.json');
  refused('prompt', { ...p, shown_at: new Date(Date.parse(p.first_seen) + 1999).toISOString() }, 'less than 2 s after first_seen', 'one look');
  refused('prompt', { ...p, cleared_at: new Date(Date.parse(p.shown_at) - 1).toISOString() }, 'cleared_at: before shown_at', 'cleared before shown');
  refused('prompt', { ...p, digest: 'a'.repeat(65) }, 'digest:', 'a digest of 65');
  refused('prompt', { ...p, first_seen: '2026-12-17T14:31:58Z' }, 'first_seen: not a time', 'a time without its milliseconds');
  // the batch: over 2 KB is refused, at 2048 passes
  const batch = one('samples.json');
  const s0 = batch.samples[0];
  const grow = (n) => ({ v: 1, samples: Array.from({ length: n }, () => clone(s0)) });
  let n = 1;
  while (batchBytes(grow(n + 1)) <= LIMITS.batchBytes) n++;
  assert.ok(n + 1 <= LIMITS.samplesMax, 'the 2 KB is reached within 50 samples');
  assert.deepEqual(shapeErrors('samples', grow(n)), [], `${n} samples, ${batchBytes(grow(n))} bytes, pass`);
  refused('samples', grow(n + 1), 'over 2048', `a batch of ${batchBytes(grow(n + 1))} bytes`);
  refused('samples', { v: 1, samples: [] }, 'samples: not a list of 1 to 50', 'an empty batch');
  refused('samples', { v: 1, samples: Array.from({ length: 51 }, () => ({ at: s0.at, surface: 'hub-tab', lag_ms: null, agree: null, marked: null, prompt: null })) }, 'samples: not a list of 1 to 50', '51 samples');
  refused('samples', { ...batch, samples: [{ ...s0, text: 'pane words' }] }, 'text: not a field here', 'a sample with text');
  refused('samples', { ...batch, samples: [{ ...s0, surface: 'inbox' }] }, 'surface: not one of', 'an unknown surface');
  refused('samples', { ...batch, extra: 1 }, 'extra: not a field here', 'a batch with another key');
  // the caches: a line over 2 KB, more than 50 ids, a refresh ending before it started
  const agree = fixtures().find(([, k]) => k === 'live-agree')[2];
  refused('live-agree', { ...agree, mismatch: Array.from({ length: 51 }, (_, i) => `q-${i}`) }, 'mismatch: not a list of ids (at most 50)', '51 mismatched ids');
  refused('live-memory', { v: 1, at: agree.at, heap: 1, rss: 1, overlay_bytes: 1, sampler_bytes: 1, pad: 'x'.repeat(2048) }, 'line:', 'a cache line over 2 KB');
  const refresh = fixtures().find(([, k]) => k === 'live-refresh')[2];
  refused('live-refresh', { ...refresh, end: '2026-12-17T14:00:00.000Z' }, 'end: before start', 'a refresh ending before it started');
});

// ---- C8 to C13: the fake ----

function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b ? JSON.parse(b) : null }));
    }).on('error', reject);
  });
}
function post(url, body, headers = {}) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers } }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b ? JSON.parse(b) : null }));
    });
    req.on('error', reject);
    req.end(data);
  });
}
// A POST with no content-length (chunked), so a size can only be found as the body is read.
function postChunked(url, data) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'content-type': 'application/json' } }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: b ? JSON.parse(b) : null }));
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? null : reject(e)));
    const half = Math.floor(data.length / 2);
    req.write(data.slice(0, half));
    req.end(data.slice(half));
  });
}
// p, or a failure naming `label` when it takes longer than ms (the fake's own wait is 60 s here).
const within = (p, ms, label) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new assert.AssertionError({ message: label })), ms); })]).finally(() => clearTimeout(t));
};
const KIND_OF_ROUTE = { '/api/inbox': 'inbox', '/api/hello': 'hello', '/api/threads': 'threads', '/api/recent': 'recent', '/api/data': 'data' };
const ago = (n) => new Date(Date.now() - n).toISOString();

test('C8: the fake serves every route from a fixture on an OS-chosen port, with the position in its JSON and headers', async (t) => {
  const fake = await startLiveViewFake();
  t.after(() => fake.close());
  assert.ok(![4320, 4321].includes(fake.port) && fake.port > 0, 'an OS-chosen port');
  fake.set({ pos: 777, main: null, log: { pos: 777, main: null } });
  for (const route of ROUTES) {
    const r = await get(fake.url + route);
    assert.equal(r.status, 200, `${route} answers`);
    assert.deepEqual(shapeErrors(KIND_OF_ROUTE[route], r.body), [], `${route} is a ${KIND_OF_ROUTE[route]}`);
    assert.equal(r.headers['x-devteam-pos'], '777', `${route}: x-devteam-pos`);
    assert.equal(r.headers['x-devteam-main'], undefined, `${route}: no x-devteam-main when main is null`);
    assert.equal(r.headers['x-devteam-as-of'], r.body.as_of, `${route}: x-devteam-as-of is as_of`);
    assert.equal(r.body.pos, 777, `${route}: the position set`);
  }
  const main = 'c'.repeat(40);
  fake.set({ main });
  assert.equal((await get(`${fake.url}/api/inbox`)).headers['x-devteam-main'], main, 'x-devteam-main when main is a sha');
  assert.equal((await get(`${fake.url}/api/inbox`, { 'sec-fetch-site': 'cross-site' })).status, 403, "/api/inbox refuses another site's page");
  assert.equal((await get(`${fake.url}/api/inbox`, { 'sec-fetch-site': 'same-origin' })).status, 200, 'and takes its own');
});

test('C9: a matching If-None-Match gets 304 with the x-devteam headers; a re-stamp keeps the ETag; a new position does not', async (t) => {
  const fake = await startLiveViewFake();
  t.after(() => fake.close());
  fake.set({ main: 'c'.repeat(40), log: { pos: fake.state.pos, main: 'c'.repeat(40) } });
  for (const route of ROUTES) {
    const first = await get(fake.url + route);
    assert.ok(first.headers.etag, `${route} has an ETag`);
    const again = await get(fake.url + route, { 'if-none-match': first.headers.etag });
    assert.equal(again.status, 304, `${route}: a matching If-None-Match is 304`);
    assert.equal(again.headers['x-devteam-pos'], first.headers['x-devteam-pos'], `${route}: the 304 carries x-devteam-pos`);
    assert.equal(again.headers['x-devteam-as-of'], first.headers['x-devteam-as-of'], `${route}: the 304 carries x-devteam-as-of`);
    assert.equal(again.headers['x-devteam-main'], 'c'.repeat(40), `${route}: the 304 carries x-devteam-main`);
  }
  const tags = {};
  for (const route of ROUTES) tags[route] = (await get(fake.url + route)).headers.etag;
  fake.set({ as_of: ago(16000), log: { pos: fake.state.pos + 1, main: fake.state.main } });
  for (const route of ROUTES) {
    const r = await get(fake.url + route, { 'if-none-match': tags[route] });
    assert.deepEqual([r.status, r.body?.stale], [200, true], `${route}: a view turning stale is a new ETag`);
  }
  fake.set({ as_of: new Date().toISOString(), log: { pos: fake.state.pos, main: fake.state.main } });
  const before = await get(`${fake.url}/api/hello`);
  const later = new Date(Date.parse(before.body.as_of) + 5000).toISOString();
  fake.set({ as_of: later });
  const restamped = await get(`${fake.url}/api/hello`, { 'if-none-match': before.headers.etag });
  assert.equal(restamped.status, 304, 'a re-stamp alone keeps the ETag');
  assert.equal(restamped.headers['x-devteam-as-of'], later, "the 304 carries the re-stamped as_of");
  fake.set({ pos: before.body.pos + 120, log: { pos: before.body.pos + 120, main: before.body.main } });
  assert.equal((await get(`${fake.url}/api/hello`, { 'if-none-match': before.headers.etag })).status, 200, 'a new position is a new ETag');
});

test('C10: an answer 16 s old whose position is not the fake log\'s says stale; 14 s old, or at the log\'s position, does not; a failed refresh does', async (t) => {
  const fake = await startLiveViewFake();
  t.after(() => fake.close());
  const { pos, main } = fake.state;
  fake.set({ as_of: ago(16000), log: { pos: pos + 1, main } });
  for (const route of ROUTES) assert.equal((await get(fake.url + route)).body.stale, true, `${route}: 16 s old, behind the log: stale`);
  fake.set({ as_of: ago(14000) });
  for (const route of ROUTES) assert.equal((await get(fake.url + route)).body.stale, false, `${route}: 14 s old: not stale`);
  fake.set({ as_of: ago(16000), log: { pos, main } });
  for (const route of ROUTES) assert.equal((await get(fake.url + route)).body.stale, false, `${route}: 16 s old at the log's position: not stale`);
  fake.set({ as_of: ago(16000), log: { pos, main: 'd'.repeat(40) } });
  assert.equal((await get(`${fake.url}/api/inbox`)).body.stale, true, 'main moved: behind');
  fake.set({ as_of: ago(1000), log: { pos: pos + 1, main }, ages: { questions_as_of: ago(20000) } });
  const h20 = (await get(`${fake.url}/api/hello`)).body;
  assert.deepEqual([Date.now() - Date.parse(h20.as_of) >= 20000, h20.stale], [true, true], "hello: a count 20 s old, behind the log: hello's own as_of is old, so stale");
  fake.set({ log: { pos, main } });
  assert.equal((await get(`${fake.url}/api/hello`)).body.stale, false, 'hello: a count 20 s old at the log\'s position: not stale');
  fake.set({ ages: {} });
  fake.set({ as_of: ago(1000), log: { pos, main }, refreshFailed: true });
  assert.equal((await get(`${fake.url}/api/hello`)).body.stale, true, 'a failed refresh: stale');
  const now = Date.parse('2026-12-17T14:32:20.000Z');
  assert.equal(isStale({ pos: 1, main: null, as_of: '2026-12-17T14:32:04.999Z' }, { pos: 2, main: null }, now), true, 'isStale: 15.001 s behind');
  assert.equal(isStale({ pos: 1, main: null, as_of: '2026-12-17T14:32:05.000Z' }, { pos: 2, main: null }, now), false, 'isStale: 15 s exactly is not more than 15 s');
});

test('C11: the failure, the prompts and the questions are settable, and hello\'s inbox follows them', async (t) => {
  const fake = await startLiveViewFake();
  t.after(() => fake.close());
  fake.set({ fail: { '/api/inbox': 500 } });
  assert.equal((await get(`${fake.url}/api/inbox`)).status, 500, 'a failing route');
  assert.equal((await get(`${fake.url}/api/hello`)).status, 200, 'the others still answer');
  assert.equal((await get(`${fake.url}/api/inbox`)).headers['x-devteam-pos'], undefined, 'an error answer states no position');
  fake.set({ fail: {} });
  const p = one('prompt.json');
  fake.set({ prompts: [p, { ...p, digest: 'e'.repeat(40) }], questions: 5 });
  const h = await get(`${fake.url}/api/hello`);
  assert.deepEqual([h.body.questions, h.body.prompts, h.body.inbox], [5, 2, 7], "hello: questions, prompts and inbox");
  assert.deepEqual(shapeErrors('hello', h.body), [], 'still a hello');
  assert.equal((await get(`${fake.url}/api/threads`)).body.supervisor.prompts.length, 2, "/api/threads' prompts");
  fake.set({ questions: null, prompts: null });
  const s0 = (await get(`${fake.url}/api/hello`)).body;
  assert.deepEqual([s0.questions, s0.prompts, s0.inbox, s0.questions_as_of, s0.prompts_as_of], [null, null, null, null, null], 'before its sources answer: null counts, inbox and ages');
  assert.deepEqual(shapeErrors('hello', s0), [], 'a starting hello');
  fake.set({ ages: { threads_as_of: null } });
  const s1 = await get(`${fake.url}/api/hello`);
  assert.deepEqual([s1.body.as_of, s1.headers['x-devteam-as-of']], [null, undefined], 'no age at all: as_of null and no x-devteam-as-of header');
  assert.equal(s1.body.stale, false, 'no age at all, the refresh fine: not stale');
  fake.set({ refreshFailed: true });
  assert.equal((await get(`${fake.url}/api/hello`)).body.stale, true, 'no age at all and a failed refresh: stale');
  fake.set({ refreshFailed: false });
  fake.set({ ages: {} });
  fake.set({ prompts: [] });
  assert.equal(Object.hasOwn((await get(`${fake.url}/api/threads`)).body.supervisor, 'prompts'), false, "/api/threads leaves supervisor.prompts out when none is up");
  fake.set({ prompts: null });
  const th = (await get(`${fake.url}/api/threads`)).body;
  assert.deepEqual([Object.hasOwn(th.supervisor, 'prompts'), shapeErrors('threads', th)], [false, []], 'and before the sampler has run');
  fake.set({ questions: 5, prompts: [p] });
  fake.set({ ages: { prompts_as_of: '2026-12-17T14:00:00.000Z' } });
  assert.equal((await get(`${fake.url}/api/hello`)).body.as_of, '2026-12-17T14:00:00.000Z', "hello's as_of is the oldest count's age");
});

test('C12: hello ?wait=<etag> is held until the counts change, 304 at its end, at most 8 held and a ninth told to retry in 3 s', async (t) => {
  const fake = await startLiveViewFake({ waitMs: 400 });
  t.after(() => fake.close());
  const h = await get(`${fake.url}/api/hello`);
  const tag = encodeURIComponent(h.headers.etag);
  assert.equal((await get(`${fake.url}/api/hello?wait=${encodeURIComponent('"other"')}`)).status, 200, 'another ETag: answered at once');
  assert.equal((await get(`${fake.url}/api/hello?wait=${tag}`)).status, 304, 'nothing changed: a 304 when the wait ends');
  const moving = get(`${fake.url}/api/hello?wait=${tag}`);
  await new Promise((r) => setTimeout(r, 100));
  fake.set({ pos: fake.state.pos + 7, log: { pos: fake.state.pos + 7, main: fake.state.main } });
  assert.equal((await moving).status, 200, 'the ETag moved without the counts: a 200 when the wait ends');
  const fake2 = await startLiveViewFake({ waitMs: 60000 });
  t.after(() => fake2.close());
  const h2 = await get(`${fake2.url}/api/hello`);
  const tag2 = encodeURIComponent(h2.headers.etag);
  const held = Array.from({ length: 8 }, () => get(`${fake2.url}/api/hello?wait=${tag2}`));
  const until = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); };
  await until(() => fake2.waiting() === 8);
  assert.equal(fake2.waiting(), 8, 'eight held');
  const ninth = await get(`${fake2.url}/api/hello?wait=${tag2}`);
  assert.equal(ninth.status, 429, 'a ninth is answered at once');
  assert.deepEqual(ninth.body, { retry: 3 }, 'with retry: 3');
  assert.equal(ninth.headers['retry-after'], '3', 'and retry-after: 3');
  fake2.set({ as_of: new Date().toISOString() });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fake2.waiting(), 8, 'a re-stamp wakes no one');
  fake2.set({ questions: fake2.state.questions + 1 });
  const woken = await within(Promise.all(held), 5000, 'a change of questions alone wakes the held waits at once');
  for (const w of woken) assert.deepEqual([w.status, w.body.questions], [200, h2.body.questions + 1], 'a change of questions alone wakes each with the new hello');
  const again = encodeURIComponent((await get(`${fake2.url}/api/hello`)).headers.etag);
  const held2 = Array.from({ length: 3 }, () => http.get(`${fake2.url}/api/hello?wait=${again}`));
  for (const r of held2) r.on('error', () => {});
  await until(() => fake2.waiting() === 3);
  held2[0].destroy();
  await until(() => fake2.waiting() === 2);
  assert.equal(fake2.waiting(), 2, 'a held request whose socket closes leaves the held ones');
  const p2 = get(`${fake2.url}/api/hello?wait=${again}`);
  fake2.set({ prompts: [one('prompt.json'), { ...one('prompt.json'), digest: 'f'.repeat(40) }] });
  const w2 = await within(p2, 5000, 'a change of prompts wakes it at once');
  assert.deepEqual([w2.status, w2.body.prompts], [200, 2], 'a change of prompts wakes it');
  for (const r of held2) r.destroy();
});

test('C13: POST /api/live-sample takes a batch of at most 2 KB, and refuses in the contract\'s order', async (t) => {
  const fake = await startLiveViewFake();
  t.after(() => fake.close());
  const url = `${fake.url}/api/live-sample`;
  const batch = one('samples.json');
  assert.equal((await post(url, batch)).status, 204, 'a batch from the hub (loopback, no Origin) is taken');
  assert.equal(fake.samples.length, batch.samples.length, 'each sample kept');
  assert.ok(fake.samples.every((x) => x.from === 'hub'), 'from the hub');
  for (const s of fake.samples) assert.deepEqual(shapeErrors('live-samples', s), [], 'as a live-samples line');
  assert.equal((await post(url, batch, { origin: `http://127.0.0.1:${fake.port}` })).status, 204, 'a batch from its own page is taken');
  assert.ok(fake.samples.slice(batch.samples.length).every((x) => x.from === 'page'), 'from a page');
  let taken = 2;
  assert.equal((await get(url)).status, 405, 'not a POST');
  assert.equal((await post(url, batch, { origin: 'http://evil.example' })).status, 403, 'another origin');
  assert.equal((await post(url, batch, { 'content-type': 'text/plain' })).status, 415, 'not JSON by its type');
  const big = { v: 1, samples: Array.from({ length: 30 }, () => clone(batch.samples[2])) };
  assert.ok(batchBytes(big) > LIMITS.batchBytes);
  assert.equal((await post(url, big)).status, 413, `a batch of ${batchBytes(big)} bytes`);
  assert.equal((await post(url, big, { origin: 'http://evil.example' })).status, 403, 'the origin is refused before the size');
  assert.equal((await post(url, big, { 'content-type': 'text/plain' })).status, 415, 'the type is refused before the size');
  assert.equal((await postChunked(url, JSON.stringify(big))).status, 413, 'over 2 KB found as it is read, with no content-length');
  assert.equal((await post(url, '{"v":1,')).status, 400, 'not JSON');
  assert.equal((await post(url, { v: 1, samples: [{ ...batch.samples[0], text: 'x' }] })).status, 400, 'not a batch');
  assert.equal(LIMITS.batchesPerMinute, 120, "the contract's 120 a minute");
  while (taken < LIMITS.batchesPerMinute) {
    const r = await post(url, batch);
    assert.equal(r.status, 204, `batch ${taken + 1} of ${LIMITS.batchesPerMinute} is taken`);
    taken++;
  }
  assert.equal((await post(url, batch)).status, 429, `past ${LIMITS.batchesPerMinute} batches in a minute`);
  assert.equal((await post(url, '{"v":1,')).status, 400, 'a bad batch past the limit is 400: the shape is checked before the count');
  assert.equal((await post(url, { v: 1, samples: [] })).status, 400, 'JSON that is not a batch, past the limit, is 400: guard 5 before guard 6');
});

// ---- C14: the hub's rules ----

test('C14: a hub tab takes the later as_of, an old peer is handled as today, and a tab shows its age past 15 s and greys past 90 s', () => {
  const frame = one('hub-counts.json');
  const hello = one('hello.json');
  const t0 = Date.parse(frame.as_of);
  const at = (d) => new Date(t0 + d).toISOString();
  assert.equal(hubCounts({ ...frame, inbox: 9, questions: 9, prompts: 0, as_of: at(1000) }, { ...hello, as_of: at(0) }).from, 'frame', 'the frame\'s post, later');
  assert.equal(hubCounts({ ...frame, as_of: at(0) }, { ...hello, inbox: 4, questions: 2, prompts: 2, as_of: at(1), questions_as_of: at(1), prompts_as_of: at(1), threads_as_of: at(1) }).from, 'hello', "hello's, later");
  assert.equal(hubCounts({ ...frame, as_of: at(0) }, { ...hello, as_of: at(0) }).from, 'hello', "equal times take hello's");
  assert.deepEqual(hubCounts({ ...frame, as_of: at(5) }, hello), { from: 'frame', red: frame.questions, amber: frame.prompts, as_of: at(5) }, 'red questions, amber prompts');
  const oldFrame = { devteam: 'hub-counts', inbox: 4, threads: frame.threads, received: t0 };
  const oldHello = { inbox: 6 };
  assert.deepEqual(hubCounts(oldFrame, oldHello, t0 + 29999), { from: 'frame', red: 4, amber: null, as_of: null }, "an old peer's post held for 30 s, inbox red");
  assert.deepEqual(hubCounts(oldFrame, oldHello, t0 + 30000), { from: 'hello', red: 6, amber: null, as_of: null }, 'then the list\'s');
  assert.equal(hubCounts(oldFrame, hello, t0).from, 'hello', 'a new answer beats an old peer\'s');
  assert.equal(hubCounts({ ...frame, received: t0 }, oldHello, t0 + 60000).from, 'frame', "a new post beats an old peer's hello");
  assert.deepEqual(hubCounts(null, one('hello-starting.json'), t0), { from: null, red: null, amber: null, as_of: null }, "a starting hello is an old peer's: nothing drawn");
  const broken = { ...frame, inbox: frame.questions, as_of: at(60000), received: t0 };
  assert.deepEqual(hubCounts(broken, { inbox: 6 }, t0 + 1000), { from: 'frame', red: frame.questions, amber: null, as_of: null }, "a post whose inbox is not questions plus prompts is taken as an old peer's");
  assert.equal(hubCounts(broken, hello, t0 + 1000).from, 'hello', 'and never wins by its as_of');
  const age = (d) => tabAge(frame.as_of, t0 + d);
  assert.deepEqual(age(15000), { text: null, grey: false }, '15 s: no age');
  assert.deepEqual(age(15001), { text: '15 s', grey: false }, 'over 15 s: its age');
  assert.deepEqual(age(20999), { text: '20 s', grey: false }, 'seconds under a minute, rounded down');
  assert.deepEqual(age(61000), { text: '1 min', grey: false }, 'a minute');
  assert.deepEqual(age(90000), { text: '1 min', grey: false }, '90 s: not grey');
  assert.deepEqual(age(90001), { text: '1 min', grey: true }, 'past 90 s: grey');
  assert.deepEqual(age(150000), { text: '2 min', grey: true }, 'whole minutes rounded down');
});

// ---- C15: the cache files ----

test('C15: the fixtures hold each cache file\'s line shapes: every event of live-prompts, both refreshes, a line of each', () => {
  const lines = fixtures().filter(([, k]) => CACHE_KINDS.includes(k));
  for (const k of CACHE_KINDS) assert.ok(fs.existsSync(path.join(FIXTURES, `${k}.jsonl`)), `${k}.jsonl is a fixture`);
  const of = (k) => lines.filter(([, kind]) => kind === k).map(([, , v]) => v);
  assert.deepEqual(of('live-prompts').map((l) => l.event).sort(), ['backoff', 'cleared', 'shown'], 'live-prompts: shown, cleared and backoff');
  assert.deepEqual([...new Set(of('live-refresh').map((l) => l.what))].sort(), ['data', 'hello'], 'live-refresh: hello and data');
  assert.deepEqual([...new Set(of('live-samples').map((l) => l.from))].sort(), ['hub', 'page'], 'live-samples: from a page and the hub');
  for (const [f, kind, v] of lines) {
    assert.deepEqual(shapeErrors(kind, v), [], `${f}`);
    const { v: _v, ...noV } = v;
    assert.ok(shapeErrors(kind, noV).includes('v: missing'), `${f} without v is refused`);
  }
  const cleared = of('live-prompts').find((l) => l.event === 'cleared');
  refused('live-prompts', { ...cleared, stayed: undefined }, 'stayed:', 'a clear without stayed');
  const shown = of('live-prompts').find((l) => l.event === 'shown');
  refused('live-prompts', { ...shown, event: 'up' }, 'event: not shown, cleared or backoff', 'another event');
  assert.ok(isObj(loadFixture()), 'the fake loads its fixture');
});
