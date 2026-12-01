// override kitPrint sha256:50afef1c2e3a127ae0133f09856bc98d77261c09346d9093f47a682a0c47948a
// kit-892: what kitWatched names and, beside it, every .mjs under the scripts folder self is in (the entry,
// the shim and each module, lib/** included; no dot folders, no node_modules), so a change to any module
// restarts a dashboard as a change to the single file did.
function kitPrint(self, prev = new Map()) {
  const print = new Map();
  const scripts = [];
  const walk = (d) => {
    let es = [];
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules') walk(p); }
      else if (e.name.endsWith('.mjs')) scripts.push(p);
    }
  };
  walk(path.dirname(self));
  for (const f of new Set([...kitWatched(self), ...scripts.sort()])) {
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    const was = prev.get(f);
    if (was && was.size === st.size && was.mtime === st.mtimeMs) { print.set(f, was); continue; }
    let sha;
    try { sha = sha256(fs.readFileSync(f)); } catch { continue; }
    print.set(f, { size: st.size, mtime: st.mtimeMs, sha });
  }
  return print;
}
