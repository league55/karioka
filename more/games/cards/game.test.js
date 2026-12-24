import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  newGame, apply, view, CARDS, CATEGORIES, ANY,
  UNLOCK_COSTS, START_OPEN, ROUND_PASSES, FOX_FROM_ROUND, FOX_MIN_PASSED,
} from './game.js';

const FOX = 'spicy';
const GUESS = 'knowme';
const ALL_CHAPTERS = CATEGORIES.map(c => c.id);
const PAID_CHAPTERS = ALL_CHAPTERS.filter(id => !START_OPEN.includes(id));
const ICON = Object.fromEntries(CATEGORIES.map(c => [c.id, c.icon]));
const FOX_CARDS = CARDS.filter(c => c.cat === FOX);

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

function rejected(state, who, action) {
  const before = clone(state);
  assert.equal(apply(state, who, action), false, `expected rejection: ${JSON.stringify(action)}`);
  assert.deepEqual(state, before, 'a rejected action must not mutate state');
}

function must(state, who, action) {
  assert.equal(apply(state, who, action), true, `expected success: ${JSON.stringify(action)}`);
}

// Draw a card for whoever's turn it is and return that player.
function draw(state, category = ANY) {
  const who = drawer(state);
  must(state, who, { type: 'draw', category });
  return who;
}

function pass(state) {
  const who = drawer(state);
  must(state, who, { type: 'pass' });
  return who;
}

function skip(state) {
  const who = drawer(state);
  must(state, who, { type: 'skip' });
  return who;
}

// --- test fixtures (only used to skip the grind of earning/rounding up) -----------

// Add points to one player's own pool without touching the partner's.
function bank(state, who, n) {
  state.points[who] = (state.points[who] || 0) + n;
  return state;
}

// Unlock a chapter for `who` through the real unlock action, after fixture-banking
// the cost. The gated chapter also needs round 6, so jump the passed count for it.
function grantChapter(state, who, cat) {
  bank(state, who, UNLOCK_COSTS[cat]);
  if (cat === FOX && state.rounds < FOX_MIN_PASSED) state.rounds = FOX_MIN_PASSED;
  must(state, who, { type: 'unlock', category: cat });
  return state;
}

// A legacy (previous-version) save: no points, unlocked or discard fields at all.
function legacy(seed = 77) {
  const s = fresh(seed);
  s.v = 1;
  delete s.points;
  delete s.unlocked;
  delete s.discard;
  return s;
}

// ---------------------------------------------------------------------------------

test('catalog: a complete, original deck across seven icon-only chapters', () => {
  assert.equal(CARDS.length, 160);
  assert.deepEqual(ALL_CHAPTERS, ['memories', 'dreams', 'silly', 'christmas', 'deeper', 'knowme', 'spicy']);
  for (const c of CATEGORIES) {
    assert.deepEqual(Object.keys(c).sort(), ['icon', 'id'], 'chapters expose only id + icon');
    assert.ok(typeof c.icon === 'string' && c.icon.length > 0);
    assert.ok(cardsIn(c.id).length >= 15, `${c.id} has only ${cardsIn(c.id).length} cards`);
  }
  assert.equal(ICON[FOX], '🦊', 'the gated chapter uses the fox icon');
  assert.ok(!CATEGORIES.some(c => c.icon === '🌶️'));
  const counts = Object.fromEntries(ALL_CHAPTERS.map(id => [id, cardsIn(id).length]));
  assert.deepEqual(counts, {
    memories: 21, dreams: 24, silly: 25, christmas: 19, deeper: 16, knowme: 25, spicy: 30,
  });

  const ids = new Set();
  const texts = new Set();
  for (const card of CARDS) {
    assert.ok(ALL_CHAPTERS.includes(card.cat), card.id);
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

  // Warmth guard for every card except the frank ones (guarded separately below).
  const harsh = /\b(hate|divorce|cheat|cheating|stupid|ugly|kill|sex|sexual|naked|fight|argue|fault|jealous|ruin)\b/i;
  for (const card of CARDS.filter(c => !c.explicit)) assert.ok(!harsh.test(card.text), `${card.id}: ${card.text}`);
  // The explicit flag lives only in the gated chapter.
  assert.ok(CARDS.filter(c => c.explicit).every(c => c.cat === FOX));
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
  // 25 of the original 130 cards are gone: 105 remain in the original chapters.
  assert.equal(CARDS.length, 160);
  assert.equal(CARDS.filter(c => !['knowme', 'spicy'].includes(c.cat)).length, 105);
});

test('guessing cards: first-person questions, and views mark them for the guess-first UI', () => {
  const km = cardsIn(GUESS);
  assert.ok(km.length >= 23 && km.length <= 27, `knowme has ${km.length} cards`);
  for (const card of km) {
    assert.match(card.text, /\b(my|me|i)\b/i, `${card.id}: ${card.text}`);
    assert.ok(!card.explicit, card.id);
    assert.ok(card.text.endsWith('?'), card.id);
  }

  // A guessing card is just an icon card with guess: true; no chapter name is attached.
  const s = fresh(31);
  const who = drawer(s);
  grantChapter(s, who, GUESS);
  must(s, who, { type: 'draw', category: GUESS });
  for (const viewer of [0, 1]) {
    const v = view(s, viewer);
    assert.deepEqual(Object.keys(v.card).sort(), ['guess', 'icon', 'id', 'text']);
    assert.equal(v.card.guess, true);
    assert.equal(v.card.icon, '🕵️');
    assert.equal(v.card.text, s.card.text);
    assert.ok(!('cat' in v.card) && !('label' in v.card));
  }

  // An ordinary card is not marked as a guessing card.
  const t = fresh(32);
  const tw = drawer(t);
  must(t, tw, { type: 'draw', category: 'christmas' });
  assert.equal(view(t, 0).card.guess, false);
});

test('the gated chapter is flirty and frank, consent-forward, and 10% of the deck is explicit', () => {
  const spicy = cardsIn(FOX);
  assert.ok(spicy.length >= 28 && spicy.length <= 32, `spicy has ${spicy.length} cards`);
  const explicit = CARDS.filter(c => c.explicit);
  const ratio = explicit.length / CARDS.length;
  assert.ok(Math.abs(ratio - 0.10) <= 0.01, `explicit share is ${(ratio * 100).toFixed(1)}%`);
  assert.equal(explicit.length, 16);
  assert.ok(explicit.every(c => c.cat === FOX), 'explicit cards live only in the gated chapter');
  const flirty = spicy.filter(c => !c.explicit);
  assert.ok(flirty.length >= 10, `only ${flirty.length} non-explicit spicy cards`);

  // Frank cards still respect boundaries: no third parties or exes, no degradation,
  // no pressure, no insults.
  const guard = /\b(ex|exes|ex-wife|ex-husband|ex-boyfriend|ex-girlfriend|threesome|threesomes|third|friend|friends|colleague|boss|stranger|degrad\w*|humiliat\w*|force\w*|rape\w*|slave|worthless|stupid|hate|must|owe|have to)\b/i;
  for (const card of explicit) assert.ok(!guard.test(card.text), `${card.id} breaks the boundaries guard`);
  for (const card of explicit) {
    assert.ok(card.text.endsWith('?'), card.id);
    assert.ok(card.text.length >= 24 && card.text.length <= 120, `${card.id} length`);
  }

  // Skip always works on those cards: open the chapter for the drawer at round 6,
  // draw, and skip repeatedly without leaving the chapter or changing turn.
  const s = fresh(555);
  const who = drawer(s);
  grantChapter(s, who, FOX);
  must(s, who, { type: 'draw', category: FOX });
  assert.equal(s.card.cat, FOX);
  let previous = s.card.id;
  for (let i = 1; i <= 6; i++) {
    must(s, who, { type: 'skip' });
    assert.equal(s.turn, who);
    assert.equal(s.phase, 'open');
    assert.equal(s.category, FOX);
    assert.equal(s.card.cat, FOX);
    assert.notEqual(s.card.id, previous);
    assert.equal(s.skips, i);
    assert.equal(s.points[who], 0);
    previous = s.card.id;
  }
});

test('newGame builds a plain JSON table with separate, empty pools for both players', () => {
  const s = newGame([' Ana ', 'Ben'], () => 0);
  assert.deepEqual(s.names, ['Ana', 'Ben']);
  assert.equal(s.v, 2);
  assert.equal(s.turn, 0);
  assert.equal(s.phase, 'ready');
  assert.equal(s.card, null);
  assert.equal(s.category, ANY);
  assert.deepEqual(s.favourites, []);
  assert.equal(s.rounds, 0);
  assert.equal(s.skips, 0);
  assert.deepEqual(s.points, [0, 0]);
  assert.deepEqual(s.unlocked, [[], []]);
  assert.deepEqual(s.discard, []);
  assert.equal(s.pile.length, CARDS.length);
  assert.equal(new Set(s.pile).size, CARDS.length);
  for (const id of s.pile) assert.ok(cardById.has(id));
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);

  assert.equal(newGame(['Ana', 'Ben'], () => 0.999).turn, 1);

  // sensible fallback names
  const fallback = newGame([], seeded(3));
  assert.ok(fallback.names.every(n => typeof n === 'string' && n.length > 0));

  // separate games never share arrays (pools are per-game and per-player)
  const a = fresh(1), b = fresh(1);
  a.pile.push('scratch');
  a.favourites.push('x');
  a.points[0] = 5;
  a.unlocked[0].push('memories');
  a.discard.push({ id: 'x', by: 0, skipped: true });
  assert.equal(b.pile.length, CARDS.length);
  assert.deepEqual(b.favourites, []);
  assert.deepEqual(b.points, [0, 0]);
  assert.deepEqual(b.unlocked, [[], []]);
  assert.deepEqual(b.discard, []);
  assert.notEqual(a.points, b.points);

  // newGame does not mutate its argument
  const names = ['Zoe', 'Sam'];
  newGame(names, seeded(5));
  assert.deepEqual(names, ['Zoe', 'Sam']);

  // A fresh game resets both pools and both unlock lists (the shell calls newGame to restart).
  const played = fresh(6);
  bank(played, 0, 10);
  bank(played, 1, 10);
  must(played, 0, { type: 'unlock', category: 'memories' });
  must(played, 1, { type: 'unlock', category: 'silly' });
  const again = newGame(played.names, seeded(7));
  assert.deepEqual(again.points, [0, 0]);
  assert.deepEqual(again.unlocked, [[], []]);
  assert.deepEqual(again.discard, []);
  assert.equal(again.rounds, 0);
});

