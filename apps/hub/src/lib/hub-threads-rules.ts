// ----- threads with the operator: the dashboard's thread layer, over the Overview ------------------
// The dock, the pin and the card of a project's dashboard (index.html, "threads"), ported: here every
// thread is with the machine's operator, kept by the hub's server (operator/threads) and typed into
// the operator's session. Hold Shift and click a part of the Overview, or use the dock's Pin, and a
// thread starts about it. What a pin is on is named, never located: a project's root and one of
// OP_PARTS (the kit's OPERATOR_PARTS), so it finds its place again after every redraw. Everything a
// thread holds, the operator's words and the server's own included, goes in as text.
// kit-1011 (ruling m-20261129-230908207): the threads' pure rules, moved from hub.html (H 2574-2583, 2592-2600,
// 2618-2620, 2632-2698, 2789-2791, 3153-3154, 3184 at 91c788ae), statement for statement, in H's order. Their only
// changes are `export ` and the types (`Loose` where H reads server JSON or a pending send). Pure: no import, no
// DOM, nothing run at load but the constants, T_ENC's TextEncoder and T_UNSAFE's RegExp; compiled to
// lib-dist/lib/hub-threads-rules.js. T_UNSAFE and tLine are a copy of hub-overview-alerts.ts's two lines, the same
// text (a lib module imports no other).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
export const OP_PARTS = ['headline', 'summary', 'card', 'name', 'state', 'kit', 'inbox', 'working', 'moved', 'goal', 'progress', 'attention', 'activity', 'fleet'];
export const OP_PART_WORDS: Record<string, string> = { state: 'its state', kit: 'Kit', inbox: 'Inbox', working: 'Working', moved: 'Last moved', goal: 'its goal', progress: 'tickets merged', attention: 'what needs you', activity: 'activity', fleet: 'Run, Drain, Park' };
export const T_TURN_MAX = 2000, T_ENCODED_MAX = 3800, T_TITLE_MAX = 120, T_WAIT_MS = 10 * 60000;
export const T_ENC = new TextEncoder();
export const tBytes = (s: unknown): number => T_ENC.encode(String(s ?? '')).length;
// A message past what one turn holds, in the owner's terms (index.html's tTooLong): how much to cut, and that the words
// are still in the box.
export function tTooLong(text: unknown): string {
  const bytes = tBytes(text), enc = tBytes(JSON.stringify(text)) - 2;
  const cut = Math.max(bytes - T_TURN_MAX, enc - T_ENCODED_MAX);
  return `That message is too long to send: shorten it by about ${cut.toLocaleString('en-US')} characters (fewer if it has accented letters, emoji, quotation marks or line breaks, which take more room). Your text is still in the box; nothing was sent.`;
}
// The room a message takes, of T_TURN_MAX: its bytes, or its record's scaled to the same limit, whichever is fuller.
export const tRoom = (text: unknown): number => Math.max(tBytes(text), Math.ceil((tBytes(JSON.stringify(text)) - 2) * T_TURN_MAX / T_ENCODED_MAX));
export const tCut = (s: unknown, n: number): string => { let o = '', b = 0; for (const c of String(s ?? '')) { const k = T_ENC.encode(c).length; if (b + k > n) break; o += c; b += k; } return o; };
// the kit's UNSAFE_TEXT: what a terminal or a reader's eye acts on (a control, a bidi override)
export const T_UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
export const tLine = (s: unknown, n: number): string => { const x = String(s ?? '').replace(T_UNSAFE, ' ').replace(/\s+/g, ' ').trim(); const c = x.slice(0, n); return /[\ud800-\udbff]$/.test(c) ? c.slice(0, -1) : c; };
export const when = (iso: string): string => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// A thread as the page uses it, from whatever answered: anything not shaped like one is left out.
export function tThread(x: Loose): Loose {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || typeof x.created_at !== 'string' || !Array.isArray(x.turns)) return null;
  const s = x.subject && typeof x.subject === 'object' && x.subject.kind === 'overview' && x.subject.anchor && OP_PARTS.includes(x.subject.anchor.selector) ? { root: typeof x.subject.root === 'string' ? x.subject.root : null, name: typeof x.subject.name === 'string' ? x.subject.name : null, selector: x.subject.anchor.selector, label: typeof x.subject.anchor.label === 'string' ? x.subject.anchor.label : '' } : null;
  // person (kit-252): which of the box's people said an owner turn, as the server kept it
  const turns = x.turns.filter((u: Loose) => u && typeof u.at === 'string' && typeof u.text === 'string').map((u: Loose) => ({ id: String(u.id ?? ''), by: u.by === 'owner' ? 'owner' : 'operator', at: u.at, text: u.text, ...(typeof u.signed === 'boolean' ? { signed: u.signed, unsigned: !u.signed } : {}), ...(u.by === 'owner' && u.person && typeof u.person.id === 'string' && u.person.id && typeof u.person.name === 'string' && u.person.name ? { person: { id: u.person.id, name: u.person.name } } : {}) }));
  // signed: on a box, whether the box's gateway signed it (the thread's title and subject, each owner turn)
  return { id: x.id, title: String(x.title ?? ''), subject: s, status: x.status === 'closed' ? 'closed' : 'open', turns, ...(typeof x.signed === 'boolean' ? { signed: x.signed, unsigned: !x.signed } : {}), created_at: x.created_at, closed_at: typeof x.closed_at === 'string' ? x.closed_at : null, activity_at: typeof x.activity_at === 'string' ? x.activity_at : x.created_at };
}
// A subject as the hub's server takes it (the kit's operatorSubjectProblem).
export const tWire = (s: Loose): Loose => (!s ? undefined : { kind: 'overview', ...(s.root ? { root: s.root, name: s.name } : {}), anchor: { selector: s.selector, ...(s.label ? { label: s.label } : {}) } });
export const tKey = (s: Loose): string | null => (!s ? null : `${s.root ?? ''}|${s.selector}|${s.selector === 'attention' ? s.label : ''}`);
export const tWhere = (s: Loose): string => (!s ? 'no subject' : !s.root ? 'the Overview' : `${s.name}${Object.hasOwn(OP_PART_WORDS, s.selector) ? `, ${OP_PART_WORDS[s.selector]}` : ''}`);
// One pin per subject, for open threads: numbered as the dock numbers them (by when each began).
export function tPins(threads: Loose[]): Loose[] {
  const open = threads.filter((t) => t.status === 'open').sort((a, b) => a.created_at.localeCompare(b.created_at));
  const by = new Map<string, Loose>();
  open.forEach((t, i) => { const k = tKey(t.subject); if (!k) return; const g = by.get(k) ?? { key: k, subject: t.subject, n: i + 1, ids: [] }; g.ids.push(t.id); by.set(k, g); });
  return [...by.values()];
}
// Where a card opens: beside what it is about, on whichever side keeps it on screen; a bottom
// sheet under 640 px.
export function tPlace(r: Loose, w: number, h: number, vw: number, vh: number): Loose {
  if (vw < 640) return { sheet: true };
  const gap = 10;
  const left = r.right + gap + w <= vw - 8 ? r.right + gap : Math.max(8, r.left - gap - w);
  const top = Math.min(Math.max(8, r.top), Math.max(8, vh - h - 8));
  return { sheet: false, left: Math.round(left), top: Math.round(top) };
}
// The owner's turn, shown before the server has it, and a thread the owner is starting likewise.
export const tPendingTurn = (text: string, at: string): Loose => ({ id: '', by: 'owner', at, text, pending: true });
export const tPendId = (p: Loose): Loose => p.real ?? p.firstOf?.real ?? p.thread;
// The threads as the owner's presses will leave them: each pending send's turn on its thread (or
// its new thread), and a thread closed or reopened, until the server's threads show it.
export function tOverlay(raw: Loose[], pend: Loose[]): Loose[] {
  const threads = raw.map((t) => ({ ...t, turns: [...t.turns] }));
  for (const p of pend) {
    const id = tPendId(p);
    const t = threads.find((x) => x.id === id);
    if (p.status) { if (t) t.status = p.status; continue; }
    if (t) { if (t.turns.filter((u: Loose) => u.by === 'owner' && u.text === p.turn.text).length <= p.had) { t.turns.push(p.turn); t.status = 'open'; } }
    else if (p.fresh) threads.push({ id, title: p.fresh.title, subject: p.fresh.subject, status: 'open', turns: [p.turn], created_at: p.turn.at, closed_at: null, activity_at: p.turn.at, pending: true });
  }
  return threads;
}
export function tLanded(raw: Loose[], p: Loose): boolean {
  const t = raw.find((x) => x.id === tPendId(p));
  if (!t) return false;
  return p.status ? t.status === p.status : t.turns.filter((u: Loose) => u.by === 'owner' && u.text === p.turn.text).length > p.had;
}
export const tUnread = (t: Loose, seenAt: Loose): boolean => t.turns.some((u: Loose) => u.by === 'operator' && (!seenAt || u.at > seenAt));
// What the operator is at, in the owner's words: for the dock, and under a turn it hasn't taken.
export function tOpWords(op: Loose): { text: string; ok: boolean } {
  if (!op) return { text: '', ok: true };
  const where = op.box ? 'the Terminal tab (window 0)' : `its terminal (tmux attach -t ${op.session})`;
  const st = op.state;
  if (st === 'ready' || st === 'busy') return { text: '', ok: true };
  if (st === 'starting') return { text: 'The operator is starting. It reads what is waiting first.', ok: true };
  if (st === 'missing') return { text: op.box ? 'This box has no operator running (window 0 of its terminal). The boot starts it: restart the box, or start it from the Terminal tab.' : 'No operator is running on this machine. Your first message starts one.', ok: !op.box };
  if (st === 'stopped') return { text: op.box ? 'The operator has exited: its window is at a shell prompt. Start it again from the Terminal tab (window 0).' : 'The operator has exited. Your next message starts it again.', ok: !op.box };
  if (st === 'dialog') return { text: `The operator is waiting at a dialog. Answer it in ${where}.`, ok: false };
  if (st === 'limit') return { text: 'The operator is at a usage limit. It reads what you send once that lifts.', ok: false };
  if (st === 'typing') return { text: 'Something is typed in the operator\'s input, so nothing is typed over it. It reads what you send when it next checks.', ok: false };
  if (st === 'no-answer') return { text: 'tmux did not say what the operator is at, so nothing is typed or started. It reads what you send when it next checks.', ok: false };
  if (st === 'no-tmux') return { text: 'An operator needs tmux, and there is none on this machine.', ok: false };
  return { text: `The operator's session isn't at its prompt (look in ${where}). It reads what you send when it next checks.`, ok: false };
}
// The line under the turns: nothing once the operator has the last word. Else what the send said
// (typed into its session, or only recorded and why); after a reload, or 10 minutes, what is known.
export function tCardState(t: Loose, now: number, said: Loose, op: Loose): string | null {
  const last = t.turns[t.turns.length - 1];
  if (!last || last.by !== 'owner') return null;
  if (last.pending) return 'Sending…';
  const up = ['ready', 'busy'].includes(op?.state);
  if (now - Date.parse(last.at) > T_WAIT_MS) return up ? "The operator hasn't replied yet." : tOpWords(op).text || 'Sent; the operator will read it when it next checks.';
  if (said === true) return 'Sent.';
  if (typeof said === 'string' && said) return `${said.charAt(0).toUpperCase()}${said.slice(1)}.`;
  return up ? 'Sent.' : tOpWords(op).text || 'Sent; the operator will read it when it next checks.';
}
// The draft is kept in this browser, so a reload or another card keeps it: per thread, and for a
// thread not yet started per subject, let go after 7 days.
export const tlDraftKey = (key: string): string => `devteam.hub.thread.draft.${key}`;
// When the owner last looked at each thread, in this browser only: the dock's dot is a reply since.
export const TL_SEEN = 'devteam.hub.thread.seen';
export const TL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
