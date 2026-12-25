// kit-1963: the alpha's icons and fonts render. The dashboard app serves Lucide's icon font and Geist / Geist Mono
// itself (apps/dashboard/public/fonts/, copied into the export), so the alpha's page policy (alphaCsp: style-src
// 'self' 'unsafe-inline', font-src 'self') allows them as it is, with no CDN named in any policy.
// I1: the shell's source links no stylesheet from another origin (no http:, https: or // href), and the export's /
//     links none either where the app is built.
// I2: the vendored files are the upstream packages' own bytes (lucide-static 0.460.0, geist 1.10.0), each with its licence.
// I3: on the built dashboard app, served by the kit's own serveAppFiles under the kit's own alphaCsp (both read from
//     the kit's source here, so a change to either is what this runs), a Chrome tab hydrates the shell within 15 s (the
//     startup bound apps-compat C3 holds a route to), shows a side-bar icon in the lucide
//     font (its face loaded, the glyph wider than zero) and the page in Geist (its face loaded, the body's first family),
//     loads Geist Mono, fetches every stylesheet and font from its own origin, and records no style-src or font-src
//     violation. Skipped, saying why, where the app isn't built or Chrome can't be driven (the parity run builds it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, openChrome, cleanup } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const SHELL = path.join(DASH, 'src', 'views', 'shell', 'index.tsx');
const FONTS = path.join(DASH, 'public', 'fonts');
const SCRIPTS = path.join(ROOT, 'docs', 'devteam', 'scripts');
const builtAt = [path.join(ROOT, 'docs', 'devteam', 'apps', 'dashboard'), path.join(DASH, 'out')].find((d) => fs.existsSync(path.join(d, 'csp-hashes.json')));
const nodeMajor = Number(process.versions.node.split('.')[0]);
const SKIP_CHROME = !builtAt ? 'the dashboard isn\'t built here: run `npm ci --ignore-scripts && npm run build` in apps/dashboard (the parity run builds it)'
  : !canDrive ? 'no Chrome here, or a Node without WebSocket'
  : nodeMajor < 22 ? `Node ${process.versions.node}: the Chrome tests need Node 22 or later`
  : false;
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
// a stylesheet link's href that names another origin
const FOREIGN = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

test('I1 the shell links no stylesheet from another origin, and neither does the built /', () => {
  const src = cliRead(fs.readFileSync, fs, SHELL, 'utf8');
  const links = [...src.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]);
  // an href in any form JSX takes: "…", {"…"}, {'…'}, {`…`}; any other expression ({CONST}) can't be read here, so it fails too
  const foreign = links.filter((l) => {
    if (!/rel="(?:stylesheet|preconnect|preload)"/.test(l)) return false;
    const h = /\bhref=(?:"([^"]*)"|\{\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)\s*\}|(\{))/.exec(l);
    return !h || Boolean(h[5]) || FOREIGN.test(h[1] ?? h[2] ?? h[3] ?? h[4]);
  });
  assert.deepEqual(foreign, [], 'the shell\'s <link>s name no other origin, each in a form this test reads');
  if (!builtAt) return;
  const html = cliRead(fs.readFileSync, fs, path.join(builtAt, 'index.html'), 'utf8');
  const hrefs = [...html.matchAll(/<link\b[^>]*rel="(?:stylesheet|preconnect|preload)"[^>]*>/g)].map((m) => /href="([^"]*)"/.exec(m[0])?.[1]).filter(Boolean);
  assert.ok(hrefs.length, 'the built / links its stylesheets');
  assert.deepEqual(hrefs.filter((h) => FOREIGN.test(h)), [], 'the built / links nothing from another origin');
});

