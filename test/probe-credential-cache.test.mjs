// A probe's rails-credentials value is read once, not by booting Rails on every poll (kit-1812). Each
// sensor poll is a process of its own, so a value kept in one process boots bin/rails credentials:show
// on every poll. The fixture's credentials are real ActiveSupport::EncryptedFile stores (aes-128-gcm,
// data--iv--tag, a Marshal'd YAML string), so no file holds the token in plain text. A stand-in
// bin/rails counts its runs, finds its store and key as Rails does (or as a wrapper told it), and
// prints the YAML; a stand-in ruby picks the key out of it. The probe records a hash of the token it
// was given, never the token. Nothing here waits on a clock.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { scratch, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-probe-credential-cache-');

const SOURCE = 'rails-credentials:default:api.token';
const ERROR = 'credential PC_TOKEN (Rails credentials (default) → api.token): rails credentials:show failed (exit 1)';
const DAY = 86400000;
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
const token = () => `tok-${crypto.randomBytes(12).toString('hex')}`;
const newKey = () => crypto.randomBytes(16).toString('hex');
// a store as Rails writes it: Marshal.dump of the YAML string, aes-128-gcm, data--iv--tag in base64
const seal = (tok, key) => {
  const yml = Buffer.from(`api:\n  token: ${tok}\n`);
  assert.ok(yml.length < 123, 'one length byte in the Marshal string');
  const plain = Buffer.concat([Buffer.from([4, 8, 0x49, 0x22, yml.length + 5]), yml, Buffer.from('\x06:\x06ET', 'latin1')]);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-128-gcm', Buffer.from(key, 'hex'), iv);
  const data = Buffer.concat([c.update(plain), c.final()]);
  return [data, iv, c.getAuthTag()].map((b) => b.toString('base64')).join('--');
};
// the probe runs at the project's root; it appends the hash of what it got to ../probe-out
const PROBE = `import fs from 'node:fs'; import crypto from 'node:crypto';
fs.appendFileSync('../probe-out', crypto.createHash('sha256').update(process.env.PC_TOKEN ?? '').digest('hex') + '\\n');
console.log(JSON.stringify({ cursor: 'c' }));
`;
// a run is a line in ../rails-runs; config/rails-fails fails it as a broken Rails would. It finds its store
// and key as Rails 8.1 does (the env's own file if there, else the shared one), or as 7.0 does with
// STANDIN_RAILS=7 (the env's own for --environment, else the shared one). STANDIN_KEY is a key a wrapper
// hands Rails from elsewhere (a secret manager); STANDIN_ENV a RAILS_ENV it sets; STANDIN_EDIT a token
// an edit seals into the store just before Rails reads it.
const RAILS = `#!/usr/bin/env node
const fs = require('fs'), c = require('crypto');
fs.appendFileSync('../rails-runs', process.argv.slice(2).join(' ') + '\\n');
if (fs.existsSync('config/rails-fails')) { console.error('boom'); process.exit(1); }
const i = process.argv.indexOf('--environment');
const env = i > 0 ? process.argv[i + 1] : process.env.STANDIN_ENV || process.env.RAILS_ENV || process.env.RACK_ENV || 'development';
const own = (f) => (process.env.STANDIN_RAILS === '7' ? i > 0 : fs.existsSync(f));
const store = own('config/credentials/' + env + '.yml.enc') ? 'config/credentials/' + env + '.yml.enc' : 'config/credentials.yml.enc';
const keyFile = own('config/credentials/' + env + '.key') ? 'config/credentials/' + env + '.key' : 'config/master.key';
const key = process.env.STANDIN_KEY || process.env.RAILS_MASTER_KEY || fs.readFileSync(keyFile, 'utf8').trim();
if (process.env.STANDIN_EDIT) {
  const y = Buffer.from('api:\\n  token: ' + process.env.STANDIN_EDIT + '\\n');
  const p = Buffer.concat([Buffer.from([4, 8, 0x49, 0x22, y.length + 5]), y, Buffer.from('\\x06:\\x06ET', 'latin1')]);
  const v = c.randomBytes(12), e = c.createCipheriv('aes-128-gcm', Buffer.from(key, 'hex'), v);
  const x = Buffer.concat([e.update(p), e.final()]);
  fs.writeFileSync(store, [x, v, e.getAuthTag()].map((b) => b.toString('base64')).join('--'));
}
const [d, iv, tag] = fs.readFileSync(store, 'utf8').trim().split('--').map((x) => Buffer.from(x, 'base64'));
const dc = c.createDecipheriv('aes-128-gcm', Buffer.from(key, 'hex'), iv);
dc.setAuthTag(tag);
const m = Buffer.concat([dc.update(d), dc.final()]).toString('latin1');
process.stdout.write(m.slice(m.indexOf('api:'), m.lastIndexOf('\\x06:\\x06ET')));
`;
// ruby -ryaml -rdate -e <script> api token: the value under "  token:", with no newline
const RUBY = `#!/bin/sh
sed -n 's/^  token: //p' | tr -d '\\n'
`;

