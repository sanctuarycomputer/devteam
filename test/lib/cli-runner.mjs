// One warm node process for cli.mjs: started ahead of time, it waits for one request in its slot
// directory, then becomes that command (its cwd, its environment, its argv) and imports the
// script, exactly as `node <script> <args>` would run it, and exits. Its stdout and stderr are the
// slot's files; its exit code is written to the slot's exit file.
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cliRead } from './cli-source.mjs';

// the shared temp dir (test/run.mjs names it), read before a test's env replaces this one's
const shared = process.env.DEVTEAM_TEST_SHARED_TMP || os.tmpdir();
const slot = process.argv[2];
const parent = Number(process.argv[3]);
// run any other way (a bare `node --test` finds every file under test/), it does nothing
if (!slot || !parent) process.exit(0);
// The compile cache (below) gains entries for every kit checkout and every test's fresh repo, and V8
// never removes one. run.mjs trims it as a run starts; a file run on its own (`node --test <file>`)
// goes past run.mjs, so a runner checks too, at most once in CHECK_MS: past TRIM_AT it is trimmed,
// oldest first, to half of that. The folder stays under 200 MB: TRIM_AT and what CHECK_MS can add.
const cache = path.join(shared, 'devteam-kit-compile-cache');
const TRIM_AT = 150e6;
const CHECK_MS = 10_000;
const stamp = path.join(cache, 'checked');
const checked = () => { try { return Math.abs(Date.now() - fs.statSync(stamp).mtimeMs) < CHECK_MS; } catch { return false; } };
// a real folder only: a link's target is someone else's, and the stamp would be written there
const real = () => { try { return fs.lstatSync(cache).isDirectory(); } catch { return false; } };
if (real() && !checked()) {
  // stamped once the trim is done, so one cut short is done again by the next runner.
  // ?trim: a copy of its own, so a call on run.mjs itself still loads it afresh and runs its main
  try { (await import('../run.mjs?trim')).pruneCompileCache(shared, TRIM_AT); fs.writeFileSync(stamp, ''); } catch {}
}
const req = path.join(slot, 'req.json');
fs.writeFileSync(path.join(slot, 'ready'), '');
const got = await new Promise((resolve) => {
  const check = () => { if (fs.existsSync(req)) { clearInterval(t); w.close(); resolve(true); } };
  // the test process that made this slot is gone: nothing will ever ask
  const t = setInterval(() => { try { process.kill(parent, 0); } catch { clearInterval(t); w.close(); resolve(false); } check(); }, 50);
  const w = fs.watch(slot, check);
  check();
});
if (!got) process.exit(0);
const r = JSON.parse(cliRead(fs.readFileSync, fs, req, 'utf8'));
process.chdir(r.cwd);
for (const k of Object.keys(process.env)) delete process.env[k];
Object.assign(process.env, r.env);
process.argv = [process.execPath, r.script, ...r.args];
// written whole, then renamed: the test process reads the code the moment the file appears
const done = (code) => { fs.writeFileSync(path.join(slot, 'exit.tmp'), String(code)); fs.renameSync(path.join(slot, 'exit.tmp'), path.join(slot, 'exit')); };
// and written last (kit-950): the script's own exit listeners (the kit writes run/cache as it ends)
// run before it, or the test would read what they write before they write it. Each exit listener
// the script adds, however it adds it, moves this one back behind it.
const on = process.on;
for (const m of ['on', 'addListener', 'once', 'prependListener', 'prependOnceListener']) {
  const add = process[m];
  process[m] = function (event, fn) {
    const r = add.call(this, event, fn);
    if (event === 'exit' && fn !== done) { process.removeListener('exit', done); on.call(process, 'exit', done); }
    return r;
  };
}
process.on('exit', done);
// V8's code cache for the script (Node 22.1+): the same code, compiled once rather than on every call
module.enableCompileCache?.(cache);
await import(pathToFileURL(r.script).href);
