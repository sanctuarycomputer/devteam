// Failed owner actions, kept for the box's operator (owner, 2026-12-12: "ensure the necessary error logging and
// tracing is in place"): every refusal or failure of an owner action on a dashboard (run/action-failures.jsonl)
// and on the hub (~/.devteam/hub-<port>-action-failures.jsonl) is one JSON line, and so is a failure the page
// reports (POST /api/action-failure, /operator/action-failure); never the owner's words; `failures` reads them.
// Ports: +0 the dashboard's hub (the dashboard is pinned on a free port), +60 a hub alone, as on a box
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import vm from 'node:vm';
import { hubSignature } from '../cloud/gateway.mjs';
import { PORTS, freePort, startDashboard, threadsFixture, until } from './lib/kit.mjs';
import { items } from './split/lib/js.mjs';
import { cleanup } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

// words no log may hold, in any form
const WORDS = 'Zebra marmalade owner words 7781, please';
// a line is written just after the answer goes (setImmediate), the first once the kit's own words are read
// (failureVocabLoad): the file is read once it stops growing, and given 5 s to begin
const size = (f) => { try { return fs.statSync(f).size; } catch { return -1; } };
const settle = (f) => {
  const nap = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  for (let i = 0; i < 200 && size(f) <= 0; i++) nap();
  for (let i = 0, was = size(f), same = 0; i < 120 && same < 8; i++) { nap(); const now = size(f); same = now === was ? same + 1 : 0; was = now; }
};
const lines = (f) => (settle(f), fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const noWords = (f) => {
  settle(f);
  const text = fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8') : '';
  assert.ok(!text.includes(WORDS) && !text.includes(WORDS.trim()) && !text.includes('Zebra marmalade'), `the owner's words are never in ${path.basename(f)}`);
};
// the words' size, as a bucket only (no hash, no exact length)
const bucket = (w) => { const n = Buffer.byteLength(w); return n < 100 ? '<100B' : n < 500 ? '100-499B' : n < 2000 ? '500-1999B' : n < 10000 ? '2-10KB' : '10KB+'; };

// The scrub, run as devteam.mjs declares it: its declarations read out of the script (test/split's item
// reader) and run in a context of their own, so taking out a cut or SCRUB_RULES turns these red.
const SCRIPT = path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs');
const declared = (names) => {
  const src = cliRead(fs.readFileSync, fs, SCRIPT, 'utf8');
  const all = items(src).items;
  const lines = src.split('\n');
  return names.map((n) => { const it = all.find((x) => x.kind === 'decl' && x.names.includes(n)); assert.ok(it, `${n} in devteam.mjs`); return lines.slice(it.line - 1, it.to).join('\n'); }).join('\n');
};
const scrubKit = (mutate = (c) => c) => {
  const code = mutate(`${declared(['UNSAFE_TEXT', 'UNSAFE_TEXT_ALL', 'isObj', 'nowIso', 'sha256', 'SCRUB_KEY', 'luhn', 'inFullSha', 'entropy', 'SCRUB_RULES', 'FAILURE_WORDS', 'FAILURE_ROLES', 'failureWhen', 'failureWriter', 'failureId', 'failureClean', 'failureIds', 'failureStrings', 'wordsSize', 'FAILURE_FILE_TYPES', 'fileExt', 'FAILURE_RUN', 'failureFold', 'failureLower', 'failureKey', 'failureUnquote', 'UPLOAD_NAME', 'safeUploadName', 'FAILURE_ID_TOKENS', 'failureScrub', 'FAILURE_CHECK', 'FAILURE_WITHHELD', 'failureVocab', 'failureVocabLoading', 'failureVocabLoad', 'failureKitWord', 'FAILURE_KIT_WORDS', 'FAILURE_KIT_REACH', 'failureLeaks', 'FAILURE_STRING_MAX', 'FAILURE_WORDS_MAX', 'failurePlain', 'FAILURE_PATH', 'failurePath', 'FAILURE_KEYS', 'failureShape', 'FAILURE_ROUTES', 'failureAction', 'actionFailureLine', 'failurePairs', 'FAILURE_SAME_MS', 'failureGroups', 'readActionFailures', 'failedSendsCount', 'pageFailure', 'PAGE_FAILURE_KEYS', 'FAILURE_PAGE_SAID', 'FAILURE_PAGE_OTHER'])}\n({ actionFailureLine, pageFailure, failurePairs, failureLeaks, failedSendsCount, fileExt, setVocab: (t) => { failureVocab = { text: t, seen: new Map() }; } });`);
  return vm.runInNewContext(code, { crypto, net, path, fs, Buffer, URL });
};

test("a dashboard keeps each refused or failed owner action, and each failure its page reports, in run/action-failures.jsonl; failures reads them for the operator", { timeout: 300000 }, async (t) => {
  // a HOME of its own: at the account's real one, a box's files make every dashboard a box (boxFilesOff)
  const F = threadsFixture('action-failures', { home: true });
  const later = cleanup(t);
  later(() => F.done());
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  later(() => d.stop());
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const file = path.join(F.old, 'docs/devteam/run/action-failures.jsonl');
  const post = (name, body, headers = {}) => fetch(`${B}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const client = `c-${'7'.repeat(32)}`;

  // (1) an invalid thread-new body (a NUL in the title): 400, and its line, with the words as a print only
  let r = await post('thread-new', { title: 't\u0000', text: WORDS, client, files: [] });
  assert.equal(r.status, 400);
  let L = lines(file);
  assert.equal(L.length, 1, 'one line for the refusal');
  assert.deepEqual({ source: L[0].source, port: L[0].port, repo: L[0].repo, action: L[0].action, status: L[0].status, error: L[0].error, client: L[0].client, files: L[0].files }, { source: 'server', port, repo: path.basename(F.old), action: 'thread-new', status: 400, error: (await r.json()).error, client, files: 0 });
  assert.equal(L[0].words_size, bucket(WORDS));
  assert.equal(L[0].words_sha256, undefined, 'no hash of the words');
  assert.equal(L[0].by, 'local', 'no person and no box: local');
  // which field the check refused, and the body's shape: its known keys, each one's type and size, never a value
  assert.equal(L[0].error, 'missing or invalid fields: title');
  assert.deepEqual([L[0].field, L[0].shape], ['title', { title: 'string <100B', text: 'string <100B', client: 'string <100B', files: 'array of 0 <100B' }]);
  assert.ok(Number.isFinite(Date.parse(L[0].at)));

  // (2) a command that fails: a say into a thread there is none of; its stderr is kept, scrubbed, and the error the page got
  const ghost = 't-20261110-101500123-owner';
  r = await post('thread-say', { id: ghost, text: `${WORDS} with a key ghp_${'a1B2'.repeat(9)}`, client });
  assert.equal(r.status, 400);
  const said = (await r.json()).error;
  L = lines(file);
  assert.equal(L.length, 2);
  assert.deepEqual([L[1].action, L[1].status, L[1].thread, L[1].id, L[1].client, L[1].error], ['thread-say', 400, ghost, ghost, client, said]);
  assert.equal(L[1].stderr, undefined, 'its stderr says no more than the error: not kept twice');
  assert.doesNotMatch((settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')), /ghp_/, 'nothing that looks like a key');

  // too long for a turn: refused in the owner's terms, and kept with what it said
  r = await post('thread-new', { title: 't', text: `${WORDS} ${'é'.repeat(1001)}` });
  assert.equal(r.status, 400);
  L = lines(file);
  assert.match(L.at(-1).error, /^That message is [\d,]+ bytes/);
  // an answer too long to check for the owner's words still keeps the kit's own reason: it holds only lengths
  r = await post('answer', { id: 'q-20261110-101500123-supervisor', answer: `${WORDS} ${'z'.repeat(200000)}` });
  assert.equal(r.status, 400);
  assert.match(lines(file).at(-1).error, /^That answer is 200,0\d\d characters, and the most it holds is 50,000/);
  assert.equal(lines(file).at(-1).withheld, undefined);
  // an action from no page of its own (no Origin, no Sec-Fetch-Site): the 403 is kept too
  r = await fetch(`${B}/api/thread-new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 't', text: WORDS }) });
  assert.equal(r.status, 403);
  assert.deepEqual([lines(file).at(-1).action, lines(file).at(-1).status], ['thread-new', 403]);
  // an upload refused (here: from no page of its own) is kept with its reason, size and type, never its name
  r = await fetch(`${B}/upload?name=${encodeURIComponent('Secret plan for Zebra.pdf')}`, { method: 'POST', body: 'x'.repeat(10) });
  assert.equal(r.status, 403);
  const up = lines(file).at(-1);
  assert.deepEqual([up.action, up.status, up.file_type, up.body_bytes], ['upload', 403, '.pdf', 10]);
  assert.ok(!(settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')).includes('Secret plan'), "never the file's name");
  // nor an ending that is a word of the owner's: only a real type, else "other"
  r = await fetch(`${B}/upload?name=${encodeURIComponent('John.Divorce')}`, { method: 'POST', body: 'x'.repeat(10) });
  assert.equal(r.status, 403);
  assert.equal(lines(file).at(-1).file_type, 'other');
  assert.doesNotMatch((settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')), /divorce/i);
  // a member's request (a person header): by member, with a hashed id, never the name
  r = await post('thread-new', { title: 't\u0000', text: WORDS }, { 'x-devteam-person': 'alice@example.com;name=Alice' });
  assert.equal(r.status, 400);
  const mem = lines(file).at(-1);
  assert.deepEqual([mem.by, /^[0-9a-f]{12}$/.test(mem.by_id)], ['member', true]);
  assert.ok(!(settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')).includes('alice') && !(settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')).includes('Alice'), 'no email or name');
  // the first message of a thread with no title, and with its words a number: each line names the field
  for (const [body, field] of [[{ text: WORDS }, 'title'], [{ title: 'A plan', text: 42 }, 'text']]) {
    const x = await post('thread-new', body);
    assert.deepEqual([x.status, (await x.json()).error, lines(file).at(-1).field], [400, `missing or invalid fields: ${field}`, field], JSON.stringify(body));
  }
  noWords(file);
  noWords(file);

  // the page's own report: exactly its keys, within bounds; refused bodies are kept nowhere
  const before = lines(file).length;
  for (const [body, why] of [
    ['{not json', 'bad JSON'],
    [{ message: 'x' }, 'no action'],
    [{ action: 'thread-say' }, 'neither a status nor a message'],
    [{ action: 'Thread Say', message: 'x' }, 'an action that is no name'],
    [{ action: 'thread-say', status: 1000 }, 'a status that is none'],
    [{ action: 'thread-say', message: 'x', text: WORDS }, 'a key it does not take (the words)'],
    [{ action: 'thread-say', message: 'x', at: 'yesterday' }, 'an at that is no time'],
  ]) assert.equal((await post('action-failure', body)).status, 400, why);
  assert.equal((await fetch(`${B}/api/action-failure`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'thread-say', message: 'x' }) })).status, 403, "only from the dashboard's own page");
  assert.equal(lines(file).length, before, 'no line for a refused report');
  // a message on the server's short list is kept, with the id of the send it follows from
  const START = 'not sent: the thread it was for was never started';
  const second = `c-${'8'.repeat(32)}`;
  r = await post('action-failure', { action: 'thread-say', message: START, cause: client, id: 'pending-1', client: second, files: 2 });
  assert.equal(r.status, 200, await r.clone().text());
  const of = (l) => ({ source: l.source, action: l.action, status: l.status, error: l.error, cause: l.cause, id: l.id, client: l.client, files: l.files });
  assert.deepEqual(of(lines(file).at(-1)), { source: 'page', action: 'thread-say', status: null, error: START, cause: client, id: 'pending-1', client: second, files: 2 });
  // nothing else the page says in words is kept, whatever the page does: not a message beside a status, not
  // one off the list, not a cause or an id in words
  const none = { source: 'page', action: 'thread-say', cause: undefined, id: undefined, client: undefined, files: undefined };
  for (const [body, want] of [
    [{ action: 'thread-say', status: 400, message: WORDS, cause: WORDS }, { ...none, status: 400, error: null }],
    [{ action: 'thread-say', message: `could not send: ${WORDS}`, cause: WORDS, id: WORDS, client: 'Zebra-marmalade-owner' }, { ...none, status: null, error: 'a failure the page gave no known reason for' }],
  ]) {
    assert.equal((await post('action-failure', body)).status, 200);
    assert.deepEqual(of(lines(file).at(-1)), want);
  }
  // an action is one the kit has, else 'other'; an id is kept only in the kit's exact shape (a real day and time,
  // a role or a ticket of this project as its writer)
  r = await post('action-failure', { action: 'my-pin-is-4471-and-pw-hunter-two', status: 400, id: 'secretword-123456', question: 'q-20261212-123456789-ivanovowes', goal: 'g-20261340-123456789', thread: 't-20261212-123456789-owner' });
  assert.equal(r.status, 200);
  assert.deepEqual([lines(file).at(-1).action, lines(file).at(-1).id, lines(file).at(-1).question, lines(file).at(-1).goal, lines(file).at(-1).thread], ['other', undefined, undefined, undefined, 't-20261212-123456789-owner']);
  assert.doesNotMatch((settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')), /hunter|4471|secretword|ivanovowes/);
  noWords(file);
  // at most 30 a minute: the rest are refused (429) and not kept
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await post('action-failure', { action: 'thread-new', message: `flood ${i}` })).status);
  assert.ok(codes.includes(429), `refused past 30 a minute: ${codes.join(',')}`);
  assert.ok(lines(file).filter((x) => x.source === 'page').length <= 30, 'never more than 30 kept in the minute');

  // failures: the operator's read, newest last, one line each; it writes nothing
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const opEnv = { ...F.env({}), DEVTEAM_ROLE: 'operator' };
  const snap = cliRead(fs.readFileSync, fs, file);
  const status0 = spawnSync('git', ['status', '--porcelain'], { cwd: F.old, encoding: 'utf8' }).stdout;
  let x = spawnSync(process.execPath, [DT, 'failures'], { cwd: F.old, env: opEnv, encoding: 'utf8' });
  assert.equal(x.status, 0, x.stderr);
  assert.doesNotMatch(x.stderr, /only reads/);
  const shown = x.stdout.trim().split('\n');
  // one line each, but the same failure again and again (the page's flood of reports above) is one, ×n
  assert.ok(shown.length < lines(file).length && shown.some((l) => / page local thread-new - ×\d+ /.test(l)), shown.join('\n'));
  assert.match(shown[0], /^\S+Z server local thread-new 400 client=c-7+: /, 'who sent it is shown');
  assert.match(shown[1], new RegExp(`^\\S+Z server local thread-say 400 thread=${ghost} client=${client}: `));
  assert.ok(shown.some((l) => /Z server member:[0-9a-f]{12} thread-new 400/.test(l)), 'a member by the hash of their id');
  assert.ok(shown.some((l) => /page local thread-say - id=pending-1 client=c-8+: not sent: .* \(after c-7+: missing or invalid fields: title\)$/.test(l)), `the cause's own reason is read from its line: ${shown.join('\n')}`);
  assert.ok(shown.some((l) => l.endsWith(`page local thread-say 400: the page saw a 400; the server's own line (${lines(file)[1].at}) has the reason`)), shown.join('\n'));
  assert.ok(!x.stdout.includes('Zebra marmalade'));
  x = spawnSync(process.execPath, [DT, 'failures', '--json', '--since', '2000-01-01T00:00:00Z'], { cwd: F.old, env: opEnv, encoding: 'utf8' });
  assert.equal(x.status, 0, x.stderr);
  assert.equal(JSON.parse(x.stdout).length, lines(file).length);
  x = spawnSync(process.execPath, [DT, 'failures', '--since', '2999-01-01T00:00:00Z'], { cwd: F.old, env: opEnv, encoding: 'utf8' });
  assert.equal(x.stdout.trim(), 'no failed owner actions since 2999-01-01T00:00:00Z');
  assert.notEqual(spawnSync(process.execPath, [DT, 'failures', '--since', 'yesterday'], { cwd: F.old, env: opEnv, encoding: 'utf8' }).status, 0, 'a --since that is no time is refused');
  assert.deepEqual(cliRead(fs.readFileSync, fs, file), snap, 'the read changed nothing in the file');
  assert.equal(spawnSync('git', ['status', '--porcelain'], { cwd: F.old, encoding: 'utf8' }).stdout, status0, 'nor in the repo');
  noWords(file);

  // past 5 MB the file moves to .1, and the read still sees both
  fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), source: 'server', action: 'pad', status: 400, error: 'p'.repeat(5 * 1024 * 1024) })}\n`);
  await post('thread-new', { title: 't\u0000', text: WORDS });
  settle(file);
  assert.ok(fs.existsSync(`${file}.1`), 'the full file moved to .1');
  assert.equal(lines(file).length, 1, 'and a new one began');
  x = spawnSync(process.execPath, [DT, 'failures', '--json'], { cwd: F.old, env: opEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.ok(JSON.parse(x.stdout).some((o) => o.action === 'pad'), 'the read reads .1 too');

  // server lines with a 400 are at most 30 a minute from one sender: a flood of bad bodies is not all kept
  const n400 = lines(file).length;
  for (let i = 0; i < 40; i++) await post('thread-new', { title: 't\u0000', text: 'x' });
  const kept400 = lines(file).length - n400;
  assert.ok(kept400 < 40 && kept400 <= 30, `at most 30 a minute from one sender: ${kept400}`);

});

// The hub alone, as on a box: each press must carry the gateway's signature, and a page's report too
const ask = (port, route, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const data = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const q = http.request({ host: '127.0.0.1', port, path: route, method: 'POST', headers: { host: `127.0.0.1:${port}`, 'content-length': data.length, ...headers } }, (res) => {
    let b = '';
    res.on('data', (c) => { b += c; });
    res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, json: j }); });
  });
  q.on('error', reject);
  q.end(data);
});

test("the hub keeps each refused owner action (a gateway proof refused included) and each failure its page reports in ~/.devteam/hub-<port>-action-failures.jsonl", { timeout: 120000 }, async (t) => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-hub-failures-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const home = path.join(base, 'home');
  fs.mkdirSync(home);
  const HUB = PORTS + 60;
  const key = crypto.generateKeyPairSync('ed25519');
  const priv = key.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pub = path.join(base, 'thread-key.pub');
  fs.writeFileSync(pub, key.publicKey.export({ type: 'spki', format: 'pem' }));
  const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|TMUX)/.test(k)));
  Object.assign(env, { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub });
  const p = spawn(process.execPath, [path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs'), 'hub'], { cwd: base, env: { ...env, DEVTEAM_MEMORY_RECORD: 'off' }, stdio: 'ignore', detached: true });
  t.after(() => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} });
  await until(async () => { try { return (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).ok; } catch { return false; } }, 'the hub alone');
  const file = path.join(home, '.devteam', `hub-${HUB}-action-failures.jsonl`);
  const own = { origin: `http://127.0.0.1:${HUB}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
  const press = (action, body, signer = priv) => {
    const route = `/operator/${action}`;
    const data = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    return ask(HUB, route, { headers: { ...own, ...hubSignature(signer, route, data) }, body: data.toString('utf8') });
  };

  // (3) a press the gateway didn't sign: 403 with the reason, and the reason kept
  let r = await press('thread-new', { text: WORDS }, other);
  assert.equal(r.status, 403);
  assert.match(r.json.error, /gateway/);
  let L = lines(file);
  assert.equal(L.length, 1);
  assert.deepEqual({ source: L[0].source, port: L[0].port, action: L[0].action, status: L[0].status, error: L[0].error }, { source: 'server', port: HUB, action: 'thread-new', status: 403, error: r.json.error });
  assert.match(L[0].error, /signature is not the gateway's/);
  assert.equal(L[0].words_size, bucket(WORDS));
  assert.equal(L[0].by, 'owner', 'on a box, a press with no person is the owner\'s');
  // no signature at all
  r = await ask(HUB, '/operator/thread-say', { headers: own, body: { id: 'ot-20261110-101500123-abcdef', text: WORDS } });
  assert.equal(r.status, 403);
  assert.deepEqual([lines(file).at(-1).action, lines(file).at(-1).status], ['thread-say', 403]);
  // signed, but a body it can't take
  r = await press('thread-new', { text: `${WORDS}\u0000` });
  assert.equal(r.status, 400);
  assert.deepEqual([lines(file).at(-1).status, lines(file).at(-1).error, lines(file).at(-1).field], [400, 'missing or invalid fields: text', 'text']);
  // the first message of a thread with a subject that is none, and with its words a number: each line names the field
  // and the body's shape, never a value
  r = await press('thread-new', { text: WORDS, subject: 5 });
  assert.deepEqual([r.status, r.json.error, lines(file).at(-1).field, lines(file).at(-1).shape], [400, 'missing or invalid fields: subject', 'subject', { text: 'string <100B', subject: 'number <100B' }]);
  r = await press('thread-new', { text: 42, [WORDS]: 1 });
  assert.deepEqual([r.status, r.json.error, lines(file).at(-1).field, lines(file).at(-1).shape], [400, 'missing or invalid fields: text', 'text', { text: 'number <100B', other: '1 key' }]);
  // a local caller with no browser's headers is no owner, even here
  r = await ask(HUB, '/operator/thread-say', { headers: { 'content-type': 'application/json' }, body: { id: 'ot-20261110-101500123-abcdef', text: WORDS } });
  assert.equal(r.status, 403);
  assert.equal(lines(file).at(-1).by, 'local');
  noWords(file);

  // the page's report, signed by the gateway as a press is
  const n = lines(file).length;
  assert.equal((await ask(HUB, '/operator/action-failure', { headers: own, body: { action: 'thread-new', message: 'x' } })).status, 403, 'unsigned, on a box: refused');
  assert.equal((await press('action-failure', { action: 'thread-new', message: 'x', words: WORDS })).status, 400, 'a key it does not take');
  assert.equal((await press('action-failure', { action: 'thread-new' })).status, 400, 'neither a status nor a message');
  assert.equal(lines(file).length, n, 'refused reports are kept nowhere');
  r = await press('action-failure', { action: 'thread-say', message: 'not sent: the thread it was for was never started', cause: `c-${'9'.repeat(32)}`, id: 'pending-2', files: 1 });
  assert.equal(r.status, 200);
  L = lines(file);
  assert.deepEqual({ source: L.at(-1).source, action: L.at(-1).action, cause: L.at(-1).cause, id: L.at(-1).id, files: L.at(-1).files }, { source: 'page', action: 'thread-say', cause: `c-${'9'.repeat(32)}`, id: 'pending-2', files: 1 });
  assert.equal((await press('action-failure', { action: 'thread-say', status: 400, message: WORDS, cause: WORDS })).status, 200);
  assert.deepEqual([lines(file).at(-1).status, lines(file).at(-1).error, lines(file).at(-1).cause], [400, null, undefined], 'a message or a cause in words is dropped by the hub, whatever the page sends');
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await press('action-failure', { action: 'thread-new', message: `flood ${i}` })).status);
  assert.ok(codes.includes(429), `refused past 30 a minute: ${codes.join(',')}`);
  noWords(file);

  // failures --hub reads the hub's file
  const x = spawnSync(process.execPath, [path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs'), 'failures', '--hub', '--json'], { cwd: base, env: { ...env, DEVTEAM_ROLE: 'operator' }, encoding: 'utf8' });
  assert.equal(x.status, 0, x.stderr);
  assert.equal(JSON.parse(x.stdout).length, lines(file).length);
});

