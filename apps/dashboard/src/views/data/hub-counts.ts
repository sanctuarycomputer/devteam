// page-parts@1 (kit-1759): the page's counts sent to the hub, filled by kit-1768: index.html's hubCountsPost, moved as it
// is with types. No import, as test/apps-page-seam.test.mjs loads this file as it is: client.tsx wires the page's state
// and two functions; before that nothing is sent.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

let page: Loose = null;
export function wireHubCounts(p: Loose): void { page = p; }

/* hubCountsPost start */
// Framed by the hub, the page tells it this project's Inbox number (inboxCount) and its open threads by whose
// move (as the Threads panel marks them, tState), so the project's tab shows what this page shows at once
// (kit-286). Only once a hub-base was accepted (hubRoutePost: straight under the top window, from a parent on
// another origin, never in the viewer), and only to that hub's origin. Sent when they change, and again at most
// every HUB_COUNTS_AGAIN_MS with the page's reads, so the hub knows they are still this page's (it holds them 30 s).
const HUB_COUNTS_AGAIN_MS = 5000;
let HUB_COUNTS_SENT = '', HUB_COUNTS_AT = 0;
export function hubCountsPost(): void {
  try {
    if (!page) return;
    const { HUB_BASE, HUB_ORIGIN } = page.hubRoute, INBOX_D = page.shell.INBOX_D, { TL } = page.threadsPanelState, { tState, inboxCount } = page;
    if (HUB_BASE === null || !HUB_ORIGIN || !INBOX_D || !TL.have) return;
    const threads: Loose = { you: 0, waiting: 0, ready: 0, with: 0 };
    const key: Loose = { ready: 'ready', you: 'you', with: 'with', wait: 'waiting' };
    for (const t of TL.threads) if (t.status === 'open' && tState(t) !== 'news') threads[key[tState(t)]]++;
    if (!threads.with) delete threads.with;
    const msg = { devteam: 'hub-counts', inbox: inboxCount(), threads };
    const sig = JSON.stringify(msg);
    if (sig === HUB_COUNTS_SENT && Date.now() - HUB_COUNTS_AT < HUB_COUNTS_AGAIN_MS) return;
    HUB_COUNTS_SENT = sig;
    HUB_COUNTS_AT = Date.now();
    window.parent.postMessage(msg, HUB_ORIGIN);
  } catch {}
}
/* hubCountsPost end */
