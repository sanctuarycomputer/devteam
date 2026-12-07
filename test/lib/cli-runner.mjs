// One warm node process for cli.mjs: started ahead of time, it waits for one request in its slot
// directory, then becomes that command (its cwd, its environment, its argv) and imports the
// script, exactly as `node <script> <args>` would run it, and exits. Its stdout and stderr are the
// slot's files; its exit code is written to the slot's exit file.
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// the shared temp dir (test/run.mjs names it), read before a test's env replaces this one's
const shared = process.env.DEVTEAM_TEST_SHARED_TMP || os.tmpdir();
const slot = process.argv[2];
const parent = Number(process.argv[3]);
// run any other way (a bare `node --test` finds every file under test/), it does nothing
if (!slot || !parent) process.exit(0);
const req = path.join(slot, 'req.json');
fs.writeFileSync(path.join(slot, 'ready'), '');
const got = await new Promise((resolve) => {
  const check = () => { if (fs.existsSync(req)) { clearInterval(t); w?.close(); resolve(true); } };
  // the test process that made this slot is gone: nothing will ever ask
  const t = setInterval(() => { try { process.kill(parent, 0); } catch { clearInterval(t); w?.close(); resolve(false); } check(); }, 50);
  // The watch only hurries the 50 ms poll above. A machine whose inotify watches are all taken (on
  // the box, a watchman daemon over whole repos and their node_modules filled the user's 524288)
  // refuses it with ENOSPC; the poll alone still serves, so that is never this call's failure.
  let w = null;
  try { w = fs.watch(slot, check); w.on('error', () => { try { w.close(); } catch {} }); } catch { w = null; }
  check();
});
if (!got) process.exit(0);
const r = JSON.parse(fs.readFileSync(req, 'utf8'));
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
module.enableCompileCache?.(path.join(shared, 'devteam-kit-compile-cache'));
await import(pathToFileURL(r.script).href);
