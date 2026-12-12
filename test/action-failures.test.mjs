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

// words no log may hold, in any form
const WORDS = 'Zebra marmalade owner words 7781, please';
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const noWords = (f) => {
  const text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  assert.ok(!text.includes(WORDS) && !text.includes(WORDS.trim()) && !text.includes('Zebra marmalade'), `the owner's words are never in ${path.basename(f)}`);
};
// the words' size, as a bucket only (no hash, no exact length)
const bucket = (w) => { const n = Buffer.byteLength(w); return n < 100 ? '<100B' : n < 500 ? '100-499B' : n < 2000 ? '500-1999B' : n < 10000 ? '2-10KB' : '10KB+'; };

// The scrub, run as devteam.mjs declares it: its declarations read out of the script (test/split's item
// reader) and run in a context of their own, so taking out a cut or SCRUB_RULES turns these red.
const SCRIPT = path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs');
const declared = (names) => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  const all = items(src).items;
  const lines = src.split('\n');
  return names.map((n) => { const it = all.find((x) => x.kind === 'decl' && x.names.includes(n)); assert.ok(it, `${n} in devteam.mjs`); return lines.slice(it.line - 1, it.to).join('\n'); }).join('\n');
};
const scrubKit = () => {
  const code = `${declared(['UNSAFE_TEXT', 'UNSAFE_TEXT_ALL', 'isObj', 'nowIso', 'sha256', 'SCRUB_KEY', 'luhn', 'inFullSha', 'entropy', 'SCRUB_RULES', 'FAILURE_WORDS', 'failureId', 'failureClean', 'failureIds', 'failureStrings', 'wordsSize', 'fileExt', 'failureScrub', 'actionFailureLine', 'pageFailure', 'PAGE_FAILURE_KEYS'])}\n({ actionFailureLine, pageFailure });`;
  return vm.runInNewContext(code, { crypto, net, path, Buffer, URL });
};

