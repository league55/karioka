// Table rendering: FLIP animations, drag-to-reorder, select-then-confirm moves.
import { ROUNDS, findDown, layOff } from './rules.js';
import { play, isMuted, toggleMute } from './sound.js';

const $ = s => document.querySelector(s);
const SYM = { S: '♠', H: '♥', D: '♦', C: '♣', J: '★' };
const RANK = r => ({ 0: 'JOKER', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[r] || r;
const label = c => c.r ? RANK(c.r) + SYM[c.s] : 'Joker';
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

let v = null, send, orderKey, order = [], sel = null, drag = null;
let drawn = null, dragged = false; // pending drag-draw; swallow the click after a drag

export function initTable(code, role, sender) {
  send = sender;
  orderKey = `k-order-${role}-${code}`;
  order = JSON.parse(localStorage.getItem(orderKey) || '[]');
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
  document.addEventListener('click', onClick);
  const mute = $('#mute'), paintMute = () => { mute.textContent = isMuted() ? '🔇' : '🔔'; mute.title = isMuted() ? 'Sounds off' : 'Sounds on'; };
  mute.onclick = () => { toggleMute(); paintMute(); };
  paintMute();
  addEventListener('resize', () => v && render());
}

export function setOnline(on) {
  $('#net').className = on ? 'on' : '';
  $('#net').title = on ? 'Connected' : 'Reconnecting…';
  $('#offline').hidden = on || !v;
}

export function showTable(next) {
  if (v && next.v !== v.v) sel = null;
  const prev = v;
  v = next;
  $('#lobby').hidden = true;
  $('#table').hidden = false;
  const ev = prev && next.v !== prev.v ? changes(prev, next) : {};
  if (!drag) render(prev, ev);
  announce(ev);
}

// what just happened, worked out from two views so the saved game needs nothing new
function changes(a, b) {
  if (a.round !== b.round) return { deal: true };
  const cards = x => x.melds.reduce((n, m) => n + m.cards.length, 0);
  return {
    by: a.turn,
    drew: !a.drawn && b.drawn ? (a.stockCount === b.stockCount ? 'discard' : 'stock') : null,
    took: a.top,
    discarded: a.drawn && !b.drawn && a.top?.id !== b.top?.id,
    down: b.melds.length > a.melds.length,
    added: b.melds.length === a.melds.length && cards(b) > cards(a),
    ended: a.phase === 'play' && b.phase !== 'play',
    myTurn: b.phase === 'play' && a.turn !== b.turn && b.turn === b.you,
  };
}

function announce(ev) {
  if (ev.deal) return play('deal');
  if (ev.ended) return play('round');
  if (ev.down) play('down');
  else if (ev.added) play('layoff');
  else if (ev.drew) play('draw');
  else if (ev.discarded) play('discard');
  if (ev.myTurn) play('turn');
}

// the partner's draw: a card travels from the pile they chose to their hand, with a note
function showPartnerDraw(ev) {
  const from = ev.drew === 'discard' ? 'discard' : 'stock';
  const pile = $(`[data-pile="${from}"]`), fan = $('#opp .fan');
  const note = document.createElement('div');
  note.className = 'note';
  note.textContent = `${v.players[1 - v.you].name} ${from === 'stock' ? 'drew from the deck' : `took ${label(ev.took)} from the discard pile`}`;
  document.body.append(note);
  const at = $('#piles').getBoundingClientRect();
  note.style.top = `${at.top - 6}px`;
  setTimeout(() => note.remove(), 2600);
  pile.classList.add('source');
  setTimeout(() => pile.classList.remove('source'), 1100);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = pile.querySelector('.card').getBoundingClientRect(), b = fan.getBoundingClientRect();
  const holder = document.createElement('div');
  holder.innerHTML = from === 'stock' ? back() : card(ev.took);
  const flyer = holder.firstElementChild;
  flyer.removeAttribute('data-cid');
  flyer.classList.add('flyer');
  Object.assign(flyer.style, { left: `${a.left}px`, top: `${a.top}px` });
  document.body.append(flyer);
  const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
  flyer.animate([
    { translate: '0 0', scale: 1 },
    { translate: `${dx * .2}px ${dy * .2 - 24}px`, scale: 1.25, offset: .35 },
    { translate: `${dx}px ${dy}px`, scale: .4, opacity: .7 },
  ], { duration: 950, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => flyer.remove();
}

const me = () => v.players[v.you];
const myTurn = () => v.phase === 'play' && v.turn === v.you;
const hand = () => {
  const byId = new Map(me().hand.map(c => [c.id, c]));
  order = order.filter(id => byId.has(id));
  const added = [...byId.keys()].filter(id => !order.includes(id));
  order.splice(drawn?.index ?? order.length, 0, ...added);
  localStorage.setItem(orderKey, JSON.stringify(order));
  return order.map(id => byId.get(id));
};

function card(c, cls = '') {
  const red = c.s === 'H' || c.s === 'D';
  return `<div class="card ${red ? 'red' : ''} ${c.r ? '' : 'joker'} ${cls}" data-cid="${c.id}" aria-label="${label(c)}">
    <span class="corner">${c.r ? RANK(c.r) : '★'}<i>${SYM[c.s]}</i></span>
    <span class="pip">${c.r ? SYM[c.s] : '🎄'}</span></div>`;
}
const back = (cls = '', attrs = '') => `<div class="card back ${cls}" ${attrs}></div>`;

const targets = c => v.melds.flatMap(m => {
  const low = layOff(m, c, 'low'), high = layOff(m, c, 'high');
  return low || high ? [{ id: m.id, ends: m.type === 'E' && low && high ? ['low', 'high'] : [undefined] }] : [];
});
const canLayOff = () => myTurn() && v.drawn && me().downAt !== null && me().downAt < v.turnNo;

const rects = () => new Map([...document.querySelectorAll('[data-cid]')].map(e => [e.dataset.cid, e.getBoundingClientRect()]));

function flip(before, origin) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const e of document.querySelectorAll('[data-cid]')) {
    if (drag?.el === e) continue;
    const a = before.get(e.dataset.cid) || origin?.(e);
    if (!a) continue;
    const b = e.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) + Math.abs(dy) < 2) continue;
    e.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

function render(prev, ev = {}) {
  const before = rects();
  const arrived = drawn && me().hand.length > drawn.count ? drawn : null;
  if (arrived) for (const c of me().hand) if (!order.includes(c.id)) before.delete(String(c.id));
  const opp = v.players[1 - v.you], mine = hand();
  const groups = me().downAt === null ? findDown(mine, v.round) : null;
  const downIds = new Set(sel?.kind === 'down' && groups ? groups.flatMap(g => g.cards.map(c => c.id)) : []);
  const selected = sel?.kind === 'card' ? mine.find(c => c.id === sel.id) : null;
  const open = selected && canLayOff() ? targets(selected) : [];

  $('#round').textContent = `Round ${v.round + 1}/${ROUNDS.length} · ${ROUNDS[v.round].name}`;
  const total = p => p.scores.reduce((a, b) => a + b, 0);
  $('#scores').textContent = v.players.map(p => `${p.name} ${total(p)}`).join('  ·  ');

  $('#opp').innerHTML = `<div class="who">${esc(opp.name)} · ${opp.count} cards${opp.downAt !== null ? ' · down ✓' : ''}</div>
    <div class="fan">${Array.from({ length: opp.count }, () => back('mini')).join('')}</div>`;

  $('#melds').innerHTML = v.melds.map(m => `<div class="meld ${open.some(t => t.id === m.id) ? 'target' : ''} ${sel?.meld === m.id ? 'chosen' : ''}" data-meld="${m.id}">
      <div class="who">${esc(v.players[m.owner].name)}</div><div class="row">${m.cards.map(c => card(c)).join('')}</div></div>`).join('')
    || '<p class="hint">Nobody has gone down yet</p>';

  const canDraw = myTurn() && !v.drawn;
  $('#piles').innerHTML = `
    <div class="pile ${canDraw ? 'live' : ''} ${sel?.kind === 'stock' ? 'glow' : ''}" data-pile="stock">${back()}<small>Deck · ${v.stockCount}</small></div>
    <div class="pile ${canDraw && v.top ? 'live' : ''} ${sel?.kind === 'discard' ? 'glow' : ''}" data-pile="discard">${v.top ? card(v.top) : '<div class="card empty"></div>'}<small>Discard</small></div>`;

  $('#status').className = canDraw ? 'draw' : '';
  $('#piles').className = canDraw ? 'draw' : '';
  $('#status').textContent = v.phase !== 'play' ? '' : !myTurn() ? `${opp.name} is thinking…`
    : !v.drawn ? '▲ Your turn: draw a card ▲' : 'Your turn: play or discard';

  // confirm bar
  let bar = '';
  const ok = (text, data = '') => `<button class="btn green" data-act="confirm" ${data}>${text}</button>`;
  if (sel?.kind === 'stock') bar = ok('Draw from deck');
  if (sel?.kind === 'discard') bar = ok(`Take ${label(v.top)}`);
  if (sel?.kind === 'down') bar = ok('Lay them down');
  if (selected && myTurn() && v.drawn) {
    const t = open.find(t => t.id === sel.meld);
    if (t) bar = t.ends.map(end => ok(`Add ${label(selected)}${end ? (end === 'low' ? ' at start' : ' at end') : ''}`, `data-end="${end || ''}"`)).join('');
    else bar = ok(`Discard ${label(selected)}`) + (open.length ? '<span class="hint">or tap a glowing set</span>' : '');
  }
  if (bar) bar += '<button class="btn" data-act="cancel">Cancel</button>';
  if (groups && sel?.kind !== 'down' && v.phase === 'play') {
    const ready = myTurn() && v.drawn;
    bar += `<button class="btn red pulse" data-act="down" ${ready ? '' : 'disabled'}>Go down!${ready ? '' : ' (after you draw)'}</button>`;
  }
  $('#bar').innerHTML = bar;

  const el = $('#hand');
  el.innerHTML = mine.map(c => card(c, `${sel?.kind === 'card' && sel.id === c.id ? 'glow' : ''} ${downIds.has(c.id) ? 'glow' : ''}`)).join('');
  fitHand();

  renderOverlay(total);
  const pileRect = k => $(`[data-pile="${k}"] .card`)?.getBoundingClientRect();
  const newRound = !prev || prev.round !== v.round;
  flip(before, e => {
    if (!prev) return null;
    if (arrived && e.closest('#hand')) return arrived.from;
    if (newRound) return pileRect('stock');
    if (e.closest('#hand')) return pileRect(ev.drew || 'stock');
    // the card uncovered by taking the discard was there all along
    if (ev.drew === 'discard' && e.closest('[data-pile="discard"]')) return null;
    return $('#opp .fan').getBoundingClientRect();
  });
  if (arrived) endDraw();
  if (ev.drew && ev.by !== v.you) showPartnerDraw(ev);
}

// overlap cards so the hand fits in at most two rows
function fitHand() {
  const el = $('#hand'), first = el.firstElementChild;
  if (!first) return;
  el.style.maxWidth = '';
  const w = first.offsetWidth, n = el.children.length, room = el.clientWidth - 16;
  const twoRows = room < 560 && n > 6;
  const perRow = twoRows ? Math.ceil(n / 2) : n;
  const step = Math.min(w + 6, (room - w) / Math.max(1, perRow - 1));
  el.style.setProperty('--overlap', `${step - w}px`);
  el.style.maxWidth = twoRows ? `${step * perRow + 22}px` : '';
}

function renderOverlay(total) {
  const o = $('#overlay');
  o.hidden = v.phase === 'play';
  if (o.hidden) return;
  const over = v.phase === 'over';
  const [a, b] = v.players.map(total);
  const title = over ? (a === b ? 'A perfect tie!' : `${v.players[a < b ? 0 : 1].name} wins! 🎄`) : `${v.players[v.winner].name} takes the round ❄️`;
  o.innerHTML = `<div class="panel"><h2>${esc(title)}</h2>
    <table><tr><th>Round</th>${v.players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr>
    ${v.players[0].scores.map((_, i) => `<tr><td>${ROUNDS[i].name}</td>${v.players.map(p => `<td>${p.scores[i]}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td>Total</td><td>${a}</td><td>${b}</td></tr></table>
    ${over ? '<button class="btn red" data-act="rematch">Play again</button>'
      : me().ready ? '<p>Waiting for your partner…</p>' : '<button class="btn red" data-act="next">Next round</button>'}</div>`;
}

function endDraw() {
  drawn?.ghost.remove();
  drawn = null;
}

function movePile(e) {
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    const ghost = drag.el.querySelector('.card').cloneNode(true);
    ghost.removeAttribute('data-cid');
    ghost.classList.add('ghost');
    document.body.append(ghost);
    Object.assign(drag, { moved: true, ghost });
    sel = null;
    $('#hand').classList.add('drop-gold');
  }
  drag.ghost.style.left = `${e.clientX - drag.ghost.offsetWidth / 2}px`;
  drag.ghost.style.top = `${e.clientY - drag.ghost.offsetHeight / 2}px`;
  $('#hand').classList.toggle('hot', over($('#hand'), e, 24));
}

function dropPile(e) {
  const { pile, moved, ghost } = drag;
  drag = null;
  if (!moved) return; // a tap: the click handler selects the pile
  dragged = true;
  setTimeout(() => dragged = false);
  const hit = e.type === 'pointerup' && over($('#hand'), e, 24);
  $('#hand').classList.remove('drop-gold', 'hot');
  if (!hit || !myTurn() || v.drawn) { ghost.remove(); return render(); }
  // slot = number of cards before the pointer, row by row
  const index = [...$('#hand').children].filter(c => {
    const r = c.getBoundingClientRect();
    return r.bottom < e.clientY || (r.top <= e.clientY && r.left + r.width / 2 < e.clientX);
  }).length;
  drawn = { index, count: me().hand.length, from: ghost.getBoundingClientRect(), ghost };
  const mine = drawn;
  setTimeout(() => drawn === mine && endDraw(), 3000);
  send({ type: 'draw', from: pile });
}

function onClick(e) {
  if (!v || dragged) return;
  const act = e.target.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'cancel') sel = null;
    else if (a === 'down') sel = { kind: 'down' };
    else if (a === 'next' || a === 'rematch') send({ type: a });
    else if (a === 'sort-suit' || a === 'sort-rank') {
      const key = c => !c.r ? 999 : a === 'sort-suit' ? 'SHCD'.indexOf(c.s) * 20 + c.r : c.r * 10 + 'SHCD'.indexOf(c.s);
      order = [...me().hand].sort((x, y) => key(x) - key(y)).map(c => c.id);
    } else if (a === 'confirm') {
      const s = sel;
      sel = null;
      if (s.kind === 'stock' || s.kind === 'discard') send({ type: 'draw', from: s.kind });
      else if (s.kind === 'down') send({ type: 'goDown' });
      else if (s.meld !== undefined) send({ type: 'layoff', card: s.id, meld: s.meld, end: act.dataset.end || undefined });
      else send({ type: 'discard', card: s.id });
    }
    return render();
  }
  const pile = e.target.closest('[data-pile].live');
  if (pile) { play('select'); sel = sel?.kind === pile.dataset.pile ? null : { kind: pile.dataset.pile }; return render(); }
  const meld = e.target.closest('.meld.target');
  if (meld && sel?.kind === 'card') { sel.meld = +meld.dataset.meld; return render(); }
}

// hit test with some slack, the table sets are small on phones
const over = (el, e, pad = 14) => {
  const r = el.getBoundingClientRect();
  return e.clientX > r.left - pad && e.clientX < r.right + pad && e.clientY > r.top - pad && e.clientY < r.bottom + pad;
};
const dropAt = e => [...document.querySelectorAll('.drop-red, .drop-green')].find(t => over(t, e));

function markTargets(id) {
  if (!myTurn() || !v.drawn) return;
  $('[data-pile=discard]').classList.add('drop-red');
  if (!canLayOff()) return;
  for (const t of targets(me().hand.find(c => c.id === id))) $(`[data-meld="${t.id}"]`).classList.add('drop-green');
}

function drop(target, id, el) {
  const meld = target.dataset.meld === undefined ? undefined : +target.dataset.meld;
  const ends = meld === undefined ? [] : targets(me().hand.find(c => c.id === id)).find(t => t.id === meld)?.ends;
  // a joker that fits both ends: let the player choose with the buttons
  if (ends?.length > 1) { el.style.translate = ''; sel = { kind: 'card', id, meld }; return render(); }
  sel = null;
  // leave the card where it was dropped so it flies from there once the state arrives
  setTimeout(() => el.isConnected && render(), 2500);
  send(meld === undefined ? { type: 'discard', card: id } : { type: 'layoff', card: id, meld, end: ends?.[0] });
}

function onDown(e) {
  const pile = e.target.closest('[data-pile].live');
  if (pile && !drag && !(e.button > 0)) {
    drag = { pile: pile.dataset.pile, el: pile, x: e.clientX, y: e.clientY, pointer: e.pointerId, moved: false };
    return pile.setPointerCapture(e.pointerId);
  }
  const el = e.target.closest('#hand .card');
  if (!el || drag || e.button > 0) return;
  drag = { el, id: +el.dataset.cid, x: e.clientX, y: e.clientY, pointer: e.pointerId, moved: false };
  el.setPointerCapture(e.pointerId);
}

function onMove(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (drag.pile) return movePile(e);
  const { el } = drag;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    const r = el.getBoundingClientRect();
    Object.assign(drag, { moved: true, gx: drag.x - r.left, gy: drag.y - r.top });
    el.classList.add('dragging');
    markTargets(drag.id);
  }
  // find the slot under the pointer: same row first, then nearest centre
  const others = [...$('#hand').children].filter(c => c !== el);
  const slot = c => ({ x: c.offsetLeft + c.offsetWidth / 2, y: c.offsetTop + c.offsetHeight / 2 });
  const box = $('#hand').getBoundingClientRect();
  const px = e.clientX - box.left - $('#hand').clientLeft, py = e.clientY - box.top - $('#hand').clientTop;
  const hot = dropAt(e);
  for (const t of document.querySelectorAll('.drop-red, .drop-green')) t.classList.toggle('hot', t === hot);
  const nearest = !over($('#hand'), e, 24) ? null : others.reduce((best, c) => {
    const s = slot(c), d = Math.abs(s.x - px) + Math.abs(s.y - py) * 4;
    return !best || d < best.d ? { c, d, x: s.x } : best;
  }, null);
  if (nearest) {
    const ref = px < nearest.x ? nearest.c : nearest.c.nextElementSibling;
    if (ref !== el && el.nextElementSibling !== ref) {
      const before = rects();
      $('#hand').insertBefore(el, ref);
      el.setPointerCapture(drag.pointer);
      flip(before);
    }
  }
  el.style.translate = 'none';
  const home = el.getBoundingClientRect();
  el.style.translate = `${e.clientX - drag.gx - home.left}px ${e.clientY - drag.gy - home.top}px`;
}

function onUp(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (drag.pile) return dropPile(e);
  const { el, id, moved } = drag;
  const target = moved && e.type === 'pointerup' && dropAt(e);
  for (const t of document.querySelectorAll('.drop-red, .drop-green')) t.classList.remove('drop-red', 'drop-green', 'hot');
  const before = rects();
  drag = null;
  if (target) return drop(target, id, el);
  if (moved) {
    order = [...$('#hand').children].map(c => +c.dataset.cid);
    localStorage.setItem(orderKey, JSON.stringify(order));
  } else if (e.type === 'pointerup') {
    sel = sel?.kind === 'card' && sel.id === id ? null : { kind: 'card', id };
    play('select');
  }
  el.style.translate = '';
  render();
  if (moved) flip(before);
}
