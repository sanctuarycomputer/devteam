// page-parts@1 (kit-1759), thread-parts@1 (kit-1758): a planner's question on its card, and the Answering chip over the
// reply box with what an owner's turn sent with it answered, filled by kit-1762 from index.html's lines as they are
// (#830, planner-asks-1's fix 16 to round 28): talkPlanner, tNaming to tAnswering, plannerAsked, plannerOfQ,
// tlAnswersHtml, tlChipDraw and the page's four listeners on the chip (bootAnswerChip). The adaptations: the page's TL is
// threadsPanelState.TL, its DATA shell.DATA, its T_TITLE_MAX threadsCoreState.T_TITLE_MAX; each import is read inside a
// function, never at load (test/lib/load-part.mjs). UNFILLED and THREAD_UNFILLED stay, empty: the seam tests read them.
// `Loose` is `any`: index.html's values have no declared types.
import { press } from '../data';
import { esc } from '../shell';
import { shell } from '../shell/state';
import { tLine } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { tlEl, tlRefresh } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { qlink } from '../words';

type Loose = any;

export const UNFILLED: readonly string[] = [];
export const THREAD_UNFILLED: readonly string[] = [];

// planner-asks-1: Talk to the planner, a thread bound to its session (planner:<feature>), whose turns are typed into
// its pane while it is at work. On its plan's page, and on the card of a question that planner asked
// (never the supervisor's own, whose answer the planner can't take).
// fix 16: on a question's card the button carries that question, which the thread's compose box then shows as
// the answering chip (tlChip)
export const talkPlanner = (pl?: Loose, qid: Loose = null) => (pl ? `<button type="button" class="ghost" data-thread-on="${esc(`planner:${pl.feature}`)}"${qid ? ` data-answering="${esc(qid)}"` : ''} data-title="${esc(tLine(`Planning ${pl.title || pl.feature}`, threadsCoreState.T_TITLE_MAX))}">Talk to the planner</button>` : '');
// fix 16 to fix 19 (the operator's design calls after finals I to N): the question the owner's next words in a
// thread about a planner's work answer, shown on the compose box as a chip they can dismiss, and sent with the words
// (answering: <id>:<128-bit hash of its words as shown>); with no chip, or one dismissed, the words answer nothing. Only:
// - the question whose card's Talk to the planner was pressed, for the next send only, and dropped once the thread has
//   a newer naming turn than when it was pressed, so the server's newest naming wins (final I F1, final J J3);
// - else the server's (answeringChip): the newest open question named in the thread. It stays until that question is
//   answered or closed (final L F1): the supervisor decides which of the turns sent with it answers it. Every other
//   open question named in the thread is offered beside it (choices; chipPick), newest first, so answering one leaves
//   the others offered (fix 19, final N F2). Never the card's own or the planner's only open question by itself
//   (final J J2).
// A dismissal is of the question shown, kept for the naming it was made on (chipOff, <thread>|<q>|<naming>): a newer
// naming of the same question brings the chip back (final L F2); with other questions to pick, the choice stays,
// answering none until one is picked (fix 19, final M's minor); a new thread's is carried to its id (final J J5). After a Send the chip
// is held (chipHold) until the server accepts the turn and its read shows it: a refused send gives it back with the
// words (final K F3), and neither the button's chip nor a stale view's is shown again before that read (final L's
// minor). On a tab left open, the chip keeps the words and hash it first showed for that question until the owner
// sends or dismisses (chipSeen): if the words changed since, it says so ("changed, re-read") and the send carries no
// chip, so it binds none, and the chip isn't spent by it.
export const tNaming = (t?: Loose) => (t?.turns || []).filter((u: Loose) => u.by !== 'owner' && (u.question || (u.refs || []).some((r: Loose) => typeof r === 'string' && r.startsWith('question:')))).pop()?.id ?? null;
export const tChipKey = (t?: Loose) => (t ? t.id : 'new');
// the server's turns a view shows (never a pending one's), by id
export const tServerTurns = (t?: Loose) => new Set((t?.turns || []).filter((u: Loose) => typeof u.id === 'string' && /^u-/.test(u.id)).map((u: Loose) => u.id));
export function tlChipRaw(t?: Loose): Loose {
  const ref = (t ? t.subject : threadsPanelState.TL.draft?.subject)?.ref;
  if (typeof ref !== 'string' || !/^(planner|question):/.test(ref)) return null;
  const k = tChipKey(t);
  // a Send in flight, or accepted and not yet in the server's read of the thread: no chip
  const hold = threadsPanelState.TL.chipHold.get(k);
  if (hold) {
    if (hold.flight || !(t?.turns || []).some((u: Loose) => u.by === 'owner' && typeof u.id === 'string' && /^u-/.test(u.id) && !hold.ids.has(u.id))) return null;
    threadsPanelState.TL.chipHold.delete(k);
  }
  const openQ = (id: Loose) => ((shell.DATA as Loose)?.questions || []).find((q: Loose) => q.id === id && q.status === 'open' && typeof q.answering_hash === 'string') || null;
  const naming = tNaming(t);
  if (threadsPanelState.TL.chipFor && threadsPanelState.TL.chipFor.ref === ref) {
    // the naming the thread had when the button was pressed, taken at its first draw
    if (threadsPanelState.TL.chipFor.naming === undefined) threadsPanelState.TL.chipFor.naming = naming;
    if (threadsPanelState.TL.chipFor.naming !== naming) threadsPanelState.TL.chipFor = null;
    else {
      const q = openQ(threadsPanelState.TL.chipFor.id);
      if (q) return { id: q.id, hash: q.answering_hash, question: String(q.question ?? ''), naming: threadsPanelState.TL.chipFor.naming ?? '', button: true };
    }
  }
  const ok = (x: Loose) => x && typeof x.id === 'string' && typeof x.hash === 'string';
  const a = t?.answering;
  if (!ok(a)) return null;
  const choices = Array.isArray(a.choices) ? a.choices.filter(ok) : [];
  const pickKey = `${k}|${a.naming ?? ''}`;
  const c = (choices.length > 1 && choices.find((x: Loose) => x.id === threadsPanelState.TL.chipPick.get(pickKey))) || a;
  return { id: c.id, hash: c.hash, question: String(c.question ?? ''), naming: c.naming ?? a.naming ?? '', ...(choices.length > 1 ? { choices: choices.map((x: Loose) => ({ id: x.id, hash: x.hash, question: String(x.question ?? ''), naming: x.naming ?? '' })), pickKey } : {}) };
}
export function tlChip(t?: Loose): Loose {
  const c = tlChipRaw(t);
  if (!c) return null;
  const tk = tChipKey(t);
  // fix 19 (final M's minor): each choice shows the words the owner first saw of it, as the chip itself does
  const choices = c.choices ? c.choices.map((x: Loose) => { const k = `${tk}|${x.id}`; if (!threadsPanelState.TL.chipSeen.has(k)) threadsPanelState.TL.chipSeen.set(k, { hash: x.hash, question: x.question }); return { ...x, question: threadsPanelState.TL.chipSeen.get(k).question }; }) : null;
  const base = choices ? { ...c, choices } : c;
  // a dismissal is of the question shown, at its naming; with others to pick from the choice stays, answering
  // none until the owner picks one (fix 19, final M's minor)
  if (threadsPanelState.TL.chipOff.has(`${tk}|${c.id}|${c.naming ?? ''}`)) return choices ? { ...base, off: true } : null;
  const k = `${tk}|${c.id}`;
  const first = threadsPanelState.TL.chipSeen.get(k);
  if (!first) { threadsPanelState.TL.chipSeen.set(k, { hash: c.hash, question: c.question }); return base; }
  return first.hash === c.hash ? base : { ...base, hash: first.hash, question: first.question, changed: true };
}
// a thread's chip state moved to the id the server gave it (a new thread's, then its pending id's), or back
export function tlChipMove(from?: Loose, to?: Loose): void {
  for (const set of [threadsPanelState.TL.chipOff]) for (const k of [...set]) if (k.startsWith(`${from}|`)) { set.delete(k); set.add(`${to}|${k.slice(from.length + 1)}`); }
  for (const m of [threadsPanelState.TL.chipSeen, threadsPanelState.TL.chipPick]) for (const [k, v] of [...m]) if (k.startsWith(`${from}|`)) { m.delete(k); m.set(`${to}|${k.slice(from.length + 1)}`, v); }
  if (threadsPanelState.TL.chipHold.has(from)) { threadsPanelState.TL.chipHold.set(to, threadsPanelState.TL.chipHold.get(from)); threadsPanelState.TL.chipHold.delete(from); }
}
// a Send: the chip shown is held while it is in flight (tlChipHeld), given back on a refusal (tlChipBack), and once
// the server took the turn (tlChipSent) the button's chip is spent; the server's stays, as answeringChip gives it
export function tlChipHeld(t?: Loose, c?: Loose): void {
  if (c && !c.off) threadsPanelState.TL.chipHold.set(tChipKey(t), { ids: tServerTurns(t), flight: true });
}
export function tlChipBack(key?: Loose): void {
  threadsPanelState.TL.chipHold.delete(key);
}
export function tlChipSent(key?: Loose, c?: Loose): void {
  const h = threadsPanelState.TL.chipHold.get(key);
  if (h) h.flight = false;
  // a changed chip sent nothing, so nothing of it is spent
  if (c && c.button && !c.changed && threadsPanelState.TL.chipFor?.id === c.id) threadsPanelState.TL.chipFor = null;
}
// a chip whose words changed since it was first shown sends nothing: the words then answer no question
// (fix 19: and one dismissed with others still to pick from, off, sends none until one is picked)
export const tAnswering = (c?: Loose): Loose => (c && !c.changed && !c.off ? { answering: `${c.id}:${c.hash}` } : {});
// review 15 F: a planner's question says so on its card, and where the answer goes
export const plannerAsked = (q?: Loose) => (typeof q.asked_by === 'string' && q.asked_by.startsWith('plan-') ? `<div class="meta">${esc(`The planner of ${q.asked_by.slice(5)} asked this. ${plannerOfQ(q) ? 'Your answer is typed to it at once.' : "It isn't at work now: the supervisor relays your answer when it runs again."}`)}</div>` : '');
export const plannerOfQ = (q?: Loose): Loose => (typeof q.asked_by === 'string' && q.asked_by.startsWith('plan-') ? ((shell.DATA as Loose).planners || []).find((p: Loose) => `plan-${p.feature}` === q.asked_by) || null : null);

