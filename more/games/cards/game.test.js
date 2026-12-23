import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, view, CARDS, CATEGORIES, CHOICES, ANY } from './game.js';

// Small deterministic PRNG (mulberry32) so shuffle/start tests are repeatable.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clone = x => JSON.parse(JSON.stringify(x));
const fresh = (seed = 7) => newGame(['Ana', 'Ben'], seeded(seed));
const drawer = s => s.turn;
const partner = s => 1 - s.turn;
const cardById = new Map(CARDS.map(c => [c.id, c]));
const cardsIn = cat => CARDS.filter(c => c.cat === cat);
const CAT_IDS = CATEGORIES.map(c => c.id);

function rejected(state, who, action) {
  const before = clone(state);
  assert.equal(apply(state, who, action), false, `expected rejection: ${JSON.stringify(action)}`);
  assert.deepEqual(state, before, 'a rejected action must not mutate state');
}

// Draw a card for whoever's turn it is and return that player.
function draw(state, category = ANY) {
  const who = drawer(state);
  assert.equal(apply(state, who, { type: 'draw', category }), true);
  return who;
}

test('catalog: a full, original deck across the seven chapters', () => {
  assert.ok(CARDS.length >= 150, `only ${CARDS.length} cards`);
  assert.equal(CARDS.length, 160);
  assert.deepEqual(CAT_IDS, ['memories', 'dreams', 'silly', 'christmas', 'deeper', 'knowme', 'spicy']);
  assert.equal(CHOICES[0].id, ANY);
  assert.equal(CHOICES.length, CATEGORIES.length + 1);
  assert.ok(CHOICES.some(c => c.id === 'knowme' && c.label === 'How well do you know me?'));
  assert.ok(CHOICES.some(c => c.id === 'spicy' && c.label === 'Spicy'));
  for (const c of CATEGORIES) {
    assert.ok(typeof c.label === 'string' && c.label.length > 0);
    assert.ok(typeof c.icon === 'string' && c.icon.length > 0);
    assert.ok(typeof c.tagline === 'string' && c.tagline.length > 0);
    assert.ok(cardsIn(c.id).length >= 15, `${c.id} has only ${cardsIn(c.id).length} cards`);
  }

  const ids = new Set();
  const texts = new Set();
  for (const card of CARDS) {
    assert.ok(CAT_IDS.includes(card.cat), card.id);
    assert.ok(card.id.startsWith(`${card.cat}-`), card.id);
    assert.match(card.id, /^[a-z]+-\d\d$/);
    assert.ok(!ids.has(card.id), `duplicate id ${card.id}`);
    ids.add(card.id);
    const key = card.text.toLowerCase();
    assert.ok(!texts.has(key), `duplicate question ${card.id}`);
    texts.add(key);
    assert.equal(typeof card.explicit, 'boolean', card.id);
    assert.equal(card.text, card.text.trim());
    assert.ok(card.text.endsWith('?'), `${card.id} should be a question`);
    assert.match(card.text, /^[A-Z]/, card.id);
    assert.ok(!/\s{2,}/.test(card.text), card.id);
    assert.ok(card.text.length >= 24 && card.text.length <= 120, `${card.id} length ${card.text.length}`);
  }

  // Warmth guard for every card except the frank Spicy ones (guarded separately below):
  // nothing explicit or likely to start a fight slipped in.
  const harsh = /\b(hate|divorce|cheat|cheating|stupid|ugly|kill|sex|sexual|naked|fight|argue|fault|jealous|ruin)\b/i;
  for (const card of CARDS.filter(c => !c.explicit)) assert.ok(!harsh.test(card.text), `${card.id}: ${card.text}`);
  // Only Spicy carries the explicit flag, and the flag is honest: no explicit cards elsewhere.
  assert.ok(CARDS.filter(c => c.explicit).every(c => c.cat === 'spicy'));
});

