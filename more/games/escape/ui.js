// Draws one player's half of the room. Dials and selections live here until "confirm" is pressed.

const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const CREATURES = { robin: '🐦', duck: '🦆', fox: '🦊', cat: '🐈', hare: '🐇', deer: '🦌' };
const LID_COLOURS = { red: '#b3282d', green: '#3f7a52', blue: '#2f5d8c', gold: '#d8a84a', plum: '#6d3b6e' };
const NOTES_HZ = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]; // biggest bell first
const RESEND_MS = 6000;

const btn = (attrs, label, cls = '') => `<button type="button" class="${cls}" ${attrs}>${label}</button>`;
const list = items => `<ul class="lines">${items.map(i => `<li>${i}</li>`).join('')}</ul>`;

const bellSvg = size => {
  const w = 34 + (5 - size) * 8;
  return `<svg width="${w}" height="${w}" viewBox="0 0 100 100" aria-hidden="true"><rect x="44" y="2" width="12" height="18" rx="5" fill="#8a5a2b"/>
    <path d="M50 16C25 16 26 46 21 63C18 74 8 76 8 82H92C92 76 82 74 79 63C74 46 75 16 50 16Z" fill="#d8a84a" stroke="#8a5a2b" stroke-width="4"/><circle cx="50" cy="90" r="8" fill="#8a5a2b"/></svg>`;
};

const printSvg = shapes => `<svg viewBox="0 0 100 100" aria-hidden="true">${shapes.map(([type, ...v]) => type === 'e'
  ? `<ellipse cx="${v[0]}" cy="${v[1]}" rx="${v[2]}" ry="${v[3]}" transform="rotate(${v[4]} ${v[0]} ${v[1]})"/>`
  : `<path d="${v[0]}" ${v[0].includes('Z') ? '' : 'class="stroke"'}/>`).join('')}</svg>`;

const ORNAMENT_ART = {
  red: '<circle cx="12" cy="14" r="8" fill="#c8353b"/><rect x="9" y="3" width="6" height="4" fill="#d8a84a"/>',
  blue: '<circle cx="12" cy="14" r="8" fill="#4a86c5"/><rect x="9" y="3" width="6" height="4" fill="#d8a84a"/>',
  star: '<path d="M12 2l3 7 7 .5-5.500 4.500 2 7.500-6.500-4.200-6.500 4.200 2-7.500L2 9.500 9 9z" fill="#f4c542"/>',
  cane: '<path d="M8 22V9a5 5 0 0 1 10 0v3" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M8 22V9a5 5 0 0 1 10 0v3" fill="none" stroke="#c8353b" stroke-width="5" stroke-dasharray="3 4"/>',
};
const ornament = kind => `<svg class="orn" viewBox="0 0 24 24" role="img" aria-label="${kind}">${ORNAMENT_ART[kind]}</svg>`;

function clockSvg({ h, m }) {
  const hand = (angle, length, width) => `<line x1="50" y1="50" x2="50" y2="${50 - length}" stroke="#2b2a24" stroke-width="${width}" stroke-linecap="round" transform="rotate(${angle} 50 50)"/>`;
  const numbers = Array.from({ length: 12 }, (_, i) => {
    const a = (i + 1) * Math.PI / 6;
    return `<text x="${50 + 37 * Math.sin(a)}" y="${53.5 - 37 * Math.cos(a)}" text-anchor="middle" font-size="10">${i + 1}</text>`;
  }).join('');
  return `<svg class="face" viewBox="0 0 100 100" role="img" aria-label="clock showing ${h}:${String(m).padStart(2, '0')}">
    <circle cx="50" cy="50" r="47" fill="#fffaf0" stroke="#8a5a2b" stroke-width="5"/>${numbers}${hand((h % 12) * 30 + m / 2, 22, 4.5)}${hand(m * 6, 32, 2.5)}<circle cx="50" cy="50" r="3.5" fill="#a4262c"/></svg>`;
}

