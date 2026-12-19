// kit-989: data's hold guard, read and Inbox counts (index.html:12258-12416), and bootData(): the statements
// index.html ran at load, in its order (8115-12898), which DataClient's effect runs once.
import { HINT_AFTER, PICK_HOLD, PRESS_HOLD, typingIn } from '../../lib/data-hold';
import { flash, flashState, toastState, unflash } from '../../shared/flash/flash';
import { ownerLesson } from '../../lib/data-inbox';
import { later } from '../../lib/data-later';
import { READ_GIVE_UP_MS } from '../../lib/data-load';
import { GOAL_REFUSAL, holdOverlay } from '../../lib/data-press';
import { POLL_MS } from '../../shared/poll';
import { filesWords, markAnswered, putAttach, qcardOf, seenHash, sendable, takeAttach } from '../attachments';
import { attachmentsState } from '../attachments/state';
import { ATTACH } from '../attachments/pills';
import { activeGoalOrder, holdConfirming, moveGoal } from '../goals';
import { goalsState } from '../goals/state';
import { helloLoad } from '../overview';
import { closeDrawer, loadSchemaDocs, peekIsOpen, peekKey, redraw } from '../peeks';
import { peeksState } from '../peeks/state';
import { renderReviewPreview, reviewAnswer, reviewDecline } from '../review';
import { reviewState } from '../review/state';
import { loadFleet } from '../settings';
import { bindTabBar, esc } from '../shell';
import { $ } from '../shell/page';
import { shell, viewer } from '../shell/state';
import { hubRouteStart } from '../../lib/hub-route';
import { earlyHubBase } from '../terminal/early';
import { pageClock } from '../board/changelog';
import { Q_RULE_MAX, Q_WORDS_MAX, qApart, qCountPaint, qNum, qSentWords, qTooLong } from '../../lib/question-detail';
import { hubCountsPost } from './hub-counts';
import { askShown, tlCard, tlPins } from '../thread';
import { threadState } from '../thread/state';
import { inboxAt, inboxGo, inboxTyping, presStart, thDraw, thEscapePage, thFreshness, tlClose, tlFloating, tlOwn as layerField, tlRefresh } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { avFpSeen, leaveArtifact } from '../viewer';
import { viewerState } from '../viewer/state';
import { isOa, oaConfirming, oaOpen, oaPaint, oaState, toB64 } from '../words';
import { wordsState } from '../words/state';
import { installHubFleet } from './hub-fleet';
import { SAVING, answerPress, overlaid, press, redrawNow } from './press';
import { render, showFailure } from './render';
import { ROUTE_COLD, leaveReview, loopTab, route, showTab, stampEntry } from './router';
import { dataState } from './state';
import { flushFailures } from './failures';
import { viewerBoot } from './viewer';
import { onPop } from '../shell/pop';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A5). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;
// the page's global toast, looked up on window at call time as press.ts does, so a test's wrap of window.toast sees it
const toast = (...a: Loose[]) => (window as Loose).toast(...a);


export let STALE = false;

export let HELD_SINCE = 0, COMPOSING = false, PRESSED = 0, PICKING = 0, SENDING = 0;

// A field in the thread layer or the Threads panel holds nothing: both are outside what a redraw rebuilds, so the page refreshes (and the counts move) under a half-written turn.
// The panel's Inbox tab (#th-inbox) is the exception: render() rebuilds it, so its fields hold as a page's do (layerField, kit-100 spec §2.7).
export function holding() {
  const ae = document.activeElement;
  return COMPOSING || SENDING > 0 || (typingIn(ae) && !layerField(ae)) || Date.now() - PRESSED < PRESS_HOLD
    || (!!ae?.matches?.('select, input[type=file]') && Date.now() - PICKING < PICK_HOLD);
}
// kit-1664: index.html's afterPress (kit-1650), line for line, with types.
// A draw that isn't a data read's (the fleet check's, a peek's): run now, or once the press that is down is over,
// so its click lands on what was pressed. Over is after the click: a mouse's is made with its pointerup, a touch's
// comes later, on its own; one asked for from a click handler is over once the page's release timer has run; a
// release that never comes, or a touch that makes no click, is over at PRESS_HOLD.
// The draws waiting run in the order they came, each once; each reads the state itself, as it is by then.
export function afterPress(draw: () => void) {
  const waiting: Array<() => void> = ((afterPress as Loose).waiting ??= []);
  const left = () => PRESS_HOLD - (Date.now() - PRESSED);
  if (!waiting.length && left() <= 0) return void draw();
  if (waiting.push(draw) > 1) return;
  const arm = () => {
    const off = new AbortController();
    const on = (type: string, f: (e: Loose) => void) => window.addEventListener(type, f, { capture: true, signal: off.signal });
    const over = () => {
      if (off.signal.aborted) return;
      off.abort();
      clearTimeout(timer);
      if (left() > 0) return arm(); // the next press is down already
      for (const f of waiting.splice(0)) try { f(); } catch (e) { console.error(e); }
    };
    const soon = () => setTimeout(over, 0); // after the click's own handlers, and the release timer below
    const timer = setTimeout(over, left());
    // a press let go whose click is under way (asked from its click handler): the page's release timer, set at its
    // pointerup, runs before this one and ends it, so it draws now, not when PRESS_HOLD runs out
    setTimeout(() => { if (!PRESSED) over(); }, 0);
    on('pointerup', (e: Loose) => { if (e.pointerType === 'mouse') soon(); else on('click', soon); });
    on('pointercancel', soon);
  };
  arm();
}

export async function sending(f: Loose) { SENDING++; try { return await f(); } finally { SENDING--; } }
// kit-1675: index.html's top-level `let SENDING`, a carry-over test/flash-dashboard-load.test.mjs's R2 raises and lowers in the page
if (typeof window !== 'undefined') Object.defineProperty(window, 'SENDING', { get: () => SENDING, set: (v: any) => { SENDING = v; }, configurable: false });

export const drawHeld = () => { if (dataState.HELD && !holding()) drawOrHold(dataState.HELD); };

export const letGo = () => setTimeout(drawHeld, 0);

export const picker = (e: Loose) => e.target.matches?.('select, input[type=file]');

