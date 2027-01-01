// machine accounts --use: the one move of a box's Claude accounts between claude-swap and ccswap
// (kit-2110). Two stand-in tools over a made-up folder, behind the image's own launcher; never the
// machine's real ones. The kit's paths under /opt and its list of accepted ccswap releases are constants,
// so the fixture edits them in its own copy of the kit: no variable can change them on a real box.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bareProject, until, write } from './lib/kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'accounts-move-')));
const home = path.join(base, 'home');
const root = path.join(home, '.local/share/claude-swap');
const at = (...p) => path.join(base, ...p);
const WORD = path.join(home, '.devteam/accounts-tool');
const CLAIM = path.join(home, '.devteam/accounts-rotate-4999.json');
const COPY = path.join(home, '.devteam/ccswap-move');
const STORED = path.join(root, 'cache/usage.json');
const TOOL = { 'claude-swap': at('opt/claude-swap/bin/cswap'), ccswap: at('opt/ccswap/bin/ccswap') };
const LAUNCHER = at('usr/bin/cswap');
let kit;

// Time that jumps: a wait of 200 ms or more moves the shared clock on instead of sleeping, and a
// stand-in can move it too, so a two-minute wait and a 40-second call each take a moment.
const CLOCK = at('clock');
const PRELOAD = `import fs from 'node:fs';
const real = Date.now.bind(Date), wait = Atomics.wait;
const ahead = () => { try { return Number(fs.readFileSync(${JSON.stringify(CLOCK)}, 'utf8')) || 0; } catch { return 0; } };
Date.now = () => real() + ahead();
Atomics.wait = (a, i, v, ms) => { if (!(ms >= 200)) return wait(a, i, v, ms); fs.writeFileSync(${JSON.stringify(CLOCK)}, String(ahead() + ms)); return wait(a, i, v, 5); };
// a full disk, for the word alone: the file is made and nothing goes in
const put = fs.writeFileSync;
fs.writeFileSync = (f, ...a) => { if (!String(f).startsWith(${JSON.stringify(`${WORD}.`)}) || !fs.existsSync(${JSON.stringify(at('full'))})) return put(f, ...a); put(f, ''); throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };`;
// A stand-in for either tool, in shell since a case starts four of them: it notes each call with the
// word, the claim and the stored readings as they were then, and gives its planned answer. Its clock is
// the test's. Its plan is a folder: version, answer (NOW is the time), hook, takes, fails.
const STANDIN = (tool) => `#!/bin/sh
plan='${at(`plan-${tool}`)}'
if [ "$1" = --version ]; then echo "${tool === 'ccswap' ? 'ccswap' : 'cswap'} $(cat "$plan/version")"; exit 0; fi
ahead=$(cat '${CLOCK}' 2>/dev/null) || ahead=0
now=$(( $(date +%s%3N) + ahead ))
printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' '${tool}' "$*" "$(cat '${WORD}' 2>/dev/null)" "$(sed 's/.*"at":\\([0-9]*\\).*/\\1/' '${CLAIM}' 2>/dev/null)" "$now" "$(cat '${STORED}' 2>/dev/null)" >> '${at('calls')}'
[ ! -f "$plan/hook" ] || /bin/sh "$(cat "$plan/hook")" >/dev/null 2>&1
[ ! -f "$plan/takes" ] || echo $(( ahead + $(cat "$plan/takes") )) > '${CLOCK}'
[ ! -f "$plan/fails" ] || exit 1
${tool === 'ccswap' ? `mkdir -p '${path.dirname(STORED)}'; echo 'written by ccswap' > '${STORED}'\n` : ''}sed "s/NOW/$(date -u -d "@$(( now / 1000 ))" +%Y-%m-%dT%H:%M:%SZ)/g" "$plan/answer"
`;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const tree = (dir) => fs.readdirSync(dir, { recursive: true }).sort().map((f) => { const s = fs.statSync(path.join(dir, f)); return s.isFile() ? `${f} ${s.mode.toString(8)} ${sha(fs.readFileSync(path.join(dir, f)))}` : f; });
const word = () => (fs.existsSync(WORD) ? `${fs.readFileSync(WORD, 'utf8')}@${Math.round(fs.statSync(WORD).mtimeMs / 1000)}` : null);
const calls = () => (fs.existsSync(at('calls')) ? fs.readFileSync(at('calls'), 'utf8').split('\n').filter(Boolean).map((l) => { const [tool, args, was, claim, now, stored] = l.split('\t'); return { tool, args, word: was, claim: Number(claim), now: Number(now), stored }; }) : []);
const OK = (number, more = {}) => ({ number, email: `a${number}@example.test`, active: number === 1, usageStatus: 'ok', usageFetchedAt: 'NOW', usage: { fiveHour: { pct: 10 } }, ...more });
const ROWS = () => [OK(1, { alias: 'one' }), OK(2), OK(3, { disabled: true })];
const plan = (tool, { accounts = ROWS(), version = tool === 'ccswap' ? '9.9.9' : '1.9.0', ...more } = {}) => {
  const dir = at(`plan-${tool}`);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries({ version, answer: JSON.stringify({ schemaVersion: 1, accounts }), ...more })) write(path.join(dir, k), String(v));
};
const sequence = (accounts = {}) => write(path.join(root, 'sequence.json'), JSON.stringify({ activeAccountNumber: 1, sequence: [1, 2, 3], accounts: { 1: { email: 'a1@example.test', alias: 'one' }, 2: { email: 'a2@example.test' }, 3: { email: 'a3@example.test', disabled: true }, ...accounts } }));
const env = (extra = {}) => ({ PATH: `${path.dirname(LAUNCHER)}:/usr/bin:/bin`, HOME: home, TMPDIR: base, DEVTEAM_PUBLIC_URL: 'https://box.example.test', DEVTEAM_HUB_PORT: '4999', DEVTEAM_ROLE: 'supervisor', NODE_OPTIONS: `--import ${at('clock.mjs')}`, ...extra });
const dt = (args, extra) => { const r = spawnSync(process.execPath, [path.join(kit, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: kit, env: env(extra), encoding: 'utf8', timeout: 100000 }); return { ...r, said: `${r.stdout}${r.stderr}` }; };
const run = (args, extra) => { const r = spawnSync(process.execPath, [path.join(kit, 'docs/devteam/scripts/devteam.mjs'), 'machine', 'accounts', ...args], { cwd: kit, env: env(extra), encoding: 'utf8', timeout: 100000 }); return { ...r, said: `${r.stdout}${r.stderr}` }; };
const move = (extra, ...more) => run(['--use', 'ccswap', ...more], extra);
const back = (extra) => run(['--use', 'claude-swap'], extra);
// a question and the owner's answer to it, asked and answered with the kit's own commands
const answered = ({ question, context }, words) => {
  const of = (r) => { assert.equal(r.status, 0, r.said); return r.stdout.split('\n')[0].trim(); };
  const from = of(dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the question came from']));
  // after a no the kit asks the same again only with what changed
  const q = of(dt(['ask', '--question', question, '--context', context, '--recommendation', 'yes', '--class', 'merge-chore', '--reasons', 'missing-info', '--stake', '2', '--urgency', '2', '--from', from, '--new-because', 'the settings were looked at again']));
  of(dt(['answer', q, words], { DEVTEAM_ROLE: '' }));
  return q;
};
// the same as lines of the log, which starts no command: a case with six answers would take minutes
let lines = 0;
const line = (by, o) => {
  const ahead = fs.existsSync(CLOCK) ? Number(fs.readFileSync(CLOCK, 'utf8')) : 0; // as the commands see the time
  const d = new Date(Date.now() + ahead + lines++).toISOString();
  const id = o.id ?? `q-${d.slice(0, 10).replaceAll('-', '')}-${d.slice(11, 23).replace(/[:.]/g, '')}-${by}`;
  const file = path.join(kit, `docs/devteam/run/log/${by}-${d.slice(0, 7)}.jsonl`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify({ v: 1, op: 'new', ...o, type: 'question', id, at: d, by })}\n`);
  return id;
};
const told = (q, answer = null, { recommendation = 'yes', ...more } = {}) => {
  const id = line('supervisor', { kind: 'owner-decision', class: 'merge-chore', ...q, recommendation });
  if (answer !== null) line('owner', { op: 'set', id, answer, ...more });
  return id;
};
// the question a refusal says to ask
const asked = () => { const [, question, context] = /^--question: (.*)\n--context:\n([^]*)/m.exec(move().said) ?? []; return { question, context: context?.trim() }; };
// a refusal: exit 1, the words, and the folder and the switch as they were
function refused(words, extra, ...more) {
  const was = [tree(root), word()];
  const r = move(extra, ...more);
  assert.equal(r.status, 1, `it should refuse with ${words}, and said: ${r.said}`);
  assert.match(r.said, words);
  assert.deepEqual([tree(root), word()], was, 'the accounts\' folder and the switch are as they were');
  return r;
}

before(() => {
  fs.mkdirSync(base, { recursive: true });
  kit = bareProject(base, 'project');
  // the 45 seconds a tool gets too, so a case can see one stopped (runCswap, in cswap-list.mjs); the
  // move's own tools and launcher, in accounts.mjs
  const edits = {
    'cswap-list.mjs': [["encoding: 'utf8', timeout: 45000", "encoding: 'utf8', timeout: Number(process.env.TOOL_GETS_MS ?? 45000)"]],
    'accounts.mjs': [["const ACCEPTED = [];", "const ACCEPTED = ['9.9.9'];"], ["'/opt/claude-swap/bin/cswap'", JSON.stringify(TOOL['claude-swap'])], ["'/opt/ccswap/bin/ccswap'", JSON.stringify(TOOL.ccswap)], ["const LAUNCHER = '/usr/local/bin/cswap'", `const LAUNCHER = ${JSON.stringify(LAUNCHER)}`]],
  };
  for (const [name, pairs] of Object.entries(edits)) {
    const f = path.join(kit, 'docs/devteam/scripts/lib', name);
    let text = fs.readFileSync(f, 'utf8');
    for (const [from, to] of pairs) {
      assert.equal(text.split(from).length, 2, `${name} says ${from} once`);
      text = text.replace(from, () => to);
    }
    fs.writeFileSync(f, text);
  }
  write(at('clock.mjs'), PRELOAD);
  for (const [tool, file] of Object.entries(TOOL)) { write(file, STANDIN(tool)); fs.chmodSync(file, 0o755); }
  const df = fs.readFileSync(path.join(here, '../cloud/Dockerfile'), 'utf8').split('\n');
  const from = df.findIndex((l) => l.startsWith('COPY ') && l.endsWith("<<'EOF' /usr/local/bin/cswap"));
  write(LAUNCHER, `${df.slice(from + 1, df.indexOf('EOF', from)).join('\n')}\n`.replace('/opt/ccswap/bin/ccswap', TOOL.ccswap).replace('/opt/claude-swap/bin/cswap', TOOL['claude-swap']));
  fs.chmodSync(LAUNCHER, 0o755);
  fs.symlinkSync('cswap', at('usr/bin/claude-swap'));
});
after(() => fs.rmSync(base, { recursive: true, force: true }));
beforeEach(() => {
  // not the whole home: the kit keeps its compiled self in ~/.cache, and would build it again each time
  // the project's log too: the kit won't ask what another case's owner already decided
  for (const f of [path.join(home, '.devteam'), path.join(home, '.local'), path.join(kit, 'docs/devteam/run/log'), at('calls'), at('full'), CLOCK]) fs.rmSync(f, { recursive: true, force: true });
  sequence();
  write(path.join(root, 'settings.json'), '{"schemaVersion":1}');
  write(path.join(root, 'autoswitch_state.json'), '{"schemaVersion":1}');
  write(path.join(root, 'credentials/.creds-1-a1@example.test.enc'), 'a login');
  write(STORED, 'stored readings, back-offs and marks');
  fs.mkdirSync(path.join(home, '.devteam'), { recursive: true });
  plan('claude-swap');
  plan('ccswap');
});

test('A1 the move: every account carries over, and the switch says ccswap', () => {
  const r = move();
  assert.equal(r.status, 0, r.said);
  assert.equal(fs.readFileSync(WORD, 'utf8'), 'ccswap\n');
  assert.match(r.stdout, /now held by ccswap/);
  assert.deepEqual(calls().map((c) => `${c.tool} ${c.args}`), ['claude-swap list --json', 'ccswap list --json --provider claude']);
  assert.equal(calls()[1].stored, '', 'ccswap finds no stored reading to repeat');
  assert.ok(!fs.existsSync(`${STORED}.devteam-move`), 'nothing is left aside');
  assert.match(run([]).stdout, /held by ccswap\.\nusage: machine accounts/);
  // the operator runs both too
  const operator = { DEVTEAM_ROLE: 'operator' };
  assert.match(back(operator).stdout, /now held by claude-swap/, 'the operator goes back');
  assert.match(move(operator).stdout, /now held by ccswap/, 'the operator moves');
});

test('A2 each difference stops it, in its own words, and changes nothing', () => {
  const differs = (accounts, words) => { plan('ccswap', { accounts }); refused(words); };
  const [a, b, c] = ROWS();
  differs([a, b], /account 3 is missing/);
  differs([a, b, c, OK(4)], /account 4 is one claude-swap doesn't have/);
  differs([{ ...a, alias: 'uno' }, b, c], /account 1 \(one\) has the alias "uno"/);
  differs([{ ...a, active: false }, b, c], /account 1 \(one\) is not the active one/);
  differs([a, b, { ...c, disabled: false }], /account 3 is enabled/);
  differs([a, { ...b, usageStatus: 'relogin_required' }, c], /account 2 can't be read: relogin_required/);
  differs([a, { ...b, email: 'b2@example.test' }, c], /account 2 is another login/);
  // one email in two organizations is two logins, and so is one whose organization isn't said
  plan('claude-swap', { accounts: [a, { ...b, organizationUuid: 'org-x' }, c] });
  for (const more of [{ organizationUuid: 'org-y' }, {}]) differs([a, { ...b, ...more }, c], /account 2 is the same email in another organization/);
  plan('claude-swap');
  differs([a, { ...b, organizationUuid: 'org-y' }, c], /account 2 is the same email in another organization/);
  // a number listed twice hides an account, whichever comes first, the same login too
  for (const two of [[{ ...b, email: 'b2@example.test' }, b], [b, b]]) differs([a, ...two, c], /with ccswap, account 2 is listed twice/);
  plan('claude-swap', { accounts: [a, b, b, c] });
  differs([a, b, c], /with claude-swap, account 2 is listed twice/);
  plan('claude-swap');
  // the tools repeat a stored reading for three minutes: one from just before the move is no new one
  fs.rmSync(CLOCK, { force: true });
  differs([a, { ...b, usageFetchedAt: `${new Date(Date.now() - 5000).toISOString().slice(0, 19)}Z` }, c], /account 2 has no new reading, only a stored one/);
  fs.rmSync(STORED);
  differs([a, b], /account 3 is missing/);
  write(STORED, 'stored readings, back-offs and marks');
  for (const accounts of [[], [a, b]]) { plan('claude-swap', { accounts }); differs(accounts, /claude-swap doesn't list .*account 3/); }
  plan('claude-swap', { accounts: [] });
  write(path.join(root, 'sequence.json'), '{"accounts":{}}');
  differs([], /holds no accounts/);
  sequence(); plan('claude-swap'); plan('ccswap');
  fs.chmodSync(path.dirname(STORED), 0o555);
  try { refused(/nothing was changed: the stored readings can't be set aside \(EACCES\)/); } finally { fs.chmodSync(path.dirname(STORED), 0o755); }
  plan('ccswap', { fails: true });
  refused(/ccswap didn't list the accounts \(exit 1\)/);
  plan('ccswap', { accounts: [OK(1), null] });
  refused(/ccswap didn't list the accounts \(exit 0\)/);
});

test('A3 rate limited or timed out, with either tool: try again later', () => {
  for (const usageError of ['http-429', 'timeout']) for (const tool of ['claude-swap', 'ccswap']) {
    plan('claude-swap'); plan('ccswap');
    plan(tool, { accounts: [OK(1, { alias: 'one' }), { ...OK(2), usageStatus: 'unavailable', usageError }, OK(3, { disabled: true })] });
    refused(new RegExp(`${tool} couldn't read account 2 just now .*try again later`));
  }
  plan('ccswap');
  plan('claude-swap', { accounts: [OK(1, { alias: 'one' }), { ...OK(2), usageStatus: 'unavailable', usageError: 'network' }, OK(3, { disabled: true })] });
  refused(/claude-swap couldn't read account 2: network/);
  write(at('hang.sh'), 'exec sleep 20');
  for (const tool of Object.keys(TOOL)) {
    plan('claude-swap'); plan('ccswap');
    plan(tool, { hook: at('hang.sh') });
    refused(new RegExp(`${tool} didn't answer in 45 seconds; try again later`), { TOOL_GETS_MS: '3000' });
  }
});

test('A4 an account already dead, or of a kind with no reading, is named and stops nothing', () => {
  const rows = [OK(1), { ...OK(2), usageStatus: 'relogin_required' }, { ...OK(3), usageStatus: 'api_key' }, { ...OK(4), usageStatus: 'unavailable', usageError: 'setup-token' }];
  plan('claude-swap', { accounts: rows }); plan('ccswap', { accounts: rows });
  const r = move();
  assert.equal(r.status, 0, r.said);
  assert.match(r.stdout, /account 2 already needs a new login[^]*account 3 is an API key[^]*account 4 is a setup token/);
});

test('A5 what ccswap ignores stops it, listed, unless a question the owner answered yes is named', () => {
  sequence({ 2: { email: 'a2@example.test', threshold: 80, priority: 2 } });
  write(path.join(root, 'settings.json'), '{"autoswitch":{"strategy":"priority-consume-first"}}');
  refused(/account 2's threshold, 80; account 2's priority, 2; the priority-consume-first strategy\. Ask the owner .*\(with --new-because only if it was asked before about other settings; one about these very settings, open or answered, stands\)\. Once they have picked yes on its card, or typed it at their own terminal, add --approved <question>:/);
  // settings.local.json is laid over it, key by key, as claude-swap reads them
  const [main, local] = ['settings.json', 'settings.local.json'].map((f) => path.join(root, f)), was = fs.readFileSync(main, 'utf8');
  write(local, '{"autoswitch":{"strategy":"best"}}');
  refused(/account 2's priority, 2\. Ask the owner/);
  write(main, '{"autoswitch":{"strategy":"weekly-first"}}'); write(local, '{"autoswitch":{"cooldownSeconds":60}}');
  refused(/account 2's priority, 2; the weekly-first strategy\. Ask the owner/);
  write(main, '{"schemaVersion":1}'); write(local, was);
  refused(/account 2's priority, 2; the priority-consume-first strategy\. Ask the owner/);
  // one it can't read it drops whole, and a section or a strategy of null hides the other file's
  for (const torn of ['torn {', '{"autoswitch":{"strategy":"best"},"x":"\xff"}', '\xef\xbb\xbf{"autoswitch":{"strategy":"best"}}']) { write(local, Buffer.from(torn, 'latin1')); refused(/settings\.local\.json can't be read/); }
  write(main, was);
  for (const none of ['{"autoswitch":null}', '{"autoswitch":{"strategy":null}}']) { write(local, none); refused(/account 2's priority, 2\. Ask the owner/); }
  write(main, was); fs.rmSync(local);
  refused(/no such question/, {}, '--approved', 'q-20260101-000000000-supervisor');
  const q = asked();
  assert.equal(q.context, "- account 2's threshold, 80\n- account 2's priority, 2\n- the priority-consume-first strategy");
  // still open: wait; a no, or an answer to stay: theirs, never asked again; a yes that doesn't count: ask again
  const open = /the owner hasn't answered it yet; wait for their answer$/m;
  const no = /--approved \S+: it was answered "[^"]*", which isn't a plain yes, so the accounts stay with claude-swap$/m;
  const again = /--approved \S+: it was answered "yes[^"]*", and that yes doesn't count: .*nothing after it, not even a full stop, .*If it sets a condition, meet that first\. Ask it again, with --new-because$/m;
  const notThis = /that question isn't this one/, since = /the same question was answered later \(q-[^)]*\): it was answered "no", which isn't a plain yes/;
  // withdrawn, and asked no other time: neither open nor answered
  const gone = told(q);
  line('supervisor', { op: 'set', id: gone, status: 'withdrawn' });
  refused(/that question was withdrawn, not answered/, {}, '--approved', gone);
  refused(open, {}, '--approved', told(q));
  refused(no, {}, '--approved', told(q, 'no'));
  // an answer to stay, recommended and agreed to; a yes with a condition; one the supervisor typed from chat
  refused(no, {}, '--approved', told(q, 'Stay on claude-swap', { recommendation: 'Stay on claude-swap' }));
  refused(again, {}, '--approved', told(q, 'yes — but only after I have moved account 2'));
  refused(again, {}, '--approved', told(q, 'yes', { channel: 'chat', said: 'hm, I would rather think about it first' }));
  refused(again, {}, '--approved', told(q, 'yes', { channel: 'thread', said: 'fine by me' }));
  // yes typed as words on the card, its choice not picked, as the dashboard writes it
  refused(again, {}, '--approved', told(q, 'yes', { choice: null }));
  // a yes that names ccswap and none of the settings, and one to other settings
  refused(notThis, {}, '--approved', told({ question: 'Approve the goal? Milestone 1: ccswap replaces claude-swap.' }, 'yes'));
  refused(notThis, {}, '--approved', told({ ...q, question: 'Keep these settings and stay on claude-swap?' }, 'yes'));
  refused(again, {}, '--approved', told(q, 'yes', { recommendation: 'no' }));
  refused(notThis, {}, '--approved', told({ ...q, context: "- account 2's threshold, 70" }, 'yes'));
  // a newer one about other settings, and a newer one withdrawn, are no answer to this one
  const alone = told(q, 'yes', { choice: null });
  told({ ...q, context: "- account 2's threshold, 70" });
  refused(again, {}, '--approved', alone);
  line('supervisor', { op: 'set', id: told(q), status: 'withdrawn' });
  refused(again, {}, '--approved', alone);
  // no yes in the one named, and asked again since: the one that counts now is named, open, answered yes, or no
  const again1 = told(q), old = told(q, 'yes', { choice: null }), next = told(q);
  refused(new RegExp(`also asked as ${next}: the owner hasn't answered that one yet; wait`), {}, '--approved', old);
  line('owner', { op: 'set', id: next, answer: 'yes' });
  // whichever was asked first, withdrawn only now, or a third one still open
  line('supervisor', { op: 'set', id: again1, status: 'withdrawn' });
  const third = told(q);
  for (const id of [old, again1, gone, third]) refused(new RegExp(`also asked as ${next}: that one has their yes, so name it instead`), {}, '--approved', id);
  const no2 = told(q, 'no');
  refused(new RegExp(`also asked as ${no2}: it was answered "no", which isn't a plain yes`), {}, '--approved', old);
  // a no given after a yes ends it, though its question was asked first
  const first = told(q), yes = told(q, 'yes');
  line('owner', { op: 'set', id: first, answer: 'no' });
  refused(since, {}, '--approved', yes);
  // a list far past a question's limit, through the kit's own ask and answer
  const many = Array.from({ length: 20 }, (_, i) => i + 1);
  write(path.join(root, 'sequence.json'), JSON.stringify({ accounts: Object.fromEntries(many.map((n) => [n, { email: `a${n}@example.test`, threshold: 80, priority: n }])) }));
  for (const tool of Object.keys(TOOL)) plan(tool, { accounts: many.map((n) => OK(n)) });
  const long = asked();
  assert.ok(long.context.length > 1000, `${long.context.length}`);
  const given = answered(long, 'yes');
  told({ ...long, context: "- account 2's threshold, 70" }, 'no'); // about other settings: this yes stands
  const r = move({}, '--approved', given);
  assert.equal(r.status, 0, r.said);
  assert.match(r.stdout, /No longer used: account 2's threshold, 80\./);
});

test('A6 it refuses off a box, a tool that is no launcher, a missing program, an unchecked ccswap, an old folder, a worker', () => {
  refused(/only on a box/, { DEVTEAM_PUBLIC_URL: '', DEVTEAM_BOX: 'off' });
  for (const DEVTEAM_ROLE of ['worker', 'planner']) refused(new RegExp(`not a ${DEVTEAM_ROLE}'s`), { DEVTEAM_ROLE, DEVTEAM_TICKET: 'x-1' });
  for (const [f, extra] of [[at('other/cswap'), { PATH: `${path.dirname(LAUNCHER)}:${at('other')}:/usr/bin:/bin` }], [at('other/claude-swap'), { PATH: `${at('other')}:${path.dirname(LAUNCHER)}:/usr/bin:/bin` }], [path.join(home, '.local/bin/cswap'), {}], [at('other/mine'), { DEVTEAM_CSWAP: at('other/mine') }], [at('other/bare'), { DEVTEAM_CSWAP: 'bare', PATH: `${path.dirname(LAUNCHER)}:${at('other')}:/usr/bin:/bin` }]]) {
    write(f, '#!/bin/sh\n'); fs.chmodSync(f, 0o755);
    const r = refused(/not the launcher/, extra);
    assert.ok(r.said.includes(f), `it names ${f}: ${r.said}`);
    fs.rmSync(f);
  }
  // an older image: the launcher's own name is a link to claude-swap
  write(at('older/cswap'), '#!/bin/sh\n'); fs.chmodSync(at('older/cswap'), 0o755);
  fs.renameSync(LAUNCHER, `${LAUNCHER}.off`); fs.symlinkSync(at('older/cswap'), LAUNCHER);
  try { refused(/not the launcher, .*usr\/bin\/cswap/); } finally { fs.renameSync(`${LAUNCHER}.off`, LAUNCHER); }
  for (const tool of Object.keys(TOOL)) { fs.renameSync(TOOL[tool], `${TOOL[tool]}.off`); try { refused(new RegExp(`${tool} doesn't run`)); } finally { fs.renameSync(`${TOOL[tool]}.off`, TOOL[tool]); } }
  plan('ccswap', { version: '1.14.0' });
  refused(/ccswap 1\.14\.0 may not hold logins/);
  plan('ccswap', { version: '9.9.9rc1' });
  refused(/ccswap 9\.9\.9rc1 may not hold logins/);
  // an accepted version somewhere in the answer isn't ccswap's own
  for (const version of ['1.14.0\nupdate 9.9.9 available', '9.9.9\nccswap 1.14.0', 'unknown']) { plan('ccswap', { version }); refused(/ccswap ran, but its answer to --version isn't its name and a version alone/); }
  plan('ccswap');
  for (const f of [path.join(home, '.claude-swap-backup'), path.join(home, '.local/share/.claude-swap.migrating')]) { write(path.join(f, 'x'), ''); refused(/left by an older claude-swap/); fs.rmSync(f, { recursive: true }); }
  for (const [f, words] of [['codex/sequence.json', /ccswap holds Codex accounts/], ['agy/accounts.json', /ccswap holds Antigravity accounts/]]) { for (const text of ['{"accounts":{"1":{}}}', 'torn {']) { write(path.join(root, f), text); refused(words); } fs.rmSync(path.join(root, f)); }
  assert.deepEqual(calls(), [], 'neither tool was asked for an account');
});

test('A7 while it runs the launcher turns a list, an auto and a switch away', () => {
  const said = at('others');
  write(at('others.sh'), `for a in 'list --json' 'auto --once --json' 'switch 2 --json'; do ${LAUNCHER} $a >> ${said} 2>&1; echo "exit $?" >> ${said}; done`);
  plan('ccswap', { hook: at('others.sh') });
  assert.equal(move().status, 0);
  assert.equal(fs.readFileSync(said, 'utf8').match(/are moving from one tool to the other[^\n]*\nexit 1/g)?.length, 3);
  assert.equal(calls().length, 2, 'the two calls are the move\'s own');
  assert.ok(calls().every((c) => c.word === 'moving'));
});

test('A8 a call already running is waited for, then named, and nothing changes', async () => {
  write(at('hang.sh'), 'exec sleep 60');
  // no more of the call is shown than its first word, up to any =
  for (const args of [['add-token', 'a-made-up-token'], ['--add-token=a-made-up-token']]) {
    fs.rmSync(at('calls'), { force: true });
    plan('claude-swap', { hook: at('hang.sh') });
    const p = spawn(TOOL['claude-swap'], args, { stdio: 'ignore', detached: true });
    const end = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} };
    process.once('exit', end);
    try {
      await until(() => calls().length === 1, 'the running call');
      write(WORD, 'claude-swap\n'); fs.utimesSync(WORD, 1e9, 1e9);
      const r = refused(/still running after 60 seconds: cswap (--)?add-token \(process \d+\)/);
      assert.doesNotMatch(r.said, /made-up/, `a token isn't shown: ${args}`);
      assert.ok(r.said.includes(String(p.pid)));
      assert.equal(calls().length, 1, 'the move asked neither tool');
    } finally { end(); process.off('exit', end); }
  }
});

test('A9 a word left by a crash: fresh, it is another move; old, it counts for nothing and comes back as old', () => {
  write(WORD, 'moving\n');
  refused(/another move is under way/);
  assert.match(back().said, /another move is under way/, 'the way back sees it too');
  const old = Date.now() / 1000 - 400;
  fs.utimesSync(WORD, old, old);
  plan('ccswap', { fails: true });
  refused(/ccswap didn't list/);
  plan('ccswap');
  // a torn copy: the way on is named
  write(path.join(COPY, 'sequence.json'), 'torn {');
  refused(/a move was killed halfway, and .*sequence\.json can't be read .*Go back first: machine accounts --use claude-swap/);
  // the way back finishes what was killed: it asks claude-swap, and lists what the copy had
  // so a new move waits for it: the copy it would replace alone has the setting
  write(path.join(COPY, 'sequence.json'), JSON.stringify({ accounts: { 2: { email: 'a2@example.test', threshold: 80 } } }));
  refused(/a move was killed halfway, and only its copy still has account 2's threshold, 80, .*machine accounts --use claude-swap/);
  fs.rmSync(at('calls'));
  const r = back();
  assert.equal(r.status, 0, r.said);
  assert.match(r.stdout, /now held by claude-swap\.\nSet again: account 2's threshold, 80\./);
  assert.equal(calls().length, 1, 'it asked claude-swap for the accounts');
  assert.equal(fs.readFileSync(WORD, 'utf8'), 'claude-swap\n');
  // readings a killed move left aside come back, even when this one stops
  fs.renameSync(STORED, `${STORED}.devteam-move`);
  plan('ccswap', { fails: true });
  assert.equal(move().status, 1);
  assert.equal(fs.readFileSync(STORED, 'utf8'), 'stored readings, back-offs and marks');
  assert.ok(!fs.existsSync(`${STORED}.devteam-move`));
  // but not over newer ones
  write(`${STORED}.devteam-move`, 'older ones');
  assert.equal(move().status, 1);
  assert.equal(fs.readFileSync(STORED, 'utf8'), 'stored readings, back-offs and marks', 'the newer readings stay');
  assert.ok(!fs.existsSync(`${STORED}.devteam-move`));
  plan('ccswap');
  // dated in the future (the clock moved back), it counts for nothing, as the launcher has it
  for (const when of [old, Date.now() / 1000 + 9000]) {
    fs.writeFileSync(WORD, 'moving\n'); fs.utimesSync(WORD, when, when);
    const m = move();
    assert.equal(m.status, 0, `a moving dated ${when === old ? 'long ago' : 'ahead'} stops nothing: ${m.said}`);
  }
});

test('A10 the claim: waited for two minutes, held through 40-second calls, and lost it stops', () => {
  const taken = Date.now(); // good for 54 s
  write(CLAIM, JSON.stringify({ at: taken, by: 1 }));
  const waited = move();
  assert.equal(waited.status, 0, `a claim that ends is waited for, and it said: ${waited.said}`);
  assert.ok(calls()[0].now - taken >= 54000, `no tool is asked before it ends: ${calls()[0].now - taken} ms`);
  fs.rmSync(WORD); fs.rmSync(at('calls')); fs.rmSync(CLOCK, { force: true }); fs.rmSync(CLAIM);
  for (const tool of Object.keys(TOOL)) plan(tool, { takes: 40000 });
  assert.equal(move().status, 0);
  for (const c of calls()) assert.ok(c.now - c.claim < 5000, `renewed just before ${c.tool}: ${c.now - c.claim} ms`);
  fs.rmSync(WORD); fs.rmSync(CLAIM); fs.rmSync(CLOCK, { force: true });
  write(at('take.sh'), `echo '{"at":1,"by":1}' > ${CLAIM}`);
  plan('claude-swap'); plan('ccswap', { hook: at('take.sh') });
  refused(/another dashboard took the account rotation/);
});

test('A11 the copy holds the roster, settings and rotation state, mode 0700, and no login', () => {
  write(path.join(root, 'settings.local.json'), '{"autoswitch":{"cooldownSeconds":60}}');
  assert.equal(move().status, 0);
  assert.deepEqual(fs.readdirSync(COPY).sort(), ['autoswitch_state.json', 'sequence.json', 'settings.json', 'settings.local.json']);
  for (const f of fs.readdirSync(COPY)) assert.equal(fs.readFileSync(path.join(COPY, f), 'utf8'), fs.readFileSync(path.join(root, f), 'utf8'), `${f} is copied whole`);
  assert.equal(fs.statSync(COPY).mode & 0o777, 0o700);
  assert.ok(!fs.readdirSync(COPY).some((f) => fs.readFileSync(path.join(COPY, f), 'utf8').includes('a login')));
});

test('A12 the way back: the switch flips, no file of the accounts changes, and lost settings are listed', () => {
  // one email in two organizations is two accounts
  const [x, y] = ['x', 'y'].map((organizationUuid) => ({ email: 'a2@example.test', organizationUuid }));
  const one = { email: 'a1@example.test', alias: 'one' };
  sequence({ 1: { ...one, threshold: 90 }, 2: { ...x, threshold: 80, priority: 2 }, 3: { ...y, disabled: true } });
  assert.equal(move({}, '--approved', told(asked(), 'yes')).status, 0);
  // ccswap gave accounts 2 and 3 each other's number, and dropped the threshold
  sequence({ 1: { ...one, threshold: 60 }, 2: { ...y, disabled: true }, 3: { ...x, priority: 2 } });
  const was = tree(root);
  plan('claude-swap', { accounts: ROWS().slice(0, 2) });
  const no = run(['--use', 'claude-swap']);
  assert.equal(no.status, 1);
  assert.match(no.said, /claude-swap doesn't list account 3/);
  assert.equal(fs.readFileSync(WORD, 'utf8'), 'ccswap\n');
  write(at('take.sh'), `echo '{"at":1,"by":1}' > ${CLAIM}`);
  plan('claude-swap', { hook: at('take.sh') });
  const lost = run(['--use', 'claude-swap']);
  assert.match(lost.said, /another dashboard took the account rotation/, 'the way back holds the claim too');
  assert.ok(!/Set again/.test(lost.said), `a refusal lists nothing to set again: ${lost.said}`);
  assert.equal(fs.readFileSync(WORD, 'utf8'), 'ccswap\n');
  plan('claude-swap', { takes: 40000 });
  const r = run(['--use', 'claude-swap']);
  assert.equal(r.status, 0, r.said);
  assert.equal(fs.readFileSync(WORD, 'utf8'), 'claude-swap\n');
  assert.match(r.stdout, /Set again: account 3's threshold, 80\./);
  assert.match(r.stdout, /Set again: account 1's threshold, 90\./, 'one whose value changed too');
  assert.ok(!/priority/.test(r.stdout), 'a setting still there is not listed');
  assert.deepEqual(tree(root), was);
  // the copy only says what to set again: a torn one doesn't stop the way back
  write(WORD, 'ccswap\n'); write(path.join(COPY, 'sequence.json'), 'torn {');
  const torn = back();
  assert.equal(torn.status, 0, `a torn copy doesn't stop the way back: ${torn.said}`);
  assert.match(torn.stdout, /now held by claude-swap\.\nWhat to set again can't be listed: .*sequence\.json/);
  write(WORD, 'ccswap\n'); fs.rmSync(COPY, { recursive: true });
  assert.match(back().stdout, /now held by claude-swap\.\nWhat to set again can't be listed: the copy from before the move is gone\./);
  // a number claude-swap lists twice hides no account, so it doesn't stop the way back
  write(WORD, 'ccswap\n'); plan('claude-swap', { accounts: [...ROWS(), OK(2)] });
  assert.match(back().stdout, /now held by claude-swap/, "a repeat doesn't stop the way back");
  // nor does a byte in the roster that isn't UTF-8
  const roster = path.join(root, 'sequence.json'), whole = fs.readFileSync(roster);
  write(WORD, 'ccswap\n'); plan('claude-swap'); write(roster, Buffer.concat([whole.subarray(0, -1), Buffer.from(',"x":"\xff"}', 'latin1')]));
  assert.match(back().stdout, /now held by claude-swap/, "a bad byte doesn't stop the way back");
  write(roster, whole);
  // killed before it made a copy: ccswap never held the accounts, so there is nothing to set again
  write(WORD, 'moving\n'); fs.utimesSync(WORD, Date.now() / 1000 - 400, Date.now() / 1000 - 400);
  assert.ok(!/set again/i.test(back().stdout), 'no copy is missed when none was due');
});

test('A13 a dashboard ticking during the move rotates nothing', () => {
  const said = at('tick');
  // the kit's own tick, on the machine's claim, while the move waits on ccswap
  write(at('tick.sh'), `cd '${kit}' && DEVTEAM_CSWAP='${LAUNCHER}' '${process.execPath}' docs/devteam/scripts/devteam.mjs accounts-tick --rotate > '${said}' 2>&1; echo "exit $?" >> '${said}'`);
  plan('ccswap', { hook: at('tick.sh') });
  const r = move();
  assert.equal(r.status, 0, r.said);
  assert.match(fs.readFileSync(said, 'utf8'), /^exit 0$/m, 'the tick ran to its end');
  assert.deepEqual(calls().map((c) => `${c.tool} ${c.args}`), ['claude-swap list --json', 'ccswap list --json --provider claude'], 'no auto, no switch and no list of the tick reached a tool');
});

test('A14 a claim nobody lets go of: after two minutes it says so and changes nothing', () => {
  const was = [tree(root), word()];
  // a claim an hour long: the interval is the kit's own, for tests
  write(CLAIM, JSON.stringify({ at: Date.now(), by: 1 }));
  const r = move({ DEVTEAM_ACCOUNTS_MS: '3600000' });
  assert.equal(r.status, 1, r.said);
  assert.match(r.said, /held the account rotation for two minutes; try again later/);
  assert.deepEqual([tree(root), word()], was);
  assert.deepEqual(calls(), []);
});

test('A15 a Ctrl-C, a stop or a closed terminal halfway: it still puts everything back', () => {
  for (const signal of ['INT', 'TERM', 'HUP']) {
    // the hook's parent is the stand-in, and the stand-in's is the move; the tool dies of it as well
    write(at('signal.sh'), `kill -${signal} "$(ps -o ppid= -p $PPID | tr -d ' ')"; echo ${signal} >> '${at('sent')}'; sleep 0.2`);
    plan('ccswap', { hook: at('signal.sh'), fails: true });
    refused(/nothing was changed: ccswap didn't list the accounts/);
  }
  assert.equal(fs.readFileSync(at('sent'), 'utf8'), 'INT\nTERM\nHUP\n', 'each was sent');
});

test('A16 what cannot be put back is named, in words', () => {
  // the word never written: nothing to put back, and nothing left beside it
  write(WORD, 'claude-swap\n'); write(at('full'), '');
  refused(/and nothing was changed: ENOSPC/);
  assert.deepEqual(fs.readdirSync(path.dirname(WORD)).filter((f) => f.startsWith('accounts-tool.')), []);
  fs.rmSync(at('full')); fs.rmSync(WORD);
  const locked = [path.dirname(STORED), path.dirname(WORD)];
  write(at('lock.sh'), `chmod 555 '${locked.join("' '")}'`);
  plan('ccswap', { hook: at('lock.sh'), fails: true });
  try {
    const r = move();
    assert.equal(r.status, 1);
    assert.match(r.said, /the stored readings couldn't be put back \(EACCES\); they are in .*usage\.json\.devteam-move/);
    assert.match(r.said, /accounts-tool couldn't be put back \(EACCES\): it says moving, .*five minutes old: ccswap didn't list the accounts/);
    assert.ok(!/nothing was changed|at file:/.test(r.said), 'and it neither says nothing changed nor prints a stack');
  } finally { for (const f of locked) fs.chmodSync(f, 0o755); }
});
