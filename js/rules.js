// Pure game rules. House rules to tweak live at the top.
export const ROUNDS = [
  { name: '2 tríos', need: ['T', 'T'] },
  { name: '1 trío + 1 escala', need: ['T', 'E'] },
  { name: '2 escalas', need: ['E', 'E'] },
  { name: '3 tríos', need: ['T', 'T', 'T'] },
  { name: '2 tríos + 1 escala', need: ['T', 'T', 'E'] },
  { name: '1 trío + 2 escalas', need: ['T', 'E', 'E'] },
  { name: '3 escalas', need: ['E', 'E', 'E'] },
  { name: '4 tríos', need: ['T', 'T', 'T', 'T'] },
  { name: 'Escala sucia', need: ['SUCIA'] },
  { name: 'Escala real', need: ['REAL'] },
];
export const HAND_SIZE = 12;
export const MAX_JOKERS = 1; // per combination (escala sucia and real: always 0)
export const SUITS = ['S', 'H', 'D', 'C'];
export const points = c => c.r === 0 ? 30 : c.r === 1 ? 20 : Math.min(c.r, 10);

export function deck() {
  const cards = [];
  let id = 0;
  for (let d = 0; d < 2; d++) {
    for (const s of SUITS) for (let r = 1; r <= 13; r++) cards.push({ id: id++, r, s });
    for (let j = 0; j < 2; j++) cards.push({ id: id++, r: 0, s: 'J' });
  }
  return cards;
}

// escalas roll over: K-A-2 is a valid run
const wrap = v => (v + 12) % 13 + 1;
const face = (r, s) => r === 0 ? 'J' : wrap(r) + s;

function candidates(type) {
  const out = [];
  if (type === 'T') {
    for (let r = 1; r <= 13; r++) {
      const f = SUITS.map(s => face(r, s));
      for (let a = 0; a < 4; a++) for (let b = a; b < 4; b++) {
        for (let c = b; c < 4; c++) out.push({ type, faces: [f[a], f[b], f[c]] });
        if (MAX_JOKERS) out.push({ type, faces: [f[a], f[b], 'J'] });
      }
    }
  } else {
    for (const s of SUITS) for (let start = 1; start <= 13; start++) {
      const faces = [0, 1, 2, 3].map(i => face(start + i, s));
      out.push({ type, faces, start });
      if (MAX_JOKERS) for (let j = 0; j < 4; j++) out.push({ type, faces: faces.map((f, i) => i === j ? 'J' : f), start });
    }
  }
  // natural groups first, so jokers are only spent when needed
  return out.sort((a, b) => a.faces.includes('J') - b.faces.includes('J'));
}
const CANDIDATES = { T: candidates('T'), E: candidates('E') };

/** Returns [{type, start, cards}] satisfying the round contract, or null. */
export function findDown(hand, round) {
  const pool = {};
  for (const c of hand) (pool[face(c.r, c.s)] ||= []).push(c);
  const need = ROUNDS[round].need;
  if (need[0] === 'SUCIA') return full(pool, 'sucia', [null], 0);
  if (need[0] === 'REAL') return full(pool, 'real', SUITS, 0);

  const take = faces => {
    const got = [];
    for (const f of faces) {
      const c = pool[f]?.pop();
      if (!c) { got.forEach(put); return null; }
      got.push(c);
    }
    return got;
  };
  const put = c => pool[face(c.r, c.s)].push(c);
  const solve = (i, from) => {
    if (i === need.length) return [];
    const list = CANDIDATES[need[i]];
    for (let k = from; k < list.length; k++) {
      const cards = take(list[k].faces);
      if (!cards) continue;
      const rest = solve(i + 1, need[i + 1] === need[i] ? k : 0);
      cards.forEach(put);
      if (rest) return [{ type: need[i], start: list[k].start, cards }, ...rest];
    }
    return null;
  };
  return solve(0, 0);
}

// 13-card A..K run; suit null = any suit
function full(pool, type, suits, maxJokers) {
  for (const suit of suits) {
    const jokers = [...(pool.J || [])];
    const cards = [];
    let used = 0;
    for (let r = 1; r <= 13; r++) {
      let c = (suit ? [suit] : SUITS).map(s => pool[r + s]?.[0]).find(Boolean);
      if (!c && used < maxJokers && jokers.length) { c = jokers.pop(); used++; }
      if (!c) break;
      cards.push(c);
    }
    if (cards.length === 13) return [{ type, start: 1, cards }];
  }
  return null;
}

/** New meld with the card added, or null. end: 'low' | 'high' (escalas only). */
export function layOff(meld, card, end) {
  const jokers = meld.cards.filter(c => c.r === 0).length;
  if (card.r === 0 && jokers >= MAX_JOKERS) return null;
  if (meld.type === 'T') {
    const rank = meld.cards.find(c => c.r).r;
    return card.r === 0 || card.r === rank ? { ...meld, cards: [...meld.cards, card] } : null;
  }
  if (meld.type !== 'E' || meld.cards.length >= 13) return null;
  const suit = meld.cards.find(c => c.r).s;
  const last = meld.start + meld.cards.length - 1;
  const fits = v => card.r === 0 || (card.s === suit && card.r === wrap(v));
  if (end !== 'low' && fits(last + 1)) return { ...meld, cards: [...meld.cards, card] };
  if (end !== 'high' && fits(meld.start - 1)) return { ...meld, start: wrap(meld.start - 1), cards: [card, ...meld.cards] };
  return null;
}
