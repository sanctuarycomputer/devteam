// kit-1671: the turn shown (tShown) on the app's Reopen, Not yet, Undo, and Send on a resolved thread. What an owner's press means is judged against
// the newest turn their view showed, so each press names it. The code came with kit-1758 (#1429); these are its tests.
//   the same press  each case runs on index.html's own click listener, tlAct and tShown, and on the app's (bootThread,
//                   tlAct and tShown, cut from their files by name with the types taken off): both send the same request.
//                   Send runs each side's tlSend and tAnswering too, the app's wired as thread/wire.ts wires it.
//                   The cutover tree has no index.html, and runs the app's side alone.
//   one tShown      the app makes it once, and the card, its presses and the Send import that one.
// What the server does with a turn shown that is no longer the newest is planner-asks-owner.review-15.test.mjs's.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NO_TYPES = process.features?.typescript ? false : 'this Node strips no TypeScript types (22.18+, 23.6+)';
const test = (name, fn) => nodeTest(name, { skip: NO_TYPES }, fn);
const VIEWS = 'apps/dashboard/src/views/', INDEX = 'docs/devteam/dashboard/index.html';
const read = (f) => cliRead(fs.readFileSync, fs, path.join(ROOT, f), 'utf8');
const PAGE = fs.existsSync(path.join(ROOT, INDEX)) ? read(INDEX) : null;

// from the line that starts with `from` to the first `to` after it
function slice(src, what, from, to) {
  const i = src.indexOf(`\n${from}`);
  assert.ok(i >= 0, `${what} holds ${from}`);
  const j = src.indexOf(to, i + 1);
  assert.ok(j >= 0, `${what}: the end of ${from}`);
  return src.slice(i, j + to.length);
}
const appCut = (file, from, to) => module.stripTypeScriptTypes(slice(read(`${VIEWS}${file}`), file, from, to).replace(/^\nexport /, '\n'));
const imports = (file) => [...read(`${VIEWS}${file}`).matchAll(/^import \{([^}]*)\} from/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean));
const SIDES = {
  page: () => {
    const at = PAGE.lastIndexOf("\ndocument.addEventListener('click'", PAGE.indexOf("closest('[data-tl-reopen]')"));
    assert.ok(at >= 0, "index.html holds the thread card's click listener");
    return slice(PAGE, 'index.html', 'const tShown = ', '\n') + slice(PAGE, 'index.html', 'const tAnswering = ', '\n') + slice(PAGE, 'index.html', 'function tlAct(', '\n}\n') + slice(PAGE, 'index.html', 'function tlSend(', '\n}\n') + PAGE.slice(at, PAGE.indexOf('\n});\n', at) + 5);
  },
  // thread-send.ts whole, in a scope of its own: its bindings have the names of what wire.ts gives them
  app: () => `const { wireThreadSend, tlSend } = (() => { ${module.stripTypeScriptTypes(read('apps/dashboard/src/lib/thread-send.ts')).replace(/^export /gm, '')}\nreturn { wireThreadSend, tlSend }; })();
${appCut('viewer/notes/index.ts', 'export const tShown = ', '\n')}${appCut('thread-parts/answer-chip.ts', 'export const tAnswering = ', '\n')}${appCut('thread/wire.ts', 'wireThreadSend({', '\n});\n')}${appCut('thread/thread.ts', 'export function tlAct(', '\n}\n')}${appCut('thread/boot.ts', 'export function bootThread(', '\n}\n')}\nbootThread();`,
};

