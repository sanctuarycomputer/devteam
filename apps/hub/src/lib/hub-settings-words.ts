// kit-1010: the words and rules of the hub's Settings, sign-in methods and People (hub.html 2089-2091,
// 2174, 2223, 2234, 2249-2250, 2278, 2285-2299, 2395, 2397, 2436-2449, 2460-2465, 2515), moved as they are.
// Compiled to lib-dist/lib/hub-settings-words.js and unit-tested on Node against the old page's own lines.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- people, methods and notices are the box's JSON
type Loose = any;

export const OA_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const oaDMon = (iso: unknown): string => { const t = Date.parse((iso as string) ?? ''); if (!(t > 0)) return ''; const d = new Date(t); return `${d.getDate()} ${OA_MONTHS[d.getMonth()]}`; };
export const oaTypeName = (type: unknown): string => (type === 'passkey' ? 'Passkey' : String(type));

export const OA_WORDS: Record<string, string> = { rename: 'Rename', relink: 'Send a new link', revoke: 'Revoke the link', remove: 'Remove' };
// A menu item's label, by the row: Make full on a View member and Make view only on a Full one,
// Make admin or Take Admin away by their role, Make owner, and Leave this box on your own row.
export const oaWord = (x: Loose, a: string): string | null => (a === 'level' ? (x.level === 'view' ? 'Make full' : 'Make view only')
  : a === 'role' ? (x.role === 'admin' ? 'Take Admin away' : 'Make admin')
  : a === 'transfer' ? 'Make owner'
  : a === 'remove' && x.you ? 'Leave this box'
  : OA_WORDS[a] ?? null);
export const OA_INTRO = {
  owner: 'Everyone here sees everything on this box. Full people can also change anything but People. Admins move members between Full and View only, and rename or remove people; only you invite, make admins or hand the box over. For someone who must not see the rest, set up a box of their own.',
  admin: "You're an admin: you can move members between Full and View only, and rename or remove members and other admins. Only the owner invites, makes admins or hands the box over, and nobody changes the owner's row.",
};
export const oaFirst = (name: unknown): string => String(name).trim().split(/\s+/)[0];
export const oaInitials = (name: unknown): string => String(name).trim().split(/\s+/).map((w) => [...w][0] ?? '').slice(0, 2).join('').toUpperCase();
export const oaPending = (x: Loose): boolean => x.role !== 'owner' && x.methods === 0;

// A refusal's code that also reloads the list and closes what was open (hub.html 2395)
export const RELOAD_CODES = ['stale', 'not-allowed', 'not-joined', 'link-outstanding', 'no-passkey', 'restart-first'];
export const OA_NAME_WORDS: Record<string, string> = { 'bad-name': 'A name is needed.', 'name-taken': 'Someone here already has that name.' };
// the invite box's words for a name's refusals (hub.html 2515)
export const INVITE_NAME_WORDS: Record<string, string> = { 'bad-name': 'Give them a name, so you can tell people apart here.', 'name-taken': 'Someone here already has that name.' };

// the gateway refuses these too; the hub says so in the mock's words before sending anything (hub.html 2249-2250)
export function removeRefusal(methods: Loose[], owner: boolean, m: Loose): string | null {
  if (owner && m.type === 'passkey' && methods.filter((x) => x.type === 'passkey').length < 2) return "Your last passkey can't be removed: the box would look unclaimed. Add another first";
  if (methods.length < 2) return "Your last sign-in method can't be removed; add another first";
  return null;
}

// the newest method-added notice this device hasn't said OK to (notices come oldest first; hub.html 2223)
export const newestNotice = (notices: Loose[], ok: string): Loose | undefined => notices.filter((x) => x?.kind === 'method-added' && typeof x.at === 'string' && x.at > ok).pop();
// a method a new link added: a notice of its type and label within a minute of it (hub.html 2234)
export const addedByLink = (notices: Loose[], m: Loose): boolean => notices.some((x) => x?.kind === 'method-added' && x.type === m.type && x.label === m.label && Math.abs(Date.parse(x.at) - Date.parse(m.added_at)) <= 60000);

