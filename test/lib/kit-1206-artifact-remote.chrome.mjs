// kit-1206: test/artifact-remote.chrome.test.mjs's world, shared by its files (test/artifact-remote.chrome.test.mjs, test/artifact-remote.chrome.seen.test.mjs, test/artifact-remote.chrome.cards.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import { openChrome } from './chrome.mjs';
import { sleep, art, within, setup } from './artifact-remote-fixture.mjs';


// ----- in Chrome: the page asks only from the Library or a stage; the viewer reloads by itself on main and on a remote
// draft; the Library's cards and sentences -----
export const PAGE = `(() => {
  window.__titles = [];
  window.__hidden = false;
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__hidden ? 'hidden' : 'visible'; } });
  addEventListener('message', (e) => { const fr = document.getElementById('av-frame'); if (fr && e.source === fr.contentWindow && e.data?.lens === 1 && e.data.type === 'ready') window.__titles.push(e.data.title); });
})();`;


export async function world(t, opts = {}, H) {
  const { F, spy, other, start, later } = await setup(t, 'remote-chrome', { DEVTEAM_ARTIFACT_FETCH_BACKOFF_MS: '8000', DEVTEAM_ARTIFACT_FETCH_TIMEOUT_MS: '2000', ...opts.env });
  other.push('main', 'remote-main', art('v1'));
  other.push('ticket/two-a', 'two-mock', art('two a'));
  await sleep(1100);
  other.push('ticket/two-b', 'two-mock', art('two b'));
  F.g(['pull', '-q', 'origin', 'main'], F.old);
  const { B, L, P, V, W } = await start();
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
  const soon = async (ms, expr, what) => within(ms, async () => p.ev(expr), what);
  const go = async (url) => { await p.send('Page.navigate', { url: 'about:blank' }); await soon(10000, `location.href === 'about:blank'`, 'about:blank'); await p.send('Page.navigate', { url }); };
  return { F, spy, other, start, later, B, L, P, V, W, chrome, p, soon, go };
}