test('feedback cuts and rewordings are in place', () => {
  const gone = [
    'already miss',
    'safe enough to be soft',
    'silently treasured',
    'make friends with',
    'best gift you bring',
    'shows up in your dreams',
    'never shows up on cards',
    'Christmas ornament',
    'true best colour',
    'Olympic gold',
    'compliment you have never forgotten',
    'tradition from your family',
    'childhood do you wish we could bring back',
    'Christmas breakfast',
    'eat all year',
    'winter drink',
    'stocking stuffer',
    'little Christmas moment',
  ];
  for (const fragment of gone) {
    assert.ok(!CARDS.some(c => c.text.includes(fragment)), `cut card still present: ${fragment}`);
  }
  // the two clunky cards were reworded, not just dropped
  assert.ok(CARDS.some(c => c.text === 'What colour should Christmas lights be, and how passionately will you defend your choice?'));
  assert.ok(CARDS.some(c => c.text === 'Which chore do you do with the most unnecessary drama?'));
  // 25 of the original 130 cards are gone: 105 cut-list + thinned cards remain in the older chapters.
  assert.equal(CARDS.length, 160);
  assert.equal(CARDS.filter(c => !['knowme', 'spicy'].includes(c.cat)).length, 105);
});

test('know me: every card is a first-person question about the drawer, and the chooser explains the guess', () => {
  const km = cardsIn('knowme');
  assert.ok(km.length >= 23 && km.length <= 27, `knowme has ${km.length} cards`);
  for (const card of km) {
    assert.match(card.text, /\b(my|me|i)\b/i, `${card.id}: ${card.text}`);
    assert.ok(!card.explicit, card.id);
    assert.ok(card.text.endsWith('?'), card.id);
  }
  const meta = CHOICES.find(c => c.id === 'knowme');
  assert.equal(meta.label, 'How well do you know me?');
  assert.equal(meta.tagline, 'You ask, they guess');
  const spicyMeta = CHOICES.find(c => c.id === 'spicy');
  assert.equal(spicyMeta.label, 'Spicy');
});

test('spicy: flirty and frank, consent-forward, and about 10% of the whole deck is explicit', () => {
  const spicy = cardsIn('spicy');
  assert.ok(spicy.length >= 28 && spicy.length <= 32, `spicy has ${spicy.length} cards`);
  const explicit = CARDS.filter(c => c.explicit);
  const ratio = explicit.length / CARDS.length;
  assert.ok(Math.abs(ratio - 0.10) <= 0.01, `explicit share is ${(ratio * 100).toFixed(1)}%`);
  assert.ok(explicit.length >= 14 && explicit.length <= 18, `explicit count ${explicit.length}`);
  assert.ok(explicit.every(c => c.cat === 'spicy'), 'explicit cards live only in Spicy');
  const flirty = spicy.filter(c => !c.explicit);
  assert.ok(flirty.length >= 10, `only ${flirty.length} flirty (non-explicit) spicy cards`);
  assert.ok(spicy.filter(c => c.explicit).length === explicit.length);

  // Frank cards still respect boundaries: no third parties or exes, no degradation,
  // no pressure, no insults.
  const guard = /\b(ex|exes|ex-wife|ex-husband|ex-boyfriend|ex-girlfriend|threesome|threesomes|third|friend|friends|colleague|boss|stranger|degrad\w*|humiliat\w*|force\w*|rape\w*|slave|worthless|stupid|hate|must|owe|have to)\b/i;
  for (const card of explicit) assert.ok(!guard.test(card.text), `${card.id} breaks the boundaries guard`);
  for (const card of explicit) {
    assert.ok(card.text.endsWith('?'), card.id);
    assert.ok(card.text.length >= 24 && card.text.length <= 120, `${card.id} length`);
  }

  // Skip always works on Spicy cards, and stays inside the chapter.
  const s = fresh(555);
  const me = draw(s, 'spicy');
  assert.equal(s.card.cat, 'spicy');
  let previous = s.card.id;
  for (let i = 1; i <= 6; i++) {
    assert.equal(apply(s, me, { type: 'skip' }), true, `skip ${i} on spicy`);
    assert.equal(s.turn, me);
    assert.equal(s.phase, 'open');
    assert.equal(s.category, 'spicy');
    assert.equal(s.card.cat, 'spicy');
    assert.notEqual(s.card.id, previous);
    assert.equal(s.skips, i);
    previous = s.card.id;
  }
});

