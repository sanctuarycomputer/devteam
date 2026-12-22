// What a kit command ran, for the tests that follow the launcher (kit-1748). The launcher runs the kit in its own
// process, so "which node process ran which script" no longer says which kit ran: one process runs two kit entries.
//
// entryTrace({ file, depth }): the text of a CommonJS file for NODE_OPTIONS=--require. In each node process it
//   appends to the file named by the environment variable `file` one line a script, in the order they start:
//   "<pid>\t<script>\t<DEVTEAM_LAUNCHED, or ->". The script a process starts (argv[1]) is noted first, as today's
//   recorder noted it, whether or not it exists or parses; then each kit entry (docs/devteam/scripts/devteam.mjs or
//   cli.mjs) the process loads or fails to parse, by its own path, so the launcher and the cli.mjs it runs in the same
//   process are two lines with one pid. A path is noted once a process. Past 8 node processes deep (counted in
//   `depth`) it exits 97, so no launcher or guard bug bounces without bound.
// readTrace(file): its lines as { pid, script, launched }, [] with no file.
// runningEntry(pid): the kit entry a live process runs. A process started as the launcher runs the one it holds open
//   for good (read twice, 100 ms apart, so a file it is only reading is never taken for it); any other, its argv[1].
//   Linux (/proc); null where the process can't be read.
import fs from 'node:fs';
import path from 'node:path';
import { cliRead } from './cli-source.mjs';

const MARK = '// devteam-launcher: kit-package@1';
const ENTRY = /\/docs\/devteam\/scripts\/(?:devteam|cli)\.mjs$/;

export const entryTrace = ({ file, depth }) => `const fs = require('fs');
const n = Number(process.env.${depth} || 0) + 1;
process.env.${depth} = String(n);
const to = process.env.${file};
const note = (s) => fs.appendFileSync(to, process.pid + '\\t' + s + '\\t' + (process.env.DEVTEAM_LAUNCHED || '-') + '\\n');
const entry = (p) => ${ENTRY}.test(p);
if (to && process.argv[1]) {
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  const seen = new Set();
  const once = (shown, p) => { const r = real(p); if (!seen.has(r)) { seen.add(r); note(shown); } };
  once(process.argv[1], require('path').resolve(process.argv[1]));
  const { Session } = require('inspector');
  const { fileURLToPath } = require('url');
  const s = new Session();
  s.connect();
  for (const ev of ['Debugger.scriptParsed', 'Debugger.scriptFailedToParse']) s.on(ev, ({ params: { url } }) => { if (url.startsWith('file:') && entry(fileURLToPath(url))) once(fileURLToPath(url), fileURLToPath(url)); });
  s.post('Debugger.enable');
}
if (n > 8) { process.stderr.write('depth stop: ' + n + ' node processes deep\\n'); process.exit(97); }
`;

export const readTrace = (file) => {
  let text = '';
  try { text = cliRead(fs.readFileSync, fs, file, 'utf8'); } catch {}
  return text.split('\n').filter(Boolean).map((l) => { const [pid, script, launched] = l.split('\t'); return { pid: Number(pid), script, launched }; });
};

export const runningEntry = (pid) => {
  const held = () => new Map(fs.readdirSync(`/proc/${pid}/fd`).map((fd) => { try { return [fd, fs.readlinkSync(`/proc/${pid}/fd/${fd}`)]; } catch { return [fd, '']; } }).filter(([, p]) => ENTRY.test(p)));
  try {
    const script = cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').split('\0').slice(1).find((a) => a && !a.startsWith('-')) ?? null;
    const at = script && path.resolve(fs.readlinkSync(`/proc/${pid}/cwd`), script);
    if (!at || cliRead(fs.readFileSync, fs, at, 'utf8').split('\n')[1] !== MARK) return at;
    const first = held();
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    const again = held();
    return [...first].find(([fd, p]) => again.get(fd) === p)?.[1] ?? at;
  } catch { return null; }
};