// People's address from box.json: an owner's or an admin's, at this page's own origin, else none (hub.html 2174)
export function peopleOf(role: string | null, people: unknown, href: string, origin: string): string | null {
  if (role && role !== 'member' && typeof people === 'string') { try { const u = new URL(people, href); if (u.origin === origin) return u.href; } catch { /* not a URL: no People */ } }
  return null;
}

// Add a passkey's failure, in words (hub.html 2278)
export const passkeyErrorText = (e: Loose): string => (e?.name === 'NotAllowedError' ? 'Cancelled, or the passkey was not allowed.' : e?.message || "That didn't work; try again");

// A confirm box's question, its yes button and what the request adds to { id, rev } (hub.html 2436-2449)
export function confirmText(x: Loose, kind: string): { words: string; yes: string; extra: Record<string, string> } {
  const f = oaFirst(x.name);
  const relinked = x.link?.kind === 'new-link';
  const leave = kind === 'remove' && x.you;
  const unmake = kind === 'role' && x.role === 'admin';
  const words = ({
    level: x.level === 'view' ? `Make ${f} full? They can then change anything except People, and open the terminal, which reaches every repo and the box's GitHub and AI logins.` : `Make ${f} view only? Their terminal and anything else open that changes things closes now. What they already did with the terminal stays, such as a program left running.`,
    role: unmake ? `Take Admin away from ${f}? They stay Full, and can no longer manage people.` : `Make ${f} an admin? They can then move members between Full and View only, and rename or remove members and other admins. They can't invite, make admins, or touch your row.${x.level === 'view' ? ' They become Full too.' : ''}`,
    transfer: `Make ${f} the owner of this box? ${f} can then invite, make admins and hand it over again. You become an admin. Only ${f} can undo this.`,
    relink: `Make a new link for ${f}? Opening it adds a sign-in method (a passkey) to their account; their others keep working. Use it when they lost theirs. They are told one was added.`,
    remove: leave ? 'Leave this box? You are signed out everywhere now, and your sign-in methods stop working. Only the owner can invite you back.' : `Remove ${f}? They are signed out everywhere now, and their sign-in methods stop working. What they did with the terminal stays, such as a program left running or a login copied; if that matters, change the box's logins.`,
    revoke: relinked ? `Revoke ${f}'s new link? It stops working now; their sign-in methods keep working.` : `Revoke ${f}'s invite link? It stops working now.`,
  } as Record<string, string>)[kind];
  const yes = ({ level: x.level === 'view' ? 'Make full' : 'Make view only', role: unmake ? 'Take Admin away' : 'Make admin', transfer: `Make ${f} the owner`, relink: 'Make the link', remove: leave ? 'Leave' : 'Remove', revoke: 'Revoke' } as Record<string, string>)[kind];
  const extra = ({ level: { level: x.level === 'view' ? 'full' : 'view' }, role: { role: unmake ? 'member' : 'admin' } } as Record<string, Record<string, string>>)[kind] ?? {};
  return { words, yes, extra };
}

// A confirmed change's toast, for every kind but relink and a Leave (hub.html 2460-2465)
export function confirmDone(x: Loose, kind: string): string {
  const f = oaFirst(x.name);
  const relinked = x.link?.kind === 'new-link';
  const unmake = kind === 'role' && x.role === 'admin';
  return ({
    level: x.level === 'view' ? `${f} is now full` : `${f} is now view only`,
    role: unmake ? `${f} is no longer an admin` : `${f} is now an admin`,
    transfer: `${f} is now the owner. You are an admin`,
    remove: `${f} was removed and signed out`,
  } as Record<string, string>)[kind] ?? (relinked ? `${f}'s new link no longer works` : `${f}'s invite link no longer works`);
}
