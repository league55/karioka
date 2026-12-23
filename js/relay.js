// Fallback when WebRTC can't connect: encrypted messages through public MQTT brokers (QoS 0).
// Every message goes to both brokers; duplicates are dropped by their IV.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder();
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

export function packet(type, body) {
  const len = [];
  let n = body.length;
  do { len.push(n % 128 | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  const out = new Uint8Array(1 + len.length + body.length);
  out.set([type, ...len]);
  out.set(body, 1 + len.length);
  return out;
}

/** Splits a byte stream into [{type, body}] plus the unfinished rest. */
export function parse(buf) {
  const packets = [];
  let at = 0;
  outer: while (at + 1 < buf.length) {
    let i = at + 1, len = 0, mul = 1, byte;
    do {
      if (i >= buf.length) break outer;
      byte = buf[i++];
      len += (byte & 127) * mul;
      mul *= 128;
    } while (byte & 128);
    if (i + len > buf.length) break;
    packets.push({ type: buf[at] >> 4, body: buf.subarray(i, i + len) });
    at = i + len;
  }
  return { packets, rest: buf.slice(at) };
}

/** side: 'h' or 'g'. Listens on own side, sends to the other. */
export async function relay(code, side, onMessage, brokers = BROKERS) {
  const root = 'karioka/' + Array.from((await sha('topic' + code)).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', await sha('key' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const inbox = `${root}/${side}`, outbox = `${root}/${side === 'h' ? 'g' : 'h'}`;
  const seen = new Set(), sockets = new Set();
  let closed = false, queue = Promise.resolve();

  async function receive(body) {
    const data = body.slice(2 + (body[0] << 8 | body[1]));
    const iv = data.slice(0, 12), id = iv.join();
    if (seen.has(id)) return;
    seen.add(id);
    if (seen.size > 500) seen.delete(seen.values().next().value);
    try {
      onMessage(JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data.slice(12)))));
    } catch (e) { console.warn('relay: bad message', e); }
  }

  function connect(url) {
    if (closed) return;
    const ws = new WebSocket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    let buf = new Uint8Array(0), ping;
    ws.onopen = () => {
      const id = 'krk-' + Math.random().toString(36).slice(2, 12);
      ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 120, ...str(id)]));
    };
    ws.onmessage = e => {
      const next = parse(new Uint8Array([...buf, ...new Uint8Array(e.data)]));
      buf = next.rest;
      for (const p of next.packets) {
        if (p.type === 2) { // CONNACK
          ws.send(packet(0x82, [0, 1, ...str(inbox), 0]));
          ping = setInterval(() => ws.send(packet(0xc0, [])), 30000);
        } else if (p.type === 9) sockets.add(ws); // SUBACK: ready
        else if (p.type === 3) queue = queue.then(() => receive(p.body));
      }
    };
    ws.onclose = () => { clearInterval(ping); sockets.delete(ws); if (!closed) setTimeout(() => connect(url), 2000); };
    all.push(ws);
  }
  const all = [];
  brokers.forEach(connect);

  return {
    get ready() { return sockets.size; },
    async send(msg) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(msg))));
      const frame = packet(0x30, [...str(outbox), ...iv, ...cipher]);
      for (const ws of sockets) if (ws.readyState === 1) ws.send(frame);
    },
    close() { closed = true; all.forEach(ws => ws.close()); },
  };
}
