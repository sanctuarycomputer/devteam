// Spend reads each session log as a stream of lines, never whole: a supervisor's Claude Code
// transcript ran to 845 MB, over node's longest string (~512 MB), so reading it whole threw, the file
// parsed as empty, and the biggest spender's spend went unmeasured. The test can't write 600 MB, so
// it makes the read small instead (DEVTEAM_TEST_READ_CHUNK, a few bytes a read, and
// DEVTEAM_TEST_MAX_LINE, the longest line it can hold, both far under the file's size): the same
// logs parse to the same totals as one chunk reads them, lines that cross every chunk edge
// included. A log that grew is read only from where the last parse stopped, with the same totals as
// a fresh parse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('spend: a transcript bigger than the read limit parses as a stream, the same as whole, and resumes where it stopped', () => {
  const F = fleetFixture('spend-stream');
  try {
    const slug = fs.realpathSync(F.old).replace(/[^a-zA-Z0-9]/g, '-');
    const dir = path.join(F.home, 'claude/projects', slug);
    const sup = path.join(dir, 'sup.jsonl');
    const cacheFile = path.join(F.old, 'docs/devteam/run/cache/usage.json');
    const at = new Date().toISOString();
    // each response's usage repeats on every line of its message; text with multi-byte characters so
    // chunk edges fall inside them
    const msg = (id, out, text = 'é漢字 ok') => JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model: 'claude-opus-4-7', content: [{ type: 'text', text }], usage: { input_tokens: 0, output_tokens: out } } });
    const lines = [JSON.stringify({ type: 'user', message: { content: 'start' } })];
    let expected = 0;
    for (let i = 0; i < 60; i++) { const out = 1000 * (i + 1); expected += out; lines.push(msg(`m${i}`, out), msg(`m${i}`, out, 'second block ✓')); }
    write(sup, lines.join('\n') + '\n');
    // a Codex session in this checkout: running totals, the cwd on its first line
    const cx = path.join(F.home, 'codex/sessions/2026/rollout-1.jsonl');
    const tc = (o) => JSON.stringify({ timestamp: at, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 0, output_tokens: o } } } });
    write(cx, [JSON.stringify({ timestamp: at, type: 'session_meta', payload: { cwd: fs.realpathSync(F.old) } }), JSON.stringify({ timestamp: at, type: 'turn_context', payload: { model: 'claude-sonnet-4-6' } }), tc(4000), tc(10000)].join('\n') + '\n');
    const size = fs.statSync(sup).size;
    const small = { DEVTEAM_TEST_READ_CHUNK: '7', DEVTEAM_TEST_MAX_LINE: '4096' };
    assert.ok(size > 4 * 4096, `the transcript (${size} bytes) is far over the injected limit`);
    const cost = (env = {}) => json(F.ok(F.old, ['metrics', '--json'], env)).cost.by_model;
    const fresh = (env) => { fs.rmSync(cacheFile, { force: true }); return cost(env); };

    // one chunk holds the whole file: the old whole-file read's totals
    const whole = fresh();
    assert.equal(whole['claude-opus-4-7'].output_tokens, expected, 'each message counted once, the whole-file way');
    assert.equal(whole['claude-sonnet-4-6'].output_tokens, 10000, 'the Codex session by its running totals');
    // 7 bytes a read, no line over 4 KB held: the file is many times the limit and still parses, the same
    const streamed = fresh(small);
    assert.deepEqual(streamed, whole, 'a file over the read limit parses to the same totals, not zero');

    // a line too long to hold is skipped, and only it: the rest still count
    write(sup, [...lines, msg('huge', 5, 'x'.repeat(5000))].join('\n') + '\n');
    assert.equal(fresh(small)['claude-opus-4-7'].output_tokens, expected, 'the over-long line is skipped, the others counted');
    write(sup, lines.join('\n') + '\n');

    // resumed: a parse saves where it stopped; what is appended after it is read from there
    fresh(small);
    const saved = JSON.parse(cliRead(fs.readFileSync, fs, cacheFile, 'utf8'))[sup];
    assert.equal(saved.resume?.off, fs.statSync(sup).size, 'the parse saved the offset it read to');
    // the last message's next line (the same id: counted once), then a new message, and a line still
    // being written (no newline yet)
    fs.appendFileSync(sup, `${msg('m59', 60000, 'third block')}\n${msg('n1', 7)}\n${msg('n2', 11).slice(0, 40)}`);
    const resumed = cost(small);
    assert.equal(resumed['claude-opus-4-7'].output_tokens, expected + 7, 'the appended message counted, the boundary one once');
    const after = JSON.parse(cliRead(fs.readFileSync, fs, cacheFile, 'utf8'))[sup];
    assert.equal(after.resume, undefined, 'a line still being written saves no resume point');
    fs.appendFileSync(sup, `${msg('n2', 11).slice(40)}\n`);
    fs.appendFileSync(cx, `${tc(15000)}\n`);
    const grown = cost(small);
    assert.deepEqual(grown, fresh(), 'a grown log parses to what a fresh whole parse gives');
    assert.equal(grown['claude-opus-4-7'].output_tokens, expected + 18);
    assert.equal(grown['claude-sonnet-4-6'].output_tokens, 15000);
    // the resumed parse read only the tail: with the saved records emptied it has just the new one
    fs.appendFileSync(sup, `${msg('n3', 13)}\n`);
    const c = JSON.parse(cliRead(fs.readFileSync, fs, cacheFile, 'utf8'));
    for (const k of Object.keys(c[sup].byCwd)) c[sup].byCwd[k] = [];
    fs.writeFileSync(cacheFile, JSON.stringify(c));
    assert.equal(cost(small)['claude-opus-4-7'].output_tokens, 13, 'only the appended line was read');
    // a saved offset whose start no longer matches (another file in its place): parsed whole again
    fs.appendFileSync(sup, `${msg('n4', 17)}\n`);
    const d = JSON.parse(cliRead(fs.readFileSync, fs, cacheFile, 'utf8'));
    d[sup].resume.head = 'not-this-file';
    fs.writeFileSync(cacheFile, JSON.stringify(d));
    assert.equal(cost(small)['claude-opus-4-7'].output_tokens, expected + 48, 'a different start: parsed whole, nothing doubled');
  } finally {
    F.done();
  }
});