function scoreSvg(score) {
  const y = note => 130 - note * 18;
  const lines = [0, 1, 2, 3, 4, 5].map(n => `<line x1="34" x2="352" y1="${y(n)}" y2="${y(n)}" stroke="#8a7a5c" stroke-width="1.5"/>`).join('');
  const notes = score.map(({ note, mark }, i) => {
    const x = 56 + i * 44;
    return `<ellipse cx="${x}" cy="${y(note)}" rx="10" ry="7.5" fill="#2b2a24"/><text x="${x}" y="166" text-anchor="middle" font-size="22">${mark}</text><text x="${x}" y="186" text-anchor="middle" font-size="12" fill="#8a7a5c">${i + 1}</text>`;
  }).join('');
  return `<svg class="score" viewBox="0 0 360 192" role="img" aria-label="seven notes, from line ${score.map(s => `${s.note + 1}${s.mark ? ' ' + s.mark : ''}`).join(', ')}">
    <text x="2" y="${y(5) + 4}" font-size="11">high</text><text x="2" y="${y(0) + 4}" font-size="11">low</text>${lines}${notes}</svg>`;
}

// Each room: the starting dial positions, what each role sees, what a tap does, and the answer to send.
const ROOMS = {
  tracks: {
    start: () => ({ dials: [0, 1, 2, 3] }),
    hands: (d, l) => `<div class="prints">${d.tracks.map(t => `<figure>${printSvg(t.print)}<figcaption aria-label="${t.flakes} snowflakes">${'❄'.repeat(t.flakes)}</figcaption></figure>`).join('')}</div>
      <div class="wheels">${l.dials.map((at, i) => {
        const name = d.wheels[at];
        return `<div class="wheel">${btn(`data-do="turn" data-i="${i}" data-by="-1" aria-label="wheel ${i + 1} up"`, '▲')}<span><i>${CREATURES[name]}</i>${name}</span>${btn(`data-do="turn" data-i="${i}" data-by="1" aria-label="wheel ${i + 1} down"`, '▼')}</div>`;
      }).join('')}</div>`,
    eyes: d => `<div class="paper">${list(d.notes)}<p class="margin">${d.margin}</p></div>`,
    tap(l, b, d) {
      if (b.dataset.do === 'turn') l.dials[b.dataset.i] = (l.dials[b.dataset.i] + Number(b.dataset.by) + d.wheels.length) % d.wheels.length;
    },
    confirm: 'Try the door',
    answer: (l, d) => l.dials.map(at => d.wheels[at]),
  },

  spices: {
    start: () => ({ order: [0, 1, 2, 3, 4], picked: null }),
    hands: (d, l) => `<div class="shelf">${l.order.map(id => {
      const jar = d.jars[id];
      return btn(`data-do="jar" data-id="${id}" aria-pressed="${l.picked === id}" aria-label="jar with ${jar.lid} lid and ${jar.tag} tag"`,
        `<span class="lid" style="background:${LID_COLOURS[jar.lid]}"></span><span class="glass"><b>${jar.tag}</b></span><small>${jar.lid} lid</small>`, `jar${l.picked === id ? ' picked' : ''}`);
    }).join('')}</div><p class="small">${l.picked === null ? 'Tap a jar to pick it up.' : 'Now tap the jar to swap it with.'}</p>`,
    eyes: d => `<div class="paper"><h3>Which is which</h3>${list(d.labels.map(x => `<b>${x.spice}</b>: the jar with the ${x.lid ? `${x.lid} lid` : `<span class="sym">${x.tag}</span> tag`}`))}
      <h3>How the shelf goes, left to right</h3>${list(d.rules)}</div>`,
    tap(l, b) {
      if (b.dataset.do !== 'jar') return;
      const id = Number(b.dataset.id);
      if (l.picked === null) l.picked = id;
      else {
        const a = l.order.indexOf(l.picked), c = l.order.indexOf(id);
        [l.order[a], l.order[c]] = [l.order[c], l.order[a]];
        l.picked = null;
      }
    },
    confirm: 'Shut the pantry door',
    answer: l => [...l.order],
  },

  bells: {
    start: () => ({ tune: [] }),
    hands: (d, l) => `<div class="paper sampler">${d.sampler.map(s => `<p><span class="sym">${s.mark}</span> ${s.means}</p>`).join('')}</div>
      <div class="bells">${d.sizes.map((size, i) => btn(`data-do="ring" data-i="${i}" aria-label="bell ${i + 1}, ${size + 1} of 6 from biggest"`, bellSvg(size), 'bell')).join('')}</div>
      <div class="tune" aria-label="your tune">${l.tune.length ? l.tune.map((id, n) => `<span><small>${n + 1}</small>${bellSvg(d.sizes[id])}</span>`).join('') : '<em>Your tune appears here</em>'}</div>
      <div class="row">${btn('data-do="undo"', 'Take back one', 'btn')}${btn('data-do="clear"', 'Start over', 'btn')}</div>`,
    eyes: d => `<div class="paper"><h3>Nan's carol</h3>${scoreSvg(d.score)}<p class="margin">Read left to right. Some notes carry a little mark.</p></div>`,
    tap(l, b, d, ring) {
      if (b.dataset.do === 'ring' && l.tune.length < 12) {
        l.tune.push(Number(b.dataset.i));
        ring(d.sizes[b.dataset.i]);
      }
      if (b.dataset.do === 'undo') l.tune.pop();
      if (b.dataset.do === 'clear') l.tune = [];
    },
    confirm: 'Offer this tune',
    ready: l => l.tune.length > 0,
    answer: l => [...l.tune],
    missed: l => { l.tune = []; },
  },

  attic: {
    start: d => ({ path: d.start === undefined ? [] : [d.start] }),
    hands: (d, l) => `<div class="floor">${Array.from({ length: d.side ** 2 }, (_, c) => {
      const thing = d.things.find(t => t.cell === c);
      const step = l.path.indexOf(c);
      const content = thing?.icon || (c === d.trunk ? '🧳' : '') || (c === d.start ? '🚪' : step > 0 ? step : '');
      const label = thing ? 'furniture' : c === d.trunk ? 'the trunk' : c === d.start ? 'the door' : `board row ${Math.floor(c / d.side) + 1}, column ${c % d.side + 1}`;
      return btn(`data-do="step" data-c="${c}" aria-label="${label}${step > 0 ? `, step ${step}` : ''}" ${thing ? 'disabled' : ''}`, content,
        `board${step >= 0 ? ' trod' : ''}${step === l.path.length - 1 ? ' here' : ''}${thing ? ' thing' : ''}`);
    }).join('')}</div><p class="small">🚪 you start here · 🧳 the trunk · tap your last step again to take it back</p>
      <div class="row">${btn('data-do="clear"', 'Back to the door', 'btn')}</div>`,
    eyes: d => `<div class="paper"><h3>Grandpa's plan</h3><div class="floor plan">${Array.from({ length: d.side ** 2 }, (_, c) => {
      const thing = d.things.find(t => t.cell === c);
      const creak = d.creaks.includes(c);
      return `<div class="board${creak ? ' creak' : ''}" role="img" aria-label="row ${Math.floor(c / d.side) + 1} column ${c % d.side + 1}: ${thing ? thing.icon : creak ? 'creaks' : 'sound'}">${thing?.icon || (creak ? '✕' : '')}</div>`;
    }).join('')}</div><p class="margin">✕ creaks. Plain boards are quiet. Furniture is where it is.</p></div>`,
    tap(l, b, d) {
      if (b.dataset.do === 'clear') l.path = [d.start];
      if (b.dataset.do !== 'step') return;
      const c = Number(b.dataset.c), last = l.path[l.path.length - 1];
      const apart = Math.abs(Math.floor(c / d.side) - Math.floor(last / d.side)) + Math.abs(c % d.side - last % d.side);
      if (c === last && l.path.length > 1) l.path.pop();
      else if (apart === 1 && !l.path.includes(c)) l.path.push(c);
    },
    confirm: 'Tiptoe!',
    ready: l => l.path.length > 1,
    answer: l => [...l.path],
    missed: l => { l.path = l.path.slice(0, 1); },
  },

  clock: {
    start: d => ({ time: d.stopped ? { ...d.stopped } : null }),
    hands: (d, l) => `<div class="hearth"><div class="tree">${[0, 1, 2, 3].map(tier => `<div class="tier t${tier}">${d.ornaments.filter(o => o.tier === tier).map(o => ornament(o.kind)).join('')}</div>`).join('')}<div class="trunk"></div></div>
      <div class="clock">${clockSvg(l.time)}<p class="small">Stopped at ${d.stopped.h}:${String(d.stopped.m).padStart(2, '0')}</p>
      <div class="steps">${[['hour', 'h', 1], ['minutes', 'm', 5]].map(([name, key, by]) => `<div><span>${name}</span>${btn(`data-do="set" data-k="${key}" data-by="${-by}" aria-label="${name} back"`, '−', 'btn')}<b>${key === 'h' ? l.time.h : String(l.time.m).padStart(2, '0')}</b>${btn(`data-do="set" data-k="${key}" data-by="${by}" aria-label="${name} forward"`, '+', 'btn')}</div>`).join('')}</div></div></div>`,
    eyes: d => `<div class="paper"><h3>Nan's note</h3>${list(d.rules)}<p class="margin">${d.margin}</p></div>`,
    tap(l, b) {
      if (b.dataset.do !== 'set') return;
      const by = Number(b.dataset.by);
      if (b.dataset.k === 'h') l.time.h = (l.time.h - 1 + by + 12) % 12 + 1;
      else l.time.m = (l.time.m + by + 60) % 60;
    },
    confirm: 'Wind the clock',
    answer: l => ({ ...l.time }),
  },
};

