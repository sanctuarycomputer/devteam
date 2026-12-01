// A secret the owner keeps in another repo's store on this machine: the supervisor asks with "from",
// and the owner's own process (secret post --from-sources, or the dashboard's Copy) reads that store
// with the repo's own tools and pipes the value to the sink. The value never reaches the log or the
// output. Fixture stores only: a stand-in bin/rails that prints a plain YAML, and real sops and age.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, write } from './lib/kit.mjs';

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
  // refuses a RAILS_MASTER_KEY from the caller's shell (another repo's key), and, as Rails 7.1 does,
  // opens config/credentials/<RAILS_ENV>.yml.enc with no --environment when there is one
  write(path.join(store, 'bin/rails'), `#!/bin/sh
if [ -n "$RAILS_MASTER_KEY" ]; then echo "a master key from the environment" >&2; exit 9; fi
[ "$1" = credentials:show ] || exit 2
[ -f config/master.key ] || exit 5
if [ -z "$2" ] && [ -f "config/credentials/\${RAILS_ENV:-development}.yml.enc" ]; then cat "config/plain-\${RAILS_ENV:-development}.yml"; exit 0; fi
cat config/plain-credentials.yml
`);
  fs.chmodSync(path.join(store, 'bin/rails'), 0o755);
  write(path.join(store, 'config/credentials.yml.enc'), 'ciphertext stand-in\n');
  write(path.join(store, 'config/master.key'), 'stand-in key\n');
  write(path.join(store, 'config/plain-credentials.yml'), `"localhost:3000":\n  notion:\n    token: ${VALUE}\n  group:\n    a: 1\nplain:\n  key: other-value-1\n`);
  write(path.join(store, '.gitignore'), 'config/master.key\nconfig/plain-*.yml\n');
  F.g(['add', '-A'], store);
  F.g(['commit', '-qm', 'store'], store);
  const as = (role = {}) => ({ HOME: home, RAILS_MASTER_KEY: 'this-shell-key-for-another-repo', ...role });
  const SUP = as({ DEVTEAM_ROLE: 'supervisor' });
  const ask = (secrets, role = SUP) => F.run(F.old, ['ask', '--kind', 'owner-action', '--question', 'Copy the Notion key', '--secrets', JSON.stringify(secrets)], role);
  // everything the fleet wrote: the log, run/, and what the commands printed
  const leaked = (...outs) => {
    const hits = [];
    const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); const st = fs.lstatSync(p); if (st.isDirectory()) walk(p); else if (st.isFile() && fs.readFileSync(p, 'utf8').includes(VALUE)) hits.push(p); } };
    walk(path.join(F.old, 'docs/devteam/run'));
    if (outs.some((o) => o.includes(VALUE))) hits.push('output');
    return hits;
  };
  return { F, home, store, as, SUP, ask, leaked };
}

test('ask checks a from source: its shape, its repo, the supervisor, and never this repo', () => {
  const { F, home, ask, as } = setup('secret-from-ask');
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
    const worker = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }], as({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'core-01-thing' }));
    assert.notEqual(worker.status, 0);
    assert.doesNotMatch(worker.out, /^q-/m, 'a worker asked nothing');
    assert.match(worker.err, /the supervisor does this|only the supervisor asks/);
  } finally { F.done(); }
});

