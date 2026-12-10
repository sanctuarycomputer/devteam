// Spend prices a fast-mode response (Claude Code logs "speed": "fast" in its usage) at the model's
// fast rates, cache reads included, and says a fast response on a model with no fast rate rather
// than count it at standard rates. The responder runs in fast mode by default (supervisor.md §13).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write, json } from './lib/kit.mjs';

test('spend: fast-mode responses at fast rates, a model with none said, not undercounted', () => {
  const F = fleetFixture('spend-fast');
  try {
    const slug = fs.realpathSync(F.old).replace(/[^a-zA-Z0-9]/g, '-');
    const now = new Date().toISOString();
    const msg = (id, model, u) => JSON.stringify({ type: 'assistant', timestamp: now, message: { id, model, usage: u } });
    // the responder's session, in its own worktree's folder
    write(path.join(F.home, 'claude/projects', `${slug}--worktrees-responder`, 's.jsonl'), [
      // fast on Opus 5.5: 1k in at $8, 1k out at $40, 1M cache reads at $0.40 (2x standard, cache included)
      msg('f1', 'claude-opus-5-5', { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 1000000, cache_creation_input_tokens: 0, speed: 'fast' }),
      // standard on Opus 4.7: 10k out at $25
      msg('s1', 'claude-opus-4-7', { input_tokens: 0, output_tokens: 10000, speed: 'standard' }),
      // fast on Opus 4.7, which has no fast rate: unpriced, not $25
      msg('f2', 'claude-opus-4-7', { input_tokens: 0, output_tokens: 10000, speed: 'fast' }),
    ].join('\n') + '\n');
    const m = json(F.ok(F.old, ['metrics', '--json']));
    assert.equal(m.cost.by_model['claude-opus-5-5'].usd, 0.45, 'fast at 2x: $0.008 + $0.04 + $0.40, not the standard $0.224');
    assert.equal(m.cost.by_model['claude-opus-4-7'].usd, 0.25, 'a standard response keeps the standard rate');
    assert.deepEqual(m.cost.unpriced_models, { 'claude-opus-4-7 (fast)': 10000 }, 'a fast response with no fast rate is unpriced, named as fast');
    assert.ok(m.findings.some((f) => f.kind === 'unpriced-model' && /claude-opus-4-7 \(fast\)/.test(f.subject)), 'and said, so spend is known to undercount');
  } finally {
    F.done();
  }
});