// each vendored file and the sha256 of its upstream bytes (npm pack lucide-static@0.460.0 → package/font/, geist@1.10.0 →
// package/dist/fonts/…), and the licence each ships under
const VENDORED = {
  'lucide.css': 'deaea18cbca076c74324d006a6600fe0d416b17c6e51b045b918033d9cbc5ee6',
  'lucide.woff2': '7fba6828f4cece1b46af8f4e499dba70d0489caf8fe42232d8de45890499b273',
  'Geist-Variable.woff2': '67bf41ef6cef0fc7d3e1e5abe1e04e1e1d4ba0792ae2da13658b72c1b6b7c2ef',
  'GeistMono-Variable.woff2': 'a3046bc79f8898944237f1a313717eb814d269de934e00f8ab9501d473f84c6e',
  'LICENSE-lucide.txt': '1e7290b35280a048667bbf0ebabac1c7fd52a75300e8b2946ac165715997f2bc',
  'LICENSE-geist.txt': '930853ee1daa68554d9e35c8a9175affb74f699fad9a5da6ee5ebe76379d9137',
};
test('I2 the vendored fonts are the upstream packages\' own bytes, each with its licence', () => {
  const missing = Object.keys(VENDORED).filter((f) => !fs.existsSync(path.join(FONTS, f)));
  assert.deepEqual(missing, [], 'apps/dashboard/public/fonts holds every vendored file');
  const changed = Object.entries(VENDORED).filter(([f, h]) => sha256(cliRead(fs.readFileSync, fs, path.join(FONTS, f))) !== h).map(([f]) => f);
  assert.deepEqual(changed, [], 'each is byte for byte the upstream file');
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

// What the tab saw: violations, and its document's stylesheet and font fetches with their origins
const WATCH = "window.__cspv = []; document.addEventListener('securitypolicyviolation', (e) => window.__cspv.push(`${e.effectiveDirective} ${e.blockedURI || 'inline'}`));";
const LOOK = `(async () => {
  const faces = (fam) => [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === fam);
  const icon = document.querySelector('.side .nav i[class^="icon-"]');
  const cs = icon && getComputedStyle(icon);
  const lucide = faces('lucide').some((f) => f.status === 'loaded');
  const geist = faces('Geist').some((f) => f.status === 'loaded');
  return {
    icon: icon ? icon.className : null,
    iconFamily: cs ? cs.fontFamily : null,
    iconWidth: icon ? icon.getBoundingClientRect().width : 0,
    glyph: icon ? getComputedStyle(icon, '::before').content : null,
    lucide, geist,
    bodyFamily: getComputedStyle(document.body).fontFamily,
    faces: [...document.fonts].map((f) => f.family.replace(/["']/g, '') + ':' + f.status),
    cspv: window.__cspv,
    fetched: performance.getEntriesByType('resource').filter((e) => /\\.(css|woff2?|ttf|otf)(\\?|$)/.test(e.name) || e.initiatorType === 'css').map((e) => e.name),
    origin: location.origin,
    hydrated: (() => { const e = document.querySelector('[data-view="shell"]'); return !!e && Object.keys(e).some((k) => k.startsWith('__reactFiber')); })(),
  };
})()`;

test('I3 under alphaCsp, the built dashboard starts within the bound and shows its icons in lucide and its text in Geist, all from its own origin', { skip: SKIP_CHROME, timeout: 120000 }, async (t) => {
  const later = cleanup(t);
  const { alphaCsp, serveAppFiles } = new Function('fs', 'path', 'DASH_NEXT', `${kitFunction('alphaCsp')}\n${kitFunction('serveAppFiles')}\nreturn { alphaCsp, serveAppFiles };`)(fs, path, Symbol('next'));
  const html = cliRead(fs.readFileSync, fs, path.join(builtAt, 'index.html'), 'utf8');
  // the build's base path ('' at the root, '/next' for the alpha), as its own pages name their scripts
  const base = /(?:src|href)="([^"]*)\/_next\//.exec(html)?.[1] ?? '';
  const hashes = JSON.parse(cliRead(fs.readFileSync, fs, path.join(builtAt, 'csp-hashes.json'), 'utf8')).pages;
  let port = 0;
  const server = http.createServer((req, res) => {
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
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  const sent = Date.now();
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}${base}/` });
  // the faces load once the page lays out text that uses them: wait for both, up to 20 s
  let seen = null, hydratedIn = null;
  for (let i = 0; i < 200; i++) {
    try { seen = await p.ev(LOOK); } catch {}
    if (seen?.hydrated && hydratedIn === null) hydratedIn = Date.now() - sent;
    if (seen?.lucide && seen?.geist && seen?.hydrated) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(seen, 'the page answered');
  t.diagnostic(`base ${JSON.stringify(base)}; faces ${seen.faces.join(', ')}; violations ${JSON.stringify(seen.cspv)}`);
  const mono = await p.ev("document.fonts.load('400 12px \"Geist Mono\"').then((fs) => fs.map((f) => f.family.replace(/[\"']/g, '') + ':' + f.status), (e) => [`load failed: ${e.name}`])");
  const after = await p.ev(LOOK);
  const own = (name) => after.fetched.some((u) => new URL(u).origin === after.origin && new URL(u).pathname === `${base}/fonts/${name}`);
  // every way it falls short, at once, so a red run names each
  const wrong = [];
  // the startup bound apps-compat C3 holds a route to: React owns the shell within 15 s of the navigation
  if (hydratedIn === null || hydratedIn > 15000) wrong.push(`the shell did not hydrate within 15 s (${hydratedIn === null ? 'not in 20 s' : `${hydratedIn} ms`})`);
  const cspv = after.cspv.filter((v) => /^(style-src|font-src)/.test(v));
  if (cspv.length) wrong.push(`style-src or font-src violations under alphaCsp: ${cspv.join(', ')}`);
  if (!seen.icon) wrong.push('the side bar has no icon');
  else {
    if (!/^"?lucide"?/.test(seen.iconFamily)) wrong.push(`the icon (${seen.icon}) is not set in the lucide family: ${seen.iconFamily}`);
    if (seen.glyph === 'none' || !seen.glyph) wrong.push(`the icon (${seen.icon}) has no glyph`);
    if (!(seen.iconWidth > 0)) wrong.push(`the icon (${seen.icon}) is ${seen.iconWidth} wide`);
  }
  if (!seen.lucide) wrong.push('no lucide face loaded');
  if (!/^"?Geist"?,/.test(seen.bodyFamily)) wrong.push(`Geist is not the body's first family: ${seen.bodyFamily}`);
  if (!seen.geist) wrong.push('no Geist face loaded');
  if (!mono.includes('Geist Mono:loaded')) wrong.push(`Geist Mono does not load: ${JSON.stringify(mono)}`);
  for (const name of ['lucide.woff2', 'Geist-Variable.woff2', 'GeistMono-Variable.woff2']) if (!own(name)) wrong.push(`${base}/fonts/${name} was not fetched from the page's own origin`);
  assert.deepEqual(wrong, [], `faces: ${seen.faces.join(', ') || 'none'}`);
});
