// The cloud gateway (cloud/gateway.mjs) to a real hub and dashboard on a box: the owner's presses through it. Run: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { P, tmp, authenticator, gateway, cleared, bareProject, until } from './lib/kit-1211-gateway.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The same, with nothing standing in for the hub: a box's real hub behind the gateway. What the hub
// refuses comes back as its own refusal, with its reason, never as "an older kit".
test('the gateway to a real hub on a box: a signed press is kept as the owner\'s, and the hub\'s own refusals come back as they are', { timeout: 240000 }, async () => {
  const gw = await gateway('operator-real');
  const base = fs.mkdtempSync(path.join(tmp, 'real-hub-'));
  const A = bareProject(base, 'alpha');
  const home = path.join(base, 'home');
  const noTmux = path.join(base, 'tmux');
  fs.mkdirSync(home);
  fs.mkdirSync(noTmux);
  const keyFile = path.join(base, 'thread-key.pub');
  fs.writeFileSync(keyFile, gw.g.threadPublicKey());
  // a box as its hub sees one: the public URL, the gateway's public key, and a tmux with no server
  // (so nothing on this machine is ever typed into)
  const env = { ...process.env, HOME: home, TMUX_TMPDIR: noTmux, DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: keyFile };
  const d = spawn(process.execPath, [path.join(A, 'docs/devteam/scripts/devteam.mjs'), 'dashboard'], { cwd: A, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  d.stdout.on('data', (b) => { out += b; });
  d.stderr.on('data', (b) => { out += b; });
  try {
    assert.equal((await gw.claim(authenticator())).status, 200);
    await until(() => out.includes(`127.0.0.1:${P}`), `the dashboard (${out})`);
    await until(async () => (await gw.req('GET', '/operator/threads')).status === 200, 'the hub\'s threads, through the gateway');
    const empty = await gw.req('GET', '/operator/threads');
    assert.deepEqual([empty.json.threads, empty.json.operator.box, empty.json.operator.can_start], [[], true, false]);

    // the owner's press, signed by the gateway and checked by the hub and by the owner's command
    const made = await gw.req('POST', '/operator/thread-new', { body: { title: 'the box', text: 'is anyone there?' } });
    assert.equal(made.status, 200, made.body);
    const id = made.json.out.split('\n')[0];
    assert.match(id, /^ot-/);
    const [t] = (await gw.req('GET', '/operator/threads')).json.threads;
    assert.deepEqual([t.id, t.title, t.signed, t.turns.map((u) => [u.by, u.text, u.signed])], [id, 'the box', true, [['owner', 'is anyone there?', true]]]);

    // what the press asked for and can't have: the hub's 400, with its reason
    const closed = await gw.req('POST', '/operator/thread-say', { body: { id: 'ot-20260101-000000000-abcdef', text: 'x' } });
    assert.equal(closed.status, 400);
    assert.match(closed.json.error, /no operator thread ot-20260101-000000000-abcdef/);
    // a press the hub won't take (the key the box holds is not this gateway's): its 403 and why,
    // not a 502 that blames the kit
    fs.writeFileSync(keyFile, crypto.generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }));
    const refused = await gw.req('POST', '/operator/thread-say', { body: { id, text: 'still there?' } });
    assert.equal(refused.status, 403, refused.body);
    assert.match(refused.json.error, /only through the box's gateway \(its signature is not the gateway's\)/);
    assert.deepEqual(Object.keys(refused.json), ['error'], 'the reason and nothing else of the hub\'s answer');
    fs.rmSync(keyFile);
    const off = await gw.req('POST', '/operator/thread-say', { body: { id, text: 'still there?' } });
    assert.equal(off.status, 403);
    assert.match(off.json.error, /no gateway key/);
    // and with the key back, the same thread takes the next turn
    fs.writeFileSync(keyFile, gw.g.threadPublicKey());
    assert.equal((await gw.req('POST', '/operator/thread-say', { body: { id, text: 'still there?' } })).status, 200);
    const [again] = (await gw.req('GET', '/operator/threads')).json.threads;
    assert.deepEqual(again.turns.map((u) => [u.text, u.signed]), [['is anyone there?', true], ['still there?', true]]);
  } finally { d.kill(); await new Promise((r) => { if (d.exitCode !== null || d.signalCode !== null) return r(); d.once('exit', r); }); await gw.close(); }
});