// No run of 12 characters of any of the words is in the text, as written or as JSON holds it
const noRun = (text, words, why) => {
  const flat = text.toLowerCase();
  for (const w of words) for (const f of [w.toLowerCase(), JSON.stringify(w).slice(1, -1).toLowerCase(), w.replace(/\s+/g, ' ').toLowerCase()]) for (let i = 0; i + 12 <= f.length; i++) assert.ok(!flat.includes(f.slice(i, i + 12)), `${why}: "${f.slice(i, i + 12)}" of the owner's words is in ${text.slice(0, 600)}`);
};

test('the scrub: what a message quotes, every run of the body\'s strings, a dropped file\'s name and path, and a secret are cut; the kit\'s own words stay', () => {
  const K = scrubKit();
  const of = (o, body) => JSON.parse(K.actionFailureLine({ action: 'x', status: 400, error: 'e', ...o }, body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body)));
  const key = `ghp_${'a1B2'.repeat(9)}`;
  const body = { id: 't-20261110-101500123-owner', text: WORDS, title: 'Zebra launch title', choice: 'Gold tier', subject: { kind: 'item', quote: 'quoted Zebra bits here' }, files: [{ name: 'Board minutes.docx', path: '/home/x/uploads/2026-12-12-ab/Board minutes.docx' }], client: `c-${'1'.repeat(32)}` };
  const line = of({ error: `thread t-20261110-101500123-owner took ${WORDS} in Zebra launch title, pick Gold tier, see /home/x/uploads/2026-12-12-ab/Board minutes.docx`, stderr: `devteam: ${WORDS}\ntoken=${key}\nwhile reading /srv/data/private-report.csv\nquoted Zebra bits here` }, body);
  for (const f of ['error', 'stderr']) for (const w of ['Zebra', 'Gold', 'Board', 'minutes', 'private-report']) assert.ok(!line[f].includes(w), `${f} holds no ${w}: ${line[f]}`);
  assert.match(line.error, /^thread t-20261110-101500123-owner took \[cut\] in \[cut\], pick \[cut\], see .*\[file \.docx\]$/, 'the kit\'s words, and the id, stay');
  assert.ok(!line.stderr.includes(key), 'the secret is scrubbed');
  assert.match(line.stderr, /\[file \.csv\]/);
  assert.equal(line.files, 1);

  // (1) a value the kit cut short before quoting it, in any quotes, the words given or not
  const long = 'My landlord Mr. Abernathy wants 4,200 a month and I refuse to pay that';
  for (const [q, p] of [['"', '"'], ["'", "'"], ['`', '`'], ['“', '”'], ['„', '“'], ['‘', '’'], ['«', '»']]) for (const given of [{ result: { note: long } }, undefined]) {
    const l = of({ error: `result.note ${q}${long.slice(0, 40)}${p} does not match ^ok$`, stderr: `x\n  - result.note ${q}${long.slice(0, 7)}${p} does not match ^ok$` }, given);
    assert.equal(l.error, `result.note ${q}[cut]${p} does not match ^ok$`);
    assert.equal(l.stderr, `x - result.note ${q}[cut]${p} does not match ^ok$`);
  }
  assert.equal(of({ error: "that isn't the box's own; the owner's thread wasn't started" }).error, "that isn't the box's own; the owner's thread wasn't started", 'an apostrophe quotes nothing');
  assert.equal(of({ error: `note "${long.slice(0, 9)}` }).error, 'note "[cut]', 'a quote cut off before it closed');
  assert.equal(of({ stderr: `SyntaxError: Unexpected token 'M', "${long.slice(0, 10)}"... is not valid JSON` }).stderr, `SyntaxError: Unexpected token '[cut]', "[cut]"... is not valid JSON`);

  // (2) words over several lines, as written, as JSON escapes them (once, twice), and wrapped otherwise; another case
  const multi = 'First the zebra goes\nthen\tthe “marmalade”\n\n  and the caf\u00e9 bill';
  const twice = JSON.stringify(JSON.stringify(multi));
  for (const said of [multi, JSON.stringify(multi).slice(1, -1), twice.slice(3, -3), multi.replace(/\s+/g, ' '), multi.toUpperCase(), multi.normalize('NFD'), multi.replace('\u00e9', '\\u00e9')]) {
    const l = of({ error: `refused ${said} for now`, stderr: `at ${said}` }, { text: multi });
    for (const f of ['error', 'stderr']) { noRun(l[f], [multi], f); assert.doesNotMatch(l[f], /zebra|marmalade|bill/i); }
    assert.match(l.error, /^refused .*for now$/);
  }

  // (3) words across the 2000-byte cut: gone before the cut, at every offset
  const w3 = Array.from({ length: 12 }, (_, i) => `private${i} sentence${i} about${i}`).join(' ');
  for (let pad = 1900 - w3.length; pad < 2010; pad += 7) {
    const l = of({ stderr: `start ${w3} ${'k '.repeat(Math.ceil(pad / 2))}end` }, { notes: w3 });
    noRun(l.stderr, [w3], `pad ${pad}`);
    assert.doesNotMatch(l.stderr, /private|sentence\d|about\d/);
    assert.ok(Buffer.byteLength(l.stderr) <= 2004);
  }
  const tail = of({ stderr: `${'p'.repeat(5000)} ${WORDS} token=${key}` }, { text: WORDS });
  assert.ok(Buffer.byteLength(tail.stderr) <= 2004 && !tail.stderr.includes(key) && !tail.stderr.includes('Zebra'));

  // (4) a fragment of 12 characters or more, unquoted, from any key of the body, however deep, and from a body that is no JSON
  for (const b of [{ text: long }, { other: long }, { result: { rows: [[{ deep: [long] }]] } }, { [long]: 1 }, `{"text":"${long}`]) for (const at of [0, 5, 23]) {
    const l = of({ error: `names page ${long.slice(at, at + 12)}, not the page asked` }, b);
    noRun(l.error, [long], JSON.stringify(b));
    assert.match(l.error, /^names page \[cut\].* page asked$/);
  }
  // a body nested thousands deep, and one of 4 MB, are checked whole
  const deep = `${'['.repeat(5000)}${JSON.stringify(long)}${']'.repeat(5000)}`;
  noRun(of({ error: `took ${long.slice(3, 30)}` }, `{"result":${deep}}`).error, [long], 'deep');
  // its processor time, which other work on the machine doesn't stretch
  const t0 = process.cpuUsage();
  noRun(of({ error: `took ${long.slice(3, 30)}` }, { result: { pad: 'lorem ipsum '.repeat(340000), note: long } }).error, [long], '4 MB');
  const ms = process.cpuUsage(t0).user / 1000;
  assert.ok(ms < 100, `4 MB in ${ms} ms of processor time`);
  // a 1 MB one, under the 64 KB a string the scan takes: too big to check, as cheap
  const t1 = process.cpuUsage();
  of({ error: `took ${long.slice(3, 30)}` }, { result: { pad: '\u0130lorem ipsum '.repeat(80000), note: long } });
  assert.ok(process.cpuUsage(t1).user / 1000 < 100);

  // (5) an owner's word in the shape of an id is still their words: cut
  assert.equal(of({ error: 'saw password-123456 here' }, { text: 'password-123456' }).error, 'saw [cut] here');

  // (6) the promise checked on the line itself: a run of 6 of the body's characters anywhere it says, after
  // every cut, and the line keeps only where it was and the rule; here a quote inside the value, raw, which
  // closes the quoted span early and leaves a short word outside it
  for (const note of ['ab"hunter2x"cd', 'ab"Zephyr"cd']) {
    const l = of({ error: `result.note "${note}" does not match ^ok$`, stderr: `x - result.note "${note}" does not match ^ok$` }, { result: { note } });
    assert.deepEqual([l.error, l.stderr, l.withheld, l.where, l.rule], ["[withheld: matched the owner's words]", undefined, 'matched', 'result.note', 'does not match ^ok$']);
  }
  // as the kit says it now (the value in JSON's quotes), the scrub cuts it whole and nothing is withheld
  const fixed = of({ error: `result.note ${JSON.stringify('ab"hunter2x"cd')} does not match ^ok$` }, { result: { note: 'ab"hunter2x"cd' } });
  assert.deepEqual([fixed.error, fixed.withheld], ['result.note "[cut]" does not match ^ok$', undefined]);
  // and with the scrub's run cut taken out, the check on the line still keeps every word out
  const RUN_CUT = 'if (at) { for (const j of at) hit.fill(1, j, j + FAILURE_RUN); runs.delete(k); }';
  const noCut = scrubKit((c) => { assert.ok(c.includes(RUN_CUT), 'the run cut, as the scrub has it'); return c.replace(RUN_CUT, 'if (at) runs.delete(k);'); });
  for (const [error, body] of [[`took ${WORDS} and more`, { text: WORDS }], ['it said: my landlord Abernathy, again', { title: 'my landlord Abernathy wants rent' }], ['no thread q-x secretword-123456 here', { id: 'secretword-123456' }]]) {
    const l = JSON.parse(noCut.actionFailureLine({ action: 'x', status: 400, error, stderr: error }, JSON.stringify(body)));
    assert.equal(l.error, "[withheld: matched the owner's words]", error);
    assert.equal(l.stderr, undefined);
    assert.doesNotMatch(JSON.stringify(l), /marmalade|7781|Abernathy|landlord|secretword|123456/i);
  }
  // a body too big to check (over 64 KB a string, 256 KB in all) keeps nothing of what was said
  for (const big of [{ text: 'z'.repeat(70 * 1024) }, { a: 'z'.repeat(60 * 1024), b: 'y'.repeat(60 * 1024), c: 'x'.repeat(60 * 1024), d: 'w'.repeat(60 * 1024), e: 'v'.repeat(60 * 1024) }, { id: 'q-20261110-101500123-supervisor', text: 'u'.repeat(300 * 1024) }]) {
    const l = of({ error: 'refused: zzzzzz', stderr: 'it said yyyyyy' }, big);
    assert.deepEqual([l.error, l.stderr, l.withheld], ["[withheld: matched the owner's words]", undefined, 'too-big']);
  }
  assert.equal(of({ error: 'e' }, { id: 'q-20261110-101500123-supervisor', text: 'u'.repeat(300 * 1024) }).question, 'q-20261110-101500123-supervisor', 'its id still, from its start');

  // control, C1 and bidi characters never reach a line
  const esc = of({ error: 'a\u001b[2Jb\u202ec\u0085d' });
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/.test(esc.error), false, JSON.stringify(esc.error));
});