export function drawOrHold(d: Loose, force: Loose = false) {
  const first = !shell.DATA;
  dataState.RAW = d;
  try {
    if (!first && !force && holding()) {
      dataState.HELD = d;
      HELD_SINCE ||= Date.now();
      inboxTitle(overlaid(d));
      thDraw();
      // held long enough that it could matter (a field left focused): say so, one press from fresh; flashed
      // once, so a poll doesn't redraw the bar under the pointer
      if (Date.now() - HELD_SINCE > HINT_AFTER && !flashState().list().some((x) => x.key === 'data-held')) flash({ key: 'data-held', tone: 'info', clears: 'fix', text: 'New data.', action: { label: 'Refresh', run: () => { if (dataState.HELD) drawOrHold(dataState.HELD, true); } } });
      return;
    }
    dataState.HELD = null;
    HELD_SINCE = 0;
    unflash('data-held');
    const shown = overlaid(d);
    render(shown);
    if (first) route();
    inboxTitle(shown);
    thDraw();
    // an Inbox road's target, now drawn, or given up (kit-100 spec §2.4)
    inboxAt({ rendered: true });
    // the thread layer, which the redraw doesn't touch: the open card as this data has its questions
    // (one answered elsewhere shows answered now, not at the next read), its pins on what was just
    // drawn, then its threads again
    tlCard();
    tlPins();
    later(tlRefresh);
    unflash('data-draw');
  } catch (e) {
    const more = String((e as Loose)?.stack || (e as Loose)?.message || e);
    // the same error again (a poll) leaves the bar as it is, so a press on Details or Retry is never drawn away
    if (!flashState().list().some((x) => x.key === 'data-draw' && x.more === more)) flash({ key: 'data-draw', tone: 'error', clears: 'fix', text: 'The data loaded but the page failed to draw it.', detail: 'Some sections may be blank or out of date. Please report this upstream with the error under Details.', more, action: { label: 'Retry', run: () => load({ force: true }) } });
  }
}

export let loading: Loose = null;

export async function load({ force = false }: Loose = {}) {
  // a viewer tab has no dashboard to read for: press() reads after every send (the layer's Send and
  // Resolve go through it), and drawing the hidden page would put its title over the viewer's
  if (viewer()) return;
  // one refresh at a time; a forced one waits for the one in flight, then runs
  if (loading) { if (!force) return; await loading.catch(() => {}); }
  loading = loadNow();
  try { return await loading; } finally { loading = null; }
}

export async function loadNow() {
  later(helloLoad);
  let d: Loose;
  const stop = new AbortController();
  const late = shell.DATA ? setTimeout(() => stop.abort(), READ_GIVE_UP_MS) : null;
  try {
    const r = await fetch('/api/data', { signal: stop.signal });
    // the server's Date is stamped as the response starts: the clock read now, as its headers arrive, not after the body
    const headAt = Date.now();
    // the body first: a read given up on mid-body leaves none of what its headers say applied
    const body = await r.text();
    const pv = r.headers.get('x-devteam-page');
    if (pv) {
      if (!shell.PAGE_VERSION) shell.PAGE_VERSION = pv;
      else if (pv !== shell.PAGE_VERSION && !flashState().list().some((x) => x.key === 'page-updated')) flash({ key: 'page-updated', tone: 'info', clears: 'sticky', text: 'The dashboard was updated since this tab opened, so some of what you see may be out of date.', action: { label: 'Reload', run: () => location.reload() } });
    }
    // what the cloud box serves; absent on a laptop, and a header that doesn't parse counts as absent
    shell.PUBLIC = null;
    try { if (r.headers.get('x-devteam-public')) shell.PUBLIC = JSON.parse(r.headers.get('x-devteam-public') as Loose); } catch {}
    shell.PREVIEWS = r.headers.get('x-devteam-previews') === '1';
    STALE = r.headers.get('x-devteam-stale') === 'true';
    const sd = Date.parse(r.headers.get('date') as Loose);
    if (!Number.isNaN(sd)) pageClock.SERVER_SKEW = sd - headAt;
    try { d = JSON.parse(body); } catch { throw new Error(r.ok ? 'the server sent something that is not JSON' : `${r.status} ${body.slice(0, 400)}`); }
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  } catch (e) {
    pageClock.READ_OK = false;
    return showFailure(stop.signal.aborted ? `the server did not answer in ${READ_GIVE_UP_MS / 1000} s; trying again` : (e as Loose).message || String(e));
  } finally { clearTimeout((late as Loose)); }
  pageClock.READ_OK = true;
  flushFailures();
  unflash('data-load');
  $('loading')!.hidden = true;
  document.querySelector('main')!.classList.remove('waiting');
  drawOrHold(d);
  staleNote();
  // the stage's artifact as this read lists it, held from the page or drawn (a missing row says nothing)
  if (viewerState.TS.kind === 'artifact') {
    const row = (at: Loose) => (d.library?.artifacts ?? []).find((a: Loose) => a.slug === viewerState.TS.slug && a.at === at)?.fp ?? null;
    avFpSeen(row(viewerState.TS.at), row('main'), viewerState.TS.slug, viewerState.TS.at);
  }
}

// The server answers a slow read with the last data it had, marked stale: say so in a warning flash
// (data-stale), with the time of what is drawn (not of a read held while the owner types), until a
// fresh read lands; fresh data unflashes it, so × hides it only until then.
export function staleNote() {
  if (!STALE || !shell.DATA) return void unflash('data-stale');
  const at = new Date((shell.DATA as Loose).generated_at);
  const text = `Showing data from ${at.toDateString() === new Date().toDateString() ? at.toLocaleTimeString() : at.toLocaleString()}.`;
  // unchanged, a screen reader isn't told again
  if (flashState().list().some((x) => x.key === 'data-stale' && x.text === text)) return;
  flash({ key: 'data-stale', tone: 'warning', clears: 'fix', text, detail: 'Newer data is taking a while to load; this page will update by itself.' });
}

// The Inbox's number (kit-100 spec §2.2): the open questions not answered on this page yet (ANSWERED), the
// lessons sent to the owner, and the sessions at a permission prompt (promptCount). Counted from the data inboxTitle last counted (newer data held back from a redraw
// included), else the data drawn, so the tab, the button and the tab title always agree; the /view/ tab has no
// data: hello's number, in the button.
export function inboxCount(d: Loose = shell.INBOX_D ?? shell.DATA) {
  if (!d) return parseInt((document.getElementById('inbox-btn-n')?.textContent as Loose), 10) || 0;
  return (d.questions || []).filter((q: Loose) => !attachmentsState.ANSWERED.has(q.id)).length + (d.ooda?.knowledge ?? []).filter(ownerLesson).length + promptCount();
}

