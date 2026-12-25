import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleContact, MAX_BODY, type Deps } from '../lib/contact-handler.ts';
import { isLimited } from '../lib/rate-limit.ts';
import { readLimited } from '../lib/body.ts';

let sent = 0;
const env = { SMTP_HOST: 'h', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASS: 'p', CONTACT_TO: 't@x.co', CONTACT_FROM: 'f@x.co' };
const deps = (o: Partial<Deps> = {}): Deps => ({ env, services: () => ['S'], send: async () => { sent++; }, isLimited: async () => false, ...o });
const good = { name: 'Test User', email: 'a@b.co', service: 'S', details: 'x'.repeat(25), elapsed: '5000' };
const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://site.test/api/contact', { method: 'POST', body, headers });
const form = (o: Record<string, string> = {}) => post(new URLSearchParams({ ...good, ...o }));
const multipart = () => { const f = new FormData(); for (const [k, v] of Object.entries(good)) f.set(k, v); return post(f); };
const status = async (r: Request, d = deps()) => (await handleContact(r, d)).status;

test('accepts url-encoded and multipart (mock sender)', async () => {
  sent = 0;
  assert.equal(await status(form()), 200);
  assert.equal(await status(multipart()), 200);
  assert.equal(sent, 2);
});
test('rejects oversized body', async () => assert.equal(await status(form({ details: 'x'.repeat(MAX_BODY) })), 413));
test('stops reading an endless stream', async () => {
  let pulls = 0, cancelled = false;
  const body = new ReadableStream({ pull(c) { pulls++; c.enqueue(new Uint8Array(10_000)); }, cancel() { cancelled = true; } });
  const req = new Request('http://site.test', { method: 'POST', body, duplex: 'half' } as RequestInit);
  assert.equal(await readLimited(req, MAX_BODY), null);
  assert.ok(cancelled && pulls < 6);
});
test('rejects invalid content type', async () => assert.equal(await status(post('{}', { 'content-type': 'application/json' })), 415));
test('rejects broken multipart', async () => assert.equal(await status(post('junk', { 'content-type': 'multipart/form-data; boundary=z' })), 400));
test('rejects invalid input', async () => {
  for (const o of [{ email: 'bad' }, { details: 'short' }, { service: 'no' }] as Record<string, string>[]) assert.equal(await status(form(o)), 400);
  assert.equal(await status(form({ elapsed: 'abc' })), 429);
});
test('rejects foreign origin', async () => assert.equal(await status(post(new URLSearchParams(good), { origin: 'http://evil.test', host: 'site.test' })), 403));
test('missing SMTP returns 503 and sends nothing', async () => { sent = 0; assert.equal(await status(form(), deps({ env: {} })), 503); assert.equal(sent, 0); });
test('send failure returns 500', async () => assert.equal(await status(form(), deps({ send: async () => { throw new Error('down'); } })), 500));
test('limited request returns 429', async () => assert.equal(await status(form(), deps({ isLimited: async () => true })), 429));
test('shared limiter uses the Redis count (mock)', async () => {
  const redis = { UPSTASH_REDIS_REST_URL: 'https://r.test', UPSTASH_REDIS_REST_TOKEN: 't' };
  const reply = (n: number) => (async () => Response.json([{ result: n }, { result: 1 }])) as typeof fetch;
  assert.equal(await isLimited('a', redis, reply(5)), false);
  assert.equal(await isLimited('a', redis, reply(6)), true);
});
test('falls back to memory when Redis fails', async () => {
  const redis = { KV_REST_API_URL: 'https://r.test', KV_REST_API_TOKEN: 't' };
  const down = (async () => { throw new Error('down'); }) as typeof fetch;
  for (let i = 0; i < 5; i++) assert.equal(await isLimited('b', redis, down), false);
  assert.equal(await isLimited('b', redis, down), true);
});
