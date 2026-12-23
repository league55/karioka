// Two routes between the players: a direct WebRTC channel (PeerJS) and an encrypted relay.
// Every guest message carries its token, so the host just replies on whichever route it came from.
import { relay, RELAY_URL } from './relay.js';

const PREFIX = 'p2pgames-xmas-';
const STALE_MS = 10000, BEAT_MS = 3000, REDIAL_MS = 15000, RETRY_MS = 60000;
const MAX_DIALS = 2; // direct attempts before settling on the relay
const RELAY_ONLY = new URLSearchParams(location.search).has('relay'); // for testing the fallback
const TURN_ONLY = new URLSearchParams(location.search).has('turn'); // for testing TURN
const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

// TURN credentials come from our Worker; without them we still try a plain direct connection
export const options = fetch(RELAY_URL.replace('wss:', 'https:') + '/ice', { signal: AbortSignal.timeout(5000) })
  .then(r => r.json())
  .catch(() => ({ iceServers: [] }))
  .then(({ iceServers, reason }) => {
    if (reason) console.warn('turn:', reason);
    // browsers block port 53, leaving it in only slows the connection down
    const turn = iceServers.map(s => ({ ...s, urls: [s.urls].flat().filter(u => !/:53(\?|$)/.test(u)) }));
    return { config: { iceServers: [...turn, ...STUN], iceTransportPolicy: TURN_ONLY ? 'relay' : 'all' } };
  });

async function peerWithRetry(id, onReady) {
  if (RELAY_ONLY || !window.Peer) return;
  const config = await options;
  const peer = id ? new Peer(id, config) : new Peer(config);
  peer.on('open', () => onReady(peer));
  peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 1500));
  peer.on('error', e => {
    console.warn('direct link:', e.type);
    // after a host reload the broker may hold the old id for a while
    if (!peer.open && (peer.destroyed || e.type === 'unavailable-id')) {
      peer.destroy();
      setTimeout(() => peerWithRetry(id, onReady), 3000);
    }
  });
}

export function host(code, { onHello, onAction, onPing, onRtc, onStatus }) {
  let token = null, reply = null, seen = 0;
  const done = new Set();
  const receive = (m, back) => {
    if (m.t === 'hello') {
      const previous = reply;
      reply = back; // onHello may publish
      if (!onHello(m, back)) { reply = previous; return; }
      token = m.token;
    } else if (!token || m.token !== token) return;
    reply = back;
    seen = Date.now();
    onStatus(true);
    if (m.t === 'ping') { back({ t: 'pong' }); onPing(m.v); }
    if (m.t === 'act') {
      if (!done.has(m.id)) { done.add(m.id); onAction(m.a); }
      back({ t: 'ack', id: m.id });
    }
    if (m.t === 'rtc') onRtc(m.d);
  };
  peerWithRetry(PREFIX + code, peer => {
    peer.on('connection', c => {
      const back = msg => c.open && c.send(msg);
      c.on('data', m => receive(m, back));
    });
  });
  let mail;
  relay(code, 'h', m => receive(m, msg => mail.send(msg))).then(r => mail = r);
  setInterval(() => { if (token && Date.now() - seen > STALE_MS) onStatus(false); }, BEAT_MS);
  return {
    send: msg => reply?.(msg),
    signal: d => reply?.({ t: 'rtc', d }),
    status: () => `relay ${mail?.ready ?? 0}/${mail?.total ?? '?'} · ${seen ? `partner heard ${Math.round((Date.now() - seen) / 1000)}s ago` : 'partner not heard yet'}`,
  };
}

export function join(code, hello, { onMessage, onStatus }) {
  let peer = null, conn = null, mail = null, dialled = 0, dials = 0, seen = 0, directSeen = 0;
  const { token } = hello;
  const session = Math.random().toString(36).slice(2);
  let pending = [], count = 0;
  const fresh = t => Date.now() - t < STALE_MS;
  let version;
  const receive = (m, direct) => {
    if (m.t === 'state') version = m.s.v;
    seen = Date.now();
    if (direct) { directSeen = seen; dials = 0; }
    onStatus(true);
    if (m.t === 'ack') pending = pending.filter(p => p.id !== m.id);
    else if (m.t !== 'pong') onMessage(m);
  };
  const dial = () => {
    if (!peer || peer.destroyed || peer.disconnected || (dials >= MAX_DIALS && Date.now() - dialled < RETRY_MS)) return;
    dials++;
    conn?.close();
    const c = conn = peer.connect(PREFIX + code, { reliable: true });
    dialled = Date.now();
    c.on('open', () => c.send({ t: 'hello', ...hello }));
    c.on('data', m => c === conn && receive(m, true));
  };
  const beat = () => {
    const connected = fresh(seen);
    if (connected) pending.forEach(deliver);
    if (!connected) onStatus(false);
    const msg = connected ? { t: 'ping', v: version, token } : { t: 'hello', ...hello };
    if (conn?.open) conn.send(msg);
    if (!fresh(directSeen)) {
      mail?.send(msg);
      if (Date.now() - dialled > REDIAL_MS) dial(); // give ICE time before retrying
    }
  };
  const deliver = m => { if (conn?.open && fresh(directSeen)) conn.send(m); else mail?.send(m); };
  peerWithRetry(null, p => { peer = p; dial(); });
  relay(code, 'g', m => receive(m, false)).then(r => mail = r);
  setInterval(beat, BEAT_MS);
  return {
    status: () => `${pending.length ? 'sending your move… · ' : ''}direct ${fresh(directSeen) ? 'on' : RELAY_ONLY ? 'off' : dials >= MAX_DIALS ? 'failed' : 'trying'} · relay ${mail?.ready ?? 0}/${mail?.total ?? '?'} · ${seen ? `partner heard ${Math.round((Date.now() - seen) / 1000)}s ago` : 'partner not heard yet'}`,
    send: a => {
      const move = { t: 'act', a, id: `${session}-${count++}`, token };
      pending.push(move);
      deliver(move);
    },
    signal: d => deliver({ t: 'rtc', d, token }),
  };
}