test('the line\'s file type, folding, short values, the kit\'s words and the 6-character check', () => {
  const K = scrubKit();
  const of = (o, body) => JSON.parse(K.actionFailureLine({ action: 'x', status: 400, error: 'e', ...o }, body === undefined ? null : JSON.stringify(body)));
  // a file's type only from a list of real ones: an ending that is a word of the owner's is "other"
  assert.deepEqual(['a.PDF', 'John.Divorce', 'notes', 'x.tar.gz', 'a.'].map((n) => K.fileExt(n)), ['.pdf', 'other', '', '.gz', '']);
  assert.equal(of({ error: 'cannot read /home/x/uploads/2026-12-12-ab/John.Divorce' }).error, 'cannot read [file other]');
  // a hyphen and an underscore fold to a space, and NFKC folds the rest (full width, ligatures), on both sides
  assert.equal(of({ error: 'saw my secret valuables here' }, { text: 'my_secret-valuables' }).error, 'saw [cut] here');
  assert.equal(of({ error: 'saw zebra marmalade here' }, { text: 'ｚｅｂｒａ ｍａｒｍａｌａｄｅ' }).error, 'saw [cut] here');
  // every short string of the body is cut whole, whichever field it came in
  assert.equal(of({ error: "ack: --by 2h isn't a time" }, { id: 'q-20261110-101500123-supervisor', by: '2h' }).error, "ack: --by [cut] isn't a time");
  assert.equal(of({ error: 'no scope acme here' }, { scope: 'acme' }).error, 'no scope [cut] here');
  // the check on the line: a run of 6 of the body's characters is a match, 5 is not
  assert.equal(K.failureLeaks(['ab zqxjkw cd'], ['zqxjkw']), true, 'six');
  assert.equal(K.failureLeaks(['ab zqxjk cd'], ['zqxjkw']), false, 'five');
  // a run of the kit's own words is no sign only while it is three words at most
  K.setVocab('the owner asked for this thread to stop');
  assert.equal(K.failureLeaks(['refused: the owner, then'], ['said the owner was']), false, 'two of the kit\'s words');
  assert.equal(K.failureLeaks(['refused: the owner asked for this thread'], ['the owner asked for this thread']), true, 'six of them: a quote');
  K.setVocab('');
  // stderr that says no more than the error (warnings and "devteam: " aside) is not kept twice
  assert.equal(of({ error: 'no such thread here', stderr: 'devteam: warning: slow disk\ndevteam: no such thread here\n' }).stderr, undefined);
  assert.equal(of({ error: 'no such thread here', stderr: 'devteam: no such thread here\nat line 3' }).stderr, 'devteam: no such thread here at line 3');
  // too big to check: the kit's own message (a length, kitSaid) is kept, and a strict field path is
  const huge = { id: 'q-20261110-101500123-supervisor', answer: 'z'.repeat(200000) };
  const said = 'That answer is 200,000 characters, and the most it holds is 20,000: shorten it by 180,000 characters. Your text is still in the box';
  assert.deepEqual([of({ error: said, kitSaid: true }, huge).error, of({ error: said, kitSaid: true }, huge).withheld], [said, undefined]);
  assert.deepEqual([of({ error: said }, huge).error, of({ error: said }, huge).withheld], ["[withheld: matched the owner's words]", 'too-big'], 'not marked the kit\'s: withheld');
  const big = { result: { note: 'z'.repeat(70 * 1024) } };
  assert.deepEqual([of({ error: 'the review result does not satisfy review/schema.json: - result.note "zz" does not match ^ok$' }, big).where, of({ error: 'refused: result.johnsdivorce is not allowed' }, big).where, of({ error: 'zebra.marmalade is bad' }, big).where], ['result.note', undefined, undefined]);
});

