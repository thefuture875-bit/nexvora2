import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentAuthFromEnv, newSessionCookie, passwordMatches, sessionIsValid } from '../lib/cms/auth.ts';
import { hashPassword } from '../lib/world/auth.ts';

const SECRET = 'a'.repeat(48);

test('the admin reads its own environment names and falls back to the world console', () => {
  const own = contentAuthFromEnv({ CONTENT_OWNER_PASSWORD_HASH: 'h', CONTENT_SESSION_SECRET: 's' });
  assert.deepEqual([own.passwordHash, own.sessionSecret], ['h', 's']);

  const shared = contentAuthFromEnv({ WORLD_OWNER_PASSWORD_HASH: 'wh', WORLD_SESSION_SECRET: 'ws' });
  assert.deepEqual([shared.passwordHash, shared.sessionSecret], ['wh', 'ws']);

  const none = contentAuthFromEnv({});
  assert.deepEqual([none.passwordHash, none.sessionSecret], [null, null]);
});

test('a session cookie is valid only for the secret that signed it, and only until it expires', () => {
  const auth = { passwordHash: null, sessionSecret: SECRET, ttlHours: 1 };
  const cookie = newSessionCookie(auth);
  assert.equal(cookie.name, 'content_session');
  assert.equal(sessionIsValid(cookie.value, auth), true);
  assert.equal(sessionIsValid(cookie.value, { ...auth, sessionSecret: 'b'.repeat(48) }), false);
  assert.equal(sessionIsValid(undefined, auth), false);
  assert.equal(sessionIsValid('v1.1.nope', auth), false);
  const later = new Date(Date.now() + 2 * 3600 * 1000);
  assert.equal(sessionIsValid(cookie.value, auth, later), false);
});

test('the password is checked against the scrypt hash, never stored', () => {
  const hash = hashPassword('a long enough password');
  const auth = { passwordHash: hash, sessionSecret: SECRET, ttlHours: 1 };
  assert.equal(passwordMatches('a long enough password', auth), true);
  assert.equal(passwordMatches('the wrong password', auth), false);
  assert.equal(passwordMatches('anything', { ...auth, passwordHash: null }), false);
});

test('an unconfigured deployment cannot mint or accept a session', () => {
  const auth = contentAuthFromEnv({});
  assert.equal(sessionIsValid('v1.1.abc', auth), false);
  assert.throws(() => newSessionCookie(auth));
});
