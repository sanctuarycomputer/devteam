// kit-875: no test makes a JWK with KeyObject.export({ format: 'jwk' }), which on Node 18 and 20 can
// stop the main thread on a lock for good (kit-873); test/lib/jwk.mjs makes the keys and their JWKs
// another way, and this file shows them the same as the exported ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecKeys, ed25519Keys, rsaJwk } from './lib/jwk.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SELF = 'test/jwk.test.mjs';
// Node 22 and later export without the lock (kit-873's probes, kit-875's); before it, this file
// never exports, and checks the keys by signing and by their DER instead
const MAJOR = Number(process.versions.node.split('.')[0]);
const EXPORTS = MAJOR >= 22;

// every JWK-making call: KeyObject.export with format jwk, and WebCrypto's exportKey('jwk')
const CALLS = [/\.export\(\s*\{[^)]*?\bformat\s*:\s*['"`]jwk['"`]/g, /\bexportKey\(\s*['"`]jwk['"`]/g];
export function jwkCalls(text) {
  // a line that is only a comment says nothing the file runs
  const code = text.split('\n').map((l) => (/^\s*(\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n');
  const lines = [];
  for (const re of CALLS) for (const m of code.matchAll(re)) lines.push(code.slice(0, m.index).split('\n').length);
  return lines.sort((a, b) => a - b);
}
function testFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') testFiles(p, out); } else if (/\.(mjs|cjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('no test file makes a JWK with export({ format: \'jwk\' }) or exportKey(\'jwk\'): each that does is named with its lines', () => {
  const found = [];
  for (const p of testFiles(here)) {
    const rel = path.relative(path.dirname(here), p).split(path.sep).join('/');
    if (rel === SELF) continue;
    const lines = jwkCalls(cliRead(fs.readFileSync, fs, p, 'utf8'));
    if (lines.length) found.push(`${rel}:${lines.join(',')}`);
  }
  assert.deepEqual(found, [], 'make the key with test/lib/jwk.mjs instead (kit-875)');
});

test('the check finds the call in every form a test writes it, and not in a comment', () => {
  assert.deepEqual(jwkCalls("const jwk = publicKey.export({ format: 'jwk' });"), [1], 'one line');
  assert.deepEqual(jwkCalls('k.privateKey.export({format:"jwk"})'), [1], 'double quotes, no spaces');
  assert.deepEqual(jwkCalls("x\nk.export({\n  format: 'jwk',\n})"), [2], 'across lines, named at its first');
  assert.deepEqual(jwkCalls("await crypto.subtle.exportKey('jwk', key)"), [1], 'WebCrypto');
  assert.deepEqual(jwkCalls("// never KeyObject.export({ format: 'jwk' })\nk.export({ format: 'der', type: 'spki' })"), [], 'not in a comment, nor another format');
});

test('ecKeys: the public and private JWKs are what export gives for the same key, short private numbers included, and the pair signs and verifies', () => {
  let short = 0;
  for (let i = 0; i < 2000; i++) {
    const k = ecKeys();
    if (EXPORTS) {
      // as JSON text, so the key order is export's too: the JWK is kept in a gateway's state as text
      assert.equal(JSON.stringify(k.jwk), JSON.stringify(k.publicKey.export({ format: 'jwk' })), 'the public JWK as export gives it');
      assert.equal(JSON.stringify(k.privateJwk), JSON.stringify(k.privateKey.export({ format: 'jwk' })), 'the private JWK as export gives it');
    }
    assert.deepEqual(Object.keys(k.jwk), ['kty', 'x', 'y', 'crv']);
    assert.deepEqual(Object.keys(k.privateJwk), ['kty', 'x', 'y', 'crv', 'd']);
    assert.deepEqual([k.jwk.x, k.jwk.y, k.privateJwk.d].map((s) => Buffer.from(s, 'base64url').length), [32, 32, 32]);
    if (Buffer.from(k.privateJwk.d, 'base64url')[0] === 0) short++;
    // the public key's DER holds the point 04 || x || y at its end
    assert.deepEqual(k.publicKey.export({ format: 'der', type: 'spki' }).subarray(-65), Buffer.concat([Buffer.from([4]), Buffer.from(k.jwk.x, 'base64url'), Buffer.from(k.jwk.y, 'base64url')]));
    if (i < 20) assert.ok(crypto.verify('sha256', Buffer.from('x'), k.publicKey, crypto.sign('sha256', Buffer.from('x'), k.privateKey)), 'signs and verifies');
  }
  assert.ok(short > 0, 'a private number shorter than 32 bytes was among them');
});

test('ed25519Keys: the JWK is what export gives for the same key, and the pair signs and verifies', () => {
  for (let i = 0; i < 50; i++) {
    const k = ed25519Keys();
    if (EXPORTS) assert.deepEqual(k.publicKey.export({ format: 'jwk' }), k.jwk, 'the JWK as export gives it');
    assert.deepEqual(Object.keys(k.jwk).sort(), ['crv', 'kty', 'x']);
    assert.equal(Buffer.from(k.jwk.x, 'base64url').length, 32);
    assert.deepEqual(crypto.createPublicKey({ format: 'jwk', key: k.jwk }).export({ format: 'der', type: 'spki' }), k.publicKey.export({ format: 'der', type: 'spki' }));
    assert.ok(crypto.verify(null, Buffer.from('x'), k.publicKey, crypto.sign(null, Buffer.from('x'), k.privateKey)), 'signs and verifies');
  }
});

test('rsaJwk: n and e are what export gives for the same key, exponents 3 and 65537', () => {
  for (const publicExponent of [3, 65537]) {
    const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent });
    const jwk = rsaJwk(publicKey);
    if (EXPORTS) assert.equal(JSON.stringify(jwk), JSON.stringify(publicKey.export({ format: 'jwk' })), 'the JWK as export gives it');
    assert.deepEqual(Object.keys(jwk), ['kty', 'n', 'e']);
    assert.equal(Buffer.from(jwk.n, 'base64url').length, 256);
    assert.equal(Buffer.from(jwk.e, 'base64url').readUIntBE(0, Buffer.from(jwk.e, 'base64url').length), publicExponent);
    assert.deepEqual(crypto.createPublicKey({ format: 'jwk', key: jwk }).export({ format: 'der', type: 'spki' }), publicKey.export({ format: 'der', type: 'spki' }));
  }
});
