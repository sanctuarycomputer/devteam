// page-parts@1 (kit-1759): the page's clock, read by the Changelog's port, kit-1770. Render and loadNow set it as
// index.html sets RENDER_MARK, READ_OK and SERVER_SKEW; nothing reads it until that port, which takes the name out of
// UNFILLED.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['pageClock'];

export const pageClock = {
  // the mark of the page's draw under way (render), so a part drawn inside it can say the scroll it wants kept
  RENDER_MARK: null as Loose,
  // whether the last read of /api/data worked, and the server's clock less this one's (its Date header)
  READ_OK: true,
  SERVER_SKEW: 0,
};
