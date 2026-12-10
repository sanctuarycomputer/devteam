// Test keys and their JWKs, made without KeyObject.export({ format: 'jwk' }): on Node 18 and 20 that
// call can stop the main thread on a lock for good (kit-873, kit-875), and no timer in a test can end
// or name that. test/jwk.test.mjs shows these JWKs the same as export's and fails on a test that
// makes the call again.
import crypto from 'node:crypto';

const u = (b) => Buffer.from(b).toString('base64url');
const pad = (b, n) => Buffer.concat([Buffer.alloc(n), b]).subarray(-n);

// an ES256 pair: { publicKey, privateKey, jwk, privateJwk }
export function ecKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const point = ecdh.getPublicKey(); // 04, then x and y, 32 bytes each
  const jwk = { kty: 'EC', x: u(point.subarray(1, 33)), y: u(point.subarray(33)), crv: 'P-256' }; // export's key order
  const privateJwk = { ...jwk, d: u(pad(ecdh.getPrivateKey(), 32)) }; // the private number can come short
  return { publicKey: crypto.createPublicKey({ format: 'jwk', key: jwk }), privateKey: crypto.createPrivateKey({ format: 'jwk', key: privateJwk }), jwk, privateJwk };
}

// an Ed25519 pair: the public key's 32 bytes are the last of its SPKI DER
export function ed25519Keys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const der = publicKey.export({ format: 'der', type: 'spki' });
  return { publicKey, privateKey, jwk: { kty: 'OKP', crv: 'Ed25519', x: u(der.subarray(-32)) } }; // Node 24's key order (22's is crv, x, kty)
}

// an RSA public key's { kty, n, e }, read from its PKCS#1 DER: SEQUENCE { INTEGER n, INTEGER e }
export function rsaJwk(publicKey) {
  const der = publicKey.export({ format: 'der', type: 'pkcs1' });
  let i = 0;
  const len = () => { let n = der[i++]; if (n & 0x80) { let k = n & 0x7f; n = 0; while (k--) n = n * 256 + der[i++]; } return n; };
  const int = () => { if (der[i++] !== 0x02) throw new Error('not an INTEGER'); const n = len(); let v = der.subarray(i, i + n); i += n; while (v.length > 1 && v[0] === 0) v = v.subarray(1); return v; };
  if (der[i++] !== 0x30) throw new Error('not a SEQUENCE');
  len();
  const n = int();
  const e = int();
  return { kty: 'RSA', n: u(n), e: u(e) };
}
