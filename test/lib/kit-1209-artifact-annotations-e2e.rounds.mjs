// kit-1209: test/artifact-annotations-e2e.rounds.test.mjs's world and shared code, for its files (test/artifact-annotations-e2e.rounds.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import assert from 'node:assert/strict';
import { harness, J, VIEWER_UP } from '../fixtures/artifact-viewer/harness.mjs';
import { buildStack, ok, logLines, FAQ, OLD } from '../fixtures/artifact-annotations-e2e/stack.mjs';

export async function roundsWorld(t) {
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
  return { H, F, visit, step, ASK, centre, pressGuarded, OLD_HEAD, R, noteOn, viewOf, openOld, labels, labelsAre, oldRows, handovers };
}

