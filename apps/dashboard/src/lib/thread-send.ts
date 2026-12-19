// kit-1005: tlSend, a thread's send (index.html's thread lines), alone in its lib module: kit-1003's ported cases
// slice `function tlSend(` from the one lib-dist/lib/ module that holds it (ruling m-20261128-085239616-supervisor).
// It imports nothing: each name it reads from another module is a binding views/thread/wire.ts sets once
// (wireThreadSend), but flash@1's unflash, which it reaches through the window (kit-1483, below).
// kit-1128: kit-715's adopt (36c3fc12, index.html:11658-11660): a draft in a question's view becomes its thread in the
// URL beside the view's i; qvRef (threads-panel's views/threads-panel/question.ts) is a binding wireThreadSend sets.
// kit-1758: the Send id and the turn shown (#830), the too-long words (#967), the note a slow Send leaves (#1295) and the
// spot given back (#1216). The answering chip's calls (tlChip ... tlChipSent) and the marked turn's (headU, uDrop) are
// views/thread-parts' stubs, wired like the rest.
// kit-1804: #1353's adoption: a threads read that shows a new thread's first turn names it before its command answers
// (p.adopt, called by threads-panel's tlRelay), and a Send so shown is saved whatever its answer does (press's landed).
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// the bindings wireThreadSend sets: each starts as nothing, so a call before the wiring fails as a stub's does
// flash@1's unflash, looked up on window at each call as index.html's one script calls its global (kit-1103's rule;
// a lib module imports no view code, kit-1005): a refused new thread's flash goes once its words go through (kit-732)
const unflash = (...a: Loose[]) => (window as Loose).unflash(...a);
let filesWords: Loose = undefined, lsDel: Loose = undefined, moveAttach: Loose = undefined, press: Loose = undefined, putAttach: Loose = undefined, sendable: Loose = undefined, tBytes: Loose = undefined, tHad: Loose = undefined, tLine: Loose = undefined, tPendId: Loose = undefined, tPendingTurn: Loose = undefined, takeAttach: Loose = undefined, threadState: Loose = {}, threadsCoreState: Loose = {}, threadsPanelState: Loose = {}, tlBytes: Loose = undefined, tlDraftKey: Loose = undefined, tlDraftSet: Loose = undefined, tlDraw: Loose = undefined, tlEl: Loose = undefined, tlRefresh: Loose = undefined, tlRelay: Loose = undefined, tsFrame: Loose = undefined, viewerState: Loose = {}, qvRef: Loose = undefined;
let tShown: Loose = undefined, tClientId: Loose = undefined, tTooLong: Loose = undefined, tlChip: Loose = undefined, tAnswering: Loose = undefined, tlChipHeld: Loose = undefined, tlChipMove: Loose = undefined, tlChipBack: Loose = undefined, tlChipSent: Loose = undefined, headU: Loose = undefined, uDrop: Loose = undefined;
const WIRED = new Set(['filesWords', 'lsDel', 'moveAttach', 'press', 'putAttach', 'sendable', 'tBytes', 'tHad', 'tLine', 'tPendId', 'tPendingTurn', 'takeAttach', 'threadState', 'threadsCoreState', 'threadsPanelState', 'tlBytes', 'tlDraftKey', 'tlDraftSet', 'tlDraw', 'tlEl', 'tlRefresh', 'tlRelay', 'tsFrame', 'viewerState', 'qvRef', 'tShown', 'tClientId', 'tTooLong', 'tlChip', 'tAnswering', 'tlChipHeld', 'tlChipMove', 'tlChipBack', 'tlChipSent', 'headU', 'uDrop']);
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
  if (Object.hasOwn(w, 'tShown')) tShown = w.tShown;
  if (Object.hasOwn(w, 'tClientId')) tClientId = w.tClientId;
  if (Object.hasOwn(w, 'tTooLong')) tTooLong = w.tTooLong;
  if (Object.hasOwn(w, 'tlChip')) tlChip = w.tlChip;
  if (Object.hasOwn(w, 'tAnswering')) tAnswering = w.tAnswering;
  if (Object.hasOwn(w, 'tlChipHeld')) tlChipHeld = w.tlChipHeld;
  if (Object.hasOwn(w, 'tlChipMove')) tlChipMove = w.tlChipMove;
  if (Object.hasOwn(w, 'tlChipBack')) tlChipBack = w.tlChipBack;
  if (Object.hasOwn(w, 'tlChipSent')) tlChipSent = w.tlChipSent;
  if (Object.hasOwn(w, 'headU')) headU = w.headU;
  if (Object.hasOwn(w, 'uDrop')) uDrop = w.uDrop;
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
  if (tBytes(text) > threadsCoreState.T_TURN_MAX) { err.textContent = tTooLong(text); return; }
  if (tBytes(JSON.stringify(text)) - 2 > threadsCoreState.T_ENCODED_MAX) { err.textContent = tTooLong(text); return; }
  const draft = threadsPanelState.TL.draft;
  // the turn is in the card at once; a new thread opens with it, under an id of the page's own until
  // the server names it. A second Send waits for the first, and by then knows that name.
  // a thread the server has named is real, though the threads read may not show it yet; one still
  // being started is the first Send's, and this one says into it once that one has its name
  const named = t && !String(t.id).startsWith('pending-');
  // the pending turn's words are what the server will record (files alone: "1 file dropped"), so it lands on
  // the server's turn once (tLanded, tOverlay); the words sent are as typed, empty for files alone
  const words = text || filesWords(files.length);
  // the newest turn this view shows, as the Send was pressed: the server binds the words against it
  // and the question the compose box's chip showed (fix 16), unless the owner dismissed it: what the words answer
  const chip = t && !named ? null : tlChip(t);
  // fix 19 (final N's minor): the page's id for this Send; the same words sent again after a failure carry the same
  // one, so a Send the server took before the network failed gives back its turn instead of a second
  // (round 20: and the same question picked; the server refuses an id sent with other words or another pick)
  // (round 21, final Q's N1 and N2: and the same files, and for a new thread the same card: its draft's key and
  // subject, so a Yes typed into another card's new thread is a Send of its own; the server binds both too)
  const rk = t ? `${t.id}|${JSON.stringify(named && !resolved && threadsPanelState.TL.spot?.thread === t.id ? threadsPanelState.TL.spot.subject : null)}` : `new|${key ?? ''}|${JSON.stringify(draft?.subject ?? null)}`;
  const pick = tAnswering(chip).answering ?? null;
  const fk = JSON.stringify(files.map((f: Loose) => [f?.name ?? '', f?.path ?? '', f?.bytes ?? null]));
  const client = threadsPanelState.TL.retry && threadsPanelState.TL.retry.key === rk && threadsPanelState.TL.retry.text === text && threadsPanelState.TL.retry.pick === pick && threadsPanelState.TL.retry.files === fk ? threadsPanelState.TL.retry.client : tClientId();
  threadsPanelState.TL.retry = null;
  // IT-2: the spot chip's, on a say into this thread: the turn's spot, taken off the chip once sent
  const spot = named && !resolved && threadsPanelState.TL.spot?.thread === t.id ? threadsPanelState.TL.spot.subject : null;
  const sent = { ...(files.length ? { files } : {}), ...(named ? tShown(t) : {}), ...tAnswering(chip), ...(spot ? { spot } : {}), client };
  const p: Loose = { thread: t ? t.id : `pending-${++threadsPanelState.tlFresh}`, real: named ? t.id : null, turn: tPendingTurn(words, new Date().toISOString(), files), had: t ? tHad(t, words) : 0, fresh: t ? null : { title: draft?.title || tLine(text || files[0].name, threadsCoreState.T_TITLE_MAX), subject: draft?.subject || null }, confirmed: false, client };
  if (t && !named) p.firstOf = threadsPanelState.TL.pend.find((x: Loose) => x.fresh && tPendId(x) === t.id);
  // a new note on the artifact shown goes with the frame it was made in (kit-145), within the server's bounds (kit-147)
  const on = p.fresh?.subject, f = on?.kind === 'artifact' && viewerState.TS.kind === 'artifact' && viewerState.TS.slug === on.slug && viewerState.TS.at === on.at && viewerState.TS.path === (on.path || 'index.html').split('#')[0] ? tsFrame() : null;
  const within = (n: Loose, lo: Loose, hi: Loose) => Math.min(hi, Math.max(lo, Math.round(n)));
  const frame = f ? { frame: { w: within(f.clientWidth, 320, 3840), h: within(f.clientHeight, 240, 2160), hash: viewerState.TS.hash ?? '' } } : {};
  let taken: Loose = null;
  // kit-1614 E2: a Send on its way past 5 s says how long, in the note under the composer, while the card is its
  // thread's and it is the oldest of that thread's Sends still on their way; gone once the server answers
  const SLOW = 'Still sending: ';
  const tick = () => {
    const el = tlEl('e-tl'), card = tlEl('tl-card');
    if (!el || !card || card.hidden || (card.dataset.key !== p.thread && card.dataset.key !== p.real)) return;
    if (threadsPanelState.TL.pend.find((x: Loose) => !x.confirmed && x.turn && tPendId(x) === tPendId(p)) !== p) return;
    const s = Math.floor((Date.now() - p.since) / 1000);
    if (s < 5 || (el.textContent && !el.textContent.startsWith(SLOW))) return;
    el.textContent = `${SLOW}${s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`} so far. The server hasn't answered yet.`;
  };
  const untick = () => { if (!p.tick) return; clearInterval(p.tick); p.tick = 0; const el = tlEl('e-tl'); if (el?.textContent.startsWith(SLOW)) el.textContent = ''; };
  // the server named the thread (p.real): what was kept under the page's own id goes to it, once; by the command's
  // answer (onOk), or for a new thread by a threads read that shows it first (tlAdoptStarted, p.adopt)
  const toReal = () => {
    // files dropped while the thread was being started go on with it, under its id (the box's key too)
    if (p.real && p.real !== p.thread) moveAttach(`tl:${p.thread}`, `tl:${p.real}`);
    // and its chip state (a dismissal, final J J5) to its id
    if (p.real && p.real !== p.thread) tlChipMove(p.thread, p.real);
    if (threadsPanelState.TL.open === p.thread && p.real !== p.thread) {
      threadsPanelState.TL.open = p.real;
      // the card is this thread's under its id now, as it is: words typed since Send (kept under the pending
      // key) carry over, and the composer keeps them, its caret and the focus (kit-89 spec §4)
      const card = tlEl('tl-card');
      if (card.dataset.key === p.thread) { const words = tlEl('tl-c-text')?.value ?? ''; card.dataset.key = p.real; lsDel(tlDraftKey(p.thread)); if (words) tlDraftSet(p.real, words); }
    }
    if (threadState.TH.adopt === p.thread) threadState.TH.adopt = p.real;
  };
  // the server's threads show the new thread, its first turn with this Send's id: its words are saved, so the note goes
  if (!t) p.adopt = (id: Loose) => { untick(); p.real = id; p.landed = true; toReal(); };
  press(`tl:${p.thread}`, {
    build: () => {
      // a new thread's Send starts it, though a read named it already (p.adopt): sent again with the same id, the server
      // answers with the thread it started (already taken), never a turn of its own
      const id = p.fresh ? null : p.real ?? p.firstOf?.real ?? null;
      // the first words were refused, so there is no thread to say this into
      if (!id && p.firstOf) throw new Error("the thread wasn't started (its first words weren't saved), so this wasn't sent either");
      if (id) { p.real = id; return { action: resolved ? 'thread-reopen' : 'thread-say', body: { id, text, ...sent } }; }
      return { action: 'thread-new', body: { title: p.fresh.title, subject: p.fresh.subject || undefined, text, ...frame, ...sent } };
    },
    // the read showed this Send's turn: saved, whatever its answer does on the way back
    landed: () => !!p.landed,
    // a Send refused before it went: the first Send, by its id, is its root cause, kept with it
    report: () => ({ action: resolved ? 'thread-reopen' : 'thread-say', id: p.thread, client, cause: p.firstOf?.client, said: p.firstOf ? 'start' : 'page' }),
    apply: () => {
      threadsPanelState.TL.pend.push(p);
      if (files.length) taken = takeAttach(`tl:${key}`);
      err.textContent = '';
      p.since = Date.now();
      if (typeof setInterval === 'function') p.tick = setInterval(tick, 1000);
      lsDel(tlDraftKey(key));
      ta.value = '';
      tlBytes();
      // fix 18 (final K F3): the chip is held while the words are on their way, spent only once the server takes
      // them; a new thread's chip state goes with it to its pending id
      tlChipHeld(t, chip);
      // IT-2: the spot goes with these words; a refused send gives it back (undo)
      if (spot) threadsPanelState.TL.spot = null;
      if (!t) tlChipMove('new', p.thread);
      if (!t) { threadsPanelState.TL.draft = null; threadsPanelState.TL.open = p.thread; threadsPanelState.TL.openAt = threadsPanelState.TL.seq; }
      // a + draft in the panel becomes its thread in the URL once the threads have it (thAdopt); so does a draft in a
      // question's view (its Ask's, or one about it started while the view is open), beside the view's i (kit-715)
      if (!t && (!draft?.subject || draft.ask || (!!threadState.TH.i && qvRef(draft.subject) === threadState.TH.i))) threadState.TH.adopt = p.thread;
      // a reply moves the thread on from the turn the head named (kit-270): u dropped, in place
      if (headU()) uDrop();
      tlRelay();
      tlDraw();
    },
    undo: () => {
      untick();
      // a refused send gives the chip back with the words (final K F3): a new thread's state back under new
      if (!t) tlChipMove(p.thread, 'new');
      tlChipBack(t ? t.id : 'new');
      if (spot && !threadsPanelState.TL.spot) threadsPanelState.TL.spot = { thread: t.id, subject: spot, has: null };
      threadsPanelState.TL.retry = { key: rk, text, client, pick, files: fk };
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
      untick();
      p.confirmed = true;
      taken = null;
      // a new thread's earlier refused try was keyed by its own pending id: its words went through now
      if (!t) unflash('press:tl:pending-*');
      // (no answer: a failure after a read showed the Send saved, press's landed)
      if (!p.real) p.real = String(out?.out || '').split('\n')[0].trim();
      toReal();
      // the server took the words: the chip they carried is spent (the button's), held until its read shows them
      tlChipSent(t ? t.id : p.real, chip);
      // a session's (kit-109) first: sent to, held, or not typed, naming it; one expression, as kit-104's reads it
      if (out) threadsPanelState.TL.typed[p.real] = ((said: Loose, m?: Loose) => ((m = /(^|\n)sent to ((?:the agent on|the planner for) [^\n]+|this thread's agent)/.exec(said)) ? { session: 'typed', who: m[2] } : (m = /(^|\n)held for (this thread's agent): it is (starting|at work)/.exec(said)) ? { session: m[3] === 'starting' ? 'starting' : 'busy', who: m[2] } : (m = /(^|\n)waits for (this thread's agent): /.exec(said)) ? { session: 'waits', who: m[2] } : (m = /(^|\n)not delivered: (this thread's agent) couldn't start/.exec(said)) ? { session: 'failed', who: m[2] } : (m = /(^|\n)recorded and held: [^\n]*?((?:the agent on|the planner for) [^\n]*?|this thread's agent)'s terminal/.exec(said)) ? { session: 'held', who: m[2] } : (m = /(^|\n)not delivered: ((?:the agent on|the planner for) [^\n]*?|this thread's agent)'s terminal didn't take it/.exec(said)) ? { session: 'missed', who: m[2] } : null))(String(out.out || '')) ?? (/(^|\n)(recorded and held: the responder's|not delivered to the responder)/.test(out.out || '') ? 'responder-late' : /(^|\n)sent to the responder/.test(out.out || '') ? 'responder' : /(^|\n)the responder is busy/.test(out.out || '') ? 'queued' : /(^|\n)recorded and held/.test(out.out || '') ? 'held' : /supervisor's pane/.test(out.out || ''));
      tlRelay();
      tlRefresh();
    },
    // round 20: the server refused this Send's id as already used for other words or another pick: the next Send
    // makes a new one (the refusal is the "Not saved" flash, as any other)
    onError: (error: Loose) => {
      if (/this Send id was already used/.test(String(error))) threadsPanelState.TL.retry = null;
    },
    errId: 'tl',
    // kit-1614 E1: a Send queued behind a new thread's first Send flashes under a key of its own, so its refusal never
    // replaces the first's reason (press:tl:pending-* still clears both once the thread starts)
    ...(p.firstOf ? { flashKey: `press:tl:${p.thread}:then` } : {}),
    // Open: the words, put back in the composer
    open: () => { const c = tlEl('tl-c-text'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); } },
    // its card says "Sent." itself
    saved: false,
  });
}