test("a dashboard keeps each refused or failed owner action, and each failure its page reports, in run/action-failures.jsonl; failures reads them for the operator", { timeout: 300000 }, async (t) => {
  const F = threadsFixture('action-failures');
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
  assert.ok(Number.isFinite(Date.parse(L[0].at)));

  // (2) a command that fails: a say into a thread there is none of; its stderr is kept, scrubbed, and the error the page got
  const ghost = 't-20261110-101500123-owner';
  r = await post('thread-say', { id: ghost, text: `${WORDS} with a key ghp_${'a1B2'.repeat(9)}`, client });
  assert.equal(r.status, 400);
  const said = (await r.json()).error;
  L = lines(file);
  assert.equal(L.length, 2);
  assert.deepEqual([L[1].action, L[1].status, L[1].thread, L[1].id, L[1].client, L[1].error], ['thread-say', 400, ghost, ghost, client, said]);
  assert.ok(L[1].stderr && L[1].stderr.length <= 2001, `its stderr, at most 2000 bytes: ${L[1].stderr}`);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /ghp_/, 'nothing that looks like a key');

  // too long for a turn: refused in the owner's terms, and kept with what it said
  r = await post('thread-new', { title: 't', text: `${WORDS} ${'é'.repeat(1001)}` });
  assert.equal(r.status, 400);
  L = lines(file);
  assert.match(L.at(-1).error, /^That message is [\d,]+ bytes/);
  // an action from no page of its own (no Origin, no Sec-Fetch-Site): the 403 is kept too
  r = await fetch(`${B}/api/thread-new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 't', text: WORDS }) });
  assert.equal(r.status, 403);
  assert.deepEqual([lines(file).at(-1).action, lines(file).at(-1).status], ['thread-new', 403]);
  // an upload refused (here: from no page of its own) is kept with its reason, size and type, never its name
  r = await fetch(`${B}/upload?name=${encodeURIComponent('Secret plan for Zebra.pdf')}`, { method: 'POST', body: 'x'.repeat(10) });
  assert.equal(r.status, 403);
  const up = lines(file).at(-1);
  assert.deepEqual([up.action, up.status, up.file_type, up.body_bytes], ['upload', 403, '.pdf', 10]);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('Secret plan'), "never the file's name");
  // a member's request (a person header): by member, with a hashed id, never the name
  r = await post('thread-new', { title: 't\u0000', text: WORDS }, { 'x-devteam-person': 'alice@example.com;name=Alice' });
  assert.equal(r.status, 400);
  const mem = lines(file).at(-1);
  assert.deepEqual([mem.by, /^[0-9a-f]{12}$/.test(mem.by_id)], ['member', true]);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('alice') && !fs.readFileSync(file, 'utf8').includes('Alice'), 'no email or name');
  noWords(file);

  // the page's own report: exactly its keys, within bounds; refused bodies are kept nowhere
  const before = lines(file).length;
  for (const [body, why] of [
    ['{not json', 'bad JSON'],
    [{ message: 'x' }, 'no action'],
    [{ action: 'thread-say' }, 'no message'],
    [{ action: 'Thread Say', message: 'x' }, 'an action that is no name'],
    [{ action: 'thread-say', message: 'x'.repeat(2001) }, 'a message over 2000 characters'],
    [{ action: 'thread-say', message: 'x', id: 'two words' }, 'an id that is no id'],
    [{ action: 'thread-say', message: 'x', status: 1000 }, 'a status that is none'],
    [{ action: 'thread-say', message: 'x', text: WORDS }, 'a key it does not take (the words)'],
    [{ action: 'thread-say', message: 'ok\u001b[2Jcleared' }, 'an escape in the message'],
    [{ action: 'thread-say', message: 'x', cause: 'a\u202eb' }, 'a bidi override in the cause'],
    [{ action: 'thread-say', message: 'x\u0085y' }, 'a C1 character'],
    [{ action: 'thread-say', message: 'x', at: 'yesterday' }, 'an at that is no time'],
  ]) assert.equal((await post('action-failure', body)).status, 400, why);
  assert.equal((await fetch(`${B}/api/action-failure`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'thread-say', message: 'x' }) })).status, 403, "only from the dashboard's own page");
  assert.equal(lines(file).length, before, 'no line for a refused report');
  const first = "missing or invalid fields";
  r = await post('action-failure', { action: 'thread-say', message: "could not send: the thread wasn't started (its first words weren't saved), so this wasn't sent either", cause: first, id: 'pending-1', client, files: 2 });
  assert.equal(r.status, 200, await r.clone().text());
  L = lines(file);
  assert.deepEqual({ source: L.at(-1).source, action: L.at(-1).action, error: L.at(-1).error, cause: L.at(-1).cause, id: L.at(-1).id, client: L.at(-1).client, files: L.at(-1).files }, { source: 'page', action: 'thread-say', error: "could not send: the thread wasn't started (its first words weren't saved), so this wasn't sent either", cause: first, id: 'pending-1', client, files: 2 });
  // at most 30 a minute: the rest are refused (429) and not kept
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await post('action-failure', { action: 'thread-new', message: `flood ${i}` })).status);
  assert.ok(codes.includes(429), `refused past 30 a minute: ${codes.join(',')}`);
  assert.ok(lines(file).filter((x) => x.source === 'page').length <= 30, 'never more than 30 kept in the minute');

  // failures: the operator's read, newest last, one line each; it writes nothing
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const opEnv = { ...F.env({}), DEVTEAM_ROLE: 'operator' };
  const snap = fs.readFileSync(file);
  const status0 = spawnSync('git', ['status', '--porcelain'], { cwd: F.old, encoding: 'utf8' }).stdout;
  let x = spawnSync(process.execPath, [DT, 'failures'], { cwd: F.old, env: opEnv, encoding: 'utf8' });
  assert.equal(x.status, 0, x.stderr);
  assert.doesNotMatch(x.stderr, /only reads/);
  const shown = x.stdout.trim().split('\n');
  assert.equal(shown.length, lines(file).length);
  assert.match(shown[0], /^\S+Z server thread-new 400 client=c-7+: /);
  assert.match(shown[1], new RegExp(`^\\S+Z server thread-say 400 thread=${ghost} client=${client}: `));
  assert.ok(shown.some((l) => /page thread-say - id=pending-1 client=\S+: could not send: .* \(after: missing or invalid fields\)$/.test(l)), shown.join('\n'));
  assert.ok(!x.stdout.includes('Zebra marmalade'));
  x = spawnSync(process.execPath, [DT, 'failures', '--json', '--since', '2000-01-01T00:00:00Z'], { cwd: F.old, env: opEnv, encoding: 'utf8' });
  assert.equal(x.status, 0, x.stderr);
  assert.equal(JSON.parse(x.stdout).length, lines(file).length);
  x = spawnSync(process.execPath, [DT, 'failures', '--since', '2999-01-01T00:00:00Z'], { cwd: F.old, env: opEnv, encoding: 'utf8' });
  assert.equal(x.stdout.trim(), 'no failed owner actions since 2999-01-01T00:00:00Z');
  assert.notEqual(spawnSync(process.execPath, [DT, 'failures', '--since', 'yesterday'], { cwd: F.old, env: opEnv, encoding: 'utf8' }).status, 0, 'a --since that is no time is refused');
  assert.deepEqual(fs.readFileSync(file), snap, 'the read changed nothing in the file');
  assert.equal(spawnSync('git', ['status', '--porcelain'], { cwd: F.old, encoding: 'utf8' }).stdout, status0, 'nor in the repo');
  noWords(file);

  // past 5 MB the file moves to .1, and the read still sees both
  fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), source: 'server', action: 'pad', status: 400, error: 'p'.repeat(5 * 1024 * 1024) })}\n`);
  await post('thread-new', { title: 't\u0000', text: WORDS });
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
  assert.deepEqual([lines(file).at(-1).status, lines(file).at(-1).error], [400, 'missing or invalid fields']);
  noWords(file);

  // the page's report, signed by the gateway as a press is
  const n = lines(file).length;
  assert.equal((await ask(HUB, '/operator/action-failure', { headers: own, body: { action: 'thread-new', message: 'x' } })).status, 403, 'unsigned, on a box: refused');
  assert.equal((await press('action-failure', { action: 'thread-new', message: 'x', words: WORDS })).status, 400, 'a key it does not take');
  assert.equal((await press('action-failure', { action: 'thread-new' })).status, 400, 'no message');
  assert.equal(lines(file).length, n, 'refused reports are kept nowhere');
  r = await press('action-failure', { action: 'thread-say', message: "the thread wasn't started (its first words weren't saved), so this wasn't sent either", cause: 'the hub on this box is not answering', id: 'pending-2', files: 1 });
  assert.equal(r.status, 200);
  L = lines(file);
  assert.deepEqual({ source: L.at(-1).source, action: L.at(-1).action, cause: L.at(-1).cause, id: L.at(-1).id, files: L.at(-1).files }, { source: 'page', action: 'thread-say', cause: 'the hub on this box is not answering', id: 'pending-2', files: 1 });
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await press('action-failure', { action: 'thread-new', message: `flood ${i}` })).status);
  assert.ok(codes.includes(429), `refused past 30 a minute: ${codes.join(',')}`);
  noWords(file);

  // failures --hub reads the hub's file
  const x = spawnSync(process.execPath, [path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs'), 'failures', '--hub', '--json'], { cwd: base, env: { ...env, DEVTEAM_ROLE: 'operator' }, encoding: 'utf8' });
  assert.equal(x.status, 0, x.stderr);
  assert.equal(JSON.parse(x.stdout).length, lines(file).length);
});