test('a day of 12,000 failures counts in under half a second, and the same failure again and again counts once', () => {
  // the count's declarations, run as the kit runs them (a vm context's globals are slow to reach: not for a timing)
  const K = new Function('fs', 'path', `${declared(['isObj', 'FAILURE_ROLES', 'failureWhen', 'failureWriter', 'failureId', 'failurePairs', 'FAILURE_SAME_MS', 'failureGroups', 'readActionFailures', 'failedSendsCount'])}\nreturn { failedSendsCount };`)(fs, path);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-failures-count-'));
  try {
    const f = path.join(dir, 'action-failures.jsonl');
    const now = Date.now();
    const at = (ms) => new Date(now - ms).toISOString();
    // 12,000 lines over 23 hours, none paired: a server line and a page report about another question, in turn
    const rows = Array.from({ length: 12000 }, (_, i) => ({ at: at(23 * 3600000 - i * 6900), source: i % 2 ? 'page' : 'server', action: 'thread-say', status: 400, question: `q-20261212-${String(100000000 + i).padStart(9, '0')}-supervisor`, error: i % 2 ? null : `refused ${i}` }));
    fs.writeFileSync(f, rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
    // processor time, the least of three: a busy machine's waits are not the count's (the count before took 7.5 s)
    let ms = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = process.cpuUsage();
      assert.equal(K.failedSendsCount(f, now), 12000);
      const t = process.cpuUsage(t0);
      ms = Math.min(ms, (t.user + t.system) / 1000);
    }
    assert.ok(ms < 500, `counted in ${Math.round(ms)} ms of processor time`);
    // a refused autosave every 2 s for ten minutes, and a limit that held back 7 more: one failure
    const draft = (ms, o = {}) => `${JSON.stringify({ at: at(ms), source: 'server', action: 'review-draft', id: 'q-20261212-000000000-supervisor', status: 400, error: 'refused', ...o })}\n`;
    fs.writeFileSync(f, Array.from({ length: 300 }, (_, i) => draft(700000 - i * 2000)).join(''));
    fs.appendFileSync(f, draft(1000, { limited: true, held_back: 7 }));
    assert.equal(K.failedSendsCount(f, now), 1);
    // the same an hour later is another
    fs.appendFileSync(f, draft(-3600000));
    assert.equal(K.failedSendsCount(f, now + 3600001), 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a page\'s report is a server line\'s copy only where one really matches, each line once', () => {
  const K = scrubKit();
  const T = Date.parse('2026-12-12T12:00:00Z');
  const at = (s) => new Date(T + s * 1000).toISOString();
  const [c, d] = [`c-${'1'.repeat(32)}`, `c-${'2'.repeat(32)}`];
  const S = (s, o) => ({ source: 'server', at: at(s), action: 'thread-say', status: 400, ...o });
  const P = (s, o) => ({ source: 'page', at: at(s), page_at: at(s), action: 'thread-say', status: 400, ...o });
  const left = (...rows) => rows.length - K.failurePairs(rows).size;
  assert.equal(left(S(0, { client: c }), P(1, { client: c })), 1, 'the same Send');
  assert.equal(left(S(0, {}), P(1, {})), 1, 'no Send id: the same action and status');
  assert.equal(left(P(0, { status: 502, client: c })), 1, 'a 502 with no server line');
  assert.equal(left(P(0, { status: 502, client: c }), S(5, { client: c }), P(6, { client: c })), 2, 'a 502, then the same Send refused by the dashboard');
  assert.equal(left(S(0, { client: c }), P(1, { client: d })), 2, 'another Send');
  assert.equal(left(S(0, { status: 403 }), P(1, {})), 2, 'another status');
  assert.equal(left(S(0, { client: c }), P(1, { client: c, status: 502 })), 2, 'one Send, another status: the gateway\'s, not this line');
  assert.equal(left(S(0, { client: c }), P(3600, { client: c, page_at: at(3600) })), 1, 'one Send and status: whenever the clocks say');
  assert.equal(left(S(0, { question: 'q-20261212-000000000-supervisor' }), P(1, { question: 'q-20261212-000000001-supervisor' })), 2, 'another question');
  assert.equal(left(S(0, { question: 'q-20261212-000000000-supervisor' }), P(1, { question: 'q-20261212-000000000-supervisor' })), 1, 'the same question');
  assert.equal(left(S(0, {}), P(1, { id: 'pending-3' })), 1, 'a pending id is the page\'s own');
  // a server line that names nothing (its body never read: a secret, an Origin or grant 403, a body cut off) is the
  // report's, whatever the report names; one that names another question is not
  const Q1 = 'q-20261212-000000001-supervisor';
  assert.equal(left(S(0, { action: 'secret' }), P(1, { action: 'secret', question: Q1, id: Q1 })), 1, 'a secret refused: once');
  assert.equal(left(S(0, { action: 'answer', status: 403 }), P(1, { action: 'answer', status: 403, id: Q1 })), 1, 'a grant\'s 403 on an answer: once');
  assert.equal(left(S(0, { action: 'answer', status: 403, question: 'q-20261212-000000000-supervisor' }), P(1, { action: 'answer', status: 403, question: Q1 })), 2, 'a 403 about another question: two');
  assert.equal(left(S(0, { action: 'answer', status: 403, thread: 't-20261212-000000000-owner' }), P(1, { action: 'answer', status: 403, question: Q1 })), 2, 'a line that names a thread names something');
  assert.equal(left(S(0, { action: 'answer' }), P(1, {})), 2, 'another action');
  assert.equal(left(S(0, {}), P(1, {}), P(2, {})), 2, 'one line is one report\'s');
  assert.equal(left(S(-7200, {}), P(10, { page_at: at(-3600) })), 2, 'a late report is of when the page saw it, or of when it came');
  assert.equal(left(S(0, {}), P(10, { page_at: at(-3600) })), 1, 'a page whose clock is an hour off: when it came is near');
  assert.equal(left(S(-3600, {}), P(10, { page_at: at(-3600) })), 1);
  assert.equal(left(S(0, { status: 413, action: 'secret' }), P(1, { status: null, action: 'secret' })), 1, 'a body cut off is no answer to the page');
  assert.equal(left(S(0, {}), P(1, { status: null })), 2, 'no answer, with no Send id to match');
});

// A dashboard of its own (its limits start empty), its file, and a post to it
const dash = async (t, name, extra = {}) => {
  const F = threadsFixture(name, { home: true });
  const later = cleanup(t);
  later(() => F.done());
  const start = async () => {
    const port = await freePort();
    const B = `http://127.0.0.1:${port}`;
    const d = startDashboard(F.old, F.env(extra), ['--port', String(port)]);
    later(() => d.stop());
    await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
    const post = (action, body, headers = {}) => fetch(`${B}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return Object.assign(post, { B });
  };
  return { F, start, file: path.join(F.old, 'docs/devteam/run/action-failures.jsonl') };
};
const commit = (F, files) => { for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(F.old, f)), { recursive: true }); fs.writeFileSync(path.join(F.old, f), text); } F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'files'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old); };
const firstId = (x) => x.split('\n')[0].trim();

test("over HTTP: no 12 characters of the owner's words reach the file, whatever a refused review's message quotes", { timeout: 300000 }, async (t) => {
  const { F, start, file } = await dash(t, 'failure-words');
  const strict = `^(?:ok|${'never-'.repeat(12)})$`;
  commit(F, {
    'review/page.html': '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n',
    'review/schema.json': JSON.stringify({ type: 'object', properties: { note: { type: 'string', pattern: strict }, notes: { type: 'array', items: { type: 'string', pattern: strict } } } }),
  });
  const Q = firstId(F.sup(['ask', '--kind', 'review', '--question', 'Does the page look right?', '--ref', 'main', '--page', 'review/page.html', '--result-schema', 'review/schema.json', '--stake', '1', '--urgency', '1']));
  const page = JSON.parse(F.owner(['questions', '--id', Q, '--json']))[0].review.page.sha256;
  const post = await start();
  const answer = async (extra) => {
    const result = { v: 1, question: Q, review_sha256: page, ...extra };
    const r = await post('review-answer', { id: Q, result, sha256: crypto.createHash('sha256').update(JSON.stringify(result)).digest('hex') });
    assert.equal(r.status, 400);
    return { said: (await r.json()).error, line: lines(file).at(-1) };
  };
  const long = 'My landlord Mr. Abernathy wants 4,200 a month and I refuse to pay that';
  const multi = 'The first private line\nthen a second "quoted" line\nand a third one after it';
  // a note over 40 characters, quoted cut short
  let a = await answer({ note: long });
  assert.ok(a.said.includes(long.slice(0, 40)), 'the page is told the words, as before');
  assert.match(a.line.error, /result\.note "\[cut\]" does not match \^/, 'the reason is still there');
  assert.ok(a.line.stderr === undefined || /result\.note "\[cut\]" does not match \^/.test(a.line.stderr), a.line.stderr);
  assert.equal(a.line.question, Q);
  // a quote inside the value: the kit quotes it as JSON does, so the scrub cuts it whole
  a = await answer({ note: 'ab"hunter2x"cd' });
  assert.match(a.line.error, /result\.note "\[cut\]" does not match \^/);
  assert.doesNotMatch(JSON.stringify(a.line), /hunter2x/);
  // over several lines, with quotes of its own
  a = await answer({ note: multi });
  assert.match(a.line.error, /result\.note "\[cut\]/);
  // twenty of them: more than 2000 bytes, so the cut falls inside
  const many = Array.from({ length: 20 }, (_, i) => `${i} sheep said ${long.slice(i)}`);
  a = await answer({ notes: many });
  assert.ok(a.said.length > 2000, `more than the cut: ${a.said.length}`);
  assert.ok(Buffer.byteLength(a.line.error) <= 2004 && (a.line.stderr === undefined || Buffer.byteLength(a.line.stderr) <= 2004));
  // an unquoted fragment
  a = await answer({ review_sha256: long });
  assert.ok(a.said.includes(`names page ${long.slice(0, 12)}, not`), a.said);
  assert.match(a.line.error, /names page \[cut\],? not the page asked/);
  const text = (settle(file), cliRead(fs.readFileSync, fs, file, 'utf8'));
  noRun(text, [long, multi, ...many], 'the file');
  assert.doesNotMatch(text, /landlord|Abernathy|private line|sheep/);
  assert.equal(lines(file).length, 5);
});

test('past a sender\'s limit a refusal is dropped, and a 5xx or a failed command kept: one line a minute, counting the rest', () => {
  let now = Date.parse('2026-12-12T12:00:00Z');
  let allowed = true;
  const wrote = [];
  const K = vm.runInNewContext(`${declared(['failureHeldBack', 'appendActionFailureNow'])}\n({ appendActionFailureNow });`, {
    Date: { now: () => now }, failureBy: () => ({ by: 'member', byId: 'abc' }), failureAllowed: () => allowed,
    actionFailureLine: (o) => `${JSON.stringify({ action: o.action, status: o.status, limited: o.limited, held_back: o.heldBack })}\n`,
    fs: { mkdirSync: () => {}, statSync: () => ({ size: 0 }), renameSync: () => {}, appendFileSync: (f, l) => wrote.push(JSON.parse(l)) }, path, ACTION_FAILURES_MAX: 1e9,
  });
  const send = (o) => K.appendActionFailureNow('f', { req: {}, action: 'thread-say', ...o });
  send({ status: 400 });
  assert.equal(wrote.length, 1, 'within the limit, kept');
  allowed = false;
  send({ status: 400 });
  send({ status: 403 });
  send({ status: 413 });
  assert.equal(wrote.length, 1, 'past it, a refusal is not kept');
  for (let i = 0; i < 5; i++) send({ status: 400, stderr: 'devteam: no such thread' });
  for (let i = 0; i < 3; i++) send({ status: 500 });
  assert.deepEqual(wrote.slice(1), [{ action: 'thread-say', status: 400, limited: true }, { action: 'thread-say', status: 500, limited: true }], 'a failed command and a 5xx: the first kept, marked');
  now += 61000;
  send({ status: 400, stderr: 'devteam: no such thread' });
  assert.deepEqual(wrote.at(-1), { action: 'thread-say', status: 400, limited: true, held_back: 4 }, 'a minute on: one more, and the four it stands for');
});

test('a line waits until the answer has gone: nothing of it is made in the request', async () => {
  let later = null;
  const made = [];
  const K = vm.runInNewContext(`${declared(['appendActionFailure'])}\n({ appendActionFailure });`, { setImmediate: (f) => { later = f; }, failureVocabLoad: async () => {}, appendActionFailureNow: (...a) => made.push(a) });
  K.appendActionFailure('f', { status: 400 }, 'raw');
  await new Promise((r) => { setTimeout(r, 20); });
  assert.deepEqual([made.length, typeof later], [0, 'function'], 'not before setImmediate runs it');
  later();
  await new Promise((r) => { setTimeout(r, 20); });
  assert.deepEqual(made, [['f', { status: 400 }, 'raw']]);
});

test('a refused 4 MB answer holds up no other request: its line is written after the answer, and too big to check, says nothing of it', { timeout: 300000 }, async (t) => {
  const { start, file } = await dash(t, 'failure-big');
  const post = await start();
  const quick = async () => { const t0 = performance.now(); await (await fetch(`${post.B}/api/none`)).arrayBuffer(); return performance.now() - t0; };
  const base = [];
  for (let i = 0; i < 15; i++) base.push(await quick());
  base.sort((x, y) => x - y);
  const big = JSON.stringify({ id: 'q-20261110-101500123-supervisor', result: { note: 'a private word '.repeat(260000) }, sha256: '0'.repeat(64) });
  // The request's own reading, parsing and hashing of 4 MB is in this wait, and so is whatever else the machine
  // runs: the quietest of up to five tries says what the dashboard itself needs. The line alone once took 7 s,
  // on every try; it is held to 100 ms of processor time in the scrub's test.
  let least = Infinity;
  for (let i = 0; i < 5 && least >= 500; i++) {
    let done = false;
    const sent = post('review-answer', big).then(async (r) => { await r.arrayBuffer(); return r.status; }).finally(() => { setTimeout(() => { done = true; }, 300); });
    const during = [];
    while (!done) during.push(await quick());
    assert.equal(await sent, 400);
    least = Math.min(least, Math.max(...during) - base[7]);
  }
  assert.ok(least < 500, `the longest wait beside it, ${Math.round(least)} ms over ${Math.round(base[7])} ms alone, at the quietest try`);
  const l = lines(file).at(-1);
  assert.deepEqual([l.action, l.status, l.error, l.withheld, l.question], ['review-answer', 400, "[withheld: matched the owner's words]", 'too-big', 'q-20261110-101500123-supervisor']);
  assert.doesNotMatch((settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')), /private word/);
});

test('the limits, the computer\'s mark, a secret\'s body, and a log that can\'t be written', { timeout: 300000 }, async (t) => {
  const { F, start, file } = await dash(t, 'failure-limits');
  const as = (id) => ({ 'x-devteam-person': `${id};name=Someone` });
  const MARK = { 'x-devteam-grant': 'g-abc123;owner-act=0;label=Laptop' };
  const sf = 'docs/devteam/project/settings.md';
  const sink = `${process.execPath} sink.mjs`;
  commit(F, { [sf]: cliRead(fs.readFileSync, fs, path.join(F.old, sf), 'utf8').replace('"gates": {}', `"gates": {}, "secret_commands": [${JSON.stringify(sink)}]`), 'sink.mjs': "let v = ''; process.stdin.on('data', (d) => { v += d; }).on('end', () => { process.stderr.write(`sink said ${v.toUpperCase()}`); process.exit(3); });\n" });
  const Qs = firstId(F.sup(['ask', '--kind', 'owner-action', '--question', 'Post the key', '--secrets', JSON.stringify([{ name: 'KEY', sink: `stdin:${sink}` }]), '--stake', '1', '--urgency', '1']));
  let post = await start();

  // the computer's mark: its page's report is taken (it acts on nothing), any other action but a thread's isn't
  let r = await post('action-failure', { action: 'answer', status: 403 }, MARK);
  assert.equal(r.status, 200, await r.clone().text());
  assert.deepEqual([lines(file).at(-1).source, lines(file).at(-1).by, /^[0-9a-f]{12}$/.test(lines(file).at(-1).by_id)], ['page', 'computer', true]);
  r = await post('answer', { id: Qs, answer: 'yes' }, MARK);
  assert.equal(r.status, 403);
  assert.deepEqual([lines(file).at(-1).source, lines(file).at(-1).by, lines(file).at(-1).action], ['server', 'computer', 'answer'], 'a computer with no person is never the owner');
  await post('answer', { id: Qs, answer: 'yes' }, { ...MARK, ...as('p-alex') });
  assert.equal(lines(file).at(-1).by, 'member', 'with a person it is the person\'s');
  assert.doesNotMatch((settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')), /abc123|Laptop|p-alex/);

  // a secret's body is never read for the log: refused, not JSON, failed by its sink (whose own output may
  // hold the value, changed past what the kit redacts), and cut off
  const VALUE = 'hunter2-Correct-Horse-battery';
  const last = () => lines(file).at(-1);
  // not even a size, a count or an id taken from that body
  r = await post('secret', { id: 'no-id', values: { KEY: VALUE }, text: VALUE, question: Qs, files: [] });
  assert.equal(r.status, 400);
  assert.deepEqual([last().action, last().status, last().error, last().words_size, last().id, last().question, last().files], ['secret', 400, 'missing or invalid fields', undefined, undefined, undefined, undefined]);
  r = await post('secret', `{"id":"${Qs}","values":{"KEY":"${VALUE}"`);
  assert.equal(r.status, 400);
  assert.equal(last().error, 'bad json');
  r = await post('secret', { id: Qs, values: { KEY: VALUE } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /HUNTER2/, 'the sink\'s output did hold it');
  assert.equal(last().error, 'the secret was not posted, or only in part (what the command said is not kept)');
  assert.equal(last().stderr, undefined);
  await post('secret', JSON.stringify({ id: Qs, values: { KEY: VALUE.repeat(200000) } })).catch(() => null);
  await until(() => last().status === 413, 'the cut-off body\'s line');
  assert.equal(last().action, 'secret');
  assert.doesNotMatch((settle(file), cliRead(fs.readFileSync, fs, file, 'utf8')), /hunter2|battery/i, 'no value in the file');

  // a fresh dashboard's limits: one sender's flood is its own 30, and spends nothing of the 120 in all
  post = await start();
  fs.rmSync(file);
  const flood = async (action, body, id, n) => { const out = []; for (let i = 0; i < n; i++) out.push((await post(action, body, as(id))).status); return out; };
  const bad = { title: 't\u0000', text: 'x' };
  await flood('thread-new', bad, 'p-one', 130);
  assert.equal(lines(file).length, 30, 'one sender: 30');
  for (const id of ['p-two', 'p-three', 'p-four']) await flood('thread-new', bad, id, 31);
  assert.equal(lines(file).length, 120, 'three more: 30 each, none lost to the first one\'s flood');
  await flood('thread-new', bad, 'p-five', 5);
  assert.equal(lines(file).length, 120, '120 in all');
  // a page's reports: the same two limits, counted apart from the server's own lines
  const report = { action: 'thread-say', message: 'no answer from the server' };
  const codes = await flood('action-failure', report, 'p-one', 35);
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.filter((c) => c === 429).length], [30, 5]);
  for (const id of ['p-two', 'p-three', 'p-four']) assert.ok((await flood('action-failure', report, id, 30)).every((c) => c === 200), `${id} isn't held by another's flood`);
  assert.deepEqual(await flood('action-failure', report, 'p-five', 2), [429, 429], '120 in all');

  // a log that can't be written (a folder where its file goes) holds up nothing: a send still goes, a refusal is still said
  post = await start();
  fs.rmSync(file);
  fs.mkdirSync(file);
  r = await post('thread-new', bad);
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'missing or invalid fields: title');
  assert.equal((await post('action-failure', report)).status, 200);
  r = await post('thread-new', { title: 'Pricing', text: 'Look at the pricing page' });
  assert.equal(r.status, 200, await r.clone().text());
  assert.ok(fs.statSync(file).isDirectory() && !fs.readdirSync(file).length, 'and nothing was written');
});

test('a failure report makes no build of the page\'s data stale, as any owner action does; a throw after the command began claims nothing was saved or not', { timeout: 300000 }, async (t) => {
  // the dashboard throws, as nothing foresaw, after a thread was started and before it says so
  const boom = 'const j = JSON.stringify; JSON.stringify = (v, ...r) => { if (v?.ok === true && /^t-\\d{8}-/.test(v.out)) throw new Error("could not say \\"Zebra marmalade owner words 7781, please\\" here"); return j(v, ...r); };';
  const { F, start, file } = await dash(t, 'failure-epoch', { DEVTEAM_DATA_REUSE_MS: '120000', NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(boom)}` });
  const post = await start();
  const built = async () => (await (await fetch(`${post.B}/api/data`)).json()).generated_at;
  const first = await built();
  assert.equal(await built(), first, 'a kept build answers the next read');
  assert.equal((await post('action-failure', { action: 'thread-say', status: 502 })).status, 200);
  assert.equal(await built(), first, 'a report changes nothing the data shows: the same build');
  await post('thread-new', { title: 't\u0000', text: 'x' });
  assert.notEqual(await built(), first, 'an owner action does');

  const r = await post('thread-new', { title: 'A thread', text: WORDS });
  assert.equal(r.status, 500);
  const { error } = await r.json();
  assert.match(error, /may or may not have been saved/);
  assert.doesNotMatch(error, /nothing was saved/);
  const l = lines(file).at(-1);
  assert.deepEqual([l.action, l.status, l.error, l.stderr], ['thread-new', 500, error, 'Error: could not say "[cut]" here']);
  assert.ok(F.owner(['thread', 'list']).includes('A thread'), 'and here it was: the thread is there');
  noWords(file);
});

test('a report that came late is paired with a server line from before --since', () => {
  const F = threadsFixture('failure-late', { home: true });
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  try {
    const now = Date.now();
    const at = (h) => new Date(now - h * 3600000).toISOString();
    const base = { port: 1, repo: 'r', action: 'thread-say', by: 'local', status: 400 };
    const f = path.join(F.old, 'docs/devteam/run/action-failures.jsonl');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, [{ ...base, at: at(30), source: 'server', error: 'a reason' }, { ...base, at: at(1), page_at: at(30), source: 'page', error: null }, { ...base, at: at(0.5), page_at: at(0.5), status: 502, by: 'owner', source: 'page', error: null }].map((l) => `${JSON.stringify(l)}\n`).join(''));
    const run = (...a) => spawnSync(process.execPath, [DT, ...a], { cwd: F.old, env: F.env({ DEVTEAM_ROLE: 'operator' }), encoding: 'utf8' }).stdout.trim();
    const said = run('failures', '--since', at(2)).split('\n');
    assert.equal(said.length, 2, said.join('\n'));
    assert.match(said[0], /the page saw a 400; the server's own line \(\S+\) has the reason$/);
    assert.match(said[1], / page owner thread-say 502: 502 from the gateway, no server line$/);
    // a line that withheld its message says where and what rule, and failures counts them
    fs.appendFileSync(f, `${JSON.stringify({ ...base, at: at(0.2), source: 'server', status: 400, error: "[withheld: matched the owner's words]", withheld: 'matched', where: 'result.note', rule: 'does not match ^ok$' })}\n`);
    const more = run('failures', '--since', at(2)).split('\n');
    assert.match(more.at(-2), /: \[withheld: matched the owner's words\] \(at result\.note, does not match \^ok\$\)$/);
    assert.match(more.at(-1), /^1 of these withheld their message/);
    // the same failure again and again is one line, ×n (a limit's held_back counted in); a cause whose own line
    // is a page's says what the page saw
    const ref = now - 0.1 * 3600000;
    const c = `c-${'7'.repeat(32)}`;
    for (let i = 0; i < 5; i++) fs.appendFileSync(f, `${JSON.stringify({ ...base, at: new Date(ref + i * 2000).toISOString(), source: 'server', action: 'review-draft', id: 'q-20261212-000000000-supervisor', error: 'refused draft', ...(i === 4 ? { limited: true, held_back: 3 } : {}) })}\n`);
    fs.appendFileSync(f, `${JSON.stringify({ ...base, at: new Date(ref + 20000).toISOString(), page_at: new Date(ref + 20000).toISOString(), source: 'page', by: 'owner', action: 'thread-new', status: 502, client: c, error: null })}\n`);
    fs.appendFileSync(f, `${JSON.stringify({ ...base, at: new Date(ref + 21000).toISOString(), page_at: new Date(ref + 21000).toISOString(), source: 'page', by: 'owner', action: 'thread-say', status: null, cause: c, error: 'not sent: the thread it was for was never started' })}\n`);
    const last = run('failures', '--since', at(2)).split('\n');
    assert.equal(last.filter((l) => / review-draft /.test(l)).length, 1, last.join('\n'));
    assert.match(last.find((l) => / review-draft /.test(l)), / review-draft 400 ×8 \(the last at \S+\) id=q-20261212-000000000-supervisor: refused draft$/);
    assert.match(last.find((l) => / thread-say -/.test(l)) ?? '', /\(after c-7{32}: the page saw a 502\)$/);
  } finally { F.done(); }
});

test('failures shows no control or bidi character a line in the file holds', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-failures-read-')));
  try {
    const home = path.join(base, 'home');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|TMUX)/.test(k)));
    Object.assign(env, { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(PORTS + 61), DEVTEAM_ROLE: 'operator' });
    const f = path.join(home, '.devteam', `hub-${PORTS + 61}-action-failures.jsonl`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `${JSON.stringify({ at: new Date().toISOString(), source: 'page', action: 'thread-say', status: null, error: 'one\u001b[2Jtwo\u202ethree', cause: 'x\u0007y', stderr: 'z\u009bw' })}\n`);
    const x = spawnSync(process.execPath, [SCRIPT, 'failures', '--hub'], { cwd: base, env, encoding: 'utf8' });
    assert.equal(x.status, 0, x.stderr);
    assert.match(x.stdout, /one \[2Jtwo three/);
    const j = spawnSync(process.execPath, [SCRIPT, 'failures', '--hub', '--json'], { cwd: base, env, encoding: 'utf8' });
    assert.equal(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(j.stdout), false, `--json too: ${JSON.stringify(j.stdout)}`);
    assert.equal(JSON.parse(j.stdout)[0].error, 'one [2Jtwo three');
    // the newest 200 failures are shown, and how many came before them
    fs.writeFileSync(f, Array.from({ length: 205 }, (_, i) => `${JSON.stringify({ at: new Date(Date.now() - (205 - i) * 1000).toISOString(), source: 'server', action: 'thread-say', status: 400, error: `refused ${i}` })}\n`).join(''));
    const many = spawnSync(process.execPath, [SCRIPT, 'failures', '--hub'], { cwd: base, env, encoding: 'utf8' }).stdout.trim().split('\n');
    assert.deepEqual([many.length, many[0], /refused 5$/.test(many[1]), /refused 204$/.test(many.at(-1))], [201, '… and 5 more before these (--since or --json for them)', true, true]);
    assert.equal(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(x.stdout), false, JSON.stringify(x.stdout));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