test('newGame builds a plain JSON, ready table with the whole deck in the pile', () => {
  const s = newGame([' Ana ', 'Ben'], () => 0);
  assert.deepEqual(s.names, ['Ana', 'Ben']);
  assert.equal(s.turn, 0);
  assert.ok(Number.isInteger(s.v));
  assert.equal(s.phase, 'ready');
  assert.equal(s.card, null);
  assert.equal(s.category, ANY);
  assert.deepEqual(s.favourites, []);
  assert.equal(s.rounds, 0);
  assert.equal(s.skips, 0);
  assert.equal(s.pile.length, CARDS.length);
  assert.equal(new Set(s.pile).size, CARDS.length);
  for (const id of s.pile) assert.ok(cardById.has(id));
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);

  // start player varies with rnd
  assert.equal(newGame(['Ana', 'Ben'], () => 0.999).turn, 1);

  // sensible fallback names
  const fallback = newGame([], seeded(3));
  assert.ok(fallback.names.every(n => typeof n === 'string' && n.length > 0));

  // separate games never share arrays
  const a = fresh(1), b = fresh(1);
  a.pile.push('scratch');
  a.favourites.push('x');
  assert.equal(b.pile.length, CARDS.length);
  assert.deepEqual(b.favourites, []);

  // newGame does not mutate its argument
  const names = ['Zoe', 'Sam'];
  newGame(names, seeded(5));
  assert.deepEqual(names, ['Zoe', 'Sam']);
});

test('rnd decides who starts and the same seed deals the same pile', () => {
  assert.equal(newGame(['Ana', 'Ben'], () => 0).turn, 0);
  assert.equal(newGame(['Ana', 'Ben'], () => 0.999).turn, 1);
  // A high constant rnd never swaps, so the pile keeps catalog order.
  assert.deepEqual(newGame(['Ana', 'Ben'], () => 0.999).pile, CARDS.map(c => c.id));
  assert.deepEqual(newGame(['Ana', 'Ben'], seeded(42)).pile, newGame(['Ana', 'Ben'], seeded(42)).pile);
  assert.notDeepEqual(newGame(['Ana', 'Ben'], seeded(42)).pile, newGame(['Ana', 'Ben'], seeded(43)).pile);
  // A stray non-function rnd falls back safely instead of throwing.
  assert.doesNotThrow(() => newGame(['Ana', 'Ben'], null));
});

test('drawing: only the drawer, only a real chapter, and only one card at a time', () => {
  const s = fresh(21);
  const me = drawer(s), them = partner(s);
  rejected(s, them, { type: 'draw', category: 'memories' });
  rejected(s, me, { type: 'draw' });
  rejected(s, me, { type: 'draw', category: 'memories!' });
  rejected(s, me, { type: 'draw', category: null });
  rejected(s, me, { type: 'draw', category: '' });
  rejected(s, me, { type: 'draw', category: 'Memories' });
  rejected(s, me, { type: 'pass' });
  rejected(s, me, { type: 'skip' });
  rejected(s, me, { type: 'teleport' });
  rejected(s, -1, { type: 'draw', category: ANY });
  rejected(s, 2, { type: 'draw', category: ANY });
  rejected(s, '0', { type: 'draw', category: ANY });
  rejected(s, null, { type: 'draw', category: ANY });
  rejected(s, undefined, { type: 'draw', category: ANY });

  assert.equal(apply(s, me, { type: 'draw', category: 'memories' }), true);
  assert.equal(s.phase, 'open');
  assert.equal(s.category, 'memories');
  assert.equal(s.card.cat, 'memories');
  assert.equal(cardById.get(s.card.id).text, s.card.text);
  assert.ok(!s.pile.includes(s.card.id));
  assert.equal(s.pile.length, CARDS.length - 1);
  assert.equal(s.rounds, 0);

  // the open card is a copy, not a live reference to the catalog
  s.card.text = 'mutated';
  assert.notEqual(cardById.get(s.card.id).text, 'mutated');

  // no second draw while a card is open
  rejected(s, me, { type: 'draw', category: 'silly' });
});

