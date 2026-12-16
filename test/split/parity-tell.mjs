#!/usr/bin/env node
// The parity tell (kit-1784): on a pull request, which failing tests its parity report (parity@1,
// test/split/parity.mjs) adds to main's last one, grouped by file, each with its first error line.
//   node test/split/parity-tell.mjs --pr <parity.json> (--main <parity.json> [--main-run <url>] [--main-behind <n>] | --main-why <text>) [--summary <file>]
// main's report is the newest of main's scheduled ones in the pull request's history (the workflow picks it);
// --main-behind is how many merges main took after it and before the pull request's base: a failure one of
// them added shows as the pull request's, and the note says so.
// It appends the note to --summary (the job summary) and prints it as one workflow annotation on
// stdout: a warning when the pull request adds a failure, else a notice. It never fails: whatever it
// can't read, it says so in the note, and it exits 0, so it never blocks a merge. Node 18+, built-ins only.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LIST_CAP = 200;
export const REPORT_MAX = 64 * 1024 * 1024;
export const ANNOTATION_MAX = 4000;

// a report's failing tests, or why it can't be read: a JSON object whose failing is a list of
// { file: string, name: string|null }
export function readReport(file) {
  if (!file) return { why: 'no file named' };
  let st;
  try { st = fs.statSync(file); } catch { return { why: 'not found' }; }
  if (!st.isFile()) return { why: 'not a file' };
  if (st.size > REPORT_MAX) return { why: `over ${REPORT_MAX} bytes` };
  let r;
  try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { why: `not JSON (${e.message})` }; }
  if (!r || typeof r !== 'object' || !Array.isArray(r.failing)) return { why: 'no list of failing tests' };
  if (!r.failing.every((f) => f && typeof f === 'object' && typeof f.file === 'string' && (typeof f.name === 'string' || f.name === null))) return { why: 'a failing test without a file or name' };
  return { report: r };
}

// The ids the kit makes while a test runs that are matched from run to run, two shapes: a log id,
// <letter>-<yyyymmdd>-<hhmmssmmm>, with whatever follows it (-<writer>) kept; and an operator's, ot- or ou-,
// the same time and six random hex characters. Only the time (and the hex) goes: the letter and the writer
// still count, and so does every other number in a name. A kit id with other run-time parts (a log id that
// ends in random hex, a session's writer with its own time) isn't matched: such a test still reads as added.
const RUN_ID = /(?<![\w-])(?:([a-z]-)20\d{6}-\d{9}|(o[tu]-)20\d{6}-\d{9}-[0-9a-f]{6})(?!\w)/g;
const exactKey = (f) => JSON.stringify([f.file, f.name]);
const runKey = (f) => JSON.stringify([f.file, f.name === null ? null : f.name.replace(RUN_ID, '$1$2<run>')]);

// the failing tests in pr that main's report doesn't have, by file and name; a name twice in a file is
// two tests, so pr's second one is added only when main has fewer than two. What no exact name matches is
// matched again with the kit's run-time ids taken out, counted the same way: two names that read alike
// then are still two tests. The rows keep their real names.
export function added(pr, main) {
  let mine = pr.failing, theirs = main.failing;
  for (const keyOf of [exactKey, runKey]) {
    const left = new Map();
    for (const f of theirs) { const k = keyOf(f); if (left.has(k)) left.get(k).push(f); else left.set(k, [f]); }
    mine = mine.filter((f) => !left.get(keyOf(f))?.shift());
    theirs = [...left.values()].flat();
  }
  return mine;
}

const short = (sha) => (typeof sha === 'string' ? sha.slice(0, 8) : '?');
const code = (s) => `\`${String(s).replace(/`/g, "'")}\``;
const list = (xs) => (Array.isArray(xs) ? xs.filter((x) => typeof x === 'string') : []);
const err = (f) => (typeof f.error === 'string' || typeof f.error_at === 'string'
  ? `first error${typeof f.error === 'string' ? ` "${f.error}"` : ''}${typeof f.error_at === 'string' ? ` at ${f.error_at}` : ''}`
  : 'no first error line in the report');

