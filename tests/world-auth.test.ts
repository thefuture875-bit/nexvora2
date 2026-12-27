import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthConfigError,
  DEFAULT_TTL_HOURS,
  LoginThrottle,
  SESSION_COOKIE,
  createSession,
  hashPassword,
  parseCookieHeader,
  requireSession,
  sessionFromRequest,
  verifyPassword,
  verifySession,
} from '../lib/world/auth.ts';

const SECRET = 'a'.repeat(40);
const PASSWORD = 'correct horse battery staple';

test('a password round-trips through its hash, and only the right one does', () => {
  const stored = hashPassword(PASSWORD);
  assert.match(stored, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
  assert.equal(verifyPassword(PASSWORD, stored), true);
  assert.equal(verifyPassword(`${PASSWORD} `, stored), false);
  assert.equal(verifyPassword('', stored), false);
  assert.notEqual(hashPassword(PASSWORD), stored, 'each hash carries its own salt');
});

test('a short password is refused and a broken hash never passes', () => {
  assert.throws(() => hashPassword('short'), AuthConfigError);
  for (const broken of ['', 'scrypt', 'scrypt$1$2$3$4', 'bcrypt$1$2$3$4$5', 'scrypt$16384$8$1$$', 'scrypt$x$y$z$aaaa$bbbb']) {
    assert.equal(verifyPassword(PASSWORD, broken), false, broken);
  }
});

test('a session cookie verifies until it expires', () => {
  const now = new Date('2026-12-27T00:00:00.000Z');
  const session = createSession({ secret: SECRET, now });
  assert.equal(session.name, SESSION_COOKIE);
  assert.equal(session.maxAge, DEFAULT_TTL_HOURS * 3600);
  assert.equal(session.expiresAt.toISOString(), '2027-01-03T00:00:00.000Z');
  const check = verifySession(session.value, { secret: SECRET, now });
  assert.equal(check.valid, true);
  const later = new Date('2027-01-03T00:00:01.000Z');
  assert.deepEqual(verifySession(session.value, { secret: SECRET, now: later }), { valid: false, reason: 'expired' });
});

test('a tampered, malformed or missing cookie fails', () => {
  const now = new Date('2026-12-27T00:00:00.000Z');
  const { value } = createSession({ secret: SECRET, now });
  const [version, expires, signature] = value.split('.');
  const flip = (text: string) => (text[0] === 'A' ? 'B' + text.slice(1) : 'A' + text.slice(1));
  assert.deepEqual(verifySession(`${version}.${expires}.${flip(signature)}`, { secret: SECRET, now }), { valid: false, reason: 'bad_signature' });
  assert.deepEqual(verifySession(`${version}.${Number(expires) + 999}.${signature}`, { secret: SECRET, now }), { valid: false, reason: 'bad_signature' });
  assert.deepEqual(verifySession(`${version}.${expires}`, { secret: SECRET, now }), { valid: false, reason: 'malformed' });
  assert.deepEqual(verifySession('v2.123.abc', { secret: SECRET, now }), { valid: false, reason: 'malformed' });
  assert.deepEqual(verifySession(undefined, { secret: SECRET, now }), { valid: false, reason: 'missing' });
  assert.deepEqual(verifySession(value, { secret: 'b'.repeat(40), now }), { valid: false, reason: 'bad_signature' });
});

test('a short or missing secret configures nothing, so nothing verifies', () => {
  assert.throws(() => createSession({ secret: 'short' }), AuthConfigError);
  const { value } = createSession({ secret: SECRET });
  assert.deepEqual(verifySession(value, { secret: '' }), { valid: false, reason: 'unconfigured' });
});

test('cookies are read out of the header, not guessed', () => {
  assert.deepEqual(parseCookieHeader('a=1; b=2; broken; c='), { a: '1', b: '2', c: '' });
  assert.deepEqual(parseCookieHeader(undefined), {});
  const now = new Date('2026-12-27T00:00:00.000Z');
  const { value } = createSession({ secret: SECRET, now });
  const request = new Request('http://world.test/world', { headers: { cookie: `theme=dark; ${SESSION_COOKIE}=${value}` } });
  assert.equal(sessionFromRequest(request), value);
  assert.equal(requireSession(request, { secret: SECRET, now }).valid, true);
  assert.deepEqual(requireSession(new Request('http://world.test/world'), { secret: SECRET, now }), { valid: false, reason: 'missing' });
});

test('the throttle blocks after five failures and forgets them later', () => {
  const throttle = new LoginThrottle(5, 15 * 60_000);
  const start = 1_000_000;
  for (let attempt = 0; attempt < 4; attempt++) throttle.fail('ip', start + attempt);
  assert.equal(throttle.blocked('ip', start + 10), false);
  throttle.fail('ip', start + 5);
  assert.equal(throttle.blocked('ip', start + 10), true);
  assert.equal(throttle.blocked('other', start + 10), false);
  assert.equal(throttle.blocked('ip', start + 15 * 60_000 + 1), false);
  throttle.clear('ip');
  assert.equal(throttle.blocked('ip', start + 10), false);
});
