// The fixture's clock (kit-1364): Date.now reads GLF_NOW, plus the time this process has run, so a
// forecast's dates are the same on every run while timers and waits still move.
const fixed = Date.parse(process.env.GLF_NOW ?? '');
if (!Number.isNaN(fixed)) {
  const real = Date.now;
  const start = real();
  Date.now = () => fixed + (real() - start);
}