test('each chapter draws only its own cards, and Surprise me draws from all of them', () => {
  for (const cat of CAT_IDS) {
    const s = fresh(100 + cat.length);
    for (let i = 0; i < 30; i++) {
      const who = draw(s, cat);
      assert.equal(s.category, cat);
      assert.equal(s.card.cat, cat);
      assert.equal(apply(s, who, { type: 'pass' }), true);
    }
  }
  const s = fresh(31);
  const cats = new Set();
  for (let i = 0; i < 60; i++) {
    const who = draw(s, ANY);
    assert.ok(CAT_IDS.includes(s.card.cat));
    cats.add(s.card.cat);
    assert.equal(apply(s, who, { type: 'pass' }), true);
  }
  assert.ok(cats.size >= 4, `Surprise me only showed ${cats.size} chapters`);
});

test('passing: only the drawer passes, the turn flips, and the chapter stays put', () => {
  const s = fresh(9);
  const first = drawer(s), second = partner(s);
  draw(s, 'dreams');
  rejected(s, second, { type: 'pass' });
  const fav = s.card.id;
  assert.equal(apply(s, second, { type: 'favourite', id: fav, on: true }), true);
  assert.equal(apply(s, first, { type: 'pass' }), true);
  assert.equal(s.phase, 'ready');
  assert.equal(s.card, null);
  assert.equal(s.turn, second);
  assert.equal(s.rounds, 1);
  assert.equal(s.category, 'dreams');
  assert.deepEqual(s.favourites, [fav]);

  rejected(s, first, { type: 'draw', category: 'dreams' });
  assert.equal(apply(s, second, { type: 'draw', category: 'dreams' }), true);
  assert.notEqual(s.card.id, fav);
  assert.equal(s.card.cat, 'dreams');
  assert.equal(apply(s, second, { type: 'pass' }), true);
  assert.equal(s.turn, first);
  assert.equal(s.rounds, 2);

  const v = view(s, 0);
  assert.equal(v.phase, 'ready');
  assert.equal(v.card, null);
  assert.equal(v.rounds, 2);
  assert.equal(v.category, 'dreams');
  assert.deepEqual(v.favourites.map(f => f.id), [fav]);
});

test('skipping: fresh card from the same chapter, turn stays, skipped cards go to the back', () => {
  const s = fresh(14);
  const me = drawer(s), them = partner(s);
  draw(s, 'silly');
  rejected(s, them, { type: 'skip' });
  for (let i = 0; i < 8; i++) {
    const before = s.card.id;
    assert.equal(apply(s, me, { type: 'skip' }), true);
    assert.equal(s.phase, 'open');
    assert.equal(s.turn, me);
    assert.equal(s.category, 'silly');
    assert.equal(s.card.cat, 'silly');
    assert.notEqual(s.card.id, before);
    assert.equal(s.rounds, 0);
    assert.equal(s.skips, i + 1);
    assert.ok(!s.pile.includes(s.card.id));
    assert.equal(new Set(s.pile).size, s.pile.length);
    assert.ok(s.pile.includes(before), 'a skipped card returns to the pile rather than vanishing');
  }

  // In one chapter every card shows once before a skipped card can come back.
  const t = fresh(15);
  const d = drawer(t);
  assert.equal(apply(t, d, { type: 'draw', category: 'memories' }), true);
  const seen = new Set([t.card.id]);
  const total = cardsIn('memories').length;
  while (seen.size < total) {
    const prev = t.card.id;
    assert.equal(apply(t, d, { type: 'skip' }), true);
    assert.notEqual(t.card.id, prev);
    seen.add(t.card.id);
  }
  assert.equal(seen.size, total);
  assert.equal(apply(t, d, { type: 'skip' }), true);
  assert.equal(t.card.cat, 'memories');
  assert.ok(seen.has(t.card.id)); // only now may a skipped card return
  assert.equal(t.skips, total);
});

