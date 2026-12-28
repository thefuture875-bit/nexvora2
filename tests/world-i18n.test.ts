import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DICTIONARY, WORLD_LANGS, statusLabel } from '../lib/world/i18n.ts';
import { TASK_STATUSES } from '../lib/world/types.ts';

test('both languages define the same keys and none is empty', () => {
  const en = Object.keys(DICTIONARY.en).sort();
  const ar = Object.keys(DICTIONARY.ar).sort();
  assert.deepEqual(ar, en);
  for (const lang of WORLD_LANGS) {
    for (const [key, value] of Object.entries(DICTIONARY[lang])) {
      assert.ok(value.trim().length > 0, `${lang}.${key} is empty`);
    }
  }
});

test('every task status has a label in both languages', () => {
  for (const lang of WORLD_LANGS) {
    for (const status of TASK_STATUSES) {
      assert.ok(statusLabel(lang, status).length > 0, `${lang}/${status}`);
    }
  }
  assert.equal(statusLabel('en', 'cancelled'), 'cancelled');
});
