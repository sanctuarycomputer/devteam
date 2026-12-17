// kit-1758 (d-20261216-234658724): a part of page-parts@1 or thread-parts@1 (apps/dashboard/src/views/thread-parts/,
// lib/copy-link.ts, …), imported alone by test/apps-page-seam.test.mjs and test/apps-thread-seam.test.mjs.
// It replaces each of the part's imports with a fake, so a port may import what it needs from the app (a folder, or a
// file named without its ending, which Node can't load), and it never runs a part's imports at load: a fake called or
// read while the part loads throws `<name> read at load (<file>)`, since a part reads its imports inside its functions.
// Once the part has loaded, a fake called gives undefined and a fake read gives another fake. The part's own exports
// are its own. Types are taken off as Node does (22.18+, 23.6+).
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';

const IMPORT = /^import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+))?\s*(?:from\s*)?['"][^'"]+['"];?/gm;
// each load's state, by id: whether it has finished, and its fakes' maker; the rewritten source reads its own entry
const REG = (globalThis[Symbol.for('kit-1758 loadPart')] ??= new Map());
let seq = 0;

function fakes(file, state) {
  const fake = (name) => new Proxy(function () {}, {
    apply() { if (!state.done) throw new Error(`${name} read at load (${file})`); return undefined; },
    get(_t, k) { if (!state.done) throw new Error(`${name} read at load (${file})`); return k === Symbol.toPrimitive ? () => '' : fake(`${name}.${String(k)}`); },
  });
  return fake;
}

export async function loadPart(root, file) {
  const id = `${++seq}`, state = { done: false };
  REG.set(id, { state, fake: fakes(file, state) });
  const names = [];
  const body = module.stripTypeScriptTypes(fs.readFileSync(path.join(root, file), 'utf8')).replace(IMPORT, (_, d, list, ns) => {
    const got = [d, ns, ...(list ?? '').split(',').map((x) => x.trim().split(/\s+as\s+/).pop())].filter(Boolean);
    names.push(...got);
    return got.map((n) => `const ${n} = __part.fake(${JSON.stringify(n)});`).join(' ');
  });
  const src = `const __part = globalThis[Symbol.for('kit-1758 loadPart')].get(${JSON.stringify(id)});\n${body}`;
  try {
    const m = await import(`data:text/javascript,${encodeURIComponent(src)}#${encodeURIComponent(file)}`);
    state.done = true;
    return m;
  } finally {
    REG.delete(id);
  }
}
