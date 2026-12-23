import test from 'node:test';
import assert from 'node:assert/strict';
import { relay } from '../js/relay.js';

// against a running worker: RELAY_TEST=ws://localhost:8787 npm test
test('encrypted round trip through the worker', { skip: !process.env.RELAY_TEST, timeout: 20000 }, async t => {
  const Native = WebSocket; // Node sends no Origin header, the worker requires one
  globalThis.WebSocket = class extends Native {
    constructor(url) { super(url, { headers: { Origin: 'http://localhost' } }); }
  };
  const got = [], code = 'T' + Math.random().toString(36).slice(2);
  const a = await relay(code, 'h', m => got.push(m), process.env.RELAY_TEST);
  const b = await relay(code, 'g', () => {}, process.env.RELAY_TEST);
  t.after(() => { a.close(); b.close(); globalThis.WebSocket = Native; });
  while (!a.ready || !b.ready) await new Promise(r => setTimeout(r, 100));
  await b.send({ hello: 'x'.repeat(5000) });
  while (!got.length) await new Promise(r => setTimeout(r, 100));
  assert.equal(got[0].hello.length, 5000);
});