test('rnd decides who starts and the same seed deals the same pile', () => {
  assert.equal(newGame(['Ana', 'Ben'], () => 0).turn, 0);
  assert.equal(newGame(['Ana', 'Ben'], () => 0.999).turn, 1);
  assert.deepEqual(newGame(['Ana', 'Ben'], () => 0.999).pile, CARDS.map(c => c.id));
  assert.deepEqual(newGame(['Ana', 'Ben'], seeded(42)).pile, newGame(['Ana', 'Ben'], seeded(42)).pile);
  assert.notDeepEqual(newGame(['Ana', 'Ben'], seeded(42)).pile, newGame(['Ana', 'Ben'], seeded(43)).pile);
  assert.doesNotThrow(() => newGame(['Ana', 'Ben'], null));
});

test('drawing: only the drawer, only chapters open for them, and one card at a time', () => {
  const s = fresh(21);
  const me = drawer(s), them = partner(s);
  rejected(s, them, { type: 'draw', category: 'christmas' });
  // At the start only Surprise me and the base chapter are open to anyone.
  for (const cat of PAID_CHAPTERS) rejected(s, me, { type: 'draw', category: cat });
  rejected(s, me, { type: 'draw', category: 'Memories' });
  rejected(s, me, { type: 'draw', category: 'santa' });
  rejected(s, me, { type: 'draw' });
  rejected(s, me, { type: 'draw', category: null });
  rejected(s, me, { type: 'draw', category: '' });
  rejected(s, me, { type: 'pass' });
  rejected(s, me, { type: 'skip' });
  rejected(s, me, { type: 'teleport' });
  rejected(s, -1, { type: 'draw', category: ANY });
  rejected(s, 2, { type: 'draw', category: ANY });
  rejected(s, '0', { type: 'draw', category: ANY });
  rejected(s, null, { type: 'draw', category: ANY });

  // The base-open chapter draws fine.
  must(s, me, { type: 'draw', category: 'christmas' });
  assert.equal(s.phase, 'open');
  assert.equal(s.category, 'christmas');
  assert.equal(s.card.cat, 'christmas');
  assert.equal(cardById.get(s.card.id).text, s.card.text);
  assert.ok(!s.pile.includes(s.card.id));
  assert.equal(s.pile.length, CARDS.length - 1);

  // The open card is a copy, not a live reference to the catalog.
  s.card.text = 'mutated';
  assert.notEqual(cardById.get(s.card.id).text, 'mutated');

  // No second draw while a card is open.
  rejected(s, me, { type: 'draw', category: 'christmas' });
  rejected(s, me, { type: 'draw', category: 'silly' });
});

test('passing earns one point for the passer only, and skipping earns nothing', () => {
  const s = fresh(9);
  const first = drawer(s), second = partner(s);

  draw(s, 'christmas');
  skip(s);
  assert.equal(s.skips, 1);
  assert.deepEqual(s.points, [0, 0], 'skipping must not earn a point');
  assert.equal(s.rounds, 0, 'skipping must not advance the round');
  assert.equal(s.turn, first);
  assert.equal(view(s, first).round, 1);
  assert.equal(s.discard.length, 1);
  assert.deepEqual(s.discard[0], { id: s.discard[0].id, by: first, skipped: true });

  must(s, first, { type: 'pass' });
  assert.equal(s.phase, 'ready');
  assert.equal(s.card, null);
  assert.equal(s.turn, second);
  assert.equal(s.rounds, 1);
  assert.equal(s.points[first], 1);
  assert.equal(s.points[second], 0);
  assert.equal(view(s, 0).round, 1, 'only one pass: still round 1');
  assert.equal(view(s, 1).round, 1);

  // Passing again by the second player completes round 1 and gives only them the point.
  draw(s, 'christmas');
  must(s, second, { type: 'pass' });
  assert.equal(s.rounds, 2);
  assert.deepEqual(s.points, [1, 1]);
  assert.equal(view(s, 0).round, 2);
  assert.equal(view(s, 1).round, 2);
  assert.equal(view(s, first).points, 1);
  assert.equal(view(s, first).partnerPoints, 1);

  // Discard log: chronological in state, newest first in both views.
  assert.equal(s.discard.length, 3);
  assert.deepEqual(s.discard.map(r => r.skipped), [true, false, false]);
  assert.deepEqual(s.discard.map(r => r.by), [first, first, second]);
  for (const who of [0, 1]) {
    const v = view(s, who);
    assert.equal(v.discard.length, 3);
    assert.deepEqual(v.discard.map(r => r.id), [...s.discard].reverse().map(r => r.id));
    assert.deepEqual(v.discard.map(r => r.skipped), [false, false, true]);
  }
});

