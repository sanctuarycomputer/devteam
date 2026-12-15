// kit-1766: an image pasted in the Supervisor or Shell tab (index.html's terminal-paste lines: #1184, #1212), as
// index.html has it, with types and exports; its three listeners are in bootTermPaste(), which bootTerminal() calls.
import { ATT_CUT } from '../../lib/attachments-files';
import { TERM_IDS, isTermTab } from '../../lib/terminal-defs';
import { termWords } from '../../lib/terminal-words';
import { pasteFiles, pasteRules } from '../../lib/text-paste';
import { reasonOf } from '../attachments/pills';
import { termKeysOn, termPump, termTab } from './term';
// `Loose` is `any`: index.html's values have no declared types. A cast is a type only.
type Loose = any;

// An image pasted in the side panel's Supervisor or Shell tab (kit-692; design paste-images-from-the-clipboard-
// into-ter.md, The side panel's Supervisor and Shell tabs): stored by POST /upload, then its path typed into the
// pane the tab showed at the paste, as one paste post of terminal@1 through the tab's own key queue (one post in
// flight, never retried, no Enter). The rules are kit-691's pasteRules and pasteFiles. The page reads the
// clipboard only in the owner's own paste: nothing here calls navigator.clipboard.
const TPASTE_DONE = 'Pasted. In Claude Code, images arrive as attachments.';
const TPASTE_MS = 5000;
// uploads go one paste at a time, in the order pasted
let tpasteChain = Promise.resolve();
// A path as the gateway's dropPaste quotes it (cloud/gateway.mjs shellQuote): bare when it is only safe
// characters, else in single quotes.
const tpasteQuote = (p: Loose) => (/^[\w@%+=:,./-]+$/.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`);
// The note under the tab's screen: 'busy' while it uploads, 'done' (goes after 5 s or a click), or 'err' (stays
// until its × or the next paste, so a stored path can be copied).
export function tpasteNote(w: Loose, text: Loose, kind: Loose) {
  const s = termTab(w);
  if (!s.box) return;
  let n = s.box.querySelector(':scope > .term-paste-note');
  if (!n) {
    n = document.createElement('div');
    n.className = 'term-paste-note';
    n.setAttribute('role', 'status');
    n.innerHTML = '<span></span><button type="button" class="ghost" data-term-paste-close aria-label="Dismiss">×</button>';
    n.querySelector('button').addEventListener('click', () => tpasteNote(w, '', ''));
    s.box.insertBefore(n, s.box.querySelector(':scope > .term-hint'));
  }
  clearTimeout(n.timer);
  n.querySelector('span').textContent = text;
  n.dataset.kind = kind;
  n.hidden = !text;
  if (kind === 'done') n.timer = setTimeout(() => { if (n.dataset.kind === 'done') tpasteNote(w, '', ''); }, TPASTE_MS);
}
// One file to POST /upload (kit-170), with its progress; { path } or { why } in the drop's words (kit-171's reasonOf).
function tpasteUpload(file: Loose, progress: Loose): Promise<Loose> {
  return new Promise((done: Loose) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/upload?name=${encodeURIComponent(file.name)}`);
    x.upload.onprogress = (ev) => progress(ev.loaded);
    x.onload = async () => {
      if (x.status >= 200 && x.status < 300) {
        let j: Loose = null;
        try { j = JSON.parse(x.responseText); } catch {}
        return void done(j && typeof j.path === 'string' ? { path: j.path } : { why: `HTTP ${x.status}` });
      }
      let why = `HTTP ${x.status}`;
      try { why = await reasonOf(new Response(x.responseText, { status: x.status })); } catch {}
      done({ why });
    };
    x.onerror = x.onabort = () => done({ why: ATT_CUT });
    x.send(file);
  });
}
// A refused post's words, as the note ends them: the pane that changed in its own words, else termWords'.
const tpasteWhy = (r: Loose, j: Loose) => (r?.status === 423 ? 'the pane changed' : termWords(r, j).replace(/^./, (c: string) => c.toLowerCase()));
// Why a paste post that failed may still have been typed (kit-1446), else '': no answer at all, a 5xx other than 503
// (the gateway may have failed after paste-buffer began), or a 2xx that isn't terminal@1's answer (no v: 1). A 503
// and every 4xx are refusals made before anything is typed, so those say 'not sent'.
const tpasteUnsure = (r: Loose) => (!r ? "The dashboard didn't answer" : r.ok ? "The dashboard's answer couldn't be read" : r.status >= 500 && r.status !== 503 ? 'The dashboard had a problem' : '');
// One paste, after the ones before it: its images named and redrawn (pasteFiles), uploaded one at a time, then
// their paths as one paste post to the tab and pane bound at the paste.
async function tpasteRun(job: Loose) {
  const { w } = job;
  const notes = job.note ? [job.note] : [];
  const { files, note } = await pasteFiles(job.images, job.at);
  if (note) notes.push(note);
  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  const words = files.length > 1 ? `Pasting ${files.length} images…` : 'Pasting image…';
  let sent = 0;
  const paths: Loose[] = [];
  for (const f of files) {
    tpasteNote(w, `${words} ${Math.floor((sent * 100) / total)}%`, 'busy');
    const r = await tpasteUpload(f, (n: Loose) => tpasteNote(w, `${words} ${Math.min(99, Math.floor(((sent + n) * 100) / total))}%`, 'busy'));
    sent += f.size;
    if (r.path) paths.push(r.path);
    else notes.push(r.why);
  }
  if (!paths.length) return void tpasteNote(w, notes.join(' '), 'err');
  const text = paths.map(tpasteQuote).join(' ');
  tpasteNote(w, `${words} 100%`, 'busy');
  await new Promise<void>((settled) => {
    // termPump shifts an entry out of this queue to post it, and drops a failed post's queue whole, its entries left
    // in it: so one still in it was never posted (kit-1446)
    const queue = termTab(w).queue;
    const entry = {
      paste: text, pane: job.pane,
      done: (ok: Loose, r: Loose, j: Loose) => {
        const unsure = queue.includes(entry) ? '' : tpasteUnsure(r);
        if (ok) tpasteNote(w, [TPASTE_DONE, ...notes].join(' '), notes.length ? 'err' : 'done');
        // posted, and it may have been typed before it went wrong, so the note says it may have
        else if (unsure) tpasteNote(w, [`Stored at ${text}. ${unsure}, so it may or may not have been typed: look at the screen before pasting it again.`, ...notes].join(' '), 'err');
        else tpasteNote(w, [`Stored at ${text}, but not sent: ${tpasteWhy(r, j)}`, ...notes].join(' '), 'err');
        settled();
      },
    };
    queue.push(entry);
    termPump(w);
  });
}