// kit-287: on a box the owner's goal approval reaches the dashboard through the gateway's plain proxy
// (it is no signed post), body and all: the press is recorded once, a body the server can't take
// comes back as the server said it, and pressing again after it's recorded records nothing more.
test("a goal's approval pressed through the gateway is recorded once", { timeout: 240000 }, async () => {
  const gw = await gateway('goal-approve', { env: cleared() });
  let d = null;
  let out = '';
  try {
    const base = fs.mkdtempSync(path.join(tmp, 'goal-approve-'));
    const A = bareProject(base, 'alpha');
    const home = path.join(base, 'home');
    const noTmux = path.join(base, 'tmux');
    fs.mkdirSync(home);
    fs.mkdirSync(noTmux);
    const keyFile = path.join(base, 'thread-key.pub');
    fs.writeFileSync(keyFile, gw.g.threadPublicKey());
    // a box as its dashboard sees one, its own HOME, and a tmux with no server
    const env = { ...cleared(), HOME: home, TMUX_TMPDIR: noTmux, DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: keyFile };
    for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'TMUX', 'TMUX_PANE']) delete env[k];
    const dt = (args) => { const r = spawnSync(process.execPath, [path.join(A, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: A, env: { ...env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8' }); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
    const O = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim(); const G1 = dt(['goal', 'add', '--title', 'Admins pay alone', '--outcome', 'admins pay alone', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', '--priority', '1', '--from', O]).split('\n')[0].trim();
    dt(['goal', 'reading', G1, '--run']);
    dt(['goal', 'set', G1, '--milestones', JSON.stringify([{ title: 'Most admins pay alone', target: 80, preconditions: [1], tickets: 2 }])]);
    const Q = dt(['ask', '--kind', 'goal-approval', '--goal', G1, '--question', 'Approve the design?', '--recommendation', 'Yes', '--links', JSON.stringify([{ title: 'The design', path: 'docs/devteam/project/designs/x.md' }])]).split('\n')[0].trim();
    const asked = () => JSON.parse(dt(['questions', '--all', '--json'])).find((x) => x.id === Q);
    d = spawn(process.execPath, [path.join(A, 'docs/devteam/scripts/devteam.mjs'), 'dashboard'], { cwd: A, env, stdio: ['ignore', 'pipe', 'pipe'] });
    d.stdout.on('data', (b) => { out += b; });
    d.stderr.on('data', (b) => { out += b; });
    assert.equal((await gw.claim(authenticator())).status, 200);
    // the port the dashboard took, as it says it, never assumed
    const on = Number(await until(() => /dashboard on http:\/\/127\.0\.0\.1:(\d+)/.exec(out)?.[1], `the dashboard (${out})`));
    await until(async () => (await gw.req('GET', '/api/data', { on: 'alpha' })).status === 200, `the hub to list the dashboard on ${on}`);
    const goalDecide = (body) => gw.req('POST', '/api/goal-decide', { on: 'alpha', body, headers: { 'sec-fetch-site': 'same-origin' } });
    // a verdict the server doesn't take: its refusal, as it said it, and nothing recorded
    const bad = await goalDecide({ id: G1, verdict: 'yes' });
    assert.equal(bad.status, 400, bad.body);
    assert.match(bad.json.error, /^missing or invalid fields(?:: [a-z_]+)?$/);
    assert.equal(asked().status, 'open');
    // the page's own press: recorded, the question answered Approve and the goal ready
    const ok = await goalDecide({ id: G1, verdict: 'approve' });
    assert.equal(ok.status, 200, ok.body);
    assert.equal(ok.json.ok, true, ok.body);
    assert.deepEqual([asked().status, asked().answer], ['answered', 'Approve']);
    const goal = JSON.parse(dt(['goal', 'list', '--json'])).find((g) => g.id === G1);
    assert.equal(goal.status, 'ready');
    // pressed again: refused (nothing is up for approval), and still one decision and one answer
    const again = await goalDecide({ id: G1, verdict: 'approve' });
    assert.equal(again.status, 400, again.body);
    const lines = fs.readdirSync(path.join(A, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(A, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    assert.equal(lines.filter((l) => l.type === 'goal' && l.op === 'set' && l.id === G1 && l.decision?.verdict === 'approve').length, 1, 'one decision');
    assert.equal(lines.filter((l) => l.type === 'question' && l.op === 'set' && l.id === Q && l.answer !== undefined).length, 1, 'one answer');
  } finally { if (d) { d.kill(); await new Promise((r) => { if (d.exitCode !== null || d.signalCode !== null) return r(); d.once('exit', r); }); } await gw.close(); }
});
