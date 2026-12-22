// kit-1966: the alpha's terminal and diagrams work under its own page policy. The dashboard app serves xterm.js (and its
// CSS) and Mermaid itself (apps/dashboard/public/vendor/, copied into the export), so alphaCsp's script-src 'self'
// <hashes> allows them as it is, with no CDN named in any policy.
// V1: the app's source names no CDN; TERM_LIB and MERMAID_LIB name the app's own vendor/ files (the loaders put BASE_PATH
//     before them); and lib/terminal-defs.ts still imports nothing, so lib-dist keeps importing on Node (apps-build B9).
// V2: the vendored files are the upstream packages' own bytes (@xterm/xterm 5.5.0, mermaid 11.4.1), each with its
//     licence; TERM_LIB keeps today's two integrity hashes, each the sha384 of its vendored file, and MERMAID_LIB's
//     is the sha384 of the vendored mermaid.min.js.
// V3: on the built dashboard app, served by the kit's own serveAppFiles under the kit's own alphaCsp (both read from
//     the kit's source here, so a change to either is what this runs), with the terminal routes answered by the
//     terminal@1 fake and one markdown file by a stand-in /api/file, a Chrome tab opens the Supervisor tab and xterm
//     (not the plain fallback) draws the fake's screen, then the file's peek draws its Mermaid diagram as an SVG; xterm.js, its CSS and
//     mermaid.min.js are fetched from the page's own origin with their integrity; nothing is asked of jsdelivr; and
//     the page records no policy violation. Skipped, saying why, where the app isn't built or Chrome can't be driven
//     (the parity run builds it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, openChrome, cleanup } from './lib/chrome.mjs';
import { startTermFake } from './fixtures/term-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const SRC = path.join(DASH, 'src');
const VENDOR = path.join(DASH, 'public', 'vendor');
const SCRIPTS = path.join(ROOT, 'docs', 'devteam', 'scripts');
const builtAt = [path.join(ROOT, 'docs', 'devteam', 'apps', 'dashboard'), path.join(DASH, 'out')].find((d) => fs.existsSync(path.join(d, 'csp-hashes.json')));
const nodeMajor = Number(process.versions.node.split('.')[0]);
const SKIP_CHROME = !builtAt ? 'the dashboard isn\'t built here: run `npm ci --ignore-scripts && npm run build` in apps/dashboard (the parity run builds it)'
  : !canDrive ? 'no Chrome here, or a Node without WebSocket'
  : nodeMajor < 22 ? `Node ${process.versions.node}: the Chrome tests need Node 22 or later`
  : false;
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sri = (b) => `sha384-${crypto.createHash('sha384').update(b).digest('base64')}`;
const read = (...p) => cliRead(fs.readFileSync, fs, path.join(...p), 'utf8');
// the CDNs a page could load code from
const CDN = /\b(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev)\b/;
// today's integrity hashes for xterm.js and its CSS, as TERM_LIB pinned them on jsdelivr (5.5.0)
const XTERM_JS_SRI = 'sha384-M169f14mRZOXm3hD/v2Ti0ThIT/RnAQagXA9nlE15yHAtrW19gdePJh/HaTzUOe/';
const XTERM_CSS_SRI = 'sha384-8Xk9wy/gzEDUKrXtrmCFa2bBuK3BpjpDuL/p0SeKQX19Khl/M+lHOgD/CyYf7efP';

