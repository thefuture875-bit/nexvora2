import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_PRICES, costUsd, isPriced, priceFor } from '../lib/world/ai/pricing.ts';
import { UnknownModelError } from '../lib/world/ai/errors.ts';
import { PROVIDERS } from '../lib/world/types.ts';

const usage = (tokensIn: number, tokensOut: number, cachedTokens = 0) => ({ tokensIn, tokensOut, cachedTokens });

test('every priced model has at least one window in date order', () => {
  for (const provider of PROVIDERS) {
    for (const [model, windows] of Object.entries(MODEL_PRICES[provider])) {
      assert.ok(windows.length >= 1, `${provider}/${model}`);
      const dates = windows.map((window) => window.from);
      assert.deepEqual(dates, [...dates].sort(), `${provider}/${model} windows are ordered`);
      for (const window of windows) {
        assert.ok(window.price.inputPerMTok >= 0 && window.price.outputPerMTok >= 0, `${provider}/${model} prices`);
      }
    }
  }
});

test('the price in force depends on the date', () => {
  const before = new Date('2026-12-31T23:00:00.000Z');
  const after = new Date('2027-01-01T00:00:00.000Z');
  assert.equal(priceFor('gemini', 'gemini-flash-latest', before)?.inputPerMTok, 0.75);
  assert.equal(priceFor('gemini', 'gemini-flash-latest', after)?.inputPerMTok, 1.5);
  assert.equal(priceFor('gemini', 'gemini-flash-latest', before)?.outputPerMTok, 3.75);
  assert.equal(priceFor('gemini', 'gemini-flash-latest', after)?.outputPerMTok, 7.5);
  assert.equal(priceFor('gemini', 'gemini-3.5-flash-lite', after)?.inputPerMTok, 0.3);
  assert.equal(priceFor('gemini', 'nope'), null);
  assert.equal(priceFor('anthropic', 'claude-sonnet-5-6')?.outputPerMTok, 10);
  assert.equal(isPriced('openai', 'gpt-6-luna'), true);
  assert.equal(isPriced('openai', 'gpt-0'), false);
});

test('cost is input plus output, with cached input charged at its own rate', () => {
  const at = new Date('2026-12-27T00:00:00.000Z');
  // 1000 in at $0.75/M plus 500 out at $3.75/M
  assert.equal(costUsd('gemini', 'gemini-flash-latest', usage(1000, 500), at), 0.002625);
  // 400 cached at $0.075/M, 600 fresh at $0.75/M, 500 out at $3.75/M
  assert.equal(costUsd('gemini', 'gemini-flash-latest', usage(1000, 500, 400), at), 0.002355);
  // cached tokens above the input count cannot make the cost negative
  assert.equal(costUsd('gemini', 'gemini-flash-latest', usage(100, 0, 5000), at), 0.000008);
  // a model with no published cached rate charges cached tokens at the input rate
  assert.equal(costUsd('openai', 'gpt-6-luna', usage(1000, 0, 1000), at), 0.0001);
  assert.equal(costUsd('gemini', 'gemini-flash-latest', usage(0, 0), at), 0);
});

test('an unpriced model is refused instead of costing zero', () => {
  assert.throws(() => costUsd('gemini', 'gemini-9-imaginary', usage(10, 10)), UnknownModelError);
  assert.throws(() => costUsd('gemini', 'gemini-9-imaginary', usage(10, 10)), /no price is recorded for gemini\/gemini-9-imaginary/);
});