test('unlocking uses only your own points, and opens the chapter only for your draws', () => {
  const s = fresh(33);
  const d = drawer(s), other = partner(s);
  bank(s, d, 10);
  bank(s, other, 10);

  // The player who is not the drawer buys a chapter. Only their own pool is spent.
  must(s, other, { type: 'unlock', category: 'memories' });
  assert.equal(s.points[other], 7);
  assert.equal(s.points[d], 10);
  assert.deepEqual(s.unlocked[other], ['memories']);
  assert.deepEqual(s.unlocked[d], []);

  // The drawer cannot pick the chapter the other player unlocked.
  rejected(s, d, { type: 'draw', category: 'memories' });
  const vd = view(s, d), vo = view(s, other);
  const choice = (v, id) => v.choices.find(c => c.id === id);
  assert.equal(choice(vd, 'memories').open, false);
  assert.equal(choice(vd, 'memories').canUnlock, true);
  assert.equal(choice(vo, 'memories').open, true);
  assert.equal(choice(vo, 'memories').canUnlock, false);
  assert.equal(vd.points, 10);
  assert.equal(vd.partnerPoints, 7);
  assert.equal(vo.points, 7);
  assert.equal(vo.partnerPoints, 10);

  // The drawer buys the same chapter for themself, using only their own points.
  must(s, d, { type: 'unlock', category: 'memories' });
  assert.equal(s.points[d], 7);
  assert.equal(s.points[other], 7);
  assert.deepEqual(s.unlocked[d], ['memories']);
  assert.deepEqual(s.unlocked[other], ['memories']);
  must(s, d, { type: 'draw', category: 'memories' });
  assert.equal(s.card.cat, 'memories');

  // A chapter unlocked by one player is still locked for the other until they buy it too.
  const t = fresh(34);
  const dt = drawer(t), ot = partner(t);
  bank(t, ot, 20);
  must(t, ot, { type: 'unlock', category: 'deeper' });
  must(t, ot, { type: 'unlock', category: 'silly' });
  assert.equal(t.points[ot], 12);
  assert.equal(t.points[dt], 0);
  // Drive two passes so each player has had a turn and dt is the drawer again.
  draw(t, 'christmas');
  must(t, dt, { type: 'pass' });
  assert.equal(drawer(t), ot);
  draw(t, 'christmas');
  must(t, ot, { type: 'pass' });
  assert.equal(drawer(t), dt);
  rejected(t, dt, { type: 'draw', category: 'deeper' });
  rejected(t, dt, { type: 'draw', category: 'silly' });
  assert.equal(choice(view(t, dt), 'deeper').open, false);
  assert.equal(choice(view(t, ot), 'deeper').open, true);
  // dt can still draw the base chapter and Surprise me.
  must(t, dt, { type: 'draw', category: 'christmas' });
  assert.equal(t.card.cat, 'christmas');
});

test('one player can never spend or use the other player\'s points or unlocks', () => {
  const s = fresh(35);
  const d = drawer(s), other = partner(s);
  bank(s, d, 5); // only the drawer has points; the partner has none

  rejected(s, other, { type: 'unlock', category: 'memories' });
  assert.equal(s.points[d], 5);
  assert.equal(s.points[other], 0);
  assert.deepEqual(s.unlocked, [[], []]);

  // The drawer spends their own points.
  must(s, d, { type: 'unlock', category: 'memories' });
  assert.equal(s.points[d], 2);
  assert.equal(s.points[other], 0);
  assert.deepEqual(s.unlocked[d], ['memories']);
  assert.deepEqual(s.unlocked[other], []);
  assert.equal(view(s, other).choices.find(c => c.id === 'memories').open, false);
  assert.equal(view(s, other).choices.find(c => c.id === 'memories').canUnlock, false); // partner has 0 own points
  assert.equal(view(s, other).points, 0);
  assert.equal(view(s, other).partnerPoints, 2);

  // The partner still cannot buy anything with the drawer's remaining 2 points.
  rejected(s, other, { type: 'unlock', category: 'memories' });
  rejected(s, other, { type: 'unlock', category: 'dreams' });
  assert.equal(s.points[d], 2);
  assert.equal(s.points[other], 0);
  assert.deepEqual(s.unlocked[d], ['memories']);
  assert.deepEqual(s.unlocked[other], []);

  // And a rich partner cannot fund the drawer's purchase either.
  const t = fresh(36);
  const td = drawer(t), to = partner(t);
  bank(t, to, 50);
  rejected(t, td, { type: 'unlock', category: 'memories' });
  assert.equal(t.points[td], 0);
  assert.equal(t.points[to], 50);
  assert.deepEqual(t.unlocked, [[], []]);
  // The rich partner can only spend on their own behalf.
  must(t, to, { type: 'unlock', category: 'memories' });
  assert.equal(t.points[to], 47);
  assert.equal(t.points[td], 0);
  assert.deepEqual(t.unlocked[to], ['memories']);
  assert.deepEqual(t.unlocked[td], []);
  // td cannot draw the chapter to unlocked.
  rejected(t, td, { type: 'draw', category: 'memories' });
});

test('unlock prices, the round gate, invalid unlocks and the new-game reset', () => {
  assert.deepEqual({ ...UNLOCK_COSTS }, { memories: 3, dreams: 3, silly: 3, deeper: 5, knowme: 5, spicy: 5 });
  assert.deepEqual([...START_OPEN], ['christmas']);
  assert.equal(ROUND_PASSES, 2);
  assert.equal(FOX_FROM_ROUND, 6);
  assert.equal(FOX_MIN_PASSED, 10);

  // At the start only the base chapter is open, and nobody can unlock with 0 points.
  for (const seed of [3, 4, 5]) {
    const s = fresh(seed);
    for (const who of [0, 1]) {
      const v = view(s, who);
      assert.deepEqual(v.choices.filter(c => c.chapter && c.open).map(c => c.id), ['christmas']);
      assert.equal(v.points, 0);
      assert.equal(v.partnerPoints, 0);
      assert.equal(v.round, 1);
      for (const cat of PAID_CHAPTERS) rejected(s, who, { type: 'unlock', category: cat });
    }
  }

  for (const who of [0, 1]) {
    const s = fresh(41);
    const other = 1 - who;
    bank(s, who, 100);
    bank(s, other, 7);

    for (const cat of ['memories', 'dreams', 'silly', 'deeper', 'knowme']) {
      const cost = UNLOCK_COSTS[cat];
      const before = clone(s.points);
      must(s, who, { type: 'unlock', category: cat });
      assert.equal(s.points[who], before[who] - cost);
      assert.equal(s.points[other], before[other], 'the other pool is untouched');
      assert.ok(s.unlocked[who].includes(cat));
      assert.ok(!s.unlocked[other].includes(cat), 'the unlock is not shared');
      assert.equal(view(s, who).choices.find(c => c.id === cat).open, true);
      assert.equal(view(s, other).choices.find(c => c.id === cat).open, false);
      rejected(s, who, { type: 'unlock', category: cat }); // already open for them
    }

    // The gated chapter is closed during rounds 1-5 even with plenty of points.
    for (const viewer of [who, other]) {
      const foxChoice = view(s, viewer).choices.find(c => c.id === FOX);
      assert.equal(foxChoice.icon, '🦊');
      assert.equal(foxChoice.roundLocked, true);
      assert.equal(foxChoice.open, false);
      assert.equal(foxChoice.canUnlock, false);
      assert.equal(foxChoice.cost, 5);
      assert.equal(foxChoice.roundGate, FOX_FROM_ROUND);
    }
    rejected(s, who, { type: 'unlock', category: FOX });
    rejected(s, other, { type: 'unlock', category: FOX });
    assert.ok(!s.unlocked[0].includes(FOX) && !s.unlocked[1].includes(FOX));

    // From round 6 (10 passed cards) the gated chapter can be bought for one player.
    s.rounds = FOX_MIN_PASSED;
    const v6 = view(s, who);
    assert.equal(v6.round, 6);
    assert.equal(v6.choices.find(c => c.id === FOX).roundLocked, false);
    assert.equal(v6.choices.find(c => c.id === FOX).canUnlock, true);
    const beforeFox = clone(s.points);
    must(s, who, { type: 'unlock', category: FOX });
    assert.equal(s.points[who], beforeFox[who] - 5);
    assert.equal(s.points[other], beforeFox[other]);
    assert.ok(s.unlocked[who].includes(FOX));
    assert.ok(!s.unlocked[other].includes(FOX));
    assert.equal(view(s, who).choices.find(c => c.id === FOX).open, true);
    assert.equal(view(s, other).choices.find(c => c.id === FOX).open, false);
    // The other player still has points and can buy it for themself too.
    assert.equal(view(s, other).choices.find(c => c.id === FOX).canUnlock, true);
    rejected(s, other, { type: 'draw', category: FOX }); // not their turn, and locked for them

    // `who` can draw the gated chapter once it is their turn and they own the unlock.
    s.turn = who;
    must(s, who, { type: 'draw', category: FOX });
    assert.equal(s.card.cat, FOX);
  }

  // Too few own points fails even when the partner is rich.
  {
    const s = fresh(42);
    const d = drawer(s), o = partner(s);
    bank(s, d, 2);
    bank(s, o, 50);
    rejected(s, d, { type: 'unlock', category: 'memories' });
    assert.equal(s.points[d], 2);
    assert.equal(s.points[o], 50);
    must(s, o, { type: 'unlock', category: 'deeper' });
    assert.equal(s.points[o], 45);
    assert.equal(s.points[d], 2);
    assert.deepEqual(s.unlocked[o], ['deeper']);
    assert.deepEqual(s.unlocked[d], []);
  }

  // Malformed unlocks change nothing.
  {
    const s = fresh(43);
    bank(s, 0, 50);
    bank(s, 1, 50);
    const before = clone(s);
    for (const cat of [undefined, null, '', ANY, 'christmas', 'santa', 'Memories', 7, {}]) {
      rejected(s, 0, { type: 'unlock', category: cat });
    }
    assert.deepEqual(s, before);
  }
});