// TERM_LIB's and MERMAID_LIB's four (or two) values, as the source writes them: a quoted string or a template
const libOf = (file, name) => {
  const text = read(SRC, file);
  const at = text.indexOf(`export const ${name} = {`);
  if (at < 0) return null;
  const body = text.slice(at, text.indexOf('};', at));
  const out = {};
  for (const m of body.matchAll(/(\w+): (?:'([^']*)'|`([^`]*)`)/g)) out[m[1]] = m[2] ?? m[3];
  return out;
};

test('V1 the app names no CDN, and its terminal and Mermaid load the app\'s own vendored files', () => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else if (/\.(ts|tsx|css|mjs|js)$/.test(e.name)) files.push(path.join(d, e.name)); } };
  walk(SRC);
  // a CDN named in code (not in a // comment line)
  const named = files.flatMap((f) => read(f).split('\n').map((l, i) => [l, i]).filter(([l]) => CDN.test(l) && !/^\s*\/\//.test(l)).map(([, i]) => `${path.relative(ROOT, f)}:${i + 1}`));
  assert.deepEqual(named, [], 'no source line names a CDN');
  const term = libOf('lib/terminal-defs.ts', 'TERM_LIB');
  assert.ok(term, 'lib/terminal-defs.ts exports TERM_LIB');
  assert.deepEqual([term.js, term.css], ['/vendor/xterm/xterm.js', '/vendor/xterm/xterm.css'], 'TERM_LIB names the vendored xterm.js and xterm.css');
  // lib/ compiles into lib-dist with extensionless imports, which Node can't resolve: apps-build B9 imports each module
  assert.deepEqual(read(SRC, 'lib/terminal-defs.ts').split('\n').filter((l) => /^\s*import\b/.test(l)), [], 'lib/terminal-defs.ts imports nothing');
  const mmd = libOf('views/peek-kinds/files.ts', 'MERMAID_LIB');
  assert.ok(mmd, 'views/peek-kinds/files.ts exports MERMAID_LIB');
  assert.equal(mmd.js, '/vendor/mermaid/mermaid.min.js', 'MERMAID_LIB names the vendored mermaid.min.js');
});

// each vendored file and the sha256 of its upstream bytes (npm pack @xterm/xterm@5.5.0 → package/lib/xterm.js,
// package/css/xterm.css, package/LICENSE; mermaid@11.4.1 → package/dist/mermaid.min.js, package/LICENSE)
const VENDORED = {
  'xterm/xterm.js': '1f991ac3b4b283ebf96e60ae23a00a52765dd3a2e46fa6fdda9f1aab032f7495',
  'xterm/xterm.css': 'ba8e6985669488981ccf40c0cefe3aba80722cb6c92de7ad628b0bd717faf2b6',
  'xterm/LICENSE-xterm.txt': 'b569f629d00f2626a8100df2a1798210535621e42164dfd426a6fe5aac7b0ccd',
  'mermaid/mermaid.min.js': 'a43bc1afd446f9c4cc66ac5dd45d02e8d65e26fc5344ec0ef787f88d6ddb6f9e',
  'mermaid/LICENSE-mermaid.txt': 'ec9fb67dcb25eccc416ed56e1aab819222c805a2a4bfe4cb19e7556bf2ffde80',
};
test('V2 the vendored files are the upstream packages\' own bytes, with their licences, under today\'s integrity', () => {
  const missing = Object.keys(VENDORED).filter((f) => !fs.existsSync(path.join(VENDOR, f)));
  assert.deepEqual(missing, [], 'apps/dashboard/public/vendor holds every vendored file');
  const changed = Object.entries(VENDORED).filter(([f, h]) => sha256(cliRead(fs.readFileSync, fs, path.join(VENDOR, f))) !== h).map(([f]) => f);
  assert.deepEqual(changed, [], 'each is byte for byte the upstream file');
  const term = libOf('lib/terminal-defs.ts', 'TERM_LIB');
  assert.deepEqual([term?.jsSri, term?.cssSri], [XTERM_JS_SRI, XTERM_CSS_SRI], 'TERM_LIB keeps the integrity it had on jsdelivr');
  assert.deepEqual([sri(cliRead(fs.readFileSync, fs, path.join(VENDOR, 'xterm/xterm.js'))), sri(cliRead(fs.readFileSync, fs, path.join(VENDOR, 'xterm/xterm.css')))], [XTERM_JS_SRI, XTERM_CSS_SRI], 'the vendored xterm.js and xterm.css hash to it');
  const mmd = libOf('views/peek-kinds/files.ts', 'MERMAID_LIB');
  assert.equal(mmd?.sri, sri(cliRead(fs.readFileSync, fs, path.join(VENDOR, 'mermaid/mermaid.min.js'))), 'MERMAID_LIB.sri is the vendored mermaid.min.js\'s sha384');
});

// a function of the kit's own, by its text: devteam.mjs here, or the split tree's module that holds it
const kitFunction = (name) => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) { if (e.name !== 'node_modules') walk(path.join(d, e.name)); } else if (e.name.endsWith('.mjs')) files.push(path.join(d, e.name)); } };
  walk(SCRIPTS);
  for (const f of files) {
    const text = cliRead(fs.readFileSync, fs, f, 'utf8');
    const at = text.indexOf(`\nfunction ${name}(`);
    if (at < 0) continue;
    const end = text.indexOf('\n}\n', at);
    assert.ok(end > at, `${name} in ${path.relative(ROOT, f)} ends with a closing brace at the line's start`);
    return text.slice(at + 1, end + 2);
  }
  assert.fail(`no function ${name} under docs/devteam/scripts`);
};