test('secret post --from-sources copies a Rails key with colons in its path, and the log keeps only names', { skip: !ruby }, () => {
  const { F, store, as, ask, leaked } = setup('secret-from-rails');
  try {
    const from = `repo:keystore:rails-credentials:default:${TOKEN_PATH}`;
    const asked = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from }]);
    assert.equal(asked.status, 0, asked.err);
    const q = asked.out.trim().split('\n').pop();
    // an agent can't run the owner's copy
    const agent = F.run(F.old, ['secret', 'post', q, '--from-sources'], as({ DEVTEAM_ROLE: 'supervisor' }));
    assert.notEqual(agent.status, 0);
    assert.notEqual(fs.readFileSync(path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    const r = F.run(F.old, ['secret', 'post', q, '--from-sources'], as());
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(r.out, /posted NOTION_TOKEN; .* is answered/);
    assert.equal(fs.readFileSync(path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    const posted = fs.readdirSync(path.join(F.old, 'docs/devteam/run/log')).map((f) => fs.readFileSync(path.join(F.old, 'docs/devteam/run/log', f), 'utf8')).join('').split('\n').filter((l) => l.includes('secrets_posted'));
    assert.equal(posted.length, 1);
    assert.equal(JSON.parse(posted[0]).secrets_posted[0].from, from, 'the log names the source');
    assert.equal(JSON.parse(posted[0]).secrets_posted[0].from_root, fs.realpathSync(store), 'and the folder it resolved to');
    assert.deepEqual(leaked(r.out, r.err, agent.out, agent.err), []);
    assert.equal(F.run(F.old, ['validate']).status, 0, 'the log still validates');
  } finally { F.done(); }
});

test('a copy that cannot read posts nothing and prints no value', { skip: !ruby }, () => {
  const { F, as, ask, leaked } = setup('secret-from-miss');
  try {
    const q = ask([
      { name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` },
      { name: 'GROUP', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:["localhost:3000","group"]' },
      { name: 'MISSING', sink: 'file:config/dev.key', from: 'repo:keystore:rails-credentials:default:plain.nothing' },
    ]).out.trim().split('\n').pop();
    assert.match(q, /^q-/);
    const r = F.run(F.old, ['secret', 'post', q, '--from-sources'], as());
    assert.notEqual(r.status, 0);
    assert.match(r.err, /nothing was posted/);
    assert.match(r.err, /no plain\.nothing/);
    assert.match(r.err, /a group at \["localhost:3000","group"\]/);
    assert.notEqual(fs.readFileSync(path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    assert.deepEqual(leaked(r.out, r.err), []);
    // a paste-only question has nothing to copy
    const p = ask([{ name: 'OTHER', sink: 'file:config/dev.key' }]).out.trim().split('\n').pop();
    assert.match(F.run(F.old, ['secret', 'post', p, '--from-sources'], as()).err, /no open secret names a source/);
  } finally { F.done(); }
});

test('secret post --from-sources copies from a SOPS store at the source repo\'s HEAD', { skip: !sopsReal }, () => {
  const { F, store, as, ask, leaked } = setup('secret-from-sops');
  try {
    const out = spawnSync('age-keygen', { encoding: 'utf8' }).stdout;
    const id = out.match(/AGE-SECRET-KEY-1[0-9A-Z]+/)[0];
    const pub = out.match(/age1[a-z0-9]+/)[0];
    const file = path.join(store, 'secrets/keys.enc.yaml');
    write(file, `"localhost:3000":\n  notion:\n    token: ${VALUE}\n`);
    const e = spawnSync('sops', ['-e', '-i', '--age', pub, file], { encoding: 'utf8', cwd: store });
    assert.equal(e.status, 0, e.stderr);
    F.g(['add', '-A'], store);
    F.g(['commit', '-qm', 'sops store'], store);
    // the working copy is not what is read: HEAD's is
    write(file, 'planted: plain\n');
    const q = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:sops:secrets/keys.enc.yaml:${TOKEN_PATH}` }]).out.trim().split('\n').pop();
    assert.match(q, /^q-/);
    const r = F.run(F.old, ['secret', 'post', q, '--from-sources'], as({ SOPS_AGE_KEY: id }));
    assert.equal(r.status, 0, r.err || r.out);
    assert.equal(fs.readFileSync(path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
    assert.deepEqual(leaked(r.out, r.err), []);
  } finally { F.done(); }
});

test('a default copy reads config/credentials.yml.enc even where development has a file of its own', { skip: !ruby }, () => {
  const { F, store, as, ask } = setup('secret-from-default');
  try {
    write(path.join(store, 'config/credentials/development.yml.enc'), 'ciphertext stand-in\n');
    write(path.join(store, 'config/plain-development.yml'), '"localhost:3000":\n  notion:\n    token: the-development-one-11\n');
    const q = ask([{ name: 'NOTION_TOKEN', sink: 'file:config/dev.key', from: `repo:keystore:rails-credentials:default:${TOKEN_PATH}` }]).out.trim().split('\n').pop();
    const r = F.run(F.old, ['secret', 'post', q, '--from-sources'], as());
    assert.equal(r.status, 0, r.err || r.out);
    assert.equal(fs.readFileSync(path.join(F.old, 'config/dev.key'), 'utf8'), VALUE);
  } finally { F.done(); }
});
