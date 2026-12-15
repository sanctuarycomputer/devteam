// page-parts@1 (kit-1759): the page's counts sent to the hub, filled by kit-1768 (index.html's hubCountsPost).
//   hubCountsPost()  unfilled: does nothing
// The port replaces the body and takes the name out of UNFILLED; the signature stays.

export const UNFILLED: readonly string[] = ['hubCountsPost'];

export function hubCountsPost(): void {}
