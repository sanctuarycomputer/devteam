// kit-1758 (d-20261216-234658724): a part of page-parts@1 or thread-parts@1 (apps/dashboard/src/views/thread-parts/,
// lib/copy-link.ts, …), imported alone by test/apps-page-seam.test.mjs and test/apps-thread-seam.test.mjs.
// It replaces each of the part's imports with a fake, so a port may import what it needs from the app (a folder, or a
// file named without its ending, which Node can't load), and it never runs a part's imports at load:
//   - each `import … from '…'` statement that starts a line becomes the fakes of the names it binds;
//   - any import left (an `export … from`, a dynamic import(), an import after other code on its line) is refused by a
//     resolve hook before its module is found, so the load fails naming it and nothing it names runs;
//   - a fake called, or a property of it read, while the part loads throws `<name> read at load (<file>)`, since a
//     part reads its imports inside its functions; once loaded, a fake called gives undefined;
//   - a part that exports a fake (an import it passes on as its own) fails to load: its exports are its own.
// Not caught: a bare read of an imported name at load that neither calls it nor reads a property of it
// (`const a = esc;`, `typeof esc`) unless the part then exports it. Types are taken off as Node does (22.18+, 23.6+).
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { cliRead } from './cli-source.mjs';

const IMPORT = /^[ \t]*import\s+(?:type\s+)?(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+))?\s*(?:from\s*)?['"][^'"]+['"];?/gm;
// each load's state, by id: whether it has finished, its fakes and their maker; the rewritten source reads its own entry
const REG = (globalThis[Symbol.for('kit-1758 loadPart')] ??= new Map());
const MARK = '#kit-1758-part=';
// kit-1926: a Node without module.registerHooks (18, 20, 22 before 22.15) can load no part; importing this file there
// sets no hook, and the seam tests skip before they call loadPart, as test/split-start-up.test.mjs does
const hooked = !!module.registerHooks;
if (hooked && !globalThis[Symbol.for('kit-1758 loadPart hook')]) {
  globalThis[Symbol.for('kit-1758 loadPart hook')] = true;
  module.registerHooks({
    resolve(specifier, context, next) {
      const from = context.parentURL ?? '';
      if (from.startsWith('data:') && from.includes(MARK)) throw new Error(`${decodeURIComponent(from.slice(from.indexOf(MARK) + MARK.length))} imports '${specifier}' in a way loadPart can't fake: an import statement of its own line, read inside a function`);
      return next(specifier, context);
    },
  });
}
let seq = 0;

function fakes(file, state) {
  const fake = (name) => {
    const f = new Proxy(function () {}, {
      apply() { if (!state.done) throw new Error(`${name} read at load (${file})`); return undefined; },
      construct() { throw new Error(`${name} read at load (${file})`); },
      get(_t, k) { if (!state.done) throw new Error(`${name} read at load (${file})`); return k === Symbol.toPrimitive ? () => '' : fake(`${name}.${String(k)}`); },
    });
    state.made.add(f);
    return f;
  };
  return fake;
}

export async function loadPart(root, file) {
  const id = `${++seq}`, state = { done: false, made: new WeakSet() };
  REG.set(id, { state, fake: fakes(file, state) });
  const body = module.stripTypeScriptTypes(cliRead(fs.readFileSync, fs, path.join(root, file), 'utf8')).replace(IMPORT, (_, d, list, ns) => {
    const got = [d, ns, ...(list ?? '').split(',').map((x) => x.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop())].filter(Boolean);
    return got.map((n) => `const ${n} = __part.fake(${JSON.stringify(n)});`).join(' ');
  });
  const src = `const __part = globalThis[Symbol.for('kit-1758 loadPart')].get(${JSON.stringify(id)});\n${body}`;
  try {
    const m = await import(`data:text/javascript,${encodeURIComponent(src)}${MARK}${encodeURIComponent(file)}`);
    state.done = true;
    for (const [k, v] of Object.entries(m)) if (typeof v === 'function' && state.made.has(v)) throw new Error(`${file} exports ${k}, which it imports: a part's exports are its own`);
    return m;
  } finally {
    REG.delete(id);
  }
}
