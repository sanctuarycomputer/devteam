// kit-1418 (outside-door@1): a fake gh and gitleaks for the tests of outside writers (outsideAllowed,
// outsideScan; kit-1419's observe --source outside, kit-1423's observe-import). Fixture programs on a
// PATH of their own: bin/gh answers `gh repo view <spec> --json visibility …` with the visibility set
// here, and bin/gitleaks answers `gitleaks version` and `gitleaks stdin`, reporting each occurrence of
// the secrets set here in the text it reads, as gitleaks' JSON report does (and, as gitleaks does, none
// on a line holding gitleaks:allow unless it runs with --ignore-gitleaks-allow). Each program logs every
// call (its arguments, folder and, for gitleaks stdin, what it read) for the tests to count. bin comes
// first on the PATH, so its gh is the one run, and the PATH holds no real gitleaks: a folder of the
// caller's PATH that has one is left out (git and sh are linked into bin, in case it held them).
//
//   const fake = outsideDoorFake(dir, { visibility: 'PRIVATE', gitleaks: true, secrets: [] });
//   spawnSync(…, { env: fake.env({ ...env }) })   // PATH; fake.env(base, ms) sets DEVTEAM_GH_TIMEOUT_MS too, and
//                                                 // DEVTEAM_TEST, without which the kit ignores it (kit-1653)
//   fake.visibility('PUBLIC' | 'INTERNAL' | 'PRIVATE' | 'FAIL' | 'HANG' | 'SLOW <ms> <text>' | any text)
//                                                 // SLOW: <text>, after <ms>
//   fake.gitleaks(false)                          // gitleaks off the path; true puts it back
//   fake.secrets([{ rule: 'github-pat', secret: 'ghp_…' }])
//   fake.scanMode('ok' | 'fail' | 'garbage' | 'fail-report')  // fail: exit 2, no report; garbage: not
//                                                 // JSON; fail-report: a report ([]) and exit 2
//   fake.versionExit(3)                           // gitleaks version exits 3 (0 puts it back)
//   fake.ghCalls(), fake.gitleaksCalls()          // [{ args, cwd, env, input? }]; env: GH_HOST and GH_REPO
//                                                 // (gh), GITLEAKS_CONFIG and GITLEAKS_CONFIG_TOML, as set
//
// The contract outside-door@1 (devteam.mjs, after the self-model region), which these fakes stand behind:
//   outsideAllowed(system) → { ok: true, system, question, visibility: 'PRIVATE' }
//                          | { ok: false, reason, why }   (why: one plain sentence)
//     reason, the first guard that fails, in order: bad-system; no-gitleaks; repo-unknown, repo-timeout,
//     repo-unread, repo-public, repo-internal (origin fetching from and pushing to one GitHub repo,
//     which its own gh read, every call, says is exactly PRIVATE); no-question,
//     not-door, unanswered, many-systems, not-owner, not-yes, not-recommended (the latest answered
//     one-way-door question naming outside:<system> as a whole token, and no other system, answered
//     by the owner's own pick with its recommendation, Yes).
//   outsideScan(lines) → { lines, redacted, problems: [{ row, rule, why }] }
//                      | { lines: null, redacted: 0, problems: [], error }   (nothing may be written)
//     one gitleaks stdin run (the project's .gitleaks.toml, --ignore-gitleaks-allow); each secret, or
//     each run of secrets that overlap, becomes one '[secret]' in subject, detail and imported.props
//     strings and string array items of deep copies; row is 1-based (lines[row - 1]), or null; any row with a
//     problem is refused, and a caller re-fits a redacted line and scans it again.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const GH = (state) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const state = ${JSON.stringify(state)};
const args = process.argv.slice(2);
const env = Object.fromEntries(['GH_HOST', 'GH_REPO'].filter((k) => k in process.env).map((k) => [k, process.env[k]]));
fs.appendFileSync(path.join(state, 'gh-calls.jsonl'), JSON.stringify({ args, cwd: process.cwd(), env }) + '\\n');
if (!(args[0] === 'repo' && args[1] === 'view' && args.includes('--json') && args[args.indexOf('--json') + 1] === 'visibility')) { process.stderr.write('fake gh: only repo view --json visibility\\n'); process.exit(1); }
const v = fs.readFileSync(path.join(state, 'visibility'), 'utf8');
if (v === 'FAIL') { process.stderr.write('fake gh: HTTP 404: Not Found\\n'); process.exit(1); }
const slow = /^SLOW (\\d+) ([\\s\\S]*)$/.exec(v);
if (v === 'HANG') setInterval(() => {}, 1 << 30);
else if (slow) setTimeout(() => process.stdout.write(slow[2] + '\\n'), Number(slow[1]));
else process.stdout.write(v + '\\n');
`;

const GITLEAKS = (state) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const state = ${JSON.stringify(state)};
const args = process.argv.slice(2);
const env = Object.fromEntries(['GITLEAKS_CONFIG', 'GITLEAKS_CONFIG_TOML'].filter((k) => k in process.env).map((k) => [k, process.env[k]]));
const log = (o) => fs.appendFileSync(path.join(state, 'gitleaks-calls.jsonl'), JSON.stringify({ args, cwd: process.cwd(), env, ...o }) + '\\n');
const { mode = 'ok', secrets = [], versionExit = 0 } = JSON.parse(fs.readFileSync(path.join(state, 'gitleaks.json'), 'utf8'));
if (args[0] === 'version') { log({}); process.stdout.write('8.30.1\\n'); process.exit(versionExit); }
if (args[0] !== 'stdin') { log({}); process.stderr.write('fake gitleaks: only version and stdin\\n'); process.exit(1); }
const input = fs.readFileSync(0, 'utf8');
log({ input });
if (mode === 'fail') { process.stderr.write('fake gitleaks: failed\\n'); process.exit(2); }
if (mode === 'garbage') { process.stdout.write('not a report\\n'); process.exit(0); }
if (mode === 'fail-report') { process.stdout.write('[]\\n'); process.exit(2); }
const hits = [];
input.split('\\n').forEach((line, i) => {
  if (line.includes('gitleaks:allow') && !args.includes('--ignore-gitleaks-allow')) return;
  for (const { rule, secret } of secrets) for (let at = line.indexOf(secret); at >= 0; at = line.indexOf(secret, at + 1)) {
    hits.push({ RuleID: rule, Description: 'fake', StartLine: i + 1, EndLine: i + 1, StartColumn: at + 1, EndColumn: at + secret.length, Match: secret, Secret: secret, File: '', Commit: '', Fingerprint: ':' + rule + ':' + (i + 1) });
  }
});
process.stdout.write(JSON.stringify(hits, null, 1) + '\\n');
const e = args.indexOf('--exit-code');
process.exit(hits.length ? (e >= 0 ? Number(args[e + 1]) : 1) : 0);
`;

