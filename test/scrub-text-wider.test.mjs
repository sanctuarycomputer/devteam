// kit-1927: scrubText also hides a pwd= query value, a Slack or Discord webhook URL's secret part and the
// user part of an address or URL at localhost; password= and passwd= stay hidden. Read through observe
// --source outside, whose --detail is scrubbed and whose --ref is refused when the scrub would change it.
// Also two follow-ups of kit-1419's finals: a short detail gitleaks redacts, and the --system refusal's echo.
// Each test names its checks (W1…) in kit-1927's acceptance table. Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture } from './lib/kit.mjs';
import { outsideDoorFake } from './lib/outside-door-fake.mjs';
import { failureScrub } from '../docs/devteam/scripts/lib/failures.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
const SECRET = 'zq7fixturesecretk9wv'; // only the fake gitleaks knows it
// joined, so no scanner reads a webhook URL in this file
const SLACK = ['https://hooks.slack.com', 'services', 'T00FIXTURE', 'B00FIXTURE', 'madeUpHookValue00000000'].join('/');
const SLACK_TRIGGER = ['https://hooks.slack.com', 'triggers', 'T00FIXTURE', '1000000000001', 'madeUpHookValue00000000'].join('/');
const SLACK_WORKFLOW = ['https://hooks.slack.com', 'workflows', 'T00FIXTURE', 'A00FIXTURE', '100000000000000001', 'madeUpHookValue00000000'].join('/');
const DISCORD = ['https://discord.com', 'api', 'webhooks', '100000000000000001', 'madeUp-Hook_value0000'].join('/');
// [check, as given, as scrubbed, what a --ref refusal names, the secret part]
const HIDDEN = [
  ['pwd=', 'https://meet.example/x?pwd=hunter2&lang=en', 'https://meet.example/x?pwd=[redacted]&lang=en', 'redacted', 'hunter2'],
  ['&pwd=', 'https://meet.example/x?lang=en&pwd=hunter2#top', 'https://meet.example/x?lang=en&pwd=[redacted]#top', 'redacted', 'hunter2'],
  ['pwd=, in HTML', 'https://meet.example/x?a=1&amp;pwd=hunter2&amp;b=2', 'https://meet.example/x?a=1&amp;pwd=[redacted]&amp;b=2', 'redacted', 'hunter2'],
  ['pwd=, in raw JSON', 'https://meet.example/x?a=1\\u0026pwd=hunter2', 'https://meet.example/x?a=1\\u0026pwd=[redacted]', 'redacted', 'hunter2'],
  ['pwd=, in Markdown code', 'see `https://meet.example/x?pwd=hunter2` there', 'see `https://meet.example/x?pwd=[redacted]` there', 'redacted', 'hunter2'],
  ['password=', 'https://meet.example/x?password=hunter2&lang=en', 'https://meet.example/x?password=[redacted]&lang=en', 'redacted', 'hunter2'],
  ['passwd=', 'https://meet.example/x?passwd=hunter2&lang=en', 'https://meet.example/x?passwd=[redacted]&lang=en', 'redacted', 'hunter2'],
  ['Slack', SLACK, 'https://hooks.slack.com/services/[webhook]', 'webhook', 'madeUpHook'],
  ['Slack, a trigger', SLACK_TRIGGER, 'https://hooks.slack.com/triggers/[webhook]', 'webhook', 'madeUpHook'],
  ['Slack, a workflow', SLACK_WORKFLOW, 'https://hooks.slack.com/workflows/[webhook]', 'webhook', 'madeUpHook'],
  ['Discord', DISCORD, 'https://discord.com/api/webhooks/[webhook]', 'webhook', 'madeUp-Hook'],
  ['Discord, versioned', DISCORD.replace('/api/', '/api/v10/'), 'https://discord.com/api/v10/webhooks/[webhook]', 'webhook', 'madeUp-Hook'],
  ['Discord, old host', DISCORD.replace('discord.com', 'discordapp.com'), 'https://discordapp.com/api/webhooks/[webhook]', 'webhook', 'madeUp-Hook'],
  ['user@localhost', 'mail to ana@localhost', 'mail to [email]@localhost', 'email', 'ana'],
  ['user@localhost, a sentence\'s end', 'mail to ana@localhost.', 'mail to [email]@localhost.', 'email', 'ana'],
  ['secret@localhost', 'https://madeupsecret@localhost/x', 'https://[email]@localhost/x', 'email', 'madeupsecret'],
  ['secret@localhost, other characters', 'https://made~up=secret@localhost/x', 'https://[email]@localhost/x', 'email', 'made~up'],
  ['secret:@localhost', 'https://madeupsecret:@localhost/x', 'https://[email]@localhost/x', 'email', 'madeupsecret'],
  ['user:password@localhost', 'https://ana:hunter2@localhost/x', 'https://[credentials]@localhost/x', 'credentials', 'hunter2'],
  ['secret@localhost, a port', 'http://madeupsecret@localhost:3000/x', 'http://[email]@localhost:3000/x', 'email', 'madeupsecret'],
];
// more forms of the same, for --detail alone: where a pwd value ends, other characters and schemes, capitals,
// a port, a doubled slash
const FORMS = [
  ['pwd=, in a JSON string', '{"u":"https://meet.example/x?pwd=hunter2","b":1}', '{"u":"https://meet.example/x?pwd=[redacted]","b":1}'],
  ['pwd=, in single quotes', "open 'https://meet.example/x?pwd=hunter2' now", "open 'https://meet.example/x?pwd=[redacted]' now"],
  ['pwd=, in an HTML element', '<b>https://meet.example/x?pwd=hunter2</b>', '<b>https://meet.example/x?pwd=[redacted]</b>'],
  ['pwd=, in angle brackets', '<https://meet.example/x?pwd=hunter2> there', '<https://meet.example/x?pwd=[redacted]> there'],
  ['PWD=', 'https://meet.example/x?PWD=hunter2&a=1', 'https://meet.example/x?PWD=[redacted]&a=1'],
  ['Slack, capitals', SLACK.replace('hooks.slack', 'Hooks.Slack'), 'https://Hooks.Slack.com/services/[webhook]'],
  ['Discord, capitals', DISCORD.replace('discord.', 'Discord.'), 'https://Discord.com/api/webhooks/[webhook]'],
  ['Slack, a port', SLACK.replace('.com/', '.com:443/'), 'https://hooks.slack.com:443/services/[webhook]'],
  ['Slack, a doubled slash', SLACK.replace('.com/', '.com//'), 'https://hooks.slack.com//services/[webhook]'],
  ['Slack, a doubled slash after services', SLACK.replace('services/', 'services//'), 'https://hooks.slack.com/services/[webhook]'],
  ['Discord, a doubled slash after webhooks', DISCORD.replace('webhooks/', 'webhooks//'), 'https://discord.com/api/webhooks/[webhook]'],
  ['Discord, a port', DISCORD.replace('.com/', '.com:443/'), 'https://discord.com:443/api/webhooks/[webhook]'],
  ['Discord, a doubled slash', DISCORD.replace('.com/', '.com//'), 'https://discord.com//api/webhooks/[webhook]'],
  ['Discord, doubled slashes', DISCORD.replace('/api/', '/api//v10//'), 'https://discord.com/api//v10//webhooks/[webhook]'],
  ['user@localhost, other characters', 'mail to ana.b+x9@localhost', 'mail to [email]@localhost'],
  ['user@Localhost', 'mail to ana@Localhost', 'mail to [email]@Localhost'],
  ['a database user at localhost', 'postgres://made~up@localhost/app', 'postgres://[email]@localhost/app'],
  ['a database user at Localhost', 'postgres://made~up@Localhost/app', 'postgres://[email]@Localhost/app'],
];
// near each rule, and nothing to hide
const PLAIN = [
  'https://docs.example.com/a/b?page=2&lang=en#top',
  'http://localhost:3000/x?tab=1',
  'https://api.slack.com/messaging/webhooks',
  'https://hooks.slack.com/services/',
  'https://discord.com/developers/docs/resources/webhook',
  'https://discord.com/channels/42/43',
  'cd app; pwd=/srv/app',
  'pkg@localhosting',
  'https://pkg@localhosting/x',
];

