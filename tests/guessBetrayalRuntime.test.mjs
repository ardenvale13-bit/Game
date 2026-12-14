import test from 'node:test';
import assert from 'node:assert/strict';
// Import the actual unbundled Node ESM output, matching the server runtime.
// Bundled store tests cannot catch missing relative .js import extensions.
import handler from '../dist/guess-betrayal-runtime/api/guess-betrayal.js';

function response() {
  return {
    statusCode: 200, body: undefined, headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; },
  };
}
test('unbundled API loads in Node ESM and rejects unsupported methods', async () => {
  const res = response(); await handler({ method: 'GET' }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});
test('unbundled API reaches private storage and handles a sync for a missing game', async t => {
  const originalFetch = globalThis.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  });
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'unit-test-only';
  let reads = 0;
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'unit-test.supabase.co');
    assert.equal(url.pathname, '/rest/v1/guess_betrayal_private_games');
    assert.equal(options?.method ?? 'GET', 'GET');
    reads++;
    return new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const res = response();
  await handler({ method: 'POST', body: { roomCode: 'VERIFY', playerId: 'test-player', token: 'a'.repeat(64), action: 'sync' } }, res);
  assert.equal(reads, 1);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error, 'Waiting for the host to open the game.');
});