// the markdown file the peek opens: one diagram
const DOC = 'docs/diagram.md';
const DOC_TEXT = '# A diagram\n\n```mermaid\nflowchart LR\n  plan --> build\n```\n';
const WATCH = "window.__cspv = []; document.addEventListener('securitypolicyviolation', (e) => window.__cspv.push(`${e.effectiveDirective} ${e.blockedURI || 'inline'}`));";
const LOOK = `(() => {
  const res = performance.getEntriesByType('resource').map((e) => e.name);
  // a script's or stylesheet's element: its address, its integrity, and for a stylesheet whether its rules loaded
  const el = (sel) => { const e = document.querySelector(sel); if (!e) return null; let rules = null; try { rules = e.sheet ? e.sheet.cssRules.length : 0; } catch { rules = 0; } return { url: e.src || e.href, integrity: e.integrity, ...(e.tagName === 'LINK' ? { rules } : {}) }; };
  return {
    ready: typeof TH === 'object' && typeof thGo === 'function' && typeof OPENERS === 'function' && typeof TERM === 'object' && !!TERM.token,
    cspv: window.__cspv,
    origin: location.origin,
    screen: [...document.querySelectorAll('.term-box[data-term="supervisor"] .xterm-rows > div')].map((d) => d.textContent).join('\\n'),
    open: (document.querySelector('.term-box[data-term="supervisor"]')?.innerText ?? '').includes('hello from the fake'),
    xtermFailed: typeof TERM === 'object' && !!TERM.lib && !!document.querySelector('.term-box[data-term="supervisor"] .term-plain:not([hidden])'),
    diagram: !!document.querySelector('#drawer-body figure.diagram svg'),
    mermaidSource: !!document.querySelector('#drawer-body pre > code.language-mermaid'),
    xtermJs: el('script[src$="/xterm.js"]'), xtermCss: el('link[href$="/xterm.css"]'), mermaidJs: el('script[src$="/mermaid.min.js"]'),
    res,
  };
})()`;