export function mount(root, { send }) {
  let view = null, info = null, seen = '', scene = '', local = null, tries = 0;
  let waiting = 0, skipping = false, audio = null;

  function ring(size) {
    try {
      audio ||= new AudioContext();
      audio.resume();
      for (const [mult, level] of [[1, .2], [2.76, .06]]) {
        const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
        osc.frequency.value = NOTES_HZ[size] * mult;
        gain.gain.setValueAtTime(level, now);
        gain.gain.exponentialRampToValueAtTime(.001, now + 1.1);
        osc.connect(gain).connect(audio.destination);
        osc.start(now);
        osc.stop(now + 1.2);
      }
    } catch { /* a silent bell still counts */ }
  }

  // a move is on its way: hold the buttons until the host answers, but never forever
  function post(action) {
    send({ ...action, room: view.room });
    clearTimeout(waiting);
    waiting = setTimeout(() => { waiting = 0; paint(); }, RESEND_MS);
    paint();
  }

  const partner = () => esc(info.names[1 - info.you]);
  const $ = s => root.querySelector(s);

  // Built once per scene, so entrance animations do not replay on every update.
  function build() {
    const lamps = `<div class="lamps" aria-label="room ${view.room + 1} of ${view.rooms}">${Array.from({ length: view.rooms }, (_, i) =>
      `<i class="${i < view.room || view.phase === 'end' || (i === view.room && view.phase === 'solved') ? 'lit' : i === view.room ? 'now' : ''}"></i>`).join('')}</div>`;
    const card = body => `<div class="panel card">${body}</div>`;
    if (view.phase === 'intro') {
      root.innerHTML = card(`<div class="sprig">🕯️🏡❄️</div><h2>The Lamp at Juniper Cottage</h2>${view.story.map(p => `<p>${esc(p)}</p>`).join('')}
        <p class="small">About 30 to 45 minutes. Turn your video on and get something warm to drink.</p>${btn('data-do="begin"', 'Open the gate', 'btn red confirm')}`);
    } else if (view.phase === 'solved') {
      root.innerHTML = lamps + card(`<div class="sprig">✨🔔✨</div><h2>${esc(view.title)}</h2><p>${esc(view.msg)}</p>
        <p class="small">${view.room === view.rooms - 1 ? '' : `Next room you swap: ${view.role === 'hands' ? 'you read the clues' : 'you work the locks'}.`}</p>${btn('data-do="next"', 'Go on', 'btn green confirm')}`);
    } else if (view.phase === 'end') {
      const s = view.stats;
      root.innerHTML = lamps + card(`<div class="window" aria-hidden="true">🕯️</div><h2>The lamp is lit</h2>${view.story.map(p => `<p>${esc(p)}</p>`).join('')}
        ${view.note ? `<p class="personal">${esc(view.note)}</p>` : ''}<p class="small">Tries: ${s.tries} · hints: ${s.hints}${s.skipped ? ` · spare key used: ${s.skipped}` : ''}</p><div class="sprig">🎄❤️🎄</div>`);
    } else {
      const hands = view.role === 'hands';
      root.innerHTML = `${lamps}<div class="role ${view.role}">${hands ? '🗝️ You have the <b>locks</b>' : '📜 You have the <b>clues</b>'} · ${partner()} has the ${hands ? 'clues' : 'locks'}</div>
        ${card(`<h2>${esc(view.title)}</h2><p>${esc(view.story)}</p><p class="task">${esc(view.task)}</p><div class="play"></div><p class="msg" role="status"></p><div class="act"></div>`)}<div class="hints"></div>`;
    }
  }

  function paint() {
    if (!view) return;
    const go = $('.confirm');
    if (view.phase !== 'room') {
      if (go) go.disabled = !!waiting;
      return;
    }
    const room = ROOMS[view.key], hands = view.role === 'hands';
    const focus = document.activeElement?.closest('button') && root.contains(document.activeElement)
      ? [...root.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    $('.play').innerHTML = hands ? room.hands(view.data, local) : room.eyes(view.data);
    $('.msg').textContent = view.msg;
    $('.act').innerHTML = hands
      ? btn(`data-do="try" ${waiting || room.ready?.(local) === false ? 'disabled' : ''}`, waiting ? 'Sending…' : room.confirm, 'btn red confirm')
      : `<p class="small">${partner()} works the lock. Talk them through it.</p>`;
    const left = view.hintsMax - view.hints.length;
    $('.hints').innerHTML = `${view.hints.length ? `<ol>${view.hints.map(h => `<li>${esc(h)}</li>`).join('')}</ol>` : ''}
      ${left ? btn(`data-do="hint" ${waiting ? 'disabled' : ''}`, `Ask for a hint (${left} left)`, 'btn')
        : skipping ? `<span>Skip this room for both of you?</span> ${btn('data-do="skip"', 'Yes, use the spare key', 'btn red')} ${btn('data-do="stay"', 'Keep trying', 'btn')}`
          : btn('data-do="ask-skip"', 'Still stuck? Skip this room', 'btn')}`;
    if (focus >= 0) root.querySelectorAll('button')[focus]?.focus({ preventScroll: true });
  }

  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled || !view) return;
    const what = b.dataset.do;
    if (what === 'begin' || what === 'next' || what === 'skip') post({ type: what });
    else if (what === 'hint') post({ type: 'hint', have: view.hints.length });
    else if (what === 'try') post({ type: 'try', answer: ROOMS[view.key].answer(local, view.data) });
    else if (what === 'ask-skip' || what === 'stay') { skipping = what === 'ask-skip'; paint(); }
    else if (view.phase === 'room' && view.role === 'hands') { ROOMS[view.key].tap(local, b, view.data, ring); paint(); }
  }
  root.addEventListener('click', onClick);

  return {
    update(next, nextInfo) {
      const key = JSON.stringify([next, nextInfo]);
      if (key === seen) return;
      seen = key;
      view = next;
      info = nextInfo;
      clearTimeout(waiting);
      waiting = 0;
      // the story is part of the key, so a restarted game starts fresh even in the same room
      const nextScene = JSON.stringify([view.phase, view.room, view.role, view.phase === 'room' && view.data]);
      if (nextScene !== scene) {
        scene = nextScene;
        skipping = false;
        tries = view.tries;
        local = view.phase === 'room' ? ROOMS[view.key].start(view.data) : null;
        build();
        window.scrollTo?.({ top: 0 });
      }
      const missed = view.phase === 'room' && view.tries > tries;
      tries = view.tries;
      if (missed && view.role === 'hands') ROOMS[view.key].missed?.(local);
      paint();
      if (missed) {
        const card = $('.card');
        card.classList.remove('shake');
        void card.offsetWidth; // restart the animation
        card.classList.add('shake');
      }
    },
    destroy() {
      clearTimeout(waiting);
      root.removeEventListener('click', onClick);
      audio?.close();
      root.innerHTML = '';
    },
  };
}