// The permission prompts and other dialogs at the top of the Inbox (askHtml), one red question each: the
// supervisor's terminal's (not a usage-limit stop, and not one just answered here) and each session's
// (hello's prompt_sessions), as hello counts them into the hub's number.
export function promptCount() {
  const q = typeof threadState.ASK !== 'undefined' ? askShown() : null;
  return (q && (q as Loose).kind !== 'limit' ? 1 : 0) + (typeof threadsPanelState.TL !== 'undefined' ? (threadsPanelState.TL.prompts ?? []).length : 0);
}

// The tab title and the Inbox button's red count carry the Inbox's number. Notifications are the hub's, for every instance.
export function inboxTitle(d: Loose) {
  shell.INBOX_D = d;
  const n = inboxCount(d);
  document.title = n ? `(${n}) devteam · ${d.project}` : `devteam · ${d.project}`;
  $('inbox-btn-n')!.textContent = n || '';
  // and the hub that frames this page, for this project's tab
  hubCountsPost();
}

export function bootData() {
  window.addEventListener('hashchange', () => { if (shell.DATA) route(); else dataState.TH_CARRY = null; });
  // the hub route (lib/hub-route.ts), its hashchange listener after the router's, as the page's comment asks. A
  // hub-base the hub sent before this ran (on the frame's load) was kept by views/terminal/early.ts: it goes
  // through the hub route's own listener and guards, once everything that posts a head is in place (kit-1806).
  const onBase = hubRouteStart(window, { viewer: !!viewer() });
  const base = earlyHubBase();
  if (onBase && base) onBase(base);
  onPop(() => { thFreshness(); if (dataState.TH_CARRY && location.hash === dataState.TH_CARRY_FROM) dataState.TH_CARRY = null; });
  onPop(() => { if (!ROUTE_COLD) stampEntry(); });
  $('drawer-close')?.addEventListener('click', closeDrawer);
  $('scrim')?.addEventListener('click', () => (viewerState.AV ? leaveArtifact() : reviewState.RV ? leaveReview() : closeDrawer()));
  document.addEventListener('keydown', (e: Loose) => {
    if (e.key !== 'Escape') return;
    // Escape on a property's key closes its tooltip, not the drawer
    if (document.activeElement?.matches?.('.props dt[title]')) return void (document.activeElement as Loose).blur();
    // a half-typed answer in the Inbox tab isn't hidden by a stray key: no peek closes under it (kit-100 spec §2.7)
    if (!viewerState.AV && !reviewState.RV && inboxTyping(document.activeElement)) return;
    // a floating card over the viewer closes first; the next Escape closes the viewer (kit-141 spec §Approach 7)
    if (viewerState.AV && tlFloating()) return void tlClose();
    if (viewerState.AV) leaveArtifact(); else if (reviewState.RV) leaveReview(); else if (peekIsOpen()) closeDrawer(); else thEscapePage();
  });
  document.addEventListener('click', (e: Loose) => { if (e.target.closest('[data-rv-close]')) leaveReview(); });
  bindTabBar($('loop-tabs') as Loose, { onSelect: (id: Loose) => loopTab(id) });
  showTab(dataState.TAB);
  addEventListener('beforeunload', (e: Loose) => { if (SAVING) { e.preventDefault(); e.returnValue = ''; } });
  // queued: index.html adds these after the threads panel's Shift loop (index.html:10274 before :12463), and the
  // panel's boot, which runs before this one, queues that loop; a press the loop swallows is then never seen here
  queueMicrotask(() => {
    window.addEventListener('pointerdown', (e: Loose) => { PRESSED = Date.now(); if (picker(e)) PICKING = Date.now(); }, true);
    // a timer run late, after the next press began, ends only its own press's hold
    for (const up of ['pointerup', 'pointercancel']) window.addEventListener(up, () => { const mine = PRESSED; setTimeout(() => { if (PRESSED === mine) PRESSED = 0; drawHeld(); }, 0); }, true);
  });
  document.addEventListener('keydown', (e: Loose) => { if (picker(e)) PICKING = Date.now(); }, true);
  document.addEventListener('change', () => { PICKING = 0; letGo(); }, true);
  document.addEventListener('focusout', letGo, true);
  document.addEventListener('compositionstart', () => { COMPOSING = true; }, true);
  document.addEventListener('compositionend', () => { COMPOSING = false; letGo(); }, true);
  // The data-held flash's Refresh (drawOrHold) doesn't take focus when pressed, so the field and its caret stay.
  $('flashes')!.addEventListener('mousedown', (e: Loose) => { if (e.target.closest?.('[data-key="data-held"] [data-fl="run"]')) e.preventDefault(); });
  /* reload-wiring start */
  // Reload is the page-updated flash's action (loadNow). An updated page also reloads a tab with nothing
  // unsent by itself (kit-1537), keeping its address and hash. Something is unsent while a box holds words
  // (a textarea, or drafts and SECRET_DRAFTS for one not drawn) or a file (ATTACH, a secret's chosen file,
  // drawn or kept); while a typed field has focus in a tab the owner is looking at; while a save or a send
  // is on its way (SAVING, SENDING, ASK.busy for a terminal question's answer); while a toast shows (its
  // Undo would go with the page; one waiting means one shows); while a flash says work wasn't kept
  // (RELOAD_HOLD: a refusal's "Not saved", a terminal answer's refusal, the review page's progress not on
  // disk, the data not loading); and while the Library's viewer frames a page, since what is typed there
  // can't be seen from here. A tab with any of them keeps the flash and reloads once they are gone. It
  // checks on every flash and toast change and every RELOAD_CHECK_MS, and reloads only once the server
  // answers for the page and the flash is still up. A viewer tab never reloads by itself, and a tab
  // reloads by itself at most RELOAD_MAX times in RELOAD_SPAN_MS, so a server whose page keeps changing
  // can't keep reloading it.
  // kit-1675: index.html's region (0731575f8) in bootData, as the page ran it at load: VIEWER is viewer(), drafts
  // shell.drafts, SECRET_DRAFTS and ASK their views' state, AV viewerState.AV; the rest is the page's. check's GET reads
  // location.pathname raw, not appPath() (apps-src@1 Paths): it asks for this page itself, so its base path stays, as
  // threads-panel/panel.ts:468's raw read does.
  (() => {
    if (viewer()) return;
    const RELOAD_CHECK_MS = 1000, RELOAD_MAX = 3, RELOAD_SPAN_MS = 600000, KEY = 'devteam-auto-reloads';
    const RELOAD_HOLD = [/^press:/, /^review-disk$/, /^ask$/, /^data-load$/];
    const held = (v: Loose) => (typeof v === 'string' ? v.trim() !== '' : v != null);
    const looked = () => document.visibilityState === 'visible' && document.hasFocus();
    const updated = () => flashState().list().some((x) => x.key === 'page-updated');
    const unsent = () => SAVING > 0 || SENDING > 0 || threadState.ASK.busy
      || Object.values(shell.drafts).some(held) || [...wordsState.SECRET_DRAFTS.values()].some(held)
      || [...ATTACH.values()].some((l: Loose) => l?.length > 0)
      || [...document.querySelectorAll('input[type=file][data-secret]')].some((i: Loose) => i.files?.length > 0)
      || [...document.querySelectorAll('textarea')].some((t) => held(t.value))
      || (typingIn(document.activeElement) && looked())
      || !!toastState().current()
      || flashState().list().some((x) => RELOAD_HOLD.some((r) => r.test(x.key)))
      || (!!viewerState.AV && !viewerState.AV.upload);
    // this tab's own reloads in the last RELOAD_SPAN_MS (sessionStorage is per tab)
    const recent = (): number[] => { try { const n = Date.now(), l = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'number' && n - x < RELOAD_SPAN_MS) : []; } catch { return []; } };
    let asking = false, stopped = false;
    const check = async () => {
      if (stopped || asking || !updated() || unsent() || recent().length >= RELOAD_MAX) return;
      // the server answers for the page first: one restarting would leave the tab on the browser's error page
      asking = true;
      let up = false;
      // only its status: the body is let go, so the page isn't downloaded twice
      try { const r = await fetch(location.pathname, { cache: 'no-store' }); up = r.ok; r.body?.cancel().catch(() => {}); } catch {} finally { asking = false; }
      // and nothing changed while it answered: the flash dismissed, words typed
      if (!up || !updated() || unsent()) return;
      const r = recent();
      if (r.length >= RELOAD_MAX) return;
      // a tab that can't keep its count doesn't reload by itself (it couldn't stop), and checks no more
      try { sessionStorage.setItem(KEY, JSON.stringify([...r, Date.now()])); } catch { stopped = true; return; }
      location.reload();
    };
    flashState().on(check);
    toastState().on(check);
    setInterval(check, RELOAD_CHECK_MS);
  })();
  /* reload-wiring end */
  document.addEventListener('input', (e: Loose) => {
    const t = e.target;
    if (!t.matches?.('textarea[data-q]') || layerField(t)) return;
    shell.drafts[t.dataset.q] = t.value;
    for (const o of document.querySelectorAll(`textarea[data-q="${CSS.escape(t.dataset.q)}"]`)) if (o !== t && !layerField(o)) (o as Loose).value = t.value;
    qCountPaint(t.dataset.q);
  });
  // ticking the standing rule changes what the count is out of
  document.addEventListener('change', (e: Loose) => { const r = e.target.closest?.('input[data-rulebox]'); if (r) qCountPaint(r.dataset.rulebox); });
  /* click-actions start */
  document.addEventListener('click', async (ev: Loose) => {
    const hb = ev.target.closest('[data-hold-id]');
    if (hb) {
      const id = hb.dataset.holdId, mode = hb.dataset.mode;
      const errId = `hold-${id}`;
      // Let go, then Confirm let go: the confirm in page memory (HOLD_CONFIRM), so a redraw keeps it
      if (mode === 'let-go' && !holdConfirming(id)) {
        goalsState.HOLD_CONFIRM.set(id, Date.now() + 6000);
        hb.classList.add('confirm'); hb.textContent = 'Confirm let go';
        setTimeout(() => {
          if (holdConfirming(id)) return; // confirmed again since: that one's timer resets it
          goalsState.HOLD_CONFIRM.delete(id);
          for (const b of document.querySelectorAll(`[data-hold-id="${CSS.escape(id)}"][data-mode="let-go"]`)) { b.classList.remove('confirm'); b.textContent = 'Let go'; }
          redraw();
        }, 6050);
        return;
      }
      goalsState.HOLD_CONFIRM.delete(id);
      hb.classList.remove('confirm');
      press(`g:${id}`, {
        build: () => (['let-go', 'restore'].includes(mode) ? { action: 'goal-decide', body: { id, verdict: mode } } : { action: 'goal-hold', body: { id, mode } }),
        overlay: holdOverlay(id, mode),
        saved: ({ run: 'Running', drain: 'Draining', park: 'Parking', 'let-go': 'Let go', restore: 'Restoring' } as Loose)[mode],
        apply: () => { redrawNow(); redraw(); },
        onOk: () => { later(loadFleet); },
        errId,
      });
      return;
    }
    // Mark met: confirm in place, then goal status met (a repo or prod check runs again first)
    const mb = ev.target.closest('[data-met-id]');
    if (mb) {
      const id = mb.dataset.metId;
      if (!mb.classList.contains('confirm')) { mb.classList.add('confirm'); mb.textContent = 'Confirm: mark it met'; setTimeout(() => { mb.classList.remove('confirm'); mb.textContent = 'Mark met'; }, 6000); return; }
      mb.classList.remove('confirm');
      // the button says so at once; the goal shows met only once the server has checked it and agreed
      press(`g:${id}`, {
        build: () => ({ action: 'goal-met', body: { id } }),
        saved: 'Marked met',
        apply: () => { mb.disabled = true; mb.textContent = 'Marking met…'; },
        restore: () => { const b = document.querySelector(`[data-met-id="${CSS.escape(id)}"]`); if (b) { (b as Loose).disabled = false; b.textContent = 'Mark met'; } },
        onOk: () => { redraw(); },
        errId: `met-${id}`,
      });
      return;
    }
    // Move up / Move down in a goal's ⋯: the menu closes, the goal moves one place and the order is saved
    const gm = ev.target.closest('[data-goal-move]');
    if (gm) {
      if (gm.disabled) return;
      const id = gm.dataset.goalId;
      gm.closest('details')?.removeAttribute('open');
      const at = (activeGoalOrder() as Loose).indexOf(id);
      if (at >= 0) moveGoal(id, gm.dataset.goalMove === 'up' ? at - 1 : at + 1, 'menu');
      return;
    }
    // a planner card opens its peek through the record cards' data-open handlers (kit-91), which leave its question link alone
    // Stop and Start on a preview: the kit's own actions, as an owner action
    const pvb = ev.target.closest('[data-preview-stop],[data-preview-start]');
    if (pvb) {
      const stop = pvb.dataset.previewStop !== undefined;
      const name = stop ? pvb.dataset.previewStop : pvb.dataset.previewStart;
      const label = pvb.textContent;
      // the row says so at once; the next refresh draws it as the server has it
      press(`preview:${name}`, {
        build: () => ({ action: stop ? 'preview-stop' : 'preview-start', body: { name } }),
        apply: () => { pvb.disabled = true; pvb.textContent = stop ? 'Stopping…' : 'Starting…'; },
        restore: () => { const b = document.querySelector(`[data-preview-${stop ? 'stop' : 'start'}="${CSS.escape(name)}"]`); if (b) { (b as Loose).disabled = false; b.textContent = label; } },
        errId: `preview-${name}`,
      });
      return;
    }
    const cp = ev.target.closest('[data-copy]');
    if (cp) {
      // the surface is read before the await: the button may be gone by the time the clipboard answers
      const at = cp.closest('#drawer') ? 'peek' : cp.closest('#threads') ? 'threads' : 'page';
      try { await navigator.clipboard.writeText(cp.dataset.copy); unflash('copy'); toast('Copied', { mono: cp.dataset.copy }); } catch { flash({ key: 'copy', tone: 'info', text: 'Select and copy', detail: cp.dataset.copy, at }); }
      return;
    }
    // Forget: record an unpublish through the kit's own action, for a publish line the owner won't
    // restore (the page is already not live; nothing on the box changes). Twice, as Let go is.
    const fg = ev.target.closest('[data-forget]');
    if (fg) {
      const slug = fg.dataset.forget;
      // its own words come back (the viewer's tile reads "Private · Forget", with its icon)
      if (!fg.classList.contains('confirm')) { fg.dataset.was ??= fg.innerHTML; fg.classList.add('confirm'); fg.textContent = 'Confirm forget'; setTimeout(() => { fg.classList.remove('confirm'); fg.innerHTML = fg.dataset.was; }, 6000); return; }
      fg.classList.remove('confirm');
      press(`pub:${slug}`, {
        build: () => ({ action: 'artifact-publish', body: { op: 'unpublish', slug } }),
        apply: () => { fg.disabled = true; },
        saved: 'Forgotten',
        restore: () => { const b = document.querySelector(`[data-forget="${CSS.escape(slug)}"]`); if (b) { (b as Loose).disabled = false; b.innerHTML = (b as Loose).dataset.was ?? 'Forget'; } },
        errId: `pub-${slug}`,
      });
      return;
    }
    // a question the peek can't answer: the Inbox tab at its card (the #inbox listener has run; this target replaces its none)
    const qin = ev.target.closest('[data-q-inbox]');
    if (qin && !ev.button && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); return void inboxGo({ scrollTo: `#q-${CSS.escape(qin.dataset.qInbox)}` }); }
    const pick = ev.target.closest('input[data-pick]');
    if (pick) {
      wordsState.picks[pick.dataset.pick] = pick.value;
      // one pick per question, made in whichever copy: the Inbox's card and the thread's show it alike
      for (const el of document.querySelectorAll(`input[data-pick="${CSS.escape(pick.dataset.pick)}"]`)) { (el as Loose).checked = (el as Loose).value === pick.value; el.closest('.choice')?.classList.toggle('picked', (el as Loose).checked); }
      // the pick is part of what an owner-action's Send counts
      qCountPaint(pick.dataset.pick);
      if (pick.value === '__other') pick.closest('[data-qcard]')?.querySelector('textarea[data-q]')?.focus();
      // another answer than Done: the not-done marks go, on every copy
      if (pick.value !== 'Done' && wordsState.NOT_DONE.delete(pick.dataset.pick)) oaPaint();
      return;
    }
    const cs = ev.target.closest('[data-copy-secrets]');
    if (cs) {
      const id = cs.dataset.copySecrets;
      // the digest of what this card shows: the owner's process copies only if the question still says the same
      const grant = cs.dataset.copyGrant;
      const label = cs.textContent;
      cs.disabled = true; cs.textContent = 'Copying…';
      press(`q:${id}`, {
        build: () => ({ action: 'secret', body: { id, from_sources: true, grant } }),
        saved: 'Posted',
        onOk: (out: Loose) => { if (/is answered/.test(out.out || '')) markAnswered(id, 'Posted'); },
        restore: () => { const b = document.querySelector(`[data-copy-secrets="${CSS.escape(id)}"]`); if (b) { (b as Loose).disabled = false; b.textContent = label; } },
        errId: id,
      });
      return;
    }
    const ps = ev.target.closest('[data-post-secrets]');
    if (ps) {
      const id = ps.dataset.postSecrets;
      const err = $(`e-${id}`);
      const inputs = [...document.querySelectorAll(`#q-${CSS.escape(id)} [data-secret]`)];
      const values = {};
      for (const el of inputs) {
        const name = (el as Loose).dataset.secret.slice(id.length + 1);
        if ((el as Loose).type === 'file') { const f = (el as Loose).files?.[0]; if (f) (values as Loose)[name] = { b64: await later(toB64, f) }; }
        else if ((el as Loose).value) (values as Loose)[name] = (el as Loose).value;
      }
      if (!Object.keys(values).length) { if (err) err.textContent = 'Paste a value or choose a file first.'; return; }
      // a store started is a store finished: name what's missing before anything is cleared or sent
      const stores = new Map();
      for (const el of inputs) if ((el as Loose).dataset.sopsStore) stores.set((el as Loose).dataset.sopsStore, [...(stores.get((el as Loose).dataset.sopsStore) || []), (el as Loose).dataset.secret.slice(id.length + 1)]);
      for (const [file, names] of stores) {
        const missing = names.filter((n: Loose) => !(n in values));
        if (missing.length && missing.length < names.length) { if (err) err.textContent = `${file} takes these together: add ${missing.join(', ')} too, or post none of them yet.`; return; }
      }
      if (err) err.textContent = '';
      // at once: the card says it is posting and takes no second press. It stays in the Inbox until the
      // server says the question is answered (every secret posted). The values never stay in the page:
      // wiped from the fields now, and from memory once the post returns, whatever it says.
      ps.disabled = true; ps.textContent = 'Posting…';
      inputs.forEach((el: Loose) => { el.value = ''; });
      press(`q:${id}`, {
        build: () => ({ action: 'secret', body: { id, values } }),
        saved: 'Posted',
        onOk: (out: Loose) => { if (/is answered/.test(out.out || '')) markAnswered(id, 'Posted'); },
        restore: () => { const b = document.querySelector(`[data-post-secrets="${CSS.escape(id)}"]`); if (b) { (b as Loose).disabled = false; b.textContent = 'Post'; } },
        errId: id,
      }).finally(() => { for (const k of Object.keys(values)) { wordsState.SECRET_DRAFTS.delete(`${id}:${k}`); delete (values as Loose)[k]; } });
      return;
    }
    const orv = ev.target.closest('[data-open-review]');
    if (orv) { location.hash = `review/${orv.dataset.openReview}`; return; }
    const dopen = ev.target.closest('[data-decline-open]');
    if (dopen) {
      const f = document.querySelector(`[data-decline-form="${CSS.escape(dopen.dataset.declineOpen)}"]`);
      if (f) { (f as Loose).hidden = !(f as Loose).hidden; if (!(f as Loose).hidden) f.querySelector('textarea')?.focus(); }
      return;
    }
    const dsend = ev.target.closest('[data-decline]');
    if (dsend) {
      const id = dsend.dataset.decline;
      return void later(reviewDecline, id, (document.querySelector(`textarea[data-q="${CSS.escape(id)}"]`) as Loose)?.value.trim() ?? '', id, dsend);
    }
    if (ev.target.closest('[data-rv-rows] > summary')) {
      ev.preventDefault();
      reviewState.RV.rowsOpen = !reviewState.RV.rowsOpen;
      return void renderReviewPreview();
    }
    if (ev.target.closest('[data-rv-raw]')) {
      const pre = ev.target.closest('p')?.nextElementSibling;
      if (pre?.classList.contains('rv-raw')) { pre.hidden = !pre.hidden; ev.target.textContent = pre.hidden ? 'Show raw JSON' : 'Hide raw JSON'; if (reviewState.RV) reviewState.RV.rawOpen = !pre.hidden; }
      return;
    }
    const rva = ev.target.closest('[data-rv-answer]');
    if (rva) return void later(reviewAnswer, rva);
    if (ev.target.closest('[data-rv-decline-open]')) {
      const f = $('rv-decline-form');
      f!.hidden = !f!.hidden;
      if (!f!.hidden) $('rv-decline-note')!.focus();
      return;
    }
    const rvd = ev.target.closest('[data-rv-decline]');
    if (rvd && reviewState.RV?.qid) return void later(reviewDecline, reviewState.RV.qid, ($('rv-decline-note') as Loose)!.value.trim(), 'rv', rvd);
    // A secret's card can be answered without posting anything: a note (Reply), or Can't right now
    // with the note if there is one. Either is an answer the supervisor reads; no value moves.
    const cant = ev.target.closest('[data-cant], [data-reply], [data-dontuse]');
    if (cant) {
      const id = cant.dataset.cant ?? cant.dataset.reply ?? cant.dataset.dontuse;
      const { card, errId } = qcardOf(cant);
      const note = ((card as Loose)?.querySelector('textarea[data-q]')?.value ?? '').trim();
      if (cant.dataset.reply !== undefined && !note) { const e = $(`e-${errId}`); if (e) e.textContent = 'Write the note first.'; return; }
      const answer = cant.dataset.dontuse !== undefined ? "Don't use this sensor" : cant.dataset.reply !== undefined ? note : note ? `Can’t right now: ${note}` : 'Can’t right now';
      if (answer.length > Q_WORDS_MAX) { const e = $(`e-${errId}`); if (e) e.textContent = qTooLong('That answer', answer.length, Q_WORDS_MAX); return; }
      const seen = seenHash(id);
      // Can't right now goes as the pick, its note apart (kit-1694): the server never reads a pick from the words
      answerPress(id, card, errId, answer, () => ({ action: 'answer', body: cant.dataset.cant !== undefined ? { id, answer: note, choice: 'Can’t right now', seen } : { id, answer, seen } }));
      return;
    }
    // A named record's own control on an owner-action card: what the Knowledge page and the goal's hold
    // bar post. The row shows the press at once on every copy (oaPaint), and comes back if refused.
    const oak = ev.target.closest('[data-oa-know]');
    if (oak) {
      const id = oak.dataset.oaKnow, status = oak.dataset.status, qid = oak.dataset.oaQ;
      const { pre } = qcardOf(oak);
      press(`k:${id}`, {
        build: () => ({ action: 'knowledge', body: { id, status } }),
        apply: () => { const qv = (shell.DATA as Loose).questions.find((x: Loose) => x.id === qid); wordsState.OA_SET.set(id, { status, at: new Date().toISOString(), words: qv ? (oaState(qv, id) as Loose).words : undefined }); oaPaint(); },
        undo: () => { wordsState.OA_SET.delete(id); oaPaint(); },
        onOk: () => { peeksState.PEEKS.delete(peekKey('lesson', id)); },
        errId: `${pre}oa-${qid}-${id}`,
      });
      return;
    }
    // Let go, then Confirm let go: the confirm in page memory, so a refresh doesn't take it back
    const oag = ev.target.closest('[data-oa-goal]');
    if (oag) {
      const id = oag.dataset.oaGoal, qid = oag.dataset.oaQ;
      const { pre } = qcardOf(oag);
      if (!oaConfirming(id)) { wordsState.OA_CONFIRM.set(id, Date.now() + 6000); setTimeout(oaPaint, 6050); oaPaint(); return; }
      wordsState.OA_CONFIRM.delete(id);
      press(`g:${id}`, {
        build: () => ({ action: 'goal-decide', body: { id, verdict: 'let-go' } }),
        overlay: holdOverlay(id, 'let-go'),
        saved: 'Let go',
        apply: () => { wordsState.OA_SET.set(id, { status: 'abandoned', at: new Date().toISOString() }); oaPaint(); redrawNow(); redraw(); },
        undo: () => { wordsState.OA_SET.delete(id); oaPaint(); },
        onOk: () => { later(loadFleet); },
        errId: `${pre}oa-${qid}-${id}`,
      });
      return;
    }
    // Answer: the pick and the words, posted on the first press (kit-313)
    const btn = ev.target.closest('[data-answer]');
    if (btn) {
      const id = btn.dataset.answer;
      const { card, errId } = qcardOf(btn);
      const note = ((card as Loose)?.querySelector('textarea[data-q]')?.value ?? '').trim();
      // what is sent is the radio shown: this card's checked radio, none when none is checked; only a card with no
      // radios reads the page's memory of the pick. "Something else" is no pick: the words alone
      const radios = (card as Loose)?.querySelectorAll('input[data-pick]') ?? [];
      const shown = radios.length ? ([...radios].find((r: Loose) => r.checked)?.value ?? '') : (wordsState.picks[id] ?? '');
      const picked = shown && shown !== '__other' ? shown : '';
      const answer = picked ? (note ? `${picked} — ${note}` : picked) : note;
      const err = $(`e-${errId}`);
      // the files dropped into the note go with it, or alone; none while one is uploading or refused
      const s = sendable(`q:${id}`);
      if ((s as Loose).why) { if (err) err.textContent = (s as Loose).why; return; }
      const files = (s as Loose).files;
      if (!answer && !files.length) { if (err) err.textContent = 'Pick a choice or write an answer.'; return; }
      if (err) err.textContent = '';
      const goalId = btn.dataset.goalAsk;
      const qv = (shell.DATA as Loose).questions.find((x: Loose) => x.id === id);
      // a card with choices sends the owner's words and their pick apart (qApart); so does an owner-action's
      // card with Done or Can't right now picked (kit-1694), its note alone the words
      const apart = qApart(qv) || (isOa(qv) && !!picked);
      // Done on an owner-action whose named records aren't all done: never an answer, however often it is
      // pressed. Each unchanged record says so, and the line above Send says what to do instead.
      if (isOa(qv) && picked === 'Done') {
        const open = oaOpen(qv);
        if ((open as Loose).length) { wordsState.NOT_DONE.set(id, open); oaPaint(); return; }
      }
      if (wordsState.NOT_DONE.delete(id)) oaPaint();
      if (goalId && !Object.hasOwn(wordsState.GOAL_VERDICTS, picked)) { if (err) err.textContent = 'Choose Approve, Refine or Let go.'; return; }
      if (goalId && picked === 'Refine' && !note) { if (err) err.textContent = 'Say in the notes what should change.'; return; }
      const auto = (card as Loose)?.querySelector('input[data-auto]:checked')?.value;
      const asRule = (card as Loose)?.querySelector('input[data-rulebox]')?.checked;
      if (asRule && !note && !picked) { if (err) err.textContent = 'Pick an answer or write the rule in the note to keep it as a standing rule.'; return; }
      // the note is the rule's wording; without one, the chosen answer is the standing answer to questions like this.
      // A rule is at most 600 characters, and the kit keeps 600 bytes for it beside a long pick: one built
      // past that names the question and cuts the pick and the question, so the rule is never lost
      if (asRule && note && note.length > Q_RULE_MAX) { if (err) err.textContent = `${qTooLong('A standing rule', note.length, Q_RULE_MAX)} Or untick the rule: the answer itself holds up to ${qNum(Q_WORDS_MAX)}.`; return; }
      // what the press sends, counted as the card's count counts it (qSentWords)
      const sentWords = qSentWords(qv, note, picked, goalId);
      if (sentWords.length > Q_WORDS_MAX) { if (err) err.textContent = qTooLong(goalId ? 'The notes' : 'That answer', sentWords.length, Q_WORDS_MAX); return; }
      const qText = qv?.question || '';
      const utf8 = (x: string) => new TextEncoder().encode(x).length;
      const cutTo = (x: string, max: number) => { let o = ''; for (const c of x) { if (utf8(o + c) > max - 3) return `${o.trimEnd()}…`; o += c; } return o; };
      const ruleOf = () => { const whole = `${picked}: the standing answer to questions like “${qText}”`; return utf8(whole) <= 600 ? whole : `The answer picked on ${id} (“${cutTo(picked, 250)}”): the standing answer to questions like “${cutTo(qText, 200)}”`; };
      const rule = asRule ? (note || ruleOf()) : undefined;
      const seen = seenHash(id);
      // files alone: the card says what the server records (no pick, and no words of the owner's)
      answerPress(id, card, errId, goalId ? picked + (note ? ` — ${note}` : '') : answer || filesWords(files.length), () => (goalId
        ? { action: 'goal-decide', body: { id: goalId, verdict: (wordsState.GOAL_VERDICTS as Loose)[picked], notes: note || undefined, ...(files.length ? { files } : {}) } }
        : { action: 'answer', body: { id, answer: apart ? note : answer, ...(apart ? { choice: picked || null } : {}), autonomy: auto ? Number(auto) : undefined, rule: rule || undefined, seen, ...(files.length ? { files } : {}) } }), goalId ? { plain: GOAL_REFUSAL, files } : { files });
      return;
    }
    // Keep it / Retire it on the Inbox's lesson card (a peek's Retire it starts a thread: kit-88 spec §2.3)
    const know = ev.target.closest('[data-know]');
    if (know) {
      const kid = know.dataset.know, status = know.dataset.status;
      const noteEl = document.querySelector(`textarea[data-know-note="${CSS.escape(kid)}"]`);
      const typed = (noteEl as Loose)?.value ?? '';
      const note = status === 'accepted' ? typed.replace(/\s+/g, ' ').trim() : '';
      // the files dropped into its box go with Keep it or Retire it (kit-722); none while one is uploading or refused
      const s = sendable(`know:${kid}`);
      if (s.why) { const e = $(`e-${kid}`); if (e) e.textContent = s.why; return; }
      const files = s.files;
      let taken: Loose = null;
      // the lesson leaves the Inbox at once, and stays out until the data says it is kept or retired
      const pending = (k: Loose) => k.id === kid && k.status === 'candidate';
      press(`k:${kid}`, {
        build: () => ({ action: 'knowledge', body: { id: kid, status, ...(note ? { note } : {}), ...(files.length ? { files } : {}) } }),
        overlay: { data: (d: Loose) => ({ ...d, ooda: { ...d.ooda, knowledge: d.ooda.knowledge.filter((k: Loose) => !pending(k)) } }), agrees: (raw: Loose) => !raw.ooda.knowledge.some(pending) },
        apply: () => { shell.drafts[`know:${kid}`] = typed; if (files.length) taken = takeAttach(`know:${kid}`); know.closest('.card')?.remove(); },
        undo: () => { putAttach(`know:${kid}`, taken); taken = null; },
        onOk: () => { taken = null; delete shell.drafts[`know:${kid}`]; },
        errId: kid,
      });
      return;
    }
    const corr = ev.target.closest('[data-correct]');
    if (corr) {
      const form = document.querySelector<Loose>(`[data-correct-form="${corr.dataset.correct}"]`);
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector('textarea[data-reason]').focus();
      return;
    }
    // round 14: a chip in a detail card's box: one pick per box
    const dqChip = ev.target.closest('input[data-dq-chip]');
    if (dqChip) {
      for (const el of (dqChip.closest('.dq-chips')?.querySelectorAll('input[data-dq-chip]') ?? []) as Loose) el.closest('.choice')?.classList.toggle('picked', el.checked);
      const e = $(`e-${dqChip.dataset.dqChip}`); if (e) e.textContent = '';
      return;
    }
    const over = ev.target.closest('[data-overrule-send]');
    if (over) {
      const id = over.dataset.overruleSend;
      // a detail question closed unanswered: a late answer, nothing overruled (round 10)
      const late = over.dataset.lateAnswer === '1';
      const field = document.querySelector(`textarea[data-overrule="${CSS.escape(id)}"]`);
      // the words as one line, as the input sent them; the files taken with them (none while one is uploading or refused)
      const typed = (field as Loose)?.value ?? '', answer = typed.replace(/[\r\n]+/g, ' ');
      const s = sendable(`ov:${id}`) as Loose;
      if (s.why) { const e = $(`e-${id}`); if (e) e.textContent = s.why; return; }
      const files = s.files;
      // a detail card's box: the chip the owner chose, if any, is their own pick, with any words beside it;
      // with none chosen the words go alone and post no pick (round 15, AC4)
      const chips = [...(over.closest('.card')?.querySelectorAll(`input[data-dq-chip="${CSS.escape(id)}"]`) ?? [])] as Loose;
      const chip = chips.find((r: Loose) => r.checked)?.value ?? '';
      if (chips.length && !chip && !answer.trim() && !files.length) { const e = $(`e-${id}`); if (e) e.textContent = 'Pick an option or write your answer.'; return; }
      const shown = chip ? (answer.trim() ? `${chip} — ${answer.trim()}` : chip) : answer.trim();
      let taken: Loose = null;
      // bound to the question as this page showed it, like every answer
      const seen = ((shell.DATA as Loose)?.ooda?.answered || []).find((x: Loose) => x.id === id)?.hash ?? seenHash(id);
      const row = over.closest('.row-inline');
      // the row leaves at once, and comes back if refused
      press(`q:${id}`, {
        // typed text with no picker: the owner's words alone, never read as a choice; with chips, the chip is the pick
        build: () => ({ action: 'answer', body: { id, answer, choice: chip || null, ...(files.length ? { files } : {}), ...(seen ? { seen } : {}) } }),
        saved: `${late ? 'Your answer is in' : 'Overruled'}: ${shown || filesWords(files.length)}`,
        apply: () => {
          if (files.length) taken = takeAttach(`ov:${id}`);
          if (row) row.hidden = true;
        },
        restore: () => {
          const f = document.querySelector(`textarea[data-overrule="${CSS.escape(id)}"]`);
          const r = f?.closest('.row-inline') ?? row;
          if (r) r.hidden = false;
          if (f) (f as Loose).value = typed;
          putAttach(`ov:${id}`, taken);
          taken = null;
        },
        errId: id,
      });
      return;
    }
    const send = ev.target.closest('[data-correct-send]');
    if (send) {
      const id = send.dataset.correctSend;
      const typed = document.querySelector<Loose>(`textarea[data-reason="${id}"]`).value, reason = typed.replace(/[\r\n]+/g, ' ');
      // the Decide feed's forms are keyed dec:<id>, so a call listed in both feeds has two
      // a goal's impact (keyed imp:<id>) goes with the value the owner gives it
      const level = (document.querySelector(`select[data-impact="${id}"]`) as Loose)?.value;
      const form = send.closest(`[data-correct-form]`) ?? document.querySelector(`[data-correct-form="${CSS.escape(id)}"]`);
      // the files dropped into its box go with it (kit-722); none while one is uploading or refused
      const s = sendable(`c:${id}`);
      if (s.why) { const e = $(`e-${id}`); if (e) e.textContent = s.why; return; }
      const files = s.files;
      let taken: Loose = null;
      press(`correct:${id}`, {
        build: () => ({ action: 'correct', body: { id: id.replace(/^(dec|imp):/, ''), reason, ...(level ? { impact: Number(level) } : {}), ...(files.length ? { files } : {}) } }),
        undo: () => { putAttach(`c:${id}`, taken); taken = null; },
        onOk: () => { taken = null; },
        apply: () => { if (files.length) taken = takeAttach(`c:${id}`); if (form) form.hidden = true; },
        saved: 'Correction sent',
        restore: () => {
          const f = document.querySelector(`[data-correct-form="${CSS.escape(id)}"]`);
          if (f) { (f as Loose).hidden = false; const r = f.querySelector(`textarea[data-reason="${CSS.escape(id)}"]`); if (r) (r as Loose).value = typed; }
        },
        errId: id,
      });
      return;
    }
  });
  /* click-actions end */
  document.addEventListener('click', (e: Loose) => {
    const a = viewer() && e.target.closest?.('a[href^="#"]:not([href^="#talk/"])');
    if (!a) return;
    e.preventDefault();
    const h = a.getAttribute('href');
    window.open(`/${h}`, '_blank', 'noopener,noreferrer');
  });
  if (viewer()) viewerBoot();
  else { later(loadSchemaDocs); load(); setInterval(load, POLL_MS); }
  // presence, as index.html starts it after the first load, in a viewer tab too (index.html:13047)
  presStart();
  installHubFleet();
}
// index.html's top-level `let PRESSED` (index.html:12451), read by test/dashboard.presses.test.mjs, the
// dashboard.threads-*.test.mjs files, dashboard.loop-goals and supervisor-thread-new
if (typeof window !== 'undefined') Object.defineProperty(window, 'PRESSED', { get: () => PRESSED, set: (v: any) => { PRESSED = v; }, configurable: false });
// index.html's top-level `let loading` (index.html:12512), read by test/pull-refresh.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'loading', { get: () => loading, set: (v: any) => { loading = v; }, configurable: false });
