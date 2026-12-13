// kit-1005: tlSend, a thread's send (index.html's thread lines), alone in its lib module: kit-1003's ported cases
// slice `function tlSend(` from the one lib-dist/lib/ module that holds it (ruling m-20261128-085239616-supervisor).
// It imports nothing: each name it reads from another module is a binding views/thread/wire.ts sets once
// (wireThreadSend), but flash@1's unflash, which it reaches through the window (kit-1483, below).
// kit-1128: kit-715's adopt (36c3fc12, index.html:11658-11660): a draft in a question's view becomes its thread in the
// URL beside the view's i; qvRef (threads-panel's views/threads-panel/question.ts) is a binding wireThreadSend sets.
// planner-asks-1 (PR #830, round 21): this port predates the answering chip, the Send id (--client) and --shown, so an
// owner's words sent from this app's thread composer bind to no planner question (the server binds only what a write
// names): the supervisor reads them and asks in the thread when it can't tell. The app does show the server's
// pending_turn (the owner's words sent with a planner question's chip from index.html or a terminal) on the card, as
// words they wrote, not an answer (lib/data-inbox.ts's qPendingTurn). Porting the chip is a ticket of its own.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// the bindings wireThreadSend sets: each starts as nothing, so a call before the wiring fails as a stub's does
// flash@1's unflash, looked up on window at each call as index.html's one script calls its global (kit-1103's rule;
// a lib module imports no view code, kit-1005): a refused new thread's flash goes once its words go through (kit-732)
const unflash = (...a: Loose[]) => (window as Loose).unflash(...a);
let filesWords: Loose = undefined, lsDel: Loose = undefined, moveAttach: Loose = undefined, press: Loose = undefined, putAttach: Loose = undefined, sendable: Loose = undefined, tBytes: Loose = undefined, tHad: Loose = undefined, tLine: Loose = undefined, tPendId: Loose = undefined, tPendingTurn: Loose = undefined, takeAttach: Loose = undefined, threadState: Loose = {}, threadsCoreState: Loose = {}, threadsPanelState: Loose = {}, tlBytes: Loose = undefined, tlDraftKey: Loose = undefined, tlDraftSet: Loose = undefined, tlDraw: Loose = undefined, tlEl: Loose = undefined, tlRefresh: Loose = undefined, tlRelay: Loose = undefined, tsFrame: Loose = undefined, viewerState: Loose = {}, qvRef: Loose = undefined;
const WIRED = new Set(['filesWords', 'lsDel', 'moveAttach', 'press', 'putAttach', 'sendable', 'tBytes', 'tHad', 'tLine', 'tPendId', 'tPendingTurn', 'takeAttach', 'threadState', 'threadsCoreState', 'threadsPanelState', 'tlBytes', 'tlDraftKey', 'tlDraftSet', 'tlDraw', 'tlEl', 'tlRefresh', 'tlRelay', 'tsFrame', 'viewerState', 'qvRef']);
// each own key of w that names a binding sets it (even to undefined); any other key throws
export function wireThreadSend(w: { [k: string]: Loose }) {
  for (const k of Object.keys(w)) if (!WIRED.has(k)) throw new Error(`thread: ${k} is not a wire key`);
  if (Object.hasOwn(w, 'filesWords')) filesWords = w.filesWords;
  if (Object.hasOwn(w, 'lsDel')) lsDel = w.lsDel;
  if (Object.hasOwn(w, 'moveAttach')) moveAttach = w.moveAttach;
  if (Object.hasOwn(w, 'press')) press = w.press;
  if (Object.hasOwn(w, 'putAttach')) putAttach = w.putAttach;
  if (Object.hasOwn(w, 'sendable')) sendable = w.sendable;
  if (Object.hasOwn(w, 'tBytes')) tBytes = w.tBytes;
  if (Object.hasOwn(w, 'tHad')) tHad = w.tHad;
  if (Object.hasOwn(w, 'tLine')) tLine = w.tLine;
  if (Object.hasOwn(w, 'tPendId')) tPendId = w.tPendId;
  if (Object.hasOwn(w, 'tPendingTurn')) tPendingTurn = w.tPendingTurn;
  if (Object.hasOwn(w, 'takeAttach')) takeAttach = w.takeAttach;
  if (Object.hasOwn(w, 'threadState')) threadState = w.threadState;
  if (Object.hasOwn(w, 'threadsCoreState')) threadsCoreState = w.threadsCoreState;
  if (Object.hasOwn(w, 'threadsPanelState')) threadsPanelState = w.threadsPanelState;
  if (Object.hasOwn(w, 'tlBytes')) tlBytes = w.tlBytes;
  if (Object.hasOwn(w, 'tlDraftKey')) tlDraftKey = w.tlDraftKey;
  if (Object.hasOwn(w, 'tlDraftSet')) tlDraftSet = w.tlDraftSet;
  if (Object.hasOwn(w, 'tlDraw')) tlDraw = w.tlDraw;
  if (Object.hasOwn(w, 'tlEl')) tlEl = w.tlEl;
  if (Object.hasOwn(w, 'tlRefresh')) tlRefresh = w.tlRefresh;
  if (Object.hasOwn(w, 'tlRelay')) tlRelay = w.tlRelay;
  if (Object.hasOwn(w, 'tsFrame')) tsFrame = w.tsFrame;
  if (Object.hasOwn(w, 'viewerState')) viewerState = w.viewerState;
  if (Object.hasOwn(w, 'qvRef')) qvRef = w.qvRef;
}