// fix 16: the answering chip over the reply box (tlChip), drawn only when it changes, with × to dismiss it: the words
// then answer nothing. Its words are the question's own, escaped, whole: what the owner's words will answer.
// fix 17 to fix 19: what an owner's turn sent with a chip says under it (threadView's answersOf): sent while the
// question was open; answered (with the question it was sent while answering, when the supervisor recorded it as
// another's: the owner can say it wasn't, answer --unrebind); not linked; or not used, once the question was
// recorded from another turn or closed and nothing was recorded from this one (round 20: no "yet"; an overflow
// turn, unlinked_why, says so; round 23, final V N1: it is too long to link)
export function tlAnswersHtml(u?: Loose): string {
  if (u.by !== 'owner') return '';
  const s = (x: Loose) => typeof x === 'string' && x;
  const said = s(u.answers) ? (u.answered ? `answered ${qlink(u.answers)}${s(u.sent_for) ? ` (sent while answering ${qlink(u.sent_for)}) <button type="button" class="ghost mini" data-tl-unrebind="${esc(u.answers)}" title="The supervisor recorded these words as your answer to it: say they weren't, and it is open again">Wasn't my answer</button>` : ''}` : `sent while ${qlink(u.answers)} was open (the supervisor decides if it answers it)`)
    : s(u.unlinked) ? `not linked: ${u.unlinked_why === 'overflow' ? 'too long to link; the supervisor will read it' : 'the question changed or a newer turn arrived'} (${qlink(u.unlinked)})`
      : s(u.unused) ? `not used for ${qlink(u.unused)}: it was recorded from another turn or closed, and nothing was recorded from this one` : '';
  return said ? `<div class="meta tl-answers">${said}</div>` : '';
}
export function tlChipDraw(t?: Loose): void {
  const el = tlEl('tl-c-chip');
  if (!el) return;
  const c = tlChip(t);
  // fix 18, fix 19: every open question named in the thread, newest first; dismissed, the choice stays with none picked
  const what = c?.choices ? `<select class="mini" data-tl-chip-pick="${esc(c.pickKey)}" aria-label="The question your words answer">${c.off ? '<option value="" selected>none (pick one to answer it)</option>' : ''}${c.choices.map((x: Loose) => `<option value="${esc(x.id)}" data-naming="${esc(x.naming ?? '')}"${x.id === c.id && !c.off ? ' selected' : ''}>${esc(x.question)}</option>`).join('')}</select>` : c ? `<b>${esc(c.question)}</b>` : '';
  const html = c ? `<div class="tl-chip small" data-chip="${esc(c.id)}"><span class="muted">Answering</span> ${what}${c.off ? '' : c.changed ? ' <button type="button" class="ghost mini" data-tl-chip-reread title="The question\'s words changed since this chip showed them: your words won\'t answer it until you read it again">changed, re-read</button>' : ''} ${c.off ? '' : ' <button type="button" class="ghost mini" data-tl-chip-off aria-label="Dismiss: your words won\'t answer this question" title="Dismiss: your words won\'t answer this question">×</button>'}</div>` : '';
  if (el.dataset.sig === html) return;
  el.dataset.sig = html;
  el.innerHTML = html;
}
// index.html's four listeners on the chip, added once by the thread view's boot (views/thread/client.tsx)
export function bootAnswerChip(): void {
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-tl-chip-off]');
    if (!b) return;
    const id = b.closest('[data-chip]')?.dataset.chip;
    const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
    // fix 18 (final L F2): kept for the naming it was made on; a newer naming of the question brings the chip back
    const c = tlChipRaw(t);
    if (id) { threadsPanelState.TL.chipOff.add(`${tChipKey(t)}|${id}|${c?.id === id ? c.naming ?? '' : ''}`); threadsPanelState.TL.chipSeen.delete(`${tChipKey(t)}|${id}`); }
    if (threadsPanelState.TL.chipFor?.id === id) threadsPanelState.TL.chipFor = null;
    tlChipDraw(t);
  });
  // fix 19: the owner says an answer recorded from their turn with --rebind wasn't their answer to that question
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-tl-unrebind]');
    if (!b || b.disabled) return;
    const id = b.dataset.tlUnrebind;
    press(`unrebind:${id}`, {
      build: () => ({ action: 'answer-unrebind', body: { id } }),
      apply: () => { b.disabled = true; },
      restore: () => { b.disabled = false; },
      onOk: () => { tlRefresh(); },
      // its refusal is the Not saved flash in Threads (#e-tl, the card's anchor); the card shows the answer unlinked
      errId: 'tl',
      // Open: its own button again, else the composer
      open: () => { const c: Loose = document.querySelector(`[data-tl-unrebind="${CSS.escape(id)}"]`) || tlEl('tl-c-text'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); } },
      saved: false,
    } as Loose);
  });
  // fix 18, fix 19: the owner's pick between the open questions named in the thread
  document.addEventListener('change', (e: Loose) => {
    const s = e.target.closest?.('[data-tl-chip-pick]');
    if (!s) return;
    threadsPanelState.TL.chipPick.set(s.dataset.tlChipPick, s.value);
    const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
    // fix 19: picking a question is answering it, a dismissal of it at that naming undone
    const o = s.selectedOptions?.[0];
    if (s.value && o) threadsPanelState.TL.chipOff.delete(`${tChipKey(t)}|${s.value}|${o.dataset.naming ?? ''}`);
    tlChipDraw(t);
  });
  // fix 17: a chip whose question's words changed: read again, it shows (and sends) the words as they are now
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-tl-chip-reread]');
    if (!b) return;
    const id = b.closest('[data-chip]')?.dataset.chip;
    const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
    if (id) threadsPanelState.TL.chipSeen.delete(`${tChipKey(t)}|${id}`);
    tlChipDraw(t);
  });
}
