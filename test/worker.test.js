import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const get = (env, origin = 'https://league55.github.io') =>
  worker.fetch(new Request('https://w.dev/ice', { headers: { Origin: origin } }), env);

test('ice endpoint guards the origin and works without secrets', async () => {
  assert.equal((await get({}, 'https://evil.example')).status, 403);
  assert.deepEqual((await (await get({})).json()).iceServers, []);
});

test('ice endpoint asks Cloudflare for short-lived credentials', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init]);
    return Response.json({ iceServers: [{ urls: ['turn:x'] }] }, { status: 201 });
  });
  const res = await get({ TURN_KEY_ID: 'id', TURN_API_TOKEN: 'secret' });
  assert.equal((await res.json()).iceServers.length, 1);
  assert.match(calls[0][0], /keys\/id\/credentials\/generate-ice-servers$/);
  assert.equal(calls[0][1].headers.Authorization, 'Bearer secret');
});
