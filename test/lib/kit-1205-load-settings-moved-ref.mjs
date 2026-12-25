// The helpers test/load-settings-moved-ref.test.mjs and its split files share, moved verbatim from test/load-settings-moved-ref.test.mjs
// (kit-1205).

export const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