test('Surprise me draws from all chapters subject to the round rule; locked chapters need your own unlock', () => {
  // With every paid chapter still locked for both players, Surprise me deals from them.
  const s = fresh(52);
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    draw(s, ANY);
    seen.add(s.card.cat);
    pass(s);
  }
  for (const cat of ['memories', 'dreams', 'silly', 'deeper', 'knowme']) {
    assert.ok(seen.has(cat), `Surprise me never reached locked chapter ${cat}`);
  }
  assert.deepEqual(s.unlocked, [[], []]);

  // Direct draws only work for chapters open to the drawer.
  const t = fresh(53);
  const d = drawer(t), o = partner(t);
  grantChapter(t, o, 'dreams'); // bought by the other player only
  rejected(t, d, { type: 'draw', category: 'dreams' });
  rejected(t, d, { type: 'draw', category: 'memories' });
  must(t, d, { type: 'draw', category: ANY }); // Surprise me is still fine

  // Once the drawer buys it for themself, it can be picked directly.
  const u = fresh(54);
  const du = drawer(u);
  grantChapter(u, du, 'dreams');
  assert.equal(view(u, du).choices.find(c => c.id === 'dreams').open, true);
  assert.equal(view(u, partner(u)).choices.find(c => c.id === 'dreams').open, false);
  must(u, du, { type: 'draw', category: 'dreams' });
  assert.equal(u.card.cat, 'dreams');
  assert.equal(u.category, 'dreams');
});

test('the fox chapter never appears before round 6 (first 10 passed cards) — across many seeds', () => {
  const seeds = Array.from({ length: 32 }, (_, i) => 1000 + i * 37);
  let totalSkips = 0;

  for (const seed of seeds) {
    const s = fresh(seed);
    const r = seeded(seed + 5);

    // Rounds 1-5: draw and pass ten cards, mixing in skips (which count for nothing).
    for (let passed = 0; passed < FOX_MIN_PASSED; passed++) {
      const expectedRound = Math.floor(passed / ROUND_PASSES) + 1;
      assert.equal(s.rounds, passed);
      assert.equal(view(s, 0).round, expectedRound, `seed ${seed}: round at ${passed} passes`);
      assert.equal(view(s, 1).round, expectedRound);

      // The gated chapter cannot be bought in rounds 1-5, even with enough own points.
      for (const who of [0, 1]) {
        if (s.points[who] >= UNLOCK_COSTS[FOX]) {
          rejected(s, who, { type: 'unlock', category: FOX });
        }
        const foxChoice = view(s, who).choices.find(c => c.id === FOX);
        assert.equal(foxChoice.open, false);
        assert.equal(foxChoice.roundLocked, true);
        assert.equal(foxChoice.canUnlock, false);
        assert.equal(foxChoice.icon, '🦊');
      }
      assert.ok(!s.unlocked[0].includes(FOX) && !s.unlocked[1].includes(FOX));

      // Nor can the drawer pick it directly.
      rejected(s, s.turn, { type: 'draw', category: FOX });

      // Surprise me must never deal a fox card yet.
      draw(s, ANY);
      assert.notEqual(s.card.cat, FOX, `seed ${seed}: fox dealt before round 6 at ${passed} passes`);
      const skipTimes = r() < 0.5 ? 1 : 2;
      for (let k = 0; k < skipTimes; k++) {
        const beforePoints = clone(s.points);
        const beforeRound = s.rounds;
        skip(s);
        totalSkips++;
        assert.notEqual(s.card.cat, FOX, `seed ${seed}: fox dealt on a skip before round 6`);
        assert.deepEqual(s.points, beforePoints, 'a skip must not earn points');
        assert.equal(s.rounds, beforeRound, 'a skip must not count as a pass');
        assert.equal(view(s, 0).round, expectedRound);
        assert.equal(view(s, 1).round, expectedRound);
      }

      // Passing: only the drawer earns 1 point; the round counter follows passed cards.
      const beforePoints = clone(s.points);
      const passer = drawer(s);
      must(s, passer, { type: 'pass' });
      assert.equal(s.points[passer], beforePoints[passer] + 1);
      assert.equal(s.points[1 - passer], beforePoints[1 - passer]);
      assert.equal(s.rounds, passed + 1);
      const afterRound = Math.floor((passed + 1) / ROUND_PASSES) + 1;
      assert.equal(view(s, 0).round, afterRound);
      assert.equal(view(s, 1).round, afterRound);
    }

    // First 5 rounds done, 10 passed cards: round 6 begins.
    assert.equal(s.rounds, 10);
    assert.equal(view(s, 0).round, 6);
    assert.equal(view(s, 1).round, 6);
    assert.deepEqual(s.unlocked, [[], []]);
    assert.equal(view(s, s.turn).choices.find(c => c.id === FOX).roundLocked, false);
    assert.equal(view(s, s.turn).choices.find(c => c.id === FOX).open, false);

    // From round 6 Surprise me can deal fox cards even while the chapter is locked.
    let foxSeen = null;
    for (let i = 0; i < 60 && !foxSeen; i++) {
      draw(s, ANY);
      if (s.card.cat === FOX) foxSeen = s.card.id;
      pass(s);
    }
    assert.ok(foxSeen, `seed ${seed}: Surprise me never showed a fox card after round 6`);

    // The player whose turn it is can now buy the gated chapter with their own points.
    const buyer = s.turn;
    assert.ok(s.points[buyer] >= UNLOCK_COSTS[FOX], `seed ${seed}: buyer has only ${s.points[buyer]} points`);
    const beforeBuy = clone(s);
    must(s, buyer, { type: 'unlock', category: FOX });
    assert.equal(s.points[buyer], beforeBuy.points[buyer] - 5);
    assert.equal(s.points[1 - buyer], beforeBuy.points[1 - buyer]);
    assert.ok(s.unlocked[buyer].includes(FOX));
    assert.ok(!s.unlocked[1 - buyer].includes(FOX));
    assert.equal(view(s, buyer).choices.find(c => c.id === FOX).open, true);
    assert.equal(view(s, 1 - buyer).choices.find(c => c.id === FOX).open, false);

    // ...and draw it directly on their turn.
    assert.equal(s.turn, buyer);
    must(s, buyer, { type: 'draw', category: FOX });
    assert.equal(s.card.cat, FOX);
  }
  assert.ok(totalSkips > 200, `expected plenty of skips across seeds, got ${totalSkips}`);
});

test('the fox stays out before round 6 even in a crafted state that lists it as unlocked', () => {
  const foxId = FOX_CARDS[0].id;
  const nonFox = CARDS.filter(c => c.cat !== FOX).map(c => c.id);

  const s = fresh(801);
  s.rounds = 9; // round 5, nine passed cards
  s.unlocked[0] = [FOX]; // not reachable through apply, but must not defeat the round gate
  s.turn = 0;
  s.phase = 'ready';
  s.card = null;
  s.category = ANY;
  s.pile = [nonFox[0], foxId, ...nonFox.slice(1)];
  assert.equal(view(s, 0).choices.find(c => c.id === FOX).roundLocked, true);

  rejected(s, 0, { type: 'draw', category: FOX });
  must(s, 0, { type: 'draw', category: ANY });
  assert.notEqual(s.card.id, foxId, 'slipped a fox card into a draw before round 6');
  for (let i = 0; i < 12; i++) {
    must(s, 0, { type: 'skip' });
    assert.notEqual(s.card.cat, FOX);
  }
  assert.equal(s.rounds, 9);
  assert.equal(view(s, 0).round, 5);

  // At 10 passed cards (round 6) the same crafted open chapter can be drawn directly.
  const t = fresh(802);
  t.rounds = 10;
  t.unlocked[0] = [FOX];
  t.turn = 0;
  t.phase = 'ready';
  t.card = null;
  t.pile = [foxId, ...nonFox];
  assert.equal(view(t, 0).round, 6);
  must(t, 0, { type: 'draw', category: FOX });
  assert.equal(t.card.id, foxId);
});

