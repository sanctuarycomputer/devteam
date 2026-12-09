// A secret the owner keeps in another repo's store on this machine: the supervisor asks with "from",
// and the owner's own process (secret post --from-sources, or the dashboard's Copy) reads that store
// with the repo's own tools and pipes the value to the sink. The value never reaches the log or the
// output. Fixture stores only: a stand-in bin/rails that prints a plain YAML, and real sops and age.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { dashboardOnFreePort, fleetFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// A ruby for the source repo: the one on PATH, or (where ruby is a version manager's shim with no
// global version, as on a box) one the fixture store pins in .tool-versions, as a real store repo does.
// The kit runs the dig in the source repo, so the pin is what makes it resolve.
const rubyOn = (cwd) => spawnSync('ruby', ['-e', 'print 1'], { cwd, encoding: 'utf8' }).stdout === '1';
const misePin = (() => {
  if (rubyOn()) return null;
  const v = (spawnSync('mise', ['ls', '--installed', 'ruby'], { encoding: 'utf8' }).stdout ?? '').match(/ruby\s+(\d[\w.]*)/)?.[1];
  return v ? `ruby ${v}\n` : null;
})();
const ruby = rubyOn() || !!misePin;
// the Rails tests fail, never skip, where no ruby can be found: a skip would read as a pass
const needRuby = () => assert.ok(ruby, 'no ruby on PATH and none mise can pin: the Rails copy tests need one');
const hasSetsid = spawnSync('setsid', ['--version'], { stdio: 'ignore' }).status === 0;
const has = (c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0;
const sopsReal = has('sops') && has('age-keygen');
const VALUE = 'fixture-notion-token-7f3a9c';
const TOKEN_PATH = '["localhost:3000","notion","token"]';

// HOME is the fixture's, so ~/code/<id> is the fixture's code folder and no real repo is reachable
function setup(name) {
  const F = fleetFixture(name);
  const home = path.join(F.base, 'box');
  const store = path.join(home, 'code', 'keystore');
  fs.mkdirSync(store, { recursive: true });
  F.g(['init', '-q', '-b', 'main'], store);
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) F.g(['config', k, v], store);
  if (misePin) write(path.join(store, '.tool-versions'), misePin);
  // a stand-in for the store repo's own bin/rails: it opens its credentials only with its own key file,
  // refuses a RAILS_MASTER_KEY or any other secret of the caller's shell, and, as Rails 7.1 does,
  // opens config/credentials/<RAILS_ENV>.yml.enc with no --environment when there is one
  write(path.join(store, 'bin/rails'), `#!/bin/sh
if [ -n "$RAILS_MASTER_KEY" ]; then echo "a master key from the environment" >&2; exit 9; fi
if [ -n "$GH_TOKEN$SOPS_AGE_KEY$AWS_SECRET_ACCESS_KEY$BUNDLE_GITHUB__COM$MISE_GITHUB_TOKEN$GEM_HOST_API_KEY" ]; then echo "the owner's other secrets" >&2; exit 8; fi
[ "$1" = credentials:show ] || exit 2
[ -f config/master.key ] || exit 5
if [ -z "$2" ] && [ -f "config/credentials/\${RAILS_ENV:-development}.yml.enc" ]; then cat "config/plain-\${RAILS_ENV:-development}.yml"; exit 0; fi
cat config/plain-credentials.yml
`);
  fs.chmodSync(path.join(store, 'bin/rails'), 0o755);
  write(path.join(store, 'config/credentials.yml.enc'), 'ciphertext stand-in\n');
  write(path.join(store, 'config/master.key'), 'stand-in key\n');
  write(path.join(store, 'config/plain-credentials.yml'), `"localhost:3000":\n  notion:\n    token: ${VALUE}\n  group:\n    a: 1\nplain:\n  key: other-value-1\n  pem: |\n    tok-a\n  port: 0x1F\n  when: 2024-01-02\n  bin: !binary |\n    /wD+YWJj\n`);
  write(path.join(store, '.gitignore'), 'config/master.key\nconfig/plain-*.yml\n');
  F.g(['add', '-A'], store);
  F.g(['commit', '-qm', 'store'], store);
  const as = (role = {}) => ({ HOME: home, RAILS_MASTER_KEY: 'this-shell-key-for-another-repo', GH_TOKEN: 'owner-gh-token-1', AWS_SECRET_ACCESS_KEY: 'owner-aws-1', BUNDLE_GITHUB__COM: 'x-access-token:owner-1', MISE_GITHUB_TOKEN: 'owner-mise-1', GEM_HOST_API_KEY: 'owner-gem-1', ...role });
  const SUP = as({ DEVTEAM_ROLE: 'supervisor' });
  const ask = (secrets, role = SUP, question = 'Copy the Notion key') => F.run(F.old, ['ask', '--kind', 'owner-action', '--question', question, '--secrets', JSON.stringify(secrets)], role);
  // everything the fleet wrote: the log, run/, and what the commands printed
  const leaked = (...outs) => {
    const hits = [];
    const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); const st = fs.lstatSync(p); if (st.isDirectory()) walk(p); else if (st.isFile() && cliRead(fs.readFileSync, fs, p, 'utf8').includes(VALUE)) hits.push(p); } };
    walk(path.join(F.old, 'docs/devteam/run'));
    if (outs.some((o) => o.includes(VALUE))) hits.push('output');
    return hits;
  };
  // the dashboard's grant: the digest of the copies its card shows
  const grantOf = (q) => JSON.parse(F.ok(F.old, ['questions', '--json', '--id', q], as()))[0].from_grant;
  const copy = (q, role = {}) => F.run(F.old, ['secret', 'post', q, '--from-sources', '--grant', grantOf(q)], as(role));
  return { F, home, store, as, SUP, ask, leaked, grantOf, copy };
}

