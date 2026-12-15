// kit-1766: the paste rules and names (index.html's text-box-paste lines: #1178, #1257), as index.html has them, with
// types and exports: the one copy that the text boxes (views/attachments/paste.ts) and the terminal tabs
// (views/terminal/paste.ts) call. No imports and no DOM at import: compiled to lib-dist/lib/text-paste.js.
// `Loose` is `any`: index.html's values have no declared types. A cast is a type only.
type Loose = any;

export const PASTE_IMAGES_ONLY = 'Only images paste here. Drop other files instead.';
export const PASTE_UNREADABLE = "That image can't be read here. Save it and drop the file.";
// the types Claude Code attaches go as they are; any other image is redrawn as a PNG
export const PASTE_ASIS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
// Text that only names the paste's files (P2): no HTML, or HTML with no text a reader sees, whatever wraps its <img>
// (Slack's <span>, Google Docs' <b id="docs-internal-guid-…">: kit-1583), and one line that is wholly an address, a
// file's own name or a path ending in it, an absolute path to an image with spaces allowed (a screenshot tool's,
// kit-1583), or one word ending in an image's extension. Words that only end in a name or an extension ("see the
// logo", "look at chart.png") are real text (spec D1).
export function pasteNamesOnly(text: Loose, html: Loose, files: Loose[]): boolean {
  const line = String(text ?? '').replace(/[\r\n]+$/, '');
  if (html) {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    // what a <style>, <script> or <template> holds is never shown
    for (const e of body.querySelectorAll('style, script, template, noscript, title')) e.remove();
    // a table is a spreadsheet's cells, never the image, even one holding only an <img> (P1, kit-1445's D1 order)
    if (body.querySelector('table')) return false;
    if (body.textContent.trim()) return false;
  }
  // blanks, and U+FFFC (where a rich text copy had its attachment), name nothing (kit-1583)
  if (!/[^\s\uFFFC]/.test(line)) return true;
  // every line break there is, not only the ones a browser writes
  if (/[\r\n\v\f\x85\u2028\u2029]/.test(line)) return false;
  if (/^(https?|file|data):\S+$/i.test(line)) return true;
  if (files.some((f) => f.name && (line === f.name || line.endsWith(`/${f.name}`) || line.endsWith(`\\${f.name}`)))) return true;
  // a path from its root: ~/, /<folder>/ (one folder at least, so "/giphy party.gif" is words) or C:\
  if (/^(?:~[/\\]|\/[^/\\]+\/|[A-Za-z]:\\)(?:[^/\\]+[/\\])*[^/\\]+\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i.test(line)) return true;
  return /^\S+\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i.test(line);
}
// The paste rules, P1 to P4: { take: 'images' | 'text' | 'none', images, note }. 'text' leaves the paste to the
// browser; 'none' takes nothing (a note says why, or the paste was empty).
export function pasteRules(data: Loose): { take: string; images: Loose[]; note: string } {
  const none = { take: 'none', images: [], note: '' };
  if (!data) return none;
  const files = [...(data.files || [])] as Loose[], text = data.getData('text/plain') || '';
  if (!files.length) return text ? { take: 'text', images: [], note: '' } : none;
  if (!pasteNamesOnly(text, data.getData('text/html') || '', files)) return { take: 'text', images: [], note: '' };
  const images = files.filter((f) => /^image\//i.test(f.type));
  if (!images.length) return { ...none, note: PASTE_IMAGES_ONLY };
  return { take: 'images', images, note: images.length < files.length ? PASTE_IMAGES_ONLY : '' };
}
// The type and name rules: a generic clipboard name (none, or image.<ext>) becomes pasted-<YYYYMMDD>-<HHMMSS>.<ext>
// from the local time; a real name is kept. One the browser can't decode is left out, and the note says so.
export async function pasteFiles(images: Loose[], at: Date = new Date()): Promise<{ files: Loose[]; note: string }> {
  const two = (n: Loose) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  const files: Loose[] = [];
  let note = '';
  for (const file of images || []) {
    // the rules hand over only images; anything else is passed through as it is
    if (!/^image\//i.test(file.type)) { files.push(file); continue; }
    let f = file;
    if (!Object.hasOwn(PASTE_ASIS, file.type)) {
      let blob: Loose = null;
      try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
        bitmap.close();
        blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      } catch {}
      if (!blob) { note = PASTE_UNREADABLE; continue; }
      f = new File([blob], String(file.name || '').replace(/\.[^.]*$/, '') + '.png', { type: 'image/png' });
    }
    const name = !file.name || /^image\.[a-z0-9]+$/i.test(file.name) ? `pasted-${stamp}.${PASTE_ASIS[f.type]}` : f.name;
    files.push(name === f.name ? f : new File([f], name, { type: f.type }));
  }
  return { files, note };
}
