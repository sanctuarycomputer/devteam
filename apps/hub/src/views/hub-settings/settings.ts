// kit-1010: the hub's Settings, from hub.html 1977-2076, in its order and words: This machine, Your sign-in and
// People (access.ts), Notifications with Send a test, and Serving. The shell's state is hubShellState's, this
// view's own cross-view state hubSettingsState's (kit-1008 ruling 2); calls into other hub views import them
// (kit-1012 removed kit-1008's guard). Nothing runs at the module's top level.
import { pushTestInit } from '../../lib/hub-settings-passkey';
import { hubShellState as hs } from '../hub-shell/state';
import { OA, SEC, oaBusy, oaDrawGrants, oaDrawPeople, oaDrawSignIn, oaFreshNote, oaGroups, oaLoad, oaToast } from './access';
import { boxLine, el } from '../hub-overview';
import { tLine } from '../hub-threads';
import { hubSettingsState } from './state';
import { flash, toast, unflash } from '@shared/flash/flash';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the box's JSON
type Loose = any;

const $ = (id: string): Loose => document.getElementById(id);

// ----- the hub's Settings: only what the hub has, in the project settings' format ---------------
// a row: its name and key, its value at the right (with "yours to change" where only the owner
// changes it), and under it what it does
export function setRow(name: string, key: string, value: Node | string, desc: string, yours = false): HTMLElement[] {
  const row = el('div', 'rowline set-row');
  const t = el('span', 't', name);
  t.append(el('code', 'set-key', key));
  const r = el('span', 'r');
  r.append(value);
  if (yours) r.append(el('span', 'badge amber', 'yours to change'));
  row.append(t, r);
  return [row, el('div', 'set-desc', desc)];
}
let testBtn: Loose = null; // the Test row's button, made once
// this device's push subscription, on a box, once notifications are on: hubSettingsState.pushSub (the shell writes it)
const notifyOn = () => (hs.box?.push ? Boolean(hubSettingsState.pushSub) : hs.NOTIFY_OK && Notification.permission === 'granted');
export function paintSettings(): void {
  if (hs.selected !== hs.SETTINGS) return;
  const page = $('hub-settings');
  // read before anything moves: building the rows moves the Notify control out of its old one
  const had: Loose = page.contains(document.activeElement) ? document.activeElement : null;
  const head = el('div', 'ov-head');
  head.append(el('h2', '', 'Settings'));
  const view = hs.box?.level === 'view';
  const sec = (name: string, rows: Loose[]) => { const d = el('div', 'sec'); const r = el('div', 'rows'); for (const x of rows) r.append(...x); d.append(el('div', 'lbl', name), r); return d; };
  const text = (t: string, cls = '') => el('span', cls, t);
  const link = (href: string, words: string) => { const a = document.createElement('a'); a.href = href; a.textContent = words; a.dataset.k = `settings:${words}`; return a; };
  // This machine: on a box, the box line's parts; on a laptop, which kit serves this hub
  const parts = boxLine(hs.box?.image ?? null, hs.hubSeen) as Loose;
  const machine: Loose[] = [];
  if (hs.box && parts) {
    const [rel, hub, ...tools] = parts;
    machine.push(setRow('Box release', 'DEVTEAM_KIT_RELEASE', text(rel.text.replace(/^Box /, '')), 'the box image this machine runs'));
    machine.push(setRow('Hub', 'hub', text(hub.text, hub.amber ? 'amber' : ''), 'the kit whose hub you are reading; each project keeps its own kit'));
    for (const x of tools) { const i = x.text.lastIndexOf(' '); machine.push(setRow(x.text.slice(0, i), 'DEVTEAM_BOX_TOOLS', text(x.text.slice(i + 1)), 'the version on this box')); }
  } else {
    const kit = hs.hubSeen && typeof hs.hubSeen.kit === 'string' && hs.hubSeen.kit ? tLine(hs.hubSeen.kit, 64) : 'a kit outside its project';
    machine.push(setRow('Hub served by kit', 'hub', text(kit), 'the kit whose hub you are reading; each project keeps its own kit'));
  }
  const groups = [sec('This machine', machine)];
  // a gateway that names a role: Your sign-in (and People, for the owner and admins), kept nodes;
  // an older one, or a laptop: today's Signing in › Passkeys
  const oa = hubSettingsState.OA_ROLES.includes(hs.box?.role);
  if (oa) {
    if (!OA.loading && (!OA.at || (!oaBusy() && Date.now() - OA.at > 9000))) oaLoad();
    if (!SEC.signIn) oaDrawSignIn();
    if (Array.isArray(OA.grants) && !SEC.grants?.oaBody.childElementCount) oaDrawGrants();
    if (hs.box?.people && OA.list && !SEC.people) oaDrawPeople();
    groups.push(...oaGroups());
  } else if (hs.box?.passkeys) groups.push(sec('Signing in', [setRow('Passkeys', 'passkeys', link(hs.box.passkeys, 'Manage'), 'the keys that may open this hub and its dashboards; add one per device, remove a lost one', true)]));
  // Notifications: the control itself (one node, kept: notifyControl writes into it), then a test once they're on
  // View: a disabled Off in place of the control (kept off the page, in #hub-later), and no Test row
  let notifyNode = $('notify');
  if (view) {
    $('hub-later').append(notifyNode);
    notifyNode = el('button', 'ghost mini', 'Off');
    notifyNode.type = 'button';
    notifyNode.id = 'view-notify';
    notifyNode.setAttribute('aria-disabled', 'true');
    notifyNode.title = 'View only: notifications are for Full people';
    notifyNode.dataset.k = 'settings:notify-off';
    notifyNode.onclick = () => oaToast('View only: notifications are for Full people');
  }
  // View can't change it, so it isn't marked yours (the mock's own())
  const notes = [setRow('New Inbox items', 'on this device', notifyNode, 'a notification on this device when any project asks you something', !view)];
  if (notifyOn() && !view) {
    // one button, kept: its answer ("Test sent") and its focus outlive the 10 s repaint
    if (!testBtn) {
      const b: Loose = testBtn = el('button', '', 'Send a test');
      b.type = 'button';
      b.dataset.k = 'settings:test';
      b.onclick = async () => {
        unflash('push-test');
        b.disabled = true;
        try {
          if (hs.box?.push) {
            const r = await fetch('/push/test', pushTestInit((hubSettingsState.pushSub as Loose).endpoint));
            if (!r.ok) throw new Error((await r.json()).error);
          } else {
            new Notification('devteam', { body: 'A test notification from this hub' });
          }
          toast('Test sent');
        } catch (e) { flash({ key: 'push-test', tone: 'error', text: `Test failed: ${(e as Loose).message}` }); }
        finally { b.disabled = false; }
      };
    }
    const b = testBtn;
    notes.push(setRow('Test', 'on this device', b, 'send one now, to see that this device gets them'));
  }
  groups.push(sec('Notifications', notes));
  if (hs.box?.previews) {
    const a = document.createElement('a');
    a.href = hs.box.previews;
    a.textContent = 'Previews';
    a.dataset.k = 'settings:Previews';
    groups.push(sec('Serving', [setRow('Previews', 'previews', a, 'the live previews this box runs for drafts')]));
  }
  // whatever had the keyboard keeps it: the same element when it is kept (the Notify control, the
  // Test button), else the new one with its data-k
  page.replaceChildren(head, ...(view ? [el('div', 'view-line', 'View only: you can change your own sign-in methods here; the rest is read-only.')] : []), ...(oa && OA.askFresh ? [oaFreshNote()] : []), ...groups);
  if (had && had !== document.activeElement) (had.isConnected ? had : had.dataset.k ? page.querySelector(`[data-k="${CSS.escape(had.dataset.k)}"]`) : null)?.focus({ preventScroll: true });
}
