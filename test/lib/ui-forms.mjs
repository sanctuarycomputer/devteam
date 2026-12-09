// kit-1042: the dashboard's src/shared/ui/ components, compiled and imported in node, for the checks that run
// their string forms (apps-ui U8; the parity tests' sandboxes). TypeScript 7 has no transpileModule, so the
// folder is compiled by the app's own tsc, as lib-build.mjs runs it: a scratch tsconfig (react-jsx, ES2020
// modules) whose outDir is a scratch folder inside the app's folder, so `react` resolves from the app's
// node_modules; tsc's status is ignored (a type error still emits), every component and specimens file must be
// emitted. Then each emitted .js drops its `import './<name>.css';` and gets `.js` on its relative imports, and
// is imported.
//   const ui = await uiForms(path.join(ROOT, 'apps', 'dashboard'));
//   ui.forms.badgeHtml({ tone: 'good', html: 'ok' }); ui.components.badge; ui.specimens.badge; ui.close();
// The caller gets react-dom/server through createRequire(path.join(dash, 'package.json')).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cliRead } from './cli-source.mjs';

const TSC_MS = 45000;

// the app's tsc on the scratch tsconfig, in a process group of its own, ended whole on the timeout
const runTsc = (tsc, project, cwd) => new Promise((resolve) => {
  let said = '';
  const p = spawn(tsc, ['-p', project], { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  p.stdout.on('data', (d) => { said += d; });
  p.stderr.on('data', (d) => { said += d; });
  const timer = setTimeout(() => { said += `\nui-forms: tsc ran past ${TSC_MS / 1000} s; ended`; try { process.kill(-p.pid, 'SIGKILL'); } catch {} }, TSC_MS);
  p.on('error', (e) => { clearTimeout(timer); resolve({ status: null, said: `${said}\n${e.message}` }); });
  p.on('close', (status) => { clearTimeout(timer); resolve({ status, said }); });
});

// drop the side-effect CSS imports; a relative specifier without an extension gets .js
export const rewrite = (js) => js
  .replace(/^\s*import\s+(['"])[^'"]+\.css\1;?[ \t]*\r?\n?/gm, '')
  .replace(/(\bfrom\s+|\bimport\s+|\bimport\s*\(\s*)(['"])(\.\.?\/[^'"]+?)\2/g, (m, lead, q, spec) => (/\.[cm]?js$/.test(spec) ? m : `${lead}${q}${spec}.js${q}`));

export async function uiForms(dash) {
  const ui = path.join(dash, 'src', 'shared', 'ui');
  const tsc = path.join(dash, 'node_modules', '.bin', 'tsc');
  if (!fs.existsSync(tsc)) throw new Error(`ui-forms: no ${tsc} (the app's node_modules aren't installed)`);
  const names = fs.readdirSync(ui).filter((f) => f.endsWith('.tsx') && !f.endsWith('.specimens.tsx')).map((f) => f.slice(0, -4)).sort();
  const dir = path.join(dash, `.ui-forms-${process.pid}`);
  const close = () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  close();
  fs.mkdirSync(dir, { recursive: true });
  try {
    const src = path.join(dash, 'src');
    const config = {
      compilerOptions: { jsx: 'react-jsx', module: 'ES2020', moduleResolution: 'bundler', target: 'ES2020', rootDir: src, outDir: dir, skipLibCheck: true, noEmitOnError: false, declaration: false, sourceMap: false, incremental: false },
      include: [path.join(ui, '*.tsx')],
    };
    const project = path.join(dir, 'tsconfig.json');
    fs.writeFileSync(project, `${JSON.stringify(config, null, 2)}\n`);
    const r = await runTsc(tsc, project, dash);
    // the emitted folder is ES modules: the app's package.json has no "type"
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
    const out = path.join(dir, 'shared', 'ui');
    for (const n of names) for (const f of [`${n}.js`, `${n}.specimens.js`]) {
      if (!fs.existsSync(path.join(out, f))) throw new Error(`ui-forms: tsc emitted no ${path.relative(dir, path.join(out, f))} (status ${r.status}): ${r.said.trim().split('\n').slice(-15).join('\n')}`);
    }
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
    for (const f of walk(dir)) fs.writeFileSync(f, rewrite(cliRead(fs.readFileSync, fs, f, 'utf8')));
    const forms = {}, components = {}, specimens = {};
    for (const n of names) {
      const mod = await import(pathToFileURL(path.join(out, `${n}.js`)).href);
      components[n] = mod.default;
      for (const [k, v] of Object.entries(mod)) if (/^[a-z][A-Za-z0-9]*Html$/.test(k) && typeof v === 'function') forms[k] = v;
      specimens[n] = (await import(pathToFileURL(path.join(out, `${n}.specimens.js`)).href)).specimens;
    }
    return { forms, specimens, components, dir, close };
  } catch (e) {
    close();
    throw e;
  }
}