let F, old, fake, OUT, KIT, n = 0;
before(() => {
  F = fleetFixture('scrub-text-wider');
  old = F.old;
  F.g(['remote', 'set-url', 'origin', 'git@github.com:acme-co/widgets.git'], old);
  fake = outsideDoorFake(path.join(F.base, 'fake'));
  OUT = path.join(old, 'docs/devteam/run/log/outside');
  KIT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const q = F.ok(old, ['ask', '--question', 'May this project keep outside:google-meet observations, names and meeting text, in its log?', '--stake', '1', '--urgency', '1', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes'], SUP).split('\n')[0].trim();
  F.ok(old, ['answer', q, '--choice', 'Yes']);
});
after(() => F?.done());

const lines = () => (fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((f) => f.endsWith('.jsonl')).sort().flatMap((f) => fs.readFileSync(path.join(OUT, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []);
const observe = (detail, more = [], system = 'google-meet') => {
  const r = spawnSync(process.execPath, [KIT, 'observe', '--source', 'outside', '--system', system, '--source-channel', 'google-meet', '--observed-at', '2026-12-03T09:30:00Z', '--subject', 'Weekly sync', '--kind', 'lead', '--salience', 'high', '--key', `meet-${++n}`, '--detail', detail, ...more], { cwd: old, env: fake.env(F.env(SUP)), encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
};
const written = (label, ...a) => { const r = observe(...a); assert.equal(r.status, 0, `${label}: ${r.err || r.out}`); return lines().at(-1); };

test('W1 --detail: each secret part is hidden, the rest of the line kept', () => {
  const all = [...HIDDEN, ...FORMS];
  const got = written('W1', all.map(([, given]) => given).join('\n')).detail.split('\n');
  assert.deepEqual(all.map(([name], i) => `${name}: ${got[i]}`), all.map(([name, , scrubbed]) => `${name}: ${scrubbed}`), 'W1');
});

for (const [name, given, , mark, secret] of HIDDEN) {
  test(`W2 --ref: ${name} is refused, naming the mark and never the value`, () => {
    const had = lines().length;
    const r = observe('a note', ['--ref', given]);
    assert.equal(r.status, 1, `W2 ${name}: refused (${r.out})`);
    assert.ok(r.err.includes(`--ref holds what the scrub would hide (${mark}): give a link without it`), `W2 ${name}: says why (${r.err})`);
    assert.ok(!(r.err + r.out).includes(secret), `W2 ${name}: the value is not said`);
    assert.equal(lines().length, had, `W2 ${name}: nothing written`);
  });
}

test('W3 ordinary URLs and text are left as they are; an email at a real domain is hidden whole, as before', () => {
  const got = written('W3', [...PLAIN, 'ana@acme.example', 'https://ana@acme.example/x', 'https://ana@localhost.example/x'].join('\n')).detail.split('\n');
  assert.deepEqual(got, [...PLAIN, '[email]', 'https://[email]/x', 'https://[email]/x'], 'W3: --detail');
  for (const ref of PLAIN.slice(0, 3)) assert.equal(written(`W3 ${ref}`, 'a note', ['--ref', ref]).source_ref, ref, 'W3: --ref written as given');
});

test('W4 a short detail holding a secret only gitleaks finds is written with [secret] in its place, uncut', () => {
  fake.secrets([{ rule: 'generic-api-key', secret: SECRET }]);
  try {
    const l = written('W4', `see ${SECRET} here`);
    assert.equal(l.detail, 'see [secret] here', 'W4: redacted');
    assert.equal(l.detail_cut, undefined, 'W4: nothing was cut');
  } finally { fake.secrets([]); }
});

test('W5 a refused --system is echoed with its bidi characters escaped', () => {
  const r = observe('a note', [], 'a\u202eb');
  assert.equal(r.status, 1, 'W5: refused');
  assert.ok(r.err.includes('--system "a\\u202eb" can\'t name a writer: a system is a slug'), `W5: escaped (${JSON.stringify(r.err)})`);
  assert.ok(!r.err.includes('\u202e'), 'W5: no raw bidi character');
});

// failures.mjs runs the same rules on a failed owner action's message, then hides paths
test('W6 a failure report keeps its own words, and loses a webhook URL\'s and a localhost address\'s secret parts', () => {
  const plain = 'the dashboard on http://localhost:4321 refused it: no thread t-20261218-000000000-owner (pwd=app)';
  assert.equal(failureScrub(plain), plain, 'W6: an ordinary message is unchanged');
  assert.equal(failureScrub(`post to ${SLACK} failed`), 'post to https:/[file]/[webhook] failed', 'W6: a webhook URL');
  assert.equal(failureScrub('sent to ana@localhost, then https://madeupsecret@localhost failed'), 'sent to [email]@localhost, then https://[email]@localhost failed', 'W6: localhost');
});

// validate refuses a recurring job whose run the rules would hide a literal in
test('W7 a recurring job that names its secret by reference, or a user at localhost, is still accepted; a literal secret is not', () => {
  const fine = {
    'pwd-semicolon': 'curl -s "https://meet.example/x?pwd=$PW"; echo done',
    'pwd-bare-semicolon': 'curl -s https://meet.example/x?pwd=$PW; echo done',
    'pwd-substitution': 'n=$(curl -s "https://meet.example/x?pwd=$PW")',
    'pwd-bare-substitution': 'n=$(curl -s https://meet.example/x?pwd=$PW)',
    'pwd-pipe': 'curl -s https://meet.example/x?pwd=$PW|wc -l',
    'user-localhost': 'ssh ana@localhost true',
    'database-user': 'psql postgres://postgres@localhost/app -c "select 1"',
    'git-user': 'git ls-remote ssh://git@localhost/app.git',
  };
  const secret = { 'pwd-literal': 'curl -s "https://meet.example/x?pwd=hunter2"', 'slack-literal': `curl -s ${SLACK}`, 'slack-trigger-literal': `curl -s ${SLACK_TRIGGER}`, 'slack-workflow-literal': `curl -s ${SLACK_WORKFLOW}`, 'discord-literal': `curl -s ${DISCORD}` };
  const file = path.join(old, 'docs/devteam/project/recurring.json');
  const had = fs.existsSync(file) ? fs.readFileSync(file) : null;
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries({ ...fine, ...secret }).map(([k, run]) => [k, { kind: 'check', title: 'A job', what: 'Checks a thing.', every: '1d', at: '06:00', run }]))));
  try {
    const r = F.run(old, ['validate'], SUP);
    const refused = `${r.out}\n${r.err}`.split('\n').flatMap((l) => l.match(/recurring\.json ([a-z-]+)\.run: it carries a credential/)?.[1] ?? []);
    assert.deepEqual(refused.sort(), Object.keys(secret).sort(), 'W7: the jobs refused');
  } finally { if (had) fs.writeFileSync(file, had); else fs.rmSync(file); }
});
