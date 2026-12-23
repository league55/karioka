// Optional video call. Its own RTCPeerConnection, signalled over the game link, built for flaky networks:
// whole offers/answers (no trickle) that are simply re-sent until the other side has them.
const $ = s => document.querySelector(s);
const TICK = 3000, DROP_MS = 8000, SETUP_MS = 20000;
const CAMERA = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 20 }, facingMode: 'user' };
const MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const uid = () => Math.random().toString(36).slice(2, 10);

export function initVideo({ offerer, send, partner, config }) {
  let local = null, pc = null, offer = null, answer = null, sid = null, timer = null;
  let built = 0, droppedAt = 0, building = false, declined = false;
  const box = $('#video'), remote = $('#remote'), self = $('#self'), note = $('#vnote');
  $('#cam').hidden = false;

  const connected = () => pc?.connectionState === 'connected';
  const broken = () => !pc || ['failed', 'closed'].includes(pc.connectionState)
    || (droppedAt && Date.now() - droppedAt > DROP_MS)
    || (!connected() && !droppedAt && Date.now() - built > SETUP_MS);

  const status = () => {
    note.textContent = connected() ? (remote.paused && remote.srcObject ? 'Tap to watch' : '') : pc ? 'Reconnecting…' : `Waiting for ${partner()}…`;
  };

  function hangUpPeer() {
    pc?.close();
    pc = offer = answer = null;
    droppedAt = 0;
    remote.srcObject = null;
  }

  async function makePeer() {
    hangUpPeer();
    const peer = pc = new RTCPeerConnection((await config).config);
    built = Date.now();
    const stream = new MediaStream();
    peer.ontrack = e => { stream.addTrack(e.track); remote.srcObject = stream; remote.play().catch(() => {}); };
    peer.onconnectionstatechange = () => {
      if (peer !== pc) return;
      droppedAt = peer.connectionState === 'disconnected' ? droppedAt || Date.now() : 0;
      status();
    };
    return peer;
  }

  async function limit(peer) {
    for (const sender of peer.getSenders()) {
      if (!sender.track) continue;
      const p = sender.getParameters();
      if (!p.encodings?.length) continue;
      // keep it small: a weak connection should still carry clear sound
      p.encodings[0].maxBitrate = sender.track.kind === 'video' ? 250000 : 32000;
      p.encodings[0].networkPriority = sender.track.kind === 'audio' ? 'high' : 'low';
      await sender.setParameters(p).catch(() => {});
    }
  }

  // wait for ICE candidates so that one message carries everything
  const gathered = peer => new Promise(done => {
    if (peer.iceGatheringState === 'complete') return done();
    peer.addEventListener('icegatheringstatechange', () => peer.iceGatheringState === 'complete' && done());
    setTimeout(done, 3000);
  });

  async function call(theirSid) {
    if (building) return;
    building = true;
    try {
      const peer = await makePeer();
      for (const track of local.getTracks()) peer.addTrack(track, local);
      for (const kind of ['audio', 'video']) if (!local.getTracks().some(t => t.kind === kind)) peer.addTransceiver(kind, { direction: 'recvonly' });
      await peer.setLocalDescription();
      await gathered(peer);
      if (peer !== pc) return;
      offer = { k: 'offer', id: uid(), sid: theirSid, sdp: peer.localDescription.sdp };
      send(offer);
      await limit(peer);
    } finally { building = false; status(); }
  }

  async function accept(d) {
    if (building) return;
    if (offer?.id === d.id) return answer && send(answer);
    building = true;
    try {
      const peer = await makePeer();
      offer = d;
      await peer.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      for (const track of local.getTracks()) peer.addTrack(track, local);
      await peer.setLocalDescription();
      await gathered(peer);
      if (peer !== pc) return;
      answer = { k: 'answer', id: d.id, sdp: peer.localDescription.sdp };
      send(answer);
      await limit(peer);
    } finally { building = false; status(); }
  }

  function tick() {
    status();
    if (offerer) send({ k: 'ready', sid });
    else if (!connected()) send({ k: 'ready', sid, need: broken() });
  }

  async function start() {
    declined = false;
    $('#invite').hidden = true;
    if (local) return;
    try {
      local = await navigator.mediaDevices.getUserMedia({ video: CAMERA, audio: MIC })
        .catch(() => navigator.mediaDevices.getUserMedia({ audio: MIC }));
    } catch {
      alertNote('Allow the camera or microphone in your browser to join');
      return;
    }
    sid = uid();
    self.srcObject = local;
    box.hidden = false;
    $('#cam').hidden = true;
    for (const b of box.querySelectorAll('[data-v]')) b.classList.remove('off');
    timer = setInterval(tick, TICK);
    tick();
  }

  function stop(tell = true) {
    if (!local) return;
    clearInterval(timer);
    local.getTracks().forEach(t => t.stop());
    local = null;
    hangUpPeer();
    box.hidden = true;
    $('#cam').hidden = false;
    declined = true;
    if (tell) send({ k: 'bye' });
  }

  function alertNote(text) {
    $('#invite').hidden = false;
    $('#invite span').textContent = text;
  }

  function invite() {
    if (!declined && $('#invite').hidden) alertNote(`📹 ${partner()} wants to video chat`);
  }

  async function receive(d) {
    if (d.k === 'bye') {
      declined = false;
      $('#invite').hidden = true;
      hangUpPeer();
      return local && status();
    }
    if (!local) return d.k === 'answer' ? undefined : invite();
    if (offerer && d.k === 'ready') {
      const stale = !offer || offer.sid !== d.sid || broken() || (d.need && Date.now() - built > DROP_MS);
      if (stale) return call(d.sid);
      if (pc?.signalingState === 'have-local-offer') send(offer);
    } else if (offerer && d.k === 'answer') {
      if (offer?.id === d.id && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
    } else if (!offerer && d.k === 'offer' && d.sid === sid) {
      await accept(d);
    }
  }

  $('#cam').onclick = start;
  $('#join').onclick = start;
  $('#later').onclick = () => { declined = true; $('#invite').hidden = true; };
  box.addEventListener('click', e => {
    if (remote.paused && remote.srcObject) remote.play().then(status, () => {});
    const b = e.target.closest('[data-v]');
    if (!b) return;
    if (b.dataset.v === 'end') return stop();
    const tracks = b.dataset.v === 'mic' ? local.getAudioTracks() : local.getVideoTracks();
    for (const t of tracks) t.enabled = !t.enabled;
    b.classList.toggle('off', !tracks[0]?.enabled);
  });

  // drag the window anywhere
  let grab = null;
  box.onpointerdown = e => {
    if (e.target.closest('button')) return;
    const r = box.getBoundingClientRect();
    grab = [e.clientX - r.left, e.clientY - r.top];
    box.setPointerCapture(e.pointerId);
  };
  box.onpointermove = e => {
    if (!grab) return;
    const clamp = (v, max) => Math.max(0, Math.min(v, max));
    box.style.left = `${clamp(e.clientX - grab[0], innerWidth - box.offsetWidth)}px`;
    box.style.top = `${clamp(e.clientY - grab[1], innerHeight - box.offsetHeight)}px`;
    box.style.right = 'auto';
  };
  box.onpointerup = box.onpointercancel = () => grab = null;

  return { receive: d => receive(d).catch(e => console.warn('video:', e)) };
}
