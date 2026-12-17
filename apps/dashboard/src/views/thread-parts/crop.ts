// thread-parts@1 (kit-1758): a pin's crop on the subject card, filled by kit-1761 (index.html's sj-crop element).
//   bootCrop()  unfilled: nothing; defines the element, run once by thread's client. No line calls it by name: sjCard
//               (subject-card.ts, the same port) writes <sj-crop>.
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
// The port replaces the body and takes the name out of UNFILLED; the signature stays.
export const UNFILLED: readonly string[] = ['bootCrop'];

export function bootCrop(): void {}