test('the deck deals every card before any repeat, then reshuffles itself', () => {
  const s = fresh(77);
  const seen = new Set();
  for (let i = 0; i < CARDS.length; i++) {
    const before = view(s, 0);
    assert.equal(before.remaining[ANY], CARDS.length - i);
    const who = draw(s, ANY);
    assert.ok(cardById.has(s.card.id));
    assert.ok(!seen.has(s.card.id), `repeat at draw ${i + 1}: ${s.card.id}`);
    seen.add(s.card.id);
    assert.ok(!s.pile.includes(s.card.id));
    assert.equal(apply(s, who, { type: 'pass' }), true);
  }
  assert.equal(seen.size, CARDS.length);
  // Surprise me reaches every chapter, Spicy (and its explicit cards) included.
  for (const card of cardsIn('spicy')) assert.ok(seen.has(card.id), `Surprise me never dealt ${card.id}`);
  assert.equal(s.pile.length, 0);
  assert.equal(s.rounds, CARDS.length);

  // A dry pile refills on the next draw, and the counts promise that.
  const before = view(s, 1);
  assert.equal(before.remaining[ANY], CARDS.length);
  for (const cat of CAT_IDS) assert.equal(before.remaining[cat], cardsIn(cat).length);
  assert.equal(apply(s, drawer(s), { type: 'draw', category: ANY }), true);
  assert.ok(cardById.has(s.card.id));
  assert.equal(s.pile.length, CARDS.length - 1);
});

test('a chapter that has been used up refills without leaving its category', () => {
  const s = fresh(88);
  const seen = new Set();
  const total = cardsIn('dreams').length;
  for (let i = 0; i < total; i++) {
    const who = draw(s, 'dreams');
    assert.ok(!seen.has(s.card.id));
    seen.add(s.card.id);
    assert.equal(apply(s, who, { type: 'pass' }), true);
  }
  assert.equal(seen.size, total);
  assert.equal(s.pile.length, CARDS.length - total);
  const v = view(s, 0);
  assert.equal(v.remaining.dreams, total); // the next Dreams draw reshuffles the chapter
  assert.equal(v.remaining.any, CARDS.length - total);
  assert.equal(apply(s, drawer(s), { type: 'draw', category: 'dreams' }), true);
  assert.equal(s.card.cat, 'dreams');
  assert.equal(s.pile.length, CARDS.length - 1);
});

test('favourites: either player can save the open card, and it stays until removed', () => {
  const s = fresh(5);
  const me = drawer(s), them = partner(s);
  assert.deepEqual(view(s, 0).favourites, []);
  rejected(s, me, { type: 'favourite', id: CARDS[0].id, on: true }); // no card open yet

  draw(s, 'christmas');
  const card = s.card;

  // validation
  rejected(s, me, { type: 'favourite', id: card.id, on: 'yes' });
  rejected(s, me, { type: 'favourite', id: card.id, on: 1 });
  rejected(s, me, { type: 'favourite', id: card.id });
  rejected(s, me, { type: 'favourite', id: 'not-a-card', on: true });
  rejected(s, me, { type: 'favourite', id: '__proto__', on: true });
  rejected(s, me, { type: 'favourite', id: 'constructor', on: true });
  rejected(s, me, { type: 'favourite', id: card.id, on: null });
  rejected(s, 5, { type: 'favourite', id: card.id, on: true });
  const otherCard = CARDS.find(c => c.id !== card.id && c.cat === card.cat);
  rejected(s, them, { type: 'favourite', id: otherCard.id, on: true }); // only the open card

  // the partner saves the drawer's card; the drawer saving it again is idempotent
  assert.equal(apply(s, them, { type: 'favourite', id: card.id, on: true }), true);
  assert.equal(apply(s, me, { type: 'favourite', id: card.id, on: true }), true);
  assert.deepEqual(s.favourites, [card.id]);
  for (const who of [0, 1]) {
    assert.deepEqual(view(s, who).favourites, [{ id: card.id, cat: card.cat, text: card.text }]);
  }

  // removing a card that is not saved is a harmless no-op
  assert.equal(apply(s, them, { type: 'favourite', id: otherCard.id, on: false }), true);
  assert.deepEqual(s.favourites, [card.id]);

  // pass, save a second card, then check order and removal from either side
  assert.equal(apply(s, me, { type: 'pass' }), true);
  draw(s, ANY);
  const second = s.card;
  assert.equal(apply(s, me, { type: 'favourite', id: second.id, on: true }), true);
  assert.deepEqual(s.favourites, [card.id, second.id]);
  assert.equal(apply(s, them, { type: 'pass' }), true);
  rejected(s, me, { type: 'favourite', id: card.id, on: true }); // no card open in ready phase
  assert.equal(apply(s, me, { type: 'favourite', id: card.id, on: false }), true);
  assert.equal(apply(s, me, { type: 'favourite', id: card.id, on: false }), true);
  assert.deepEqual(s.favourites, [second.id]);
  assert.equal(apply(s, them, { type: 'favourite', id: second.id, on: false }), true);
  assert.deepEqual(s.favourites, []);
  assert.deepEqual(view(s, 0).favourites, []);

  // views hand back copies, never the host's own arrays
  draw(s, ANY);
  const id = s.card.id;
  assert.equal(apply(s, me, { type: 'favourite', id, on: true }), true);
  const v = view(s, 1);
  v.favourites[0].text = 'changed';
  assert.equal(view(s, 1).favourites[0].text, cardById.get(id).text);
});