const has = (dir, name) => { try { fs.accessSync(path.join(dir, name), fs.constants.X_OK); return true; } catch { return false; } };

export function outsideDoorFake(dir, { visibility = 'PRIVATE', gitleaks = true, secrets = [] } = {}) {
  const bin = path.join(dir, 'bin');
  const state = path.join(dir, 'state');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(state, { recursive: true });
  for (const f of ['gh-calls.jsonl', 'gitleaks-calls.jsonl']) fs.writeFileSync(path.join(state, f), '');
  fs.writeFileSync(path.join(bin, 'gh'), GH(state), { mode: 0o755 });
  for (const tool of ['git', 'sh']) {
    const real = execFileSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).trim();
    if (!fs.existsSync(path.join(bin, tool))) fs.symlinkSync(real, path.join(bin, tool));
  }
  const PATH = [bin, ...String(process.env.PATH ?? '').split(path.delimiter).filter((d) => d && path.resolve(d) !== path.resolve(bin) && !has(d, 'gitleaks'))].join(path.delimiter);
  let scan = { mode: 'ok', secrets, versionExit: 0 };
  const writeScan = () => fs.writeFileSync(path.join(state, 'gitleaks.json'), JSON.stringify(scan));
  const calls = (f) => fs.readFileSync(path.join(state, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const fake = {
    dir, bin, state, PATH,
    env: (base = process.env, ghTimeoutMs) => ({ ...base, PATH, ...(ghTimeoutMs === undefined ? {} : { DEVTEAM_TEST: '1', DEVTEAM_GH_TIMEOUT_MS: String(ghTimeoutMs) }) }),
    visibility: (v) => fs.writeFileSync(path.join(state, 'visibility'), v),
    gitleaks: (on) => { const f = path.join(bin, 'gitleaks'); if (on) fs.writeFileSync(f, GITLEAKS(state), { mode: 0o755 }); else fs.rmSync(f, { force: true }); },
    secrets: (list) => { scan = { ...scan, secrets: list }; writeScan(); },
    scanMode: (mode) => { scan = { ...scan, mode }; writeScan(); },
    versionExit: (code) => { scan = { ...scan, versionExit: code }; writeScan(); },
    ghCalls: () => calls('gh-calls.jsonl'),
    gitleaksCalls: () => calls('gitleaks-calls.jsonl'),
  };
  fake.visibility(visibility);
  fake.gitleaks(gitleaks);
  writeScan();
  return fake;
}
