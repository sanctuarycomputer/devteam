// project-hosts@2: the address of a project on a box (<project>.<box>), held in places that must
// agree: the section of cloud/gateway.mjs's header comment that defines it, the cases in
// test/fixtures/project-hosts.json that the gateway's, the hub's and the dashboard's tests read, the
// routes the dashboard server answers, which a published page must never shadow, and the reserved
// first segments the gateway's Publish and the CLI's `artifact manifest` each hold. @2 reserved `next`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => cliRead(fs.readFileSync, fs, path.join(root, ...p), 'utf8');
const F = JSON.parse(read('test', 'fixtures', 'project-hosts.json'));
const OLD_ADDRESS = /public\.box\.example\.com|(?:[0-9]+|<port>)\.box\.example\.com/;
const G = await import('../cloud/gateway.mjs');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The header's project-hosts@2 section: only the lines between its first and last line, as text.
function section() {
  const src = read('cloud', 'gateway.mjs');
  const header = src.slice(0, src.search(/^import /m)).split('\n');
  const start = header.findIndex((l) => /^\/\/ project-hosts@2\b/.test(l));
  const end = header.findIndex((l) => /^\/\/ end project-hosts@2\s*$/.test(l));
  assert.ok(start > 0, "the gateway's header has a line '// project-hosts@2'");
  assert.ok(end > start, "the section ends at a line '// end project-hosts@2'");
  const lines = header.slice(start + 1, end);
  assert.ok(lines.every((l) => l.startsWith('//')), 'the section is comment lines only');
  return lines.map((l) => l.replace(/^\/\/ ?/, ''));
}
const sectionText = () => section().join(' ').replace(/\s+/g, ' ');

