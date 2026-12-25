// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (step 5 Hand over, step 6, C5c-C5e, C5f)
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive, chromePath } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { cli, ok, logLines, draftChange, writeNoSandboxChrome, png, near, ringAt, SLUG, PLAN } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { storyWorld, replayNotes, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';
import { cliRead } from './lib/cli-source.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: step 5 Hand over, step 6, C5c-C5e', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { F, visit, step, stack, openDraft, notes, pressGuarded, staysHidden, rgb, frameOf, marked, shots, BOX, FILL } = await WORLD(t);
  await step('step 5: Hand over (4) sends one message to plan-pricing; no reminder after', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    await V.soon(`document.getElementById('av-handover').textContent === 'Hand over (4)'`, 'C5a: the bar reads Hand over (4) on a fresh visit');
    await pressGuarded(V, 'av-handover');
    // before anything on the page: the log, then the planner's own read of the notes
    const NAMES = 'artifact notes pricing --at plan-pricing';
    const mine = () => logLines(F).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((m) => m && m.type === 'message' && m.kind === 'info' && m.to === PLAN && String(m.text).includes(NAMES));
    let msgs = [];
    for (let i = 0; i < 200 && !msgs.length; i++) { msgs = mine(); if (!msgs.length) await new Promise((r) => setTimeout(r, 100)); }
    assert.equal(msgs.length, 1, `C5a: exactly one info message to ${PLAN} naming \`${NAMES}\` is in the log (${msgs.length})`);
    assert.equal(msgs[0].by, 'owner', "C5a: the message is the owner's");
    const list = JSON.parse(ok(F, 'planner', ['artifact', 'notes', SLUG, '--at', PLAN, '--json']));
    assert.deepEqual(list.map((n) => n.id).sort(), Object.values(notes).map((n) => n.id).sort(), 'C5a: the planner lists N1-N4');
    for (const n of list) assert.equal(n.state, `with ${PLAN}`, `C5a: ${n.id} is with ${PLAN}`);
    await V.soon(`document.getElementById('av-with').textContent === 'With ${PLAN}'`, 'step 5: #av-with reads With plan-pricing');
    await V.close('x');
    await V.closedOn('#library', 'step 5 close after Hand over');
    await staysHidden(V, 'C4c: a close after Hand over shows no reminder');
  });

  let head = null;

  await step('step 6: the planner marks N2 (without the sandbox) and N4; the supervisor proposes N1 ready', async () => {
    assert.ok(chromePath, 'setup: a Chrome to wrap');
    head = draftChange(F, stack.WT);
    const wrapper = writeNoSandboxChrome(F.base, chromePath);
    const r2 = cli(F, 'planner', ['artifact', 'addressed', notes.N2.id, '--note', 'The annual price now shows the saving'], { CHROME_PATH: wrapper });
    assert.equal(r2.status, 0, `C1b: the planner's mark on N2 through the no-sandbox wrapper succeeds: ${r2.err || r2.out}`);
    assert.match(r2.out, /Chrome's sandbox didn't start here; took the picture without it \(DEVTEAM_CHROME_NO_SANDBOX=1\)/, 'C1b: N2\'s mark says it took the picture without the sandbox');
    shots.N2 = marked('N2', r2.out);
    shots.N4 = marked('N4', ok(F, 'planner', ['artifact', 'addressed', notes.N4.id, '--note', 'The cancel question is answered first now']));
    shots.N1 = marked('N1', ok(F, 'supervisor', ['thread', 'ready', notes.N1.id, '--outcome', 'The monthly plan stands out in draft 2']));
  }, { timeout: 240000 });

  await step('C5c: each pricing mark has its picture, from plan-pricing at its HEAD, the frame wide, the ring at the box', async () => {
    for (const key of ['N1', 'N2', 'N4']) {
      const s = shots[key];
      assert.ok(s, `C5c ${key}: marked in step 6`);
      assert.ok(fs.existsSync(s.file), `C5c ${key}: the printed picture ${s.file} exists`);
      const buf = cliRead(fs.readFileSync, fs, s.file);
      assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), s.shot.sum?.light, `C5c ${key}: the picture's SHA-256 is shot.sum.light`);
      assert.equal(s.shot.src, PLAN, `C5c ${key}: shot.src`);
      assert.equal(s.shot.sha, head, `C5c ${key}: shot.sha is the worktree's HEAD`);
      const fw = frameOf(key).w;
      assert.equal(s.shot.w, fw, `C5c ${key}: shot.w is the note's frame.w`);
      assert.notEqual(s.shot.w, 1400, `C5c ${key}: shot.w isn't the 1400 default`);
      const p = png(buf);
      t.diagnostic(`${key} picture ${p.w}x${p.h} anchor ${s.shot.anchor}`);
      assert.ok(ringAt(p, BOX[key]), `C5c ${key}: the ring is drawn round ${J(BOX[key])} in the ${p.w}x${p.h} picture`);
      // 20px in from the box's bottom right corner: the fill, clear of the element's text at its top left
      if (FILL[key]) { const { x, y, w, h } = BOX[key], px = p.px(x + w - 20, y + h - 20); assert.ok(near(px, rgb(FILL[key])), `C5c ${key}: 20px inside the ring is the element's own ${FILL[key]}, not ${J(px)}`); }
    }
  });

  await step("C5d: N2 pictured on its view, N4's anchor gone", async () => {
    assert.ok(shots.N2 && shots.N4, 'C5d: N2 and N4 were marked in step 6');
    assert.notEqual(shots.N2.shot.anchor, 'hidden', 'C5d N2: shot.anchor is not hidden (pictured on #tab2)');
    const p = png(cliRead(fs.readFileSync, fs, shots.N2.file)), { x, y, w, h } = BOX.N2, px = p.px(x + w - 20, y + h - 20);
    assert.ok(near(px, rgb('#1a7f37')), `C5d N2: the ring encloses #annual-price's #1a7f37, not ${J(px)}`);
    assert.equal(shots.N4.shot.anchor, 'gone', "C5d N4: shot.anchor is 'gone' (#faq-cancel removed in draft 2)");
  });

  await step('C5e: no Chrome, no mark: N3 is refused and nothing is written for it', async () => {
    const id = notes.N3.id;
    const mine = () => logLines(F).filter((l) => l.includes(id));
    const before = mine();
    const r = cli(F, 'planner', ['artifact', 'addressed', id, '--note', 'The empty half shows the annual terms now'], { CHROME_PATH: '/nonexistent' });
    assert.equal(r.status, 1, `C5e: the mark on N3 with CHROME_PATH=/nonexistent exits 1: ${r.err || r.out}`);
    assert.match(r.err, /Chrome/, 'C5e: stderr names Chrome');
    assert.deepEqual(mine(), before, 'C5e: the log lines naming N3 are the same before and after');
    for (const root of [F.old, stack.WT]) assert.equal(fs.existsSync(path.join(root, 'docs/devteam/run/shots', id)), false, `C5e: no run/shots/${id}/ under ${root}`);
  });

});

