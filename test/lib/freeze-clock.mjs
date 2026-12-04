// Loaded with node --import: pins the wall clock to DEVTEAM_TEST_FREEZE_AT, so two runs of a read that
// uses the clock ("silent for N min", 7-day windows) can be compared byte for byte. Date.now() and
// new Date() return that instant; a Date built from a value is untouched.
const T = Date.parse(process.env.DEVTEAM_TEST_FREEZE_AT ?? '');
if (Number.isFinite(T)) {
  const RealDate = Date;
  class FrozenDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(T); else super(...a); }
    static now() { return T; }
  }
  globalThis.Date = FrozenDate;
}
