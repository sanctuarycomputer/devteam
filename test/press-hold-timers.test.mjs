// kit-1393, kit-1397: a press in the thread layer (TL.pressed) or the feed (FEED.pressed) holds redraws until a 0 ms timer
// queued by its release. On a busy page the next press can begin first: the late timer must leave that press's hold alone.
// Each listener pair is run as its file has it, in the dashboard, the hub and their ports, with the timers run by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cliRead } from './lib/cli-source.mjs';

const PAGE = 'docs/devteam/dashboard/index.html', HUB = 'docs/devteam/dashboard/hub.html';
const here = (file) => fs.existsSync(new URL(`../${file}`, import.meta.url));

// The pointerdown line to the release line, with the block and the `let` just round them; the port's types dropped.
function source(file, name) {
  const lines = cliRead(fs.readFileSync, fs, new URL(`../${file}`, import.meta.url), 'utf8').split('\n');
  const one = (start, has) => {
    const at = lines.flatMap((l, i) => (l.trim().startsWith(start) && l.includes(has) ? [i] : []));
    assert.equal(at.length, 1, `setup: ${file} has one line with ${start} and ${has}`);
    return at[0];
  };
  let from = one("window.addEventListener('pointerdown'", `${name}.pressed = `);
  let to = one("for (const up of ['pointerup', 'pointercancel'])", `${name}.pressed = null`);
  while (/^\s*(?:\{|let .*)$/.test(lines[from - 1])) from--;
  if (lines[from].trim() === '{') while (lines[to].trim() !== '}') to++;
  return lines.slice(from, to + 1).join('\n').replaceAll('(e: Loose)', '(e)').replaceAll(')!', ')');
}

function run(file, name) {
  const on = {}, timers = [], draws = [], state = { pressed: null };
  const env = {
    window: { addEventListener: (type, f) => { on[type] = f; } },
    setTimeout: (f) => { timers.push(f); },
    TL: state, threadsPanelState: { TL: state }, FEED: state,
    tlOwn: (el) => el.inside, $: () => ({ hidden: false }),
  };
  for (const f of ['thDraw', 'tlPins', 'feedDraw', 'tlDock', 'tlPlaceCard']) env[f] = () => { draws.push(f); };
  new Function(...Object.keys(env), source(file, name))(...Object.values(env));
  return { state, down: (el) => on.pointerdown({ target: el }), release: (up) => on[up](), timer: () => timers.shift()(), draws };
}
const el = (inside = true) => ({ inside, closest: () => (inside ? {} : null) });

// each listener pair, and what its release draws
const THREAD = ['thDraw', 'tlPins'], ROWS = ['feedDraw'], DOCK = ['tlDock', 'tlPins', 'tlPlaceCard'];
const LISTENERS = [
  ['TL', PAGE, THREAD], ['TL', 'apps/dashboard/src/views/thread/boot.ts', THREAD],
  ['FEED', PAGE, ROWS], ['FEED', 'apps/dashboard/src/views/threads-panel/feed.ts', ROWS],
  ['TL', HUB, DOCK], ['TL', 'apps/hub/src/views/hub-threads/boot.ts', DOCK],
].map(([name, file, drawn]) => [name, file, drawn, here(file) ? false : 'not here (the cutover tree deletes the old pages): checked in the checkout']);
for (const [name, file, drawn, skip] of LISTENERS) {
  for (const up of ['pointerup', 'pointercancel']) for (const same of [false, true]) {
    test(`${name}.pressed, ${up}, the next press on ${same ? 'the same' : 'another'} element: ${file}`, { skip }, () => {
      const h = run(file, name), a = el(), b = same ? a : el();
      h.down(a); h.release(up);
      h.down(b); h.timer();
      assert.equal(h.state.pressed, b, "a late release timer ended the next press's hold");
      assert.deepEqual(h.draws, [], 'nothing is drawn under the next press');
      h.release(up); h.timer();
      assert.equal(h.state.pressed, null, "the next press's own timer ends its hold");
      assert.deepEqual(h.draws, drawn, 'and draws what was held');
    });
  }
}
for (const [name, file, , skip] of LISTENERS) for (const up of ['pointerup', 'pointercancel']) {
  test(`${name}.pressed, ${up}, a press outside: ${file}`, { skip }, () => {
    const h = run(file, name);
    h.down(el(false)); h.release(up); h.timer();
    assert.deepEqual(h.draws, [], 'a press outside held nothing, so its release draws nothing');
  });
}