test('ask checks a from source: its shape, its repo, the supervisor, and never this repo', () => {
  const { F, home, ask, as, SUP } = setup('secret-from-ask');
  try {
    const bad = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:' }]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.err, /key path/);
    const none = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:nowhere:rails-credentials:default:${TOKEN_PATH}` }]);
    assert.notEqual(none.status, 0);
    assert.match(none.err, /no repo nowhere on this machine/);
    const noStore = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:production:notion.token' }]);
    assert.notEqual(noStore.status, 0);
    assert.match(noStore.err, /has no config\/credentials\/production\.yml\.enc/);
    const file = ask([{ name: 'NOTION_TOKEN', kind: 'file', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }]);
    assert.match(file.err, /a copied secret is a string/);
    fs.symlinkSync(F.old, path.join(home, 'code', 'self'));
    const self = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: 'repo:self:rails-credentials:default:notion.token' }]);
    assert.notEqual(self.status, 0);
    assert.match(self.err, /is this repo: its own store needs no copy/);
    // a key a tool could take for an option, or anything outside the plain characters, is refused
    for (const key of ['-eBEGIN{print $stdin.read; exit 0}', '-eBEGIN{File.write("/tmp/x", $stdin.read); exit 3}', '--version', 'a b', '']) {
      const r = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${JSON.stringify(['localhost:3000', key])}` }]);
      assert.notEqual(r.status, 0, key);
      assert.match(r.err, /none starting with -/, key);
    }
    // a copied and a pasted secret for one SOPS store can't be posted together: asked apart
    const mixed = ask([{ name: 'ONE', sink: 'sops:secrets/app.enc.env:ONE', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }, { name: 'TWO', sink: 'sops:secrets/app.enc.env:TWO' }]);
    assert.notEqual(mixed.status, 0);
    assert.match(mixed.err, /all copied \(from\) or all pasted/);
    // a store file name with a character that could hide or reorder what the card says
    for (const bad of ['secrets/a\u202e.yaml', 'secrets/a\u001b[2Jb.yaml', 'secrets/a\tb.yaml']) {
      const r = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:sops:${bad}:notion.token` }]);
      assert.notEqual(r.status, 0, JSON.stringify(bad));
      assert.match(r.err, /of letters, digits and _ \. @ \+ - \//, JSON.stringify(bad));
    }
    // a repo whose folder's name holds a direction mark: refused, so the card can't be made to lie
    const odd = path.join(home, 'stores', 'key\u202estore');
    fs.mkdirSync(path.join(odd, 'config'), { recursive: true });
    F.g(['init', '-q', '-b', 'main'], odd);
    write(path.join(odd, 'config/credentials.yml.enc'), 'stand-in\n');
    fs.symlinkSync(odd, path.join(home, 'code', 'oddstore'));
    const hidden = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: 'repo:oddstore:rails-credentials:default:notion.token' }]);
    assert.notEqual(hidden.status, 0);
    assert.match(hidden.err, /control or direction character/);
    // a machine record and ~/code/<id> leading to two repos: refused, not picked
    const port = '47' + String(process.pid % 1000).padStart(3, '0');
    const other = path.join(home, 'elsewhere', 'keystore');
    fs.mkdirSync(other, { recursive: true });
    F.g(['init', '-q', '-b', 'main'], other);
    write(path.join(home, '.devteam', `repos-${port}`, 'r.json'), JSON.stringify({ root: other, at: '2026-12-01T00:00:00Z' }));
    const two = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }], { ...SUP, DEVTEAM_HUB_PORT: port, DEVTEAM_HUB_RECORD: 'off' });
    assert.notEqual(two.status, 0);
    assert.match(two.err, /names more than one repo on this machine/);
    const worker = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }], as({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'core-01-thing' }));
    assert.notEqual(worker.status, 0);
    assert.doesNotMatch(worker.out, /^q-/m, 'a worker asked nothing');
    assert.match(worker.err, /the supervisor does this/);
  } finally { F.done(); }
});

test('secret post --from-sources copies a Rails key with colons in its path, and the log keeps only names', () => {
  needRuby();
  const { F, store, as, SUP, ask, leaked, grantOf, copy } = setup('secret-from-rails');
  try {
    const from = `repo:keystore:rails-credentials:default:${TOKEN_PATH}`;
    const asked = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from }]);
    assert.equal(asked.status, 0, asked.err);
    const q = asked.out.trim().split('\n').pop();
    // an agent can't run the owner's copy
    const agent = F.run(F.old, ['secret', 'post', q, '--from-sources'], as({ DEVTEAM_ROLE: 'supervisor' }));
    assert.notEqual(agent.status, 0);
    assert.notEqual(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    // the question recorded the folder, and the grant is bound to it
    const asked1 = fs.readdirSync(path.join(F.old, 'docs/devteam/run/log')).map((f) => cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/log', f), 'utf8')).join('').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((o) => o.id === q && o.secrets);
    assert.equal(asked1.secrets[0].from_root, fs.realpathSync(store));
    const wrong = F.run(F.old, ['secret', 'post', q, '--from-sources', '--grant', '0'.repeat(64)], as());
    assert.notEqual(wrong.status, 0);
    assert.match(wrong.err, /not what the page showed/);
    assert.match(grantOf(q), /^[0-9a-f]{64}$/);
    // a second question with the same name, source and sink: the first one's grant is not its own
    const asked2 = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from }], SUP, 'Copy the Notion key again');
    assert.equal(asked2.status, 0, asked2.err);
    const q2 = asked2.out.trim().split('\n').pop();
    assert.notEqual(grantOf(q2), grantOf(q));
    const other = F.run(F.old, ['secret', 'post', q2, '--from-sources', '--grant', grantOf(q)], as());
    assert.notEqual(other.status, 0);
    assert.match(other.err, /not what the page showed/);
    assert.notEqual(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    const r = copy(q);
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(r.out, /posted NOTION_TOKEN; .* is answered/);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    const posted = fs.readdirSync(path.join(F.old, 'docs/devteam/run/log')).map((f) => cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/log', f), 'utf8')).join('').split('\n').filter((l) => l.includes('secrets_posted'));
    assert.equal(posted.length, 1);
    assert.equal(JSON.parse(posted[0]).secrets_posted[0].from, from, 'the log names the source');
    assert.equal(JSON.parse(posted[0]).secrets_posted[0].from_root, fs.realpathSync(store), 'and the folder it resolved to');
    assert.deepEqual(leaked(r.out, r.err, agent.out, agent.err), []);
    assert.equal(F.run(F.old, ['validate']).status, 0, 'the log still validates');
  } finally { F.done(); }
});

test('a copy that cannot read posts nothing and prints no value', () => {
  needRuby();
  const { F, as, ask, leaked, copy } = setup('secret-from-miss');
  try {
    const q = ask([
      { name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` },
      { name: 'GROUP', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:["localhost:3000","group"]' },
      { name: 'MISSING', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:plain.nothing' },
      { name: 'PORT', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:plain.port' },
      { name: 'WHEN', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:plain.when' },
      { name: 'BIN', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:plain.bin' },
    ]).out.trim().split('\n').pop();
    assert.match(q, /^q-/);
    const r = copy(q);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /nothing was posted/);
    assert.match(r.err, /no plain\.nothing/);
    assert.match(r.err, /a group at \["localhost:3000","group"\]/);
    assert.match(r.err, /plain\.port in keystore's default credentials is not text .*quote it in the store/);
    assert.match(r.err, /plain\.when in keystore's default credentials is not text/);
    assert.match(r.err, /plain\.bin in keystore's default credentials holds bytes that aren't text/);
    assert.notEqual(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    assert.deepEqual(leaked(r.out, r.err), []);
    // a paste-only question has nothing to copy
    const p = ask([{ name: 'OTHER', sink: 'file:config/dev.key' }]).out.trim().split('\n').pop();
    assert.match(F.run(F.old, ['secret', 'post', p, '--from-sources'], as()).err, /no open secret names a source/);
  } finally { F.done(); }
});

test('secret post --from-sources copies from a SOPS store at the source repo\'s HEAD', { skip: !sopsReal }, () => {
  const { F, store, as, ask, leaked, copy } = setup('secret-from-sops');
  try {
    const out = spawnSync('age-keygen', { encoding: 'utf8' }).stdout;
    const id = out.match(/AGE-SECRET-KEY-1[0-9A-Z]+/)[0];
    const pub = out.match(/age1[a-z0-9]+/)[0];
    const file = path.join(store, 'secrets/keys.enc.yaml');
    write(file, `"localhost:3000":\n  notion:\n    token: ${VALUE}\nnumbers:\n  big19: 1234567890123456789\n  hex: 0x1F\n  quoted19: "1234567890123456789"\npem: |\n  tok-a\nends:\n  one: "abc\\n"\n  two: "abc\\n\\n"\n  crlf: "abc\\r\\n"\nbin: !!binary /wD+YWJj\n`);
    const e = spawnSync('sops', ['-e', '-i', '--age', pub, file], { encoding: 'utf8', cwd: store });
    assert.equal(e.status, 0, e.stderr);
    F.g(['add', '-A'], store);
    F.g(['commit', '-qm', 'sops store'], store);
    // the working copy is not what is read: HEAD's is
    write(file, 'planted: plain\n');
    const q = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:sops:secrets/keys.enc.yaml:${TOKEN_PATH}` }]).out.trim().split('\n').pop();
    assert.match(q, /^q-/);
    // a key naming a group copies nothing of it
    const g = ask([{ name: 'NOTION', sink: 'file:config/dev.key', from: 'repo:keystore:sops:secrets/keys.enc.yaml:["localhost:3000","notion"]' }]).out.trim().split('\n').pop();
    const grp = copy(g, { SOPS_AGE_KEY: id });
    assert.notEqual(grp.status, 0);
    assert.match(grp.err, /holds a group at \["localhost:3000","notion"\]/);
    assert.notEqual(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8').includes(VALUE), true);
    assert.deepEqual(leaked(grp.out, grp.err), []);
    const r = copy(q, { SOPS_AGE_KEY: id });
    assert.equal(r.status, 0, r.err || r.out);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    assert.deepEqual(leaked(r.out, r.err), []);
    // text exactly as the store holds it, a PEM's last newline and a quoted 19-digit number included
    for (const [key, want] of [['pem', 'tok-a\n'], ['numbers.quoted19', '1234567890123456789'], ['ends.one', 'abc\n'], ['ends.two', 'abc\n\n'], ['ends.crlf', 'abc\r\n']]) {
      const a = ask([{ name: `TEXT_${key.replace(/\W/g, '_').toUpperCase()}`, sink: 'file:config/dev.key', from: `repo:keystore:sops:secrets/keys.enc.yaml:${key}` }]);
      assert.equal(a.status, 0, a.err);
      const c = copy(a.out.trim().split('\n').pop(), { SOPS_AGE_KEY: id });
      assert.equal(c.status, 0, c.err || c.out);
      assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), want, key);
    }
    // an unquoted number has lost its written form: refused, never guessed
    const ba = ask([{ name: 'BINARY', sink: 'file:config/dev.key', from: 'repo:keystore:sops:secrets/keys.enc.yaml:bin' }]);
    assert.equal(ba.status, 0, ba.err);
    const bc = copy(ba.out.trim().split('\n').pop(), { SOPS_AGE_KEY: id });
    assert.notEqual(bc.status, 0);
    assert.match(bc.err, /holds bytes that aren't text/);
    for (const key of ['big19', 'hex']) {
      const a = ask([{ name: `NUMBER_${key.toUpperCase()}`, sink: 'file:config/dev.key', from: `repo:keystore:sops:secrets/keys.enc.yaml:numbers.${key}` }]);
      assert.equal(a.status, 0, a.err);
      const c = copy(a.out.trim().split('\n').pop(), { SOPS_AGE_KEY: id });
      assert.notEqual(c.status, 0, key);
      assert.match(c.err, /unquoted number or boolean.*quote it in the store/, key);
    }
    // a store named as the private config beside it is read as a store, never taken for the config
    const cfg = path.join(store, 'secrets/.sops-config.yaml');
    // as a config this would not load (creation_rules is no list), so a copy that landed on the config fails
    write(cfg, 'creation_rules: not-a-list\nnotion:\n  token: from-the-config-named-store-5\n');
    const e2 = spawnSync('sops', ['-e', '-i', '--age', pub, cfg], { encoding: 'utf8', cwd: store });
    assert.equal(e2.status, 0, e2.stderr);
    F.g(['add', '--', 'secrets/.sops-config.yaml'], store);
    F.g(['commit', '-qm', 'a store named like the config'], store);
    const na = ask([{ name: 'CONFIG_NAMED', sink: 'file:config/dev.key', from: 'repo:keystore:sops:secrets/.sops-config.yaml:notion.token' }]);
    assert.equal(na.status, 0, na.err);
    const nc = copy(na.out.trim().split('\n').pop(), { SOPS_AGE_KEY: id });
    assert.equal(nc.status, 0, nc.err || nc.out);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), 'from-the-config-named-store-5');
    // a whole-file (binary) store is no source
    const bin = ask([{ name: 'NUMBER', sink: 'file:config/dev.key', from: 'repo:keystore:sops:secrets/blob.enc:data' }]);
    assert.notEqual(bin.status, 0);
    assert.match(bin.err, /a SOPS source is a \.yaml/);
  } finally { F.done(); }
});

test('a default copy reads config/credentials.yml.enc even where development has a file of its own', () => {
  needRuby();
  const { F, store, ask, copy } = setup('secret-from-default');
  try {
    write(path.join(store, 'config/credentials/development.yml.enc'), 'ciphertext stand-in\n');
    write(path.join(store, 'config/plain-development.yml'), '"localhost:3000":\n  notion:\n    token: the-development-one-11\n');
    const q = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }]).out.trim().split('\n').pop();
    const r = copy(q);
    assert.equal(r.status, 0, r.err || r.out);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    // a value ending in a newline (a PEM) keeps it
    const pa = ask([{ name: 'PEM', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:plain.pem' }]);
    assert.equal(pa.status, 0, pa.err);
    const pc = copy(pa.out.trim().split('\n').pop());
    assert.equal(pc.status, 0, pc.err || pc.out);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), 'tok-a\n');
  } finally { F.done(); }
});

test('a copy reads only the folder the question recorded, and the terminal needs a typed yes', () => {
  const { F, home, store, as, ask, grantOf } = setup('secret-from-bound');
  try {
    // ~/code/keystore is a link, as the owner's might be; the question records where it led
    const a = path.join(home, 'stores', 'a');
    const b = path.join(home, 'stores', 'b');
    fs.mkdirSync(path.dirname(a), { recursive: true });
    fs.renameSync(store, a);
    fs.cpSync(a, b, { recursive: true });
    fs.symlinkSync(a, store);
    const q = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }]).out.trim().split('\n').pop();
    assert.match(q, /^q-/);
    const grant = grantOf(q);
    // with no terminal and no grant from the page, nothing is read (a piped yes is not one)
    if (hasSetsid) {
      const r = spawnSync('setsid', ['-w', process.execPath, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'secret', 'post', q, '--from-sources'], { cwd: F.old, env: F.env(as()), encoding: 'utf8', input: 'yes\n' });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /no terminal to confirm the copy on/);
    }
    // what the question says changes after the page took its digest (its folder, then its key path):
    // the page's digest no longer matches, so nothing is read
    const logDir = path.join(F.old, 'docs/devteam/run/log');
    const edit = (fn) => { for (const f of fs.readdirSync(logDir)) { const p = path.join(logDir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (!l) return l; const o = JSON.parse(l); if (o.id !== q || !o.secrets) return l; fn(o.secrets[0]); return JSON.stringify(o); }).join('\n')); } };
    const before = fs.readdirSync(logDir).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(logDir, f))]);
    for (const change of [(x) => { x.from_root = fs.realpathSync(b); }, (x) => { x.from = 'repo:keystore:rails-credentials:default:plain.key'; }]) {
      edit(change);
      const r = F.run(F.old, ['secret', 'post', q, '--from-sources', '--grant', grant], as());
      assert.notEqual(r.status, 0);
      assert.match(r.err, /not what the page showed/);
      for (const [f, buf] of before) fs.writeFileSync(path.join(logDir, f), buf);
    }
    assert.equal(grantOf(q), grant, 'the log is as asked again');
    // the link now leads to another repo: refused, nothing read
    fs.unlinkSync(store);
    fs.symlinkSync(b, store);
    const moved = F.run(F.old, ['secret', 'post', q, '--from-sources', '--grant', grant], as());
    assert.notEqual(moved.status, 0);
    assert.match(moved.err, /stores\/b now, not .*stores\/a as asked; nothing was read/);
    assert.notEqual(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
  } finally { F.done(); }
});

// A fixture whose dashboards go before it does, in one after hook (kit-1126; kit-1121 did the same in
// owner-setting.test.mjs). Until stop() ends its group, a dashboard and what it started write run/cache/
// into the fixture, so a removal before the stop races them: ENOTEMPTY. Hooks run in the order they are
// added and one that throws skips the rest, so with the fixture's hook first its failure also left the
// dashboard running, its pipes holding the file open to the 300 s watchdog. cleanup() stops every
// dashboard, then removes the fixture even when a stop throws; a failed removal fails at once, naming
// what was left. stop() reaches only the dashboard's own group.
function dashCleanup(t, name, F, remove = (x) => x.done()) {
  const dashes = [];
  const cleanup = async () => {
    try { for (const d of dashes) await d.stop(); } finally {
      try { remove(F); } catch (e) {
        let left = [];
        try { left = fs.readdirSync(F.base, { recursive: true }).slice(0, 8); } catch {}
        throw new Error(`${name}: removing the fixture failed after its dashboards stopped (${e.code ?? e.message}); left: ${left.join(', ') || 'nothing listed'}`, { cause: e });
      }
    }
  };
  t.after(cleanup);
  return { dashes, cleanup };
}

test('a dashboard fixture stops its dashboards before it goes, and a failed removal fails at once', { timeout: 120000 }, async (t) => {
  const F = fleetFixture('secret-from-cleanup');
  let calls = 0;
  let atRemove = null;
  const R = dashCleanup(t, 'secret-from-cleanup', F, (x) => {
    if (calls++) return x.done();
    atRemove = R.dashes.map((d) => ({ exited: d.p.exitCode !== null || d.p.signalCode !== null, closed: d.p.stdout.destroyed && d.p.stderr.destroyed }));
    throw Object.assign(new Error('ENOTEMPTY: directory not empty, rmdir'), { code: 'ENOTEMPTY' });
  });
  // added after dashCleanup's hook, so it runs after it: the fixture's own hook removed it
  t.after(() => assert.equal(fs.existsSync(F.base), false, "dashCleanup's own after hook removed the fixture"));
  const { dash: d } = await dashboardOnFreePort(F.old, F.env({}));
  R.dashes.push(d);
  await assert.rejects(R.cleanup(), /^Error: secret-from-cleanup: removing the fixture failed after its dashboards stopped \(ENOTEMPTY\); left: \S/);
  assert.deepEqual(atRemove, [{ exited: true, closed: true }], 'every dashboard stopped, its pipes closed, before the removal');
});

test('the dashboard copies through /api/secret only with the digest of what its card showed', { timeout: 180000 }, async (t) => {
  needRuby();
  const { F, as, ask, grantOf, leaked } = setup('secret-from-api');
  const R = dashCleanup(t, 'secret-from-api', F);
  const q = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }]).out.trim().split('\n').pop();
  assert.match(q, /^q-/);
  // dashboardOnFreePort: a dashboard that lost its port to another process is started again on another
  const { dash: d, port } = await dashboardOnFreePort(F.old, F.env(as()));
  R.dashes.push(d);
  const B = `http://127.0.0.1:${port}`;
  const post = (body) => fetch(`${B}/api/secret`, { signal: AbortSignal.timeout(120000), method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  let r = await post({ id: q, from_sources: true });
  assert.equal(r.status, 400, 'no grant, no copy');
  r = await post({ id: q, from_sources: true, grant: '0'.repeat(64) });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /not what the page showed/);
  r = await post({ id: q, from_sources: true, grant: grantOf(q) });
  const body = await r.text();
  assert.equal(r.status, 200, body);
  assert.match(body, /is answered/);
  assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
  assert.deepEqual(leaked(body, d.out()), []);
});
