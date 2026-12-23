// WebSocket relay: /<room>?side=h|g. Forwards opaque (encrypted) messages to the other side.
const ORIGINS = /^(https:\/\/league55\.github\.io|http:\/\/localhost(:\d+)?)$/;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const room = url.pathname.match(/^\/([0-9a-f]{24})$/)?.[1];
    if (!room || !['h', 'g'].includes(url.searchParams.get('side')) || request.headers.get('Upgrade') !== 'websocket')
      return new Response('karioka relay', { status: 404 });
    if (!ORIGINS.test(request.headers.get('Origin') || '')) return new Response('forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};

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
