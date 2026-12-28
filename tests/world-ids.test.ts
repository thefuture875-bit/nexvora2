import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstParam, isUuid } from '../lib/world/ids.ts';

test('a uuid is accepted in either case, and nothing else is', () => {
  const uuid = 'db323ea8-3262-610f-f0c8-85bfc27a939c';
  assert.equal(isUuid(uuid), true);
  assert.equal(isUuid(uuid.toUpperCase()), true);
  for (const bad of [
    '',
    'abc',
    'task-1',
    'db323ea8-3262-610f-f0c8-85bfc27a939',
    'db323ea8-3262-610f-f0c8-85bfc27a939c1',
    '{db323ea8-3262-610f-f0c8-85bfc27a939c}',
    ' db323ea8-3262-610f-f0c8-85bfc27a939c',
    'db323ea8-3262-610f-f0c8-85bfc27a939z',
    null,
    undefined,
    42,
    {},
  ]) {
    assert.equal(isUuid(bad), false, String(bad));
  }
});

test('a repeated search parameter resolves to its first string', () => {
  assert.equal(firstParam('a'), 'a');
  assert.equal(firstParam(['a', 'b']), 'a');
  assert.equal(firstParam([]), null);
  assert.equal(firstParam(undefined), null);
});
