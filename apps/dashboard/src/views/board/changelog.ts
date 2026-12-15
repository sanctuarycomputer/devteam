// page-parts@1 (kit-1759): the page's clock, read by the Changelog's port, kit-1770 (changelog.draw.ts). Render and
// loadNow set it as index.html sets RENDER_MARK, READ_OK and SERVER_SKEW. No import: test/apps-page-seam.test.mjs loads
// this file as it is.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

export const pageClock = {
  // the mark of the page's draw under way (render), so a part drawn inside it can say the scroll it wants kept
  RENDER_MARK: null as Loose,
  // whether the last read of /api/data worked, and the server's clock less this one's (its Date header)
  READ_OK: true,
  SERVER_SKEW: 0,
};

// Show maintenance was just pressed: the draw for it keeps the Changelog's reader where they were (drawFilterPage).
// index.html's `let CL_HOLD`, held in an object, as an import can't be assigned
export const clHold = { CL_HOLD: false };
