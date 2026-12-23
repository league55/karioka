// Fallback when WebRTC can't connect: encrypted messages through our Cloudflare Worker (worker/).
export const RELAY_URL = 'wss://karioka-relay.cosy-karioka.workers.dev';
const enc = new TextEncoder(), dec = new TextDecoder();
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));

/** side: 'h' or 'g'. */
export async function relay(code, side, onMessage, base = RELAY_URL) {
  const room = Array.from((await sha('topic' + code)).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', await sha('key' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
  let ws, closed = false, queue = Promise.resolve();

  async function receive(data) {
    const bytes = new Uint8Array(data);
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      onMessage(JSON.parse(dec.decode(plain)));
    } catch (e) { console.warn('relay: bad message', e); }
  }

  (function connect() {
    if (closed) return;
    const socket = ws = new WebSocket(`${base}/${room}?side=${side}`);
    socket.binaryType = 'arraybuffer';
    let heard = Date.now();
    const retry = () => { clearInterval(ping); socket.onclose = null; socket.close(); setTimeout(connect, 2000); };
    const ping = setInterval(() => {
      if (closed) return clearInterval(ping);
      if (Date.now() - heard > 25000) retry();
      else if (socket.readyState === 1) socket.send('ping');
    }, 8000);
    socket.onmessage = e => { heard = Date.now(); if (typeof e.data !== 'string') queue = queue.then(() => receive(e.data)); };
    socket.onclose = retry;
  })();

  return {
    get ready() { return ws.readyState === 1 ? 1 : 0; },
    total: 1,
    async send(msg) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(msg))));
      if (ws.readyState === 1) ws.send(new Uint8Array([...iv, ...cipher]));
    },
    close() { closed = true; ws.close(); },
  };
}