test('artifact annotations, end to end: C5f', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { F, visit, ran, step, notes, noteStates } = await WORLD(t);
  await step("C5f: the supervisor withdraws N4's mark; the planner is told and marks it again", async () => {
    const id = notes.N4.id;
    const reason = 'the picture shows no cancel answer at all';
    ok(F, 'supervisor', ['thread', 'unready', id, '--reason', reason]);
    const told = logLines(F).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((m) => m && m.type === 'message' && m.kind === 'info' && m.to === PLAN && String(m.text).includes(id) && String(m.text).includes(reason));
    assert.equal(told.length, 1, `C5f: one info to ${PLAN} naming N4 and the reason (${told.length})`);
    assert.ok(told[0].text.includes(`artifact notes ${SLUG}`), `C5f: the info names \`artifact notes ${SLUG}\`: ${told[0].text}`);
    assert.equal(noteStates()[id], `with ${PLAN}`, `C5f: N4 is with ${PLAN} in artifact notes`);
    // N4 in its hand-over's row (kit-939: one row per round), and on that round's card With plan-pricing
    const round = JSON.parse(ok(F, 'owner', ['thread', 'show', id, '--json'])).round;
    const V = await visit('#library?th=open', WIN);
    const row = `#tl-list [data-nr-row="m:${round}"]`;
    assert.ok(await V.settle(`!!document.querySelector(${J(row)})`, 5000), `C5f: N4's hand-over has its row (${round})`);
    // probe: aimed once, as click() did before kit-1666
    await V.p.ev(`window.__pd = []; addEventListener('pointerdown', (e) => { const r = document.querySelector(${J(row)})?.getBoundingClientRect(); window.__pd.push([Math.round(e.clientX), Math.round(e.clientY), e.target.tagName + '.' + e.target.className, r && Math.round(r.left)]); }, true); void 0`);
    const xy = await V.p.at(row);
    await V.p.clickAt(xy.x, xy.y);
    console.log(`# probe: aimed ${J(xy)}; pointerdown [x, y, landed on, row's left then]: ${J(await V.p.ev('window.__pd'))}`);
    const where = `document.querySelector('#nr-card [data-nr-item="${id}"] .nr-st')?.textContent ?? null`;
    const ends = await V.settle(`${where} === 'With ${PLAN}'`, 8000);
    assert.ok(ends, `C5f: N4 on its round's card reads "With ${PLAN}": ${J(await V.p.ev(where))}`);
    ok(F, 'planner', ['artifact', 'addressed', id, '--note', 'The cancel question is answered at the top now']);
    assert.equal(noteStates()[id], 'to check', 'C5f: N4 is to check once the planner marks it again');
  });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 2, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
