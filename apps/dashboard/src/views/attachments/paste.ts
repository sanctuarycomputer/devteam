// kit-1766: a pasted image in a text box (index.html's text-box-paste lines: #1178, #1257), as index.html has it: the
// box's note line and the two listeners, which bootAttachments() adds. The rules are lib/text-paste.ts's. Its names go
// on the page here, as index.html's are globals.
// A pasted image in a box that takes dropped files (kit-691; design paste-images-from-the-clipboard-into-ter.md, The
// paste rules and Text boxes): it goes to kit-171's addFiles, the drop's own function, so its pill, ×, upload, send
// and chip are a dropped file's. The page reads the clipboard only in the owner's own paste: nothing here calls
// navigator.clipboard. pasteRules and pasteFiles are the page's one copy of the rules; kit-692's terminals call them.
import { pasteFiles, pasteRules as rules } from '../../lib/text-paste';
import { expose } from '../../shared/compat';
import { viewToast } from '../shell/page';
// `Loose` is `any`: index.html's values have no declared types. A cast is a type only.
type Loose = any;

expose('pasteRules', rules);
expose('pasteFiles', pasteFiles);
// The listener's bare calls find the page's globals, as index.html's do: a test wraps window.pasteRules and
// window.addFiles and sees the paste go through them (dashboard-paste).
const pasteRules = (...a: Loose[]) => (window as Loose).pasteRules(...a);
const addFiles = (...a: Loose[]) => (window as Loose).addFiles(...a);

// The box's note line, added the first time it is needed; it empties at the box's next paste or the owner's typing.
export function pasteNote(box: Loose, text: Loose) {
  let n = box.querySelector(':scope > [data-paste-note]');
  if (!n && !text) return;
  if (!n) {
    n = document.createElement('div');
    n.className = 'err';
    n.dataset.pasteNote = '';
    n.setAttribute('role', 'status');
    n.style.padding = '0 10px 2px';
    box.insertBefore(n, box.querySelector(':scope > .cbar'));
  }
  n.textContent = text;
  n.hidden = !text;
}
export function bootTextPaste() {
  document.addEventListener('input', (e: Loose) => { const b = e.target.closest?.('.dropbox[data-drop]'); if (b) pasteNote(b, ''); });
  document.addEventListener('paste', async (e: Loose) => {
    const box = e.target.closest?.('.dropbox[data-drop]');
    // a secret's box keeps its own paste (compound-box's secretRead), and never uploads
    if (!box || e.target.closest('[data-secret], .cbox[data-cb-secret]')) return;
    pasteNote(box, '');
    const r = pasteRules(e.clipboardData);
    if (r.take === 'text' || (r.take === 'none' && !r.note)) return;
    e.preventDefault();
    // at View a paste uploads nothing, as viewStop holds a drop
    if (document.body.classList.contains('view-only')) return void viewToast();
    const key = box.dataset.drop;
    if (r.note) pasteNote(box, r.note);
    if (!r.images.length) return;
    const { files, note } = await pasteFiles(r.images, new Date());
    if (note) pasteNote(box, [r.note, note].filter(Boolean).join(' '));
    // the composer's key moves with its draft (moveAttach): the box's key as it is now
    if (files.length) addFiles(box.isConnected ? box.dataset.drop : key, files);
  }, true);
}
