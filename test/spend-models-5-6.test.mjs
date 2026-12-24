// Spend prices Opus 5.6 and Sonnet 5.6 (Claude Code 2.1.354's `opus` and `sonnet`) at their list
// prices, and keeps pricing the 5.5 sessions already logged. Prices per million tokens, from
// platform.claude.com/docs/en/about-claude/pricing: Opus 5.6 $4 in, $20 out, $0.20 cache reads;
// Sonnet 5.6 $2 in, $10 out, $0.10 cache reads (0.05x input, as on 5.5). Fast mode: Opus 5.6 at
// 2x (where it runs fast); Sonnet 5.6 has none, so a fast Sonnet 5.6 response is said, not counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write, json } from './lib/kit.mjs';

test('spend: the 5.6 models at their list prices, the 5.5 ones still priced', () => {
  const F = fleetFixture('spend-5-6');
  try {
    const slug = fs.realpathSync(F.old).replace(/[^a-zA-Z0-9]/g, '-');
    const now = new Date().toISOString();
    const msg = (id, model, u) => JSON.stringify({ type: 'assistant', timestamp: now, message: { id, model, usage: u } });
    const u = { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 1000000, cache_creation_input_tokens: 0 };
    write(path.join(F.home, 'claude/projects', `${slug}--worktrees-responder`, 's.jsonl'), [
      // Opus 5.6: $0.004 + $0.02 + $0.20
      msg('o6', 'claude-opus-5-6', u),
      // Opus 5.6 fast, at 2x: $0.008 + $0.04 + $0.40
      msg('o6f', 'claude-opus-5-6', { ...u, speed: 'fast' }),
      // Sonnet 5.6: $0.002 + $0.01 + $0.10
      msg('s6', 'claude-sonnet-5-6', u),
      // Sonnet 5.6 has no fast mode: unpriced, said
      msg('s6f', 'claude-sonnet-5-6', { input_tokens: 0, output_tokens: 7000, speed: 'fast' }),
      // the 5.5 rows stay: Opus 5.5 as Opus 5.6, Sonnet 5.5 as Sonnet 5.6 (cache reads at 0.05x)
      msg('o5', 'claude-opus-5-5', u),
      msg('s5', 'claude-sonnet-5-5', u),
    ].join('\n') + '\n');
    const m = json(F.ok(F.old, ['metrics', '--json']));
    assert.equal(m.cost.by_model['claude-opus-5-6'].usd, 0.67, '$0.224 standard + $0.448 fast');
    assert.equal(m.cost.by_model['claude-sonnet-5-6'].usd, 0.11, '$0.112: cache reads at $0.10, not $0.20');
    assert.equal(m.cost.by_model['claude-opus-5-5'].usd, 0.22);
    assert.equal(m.cost.by_model['claude-sonnet-5-5'].usd, 0.11, 'Sonnet 5.5 cache reads are 0.05x too');
    assert.deepEqual(m.cost.unpriced_models, { 'claude-sonnet-5-6 (fast)': 7000 }, 'only the fast Sonnet 5.6 response is unpriced');
    assert.ok(!Object.keys(m.cost.unpriced_models).some((k) => /^claude-opus-5-6/.test(k)), 'Opus 5.6 is priced, standard and fast');
  } finally {
    F.done();
  }
});