test('views: JSON-safe, identical for both players, and never carry the pile order', () => {
  const s = fresh(101);
  const v0 = view(s, 0), v1 = view(s, 1);
  assert.deepEqual(v0, v1);
  assert.deepEqual(JSON.parse(JSON.stringify(v0)), v0);
  assert.equal(v0.card, null);
  assert.equal(v0.phase, 'ready');
  assert.deepEqual(v0.names, ['Ana', 'Ben']);
  assert.equal(v0.choices.length, CHOICES.length);
  assert.deepEqual(v0.choices, CHOICES);
  assert.ok(!('pile' in v0));
  const text = JSON.stringify(v0);
  assert.ok(!text.includes('pile'));
  // hidden deck order does not leak: no card ids anywhere in a fresh view
  for (const card of CARDS) assert.ok(!text.includes(card.id), `view leaked ${card.id}`);
  // remaining counts are numbers and add up
  assert.equal(v0.remaining.any, CARDS.length);
  assert.equal(CAT_IDS.reduce((n, id) => n + v0.remaining[id], 0), CARDS.length);

  // drawing exposes only that card
  draw(s, 'deeper');
  const open = view(s, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(open)), open);
  assert.equal(open.phase, 'open');
  assert.deepEqual(Object.keys(open.card).sort(), ['cat', 'id', 'text']);
  assert.equal(open.card.cat, 'deeper');
  assert.equal(open.remaining.deeper, cardsIn('deeper').length - 1);
  assert.equal(open.remaining.any, CARDS.length - 1);
  assert.equal(open.category, 'deeper');

  assert.equal(view(s, -1), null);
  assert.equal(view(s, 2), null);
  assert.equal(view(s, '0'), null);
  assert.equal(view(null, 0), null);

  // mutating a view never touches the state
  const snapshot = clone(s);
  open.card.text = 'changed';
  open.remaining.any = 0;
  open.favourites.push({});
  open.choices[0].label = 'hacked';
  assert.deepEqual(s, snapshot);
  assert.notEqual(CHOICES[0].label, 'hacked');
});

test('illegal and malformed actions are rejected without touching the state', () => {
  const s = fresh(303);
  const me = drawer(s);
  const bad = [
    null, undefined, 0, 1, 'draw', true, [],
    {}, { type: 'fly' }, { type: null }, { type: 'DRAW', category: ANY },
    { type: 'draw' }, { type: 'draw', category: 7 }, { type: 'draw', category: {} },
    { type: 'draw', category: 'Memories' }, { type: 'draw', category: 'santa' },
    { type: 'pass', extra: 1 }, { type: 'skip' },
    { type: 'favourite', id: CARDS[0].id, on: true },
  ];
  for (const action of bad) rejected(s, me, action);

  // nonsense states never throw or succeed
  const action = { type: 'draw', category: ANY };
  assert.equal(apply(null, 0, action), false);
  assert.equal(apply(undefined, 0, action), false);
  assert.equal(apply('state', 0, action), false);
  assert.equal(apply({}, 0, action), false);
  assert.equal(apply({ ...s, turn: 7 }, 0, action), false);
  assert.equal(apply({ ...s, phase: 'weird' }, 0, action), false);
  assert.equal(apply(s, 0.5, action), false);
  assert.equal(apply(s, NaN, action), false);

  // the table is still healthy after all that
  const snap = clone(s);
  assert.equal(apply(s, me, action), true);
  assert.notDeepEqual(s, snap);
  assert.equal(s.phase, 'open');
});