test('discard pile: newest first with icon, drawer and skipped flag; favourites can be saved from it', () => {
  const s = fresh(61);
  const p0 = drawer(s), p1 = partner(s);

  must(s, p0, { type: 'draw', category: 'christmas' });
  const a = s.card.id;
  must(s, p0, { type: 'skip' });
  const b = s.card.id;
  assert.notEqual(a, b);
  must(s, p0, { type: 'pass' });

  must(s, p1, { type: 'draw', category: 'christmas' });
  const c = s.card.id;
  must(s, p1, { type: 'pass' });

  const d = draw(s, ANY);

  // p0 skipped one card and passed one card; p1 passed one. State order is chronological.
  assert.deepEqual(s.discard, [
    { id: a, by: p0, skipped: true },
    { id: b, by: p0, skipped: false },
    { id: c, by: p1, skipped: false },
  ]);
  assert.equal(s.rounds, 2);
  assert.equal(s.skips, 1);
  assert.deepEqual(s.points, [1, 1]);
  assert.equal(d, p0);

  for (const who of [0, 1]) {
    const v = view(s, who);
    assert.deepEqual(v.discard.map(x => x.id), [c, b, a], 'newest first');
    assert.deepEqual(v.discard.map(x => x.by), [p1, p0, p0]);
    assert.deepEqual(v.discard.map(x => x.skipped), [false, false, true]);
    assert.equal(v.discard.length, 3);
    for (const item of v.discard) {
      assert.deepEqual(Object.keys(item).sort(), ['by', 'icon', 'id', 'skipped', 'text']);
      assert.equal(item.icon, ICON[cardById.get(item.id).cat]);
      assert.equal(item.text, cardById.get(item.id).text);
      assert.ok(!('cat' in item) && !('label' in item));
    }
    // the card still on the table has not joined the discard pile yet
    assert.ok(!v.discard.some(x => x.id === s.card.id));
  }

  // Saving a favourite from the discard pile works for either player.
  must(s, p1, { type: 'favourite', id: c, on: true });
  assert.ok(s.favourites.includes(c));
  for (const who of [0, 1]) {
    const f = view(s, who).favourites.find(x => x.id === c);
    assert.deepEqual(Object.keys(f).sort(), ['icon', 'id', 'text']);
    assert.equal(f.icon, '🎄');
    assert.equal(f.text, cardById.get(c).text);
  }
  // Also from a skipped card, by the other player.
  must(s, p0, { type: 'favourite', id: a, on: true });
  assert.ok(s.favourites.includes(a));

  // Validations: unknown ids and cards that are neither open nor discarded are refused.
  rejected(s, p0, { type: 'favourite', id: 'not-a-card', on: true });
  rejected(s, p0, { type: 'favourite', id: '__proto__', on: true });
  const notAround = CARDS.find(x => x.id !== s.card.id && !s.discard.some(r => r.id === x.id) && !s.favourites.includes(x.id)).id;
  rejected(s, p0, { type: 'favourite', id: notAround, on: true });
  rejected(s, p0, { type: 'favourite', id: c, on: 'yes' });
  rejected(s, p0, { type: 'favourite', id: c, on: 1 });
  rejected(s, p0, { type: 'favourite', id: c });

  // Unsaving and re-saving from the discard pile is allowed and idempotent.
  must(s, p0, { type: 'favourite', id: c, on: false });
  assert.ok(!s.favourites.includes(c));
  must(s, p0, { type: 'favourite', id: c, on: true });
  must(s, p1, { type: 'favourite', id: c, on: true });
  assert.equal(s.favourites.filter(id => id === c).length, 1);

  // Saving the card currently on the table still works too.
  must(s, p1, { type: 'favourite', id: s.card.id, on: true });
  assert.ok(s.favourites.includes(s.card.id));
});

test('favourites: either player can save the open card, and views expose only ids/icons/text', () => {
  const s = fresh(5);
  const me = drawer(s), them = partner(s);
  assert.deepEqual(view(s, 0).favourites, []);
  rejected(s, me, { type: 'favourite', id: CARDS[0].id, on: true }); // no card open yet

  draw(s, 'christmas');
  const card = s.card;

  rejected(s, me, { type: 'favourite', id: 'not-a-card', on: true });
  rejected(s, me, { type: 'favourite', id: '__proto__', on: true });
  rejected(s, me, { type: 'favourite', id: 'constructor', on: true });
  rejected(s, me, { type: 'favourite', id: card.id, on: null });
  rejected(s, 5, { type: 'favourite', id: card.id, on: true });
  const otherCard = CARDS.find(c => c.id !== card.id && c.cat === card.cat);
  rejected(s, them, { type: 'favourite', id: otherCard.id, on: true }); // not open, not discarded

  assert.equal(apply(s, them, { type: 'favourite', id: card.id, on: true }), true);
  assert.equal(apply(s, me, { type: 'favourite', id: card.id, on: true }), true);
  assert.deepEqual(s.favourites, [card.id]);
  for (const who of [0, 1]) {
    assert.deepEqual(view(s, who).favourites, [{ id: card.id, icon: '🎄', text: card.text }]);
  }

  // Removing a card that is not saved is a harmless no-op.
  assert.equal(apply(s, them, { type: 'favourite', id: otherCard.id, on: false }), true);
  assert.deepEqual(s.favourites, [card.id]);

  // Pass, save a second card, then remove from either side.
  must(s, me, { type: 'pass' });
  draw(s, ANY);
  const second = s.card;
  must(s, me, { type: 'favourite', id: second.id, on: true });
  assert.deepEqual(s.favourites, [card.id, second.id]);
  must(s, them, { type: 'pass' });
  must(s, me, { type: 'favourite', id: card.id, on: false });
  must(s, me, { type: 'favourite', id: card.id, on: false });
  assert.deepEqual(s.favourites, [second.id]);
  must(s, them, { type: 'favourite', id: second.id, on: false });
  assert.deepEqual(s.favourites, []);
  assert.deepEqual(view(s, 0).favourites, []);

  // Views hand back copies, never the host's own arrays.
  draw(s, ANY);
  const id = s.card.id;
  must(s, me, { type: 'favourite', id, on: true });
  const v = view(s, 1);
  v.favourites[0].text = 'changed';
  assert.equal(view(s, 1).favourites[0].text, cardById.get(id).text);
});

