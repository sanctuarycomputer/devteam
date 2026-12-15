// page-parts@1 (kit-1759): Self Improvement's tab counts and their bar, filled by kit-1772 (index.html's loopBar).
//   LOOP_N     each tab's row count, '' for none, as the page keeps it
//   loopBar()  unfilled: writes Orient's count where the app shows it today (#n-orient); nothing without that element
// The port replaces the body and takes the name out of UNFILLED; the signature stays.

export const UNFILLED: readonly string[] = ['loopBar'];

export const LOOP_N: { observe: number | ''; orient: number | ''; decide: number | ''; act: number | '' } = { observe: '', orient: '', decide: '', act: '' };

export function loopBar(): void {
  const el = document.getElementById('n-orient');
  if (el) el.textContent = String(LOOP_N.orient);
}
