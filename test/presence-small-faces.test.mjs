// Small faces of who else is here (kit-641, dashboard-shell@8): on the sidebar's page links, the page's own tab,
// the side peek's header, the artifact viewer's bar and each thread row, each opening kit-635's popover at that
// face. A27 to A29 run the shell block in vm: presenceFaces.where picks the people with a shown connection a test
// passes, never you; presenceFaces.small draws at most three faces then +n, every one a role=button span, never a
// button (a face sits inside tabs, links and thread rows), tabindex -1 inside one; and the block still runs in an
// empty context and adds no top-level name.
//
// Ports: +20 the fleet's hub, +21..45 its instance base (the dashboard is pinned on a free port, the hub's list
// scans the base). Every test file claims a block of its own (lib/ports.mjs), so no other file's offsets can collide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// ---- the shell block in vm ----
const DASH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'dashboard');
const INDEX = fs.readFileSync(path.join(DASH, 'index.html'), 'utf8');
const block = (src, name) => {
  const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`);
  assert.ok(a >= 0 && b > a, `the ${name} block is in the page`);
  return src.slice(a, b + `/* ${name} end */`.length);
};
const JS = block(INDEX, 'devteam-shell-js');
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));
const load = (ctx = {}) => {
  const c = vm.createContext({ URLSearchParams, ...ctx });
  vm.runInContext(`${JS}\n;globalThis.S = { presenceFaces: typeof presenceFaces !== 'undefined' ? presenceFaces : undefined };`, c);
  return c.S;
};

const at = (o) => ({ page: null, tab: null, peek: null, art: null, thread: null, ...o });
const ANN = { id: 'ann', name: 'Ann Lee', level: 'full', conns: [{ conn: 'a1', at: at({ page: 'board' }), visible: true }] };
const BO = { id: 'bo', name: 'Bo Park', level: 'view', conns: [{ conn: 'b1', at: at({ page: 'goals' }), visible: false }, { conn: 'b2', at: at({ page: 'board' }), visible: true }] };

test('presence A27: where picks the shown connections that pass the test, never you', () => {
  const { presenceFaces: F } = load();
  assert.equal(typeof F.where, 'function', 'presenceFaces.where exists');
  const people = [
    { id: 'owner', name: 'Owner', conns: [{ conn: 'o1', at: at({ page: 'board' }), visible: true }] },
    ANN,
    { id: 'hid', name: 'Hid Den', conns: [{ conn: 'h1', at: at({ page: 'board' }), visible: false }] },
    { id: 'cy', name: 'Cy Diaz' },
    { id: 'di', name: 'Di Egan', conns: [{ conn: 'd1', at: null, visible: true }] },
    null,
    { name: 'No Id', conns: [{ conn: 'n1', at: at({ page: 'board' }), visible: true }] },
  ];
  const onBoard = (a) => a.page === 'board';
  assert.deepEqual(plain(F.where(people, { you: 'owner', test: onBoard }).map((x) => x.person.id)), ['ann'], 'only Ann: not you, a hidden one, one with no conns, a bad at, a null, one with no id');
  assert.deepEqual(plain(F.where(people, { you: { id: 'owner' }, test: onBoard }).map((x) => x.person.id)), ['ann'], 'you as { id } too');
  // a person shows where a shown connection is, never where only a hidden one is; conn is the first that passes
  assert.deepEqual(plain(F.where([BO], { you: 'owner', test: (a) => a.page === 'goals' })), [], "Bo's hidden connection on Goals counts for nothing");
  assert.equal(F.where([BO], { you: 'owner', test: onBoard })[0].conn.conn, 'b2', "Bo's shown connection on Board");
  assert.deepEqual(plain(F.where(people, { you: 'owner', test: () => { throw new Error('x'); } })), [], 'a test that throws picks nobody');
  assert.deepEqual(plain(F.where('nope', { you: 'owner', test: onBoard })), [], 'people not a list: nobody');
  assert.deepEqual(plain(F.where(people, { you: 'owner' })), [], 'no test: nobody');
});

test('presence A28: small draws three faces then +n as role=button spans, tabindex -1 inside', () => {
  const { presenceFaces: F } = load();
  assert.equal(typeof F.small, 'function', 'presenceFaces.small exists');
  const mk = (id, name, level = 'full') => ({ person: { id, name, level, conns: [] }, conn: { conn: `${id}1`, at: at({ page: 'goals' }), visible: true } });
  const five = [mk('ann', 'Ann Lee'), mk('bo', 'Bo Park', 'view'), mk('cy', 'Cy Diaz'), mk('di', 'Di Egan'), mk('ed', 'Ed Fox')];
  const html = F.small(five, { inside: true });
  const faces = [...html.matchAll(/<span class="pres-face"[^>]*>/g)].map((m) => m[0]);
  assert.equal(faces.length, 3, `three faces: ${html}`);
  assert.deepEqual(faces.map((f) => /data-face="([^"]*)"/.exec(f)[1]), ['ann', 'bo', 'cy'], 'the first three, in order');
  for (const f of faces) {
    assert.match(f, / role="button"/, 'a face is a button by role');
    assert.match(f, / tabindex="-1"/, 'inside a tab, link or row: no tab stop');
    assert.match(f, / aria-haspopup="dialog"/);
    assert.match(f, / aria-expanded="false"/);
  }
  const more = /<span class="pres-more"[^>]*>([^<]*)<\/span>/.exec(html);
  assert.ok(more, `a +n: ${html}`);
  assert.equal(more[1], '+2');
  assert.match(more[0], / data-more="di ed"/, 'the people not shown');
  assert.match(more[0], / aria-label="2 more people"/);
  assert.match(more[0], / role="button"/);
  assert.match(more[0], / tabindex="-1"/);
  assert.match(F.small(five.slice(0, 4), { inside: true }), /aria-label="1 more person"/, 'one more: singular');
  assert.ok(!/<button|<a[ >]/.test(html), 'never a button or link inside a tab, link or row');
  // outside a tab, link or row, a tab stop
  const out = F.small(five.slice(0, 2));
  assert.equal([...out.matchAll(/ tabindex="0"/g)].length, 2, `tabindex 0 outside: ${out}`);
  assert.ok(!out.includes('pres-more'), 'two people: no +n');
  // View: no eye on a small face; its title says so
  const bo = /<span class="pres-face"[^>]*data-face="bo"[^>]*>.*?<\/span>/.exec(html)[0];
  assert.match(bo, / title="Bo Park · View only"/);
  assert.match(bo, / aria-label="Bo Park · View only"/);
  assert.ok(!bo.includes('pres-lvl'), 'no eye on a small face');
  assert.match(html, / title="Ann Lee"/, 'a Full person: the name alone');
  // escaped everywhere
  const bad = F.small([mk('x"><img src=x>', '<img src=x onerror=1>')], {});
  assert.ok(!bad.includes('<img'), `escaped: ${bad}`);
  assert.match(bad, /&lt;img src=x onerror=1&gt;/);
  assert.equal(F.small([], {}), '', 'nobody: nothing');
  assert.equal(F.small('nope', {}), '', 'not a list: nothing');
});

// the block's top-level names at main (e10f06164), by the regex below; the block adds none (dashboard-shell@8 hangs
// what it adds off presenceFaces and presence)
const NAMES = ['escHtml', 'shellText', 'TAB_PANEL', 'TAB_ID', 'goodPanel', 'goodTabId', 'tabSelected', 'tabBar', 'tabPanel', 'tabStep', 'bindTabBar', 'shellCols', 'shellCells', 'shellKey', 'shellNum', 'shellText2', 'sortRows', 'nextSort', 'dbTable', 'bindDbTable', 'props', 'GOAL_STEP_WORDS', 'goalSteps', 'heartbeat', 'PULSE_STATES', 'statusPill', 'FLEET_MODES', 'fleetSwitch', 'bindFleetSwitch', 'SHELL_PAGES', 'registerPage', 'shellPages', 'threadsTabs', 'STATE_KEYS', 'stateKeys', 'peekHead', 'parseHead', 'headFor', 'stampFor', 'withPage', 'closeTarget', 'REMEMBERED', 'FILTERS_KEY', 'storedFilters', 'rememberedFilters', 'saveFilters', 'PRESENCE_TABS', 'presenceHash', 'presenceAt', 'presenceWords', 'presenceGo', 'presenceFaces', 'presence'];

test("presence A29: the block runs in an empty vm and declares no top-level name beyond @6's", () => {
  assert.doesNotThrow(() => vm.runInContext(JS, vm.createContext({})), 'the block runs in an empty context');
  const names = [...JS.matchAll(/^(?:const|let|function|class) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  assert.deepEqual(names, NAMES, 'the same top-level names as at main');
});