test('views: JSON-safe, per-player points & locks, icon-only chapters, and no pile order', () => {
  const s = fresh(101);
  const v0 = view(s, 0), v1 = view(s, 1);
  for (const v of [v0, v1]) {
    assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
    assert.equal(v.v, 2);
    assert.equal(v.round, 1);
    assert.equal(v.passed, 0);
    assert.equal(v.points, 0);
    assert.equal(v.partnerPoints, 0);
    assert.equal(v.card, null);
    assert.equal(v.phase, 'ready');
    assert.equal(v.category, ANY);
    assert.deepEqual(v.names, ['Ana', 'Ben']);
    assert.deepEqual(v.favourites, []);
    assert.deepEqual(v.discard, []);
    assert.ok(!('pile' in v));
    const text = JSON.stringify(v);
    assert.ok(!text.includes('pile'));
    for (const card of CARDS) assert.ok(!text.includes(card.id), `fresh view leaked ${card.id}`);
    assert.ok(!text.includes('tagline'));
    assert.equal(v.remaining.any, 130, 'the gated chapter is not counted while it is withheld');
    assert.equal(v.remaining[FOX], 0);
    assert.equal(v.remaining.christmas, 19);
    assert.equal(CATEGORIES.reduce((n, c) => n + v.remaining[c.id], 0), 130);
  }
  assert.deepEqual(v0, v1, 'before any unlocking both players see the same fresh table');

  // Choices: only "Surprise me" carries a label; chapters are icon + state only.
  const base = view(fresh(102), 0).choices;
  assert.deepEqual(base[0], { id: ANY, icon: '✨', label: 'Surprise me', chapter: false });
  assert.equal(base.length, 1 + CATEGORIES.length);
  assert.deepEqual(base.slice(1).map(c => c.id), ALL_CHAPTERS);
  for (const ch of base.slice(1)) {
    assert.deepEqual(Object.keys(ch).sort(), ['base', 'canUnlock', 'chapter', 'cost', 'icon', 'id', 'open', 'roundGate', 'roundLocked']);
    assert.ok(!('label' in ch) && !('tagline' in ch));
    assert.equal(ch.icon, ICON[ch.id]);
    assert.equal(ch.base, ch.id === 'christmas');
    assert.equal(ch.open, ch.id === 'christmas');
    assert.equal(ch.cost, ch.id === 'christmas' ? 0 : UNLOCK_COSTS[ch.id]);
    assert.equal(ch.roundGate, ch.id === FOX ? FOX_FROM_ROUND : 0);
    assert.equal(ch.roundLocked, ch.id === FOX);
    assert.equal(ch.canUnlock, false);
  }
  const metaText = JSON.stringify(base);
  for (const name of ['Memories', 'Dreams', 'Silly', 'Christmas', 'Deeper', 'How well do you know me?', 'Spicy', 'chilli', '🌶️', 'tagline']) {
    assert.ok(!metaText.includes(name), `chooser metadata leaks ${name}`);
  }

  // Per-player views once one player has unlocked and drawn: shared table, own numbers.
  const t = fresh(102);
  const d = drawer(t), o = partner(t);
  bank(t, d, 5);
  must(t, d, { type: 'unlock', category: 'memories' });
  must(t, d, { type: 'draw', category: 'memories' });
  const vd = view(t, d), vo = view(t, o);
  assert.equal(vd.points, 2);
  assert.equal(vd.partnerPoints, 0);
  assert.equal(vo.points, 0);
  assert.equal(vo.partnerPoints, 2);
  assert.equal(vd.choices.find(c => c.id === 'memories').open, true);
  assert.equal(vd.choices.find(c => c.id === 'memories').canUnlock, false);
  assert.equal(vo.choices.find(c => c.id === 'memories').open, false);
  assert.equal(vo.choices.find(c => c.id === 'memories').canUnlock, false);
  assert.equal(vd.category, 'memories');
  assert.equal(vo.category, ANY, 'a remembered filter only counts if it is open for that viewer');
  // shared table fields are identical
  assert.deepEqual(vd.card, vo.card);
  assert.deepEqual(vd.favourites, vo.favourites);
  assert.deepEqual(vd.discard, vo.discard);
  assert.deepEqual(vd.names, vo.names);
  assert.equal(vd.round, vo.round);
  assert.equal(vd.passed, vo.passed);
  assert.equal(vd.phase, vo.phase);
  assert.equal(vd.turn, vo.turn);
  // card shape
  assert.deepEqual(Object.keys(vd.card).sort(), ['guess', 'icon', 'id', 'text']);
  assert.equal(vd.card.icon, '🕰️');
  assert.equal(vd.card.guess, false);
  assert.equal(vd.card.text, cardById.get(t.card.id).text);
  assert.ok(!('cat' in vd.card) && !('label' in vd.card));
  assert.equal(vd.remaining.memories, cardsIn('memories').length - 1);

  // mutating views never touches the state or the shared constants
  const snapshot = clone(t);
  vd.card.text = 'changed';
  vd.remaining.any = 0;
  vd.favourites.push({});
  vd.discard.push({});
  vd.choices[0].label = 'hacked';
  assert.deepEqual(t, snapshot);
  assert.equal(base[0].label, 'Surprise me');

  assert.equal(view(t, -1), null);
  assert.equal(view(t, 2), null);
  assert.equal(view(t, '0'), null);
  assert.equal(view(null, 0), null);
});

test('old saves from the previous version load and play without breaking', () => {
  // (a) viewing a legacy save: pools and history default to empty; only the base chapter is open.
  const s = legacy(77);
  s.rounds = 4; // 4 passed cards = round 3
  s.skips = 1;
  s.category = 'memories'; // chosen directly in the old version; it is locked now
  s.favourites = [CARDS.find(c => c.cat === 'christmas').id];
  const before = clone(s);
  for (const who of [0, 1]) {
    const v = view(s, who);
    assert.equal(v.v, 1);
    assert.equal(v.round, 3);
    assert.equal(v.passed, 4);
    assert.equal(v.points, 0);
    assert.equal(v.partnerPoints, 0);
    assert.equal(v.category, ANY, 'a remembered locked chapter falls back to Surprise me');
    assert.deepEqual(v.discard, []);
    assert.equal(v.favourites.length, 1);
    assert.equal(v.favourites[0].icon, '🎄');
    assert.deepEqual(v.choices.filter(c => c.chapter && c.open).map(c => c.id), ['christmas']);
    const fox = v.choices.find(c => c.id === FOX);
    assert.equal(fox.icon, '🦊');
    assert.equal(fox.roundLocked, true);
    assert.equal(fox.open, false);
    assert.equal(fox.canUnlock, false);
    assert.ok(!('pile' in v));
  }
  assert.deepEqual(s, before, 'viewing a legacy save must not mutate it');

  // (b) rejected actions leave the legacy save exactly as it was (no new fields appear).
  const turn = s.turn;
  rejected(s, turn, { type: 'draw', category: 'memories' }); // locked now
  rejected(s, turn, { type: 'unlock', category: 'memories' }); // no points field means 0
  rejected(s, turn, { type: 'unlock', category: 'christmas' });
  rejected(s, 1 - turn, { type: 'draw', category: 'christmas' }); // not their turn
  rejected(s, turn, { type: 'favourite', id: CARDS.find(c => c.cat === 'deeper').id, on: true });
  assert.ok(!('points' in s) && !('unlocked' in s) && !('discard' in s));
  assert.deepEqual(s, before);

  // (c) a legal action on a legacy save works and fills in the new fields.
  must(s, turn, { type: 'draw', category: 'christmas' });
  assert.deepEqual(s.points, [0, 0]);
  assert.deepEqual(s.unlocked, [[], []]);
  assert.deepEqual(s.discard, []);
  assert.equal(s.card.cat, 'christmas');
  const drawn = s.card.id;
  must(s, turn, { type: 'favourite', id: drawn, on: true });
  must(s, turn, { type: 'pass' });
  assert.equal(s.rounds, 5);
  assert.deepEqual(s.points, turn === 0 ? [1, 0] : [0, 1]);
  assert.deepEqual(s.unlocked, [[], []]);
  assert.deepEqual(s.discard, [{ id: drawn, by: turn, skipped: false }]);
  assert.equal(s.turn, 1 - turn);
  const after = view(s, 0);
  assert.equal(after.round, 3); // 5 passed cards → floor(5 / 2) + 1 = 3
  assert.equal(after.passed, 5);
  assert.equal(after.discard.length, 1);
  assert.equal(after.discard[0].id, drawn);
  assert.ok(after.favourites.some(f => f.id === drawn));

  // (d) the fox is withheld in early legacy saves even if its card sits at the front of the pile.
  const foxId = FOX_CARDS[0].id;
  const nonFoxId = CARDS.find(c => c.cat === 'christmas' && c.id !== foxId).id;
  const makeOld = (passed, turnWho) => {
    const o = fresh(78);
    o.v = 1;
    delete o.points;
    delete o.unlocked;
    delete o.discard;
    o.rounds = passed;
    o.turn = turnWho;
    o.phase = 'ready';
    o.card = null;
    o.category = ANY;
    o.pile = [foxId, nonFoxId, ...CARDS.map(c => c.id).filter(id => id !== foxId && id !== nonFoxId)];
    return o;
  };
  const early = makeOld(9, 0);
  assert.equal(view(early, 0).round, 5);
  must(early, 0, { type: 'draw', category: ANY });
  assert.notEqual(early.card.id, foxId, 'a legacy save must not bypass the round gate');
  assert.notEqual(early.card.cat, FOX);
  const round6 = makeOld(10, 0);
  assert.equal(view(round6, 0).round, 6);
  must(round6, 0, { type: 'draw', category: ANY });
  assert.equal(round6.card.id, foxId, 'from round 6 the fox can be reached by Surprise me in a legacy save');

  // (e) a legacy save whose open card is from a now-closed chapter can still skip.
  const stuck = fresh(79);
  stuck.v = 1;
  delete stuck.points;
  delete stuck.unlocked;
  delete stuck.discard;
  stuck.rounds = 3;
  stuck.turn = 1;
  stuck.phase = 'open';
  stuck.category = FOX;
  stuck.card = { id: foxId, cat: FOX, text: cardById.get(foxId).text };
  stuck.pile = CARDS.map(c => c.id).filter(id => id !== foxId);
  stuck.favourites = [foxId]; // an old favourite from the gated chapter still resolves with its icon
  assert.equal(view(stuck, 0).favourites[0].icon, '🦊');
  assert.equal(view(stuck, 0).favourites[0].text, cardById.get(foxId).text);
  must(stuck, 1, { type: 'skip' });
  assert.notEqual(stuck.card.cat, FOX, 'an early skip must not hand back a fox card');
  assert.equal(stuck.category, ANY);
  assert.equal(stuck.skips, 1);
  assert.deepEqual(stuck.points, [0, 0]);
  assert.deepEqual(stuck.unlocked, [[], []]);
  assert.deepEqual(stuck.discard, [{ id: foxId, by: 1, skipped: true }]);
  assert.ok(stuck.favourites.includes(foxId));
});