const LIMITS = { T_TURN_MAX: 4000, T_ENCODED_MAX: 4000, T_TITLE_MAX: 80 };
// another thread, first in every list, with a turn of its own: a press that takes the wrong thread names it
const OTHER = { id: 't-0', status: 'resolved', outcome: 'Done', turns: [{ id: 'u-9', by: 'supervisor', text: 'nine' }] };
// What one side sends for a press on the open card's `attr`; with `then`, what Undo sends on the toast that press gives,
// `then` having changed the threads in between, as a read of them does. press() takes every request. The composer holds
// "Yes" under a chip for q-1.
function sends(side, thread, attr, then = null) {
  const clicks = [], sent = [], toasts = [], nothing = () => {};
  const TL = { threads: [OTHER, thread], pend: [], open: thread.id, drawnAt: {}, resolving: false }, TH = { th: 'open', t: thread.id };
  const el = { addEventListener: nothing, textContent: '', value: 'Yes', dataset: { key: thread.id } };
  const c = {
    ...Object.fromEntries(imports('thread/boot.ts').filter((n) => !['tShown', 'tlAct', 'tlSend'].includes(n)).map((n) => [n, nothing])),
    TL, TH, threadsPanelState: { TL }, threadState: { TH, ASK: {} }, viewerState: { TS: {} }, threadsCoreState: LIMITS, ...LIMITS, console,
    document: { addEventListener: (type, f) => { if (type === 'click') clicks.push(f); }, querySelectorAll: () => [] },
    addEventListener: nothing, location: { hash: '#overview' }, $: () => el, tlEl: () => el,
    press: (_key, o) => { sent.push(o.build()); if (then) { o.apply(); o.onOk(); } return Promise.resolve(true); },
    toast: (words, o) => toasts.push({ words, undo: o?.undo?.run }),
    tlInPanel: () => true, tHad: () => 0, tPendingTurn: (text) => ({ text }), tlRelay: nothing, tlDraw: nothing, tlRefresh: nothing, thGo: nothing,
    tlChip: () => ({ id: 'q-1', hash: 'h1' }), sendable: () => ({ files: [] }), tBytes: (s) => s.length, tClientId: () => 'c-1',
  };
  c.window = c;
  vm.runInContext(SIDES[side](), vm.createContext(c));
  const button = { closest: () => null, dataset: {} };
  for (const f of clicks) f({ target: { closest: (s) => (s === `[${attr}]` ? button : null) }, preventDefault: nothing });
  if (then) {
    assert.deepEqual(toasts.map((x) => x.words), ['Thread resolved'], `${side}: the toast with Undo`);
    then(TL);
    sent.length = 0;
    toasts[0].undo();
  }
  return JSON.parse(JSON.stringify(sent));
}

const OLD = { id: 'u-1', by: 'owner', text: 'one' }, SEEN = { id: 'u-2', by: 'supervisor', text: 'two' }, NEWER = { id: 'u-3', by: 'supervisor', text: 'three' };
const MINE = { id: 'pend-1', by: 'owner', text: 'on its way', pending: true };
const done = (...turns) => ({ id: 't-1', status: 'resolved', outcome: 'Done', turns });
const ready = (...turns) => ({ id: 't-1', status: 'open', ready: { at: '2026-01-01T00:00:00Z', outcome: 'Done' }, turns });
const reopen = (shown) => [{ action: 'thread-reopen', body: { id: 't-1', ...(shown ? { shown } : {}) } }];
const reopenWith = (shown) => [{ action: 'thread-reopen', body: { id: 't-1', text: 'Yes', shown, answering: 'q-1:h1', client: 'c-1' } }];
const SEND = 'data-tl-send', REOPEN = 'data-tl-reopen', NOT_YET = 'data-tl-notyet', ACCEPT = 'data-tl-accept';
for (const [what, press, want] of [
  ['Reopen', [done(OLD, SEEN), REOPEN], reopen('u-2')],
  ['Reopen after a newer turn arrived', [done(OLD, SEEN, NEWER), REOPEN], reopen('u-3')],
  ["Reopen with the owner's own words still on their way", [done(OLD, SEEN, MINE), REOPEN], reopen('u-2')],
  ['Reopen with no turn from the server', [done(), REOPEN], reopen(null)],
  ['Send on a resolved thread', [done(OLD, SEEN), SEND], reopenWith('u-2')],
  ['Send on a resolved thread after a newer turn arrived', [done(OLD, SEEN, NEWER), SEND], reopenWith('u-3')],
  ['Not yet', [ready(OLD, SEEN), NOT_YET], [{ action: 'thread-say', body: { id: 't-1', text: 'Not yet', shown: 'u-2' } }]],
  ['Undo', [ready(OLD, SEEN), ACCEPT, () => {}], reopen('u-2')],
  ['Undo after a newer turn arrived', [ready(OLD, SEEN), ACCEPT, (TL) => { TL.threads = [OTHER, done(OLD, SEEN, NEWER)]; }], reopen('u-3')],
  ['Undo with the thread gone from the list', [ready(OLD, SEEN), ACCEPT, (TL) => { TL.threads = [OTHER]; }], []],
]) test(`the same press: ${what}`, () => {
  if (PAGE) assert.deepEqual(sends('page', ...press), want, 'the page');
  assert.deepEqual(sends('app', ...press), want, 'the app');
});

test('one tShown: the app makes it once, and the card, its presses and the Send import that one', () => {
  const src = 'apps/dashboard/src/';
  const made = fs.readdirSync(path.join(ROOT, src), { recursive: true }).filter((f) => /\.tsx?$/.test(f) && /\b(?:const|function) tShown\b/.test(read(`${src}${f}`)));
  assert.deepEqual(made, ['views/viewer/notes/index.ts']);
  for (const f of ['boot', 'thread', 'wire']) assert.match(read(`${VIEWS}thread/${f}.ts`), /^import \{[^}]*\btShown\b[^}]*\} from '\.\.\/viewer\/notes';$/m, `views/thread/${f}.ts`);
});
