// kit-1009: the box line, moved from hub.html's box-line block (H:1624-1644 at 38e0ef29) statement for
// statement, with its comments. Its only changes are `export ` and the types. Pure: no import, no DOM, nothing
// run at load but its two values; compiled to lib-dist/lib/hub-overview-box-line.js.

// The page's script is untyped JavaScript; a value read off box.json or the list is any.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// The block calls Object.hasOwn (ES2022), which every browser the hub supports has; the lib's ES2020 types
// lack it, so it is declared here, as a type only.
declare global {
  interface ObjectConstructor { hasOwn(o: object, k: PropertyKey): boolean; }
}

export type BoxPart = { text: string; amber: boolean };

// The box line, on a box only: what its image is (box.json's image: its release and its tools'
// versions) and who serves its hub (the list's kit, and image: true only from the image's own). The
// hub part is amber when it isn't the image's own hub at the image's release. Parts of plain words
// and versions, each one a value of the token form or left out; null with no image to name.
export const BOX_TOKEN = /^[\w.+-]{1,64}$/;
export const TOOL_WORDS: Record<string, string> = { 'claude-code': 'Claude Code' };
export function boxLine(image: Loose, list: Loose): BoxPart[] | null {
  const tok = (v: unknown): v is string => typeof v === 'string' && BOX_TOKEN.test(v);
  if (!image || typeof image !== 'object' || !tok(image.release)) return null;
  const release = image.release;
  const kit = list && typeof list === 'object' && tok(list.kit) ? list.kit : '?';
  const hub = !list || typeof list !== 'object' || list.down === true ? { text: 'hub not answering', amber: true }
    : list.hub !== 1 ? { text: 'hub port held by something that isn\'t a hub', amber: true }
    : list.image !== true ? { text: `hub served by a project's kit, ${kit}`, amber: true }
    : kit !== release ? { text: `hub ${kit}, box ${release}`, amber: true }
    : { text: `hub ${kit}`, amber: false };
  const tools: [string, unknown][] = image.tools && typeof image.tools === 'object' && !Array.isArray(image.tools) ? Object.entries(image.tools) : [];
  return [{ text: `Box ${release}`, amber: false }, hub, ...tools.filter(([n, v]) => tok(n) && tok(v)).map(([n, v]) => ({ text: `${Object.hasOwn(TOOL_WORDS, n) ? TOOL_WORDS[n] : n} ${v}`, amber: false }))];
}