// A project with one probe sensor reading PC_TOKEN from its Rails credentials (default): the store
// sealed with a key, in config/master.key (gitignored) unless onDisk is false.
function project(name, tok, { onDisk = true, source = SOURCE } = {}) {
  const key = newKey();
  const F = fixture(name, { sensors: { pc: { kind: 'probe', probe: 'sensors/pc.mjs', credentials: { PC_TOKEN: source } } } }, {
    'docs/devteam/project/sensors/pc.mjs': PROBE,
    'bin/rails': RAILS,
    'config/credentials.yml.enc': seal(tok, key),
    '.gitignore': 'config/master.key\nconfig/credentials/*.key\nconfig/rails-fails\n',
  });
  const base = path.dirname(F.root);
  fs.chmodSync(path.join(F.root, 'bin/rails'), 0o755);
  if (onDisk) fs.writeFileSync(path.join(F.root, 'config/master.key'), key);
  const standin = path.join(base, 'standin');
  fs.mkdirSync(standin);
  fs.writeFileSync(path.join(standin, 'ruby'), RUBY, { mode: 0o755 });
  fs.symlinkSync(process.execPath, path.join(standin, 'node'));
  const tmpdir = path.join(base, 'tmp');
  fs.mkdirSync(tmpdir);
  // none of the runner's Rails settings: each test names its own
  const env = { PATH: `${standin}${path.delimiter}${process.env.PATH}`, TMPDIR: tmpdir, RAILS_MASTER_KEY: '', RAILS_ENV: '', RACK_ENV: '', STANDIN_KEY: '', STANDIN_ENV: '', STANDIN_RAILS: '', STANDIN_EDIT: '' };
  const lines = (f) => { try { return fs.readFileSync(path.join(base, f), 'utf8').split('\n').filter(Boolean); } catch { return []; } };
  const poll = async (more = {}) => {
    const r = await F.dt(['sensor', 'poll', '--name', 'pc', '--json'], { ...env, ...more });
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    return F.state('pc').last;
  };
  const cache = path.join(base, 'home', '.devteam', 'credential-cache');
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(F.root, rel)), { recursive: true }); fs.writeFileSync(path.join(F.root, rel), text); };
  const entry = () => { const k = fs.readdirSync(cache).filter((n) => n.endsWith('.json')); assert.equal(k.length, 1, `one entry kept: ${k}`); return path.join(cache, k[0]); };
  // the entry's key, by the spec's rule: HKDF-SHA256 of every Rails key here (RAILS_MASTER_KEY, empty
  // in these tests, then each key file), salted with the fingerprint; master stands in for config/master.key
  const conf = path.join(F.root, 'config');
  const names = () => ['credentials.yml.enc', 'master.key', ...(fs.existsSync(path.join(conf, 'credentials')) ? fs.readdirSync(path.join(conf, 'credentials')).sort().map((x) => `credentials/${x}`) : [])];
  const fingerprint = ({ RAILS_ENV = '', RACK_ENV = '' } = {}) => {
    const h = crypto.createHash('sha256').update(`${RAILS_ENV}\0${RACK_ENV}\0`);
    for (const n of names()) { const p = path.join(conf, n); const b = fs.existsSync(p) ? fs.readFileSync(p) : null; h.update(`${n}\0${b ? b.length : -1}\0`); if (b) h.update(b); }
    return h.digest();
  };
  const derive = (master, fp = fingerprint()) => {
    const secret = ['', ...names().filter((n) => n.endsWith('.key')).map((n) => (n === 'master.key' ? master : fs.readFileSync(path.join(conf, n), 'utf8')).trim())].join('\0');
    return Buffer.from(crypto.hkdfSync('sha256', secret, fp, `devteam credential cache\0${source}`, 32));
  };
  const open = (e, k) => {
    const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(e.iv, 'base64'));
    d.setAAD(Buffer.from(e.at));
    d.setAuthTag(Buffer.from(e.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(e.data, 'base64')), d.final()]).toString('utf8');
  };
  const reseal = (e, k, at) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', k, iv);
    c.setAAD(Buffer.from(at));
    const data = Buffer.concat([c.update(open(e, k), 'utf8'), c.final()]);
    return { at, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
  };
  // every file under the fixture's folder (its HOME, project, run files and TMPDIR) holding the bytes
  const holding = (bytes) => {
    const found = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.isFile() && fs.readFileSync(p).includes(bytes)) found.push(path.relative(base, p)); } };
    walk(base);
    return found;
  };
  return { root: F.root, key, cache, put, entry, derive, fingerprint, open, reseal, runs: () => lines('rails-runs').length, got: () => lines('probe-out'), poll, holding };
}