test('the scrub: the words, a dropped file\'s name and path, and a secret are cut from the error and the stderr; stderr is cut to 2000 bytes before', () => {
  const K = scrubKit();
  const key = `ghp_${'a1B2'.repeat(9)}`;
  const body = JSON.stringify({ id: 't-20261110-101500123-owner', text: WORDS, title: 'Zebra launch title', subject: { kind: 'item', quote: 'quoted Zebra bits here' }, files: [{ name: 'Board minutes.docx', path: '/home/x/uploads/2026-12-12-ab/Board minutes.docx' }], client: `c-${'1'.repeat(32)}` });
  const line = JSON.parse(K.actionFailureLine({ source: 'server', action: 'thread-say', status: 400, error: `refused: "${WORDS}" in Zebra launch title, see /home/x/uploads/2026-12-12-ab/Board minutes.docx`, stderr: `devteam: ${WORDS}\ntoken=${key}\nwhile reading /srv/data/private-report.csv\nquoted Zebra bits here` }, body));
  for (const f of ['error', 'stderr']) {
    assert.ok(!line[f].includes('Zebra'), `${f}: the words, the title and the subject are cut: ${line[f]}`);
    assert.ok(!line[f].includes('Board minutes') && !line[f].includes('private-report'), `${f}: no file name: ${line[f]}`);
  }
  assert.match(line.error, /\[words\]/);
  assert.match(line.error, /\[file \.docx\]/, 'a path keeps only its extension');
  assert.ok(!line.stderr.includes(key), 'the secret is scrubbed');
  assert.match(line.stderr, /\[file \.csv\]/);
  assert.equal(line.files, 1);
  assert.equal(line.words_size, bucket([WORDS, 'Zebra launch title', 'quoted Zebra bits here'].join('\n')));
  // stderr past 2000 bytes: its last 2000 bytes, then scrubbed (a secret at the end still goes)
  const long = JSON.parse(K.actionFailureLine({ action: 'x', status: 400, error: 'e', stderr: `${'p'.repeat(5000)} ${WORDS} token=${key}` }, JSON.stringify({ text: WORDS })));
  assert.ok(Buffer.byteLength(long.stderr) <= 2004, `cut: ${Buffer.byteLength(long.stderr)}`);
  assert.ok(!long.stderr.includes(key) && !long.stderr.includes('Zebra'));
  // control, C1 and bidi characters never reach a line
  const esc = JSON.parse(K.actionFailureLine({ action: 'x', status: 400, error: 'a\u001b[2Jb\u202ec\u0085d' }));
  assert.equal(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/.test(esc.error), false, JSON.stringify(esc.error));
  assert.equal(K.pageFailure({ action: 'x', message: 'a\u001bb' }), null, 'a page report with an escape is refused');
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
    assert.equal(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(x.stdout), false, JSON.stringify(x.stdout));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