// { md, level, title, text }: the note as markdown, and as one annotation
export function note({ pr, prWhy, main, mainWhy, mainRun, mainBehind }) {
  const title = 'Parity';
  // a report whose tree wasn't built lists no failing test: it says nothing about what changed
  if (pr && pr.split?.ok === false) { prWhy = `its tree wasn't built: ${String(pr.split.error ?? 'no error given').split('\n')[0]}`; pr = null; }
  if (main && main.split?.ok === false) { mainWhy = `its tree wasn't built: ${String(main.split.error ?? 'no error given').split('\n')[0]}`; main = null; }
  if (!pr) return { level: 'notice', title, md: `**Parity:** this pull request's parity report couldn't be read (${prWhy}), so nothing was compared.\n`, text: `This pull request's parity report couldn't be read (${prWhy}), so nothing was compared.` };
  if (!main) return { level: 'notice', title, md: `**Parity:** main's last parity report couldn't be read (${mainWhy}), so nothing was compared.\n`, text: `Main's last parity report couldn't be read (${mainWhy}), so nothing was compared.` };
  const behind = Number.isInteger(mainBehind) && mainBehind > 0 ? mainBehind : 0;
  const against = `main's last report (main at ${short(main.sha)}${mainRun ? `, ${mainRun}` : ''}${behind ? `, ${behind} merge${behind === 1 ? '' : 's'} before this pull request's base` : ''})`;
  const prMissing = list(pr.missing_parts), mainMissing = list(main.missing_parts);
  const files0 = (r) => (Array.isArray(r.not_compared) ? r.not_compared : []).map((x) => x?.file).filter((f) => typeof f === 'string');
  const prLate = files0(pr);
  const late = prLate.length ? `not compared: ${prLate.slice(0, 5).map(code).join(', ')}${prLate.length > 5 ? ` and ${prLate.length - 5} more` : ''}` : '';
  const part = prMissing.length || late ? ` among the ${[prMissing.length ? 'parts' : '', late ? 'files' : ''].filter(Boolean).join(' and ')} that ran (${[prMissing.length ? `missing: ${prMissing.join(', ')}` : '', late].filter(Boolean).join('; ')})` : '';
  const add = added(pr, main);
  if (!add.length) {
    const line = `This pull request adds no failing test to ${against}${part}.`;
    return { level: 'notice', title, md: `**Parity:** ${line}\n`, text: line };
  }
  const uncompared = new Set(files0(main));
  const byFile = new Map();
  for (const f of add) { if (!byFile.has(f.file)) byFile.set(f.file, []); byFile.get(f.file).push(f); }
  const files = [...byFile.keys()].sort();
  const head = `This pull request adds ${add.length} failing test${add.length === 1 ? '' : 's'} in ${files.length} file${files.length === 1 ? '' : 's'} to ${against}${part}.`;
  const L = [`**Parity:** ${head}`, ''];
  if (behind) L.push(`Main took ${behind} merge${behind === 1 ? '' : 's'} after that report and before this pull request's base: a failure one of them added shows here too.`, '');
  if (mainMissing.length) L.push(`Main's report is missing parts (${mainMissing.join(', ')}): a failure in one of them may not be new.`, '');
  let shown = 0;
  for (const file of files) {
    if (shown >= LIST_CAP) break;
    const rows = byFile.get(file);
    L.push(`### ${code(file)} (${rows.length})${uncompared.has(file) ? ': main\'s run didn\'t compare this file, so these may not be new' : ''}`, '');
    for (const f of rows) {
      if (shown >= LIST_CAP) break;
      L.push(`- ${f.name === null ? 'the file as a whole' : f.name} (${typeof f.why === 'string' ? f.why : 'failing'}); ${err(f)}`);
      shown++;
    }
    L.push('');
  }
  if (shown < add.length) L.push(`… and ${add.length - shown} more (the run's parity-report artifact has them all)`, '');
  const md = `${L.join('\n').replace(/\n+$/, '')}\n`;
  let text = md.replace(/\*\*Parity:\*\* /, '');
  if (text.length > ANNOTATION_MAX) text = `${text.slice(0, ANNOTATION_MAX)}\n… cut: the job summary has the whole note`;
  return { level: 'warning', title, md, text };
}

// GitHub's workflow-command escaping: the message and the title on one line, so a test name can't start a command
const escData = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escProp = (s) => escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
export const annotation = ({ level, title, text }) => `::${level} title=${escProp(title)}::${escData(text)}`;

export function parseArgs(argv) {
  const o = {};
  const FLAGS = { '--pr': 'pr', '--main': 'main', '--main-run': 'mainRun', '--main-behind': 'mainBehind', '--main-why': 'mainWhy', '--summary': 'summary' };
  for (let i = 0; i < argv.length; i++) {
    const k = FLAGS[argv[i]];
    if (!k || i + 1 >= argv.length) return { error: `unknown or empty option ${argv[i]}` };
    o[k] = argv[++i];
  }
  return o;
}

export function main(argv, { out = process.stdout } = {}) {
  const o = parseArgs(argv);
  let n;
  if (o.error) n = { level: 'notice', title: 'Parity', md: `**Parity:** the tell was called wrongly (${o.error}), so nothing was compared.\n`, text: `The tell was called wrongly (${o.error}), so nothing was compared.` };
  else {
    const p = readReport(o.pr);
    const m = o.main ? readReport(o.main) : { why: o.mainWhy || 'no report named' };
    n = note({ pr: p.report, prWhy: p.why, main: m.report, mainWhy: m.why, mainRun: o.mainRun, mainBehind: /^\d+$/.test(o.mainBehind ?? '') ? Number(o.mainBehind) : undefined });
  }
  if (o.summary) { try { fs.appendFileSync(o.summary, `${n.md}\n`); } catch {} }
  out.write(`${annotation(n)}\n`);
  return 0;
}

const isEntry = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (isEntry()) { try { main(process.argv.slice(2)); } catch (e) { process.stdout.write(`::notice title=Parity::the tell stopped (${escData(String(e?.message ?? e))}), so nothing was compared\n`); } process.exitCode = 0; }