// The rule as the header writes it: a line 'label: /…/'.
function headerLabelRule() {
  const line = section().find((l) => /^\s*label: \//.test(l));
  assert.ok(line, "the section has a line 'label: /…/'");
  const m = /label: \/(.+)\/([a-z]*)\s*$/.exec(line);
  assert.ok(m, 'the label line holds one regular expression');
  return new RegExp(m[1], m[2]);
}

// The reference: what a name's host is, from the label rule and the hub's lists.
function hostOf(name, projects, previews, label = headerLabelRule()) {
  if (!label.test(name)) return { expect: 'refused', reason: /^\d+$/.test(name) ? 'all-digits' : 'not-a-label' };
  if (F.reservedLabels.includes(name)) return { expect: 'refused', reason: 'reserved' };
  const n = projects.filter((p) => p === name).length;
  if (n >= 2) return { expect: 'shared' };
  if (n === 1) return { expect: 'project' };
  if (previews.includes(name)) return { expect: 'preview' };
  return { expect: 'unknown' };
}

// The reference: what answers an address on the box, in the gateway's order.
function answerOf(href, label = headerLabelRule()) {
  const u = new URL(href);
  const box = F.box.name;
  if (u.hostname === box) return 'box';
  assert.ok(u.hostname.endsWith(`.${box}`), `${href} is under ${box}`);
  const name = u.hostname.slice(0, -box.length - 1);
  assert.ok(!name.includes('.'), `${href} is one label under ${box}`);
  if (name === 'term') return 'terminal';
  const host = hostOf(name, F.box.projects, F.box.previews, label);
  if (host.expect === 'refused') return 'gone';
  const first = u.pathname.split('/')[1] ?? '';
  if (!F.reservedSegments.includes(first) && (F.box.published[name] ?? []).includes(first)) return 'public-page';
  return { project: 'dashboard', shared: 'no-dashboard', preview: 'preview', unknown: 'unknown' }[host.expect];
}

test('the fixture names its contract, and its reserved labels and segments are distinct, lowercase and non-empty', () => {
  assert.equal(F.contract, 'project-hosts@2');
  for (const [what, list] of [['reservedLabels', F.reservedLabels], ['reservedSegments', F.reservedSegments]]) {
    assert.ok(Array.isArray(list) && list.length > 0, `${what} is a list`);
    assert.equal(new Set(list).size, list.length, `${what} are distinct`);
    for (const x of list) assert.ok(typeof x === 'string' && x.length > 0 && x === x.toLowerCase(), `${what}: ${JSON.stringify(x)}`);
  }
  for (const l of ['term', 'public', 'www']) assert.ok(F.reservedLabels.includes(l), `${l} is reserved`);
});

test("the header's project-hosts@2 section says the whole definition, each item in a sentence of its own", () => {
  // a sentence ends at '.' and a space, so two items can't share one phrase between them
  const sentences = sectionText().split(/(?<=\.)\s+/);
  const reservedLabels = F.reservedLabels.map((l) => new RegExp(`\`${l}\``));
  const reservedSegments = F.reservedSegments.map((x) => new RegExp(`\`${x.replace('.', '\\.')}\``));
  const items = [
    ['a project at https://<project>.<box>/, behind sign-in', [/https:\/\/<project>\.<box>\//, /behind (?:the owner's )?sign-in/i]],
    ['its public pages at /<artifact>/, for anyone', [/\/<artifact>\//, /anyone/i]],
    ['the label rule: not all digits, not term, public or www', [/label rule/i, /all digits/i, ...reservedLabels]],
    ['a name two projects share gets no dashboard; its stored pages still answer', [/two projects share/i, /no dashboard/i, /stored pages still answer/i]],
    ["a preview whose name is a project's is not served under it", [/preview/i, /project's/i, /not served under/i]],
    ["a host is known from the hub's list or the gateway's store", [/known from/i, /hub's list/i, /gateway's store/i]],
    ['the reserved first segments', [/reserved/i, ...reservedSegments]],
    ['… checked before the store, so a stored page under one never answers', [/checked before the store/i, /never answers/i]],
    ['<port>.<box> and public.<box> are gone, not redirected (421)', [/<port>\.<box>/, /public\.<box>/, /redirect/i, /421/]],
    ["the box's own name keeps the hub, sign-in, passkeys, pushes and /dev/", [/box's own name/i, /\bhub\b/i, /sign-in/i, /passkeys/i, /pushes/i, /\/dev\//]],
    ['box.json box: 2 with project ({project}) in place of instance', [/box: 2/, /\{project\}/, /in place of `instance`/]],
  ];
  for (const [what, res] of items) {
    assert.ok(sentences.some((x) => res.every((re) => re.test(x))), `one sentence of the section says: ${what}`);
  }
});

test('every label case follows the rule as the header writes it', () => {
  const label = headerLabelRule();
  const seen = new Set();
  for (const c of F.labelCases) {
    const got = hostOf(c.name, c.projects ?? [c.name], c.previews ?? [], label);
    assert.deepEqual(got, c.reason ? { expect: c.expect, reason: c.reason } : { expect: c.expect }, `label case ${JSON.stringify(c)}`);
    seen.add(c.reason ?? c.expect);
  }
  for (const k of ['project', 'shared', 'preview', 'unknown', 'not-a-label', 'all-digits', 'reserved']) assert.ok(seen.has(k), `a label case gives ${k}`);
});

test('every sample address parses and is answered as the rule says, reserved segments before the store', () => {
  const label = headerLabelRule();
  const seen = new Set();
  for (const s of F.samples) {
    assert.equal(answerOf(s.url, label), s.expect, s.url);
    seen.add(s.expect);
  }
  for (const k of ['box', 'terminal', 'dashboard', 'public-page', 'no-dashboard', 'preview', 'unknown', 'gone']) assert.ok(seen.has(k), `a sample is answered: ${k}`);
  // the order: a page published under a reserved segment never answers
  const shadowed = Object.entries(F.box.published).flatMap(([n, slugs]) => slugs.filter((x) => F.reservedSegments.includes(x)).map((x) => `https://${n}.${F.box.name}/${x}/`));
  assert.ok(shadowed.length > 0, 'the box has a page published under a reserved segment');
  assert.ok(shadowed.some((u) => F.samples.some((s) => s.url === u)), 'a sample asks for it');
  // a name only the store knows (a stopped project) still answers its pages
  const storeOnly = Object.keys(F.box.published).filter((n) => !F.box.projects.includes(n) && !F.box.previews.includes(n));
  assert.ok(storeOnly.some((n) => F.samples.some((s) => s.expect === 'public-page' && new URL(s.url).hostname === `${n}.${F.box.name}`)), "a store-only name's page is a sample");
});

test('box.json box: 2 names the project template in place of instance', () => {
  assert.equal(F.boxJson.box, 2);
  assert.ok(F.boxJson.project.includes('{project}'), 'project holds {project}');
  assert.ok(!('instance' in F.boxJson), 'no instance');
  for (const k of ['terminal', 'passkeys', 'previews', 'push', 'image']) assert.ok(k in F.boxJson, `box: 2 keeps ${k}`);
  assert.equal(new URL(F.boxJson.project.replace('{project}', 'alpha')).hostname, `alpha.${F.box.name}`);
});

// The CLI's own copy (cmdArtifact's `artifact manifest`): the one list literal its slug check reads.
function cliReservedSegments() {
  const src = read('docs', 'devteam', 'scripts', 'devteam.mjs');
  const at = src.indexOf("if (sub === 'manifest')");
  assert.ok(at > 0, "cmdArtifact has its manifest branch");
  const branch = src.slice(at, src.indexOf('if (sub ===', at + 1));
  const lists = [...branch.matchAll(/\[((?:\s*'[^']*',?)+)\s*\]\.includes\(m\.slug\)/g)];
  assert.equal(lists.length, 1, 'the manifest branch checks the slug against one list');
  return lists[0][1].split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.slice(1, -1));
}
const sorted = (l) => [...l].sort();

test('next is reserved, and the fixture, the gateway and the CLI\'s artifact manifest reserve the same first segments', () => {
  assert.ok(F.reservedSegments.includes('next'), 'the fixture reserves next');
  assert.deepEqual(sorted(G.RESERVED_SEGMENTS), sorted(F.reservedSegments), "the gateway's RESERVED_SEGMENTS are the fixture's");
  assert.deepEqual(sorted(cliReservedSegments()), sorted(F.reservedSegments), "cmdArtifact's artifact manifest list is the fixture's");
});

test("the gateway's Publish refuses a page named next, and one named after any reserved segment", () => {
  for (const slug of ['next', ...F.reservedSegments]) {
    assert.match(G.addressProblem({ slug, project: 'alpha' }) ?? '', new RegExp(`^${esc(slug)} is a path of the dashboard, so a page can't be published under it: rename the artifact$`), slug);
  }
  assert.equal(G.addressProblem({ slug: 'launch-notes', project: 'alpha' }), null, 'a page of any other name has an address');
  assert.equal(G.addressProblem({ slug: 'nextpage', project: 'alpha' }), null, 'only the whole segment is reserved');
  // the slug is said first, then the project, as before the check moved
  assert.match(G.addressProblem({ slug: 'next', project: 'my.app' }) ?? '', /^next is a path of the dashboard/, 'both wrong: the slug first');
  assert.equal(G.addressProblem({ slug: 'notes', project: 'my.app' }), "my.app can't be a host name, so a page of it would have no address: rename the project (settings.md's project)");
  // Publish uses this check: the gateway defines it once; publishProblem (POST, before and inside the queue) and the Publish page call it
  const gw = read('cloud', 'gateway.mjs');
  assert.equal(gw.match(/\baddressProblem\s*=/g)?.length ?? 0, 1, 'the gateway defines addressProblem once, the export');
  assert.equal(gw.match(/\baddressProblem\(m\)/g)?.length ?? 0, 2, "publishProblem and the Publish page call it");
});

test("every first segment the dashboard server answers is reserved, so no published page can shadow it", () => {
  const src = read('docs', 'devteam', 'scripts', 'devteam.mjs');
  const mark = src.indexOf('the dashboard answers only on its own address');
  assert.ok(mark > 0, "the dashboard server's host check is in devteam.mjs");
  const start = src.lastIndexOf('http.createServer(', mark);
  const end = src.indexOf('server.listen(port, host)', mark);
  assert.ok(start > 0 && end > mark, "the dashboard server's handler is found");
  // the route groups (kit-322) live in the dashboardRoutes region, above cmdDashboard
  const ra = src.indexOf('/* dashboardRoutes start */'), rb = src.indexOf('/* dashboardRoutes end */');
  assert.ok(ra > 0 && rb > ra, 'devteam.mjs has its dashboardRoutes region');
  const handler = src.slice(ra, rb + '/* dashboardRoutes end */'.length) + src.slice(start, end);
  const segs = new Set();
  // a path literal, quoted or a template, whatever it is compared with; a segment ends at / ? or #
  for (const m of handler.matchAll(/['"`]\/([a-z][a-z0-9.-]*)/g)) segs.add(m[1]);
  // a route regex, /^\/view\/…/, or one opening with a group of names, /^\/(?:view|review)\//
  for (const m of handler.matchAll(/\/\^\\\/([a-z][a-z0-9.-]*)/g)) segs.add(m[1]);
  for (const m of handler.matchAll(/\/\^\\\/\((?:\?:)?([a-z0-9.|-]+)\)/g)) for (const x of m[1].split('|')) segs.add(x);
  assert.ok(segs.size >= 6, `found the server's routes (${[...segs].join(', ')})`);
  for (const s of segs) assert.ok(F.reservedSegments.includes(s), `the dashboard answers /${s}, so the fixture reserves it`);
});

test("README's cloud section says where a project is, and names no old address", () => {
  const readme = read('README.md');
  assert.doesNotMatch(readme, OLD_ADDRESS, 'README.md names no port host and no public. host');
  const at = readme.indexOf('## Optional: running it in the cloud');
  assert.ok(at >= 0, 'README has its cloud section');
  const next = readme.indexOf('\n## ', at + 1);
  const cloud = readme.slice(at, next < 0 ? undefined : next);
  sayEach(cloud, 'README');
});

test("cloud/Dockerfile's header comment says the same, and names no old address", () => {
  const df = read('cloud', 'Dockerfile');
  const comments = df.slice(0, df.search(/^FROM /m)).split('\n').filter((l) => l.startsWith('#')).join('\n');
  assert.doesNotMatch(comments, OLD_ADDRESS, "the Dockerfile's comments name no port host and no public. host");
  sayEach(comments, 'the Dockerfile');
});

function sayEach(text, where) {
  const t = text.replace(/\s+/g, ' ');
  const must = [
    [/<project>\.box\.example\.com/, 'each project at its own <project>.box.example.com'],
    [/sign(?:-| )in/i, 'private views after sign-in'],
    [/\/<artifact>\//, 'public pages at /<artifact>/'],
    [/anyone/i, '… for anyone'],
    [/redirect/i, 'the old names are not redirected'],
    [/certificate/i, 'the wildcard certificate covers every project host'],
    [/settings\.md/, "name a project with settings.md's project"],
    [/`project`/, "… its `project`"],
  ];
  for (const [re, what] of must) assert.match(t, re, `${where} says: ${what}`);
}
