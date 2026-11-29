// kit-1010: the requests sign-in and Settings send, and the passkey ceremony's encoding (hub.html 2051, 2119,
// 2258-2259, 2266-2271), moved as they are. Compiled to lib-dist/lib/hub-settings-passkey.js and unit-tested
// on Node against the old page's own lines.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the gateway's creation options and the device's credential
type Loose = any;

type PostInit = { method: 'POST'; headers: { 'content-type': string }; body: string };

export const b64d = (x: unknown): Uint8Array => Uint8Array.from(atob(String(x).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const b64e = (buf: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// every sign-in and People POST's init (hub.html 2119)
export const postInit = (body?: unknown): PostInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
// Send a test's init, for this device's subscription (hub.html 2051)
export const pushTestInit = (endpoint: unknown): PostInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint }) });

// the start answer, decoded in place for navigator.credentials.create (hub.html 2266-2269)
export function createOptions(json: Loose): Loose {
  const opts = json;
  opts.challenge = b64d(opts.challenge);
  opts.user.id = b64d(opts.user.id);
  opts.excludeCredentials = (opts.excludeCredentials ?? []).map((c: Loose) => ({ ...c, id: b64d(c.id) }));
  return opts;
}

// the finish request's body, from the device's new credential (hub.html 2271)
export const finishBody = (c: Loose): { purpose: 'add'; rawId: string; clientDataJSON: string; attestationObject: string } => ({ purpose: 'add', rawId: b64e(c.rawId), clientDataJSON: b64e(c.response.clientDataJSON), attestationObject: b64e(c.response.attestationObject) });
