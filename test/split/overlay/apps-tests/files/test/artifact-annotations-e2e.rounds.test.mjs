// kit-939: the artifact-annotations design's §End to end, its round story (one thread per hand-over), against the real kit
// in headless Chrome, on kit-146's stack (fixtures/artifact-annotations-e2e/stack.mjs): the FAQ page on the older draft
// (x-01-old), whose notes are made by the owner's CLI, as a press of the panel's would. Its own file, beside the e2e, so
// each stays well under the 300 s watchdog (ruling d-20261210-180525372-supervisor). One top-level test, a subtest per
// step, each reading what the last left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { buildStack, ok, logLines, FAQ, OLD } from './fixtures/artifact-annotations-e2e/stack.mjs';

const WIN = { width: 1100, height: 800 };

test('artifact annotations, end to end: one thread per hand-over (kit-939)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const H = await harness(t, 'ann-e2e-rounds');
  const { F, visit } = H;
  // every CLI child through stack.mjs's cli(), as the e2e's
  for (const name of ['sup', 'owner', 'ok', 'fails', 'approval', 'checkWith']) F[name] = () => assert.fail(`F.${name}: every CLI child goes through cli() (stack.mjs)`);
  const step = (name, fn, opts = {}) => t.test(name, { timeout: 120000, ...opts }, async (s) => {
    const at = Date.now();
    try { await fn(s); } finally { t.diagnostic(`${name}: ${Date.now() - at} ms`); }
  });
  buildStack(F);

  // the ask before a close (kit-937), and a real press under kit-145's press guard, as the e2e's
  const ASK = "(() => { const d = document.getElementById('av-ask'); return !!d && !d.hidden && d.getBoundingClientRect().height > 0; })()";
  const centre = (V, id) => V.p.ev(`(() => { const r = document.getElementById(${J(id)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const pressGuarded = async (V, id) => {
    await V.soon(`avStep.ready(document.getElementById(${J(id)})) !== null`, `setup: #${id} settled under the press guard`);
    const at = await centre(V, id);
    await V.press(at.x, at.y, id);
  };

  const OLD_HEAD = `#artifact/wt/${OLD}/${FAQ}`;
  const R = {};
  const noteOn = (key, where) => { R[key] = ok(F, 'owner', ['thread', 'new', `${key} on the older faq`, '--subject', J({ kind: 'artifact', slug: FAQ, at: OLD, path: 'index.html', ...where })]).split('\n')[0].trim(); return R[key]; };
  const viewOf = (key) => JSON.parse(ok(F, 'owner', ['thread', 'show', R[key], '--json']));
  const openOld = async (V) => {
    await V.p.ev(`location.hash = ${J(OLD_HEAD)}; void 0`);
    await V.soon(`${VIEWER_UP} && TS.kind === 'artifact' && TS.slug === ${J(FAQ)} && TS.at === ${J(OLD)} && TS.ready`, 'setup: the viewer up on the older faq, its lens ready');
  };
  const labels = (V, keys) => V.p.ev(`${J(keys.map((k) => R[k]))}.map((id) => document.querySelector('#av-pins [data-tl-pin="' + id + '"]')?.textContent ?? null)`);
  const labelsAre = async (V, keys, want, what) => {
    await V.settle(`${J(keys.map((k) => R[k]))}.map((id) => document.querySelector('#av-pins [data-tl-pin="' + id + '"]')?.textContent ?? null).join() === ${J(want.join())}`, 6000);
    assert.deepEqual(await labels(V, keys), want, what);
  };
  // the rows of the older faq's rounds in the Threads list: [the round, its title, its words]
  const oldRows = (V) => V.p.ev(`[...document.querySelectorAll('#tl-list [data-nr-row]')].filter((b) => ${J(OLD)} && (b.dataset.nrRow === 'open:${FAQ}:${OLD}' || Object.values(${J(R)}).includes(b.dataset.tlOpen) || TL.threads.some((t) => t.id === b.dataset.tlOpen && t.subject?.slug === ${J(FAQ)} && t.subject?.at === ${J(OLD)}))).map((b) => [b.dataset.nrRow, b.querySelector('.th-w').textContent, b.querySelector('.nr-words').textContent])`);
  const handovers = () => logLines(F).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((m) => m && m.type === 'message' && m.kind === 'info' && m.to === OLD && String(m.text).includes(`artifact notes ${FAQ} --at ${OLD}`));
  let round1 = null;

  await step('step 9 (a): three notes show as one row and pins 1-3', async () => {
    // points of their own: a subject's key leaves out its version (L1 and L2 hold the faq's two anchors)
    noteOn('R1', { point: { x: 300, y: 80 } });
    noteOn('R2', { point: { x: 300, y: 140 } });
    noteOn('R3', { point: { x: 300, y: 200 } });
    const V = await visit('#library?th=threads', WIN);
    // kit-1469, the apps tree: the app's Library reads the drafts after the page's first draw; wait for this one
    assert.ok(await V.settle(`!!DATA?.library?.artifacts?.find((a) => a.slug === ${J(FAQ)} && a.at === ${J(OLD)})`, 20000), 'setup: the Library lists the draft');
    const title = await V.p.ev(`DATA.library.artifacts.find((a) => a.slug === ${J(FAQ)} && a.at === ${J(OLD)}).title`);
    assert.ok(await V.settle(`${J(R.R3)} && !!document.querySelector('#tl-list [data-nr-row="open:${FAQ}:${OLD}"]')`, 6000), 'R9a: the older faq\'s round has its row');
    assert.deepEqual(await oldRows(V), [[`open:${FAQ}:${OLD}`, `${title} · 3 notes`, 'Open · not handed over yet']], 'R9a: one row for the three notes, not handed over yet');
    await openOld(V);
    await labelsAre(V, ['R1', 'R2', 'R3'], ['1', '2', '3'], 'R9a: pins 1-3');
  });

  await step('step 9 (b): closing with them open asks; Hand over and close logs one message whose id is each note\'s round', async () => {
    const V = await visit('#library', WIN);
    await openOld(V);
    await V.soon(`document.getElementById('av-handover').textContent === 'Hand over (3)'`, 'setup: the bar reads Hand over (3)');
    await V.close('x');
    assert.ok(await V.settle(ASK, 3000), 'R9b: closing with three notes open asks first (kit-937)');
    await pressGuarded(V, 'av-ask-hand');
    await V.closedOn('#library', 'R9b: Hand over and close');
    let msgs = [];
    for (let i = 0; i < 200 && !msgs.length; i++) { msgs = handovers(); if (!msgs.length) await new Promise((r) => setTimeout(r, 100)); }
    assert.equal(msgs.length, 1, `R9b: one message to ${OLD}`);
    round1 = msgs[0].id;
    assert.deepEqual(['R1', 'R2', 'R3'].map((k) => [viewOf(k).round, viewOf(k).pin]), [[round1, 1], [round1, 2], [round1, 3]], "R9b: the message's id is each note's round, pins 1-3");
  });

  await step('step 9 (c): two new notes start a second row with pins 1-2 beside muted 1.1-1.3', async () => {
    noteOn('R4', { point: { x: 300, y: 260 } });
    noteOn('R5', { point: { x: 300, y: 320 } });
    const V = await visit('#library?th=threads', WIN);
    // kit-1469, the apps tree: the app's Library reads the drafts after the page's first draw; wait for this one
    assert.ok(await V.settle(`!!DATA?.library?.artifacts?.find((a) => a.slug === ${J(FAQ)} && a.at === ${J(OLD)})`, 20000), 'setup: the Library lists the draft');
    const title = await V.p.ev(`DATA.library.artifacts.find((a) => a.slug === ${J(FAQ)} && a.at === ${J(OLD)}).title`);
    assert.ok(await V.settle(`!!document.querySelector('#tl-list [data-nr-row="m:${round1}"]') && !!document.querySelector('#tl-list [data-nr-row="open:${FAQ}:${OLD}"]')`, 6000), 'R9c: two rows');
    assert.deepEqual((await oldRows(V)).sort(), [[`m:${round1}`, `${title} · 3 notes`, `With ${OLD}`], [`open:${FAQ}:${OLD}`, `${title} · 2 notes`, 'Open · not handed over yet']].sort(), 'R9c: the hand-over\'s row and the new round\'s');
    // the count the Inbox button and the panel take: two threads (one with x-01-old, one the owner's move), not five
    const count = await V.p.ev(`(({ open, you, with: w }) => ({ open, you, with: w }))(tCounts(TL.threads.filter((t) => t.subject?.slug === ${J(FAQ)} && t.subject?.at === ${J(OLD)})))`);
    assert.deepEqual(count, { open: 2, you: 1, with: 1 }, 'R9c: five notes count as two threads');
    await openOld(V);
    await labelsAre(V, ['R4', 'R5', 'R1', 'R2', 'R3'], ['1', '2', '1.1', '1.2', '1.3'], 'R9c: the new pins 1-2, the first round\'s muted 1.1-1.3');
  });

  await step("step 9 (d): a reply on round 1's pin 2 sends it back, still in round 1", async () => {
    const V = await visit('#library?th=threads', WIN);
    await V.soon(`!!document.querySelector('#tl-list [data-nr-row="m:${round1}"]')`, 'setup: round 1\'s row');
    await V.p.click(`#tl-list [data-nr-row="m:${round1}"]`);
    await V.soon(`${VIEWER_UP} && !document.getElementById('nr-card')?.hidden && !!document.querySelector('#nr-card textarea[data-nr-text="${R.R2}"]')`, "R9d: round 1's card, its item 2's reply box");
    await V.p.click(`#nr-card textarea[data-nr-text="${R.R2}"]`);
    await V.p.type('Not yet: the cancel answer');
    await V.p.click(`#nr-card [data-nr-send="${R.R2}"]`);
    let v = null;
    for (let i = 0; i < 100; i++) { v = viewOf('R2'); if (v.turns.some((u) => u.text === 'Not yet: the cancel answer')) break; await new Promise((r) => setTimeout(r, 100)); }
    assert.deepEqual([v.status, v.waiting, v.round, v.pin], ['open', 'owner', round1, 2], 'R9d: R2 is open again, the owner\'s move, in round 1 as pin 2');
  });

  await step('step 9 (e): the next Hand over hands it with the new notes', async () => {
    const V = await visit('#library', WIN);
    await openOld(V);
    await V.soon(`document.getElementById('av-handover').textContent === 'Hand over (3)'`, 'R9e: Hand over (3): the two new notes and R2');
    await pressGuarded(V, 'av-handover');
    let msgs = [];
    for (let i = 0; i < 200 && msgs.length < 2; i++) { msgs = handovers(); if (msgs.length < 2) await new Promise((r) => setTimeout(r, 100)); }
    assert.equal(msgs.length, 2, 'R9e: a second message');
    const round2 = msgs[1].id;
    const list = JSON.parse(ok(F, 'owner', ['artifact', 'notes', FAQ, '--at', OLD, '--json']));
    const of = (k) => list.find((n) => n.id === R[k]);
    assert.deepEqual(['R2', 'R4', 'R5'].map((k) => [of(k)?.state, of(k)?.round, of(k)?.pin]), [[`with ${OLD}`, round1, 2], [`with ${OLD}`, round2, 1], [`with ${OLD}`, round2, 2]], 'R9e: R2 handed again in round 1; R4 and R5 are round 2, pins 1-2');
  });
});
