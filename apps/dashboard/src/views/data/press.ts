// kit-989: data's presses (index.html:8159-8286): an action shown at once, sent, and undone if the server refuses it.
import { PLAIN_REFUSAL, TERSE_REFUSAL } from '../../lib/data-press';
import { markAnswered, putAttach, takeAttach } from '../attachments';
import { ANSWERED_HERE } from '../attachments/answers';
import { flash, unflash } from '../../shared/flash/flash';
import { attachmentsState } from '../attachments/state';
import { peeksState } from '../peeks/state';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { wordsState } from '../words/state';
import { STALE, drawOrHold, load, sending } from './boot';
import { dataState } from './state';
import { flushFailures, reportFailure } from './failures';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A5). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


export const OVERLAYS = new Map();

export let SAVING = 0;

export function overlaid(raw: Loose) {
  let d = raw;
  for (const [k, o] of [...OVERLAYS]) {
    // confirmed and either agreed with, or the data (fresh, not a stale copy) is the record by now
    if (o.confirmedAt && (o.agrees?.(raw) || (!STALE && Date.now() - o.confirmedAt > 120000))) { OVERLAYS.delete(k); continue; }
    try { d = o.data(d); } catch (e) { console.error(e); }
  }
  return d;
}

export const redrawNow = () => { if (dataState.RAW) drawOrHold(dataState.HELD ?? dataState.RAW, true); };

// press's toast is window.toast, looked up at each call as index.html's one script calls its global toast, so a
// test's wrap of window.toast sees the call (kit-1103's rule; test/flash-not-saved.test.mjs replaces toast)
const toast = (...a: Loose[]) => (window as Loose).toast(...a);