export function bootTermPaste() {
  // a click anywhere takes a done note away
  document.addEventListener('click', () => { for (const w of TERM_IDS) if (termTab(w).box?.querySelector(':scope > .term-paste-note[data-kind="done"]:not([hidden])')) tpasteNote(w, '', ''); }, true);
  // The paste, caught in the capture phase before xterm.js's own handler (term-js's screen listener): an image (P2,
  // P2b) or other files alone (P3) are taken from the browser, so no clipboard text is typed; text (P1) and an empty
  // paste (P4) are left to it, as today. Only on a tab whose keys are on: the tab and its pane are bound here.
  document.addEventListener('paste', (e: Loose) => {
    const box = e.target?.closest?.('.term-box[data-term]');
    const w = box?.dataset.term;
    if (!box || !isTermTab(w) || termTab(w).box !== box || !termKeysOn(w)) return;
    const r = pasteRules(e.clipboardData);
    if (r.take === 'text' || (r.take === 'none' && !r.note)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!r.images.length) return void tpasteNote(w, r.note, 'err');
    const job = { w, pane: termTab(w).screen.pane, images: r.images, note: r.note, at: new Date() };
    tpasteNote(w, `${r.images.length > 1 ? `Pasting ${r.images.length} images…` : 'Pasting image…'} 0%`, 'busy');
    tpasteChain = tpasteChain.then(() => tpasteRun(job)).catch(() => {});
  }, true);
  // Ctrl+V on Windows and Linux: xterm.js types it as ^V and prevents the browser's paste. Stopped here, before
  // xterm.js sees it, and never prevented, so the browser pastes. keyCode follows the keyboard's layout, as the
  // browser's own shortcut does. A Mac's Cmd+V already pastes, and its Ctrl+V stays ^V. Shift+Insert needs nothing:
  // xterm.js 5.5 neither types nor prevents it. Ctrl+Shift+V is the browser's Paste and Match Style: text only.
  const TPASTE_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  document.addEventListener('keydown', (e: Loose) => {
    if (TPASTE_MAC || e.altKey || e.metaKey || !e.ctrlKey || e.keyCode !== 86) return;
    if (e.target?.closest?.('.term-box[data-term] .term-screen')) e.stopPropagation();
  }, true);
}