test('illegal and malformed actions are rejected without touching the state', () => {
  const s = fresh(303);
  const me = drawer(s);
  const bad = [
    null, undefined, 0, 1, 'draw', true, [],
    {}, { type: 'fly' }, { type: null }, { type: 'DRAW', category: ANY },
    { type: 'draw' }, { type: 'draw', category: 7 }, { type: 'draw', category: {} },
    { type: 'draw', category: 'christmas-01' }, { type: 'draw', category: 'santa' },
    { type: 'draw', category: 'Memories' }, { type: 'draw', category: 'memories' },
    { type: 'draw', category: 'dreams' }, { type: 'draw', category: FOX },
    { type: 'pass' }, { type: 'skip' },
    { type: 'unlock' }, { type: 'unlock', category: 7 }, { type: 'unlock', category: {} },
    { type: 'unlock', category: ANY }, { type: 'unlock', category: 'christmas' },
    { type: 'unlock', category: 'santa' }, { type: 'unlock', category: 'Memories' },
    { type: 'unlock', category: 'memories' }, { type: 'unlock', category: FOX },
    { type: 'favourite', id: CARDS[0].id, on: true },
    { type: 'favourite', id: 'not-a-card', on: true },
    { type: 'favourite', id: CARDS[0].id, on: 'yes' },
    { type: 'favourite', id: CARDS[0].id, on: 1 },
  ];
  for (const action of bad) rejected(s, me, action);

  // Nonsense states never throw or succeed.
  const action = { type: 'draw', category: ANY };
  assert.equal(apply(null, 0, action), false);
  assert.equal(apply(undefined, 0, action), false);
  assert.equal(apply('state', 0, action), false);
  assert.equal(apply({}, 0, action), false);
  assert.equal(apply({ ...s, turn: 7 }, 0, action), false);
  assert.equal(apply({ ...s, phase: 'weird' }, 0, action), false);
  assert.equal(apply({ ...s, pile: 'nope' }, 0, action), false);
  assert.equal(apply({ ...s, favourites: null }, 0, action), false);
  assert.equal(apply(s, 0.5, action), false);
  assert.equal(apply(s, NaN, action), false);
  assert.equal(apply(s, '0', action), false);
  assert.equal(apply(s, 2, action), false);

  // The non-drawer cannot draw, pass or skip, and cannot unlock chapters with no points.
  rejected(s, partner(s), { type: 'draw', category: 'christmas' });
  rejected(s, partner(s), { type: 'pass' });
  rejected(s, partner(s), { type: 'skip' });
  rejected(s, partner(s), { type: 'unlock', category: 'memories' });
  rejected(s, partner(s), { type: 'favourite', id: CARDS[0].id, on: true });

  // The table is still healthy after all that.
  const snap = clone(s);
  assert.equal(apply(s, me, action), true);
  assert.notDeepEqual(s, snap);
  assert.equal(s.phase, 'open');
  assert.equal(s.points[0] + s.points[1], 0);

  // Draw while open is rejected for everyone.
  rejected(s, me, { type: 'draw', category: ANY });
  rejected(s, partner(s), { type: 'draw', category: ANY });
});

test('chapter names never reach the player-facing layer, and the guessing hint stays', () => {
  const forbidden = ['Memories', 'Dreams', 'Silly', 'Christmas', 'Deeper', 'How well do you know me?', 'Spicy', 'chilli', 'chili', '🌶️'];
  for (const file of ['ui.js', 'style.css']) {
    // The shared display font is called 'Mountains of Christmas'; that is a font name,
    // not a chapter label, so strip it before checking for leaked chapter words.
    const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').replace(/Mountains of Christmas/g, '');
    for (const word of forbidden) {
      const pattern = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      assert.ok(!pattern.test(src), `${file} must not contain "${word}"`);
    }
  }
  // The guessing mechanic is still explained in words, without a chapter name.
  const ui = readFileSync(new URL('./ui.js', import.meta.url), 'utf8');
  assert.match(ui, /guesses first/i);
  assert.match(ui, /you guess first/i);
  assert.match(ui, /reveals/i);
  assert.match(ui, /guess: true|card\.guess/);

  // Views never carry chapter labels or taglines; only ids, icons and state flags.
  const s = fresh(404);
  const before = clone(s);
  for (const who of [0, 1]) {
    const v = view(s, who);
    const json = JSON.stringify(v);
    assert.ok(!json.includes('tagline'));
    for (const word of ['Memories', 'Dreams', 'Silly', 'Deeper', 'How well do you know me?', 'Spicy', 'chilli', '🌶️']) {
      assert.ok(!json.includes(word), `view leaks "${word}"`);
    }
  }
  assert.deepEqual(s, before);
});

