// Lobby, connection roles, persistence. URL: #h=CODE (host) or #j=CODE (guest).
import { host, join, options } from './net.js';
import { initVideo } from './video.js';
import { GAMES } from './games.js';
import { newTable, applyTable, viewTable } from './table.js';
import { stage, logic } from './stage.js?v=2';

const VERSION = 'v2';
const $ = s => document.querySelector(s);
const showStatus = net => setInterval(() => $('#diag').textContent = `${VERSION} · ${net.status()}`, 1000);
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
const [, role, code] = location.hash.match(/^#([hj])=([A-Z0-9]+)/) || [];

addEventListener('hashchange', () => location.reload());

function setOnline(on) {
  $('#net').className = on ? 'on' : '';
  $('#offline').hidden = on || $('#app').hidden;
}

function chrome(send) {
  const draw = stage($('#stage'), send);
  $('#menu').onclick = () => send({ shell: 'pick', id: null });
  $('#restart').onclick = () => confirm('Start this game over for both of you?') && send({ shell: 'restart' });
  return s => {
    $('#lobby').hidden = true;
    $('#app').hidden = false;
    $('#title').textContent = GAMES.find(g => g.id === s.gameId)?.title || 'Pick a game';
    $('#menu').hidden = $('#restart').hidden = !s.gameId;
    draw(s);
  };
}

function lobby(title, html) {
  $('#lobby').hidden = false;
  $('#lobby-title').textContent = title;
  $('#lobby-body').innerHTML = html;
}

function askName(button, then) {
  lobby('Cottage games', `<form><input id="name" maxlength="16" placeholder="Your name" required autocomplete="off">
    <button class="btn red">${button}</button></form>`);
  $('#name').value = localStorage.getItem('p2p-name') || '';
  $('form').onsubmit = e => {
    e.preventDefault();
    const name = $('#name').value.trim();
    if (!name) return;
    localStorage.setItem('p2p-name', name);
    then(name);
  };
}

function startHost(name) {
  const key = 'p2p-host-' + code;
  const s = load(key) || { name, token: null, table: null };
  let net, video, show, queue = Promise.resolve();
  // loading a game module is async, so changes are applied one at a time
  const then = fn => queue = queue.then(fn).catch(e => console.error(e));
  const publish = async () => {
    save(key, s);
    if (!s.table) return;
    const mod = await logic(s.table.gameId);
    net.send({ t: 'state', s: viewTable(s.table, 1, mod) });
    show(viewTable(s.table, 0, mod));
  };
  const act = (who, msg) => then(async () => {
    if (!s.table) return;
    const mod = await logic(msg.shell === 'pick' ? msg.id : s.table.gameId);
    if (applyTable(s.table, who, msg, mod)) await publish();
  });
  show = chrome(msg => act(0, msg));
  net = host(code, {
    onStatus: setOnline,
    onRtc: d => video.receive(d),
    onHello: (m, reply) => {
      if (s.token && s.token !== m.token) { reply({ t: 'full' }); return false; }
      s.token = m.token;
      s.table ||= newTable([s.name, String(m.name).slice(0, 16)]);
      save(key, s);
      setTimeout(() => then(publish)); // after the connection is registered
      return true;
    },
    onAction: msg => act(1, msg),
    onPing: v => s.table && v !== s.table.v && then(publish),
  });
  video = initVideo({ offerer: true, config: options, send: d => net.signal(d), partner: () => s.table?.names[1] || 'your partner' });
  showStatus(net);
  if (s.table) then(publish);
  else {
    const url = `${location.origin}${location.pathname}#j=${code}`;
    lobby('Waiting for your partner…', `<p>Send them this link</p><input id="link" readonly value="${url}">
      <button class="btn red" id="copy">Copy link</button><p class="small">Keep this tab open: you are the host.</p>`);
    $('#copy').onclick = () => { navigator.clipboard?.writeText(url); $('#link').select(); $('#copy').textContent = 'Copied ✓'; };
  }
}

function startGuest(name) {
  const key = 'p2p-token-' + code;
  const token = localStorage.getItem(key) || rand(16);
  localStorage.setItem(key, token);
  lobby('Knocking on the door…', '<p>Connecting to your partner. Their tab must be open.</p>');
  let net, video, partner = 'your partner';
  const show = chrome(msg => net.send(msg));
  net = join(code, { name, token }, {
    onStatus: setOnline,
    onMessage: m => {
      if (m.t === 'state') { partner = m.s.names[0]; show(m.s); }
      if (m.t === 'rtc') video.receive(m.d);
      if (m.t === 'full') lobby('Table is taken', '<p>This game already has two players.</p>');
    },
  });
  video = initVideo({ offerer: false, config: options, send: d => net.signal(d), partner: () => partner });
  showStatus(net);
}

if (role === 'h') {
  const saved = load('p2p-host-' + code);
  saved ? startHost(saved.name) : askName('Open the table', startHost);
} else if (role === 'j') {
  const known = localStorage.getItem('p2p-token-' + code) && localStorage.getItem('p2p-name');
  known ? startGuest(known) : askName('Join the game', startGuest);
} else {
  const last = localStorage.getItem('p2p-last');
  askName('New game', () => {
    const c = rand(6);
    localStorage.setItem('p2p-last', c);
    location.hash = 'h=' + c;
  });
  if (last && load('p2p-host-' + last)) $('#lobby-body').insertAdjacentHTML('beforeend', `<p><a href="#h=${last}">Resume last game</a></p>`);
}
