// kit-1418 (outside-door@1): a project writes outside lines for a system only on a private repo, with
// its owner's yes to a one-way-door question naming that system, and with gitleaks present
// (outsideAllowed); and every outside line is scanned with gitleaks before it is written, a secret
// redacted in the line's values (outsideScan). Both run inside a fixture project's own kit (a copy
// whose dispatch calls them), over the fixture's log, with gh and gitleaks faked on the PATH
// (lib/outside-door-fake.mjs). Each test names its check (A1…) in kit-1418's acceptance table.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fleetFixture, line } from './lib/kit.mjs';
import { outsideDoorFake } from './lib/outside-door-fake.mjs';
import { kitProbe, kitInner, textFns } from './lib/kit-code.mjs';
import { kitCode } from './lib/kit-line.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
// the checkout's own kit (a fixture's holds its probe, a second copy of the script)
const KIT = fileURLToPath(new URL('../docs/devteam', import.meta.url));
const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
const RATE = ['--stake', '1', '--urgency', '1'];
// the real gitleaks, if this machine has one (looked up before any fake is on the PATH)
const REAL_GITLEAKS = String(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, 'gitleaks')).find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) ?? null;

let F, old, fake, PROBE, LOG, BASE;
before(() => {
  F = fleetFixture('outside-door');
  old = F.old;
  // origin as GitHub names it: the door reads its visibility by owner/repo (the fake gh answers)
  F.g(['remote', 'set-url', 'origin', 'git@github.com:acme-co/widgets.git'], old);
  // the fixture's own kit, its dispatch calling the door: { system } | { steps, visibilityFile } | { fn: 'scan', lines }
  PROBE = kitProbe(path.join(old, 'docs/devteam'), 'outside-probe.mjs', {
    names: ['out', 'outsideAllowed', 'outsideScan'],
    body: "  const call = JSON.parse(process.env.OUTSIDE_PROBE);\n  const step = (s) => { if (s.visibility !== undefined) fs.writeFileSync(call.visibilityFile, s.visibility); return outsideAllowed(s.system); };\n  out(JSON.stringify(call.fn === 'scan' ? outsideScan(call.lines) : call.steps ? call.steps.map(step) : outsideAllowed(call.system)));",
  });
  fake = outsideDoorFake(path.join(F.base, 'fake'));
  LOG = path.join(old, 'docs/devteam/run/log');
  BASE = path.join(F.base, 'log-at-init');
  // init writes no log line: a test's log starts empty, or as init left it
  if (fs.existsSync(LOG)) fs.cpSync(LOG, BASE, { recursive: true });
});
after(() => F?.done());