test('V3 under alphaCsp, the built dashboard opens the terminal and draws a Mermaid diagram, from its own origin, with no violation', { skip: SKIP_CHROME, timeout: 120000 }, async (t) => {
  const later = cleanup(t);
  const { alphaCsp, serveAppFiles } = new Function('fs', 'path', 'DASH_NEXT', `${kitFunction('alphaCsp')}\n${kitFunction('serveAppFiles')}\nreturn { alphaCsp, serveAppFiles };`)(fs, path, Symbol('next'));
  const html = cliRead(fs.readFileSync, fs, path.join(builtAt, 'index.html'), 'utf8');
  // the build's base path ('' at the root, '/next' for the alpha), as its own pages name their scripts
  const base = /(?:src|href)="([^"]*)\/_next\//.exec(html)?.[1] ?? '';
  const hashes = JSON.parse(cliRead(fs.readFileSync, fs, path.join(builtAt, 'csp-hashes.json'), 'utf8')).pages;
  const fake = await startTermFake({ lines: ['hello from the fake', 'second line'] });
  later(() => fake.close());
  let port = 0;
  // one origin: /api/term/* to the fake (Host and Origin set to it, so its own guards see a same-origin request),
  // /api/file for the one markdown file, any other /api/* a 404, the rest the built app
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/term/')) {
      const headers = { ...req.headers, host: `127.0.0.1:${fake.port}` };
      if (headers.origin === `http://127.0.0.1:${port}`) headers.origin = `http://127.0.0.1:${fake.port}`;
      const up = http.request({ host: '127.0.0.1', port: fake.port, path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      return req.pipe(up);
    }
    if (u.pathname === '/api/file' && u.searchParams.get('path') === DOC) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(DOC_TEXT); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"error":"not here"}'); }
    const r = serveAppFiles(builtAt, base, req, res, (route) => alphaCsp(`frame-src 'self'; frame-ancestors 'self' http://127.0.0.1:${port}`, hashes[route] ?? []));
    if (typeof r === 'symbol') { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found\n'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  later(() => new Promise((r) => server.close(r)));
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}${base}/#overview` });
  const until = async (what, ms) => {
    let seen = null;
    for (let i = 0; i < ms / 100; i++) {
      try { seen = await p.ev(LOOK); } catch {}
      if (seen && what(seen)) return seen;
      await new Promise((r) => setTimeout(r, 100));
    }
    return seen;
  };
  // the shell's own openers, as the page's tests call them (with no /api/data here the router holds a hash's th or
  // peek until the data loads): the Supervisor tab (thGo), then the file's peek (OPENERS().file, the #file route's)
  assert.ok((await until((s) => s.ready, 20000))?.ready, 'the shell started: thGo, OPENERS and a terminal token on the page');
  // the tab is open once its box shows the fake's screen, drawn by xterm or, where xterm can't load, as plain text;
  // asked again each second until then (a boot step can still take th back before the shell settles)
  let term = null;
  for (let i = 0; i < 30 && !(term?.open && (term.screen.includes('hello from the fake') || term.xtermFailed)); i++) {
    if (!term?.open) await p.ev("(TH.th === 'supervisor' || thGo({ th: 'supervisor' }), true)");
    term = await until((s) => s.open && (s.screen.includes('hello from the fake') || s.xtermFailed), 1000);
  }
  await p.ev(`(OPENERS().file(new URLSearchParams({ path: ${JSON.stringify(DOC)} })), true)`);
  // drawn, or refused: a violation past the terminal's
  const before = term?.cspv.length ?? 0;
  const peek = await until((s) => s.diagram || s.cspv.length > before, 30000);
  t.diagnostic(`base ${JSON.stringify(base)}; violations ${JSON.stringify(peek.cspv)}; xterm ${JSON.stringify(peek.xtermJs)}; mermaid ${JSON.stringify(peek.mermaidJs)}`);
  const own = (e, file) => !!e && new URL(e.url).origin === peek.origin && new URL(e.url).pathname === `${base}/vendor/${file}`;
  // every way it falls short, at once, so a red run names each
  const wrong = [];
  if (peek.cspv.length) wrong.push(`policy violations under alphaCsp: ${peek.cspv.join(', ')}`);
  if (!term?.open) wrong.push('the Supervisor tab did not open');
  else if (!term.screen.includes('hello from the fake')) wrong.push(`xterm did not draw the fake's screen${term.xtermFailed ? ' (the tab fell back to plain text)' : ''}: ${JSON.stringify(term.screen.slice(0, 120))}`);
  if (!peek.diagram) wrong.push(`the file peek drew no diagram${peek.mermaidSource ? ' (its source stays a code block)' : ''}`);
  if (!own(peek.xtermJs, 'xterm/xterm.js')) wrong.push(`xterm.js was not loaded from ${base}/vendor/xterm/xterm.js on the page's own origin: ${JSON.stringify(peek.xtermJs)}`);
  else if (peek.xtermJs.integrity !== XTERM_JS_SRI) wrong.push(`xterm.js loaded without today's integrity: ${peek.xtermJs.integrity}`);
  if (!own(peek.xtermCss, 'xterm/xterm.css')) wrong.push(`xterm.css was not loaded from ${base}/vendor/xterm/xterm.css on the page's own origin: ${JSON.stringify(peek.xtermCss)}`);
  else if (peek.xtermCss.integrity !== XTERM_CSS_SRI) wrong.push(`xterm.css loaded without today's integrity: ${peek.xtermCss.integrity}`);
  else if (!(peek.xtermCss.rules > 0)) wrong.push('xterm.css did not load: its stylesheet has no rules');
  if (!own(peek.mermaidJs, 'mermaid/mermaid.min.js')) wrong.push(`mermaid.min.js was not loaded from ${base}/vendor/mermaid/mermaid.min.js on the page's own origin: ${JSON.stringify(peek.mermaidJs)}`);
  else if (!/^sha384-[A-Za-z0-9+/]{64}$/.test(peek.mermaidJs.integrity)) wrong.push(`mermaid.min.js loaded without an integrity: ${JSON.stringify(peek.mermaidJs.integrity)}`);
  const cdn = peek.res.filter((u) => CDN.test(u));
  if (cdn.length) wrong.push(`asked a CDN: ${cdn.join(', ')}`);
  assert.deepEqual(wrong, []);
});
