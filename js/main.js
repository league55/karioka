// Lobby, connection roles, persistence. URL: #h=CODE (host) or #j=CODE (guest).
import { host, join, options } from './net.js';
import { initVideo } from './video.js';
import { newGame, apply, view } from './game.js';
import { initTable, showTable, setOnline } from './ui.js';

const VERSION = 'v10';
const $ = s => document.querySelector(s);
const showStatus = net => setInterval(() => $('#diag').textContent = `${VERSION} · ${net.status()}`, 1000);
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
const [, role, code] = location.hash.match(/^#([hj])=([A-Z0-9]+)/) || [];

addEventListener('hashchange', () => location.reload());

function lobby(title, html) {
  $('#lobby').hidden = false;
  $('#lobby-title').textContent = title;
  $('#lobby-body').innerHTML = html;
}

function askName(button, then) {
  lobby('Karioka', `<form><input id="name" maxlength="16" placeholder="Your name" required autocomplete="off">
    <button class="btn red">${button}</button></form>`);
  $('#name').value = localStorage.getItem('k-name') || '';
  $('form').onsubmit = e => {
    e.preventDefault();
    const name = $('#name').value.trim();
    if (!name) return;
    localStorage.setItem('k-name', name);
    then(name);
  };
}

function startHost(name) {
  const key = 'k-host-' + code;
  const s = load(key) || { name, token: null, game: null };
  let net, video;
  const publish = () => {
    save(key, s);
    if (!s.game) return;
    net.send({ t: 'state', s: view(s.game, 1) });
    showTable(view(s.game, 0));
  };
  const act = (who, a) => { if (s.game && apply(s.game, who, a)) publish(); };
  initTable(code, 'h', a => act(0, a));
  net = host(code, {
    onStatus: setOnline,
    onRtc: d => video.receive(d),
    onHello: (m, reply) => {
      if (s.token && s.token !== m.token) { reply({ t: 'full' }); return false; }
      s.token = m.token;
      s.game ||= newGame([s.name, String(m.name).slice(0, 16)]);
      save(key, s);
      setTimeout(publish); // after the connection is registered
      return true;
    },
    onAction: a => act(1, a),
    // a state message can get lost on the relay: resend when the guest is behind
    onPing: v => s.game && v !== s.game.v && net.send({ t: 'state', s: view(s.game, 1) }),
  });
  video = initVideo({ offerer: true, config: options, send: d => net.signal(d), partner: () => s.game?.players[1].name || 'your partner' });
  showStatus(net);
  if (s.game) publish();
  else {
    const url = `${location.origin}${location.pathname}#j=${code}`;
    lobby('Waiting for your partner…', `<p>Send them this link</p><input id="link" readonly value="${url}">
      <button class="btn red" id="copy">Copy link</button><p class="small">Keep this tab open: you are the host.</p>`);
    $('#copy').onclick = () => { navigator.clipboard?.writeText(url); $('#link').select(); $('#copy').textContent = 'Copied ✓'; };
  }
}

function startGuest(name) {
  const key = 'k-token-' + code;
  const token = localStorage.getItem(key) || rand(16);
  localStorage.setItem(key, token);
  lobby('Knocking on the door…', '<p>Connecting to your partner. Their tab must be open.</p>');
  let net, video, partner = 'your partner';
  initTable(code, 'j', a => net.send(a));
  net = join(code, { name, token }, {
    onStatus: setOnline,
    onMessage: m => {
      if (m.t === 'state') { partner = m.s.players[0].name; showTable(m.s); }
      if (m.t === 'rtc') video.receive(m.d);
      if (m.t === 'full') lobby('Table is taken', '<p>This game already has two players.</p>');
    },
  });
  video = initVideo({ offerer: false, config: options, send: d => net.signal(d), partner: () => partner });
  showStatus(net);
}

if (role === 'h') {
  const saved = load('k-host-' + code);
  saved ? startHost(saved.name) : askName('Open the table', startHost);
} else if (role === 'j') {
  const known = localStorage.getItem('k-token-' + code) && localStorage.getItem('k-name');
  known ? startGuest(known) : askName('Join the game', startGuest);
} else {
  const last = localStorage.getItem('k-last');
  askName('New game', () => {
    const c = rand(6);
    localStorage.setItem('k-last', c);
    location.hash = 'h=' + c;
  });
  if (last && load('k-host-' + last)) $('#lobby-body').insertAdjacentHTML('beforeend', `<p><a href="#h=${last}">Resume last game</a></p>`);
}