test('random play keeps every invariant over hundreds of actions', () => {
  const s = fresh(2024);
  const r = seeded(999);
  let passes = 0, skips = 0, saves = 0;

  for (let step = 0; step < 600; step++) {
    const before = clone(s);
    const roll = r();
    const actor = roll < 0.5 ? s.turn : 1 - s.turn;
    let action;

    if (s.phase === 'ready') {
      action = roll < 0.12 ? { type: 'pass' }                        // illegal here
        : roll < 0.24 ? { type: 'skip' }                             // illegal here
        : roll < 0.36 ? { type: 'favourite', id: CARDS[Math.floor(r() * CARDS.length)].id, on: true } // no card open
        : { type: 'draw', category: CHOICES[Math.floor(r() * CHOICES.length)].id };
    } else {
      const pick = r();
      action = pick < 0.35 ? { type: 'skip' }
        : pick < 0.7 ? { type: 'pass' }
        : pick < 0.92 ? { type: 'favourite', id: s.card.id, on: r() < 0.65 }
        : { type: 'draw', category: ANY };                           // illegal here
    }

    const ok = apply(s, actor, action);
    const fresh_ = clone(s);

    if (!ok) {
      assert.deepEqual(s, before, 'a rejected action must not mutate the state');
    } else if (action.type === 'favourite') {
      if (action.on && !before.favourites.includes(action.id)) saves++;
    } else {
      assert.equal(actor, before.turn, 'only the drawer may draw, pass or skip');
      assert.notEqual(s, before);
    }
    if (ok && action.type === 'pass') {
      passes++;
      assert.equal(s.rounds, passes);
      assert.equal(s.turn, 1 - before.turn);
      assert.equal(s.phase, 'ready');
      assert.equal(s.card, null);
    }
    if (ok && action.type === 'skip') {
      skips++;
      assert.equal(s.skips, skips);
      assert.equal(s.turn, before.turn);
      assert.equal(s.phase, 'open');
      assert.notEqual(s.card.id, before.card.id);
    }

    // structural invariants after every single action
    assert.ok(s.turn === 0 || s.turn === 1);
    assert.ok(s.phase === 'ready' || s.phase === 'open');
    if (s.phase === 'ready') assert.equal(s.card, null);
    else {
      assert.ok(cardById.has(s.card.id), `bad open card ${s.card && s.card.id}`);
      assert.ok(!s.pile.includes(s.card.id), 'the open card must not also be in the pile');
      assert.equal(s.card.text, cardById.get(s.card.id).text);
    }
    assert.equal(new Set(s.pile).size, s.pile.length, 'no duplicates in the pile');
    for (const id of s.pile) assert.ok(cardById.has(id), `stray pile id ${id}`);
    assert.ok(s.pile.length + (s.card ? 1 : 0) <= CARDS.length);
    assert.equal(new Set(s.favourites).size, s.favourites.length, 'no duplicate favourites');
    for (const id of s.favourites) assert.ok(cardById.has(id), `stray favourite id ${id}`);
    if (ok && action.type === 'skip') assert.ok(s.pile.includes(before.card.id));
    assert.equal(s.rounds, passes);
    assert.equal(s.skips, skips);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);

    const v0 = view(s, 0), v1 = view(s, 1);
    assert.deepEqual(v0, v1, 'both players see the same table');
    assert.equal(v0.phase, s.phase);
    assert.equal(v0.turn, s.turn);
    assert.equal(v0.category, s.category);
    assert.equal(v0.rounds, s.rounds);
    assert.equal(v0.skips, s.skips);
    assert.equal(v0.remaining.any >= 1, true, 'a draw is always possible');
    for (const cat of CAT_IDS) assert.ok(v0.remaining[cat] >= 1, `no cards promised in ${cat}`);
    assert.ok(!('pile' in v0));
    assert.deepEqual(JSON.parse(JSON.stringify(v0)), v0);
    assert.deepEqual(v0.favourites.map(f => f.id), s.favourites);
    assert.deepEqual(v0.card, s.card);
    assert.deepEqual(v0.names, s.names);
    assert.deepEqual(s, fresh_, 'reading a view must not mutate the state');
  }

  assert.ok(passes > 20, `fuzz was too timid: ${passes} passes`);
  assert.ok(skips > 10, `fuzz was too timid: ${skips} skips`);
  assert.ok(saves > 5, `fuzz saved too little: ${saves}`);
});