// each test starts from the log init left, a private repo, gitleaks present and finding nothing
const fresh = () => {
  fs.rmSync(LOG, { recursive: true, force: true });
  if (fs.existsSync(BASE)) fs.cpSync(BASE, LOG, { recursive: true });
  fs.rmSync(path.join(old, 'docs/devteam/run/cache'), { recursive: true, force: true });
  fake.visibility('PRIVATE');
  fake.gitleaks(true);
  fake.secrets([]);
  fake.scanMode('ok');
  fake.versionExit(0);
};
// extra environment for one probe, over the fake's
const withEnv = (extra) => ({ env: { ...fake.env(F.env({})), ...extra } });
const probe = (call, { ghTimeoutMs, env } = {}) => {
  const r = spawnSync(process.execPath, [PROBE], { cwd: old, env: { ...(env ?? fake.env(F.env({}), ghTimeoutMs)), DEVTEAM_OWN_KIT: '1', OUTSIDE_PROBE: JSON.stringify(call) }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
  return JSON.parse(r.stdout);
};
const allowed = (system = 'acme', opts) => probe({ system }, opts);
const ask = (question, ...more) => F.ok(old, ['ask', '--question', question, ...RATE, ...more], SUP).split('\n')[0].trim();
const door = (question, ...more) => ask(question, '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes', ...more);
const answer = (q, choice) => F.ok(old, ['answer', q, '--choice', choice]);
const view = (q) => JSON.parse(F.ok(old, ['questions', '--id', q, '--json']))[0];
const supFile = () => path.join(LOG, fs.readdirSync(LOG).find((f) => /^supervisor-.*\.jsonl$/.test(f)));
const refused = (r, reason, label) => { assert.equal(r.ok, false, `${label}: ${JSON.stringify(r)}`); assert.equal(r.reason, reason, `${label}: ${r.why}`); assert.ok(r.why.length > 10); };

test('A1 open: a private repo and the owner\'s Yes, as recommended, to a one-way door naming outside:acme', () => {
  fresh();
  const q = door('May this project keep outside:acme observations, names and meeting text, in its log?');
  answer(q, 'Yes');
  assert.deepEqual(allowed('acme'), { ok: true, system: 'acme', question: q, visibility: 'PRIVATE' }, 'A1');
  const call = fake.ghCalls().at(-1);
  assert.deepEqual(call.args, ['repo', 'view', 'github.com/acme-co/widgets', '--json', 'visibility', '--jq', '.visibility'], "A1: origin's repo by name, on github.com");
});

test('A2 the repo: PUBLIC, INTERNAL, a failed read and a timed-out read each refuse, naming why', () => {
  fresh();
  answer(door('May this project keep outside:acme lines from its meetings in git?'), 'Yes');
  fake.visibility('PUBLIC');
  refused(allowed(), 'repo-public', 'A2: PUBLIC');
  fake.visibility('INTERNAL');
  refused(allowed(), 'repo-internal', 'A2: INTERNAL');
  fake.visibility('FAIL');
  refused(allowed(), 'repo-unread', 'A2: a failed read');
  fake.visibility('HANG');
  const hung = allowed('acme', { ghTimeoutMs: 1000 });
  refused(hung, 'repo-timeout', 'A2: a timed-out read');
  assert.match(hung.why, /within 1 s/, 'A2: DEVTEAM_GH_TIMEOUT_MS, under DEVTEAM_TEST, sets the timeout');
  fake.visibility('private');
  refused(allowed(), 'repo-unread', 'A2: lowercase private');
  fake.visibility('PRIVATE extra');
  refused(allowed(), 'repo-unread', 'A2: PRIVATE and more text');
  fake.visibility('PRIVATE');
  assert.equal(allowed().ok, true, 'A2: the same door opens on PRIVATE');
  assert.equal(allowed('acme', { ghTimeoutMs: -5 }).ok, true, 'A2: a timeout that is no positive integer reads as 15 s');
});

// kit-1653: DEVTEAM_GH_TIMEOUT_MS is a test's knob, read only while DEVTEAM_TEST is set (non-empty); without it a
// gh slower than the knob, and well inside the real bound, is waited for. The env is the fake's, with the knob, and
// DEVTEAM_TEST given outright: '' (unset, as the kit reads it) or '1'.
const knob = (ms, testing) => ({ ...fake.env(F.env({})), DEVTEAM_GH_TIMEOUT_MS: String(ms), DEVTEAM_TEST: testing ? '1' : '' });

test('A28 outsideAllowed: without DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS is ignored and a gh slower than it is waited for; with it, the read times out', () => {
  fresh();
  answer(door('May this project keep outside:acme notes from its calls in git?'), 'Yes');
  fake.visibility('SLOW 1000 PRIVATE');
  const waited = allowed('acme', { env: knob(200, false) });
  assert.equal(waited.ok, true, `A28: without DEVTEAM_TEST, gh gets its 15 s: ${JSON.stringify(waited)}`);
  const short = allowed('acme', { env: knob(200, true) });
  refused(short, 'repo-timeout', 'A28: with DEVTEAM_TEST');
  assert.match(short.why, /within 0\.2 s/, 'A28: with DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS sets the timeout');
});

test('A29 the canvas editor\'s repo read (canvasSession\'s askRepo): without DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS is ignored; with it, the read times out', async () => {
  fresh();
  fake.visibility('SLOW 1000 PRIVATE');
  // askRepo alone, taken by name from inside canvasSession, over the fixture's origin and the fake's gh
  const { text } = kitInner(KIT, 'askRepo');
  const indent = /^[ \t]*/.exec(text)[0];
  const repoRead = (env) => textFns(text.split('\n').map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n'), ['askRepo'], {
    execFile: (cmd, args, opts, cb) => execFile(cmd, args, { ...opts, env }, cb),
    mainRoot: old,
    ghSpec: (u) => (/github\.com[:/]acme-co\/widgets/.test(u) ? 'acme-co/widgets' : null),
    process: { env },
    setTimeout, clearTimeout,
    GH_MS: 5000,
  }).askRepo().then((r) => ({ ...r })); // out of the vm's realm, for deepEqual
  assert.deepEqual(await repoRead(knob(200, false)), { name: 'acme-co/widgets', public: false }, 'A29: without DEVTEAM_TEST, gh gets its 5 s');
  // git's read of origin runs under the same timer, so only gh's answer is asserted: a slow git is no defect
  assert.equal((await repoRead(knob(200, true))).public, null, 'A29: with DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS sets the timeout');
});

test('A30 no read of DEVTEAM_GH_TIMEOUT_MS in the kit counts without DEVTEAM_TEST', () => {
  const reads = kitCode(KIT).flatMap((f) => fs.readFileSync(path.join(KIT, f), 'utf8').split('\n').map((l, i) => ({ at: `${f}:${i + 1}`, l })))
    .filter(({ l }) => l.includes('DEVTEAM_GH_TIMEOUT_MS') && !/^\s*\/\//.test(l));
  assert.ok(reads.length >= 3, `A30: the kit reads DEVTEAM_GH_TIMEOUT_MS (${reads.length} lines)`);
  // a read is guarded only in one of the two forms the kit uses: DEVTEAM_TEST ? <read> : NaN, or (DEVTEAM_TEST && <read>)
  const READ = '(?:Math\\.trunc\\()?Number\\(process\\.env\\.DEVTEAM_GH_TIMEOUT_MS\\)';
  const GUARDED = new RegExp(`(?<![!\\w.])process\\.env\\.DEVTEAM_TEST \\? ${READ}\\)? : NaN|\\(process\\.env\\.DEVTEAM_TEST && ${READ}\\)`);
  const bare = reads.filter(({ l }) => !GUARDED.test(l) || l.split('DEVTEAM_GH_TIMEOUT_MS').length !== 2);
  assert.deepEqual(bare.map((r) => r.at), [], 'A30: each read is DEVTEAM_TEST ? <read> : NaN or (DEVTEAM_TEST && <read>), once a line');
});

test('A3 no question names outside:acme', () => {
  fresh();
  refused(allowed(), 'no-question', 'A3');
});

test('A4 a question of another class naming outside:acme, answered Yes, opens nothing', () => {
  fresh();
  const q = ask('Should outside:acme notes be summarised weekly?', '--choices', YN, '--recommendation', 'Yes');
  answer(q, 'Yes');
  assert.equal(view(q).kind !== 'one-way-door' && view(q).matched, true);
  refused(allowed(), 'not-door', 'A4');
});

test('A5 a door naming outside:other opens nothing for acme', () => {
  fresh();
  answer(door('May this project keep outside:other observations in git for good?'), 'Yes');
  refused(allowed('acme'), 'no-question', 'A5');
  assert.equal(allowed('other').ok, true, 'A5: it opens other');
});

test('A6 an unanswered door', () => {
  fresh();
  door('May this project write outside:acme meeting notes to its log?');
  refused(allowed(), 'unanswered', 'A6');
});

test('A7 a door the owner answered against its recommendation', () => {
  fresh();
  answer(door('May this project record outside:acme people and their words in git?'), 'No');
  refused(allowed(), 'not-recommended', 'A7');
});

test('A8 answered by the supervisor: a Yes it recorded from chat, or an answer line it wrote itself', () => {
  fresh();
  const q = door('May this project store outside:acme observations permanently?');
  F.ok(old, ['answer', q, 'Yes', '--from-chat', '--said', 'Yes, go ahead'], SUP);
  assert.deepEqual([view(q).status, view(q).answered_by, view(q).channel, view(q).matched], ['answered', 'owner', 'chat', true], 'the kit counts it as the owner\'s answer');
  refused(allowed(), 'not-owner', 'A8: a Yes recorded from chat');
  fresh();
  const q2 = door('May this project store outside:acme observations in git for good?');
  fs.appendFileSync(supFile(), line({ id: q2, type: 'question', op: 'set', at: new Date().toISOString(), by: 'supervisor', answer: 'Yes', choice: 'Yes', question_hash: view(q2).hash }));
  refused(allowed(), 'unanswered', 'A8: a line the supervisor wrote');
});

test('A9 an older Yes, then a newer door naming outside:acme the owner declined', () => {
  fresh();
  answer(door('May this project keep outside:acme observations in its history?'), 'Yes');
  assert.equal(allowed().ok, true);
  const q2 = door('Should outside:acme lines go on being written now that the team has grown?');
  answer(q2, 'No');
  const r = allowed();
  refused(r, 'not-recommended', 'A9');
  assert.ok(r.why.includes(q2), 'A9: the newer door decides');
});

test('A10 the visibility is read at every call, never cached (counted)', () => {
  fresh();
  answer(door('May this project put outside:acme observations in the log?'), 'Yes');
  const before = fake.ghCalls().length;
  const rs = probe({ steps: [{ system: 'acme' }, { system: 'acme', visibility: 'PUBLIC' }, { system: 'acme', visibility: 'PRIVATE' }], visibilityFile: path.join(fake.state, 'visibility') });
  assert.deepEqual(rs.map((r) => r.ok), [true, false, true], 'A10: a change between two calls in one process is seen');
  assert.equal(fake.ghCalls().length - before, 3, 'A10: one gh read per call');
  allowed();
  assert.equal(fake.ghCalls().length - before, 4, 'A10: and one more for the next process');
});

test('A11 outside:acme inside a longer token (outside:acme-two) does not name acme', () => {
  fresh();
  answer(door('May this project keep outside:acme-two observations in the log?'), 'Yes');
  refused(allowed('acme'), 'no-question', 'A11');
  assert.equal(allowed('acme-two').ok, true, 'A11: it names acme-two');
  fresh();
  answer(door('May this project keep outside:acme.io observations in the log?'), 'Yes');
  refused(allowed('acme'), 'no-question', 'A11: outside:acme.io');
  for (const text of ['xoutside:acme', 'Outside:acme']) {
    fresh();
    answer(door(`May this project keep ${text} observations in the log?`), 'Yes');
    refused(allowed('acme'), 'no-question', `A11: ${text}`);
  }
});

test('A12 a door naming two systems opens neither', () => {
  fresh();
  answer(door('May this project keep outside:acme and outside:other observations in git?'), 'Yes');
  refused(allowed('acme'), 'many-systems', 'A12: acme');
  refused(allowed('other'), 'many-systems', 'A12: other');
});

test("A13 a recommendation whose label isn't Yes opens nothing, even answered as recommended", () => {
  fresh();
  const q = ask('May this project keep outside:acme observations, names included?', '--kind', 'one-way-door', '--choices', JSON.stringify([{ label: 'Allow it' }, { label: 'Keep it out' }]), '--recommendation', 'Allow it');
  answer(q, 'Allow it');
  assert.equal(view(q).matched, true);
  refused(allowed(), 'not-yes', 'A13');
});

test('A14 a door rewritten after its answer counts as unanswered', () => {
  fresh();
  const q = door('May this project keep outside:acme observations in its log?');
  answer(q, 'Yes');
  assert.equal(allowed().ok, true);
  const f = supFile();
  const text = fs.readFileSync(f, 'utf8');
  assert.ok(text.includes('in its log?'));
  fs.writeFileSync(f, text.split('\n').map((l) => (l.includes(`"id":"${q}"`) && l.includes('"op":"new"') ? l.replace('in its log?', 'in its log, and mail too?') : l)).join('\n'));
  assert.equal(view(q).rewritten, true);
  refused(allowed(), 'unanswered', 'A14');
});

test('A15 of two answered doors naming outside:acme, the one answered later decides', () => {
  fresh();
  const q1 = door('May this project keep outside:acme observations in git?');
  const q2 = door('Should outside:acme meeting notes stay in the repo for good?');
  answer(q2, 'No');
  answer(q1, 'Yes');
  assert.deepEqual(allowed(), { ok: true, system: 'acme', question: q1, visibility: 'PRIVATE' }, 'A15: asked first, answered last');
});

test('A16 no gitleaks on the path refuses, naming it', () => {
  fresh();
  answer(door('May this project keep outside:acme observations, scanned for secrets?'), 'Yes');
  fake.gitleaks(false);
  const r = allowed();
  refused(r, 'no-gitleaks', 'A16');
  assert.match(r.why, /gitleaks is not on the path/, 'A16');
  fake.gitleaks(true);
  fake.versionExit(3);
  const v = allowed();
  refused(v, 'no-gitleaks', 'A16: gitleaks version exits 3');
  assert.match(v.why, /exit 3/, 'A16: gitleaks version exits 3');
  fake.versionExit(0);
  assert.equal(allowed().ok, true);
});

const LINES = () => [
  { v: 1, id: 'o-1', type: 'observation', subject: 'Standup', detail: 'nothing to see', source_key: 'k-1' },
  { v: 1, id: 'o-2', type: 'observation', subject: 'Call sekrit-0001', detail: 'Ana pasted sekrit-0001 in the chat, twice: sekrit-0001', source_key: 'k-2', source_ref: 'meet-42', refs: ['t-1'], imported: { system: 'acme', id: 'r-2', url: 'https://example.com/r/2', props: { note: 'key sekrit-0001', tags: ['a', 'sekrit-0001', 3], n: 4 } } },
];

test('A17 outsideScan: one gitleaks run with the project config; a hit in line 2 redacted in its values, every field kept', () => {
  fresh();
  fake.secrets([{ rule: 'fake-key', secret: 'sekrit-0001' }]);
  const before = fake.gitleaksCalls().filter((c) => c.args[0] === 'stdin').length;
  const r = probe({ fn: 'scan', lines: LINES() }, withEnv({ GITLEAKS_CONFIG: '/nowhere/gitleaks.toml', GITLEAKS_CONFIG_TOML: '[extend]' }));
  const runs = fake.gitleaksCalls().filter((c) => c.args[0] === 'stdin');
  assert.equal(runs.length - before, 1, 'A17: gitleaks ran once over the lines');
  const run = runs.at(-1);
  assert.equal(fs.realpathSync(run.cwd), fs.realpathSync(old));
  assert.equal(run.args[run.args.indexOf('--config') + 1], path.join(old, '.gitleaks.toml'), "A17: the project's .gitleaks.toml");
  assert.deepEqual(run.env, {}, "A17: a caller's GITLEAKS_CONFIG and GITLEAKS_CONFIG_TOML don't reach gitleaks");
  assert.deepEqual(run.input.split('\n').filter(Boolean).map((l) => JSON.parse(l)), LINES(), 'A17: one JSON line per line, in order');
  const want = LINES();
  want[1].subject = 'Call [secret]';
  want[1].detail = 'Ana pasted [secret] in the chat, twice: [secret]';
  want[1].imported.props.note = 'key [secret]';
  want[1].imported.props.tags[1] = '[secret]';
  assert.deepEqual(r, { lines: want, redacted: 5, problems: [] }, 'A17: redacted in subject, detail (twice), a props string and an array item: five hits');
});

test('A18 outsideScan: a hit that spans JSON syntax is a problem with its rule and row', () => {
  fresh();
  fake.secrets([{ rule: 'fake-span', secret: 'see","source_key' }]);
  const lines = [{ v: 1, subject: 'a', detail: 'see', source_key: 'k' }];
  const r = probe({ fn: 'scan', lines });
  assert.deepEqual(r.problems.map((p) => [p.row, p.rule]), [[1, 'fake-span']], 'A18');
  assert.deepEqual(r.lines, lines, 'A18: the line unchanged');
  assert.equal(r.redacted, 0, 'A18: nothing redacted');
});

test('A19 outsideScan: a secret still in the line once redacted (also in source_ref) is a problem', () => {
  fresh();
  fake.secrets([{ rule: 'fake-key', secret: 'sekrit-0002' }]);
  const lines = [{ v: 1, subject: 'a', detail: 'b' }, { v: 1, subject: 'x', detail: 'got sekrit-0002', source_ref: 'sekrit-0002' }];
  const r = probe({ fn: 'scan', lines });
  assert.equal(r.lines[1].detail, 'got [secret]');
  assert.deepEqual(r.problems.map((p) => [p.row, p.rule]), [[2, 'fake-key']], 'A19');
});

test('A20 outsideScan fails closed when gitleaks fails, gives no report, or is missing', () => {
  fresh();
  const lines = [{ v: 1, subject: 'a', detail: 'b' }];
  for (const mode of ['fail', 'garbage', 'fail-report']) {
    fake.scanMode(mode);
    const r = probe({ fn: 'scan', lines });
    assert.equal(r.lines, null, `A20: ${mode}`);
    assert.match(r.error, /gitleaks/);
  }
  fake.scanMode('ok');
  fake.gitleaks(false);
  assert.match(probe({ fn: 'scan', lines }).error, /gitleaks is not on the path/, 'A20: missing');
});

test('A23 outsideScan: a secret inside a longer one leaves nothing of the longer one', () => {
  fresh();
  fake.secrets([{ rule: 'fake-short', secret: 'sekrit-77' }, { rule: 'fake-long', secret: 'xx-sekrit-77-yy' }]);
  const r = probe({ fn: 'scan', lines: [{ v: 1, subject: 's', detail: 'got xx-sekrit-77-yy here' }] });
  assert.deepEqual([r.lines[0].detail, r.problems], ['got [secret] here', []], 'A23');
});

test('A26 outsideScan: two secrets that overlap, neither inside the other, leave nothing of either', () => {
  fresh();
  const a = `${'A'.repeat(24)}-${'B'.repeat(10)}`;
  const b = `${'B'.repeat(10)}-${'C'.repeat(20)}`;
  fake.secrets([{ rule: 'fake-a', secret: a }, { rule: 'fake-b', secret: b }]);
  const r = probe({ fn: 'scan', lines: [{ v: 1, subject: 's', detail: `x ${'A'.repeat(24)}-${'B'.repeat(10)}-${'C'.repeat(20)} y and ${b} z` }] });
  assert.deepEqual([r.lines[0].detail, r.redacted, r.problems], ['x [secret] y and [secret] z', 3, []], 'A26');
});

test('A27 the repo read is the one pushed to: one fetch url, every push url the same repo, gh asked on github.com without GH_HOST or GH_REPO', () => {
  fresh();
  answer(door('May this project keep outside:acme observations in git?'), 'Yes');
  const g = (...args) => F.g(args, old);
  const reset = () => {
    for (const k of ['remote.origin.pushurl', 'url.git@github.com:acme-co/mirror.git.pushinsteadof']) spawnSync('git', ['config', '--unset-all', k], { cwd: old });
    g('config', '--replace-all', 'remote.origin.url', 'git@github.com:acme-co/widgets.git');
  };
  try {
    const calls = fake.ghCalls().length;
    g('config', 'remote.origin.pushurl', 'git@github.com:acme-co/public-mirror.git');
    refused(allowed(), 'repo-unknown', 'A27: a pushurl naming another repo');
    // no part of a credential in a push url reaches the refusal text, whatever the url's shape: each
    // piece is built here (so no file holds one) and carries FAKE-CRED, so any part of one shows.
    // Each form is planted on github.com and on another host (a form naming no host, once), with what
    // the refusal says origin pushes to there: GitHub's owner/repo when it can be named, else the
    // scheme and host alone, else nothing of the url.
    const p = (n) => ['FAKE', 'CRED', n].join('-');
    const none = "another url, none of it shown (its host can't be told apart from its userinfo)";
    const forms = [
      ['user:password', (h, r) => `https://u:${p(1)}@${h}/${r}.git`, '"acme-co/other"', '"https://git.example.com"'],
      ['token as user', (h, r) => `https://${p(1)}@${h}/${r}.git`, '"acme-co/other"', '"https://git.example.com"'],
      ["raw '@' in the password", (h, r) => `https://u:${p(1)}@${p(2)}@${h}/${r}.git`, '"https://github.com"', '"https://git.example.com"'],
      ["raw '/' in the password", (h, r) => `https://u:${p(1)}/${p(2)}@${h}/${r}.git`, none, none],
      ["raw '/' in a token", (h, r) => `https://${p(1)}/${p(2)}@${h}/${r}.git`, none, none],
      ["raw '#' in the password", (h, r) => `https://u:${p(1)}#${p(2)}@${h}/${r}.git`, '"acme-co/other"', none],
      ["raw '?' in the password", (h, r) => `https://u:${p(1)}?${p(2)}@${h}/${r}.git`, '"acme-co/other"', none],
      ['token in the query', (h, r) => `https://${h}/${r}.git?private_token=${p(1)}`, '"https://github.com"', '"https://git.example.com"'],
      ['token in the fragment', (h, r) => `https://${h}/${r}.git#${p(1)}`, '"https://github.com"', '"https://git.example.com"'],
      ['token in a query before the path', (h, r) => `https://${h}?private_token=${p(1)}/${r}.git`, '"https://github.com"', '"https://git.example.com"'],
      ['token in a fragment before the path', (h, r) => `https://${h}#${p(1)}/${r}.git`, '"https://github.com"', '"https://git.example.com"'],
      ['token in the port slot', (h, r) => `https://${h}:${p(1)}/${r}.git`, '"https://github.com"', '"https://git.example.com"'],
      ["token after a '\\' in the host", (h, r) => `https://${h}\\${p(1)}/${r}.git`, none, none],
      ["token after a ';' in the host", (h, r) => `https://${h};token=${p(1)}/${r}.git`, none, none],
      ['ssh user:password', (h, r) => `ssh://u:${p(1)}@${h}:22/${r}.git`, '"ssh://github.com"', '"ssh://git.example.com"'],
      ['scp user:password', (h, r) => `u:${p(1)}@${h}:${r}.git`, '"github.com"', '"git.example.com"'],
      ['a line break after the token', (h, r) => `https://${p(1)}\n@${h}/${r}.git`, none, none],
      ['an IPv6 host', () => `https://u:${p(1)}@[::1]:8080/acme/other.git`, '"https://[::1]"'],
      ['a local path holding a token', () => `/srv/git/u:${p(1)}@y/other.git`, none],
      ['a local path', () => '/srv/git/other.git', none],
    ];
    const leaks = [];
    const texts = [];
    for (const [form, url, onGithub, elsewhere] of forms) {
      for (const [h, repo, said] of url.length ? [['github.com', 'acme-co/other', onGithub], ['git.example.com', 'acme/other', elsewhere]] : [['no host', '', onGithub]]) {
        reset();
        g('config', 'remote.origin.pushurl', url(h, repo));
        const r = allowed();
        refused(r, 'repo-unknown', `A27: a pushurl, ${form} on ${h}`);
        if (/fake-cred/i.test(r.why)) leaks.push(`${form} on ${h}: ${r.why}`);
        if (r.why !== `origin pushes to ${said}, not acme-co/widgets, the repo whose visibility would be read`) texts.push(`${form} on ${h}: ${r.why}`);
      }
    }
    // the fetch url's repo name is printed in every later refusal, so one holding a token names no repo
    for (const h of ['github.com', 'git.example.com']) {
      reset();
      g('config', '--replace-all', 'remote.origin.url', `https://${h}?private_token=${p(1)}/acme-co/widgets.git`);
      const r = allowed();
      if (r.ok || /fake-cred/i.test(r.why)) leaks.push(`a token in a fetch url's query on ${h}: ${JSON.stringify(r)}`);
      else if (r.why !== "origin names no GitHub owner/repo, so GitHub can't say this repo is private") texts.push(`a token in a fetch url's query on ${h}: ${r.why}`);
    }
    // nor does a garbled name: an owner or repo of only dots, or a host label starting or ending in '-'
    for (const url of ['https://github.com/../widgets.git', 'https://github.com/acme-co/..', 'https://-.example.com/acme-co/widgets.git', 'https://ghe-.example.com/acme-co/widgets.git']) {
      reset();
      g('config', '--replace-all', 'remote.origin.url', url);
      const r = allowed();
      if (r.ok || r.why !== "origin names no GitHub owner/repo, so GitHub can't say this repo is private") texts.push(`a garbled fetch url ${url}: ${JSON.stringify(r)}`);
    }
    assert.deepEqual(leaks, [], 'A27: no refusal shows any part of a credential');
    assert.deepEqual(texts, [], 'A27: each refusal names the repo, or the scheme and host alone, or nothing of the url');
    reset();
    g('config', 'url.git@github.com:acme-co/mirror.git.pushInsteadOf', 'git@github.com:acme-co/widgets.git');
    refused(allowed(), 'repo-unknown', 'A27: a pushInsteadOf naming another repo');
    reset();
    g('config', '--add', 'remote.origin.url', 'git@github.com:acme-co/other.git');
    g('config', 'remote.origin.pushurl', 'git@github.com:acme-co/widgets.git');
    refused(allowed(), 'repo-unknown', 'A27: two fetch urls, though it pushes only to the repo read');
    assert.equal(fake.ghCalls().length, calls, 'A27: no repo was read for any of them');
    reset();
    g('config', 'remote.origin.pushurl', 'https://github.com/acme-co/widgets.git');
    assert.equal(allowed().ok, true, 'A27: a pushurl naming the same repo opens');
    reset();
    assert.equal(allowed('acme', withEnv({ GH_HOST: 'ghe.example.com', GH_REPO: 'acme-co/public' })).ok, true);
    const call = fake.ghCalls().at(-1);
    assert.deepEqual([call.args[2], call.env], ['github.com/acme-co/widgets', {}], 'A27: gh asked on github.com, GH_HOST and GH_REPO not passed');
  } finally { reset(); }
});

test('A24 outsideScan: gitleaks:allow in outside text hides no secret', () => {
  fresh();
  fake.secrets([{ rule: 'fake-key', secret: 'sekrit-0003' }]);
  const r = probe({ fn: 'scan', lines: [{ v: 1, subject: 's', detail: 'sekrit-0003 gitleaks:allow' }] });
  assert.ok(fake.gitleaksCalls().at(-1).args.includes('--ignore-gitleaks-allow'), 'A24: run with --ignore-gitleaks-allow');
  assert.deepEqual([r.lines[0].detail, r.redacted], ['[secret] gitleaks:allow', 1], 'A24');
});

test('A25 a newer answered door naming outside:acme and another system closes what an older Yes opened', () => {
  fresh();
  answer(door('May this project keep outside:acme observations in git?'), 'Yes');
  assert.equal(allowed('acme').ok, true);
  answer(door('Should outside:acme and outside:other lines both stop being written?'), 'No');
  refused(allowed('acme'), 'many-systems', 'A25');
});

// CI's rest jobs install gitleaks and set DEVTEAM_TEST_GITLEAKS=1, so there this can't skip itself
test('A21 outsideScan with the real gitleaks and the project config: a token in a detail is redacted, beside gitleaks:allow too', { skip: REAL_GITLEAKS || process.env.DEVTEAM_TEST_GITLEAKS === '1' ? false : 'gitleaks is not on PATH' }, () => {
  assert.ok(REAL_GITLEAKS, 'DEVTEAM_TEST_GITLEAKS=1 but gitleaks is not on PATH');
  fresh();
  // made at run time, so no literal key sits in this file for a scanner to find
  const token = `${'gh'}p_${'aB3dE5fG7hI9jK1lM3nO5pQ7rS9tU1vW3xY5'}`;
  const r = probe({ fn: 'scan', lines: [{ v: 1, subject: 'x', detail: 'clean' }, { v: 1, subject: 'y', detail: `token ${token} pasted` }, { v: 1, subject: 'z', detail: `again ${token} gitleaks:allow` }] }, { env: F.env({}) });
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual([r.redacted, r.lines[1].detail, r.lines[2].detail, r.problems], [2, 'token [secret] pasted', 'again [secret] gitleaks:allow', []], 'A21: redacted, gitleaks:allow or not');
});