describe('probe-credential-cache', { concurrency: 4 }, () => {
  test('C1: three polls boot bin/rails credentials:show once, and each probe run gets the value', async () => {
    const tok = token();
    const P = project('c1', tok);
    for (let i = 0; i < 3; i++) assert.equal((await P.poll()).ok, true, `poll ${i + 1} ran the probe`);
    assert.deepEqual(P.got(), [hash(tok), hash(tok), hash(tok)], 'each run of the probe got the value');
    assert.equal(P.runs(), 1, 'bin/rails credentials:show ran once over three polls');
  });

  test('C2: the value is on disk nowhere in plain text or an encoding of it, the entry opens only under the Rails key, and it is the owner\'s alone', async () => {
    const tok = token();
    const P = project('c2', tok);
    for (let i = 0; i < 3; i++) assert.equal((await P.poll()).ok, true, `poll ${i + 1} ran the probe`);
    assert.equal(P.got().length, 3, 'the probe ran three times');
    assert.deepEqual(P.holding(Buffer.from(tok)), [], 'no file under the fixture (HOME, project, run files, TMPDIR) holds the value');
    const f = P.entry();
    const e = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.deepEqual(Object.keys(e).sort(), ['at', 'data', 'iv', 'tag'], 'the entry holds at, iv, tag and data, nothing else');
    assert.deepEqual([Buffer.from(e.iv, 'base64').length, Buffer.from(e.tag, 'base64').length], [12, 16], 'a 12-byte IV and a 16-byte tag');
    assert.equal(new Date(e.at).toISOString(), e.at, 'at is a date');
    const decoded = Object.values(e).flatMap((x) => [Buffer.from(String(x), 'base64'), Buffer.from(String(x), 'hex'), Buffer.from(String(x), 'base64url')]);
    assert.ok(!decoded.some((b) => b.includes(Buffer.from(tok))), 'no field of the entry, decoded, holds the value');
    assert.equal(P.open(e, P.derive(P.key)), tok, 'the entry opens under the Rails key');
    assert.throws(() => P.open(e, P.derive(newKey())), 'the entry opens under no other key');
    assert.deepEqual([fs.statSync(P.cache).mode & 0o777, fs.statSync(f).mode & 0o777], [0o700, 0o600], 'the folder 700, the entry 600');
  });

  test('C3: a changed credentials file is read again, and its new value is the one given', async () => {
    const tok = token(), tok2 = token();
    const P = project('c3', tok);
    for (let i = 0; i < 2; i++) await P.poll();
    P.put('config/credentials.yml.enc', seal(tok2, P.key));
    assert.equal((await P.poll()).ok, true, 'the poll after the change ran the probe');
    assert.equal(P.got().at(-1), hash(tok2), 'the probe got the new value, not the kept one');
    assert.equal(P.runs(), 2, 'the change booted bin/rails once more');
  });

  test('C4: a credentials file added under config/credentials/ is read again', async () => {
    const tok = token(), tok2 = token();
    const P = project('c4', tok);
    await P.poll();
    P.put('config/credentials/development.yml.enc', seal(tok2, P.key));
    assert.equal((await P.poll()).ok, true, 'the poll after the change ran the probe');
    assert.equal(P.got().at(-1), hash(tok2), 'the probe got the value Rails now reads, not the kept one');
    assert.equal(P.runs(), 2, 'the new file booted bin/rails once more');
  });

  test('C5: a changed key, in RAILS_MASTER_KEY or the key file, is never answered from the entry', async () => {
    const tok = token();
    const P = project('c5', tok);
    await P.poll({ RAILS_MASTER_KEY: P.key });
    await P.poll({ RAILS_MASTER_KEY: P.key });
    assert.equal(P.runs(), 1, 'the same RAILS_MASTER_KEY: the value kept');
    const wrong = await P.poll({ RAILS_MASTER_KEY: newKey() });
    assert.deepEqual([P.runs(), wrong.ok, wrong.error], [2, false, ERROR], 'another RAILS_MASTER_KEY booted bin/rails, which failed, and the poll failed with its reason');
    // the key file alone (RAILS_MASTER_KEY unset) is another set of keys: one boot, then kept
    assert.equal((await P.poll()).ok, true, 'the key file: the probe ran');
    assert.equal((await P.poll()).ok, true, 'the key file again: the probe ran');
    assert.equal(P.runs(), 3, 'the key file: one boot over two polls');
    P.put('config/master.key', newKey());
    const wrongFile = await P.poll();
    assert.deepEqual([P.runs(), wrongFile.ok, wrongFile.error], [4, false, ERROR], 'another key file booted bin/rails, which failed, and the poll failed with its reason');
  });

  test('C6: a failed read fails the poll with its reason, as today, after a kept value too', async () => {
    const tok = token();
    const P = project('c6', tok);
    P.put('config/rails-fails', '');
    const first = await P.poll();
    assert.deepEqual([first.ok, first.error], [false, ERROR], 'a failed read fails the poll with its reason');
    fs.rmSync(path.join(P.root, 'config/rails-fails'));
    assert.equal((await P.poll()).ok, true, 'Rails reading again, the poll runs the probe');
    // the store changes and Rails fails: the poll fails, and never runs on the value kept before
    P.put('config/credentials.yml.enc', seal(token(), P.key));
    P.put('config/rails-fails', '');
    const last = await P.poll();
    assert.deepEqual([last.ok, last.error], [false, ERROR], 'a failed read after a kept value fails the poll with its reason');
    assert.equal(P.got().length, 1, 'the probe ran only on the read that worked');
  });

  test('C7: with no key here (Rails handed its key from elsewhere), nothing is kept, and each poll reads Rails as today', async () => {
    const tok = token();
    const P = project('c7', tok, { onDisk: false });
    for (let i = 0; i < 2; i++) assert.equal((await P.poll({ STANDIN_KEY: P.key })).ok, true, `poll ${i + 1} ran the probe`);
    assert.deepEqual(P.got(), [hash(tok), hash(tok)], 'each run got the value');
    assert.equal(P.runs(), 2, 'each poll booted bin/rails');
    assert.equal(fs.existsSync(P.cache), false, 'nothing kept');
  });

  test('C8: with a credentials path set in config/, nothing is kept, and each poll reads Rails as today', async () => {
    const tok = token();
    const P = project('c8', tok);
    P.put('config/environments/production.rb', 'Rails.application.configure do\n  config.credentials.content_path = "/etc/app/credentials.yml.enc"\nend\n');
    for (let i = 0; i < 2; i++) assert.equal((await P.poll()).ok, true, `poll ${i + 1} ran the probe`);
    assert.equal(P.runs(), 2, 'each poll booted bin/rails');
    assert.equal(fs.existsSync(P.cache), false, 'nothing kept');
  });

  test('C9: an entry over a day old, or dated ahead, is read again', async () => {
    const tok = token();
    const P = project('c9', tok);
    await P.poll();
    const f = P.entry();
    const k = P.derive(P.key);
    fs.writeFileSync(f, JSON.stringify(P.reseal(JSON.parse(fs.readFileSync(f, 'utf8')), k, new Date(Date.now() - DAY - 3600000).toISOString())));
    assert.equal((await P.poll()).ok, true, 'the poll ran the probe');
    assert.equal(P.runs(), 2, 'an entry a day old booted bin/rails again');
    fs.writeFileSync(f, JSON.stringify(P.reseal(JSON.parse(fs.readFileSync(f, 'utf8')), k, new Date(Date.now() + 3600000).toISOString())));
    assert.equal((await P.poll()).ok, true, 'the poll ran the probe');
    assert.equal(P.runs(), 3, 'an entry dated an hour ahead booted bin/rails again');
  });

  test('C10: a key on disk that is not the one Rails read with (a development master.key, Rails handed another) keeps nothing', async () => {
    const tok = token();
    const P = project('c10', tok, { onDisk: false });
    P.put('config/master.key', newKey());
    for (let i = 0; i < 2; i++) assert.equal((await P.poll({ STANDIN_KEY: P.key })).ok, true, `poll ${i + 1} ran the probe`);
    assert.equal(P.runs(), 2, 'each poll booted bin/rails');
    assert.ok(!fs.existsSync(P.cache) || !fs.readdirSync(P.cache).some((n) => n.endsWith('.json')), 'nothing kept');
  });

  test('C11: a value the store this finds does not hold as a value (a wrapper that sets RAILS_ENV) keeps nothing', async () => {
    const prod = token(), prodKey = newKey();
    // the development value holds the production one inside it: only a whole-value match keeps nothing
    const P = project('c11', `${prod}-dev`);
    P.put('config/credentials/production.yml.enc', seal(prod, prodKey));
    P.put('config/credentials/production.key', prodKey);
    for (let i = 0; i < 2; i++) assert.equal((await P.poll({ STANDIN_ENV: 'production' })).ok, true, `poll ${i + 1} ran the probe`);
    assert.deepEqual(P.got(), [hash(prod), hash(prod)], 'each run got the production value');
    assert.equal(P.runs(), 2, 'each poll booted bin/rails');
    assert.ok(!fs.existsSync(P.cache) || !fs.readdirSync(P.cache).some((n) => n.endsWith('.json')), 'nothing kept');
  });

  test('C13: a store that changed while Rails read keeps nothing, so a revert is read again', async () => {
    const tok = token(), tok2 = token();
    const P = project('c13', tok);
    const before = fs.readFileSync(path.join(P.root, 'config/credentials.yml.enc'));
    assert.equal((await P.poll({ STANDIN_EDIT: tok2 })).ok, true, 'the poll ran the probe');
    assert.equal(P.got().at(-1), hash(tok2), 'Rails read the edited store');
    P.put('config/credentials.yml.enc', before);
    assert.equal((await P.poll()).ok, true, 'the poll after the revert ran the probe');
    assert.equal(P.got().at(-1), hash(tok), 'the reverted store\'s value, not the one read mid-edit');
    assert.equal(P.runs(), 2, 'the revert booted bin/rails again');
  });

  test('C14: a store and key as Rails 7.0 finds them (no env), or 8.1 (the shared ones for an env with none of its own), are kept', async () => {
    const tok = token();
    const P = project('c14', tok);
    P.put('config/credentials/staging.yml.enc', seal(token(), P.key));
    for (let i = 0; i < 2; i++) assert.equal((await P.poll({ RAILS_ENV: 'staging', STANDIN_RAILS: '7' })).ok, true, `7.0 poll ${i + 1} ran the probe`);
    assert.deepEqual(P.got(), [hash(tok), hash(tok)], 'Rails 7.0 read the shared store');
    assert.equal(P.runs(), 1, 'Rails 7.0\'s store and key: one boot over two polls');
    const tok8 = token();
    const Q = project('c14-8', tok8, { source: 'rails-credentials:production:api.token' });
    for (let i = 0; i < 2; i++) assert.equal((await Q.poll()).ok, true, `8.1 poll ${i + 1} ran the probe`);
    assert.deepEqual(Q.got(), [hash(tok8), hash(tok8)], 'Rails 8.1 read the shared store for production');
    assert.equal(Q.runs(), 1, 'Rails 8.1\'s fallback: one boot over two polls');
  });

  test('C12: a changed RACK_ENV, with RAILS_ENV unset, is read again', async () => {
    const tok = token(), staging = token();
    const P = project('c12', tok);
    P.put('config/credentials/staging.yml.enc', seal(staging, P.key));
    await P.poll();
    assert.equal(P.got().at(-1), hash(tok), 'development first');
    assert.equal((await P.poll({ RACK_ENV: 'staging' })).ok, true, 'the poll ran the probe');
    assert.equal(P.got().at(-1), hash(staging), 'the probe got the value Rails reads for RACK_ENV, not the kept one');
    assert.equal(P.runs(), 2, 'the changed RACK_ENV booted bin/rails once more');
  });
});
