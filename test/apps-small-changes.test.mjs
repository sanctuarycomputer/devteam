// kit-1774: page commits that no failing test pointed at, each shown working where the old page's
// lines now run. The rest of the 16 are held elsewhere or have nothing to carry:
// test/split/ledger/carry-over/small-changes.md lists each one with its evidence.
//   A1 #917  a ticked standing rule with a note over 600 characters is refused and nothing is sent; 600 is sent
//   A2 #955  nextMoveLine draws a move flagged waiting calm (class waiting), never flagged, and says how long it has
//            been waiting (lib-dist)
//   A3 #955, #1334  Overview's Queue row from graph_shape, and its Stuck work section, each only with data
//   A4 #955  .next-move.waiting's line is the muted one, not the red of .flag
//   A5 #1085 the code it removed is still used by nothing in the app (decisionUnder, DECIDE_SHOWN,
//            NO_ACT_CLASSES, the loop tabs and intro classes, a corrected feed card)
//   A6 #1226 a thread's ask answered on this page leaves the feed's asking row at once, while the threads
//            read still says it is open
// A1, A3, A4 and A6 drive the dashboard the kit's CLI serves, in Chrome: the old page in the kit, the built app
// in the tree (the parity run, or node test/split/apps-try.mjs test/apps-small-changes.test.mjs). A2 reads the
// built app's lib-dist/. Each skips, saying why, where it can't run, and in a tree with CI set fails instead.
// Ports: +93 hub, +94 instance base
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, bareProject } from './lib/kit.mjs';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { openOn } from './lib/dashboard-overview-goals-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'docs', 'devteam');
const DASH = path.join(ROOT, 'apps', 'dashboard');
// the tree: its CLI serves the built apps (as test/apps-dashboard-e2e.test.mjs reads it)
const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const strict = !!(process.env.CI && inTree);
const nodeMajor = Number(process.versions.node.split('.')[0]);
const cantDrive = !canDrive ? 'no Chrome here, or a Node without WebSocket' : nodeMajor < 22 ? `Node ${process.versions.node}: the Chrome tests need Node 22 or later` : null;
const CHROME = { skip: cantDrive && !strict ? cantDrive : false, timeout: 240000 };
const NEXT_MOVE = path.join(DASH, 'lib-dist', 'lib', 'next-move-line.js');
const UNBUILT = fs.existsSync(NEXT_MOVE) ? false : 'apps/dashboard/lib-dist/ is not built (npm run build in apps/dashboard, or node test/split/apps-try.mjs test/apps-small-changes.test.mjs)';

test('A2 #955: a next move flagged waiting is drawn calm (next-move waiting), never flagged, its age saying waiting for', { skip: UNBUILT && !strict ? UNBUILT : false }, async () => {
  if (UNBUILT) assert.fail(`in the tree with CI set, and ${UNBUILT}`);
  const { nextMoveLine } = await import(pathToFileURL(NEXT_MOVE).href);
  const cls = (flag) => /^<span class="([^"]*)"/.exec(nextMoveLine({ holder: 'worker', words: 'builds it', flag, since: new Date().toISOString() }))?.[1];
  assert.equal(cls('waiting'), 'next-move waiting', 'waiting: its own calm class');
  assert.equal(cls('owed'), 'next-move flag', 'owed: flagged');
  assert.equal(cls('stalled'), 'next-move flag', 'stalled: flagged');
  assert.equal(cls(null), 'next-move', 'no flag: neither');
  // the age says what the move is, for how long: "waiting for 12 min" (#955 added waiting to the flags that say so)
  const since = '2026-01-01T00:00:00.000Z', now = Date.parse(since) + 12 * 60000;
  const age = (flag) => /<span class="age">([^<]*)<\/span>/.exec(nextMoveLine({ holder: 'worker', words: 'builds it', flag, since }, now))?.[1];
  assert.equal(age('waiting'), 'waiting for 12 min', 'waiting: its age says so');
  assert.equal(age('owed'), 'owed for 12 min', 'owed: its age says so');
  assert.equal(age('stalled'), 'stalled for 12 min', 'stalled: its age says so');
  assert.equal(age(null), '12 min', 'no flag: the age alone');
});

// comments out, line numbers kept: a block comment keeps its newlines
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));

