// A stand-in for gh, for test/duty-kit-sync-due.test.mjs: the test puts a `gh` that runs this first
// on PATH. Every call is appended to FAKE_GH_LOG as one JSON line (its arguments). Only
// `gh api repos/<owner>/<repo>/releases?per_page=…` answers; anything else exits 1 with no output.
// FAKE_GH_MODE says how the releases call answers:
//   ok       prints the file FAKE_GH_RELEASES (GitHub's releases list, as JSON) and exits 0
//   fail     exits 1 with no output (gh logged out, offline, a 404)
//   hang     answers nothing for 30 s, then exits 0 with no output: the kit's timeout has to kill it first
//   garbage  prints text that isn't JSON and exits 0
import fs from 'node:fs';
import { cliRead } from '../../lib/cli-source.mjs';

const args = process.argv.slice(2);
if (process.env.FAKE_GH_LOG) fs.appendFileSync(process.env.FAKE_GH_LOG, `${JSON.stringify(args)}\n`);
const releases = args[0] === 'api' && /^repos\/[\w.-]+\/[\w.-]+\/releases\?per_page=\d+$/.test(args[1] ?? '');
if (!releases) process.exit(1);
const mode = process.env.FAKE_GH_MODE ?? 'ok';
if (mode === 'fail') process.exit(1);
if (mode === 'hang') setTimeout(() => {}, 30000);
else if (mode === 'garbage') process.stdout.write('not json at all\n');
else process.stdout.write(cliRead(fs.readFileSync, fs, process.env.FAKE_GH_RELEASES, 'utf8'));
