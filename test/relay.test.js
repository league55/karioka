import test from 'node:test';
import assert from 'node:assert/strict';
import { relay, packet, parse } from '../js/relay.js';

test('packet framing survives merged and split chunks', () => {
  const big = new Uint8Array(3000).fill(7);
  const stream = new Uint8Array([...packet(0x30, big), ...packet(0xd0, []), ...packet(0x30, big).slice(0, 100)]);
  const { packets, rest } = parse(stream);
  assert.deepEqual(packets.map(p => [p.type, p.body.length]), [[3, 3000], [13, 0]]);
  assert.equal(rest.length, 100);
});

// hits the real public brokers: RELAY_LIVE=1 npm test
test('round trip through each broker', { skip: !process.env.RELAY_LIVE, timeout: 30000 }, async () => {
  for (const url of ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']) {
    const got = [];
    const code = 'T' + Math.random().toString(36).slice(2);
    const a = await relay(code, 'h', m => got.push(m), [url]);
    const b = await relay(code, 'g', () => {}, [url]);
    while (!a.ready || !b.ready) await new Promise(r => setTimeout(r, 100));
    await b.send({ hello: 'x'.repeat(5000) });
    while (!got.length) await new Promise(r => setTimeout(r, 100));
    assert.equal(got[0].hello.length, 5000, url);
    a.close(); b.close();
  }
});