test('A5 #1085: what it removed from the page as dead is used by nothing in the app either', () => {
  const SRC = path.join(DASH, 'src');
  const DEFS = { decisionUnder: /^export function decisionUnder\(/, DECIDE_SHOWN: /^export const DECIDE_SHOWN = /, NO_ACT_CLASSES: /^export const NO_ACT_CLASSES = / };
  const found = [];
  for (const f of walk(SRC).filter((x) => /\.tsx?$/.test(x))) {
    const rel = path.relative(SRC, f).split(path.sep).join('/');
    strip(fs.readFileSync(f, 'utf8')).split('\n').forEach((line, i) => {
      const at = `${rel}:${i + 1}`;
      for (const [name, def] of Object.entries(DEFS)) if (new RegExp(`\\b${name}\\b`).test(line) && !def.test(line)) found.push(`${at} uses ${name}`);
      if (/\bloop-intro\b/.test(line)) found.push(`${at} draws loop-intro`);
      // a class list in markup (class= or className=), or one added by classList
      for (const m of line.matchAll(/\bclass(?:Name)?=\\?["'`{]([^"'`}]*)/g)) for (const c of ['tabs', 'corrected']) if (new RegExp(`(^|\\s)${c}(\\s|$)`).test(m[1])) found.push(`${at} draws the class ${c}`);
      for (const m of line.matchAll(/classList\.(?:add|toggle)\(\s*['"`]([^'"`]+)['"`]/g)) if (['tabs', 'corrected', 'loop-intro'].includes(m[1])) found.push(`${at} adds the class ${m[1]}`);
    });
  }
  assert.deepEqual(found, [], `apps/dashboard/src:\n${found.join('\n')}`);
});

test('in the dashboard: #917, #955, #1334, #1226 as the page has them', CHROME, async (t) => {
  if (cantDrive) assert.fail(`in the tree with CI set, and ${cantDrive}`);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-small-changes-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const root = bareProject(base, 'small-changes');
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 93), DEVTEAM_PORT_BASE: String(PORTS + 94), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const Q = dt(['ask', '--question', 'Keep receipts a year?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--stake', '1', '--urgency', '1']).match(/q-\S+/)[0];
  const T = dt(['thread', 'new', '--', 'About the receipt wording'], null).match(/t-\S+/)[0];
  const QT = dt(['thread', 'ask', T, '--question', 'Say receipt or invoice?', '--choices', '[{"label":"Receipt"},{"label":"Invoice"}]', '--stake', '1', '--urgency', '1']).match(/q-\S+/)[0];
  const { p, soon, go } = await openOn(later, root, env, { init: { data: {} } });
  await go('#overview');
  // one more /api/data read through the init script's patch
  const polled = async () => { const n = await p.ev('window.__polls'); await soon(`window.__polls >= ${n + 2}`, 'two more data reads'); };

  await t.test('A3 #955, #1334: the Queue row and the Stuck work section, each only when there is data', async () => {
    const rows = "[...document.querySelectorAll('#ov-secs .rowline')].map((r) => [r.querySelector('.t')?.textContent, r.querySelector('.r')?.textContent])";
    const labels = "[...document.querySelectorAll('#ov-secs .sec > .lbl')].map((l) => l.textContent)";
    await p.ev('window.__patchData.graph_shape = null; window.__patchData.stuck_work = []; void 0');
    await polled();
    assert.equal((await p.ev(rows)).filter(([k]) => k === 'Queue').length, 0, 'no graph_shape: no Queue row');
    assert.ok(!(await p.ev(labels)).includes('Stuck work'), 'nothing stuck: no section');
    await p.ev(`window.__patchData.graph_shape = { open: 3, depth: 2, width: 1 }; window.__patchData.stuck_work = [{ title: 'Admins pay alone', words: 'waits on pay-01-form', root: 'pay-01-form is blocked', whose: 'worker', waited: '3 days' }, { title: 'Receipts', words: 'waits on the owner', whose: 'your', waited: '2 days' }]; void 0`);
    await soon(`${rows}.some(([k, v]) => k === 'Queue' && v === '3 open, 2 deep, 1 wide')`, 'the Queue row, 3 open, 2 deep, 1 wide');
    await soon(`${labels}.includes('Stuck work')`, 'the Stuck work section');
    const ls = await p.ev(labels);
    assert.equal(ls.indexOf('Stuck work'), ls.indexOf('Goals') + 1, 'Stuck work after Goals');
    assert.equal(ls.indexOf('Needs you'), ls.indexOf('Stuck work') + 1, 'and before Needs you');
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#ov-secs .stuck-rows > .rowline')].map((r) => r.querySelector('.t').textContent)"), ['Admins pay alone: waits on pay-01-form; pay-01-form is blocked', 'Receipts: waits on the owner'], 'a row per stuck item, its root after it');
    assert.equal(await p.ev("getComputedStyle(document.querySelector('#ov-secs .stuck-rows > .rowline .t')).whiteSpace"), 'normal', 'a stuck row\'s words wrap');
    assert.equal(await p.ev("getComputedStyle(document.querySelector('#ov-secs .stuck-rows > .rowline .t')).overflowWrap"), 'anywhere', 'a stuck row\'s long word breaks anywhere');
    assert.equal(await p.ev("getComputedStyle([...document.querySelectorAll('#ov-secs .rowline .t')].find((e) => e.textContent === 'Queue')).whiteSpace"), 'nowrap', 'as no other row\'s do');
    await p.ev('window.__patchData.graph_shape = null; window.__patchData.stuck_work = []; void 0');
    await soon(`!${labels}.includes('Stuck work') && !${rows}.some(([k]) => k === 'Queue')`, 'both gone once the data has none');
  });

  await t.test('A4 #955: a waiting move\'s line is the muted inset, not the red of a flagged one', async () => {
    const shadow = (cls, style = '') => p.ev(`(() => { const e = document.createElement('span'); e.className = ${JSON.stringify(cls)}; if (${JSON.stringify(style)}) e.style.boxShadow = ${JSON.stringify(style)}; document.body.appendChild(e); const s = getComputedStyle(e).boxShadow; e.remove(); return s; })()`);
    const muted = await shadow('', 'inset 2px 0 0 var(--muted)');
    const red = await shadow('', 'inset 2px 0 0 var(--red)');
    assert.notEqual(muted, red, 'setup: the muted and red lines differ');
    assert.equal(await shadow('next-move waiting'), muted, '.next-move.waiting: the muted line');
    assert.equal(await shadow('next-move flag'), red, '.next-move.flag: still the red one');
  });

  await t.test('A1 #917: a standing rule\'s note over 600 characters is refused and nothing is sent; 600 is sent', async () => {
    const card = `document.querySelector('#questions [data-qcard="${Q}"]')`;
    await soon(`!!${card}`, 'the question\'s card');
    // driven in the card's own DOM, as the click handler reads it: the pick, the rule box, the note, then Answer
    const press = (note) => p.ev(`(() => {
      const c = ${card};
      const pick = c.querySelector('input[data-pick][value="Yes"]'); if (!pick.checked) pick.click();
      const rb = c.querySelector('input[data-rulebox]'); if (!rb.checked) rb.click();
      const ta = c.querySelector('textarea[data-q]'); ta.value = ${JSON.stringify(note)}; ta.dispatchEvent(new Event('input', { bubbles: true }));
      c.querySelector('[data-answer]').click();
      return (document.getElementById('e-${Q}')?.textContent ?? '').trim();
    })()`);
    // the refused press, then one that fits: a post goes out after the press returns, so what the refused one sent is
    // read from the posts once the second's is there (a sent 601 would be the first, and its card, gone or marked answered, has no Answer left to press)
    await p.ev('window.__posts = []; void 0');
    const said = await press('r'.repeat(601));
    const fits = 'r'.repeat(600);
    if (await p.ev(`!!${card}?.querySelector('[data-answer]')`)) await press(fits);
    const sent = await soon("(() => { const a = (window.__posts ?? []).filter((x) => x.url === '/api/answer').map((x) => x.body); return a.length ? a : null; })()", 'an answer posted');
    assert.deepEqual(sent.map((b) => [b.id, b.rule?.length]), [[Q, 600]], 'the 601-character rule note never sent: the one answer posted carries the 600-character note as its rule');
    assert.equal(sent[0].rule, fits, 'the rule is the note, whole');
    assert.ok(said.length > 0, `the refused press: the card says why (${JSON.stringify(said)})`);
  });

  await t.test('A6 #1226: an ask answered on this page leaves the feed\'s asking row at once', async () => {
    const row = `(typeof feedRows === 'function' ? feedRows('threads') : []).find((r) => r.key === 'thread:${T}')`;
    await soon(`${row}?.asking === true`, 'the thread\'s row, asking');
    // the threads read held as it is now: the ask stays open there until the test ends
    await p.ev('fetch(\'/api/threads\').then((r) => r.json()).then((j) => { window.__patchThreads = j; window.__frozen = true; })');
    await soon('window.__frozen === true', 'the threads read held');
    const qcard = `document.querySelector('[data-qcard="${QT}"]')`;
    if (!(await p.ev(`!!${qcard}`))) {
      await soon(`!!document.querySelector('#tl-list [data-feed="thread:${T}"]')`, 'the thread\'s feed row');
      await p.ev(`document.querySelector('#tl-list [data-feed="thread:${T}"]').click(); void 0`);
    }
    await soon(`!!${qcard}`, 'the ask\'s card');
    await p.ev(`(() => { const c = ${qcard}; c.querySelector('input[data-pick][value="Receipt"]').click(); window.__posts = []; c.querySelector('[data-answer]').click(); })()`);
    await soon("(window.__posts ?? []).some((x) => x.url === '/api/answer')", 'the answer posted');
    await soon(`${row} && ${row}.asking === false`, 'the row no longer asking');
    const still = await p.ev(`fetch('/api/threads').then((r) => r.json()).then((j) => (j.threads ?? []).find((x) => x.id === '${T}')?.questions?.find((q) => q.id === '${QT}')?.status)`);
    assert.equal(still, 'open', 'while the threads read still says the ask is open');
  });
});