// A refusal with an errId is one error flash (flash@1), "Not saved: <reason>", keyed by what was pressed
// (press:<key>, shared by every copy of a card), at the surface its control is on (its e-<errId> anchor in
// a peek, in Threads, or on the page), with Open: the caller's open, else the anchor's control scrolled to
// and focused. That control's next success clears it, and every success toasts saved ("Saved"; false: none).
// report: what a failure report says when build() threw before anything was sent ({ action, id, client, cause, said }).
// flashKey: the flash's own key, when one press key covers presses whose refusals must each stay shown (kit-1614).
// landed: whether a read has already shown what this press wrote (a thread's Send, by its own id): a failure after
// that (the connection cut while the server's answer was on its way) is its success, never "Not saved".
// (index.html:11298, kit-732; report, kit-1706; landed, #1353)
export function press(key: Loose, { build, apply, overlay, undo, restore, errId, onOk, onError, plain, saved = 'Saved', open, report, flashKey = `press:${key}`, landed }: Loose) {
  SAVING++;
  const ov = overlay ? { ...overlay, confirmedAt: 0 } : null;
  if (ov) OVERLAYS.set(key, ov);
  try { apply?.(); } catch (e) { console.error(e); }
  const prev = dataState.PRESSES.get(key) ?? Promise.resolve();
  const run = prev.then(async () => {
    let out: Loose = null;
    let error: Loose = null;
    let sent: Loose = null;
    let status: Loose = null;
    try {
      const { action, body } = build();
      sent = { action, body };
      const r = await sending(() => fetch(`/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
      status = r.status;
      try { out = await r.json(); } catch { out = null; }
      if (!r.ok || !out) error = TERSE_REFUSAL.test(out?.error ?? '') ? plain || PLAIN_REFUSAL : [out?.error || `the server answered ${r.status}`, out?.out].filter(Boolean).join(' · ');
    } catch (e) { error = `could not send: ${(e as Loose).message || e}`; }
    if (error && landed?.()) { error = null; out = null; }
    if (error) {
      // the operator sees it too (reportFailure): a server's refusal by its status, anything else from the page's short list
      try {
        const rp = (() => { try { return report?.() ?? {}; } catch { return {}; } })();
        const b = sent?.body ?? {};
        reportFailure({ action: sent?.action ?? rp.action ?? String(key).split(':')[0], said: sent ? 'net' : rp.said ?? 'page', cause: sent ? undefined : rp.cause, status: status ?? undefined, id: typeof b.id === 'string' ? b.id : rp.id, client: typeof b.client === 'string' ? b.client : rp.client, files: Array.isArray(b.files) ? b.files.length : undefined });
      } catch {}
      // what the server did before it refused (a partly posted set of secrets) shows on the next read
      load({ force: true });
      if (ov && OVERLAYS.get(key) === ov) OVERLAYS.delete(key);
      try { undo?.(); } catch (e) { console.error(e); }
      // a caller that keeps the refusal itself (a question card's, drawn on every redraw) says so here
      try { onError?.(error); } catch (e) { console.error(e); }
      redrawNow();
      try { restore?.(); } catch (e) { console.error(e); }
      if (errId) {
        // the anchor as drawn now (looked up again when Open is pressed: a redraw replaces it)
        const anchor = () => document.getElementById(`e-${errId}`);
        const a = anchor();
        const at = a?.closest('#drawer') ? 'peek' : a?.closest('#threads') ? 'threads' : 'page';
        const goTo = () => {
          const el = anchor();
          if (!el) return;
          const box = el.closest('.oa-rec, [data-qcard], .holdbar, .row-inline, .rowline, .lib-card, .card') || el.parentElement;
          const ok = (c: Loose) => !c.disabled && !c.hidden && c.getClientRects().length > 0;
          const pick = (sel: Loose): Loose => [...(box?.querySelectorAll(sel) ?? [])].find(ok);
          const c = pick('textarea') || pick('input:not([type=hidden]), select') || pick('button');
          if (!c) return;
          c.scrollIntoView({ block: 'center' });
          c.focus({ preventScroll: true });
        };
        unflash(flashKey);
        flash({ key: flashKey, tone: 'error', clears: 'sticky', text: `Not saved: ${error}`, at, action: { label: 'Open', run: open || goTo } });
      }
      return false;
    }
    if (ov) ov.confirmedAt = Date.now();
    flushFailures();
    try { onOk?.(out); } catch (e) { console.error(e); }
    unflash(flashKey);
    if (saved !== false) toast(saved || 'Saved');
    load({ force: true });
    return true;
  }).finally(() => { SAVING--; if (dataState.PRESSES.get(key) === run) dataState.PRESSES.delete(key); });
  dataState.PRESSES.set(key, run);
  return run;
}

// What the owner had in a question card (the note, the pick, the trust and rule boxes), to put back
// if the server refuses the answer.
export function cardFields(id: Loose, card: Loose) {
  return { note: card?.querySelector('textarea[data-q]')?.value ?? shell.drafts[id], pick: wordsState.picks[id], boxes: [...document.querySelectorAll(`[data-qcard="${CSS.escape(id)}"]`)].map((c: Loose) => ({ at: c.id, auto: c.querySelector('input[data-auto]:checked')?.value ?? null, rule: !!c.querySelector('input[data-rulebox]')?.checked })) };
}

export function putBackCard(id: Loose, f: Loose) {
  attachmentsState.ANSWERED.delete(id);
  ANSWERED_HERE.delete(id);
  if (f.note !== undefined) shell.drafts[id] = f.note;
  if (f.pick !== undefined) wordsState.picks[id] = f.pick;
}

export function putBackBoxes(id: Loose, f: Loose) {
  // each copy gets back its own: the Inbox's, a thread's and a peek's boxes are separate answers
  for (const b of f.boxes) {
    const card = document.getElementById(b.at);
    if (!card) continue;
    if (b.auto !== null) { const r = [...card.querySelectorAll('input[data-auto]')].find((x: Loose) => x.value === b.auto); if (r) (r as Loose).checked = true; }
    const rb = card.querySelector('input[data-rulebox]');
    if (rb) (rb as Loose).checked = b.rule;
  }
}

// An answer, at once: the Inbox's card leaves (a thread's or a peek's copy says so, markAnswered), the server is told,
// and its yes is the toast (saved: "Answered: <text>" unless the caller gives its words; index.html's since kit-734). The answer names the question as
// this page showed it; one changed since is refused, and the card comes back (REFUSED keeps it), the
// refusal being press's flash. stays: false (a review's) doesn't keep the card: its refusal is the flash too.
// files: the box's files that go with it (kit-171), out of the box while it is on its way, back with the words
// if it is refused.
export function answerPress(id: Loose, card: Loose, errId: Loose, text: Loose, build: Loose, { stays = true, plain, files, saved = `Answered: ${text}` }: Loose = {}) {
  const f = cardFields(id, card);
  let taken: Loose = null;
  return press(`q:${id}`, {
    build,
    // a peek's copy changed here is no longer what the drawer last drew: its next draw writes it whole, so a
    // refusal puts the card back even when the card's HTML is the same as before the press
    apply: () => { attachmentsState.REFUSED.delete(id); if (files?.length) taken = takeAttach(`q:${id}`); if ($('drawer-body')?.querySelector(`[data-qcard="${CSS.escape(id)}"]`)) (peeksState as Loose).LAST_HTML = null; markAnswered(id, text); },
    undo: () => { putBackCard(id, f); putAttach(`q:${id}`, taken); taken = null; },
    restore: () => putBackBoxes(id, f),
    onOk: () => { taken = null; attachmentsState.REFUSED.delete(id); delete shell.drafts[id]; delete wordsState.picks[id]; [...wordsState.SECRET_DRAFTS.keys()].filter((k: Loose) => k.startsWith(`${id}:`)).forEach((k: Loose) => wordsState.SECRET_DRAFTS.delete(k)); },
    ...(stays ? { onError: (e: Loose) => attachmentsState.REFUSED.set(id, { reason: e, n: ++attachmentsState.REFUSALS }) } : {}),
    errId,
    plain,
    saved,
  });
}
// index.html's top-level `let SAVING` (index.html:8235), read by test/dashboard-pages.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'SAVING', { get: () => SAVING, set: (v: any) => { SAVING = v; }, configurable: false });