export function tlSend() {
  const ta = tlEl('tl-c-text');
  const text = ta.value.trim();
  const err = tlEl('e-tl');
  const key = tlEl('tl-card').dataset.key;
  const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
  const resolved = t?.status === 'resolved';
  // the files dropped into the composer go with the words, or alone; none while one is uploading or refused,
  // and none onto a resolved thread (thread reopen takes words only)
  const s = sendable(`tl:${key}`);
  if (s.why) { err.textContent = s.why; return; }
  const files = s.files;
  if (resolved && files.length) { err.textContent = 'Files go on an open thread: press Reopen, then send them.'; return; }
  if (!text && !files.length) return;
  if (tBytes(text) > threadsCoreState.T_TURN_MAX) { err.textContent = `At most ${threadsCoreState.T_TURN_MAX} bytes; this is ${tBytes(text)}. Characters outside plain English take two to four each.`; return; }
  if (tBytes(JSON.stringify(text)) - 2 > threadsCoreState.T_ENCODED_MAX) { err.textContent = 'This has too many quotation marks, backslashes or control characters to keep; shorten it.'; return; }
  const draft = threadsPanelState.TL.draft;
  // the turn is in the card at once; a new thread opens with it, under an id of the page's own until
  // the server names it. A second Send waits for the first, and by then knows that name.
  // a thread the server has named is real, though the threads read may not show it yet; one still
  // being started is the first Send's, and this one says into it once that one has its name
  const named = t && !String(t.id).startsWith('pending-');
  // the pending turn's words are what the server will record (files alone: "1 file dropped"), so it lands on
  // the server's turn once (tLanded, tOverlay); the words sent are as typed, empty for files alone
  const words = text || filesWords(files.length);
  // IT-2 (Pointing): the spot chip's (index.html's TL.spot), on a say into this thread: the turn's spot. This app draws no
  // chip yet (index.html does), so only a spot its page set is sent; taken off once the send is taken
  const spot = named && !resolved && threadsPanelState.TL.spot?.thread === t.id ? threadsPanelState.TL.spot.subject : null;
  const sent = { ...(files.length ? { files } : {}), ...(spot ? { spot } : {}) };
  const p = { thread: t ? t.id : `pending-${++threadsPanelState.tlFresh}`, real: named ? t.id : null, turn: tPendingTurn(words, new Date().toISOString(), files), had: t ? tHad(t, words) : 0, fresh: t ? null : { title: draft?.title || tLine(text || files[0].name, threadsCoreState.T_TITLE_MAX), subject: draft?.subject || null }, confirmed: false };
  if (t && !named) (p as Loose).firstOf = threadsPanelState.TL.pend.find((x: Loose) => x.fresh && tPendId(x) === t.id);
  // a new note on the artifact shown goes with the frame it was made in (kit-145), within the server's bounds (kit-147)
  const on = p.fresh?.subject, f = on?.kind === 'artifact' && viewerState.TS.kind === 'artifact' && viewerState.TS.slug === on.slug && viewerState.TS.at === on.at && viewerState.TS.path === (on.path || 'index.html').split('#')[0] ? tsFrame() : null;
  const within = (n: Loose, lo: Loose, hi: Loose) => Math.min(hi, Math.max(lo, Math.round(n)));
  const frame = f ? { frame: { w: within(f.clientWidth, 320, 3840), h: within(f.clientHeight, 240, 2160), hash: viewerState.TS.hash ?? '' } } : {};
  let taken: Loose = null;
  press(`tl:${p.thread}`, {
    build: () => {
      const id = p.real ?? (p as Loose).firstOf?.real ?? null;
      // the first words were refused, so there is no thread to say this into
      if (!id && (p as Loose).firstOf) throw new Error("the thread wasn't started (its first words weren't saved), so this wasn't sent either");
      if (id) { p.real = id; return { action: resolved ? 'thread-reopen' : 'thread-say', body: { id, text, ...sent } }; }
      return { action: 'thread-new', body: { title: p.fresh!.title, subject: p.fresh!.subject || undefined, text, ...frame, ...sent } };
    },
    apply: () => {
      threadsPanelState.TL.pend.push(p);
      if (spot) threadsPanelState.TL.spot = null;
      if (files.length) taken = takeAttach(`tl:${key}`);
      err.textContent = '';
      lsDel(tlDraftKey(key));
      ta.value = '';
      tlBytes();
      if (!t) { threadsPanelState.TL.draft = null; threadsPanelState.TL.open = p.thread; threadsPanelState.TL.openAt = threadsPanelState.TL.seq; }
      // a + draft in the panel becomes its thread in the URL once the threads have it (thAdopt); so does a draft in a
      // question's view (its Ask's, or one about it started while the view is open), beside the view's i (kit-715)
      if (!t && (!draft?.subject || draft.ask || (!!threadState.TH.i && qvRef(draft.subject) === threadState.TH.i))) threadState.TH.adopt = p.thread;
      tlRelay();
      tlDraw();
    },
    undo: () => {
      if (threadState.TH.adopt === p.thread || (p.real && threadState.TH.adopt === p.real)) threadState.TH.adopt = null;
      threadsPanelState.TL.pend = threadsPanelState.TL.pend.filter((x: Loose) => x !== p);
      if (!t && threadsPanelState.TL.open === p.thread) { threadsPanelState.TL.open = null; threadsPanelState.TL.draft = draft; }
      tlRelay();
      tlDraw();
      const box = tlEl('tl-c-text');
      // after the words an earlier refusal put back, never over them
      if (box && text) { box.value = box.value.trim() ? `${box.value}\n${text}` : text; tlDraftSet(tlEl('tl-card').dataset.key, box.value); tlBytes(); }
      // the files come back with the words, into the box they go to; a new thread's, with any dropped while it
      // was pending (under its pending key) after them. With the card closed (hidden, no key) they go back under
      // the key they were taken from (its thread's id once a pending one was named), where its box will draw them.
      const shown = tlEl('tl-card');
      const home = `tl:${box && shown && !shown.hidden && shown.dataset.key ? shown.dataset.key : key === p.thread && p.real ? p.real : key}`;
      putAttach(home, taken);
      taken = null;
      if (!t) moveAttach(`tl:${p.thread}`, home);
    },
    // the first line of a thread command's output is the id; the second says whether a pane took it
    onOk: (out: Loose) => {
      p.confirmed = true;
      taken = null;
      // a new thread's earlier refused try was keyed by its own pending id: its words went through now
      if (!t) unflash('press:tl:pending-*');
      if (!p.real) p.real = String(out.out || '').split('\n')[0].trim();
      // files dropped while the thread was being started go on with it, under its id (the box's key too)
      if (p.real && p.real !== p.thread) moveAttach(`tl:${p.thread}`, `tl:${p.real}`);
      // a session's (kit-109) first: sent to, held, or not typed, naming it; one expression, as kit-104's reads it
      threadsPanelState.TL.typed[p.real] = ((said: Loose, m?: Loose) => ((m = /(^|\n)sent to ((?:the agent on|the planner for) [^\n]+|this thread's agent)/.exec(said)) ? { session: 'typed', who: m[2] } : (m = /(^|\n)held for (this thread's agent): it is (starting|at work)/.exec(said)) ? { session: m[3] === 'starting' ? 'starting' : 'busy', who: m[2] } : (m = /(^|\n)waits for (this thread's agent): /.exec(said)) ? { session: 'waits', who: m[2] } : (m = /(^|\n)not delivered: (this thread's agent) couldn't start/.exec(said)) ? { session: 'failed', who: m[2] } : (m = /(^|\n)recorded and held: [^\n]*?((?:the agent on|the planner for) [^\n]*?|this thread's agent)'s terminal/.exec(said)) ? { session: 'held', who: m[2] } : (m = /(^|\n)not delivered: ((?:the agent on|the planner for) [^\n]*?|this thread's agent)'s terminal didn't take it/.exec(said)) ? { session: 'missed', who: m[2] } : null))(String(out.out || '')) ?? (/(^|\n)(recorded and held: the responder's|not delivered to the responder)/.test(out.out || '') ? 'responder-late' : /(^|\n)sent to the responder/.test(out.out || '') ? 'responder' : /(^|\n)the responder is busy/.test(out.out || '') ? 'queued' : /(^|\n)recorded and held/.test(out.out || '') ? 'held' : /supervisor's pane/.test(out.out || ''));
      if (threadsPanelState.TL.open === p.thread && p.real !== p.thread) {
        threadsPanelState.TL.open = p.real;
        // the card is this thread's under its id now, as it is: words typed since Send (kept under the pending
        // key) carry over, and the composer keeps them, its caret and the focus (kit-89 spec §4)
        const card = tlEl('tl-card');
        if (card.dataset.key === p.thread) { const words = tlEl('tl-c-text')?.value ?? ''; card.dataset.key = p.real; lsDel(tlDraftKey(p.thread)); if (words) tlDraftSet(p.real, words); }
      }
      if (threadState.TH.adopt === p.thread) threadState.TH.adopt = p.real;
      tlRelay();
      tlRefresh();
    },
    errId: 'tl',
    // Open: the words, put back in the composer
    open: () => { const c = tlEl('tl-c-text'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); } },
    // its card says "Sent." itself
    saved: false,
  });
}
