// The page's start (canvas.html 5471-5501, kit-1013, ruling a-20261127-085009030 D4): the slug, read
// through appPath() (so it holds under a base path), the doc fetch, and the hand-off to the sections.
// Its one change from the page: `location.pathname` is `appPath()`. mount() runs it.
import { appPath } from '../../../shared/paths';
import { $, SLUG_RE, TEXT, fail, frameOk, renderPageSel, renderPages, setState, showRepo, state, type Json } from './page';
import { connect, syncBody, takeDoc } from '../sync';
import { showHash } from '../panels';
import { connectPresence, onVisibility } from '../presence';

// how often a canvas whose newest edits can't be read yet is asked for again
const AGAIN_MS = 5000;

export async function start(): Promise<void> {
  setState('loading');
  const m = /^\/view\/canvas\/([^/]*)$/.exec(appPath());
  const slug = m ? m[1] : '';
  if (!SLUG_RE.test(slug)) return fail(TEXT.notAddress);
  state.slug = slug;
  $('title').textContent = slug;
  document.title = `${slug} · canvas`;
  // ?at=main reads main's copy (read-only, session null); no other value is passed on
  const atMain = new URLSearchParams(location.search).get('at') === 'main' ? '&at=main' : '';
  let res: Response;
  // newer edits the dashboard can't read yet (kit-1848): why, in plain words, and asked again until it can. The
  // dashboard may restart meanwhile, so an ask that fails then, or that the gateway answers for it (502, 504), is
  // asked again too
  for (let waiting = false; ; waiting = true) {
    let why: Json = null;
    try {
      res = await fetch(`/api/canvas/doc?slug=${encodeURIComponent(slug)}${atMain}`, { credentials: 'same-origin', cache: 'no-store' });
      if (res.status !== 503 && !(waiting && (res.status === 502 || res.status === 504))) break;
      why = res.status !== 503 ? null : (await res.json().catch(() => null))?.why;
      if (res.status === 503 && why !== 'held' && why !== 'kept') break;
    } catch {
      if (!waiting) return fail(TEXT.notLoaded);
    }
    if (why === 'held' || why === 'kept') fail(TEXT[why as 'held' | 'kept']);
    await new Promise((r) => { setTimeout(r, AGAIN_MS); });
  }
  if (res.status === 404) return fail(TEXT.notOpen);
  const withStatus = `${TEXT.notLoaded} (${res.status})`;
  if (res.status !== 200) return fail(withStatus);
  let body: Json;
  try { body = await res.json(); } catch { return fail(withStatus); }
  if (!frameOk(body)) return fail(withStatus);
  takeDoc(body);
  state.doc = state.base;
  showRepo(body.repo);
  renderPages();
  renderPageSel();
  showHash();
  syncBody();
  // main's copy (session null) is read-only: no socket, no editing
  if (state.session !== null) { connect(); connectPresence(); if (document.visibilityState !== 'visible') onVisibility(); }
}
