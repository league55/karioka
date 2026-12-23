// /<room>?side=h|g: WebSocket relay of opaque (encrypted) messages to the other side.
// /ice: short-lived TURN credentials (secrets TURN_KEY_ID and TURN_API_TOKEN).
const ORIGINS = /^(https:\/\/league55\.github\.io|http:\/\/localhost(:\d+)?)$/;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ice') return ice(request, env);
    const room = url.pathname.match(/^\/([0-9a-f]{24})$/)?.[1];
    if (!room || !['h', 'g'].includes(url.searchParams.get('side')) || request.headers.get('Upgrade') !== 'websocket')
      return new Response('karioka relay', { status: 404 });
    if (!ORIGINS.test(request.headers.get('Origin') || '')) return new Response('forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};

async function ice(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!ORIGINS.test(origin)) return new Response('forbidden', { status: 403 });
  const headers = { 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store', Vary: 'Origin' };
  const empty = reason => Response.json({ iceServers: [], reason }, { headers });
  if (!env.TURN_KEY_ID || !env.TURN_API_TOKEN) return empty('not configured');
  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 43200 }),
  });
  if (!res.ok) return empty(`turn api ${res.status}`);
  return Response.json(await res.json(), { headers });
}

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  fetch(request) {
    const open = this.ctx.getWebSockets();
    if (open.length >= 8) open[0].close(4000, 'too many connections');
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [new URL(request.url).searchParams.get('side')]);
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, message) {
    const other = this.ctx.getTags(ws)[0] === 'h' ? 'g' : 'h';
    for (const peer of this.ctx.getWebSockets(other)) {
      try { peer.send(message); } catch { /* socket is closing */ }
    }
  }
  webSocketClose(ws) {
    try { ws.close(); } catch { /* already closed */ }
  }
}
