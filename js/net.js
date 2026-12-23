// WebRTC data channel via PeerJS. The broker only introduces the two browsers.
const PREFIX = 'karioka-xmas-';
const STALE_MS = 10000, BEAT_MS = 3000;

function peerWithRetry(id, onReady, onStatus) {
  const peer = id ? new Peer(id) : new Peer();
  peer.on('open', () => onReady(peer));
  peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 1500));
  peer.on('error', e => {
    if (e.type === 'peer-unavailable') return; // host not there yet; the beat retries
    onStatus(false);
    // after a host reload the broker may hold the old id for a while
    if (!peer.open && (peer.destroyed || e.type === 'unavailable-id')) {
      peer.destroy();
      setTimeout(() => peerWithRetry(id, onReady, onStatus), 3000);
    }
  });
}

export function host(code, { onHello, onAction, onStatus }) {
  let conn = null, seen = 0;
  peerWithRetry(PREFIX + code, peer => {
    peer.on('connection', c => {
      c.on('data', m => {
        if (m.t === 'hello') {
          if (!onHello(m, msg => c.send(msg))) return;
          if (conn && conn !== c) conn.close();
          conn = c; seen = Date.now(); onStatus(true);
          return;
        }
        if (c !== conn) return;
        seen = Date.now();
        onStatus(true);
        if (m.t === 'ping') c.send({ t: 'pong' });
        if (m.t === 'act') onAction(m.a);
      });
      c.on('close', () => { if (c === conn) { conn = null; onStatus(false); } });
    });
  }, onStatus);
  setInterval(() => { if (conn && Date.now() - seen > STALE_MS) onStatus(false); }, BEAT_MS);
  return { send: msg => conn?.open && conn.send(msg) };
}

export function join(code, hello, { onMessage, onStatus }) {
  let conn = null, seen = 0, peer = null;
  const dial = () => {
    if (!peer || peer.destroyed || peer.disconnected) return;
    conn?.close();
    const c = conn = peer.connect(PREFIX + code, { reliable: true });
    seen = Date.now();
    c.on('open', () => c.send({ t: 'hello', ...hello }));
    c.on('data', m => {
      if (c !== conn) return;
      seen = Date.now();
      onStatus(true);
      if (m.t !== 'pong') onMessage(m);
    });
    c.on('close', () => c === conn && onStatus(false));
  };
  peerWithRetry(null, p => { peer = p; dial(); }, onStatus);
  setInterval(() => {
    if (Date.now() - seen > STALE_MS) { onStatus(false); dial(); }
    else if (conn?.open) conn.send({ t: 'ping' });
  }, BEAT_MS);
  return { send: msg => conn?.open && conn.send(msg) };
}