test('random play keeps every invariant over hundreds of actions', () => {
  const s = fresh(2024);
  const r = seeded(999);
  let passes = 0, skips = 0, unlocks = 0, saves = 0;
  const earnedBy = [0, 0];
  const spentBy = [0, 0];

  for (let step = 0; step < 800; step++) {
    const before = clone(s);
    const actor = r() < 0.5 ? s.turn : 1 - s.turn;
    let action;

    if (s.phase === 'ready') {
      const pick = Math.floor(r() * 5);
      if (pick === 0) {
        action = { type: 'unlock', category: ALL_CHAPTERS[Math.floor(r() * ALL_CHAPTERS.length)] };
      } else if (pick === 1) {
        const pool = s.favourites.length ? s.favourites : s.discard.map(d => d.id);
        const id = pool.length ? pool[Math.floor(r() * pool.length)] : CARDS[Math.floor(r() * CARDS.length)].id;
        action = { type: 'favourite', id, on: r() < 0.4 };
      } else if (pick === 2 && s.discard.length) {
        action = { type: 'favourite', id: s.discard[Math.floor(r() * s.discard.length)].id, on: true };
      } else if (pick === 3) {
        action = { type: 'pass' }; // illegal in ready
      } else {
        const cat = r() < 0.55 ? ANY : ALL_CHAPTERS[Math.floor(r() * ALL_CHAPTERS.length)];
        action = { type: 'draw', category: cat };
      }
    } else {
      const pick = r();
      if (pick < 0.32) action = { type: 'pass' };
      else if (pick < 0.5) action = { type: 'skip' };
      else if (pick < 0.62) action = { type: 'unlock', category: ALL_CHAPTERS[Math.floor(r() * ALL_CHAPTERS.length)] };
      else if (pick < 0.8) action = { type: 'favourite', id: s.card.id, on: r() < 0.6 };
      else if (pick < 0.9 && s.discard.length) action = { type: 'favourite', id: s.discard[Math.floor(r() * s.discard.length)].id, on: true };
      else action = { type: 'draw', category: ANY }; // illegal in open
    }

    const ok = apply(s, actor, action);
    if (!ok) {
      assert.deepEqual(s, before, 'a rejected action must not mutate the state');
    }

    if (ok) {
      if (action.type === 'pass') {
        assert.equal(actor, before.turn);
        passes++;
        earnedBy[actor]++;
        assert.equal(s.rounds, passes);
        assert.equal(s.turn, 1 - before.turn);
        assert.equal(s.points[actor], before.points[actor] + 1);
        assert.equal(s.points[1 - actor], before.points[1 - actor]);
        assert.equal(s.phase, 'ready');
        assert.equal(s.card, null);
        assert.deepEqual(s.unlocked, before.unlocked);
        assert.deepEqual(s.discard[s.discard.length - 1], { id: before.card.id, by: actor, skipped: false });
      } else if (action.type === 'skip') {
        assert.equal(actor, before.turn);
        skips++;
        assert.equal(s.skips, skips);
        assert.equal(s.rounds, passes);
        assert.equal(s.turn, before.turn);
        assert.equal(s.phase, 'open');
        assert.notEqual(s.card.id, before.card.id);
        assert.deepEqual(s.points, before.points, 'skipping earns nothing');
        assert.deepEqual(s.unlocked, before.unlocked);
        assert.deepEqual(s.discard[s.discard.length - 1], { id: before.card.id, by: actor, skipped: true });
        if (before.rounds < FOX_MIN_PASSED) assert.notEqual(s.card.cat, FOX);
      } else if (action.type === 'unlock') {
        const cost = UNLOCK_COSTS[action.category];
        unlocks++;
        spentBy[actor] += cost;
        assert.equal(s.points[actor], before.points[actor] - cost);
        assert.equal(s.points[1 - actor], before.points[1 - actor]);
        assert.ok(s.unlocked[actor].includes(action.category));
        assert.deepEqual(s.unlocked[1 - actor], before.unlocked[1 - actor], 'the other player\'s unlocks are untouched');
        assert.ok(!START_OPEN.includes(action.category));
        assert.ok(!(action.category === FOX && before.rounds < FOX_MIN_PASSED));
        assert.equal(s.rounds, before.rounds);
      } else if (action.type === 'favourite') {
        if (action.on) {
          const onTable = before.card && before.card.id === action.id;
          const inDiscard = before.discard.some(rec => rec.id === action.id);
          assert.ok(onTable || inDiscard);
          if (!before.favourites.includes(action.id)) saves++;
        }
        assert.equal(new Set(s.favourites).size, s.favourites.length, 'favourites never duplicate');
        assert.deepEqual(s.points, before.points);
        assert.deepEqual(s.unlocked, before.unlocked);
      } else if (action.type === 'draw') {
        assert.equal(actor, before.turn);
        assert.equal(s.phase, 'open');
        assert.equal(s.rounds, before.rounds);
        if (action.category !== ANY) {
          assert.equal(s.card.cat, action.category);
          assert.ok(START_OPEN.includes(action.category) || before.unlocked[actor].includes(action.category));
          assert.ok(!(action.category === FOX && before.rounds < FOX_MIN_PASSED));
        }
        if (before.rounds < FOX_MIN_PASSED) assert.notEqual(s.card.cat, FOX);
      }
    }

    // ---- invariants after every single action ----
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

    // Per-player pools and unlocks
    assert.ok(Array.isArray(s.points) && s.points.length === 2);
    assert.ok(Array.isArray(s.unlocked) && s.unlocked.length === 2);
    for (const who of [0, 1]) {
      assert.ok(Number.isInteger(s.points[who]) && s.points[who] >= 0);
      assert.equal(s.points[who], earnedBy[who] - spentBy[who], `points = earned - spent for player ${who}`);
      assert.equal(new Set(s.unlocked[who]).size, s.unlocked[who].length, 'no duplicate unlocks');
      for (const id of s.unlocked[who]) {
        assert.ok(PAID_CHAPTERS.includes(id));
        assert.ok(!START_OPEN.includes(id));
      }
      if (s.rounds < FOX_MIN_PASSED) assert.ok(!s.unlocked[who].includes(FOX), 'fox unlocked before round 6');
    }

    // Rounds, skips, discard log
    assert.equal(s.rounds, passes);
    assert.equal(s.skips, skips);
    assert.equal(s.discard.length, passes + skips, 'every pass and skip leaves exactly one record');
    for (const rec of s.discard) {
      assert.ok(cardById.has(rec.id));
      assert.ok(rec.by === 0 || rec.by === 1);
      assert.equal(typeof rec.skipped, 'boolean');
    }
    if (s.rounds < FOX_MIN_PASSED) {
      assert.ok(!s.discard.some(rec => cardById.get(rec.id).cat === FOX), 'a fox card left the table before round 6');
      if (s.card) assert.notEqual(s.card.cat, FOX);
    }
    assert.equal(new Set(s.favourites).size, s.favourites.length, 'no duplicate favourites');
    for (const id of s.favourites) assert.ok(cardById.has(id), `stray favourite id ${id}`);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);

    // Views: per-player numbers & locks, shared table, no secrets.
    const afterAction = clone(s);
    const views = [view(s, 0), view(s, 1)];
    for (const who of [0, 1]) {
      const v = views[who];
      assert.equal(v.round, Math.floor(s.rounds / ROUND_PASSES) + 1);
      assert.equal(v.passed, s.rounds);
      assert.equal(v.points, s.points[who]);
      assert.equal(v.partnerPoints, s.points[1 - who]);
      assert.deepEqual(v.card, s.card
        ? { id: s.card.id, icon: ICON[s.card.cat], text: s.card.text, guess: s.card.cat === GUESS }
        : null);
      assert.deepEqual(v.favourites.map(f => f.id), s.favourites);
      assert.deepEqual(v.discard.map(d => d.id), [...s.discard].reverse().map(rec => rec.id));
      assert.deepEqual(v.discard.map(d => d.skipped), [...s.discard].reverse().map(rec => rec.skipped));
      for (const ch of v.choices.slice(1)) {
        const expectedOpen = START_OPEN.includes(ch.id) || s.unlocked[who].includes(ch.id);
        assert.equal(ch.open, expectedOpen, `open flag for ${who}/${ch.id}`);
        assert.equal(ch.canUnlock, !expectedOpen && !ch.roundLocked && s.points[who] >= ch.cost);
        if (s.rounds < FOX_MIN_PASSED && ch.id === FOX) {
          assert.equal(ch.roundLocked, true);
          assert.equal(ch.open, false);
          assert.equal(ch.canUnlock, false);
        }
      }
      assert.ok(!('pile' in v));
      assert.ok(!JSON.stringify(v).includes('tagline'));
      assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
      assert.equal(v.remaining.any >= 1, true, 'a draw is always possible');
      assert.deepEqual(s, afterAction, 'reading views must not mutate the state');
    }
    // Shared table parts match; own/partner points are mirrored.
    assert.deepEqual(views[0].card, views[1].card);
    assert.deepEqual(views[0].discard, views[1].discard);
    assert.deepEqual(views[0].favourites, views[1].favourites);
    assert.equal(views[0].points, views[1].partnerPoints);
    assert.equal(views[1].points, views[0].partnerPoints);
  }

  assert.ok(passes > 30, `fuzz was too timid: ${passes} passes`);
  assert.ok(skips > 10, `fuzz was too timid: ${skips} skips`);
  assert.ok(unlocks > 5, `fuzz unlocked too little: ${unlocks}`);
  assert.ok(saves > 3, `fuzz saved too little: ${saves}`);
  assert.ok(passes >= FOX_MIN_PASSED, `fuzz should reach round 6, got ${passes} passes`);
});
