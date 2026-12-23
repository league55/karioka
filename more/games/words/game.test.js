import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, view, clueProblem, PAIRS, CANDLES } from './game.js';
import { WORDS } from './words.js';

const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const fresh = (seed = 7) => newGame(['Ana', 'Ben'], seeded(seed));
const idx = (s, pred) => s.words.map((_, i) => i).filter(i => pred(s.keys[0][i], s.keys[1][i], i));
/** Positions of one mark on the current clue giver's key. */
const onKey = (s, p, mark) => s.keys[p].map((m, i) => m === mark ? i : -1).filter(i => i >= 0 && !s.found[i]);
const clue = (s, word = 'zzyzx', n = 2) => apply(s, s.giver, { type: 'clue', word, n, turn: s.turnNo });
const guess = (s, i, who = 1 - s.giver) => apply(s, who, { type: 'guess', i, turn: s.turnNo });
const stop = (s, who = 1 - s.giver) => apply(s, who, { type: 'stop', turn: s.turnNo });
/** One whole turn that ends on a snowy (neutral) word. */
const snowTurn = s => {
  assert.ok(clue(s));
  const i = onKey(s, s.giver, 's').find(i => !s.snow[1 - s.giver].includes(i));
  assert.ok(guess(s, i));
};

test('the word list is big, unique and fits a small card', () => {
  assert.ok(WORDS.length >= 350, `only ${WORDS.length}`);
  assert.equal(new Set(WORDS.map(w => w.toLowerCase())).size, WORDS.length);
  for (const w of WORDS) assert.match(w, /^[a-z]{3,10}$/, w);
});

test('a new game deals 25 distinct words and the agreed mix of keys', () => {
  for (let seed = 1; seed < 40; seed++) {
    const s = fresh(seed);
    assert.equal(s.words.length, 25);
    assert.equal(new Set(s.words).size, 25);
    const counts = {};
    idx(s, () => true).forEach(i => { const k = s.keys[0][i] + s.keys[1][i]; counts[k] = (counts[k] || 0) + 1; });
    assert.deepEqual(counts, PAIRS);
    for (const p of [0, 1]) {
      assert.equal(onKey(s, p, 'g').length, 8);
      assert.equal(onKey(s, p, 'c').length, 3);
    }
    assert.equal(s.candles, CANDLES);
    assert.equal(s.phase, 'clue');
    assert.ok(s.giver === 0 || s.giver === 1);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  }
});

test('a view never depends on the partner key while the game is on', () => {
  for (const who of [0, 1]) {
    const s = fresh();
    clue(s);
    const before = JSON.stringify(view(s, who));
    s.keys[1 - who] = s.keys[1 - who].map(() => 'c');
    assert.equal(JSON.stringify(view(s, who)), before);
  }
  const v = view(fresh(), 0);
  assert.equal(v.keys, undefined);
  assert.equal(v.theirKey, null);
});

test('both keys are shown once the game is over', () => {
  const s = fresh();
  clue(s);
  guess(s, onKey(s, s.giver, 'c')[0]);
  for (const who of [0, 1]) assert.deepEqual(view(s, who).theirKey, s.keys[1 - who]);
});

test('only the clue giver may give one well-formed clue', () => {
  const s = fresh();
  const send = (who, extra) => apply(s, who, { type: 'clue', word: 'zzyzx', n: 2, turn: 1, ...extra });
  assert.equal(send(1 - s.giver, {}), false);
  for (const word of ['', 'two words', 'a1', '-', 'x'.repeat(25), 7, null, s.words[3], s.words[3].toUpperCase()])
    assert.equal(send(s.giver, { word }), false, `accepted ${word}`);
  for (const n of [0, 9, 1.5, '2', undefined]) assert.equal(send(s.giver, { n }), false, `accepted ${n}`);
  assert.equal(send(s.giver, { turn: 2 }), false);
  assert.equal(send(s.giver, { word: '  Lantern-ish ' }), true);
  assert.deepEqual(view(s, 0).clue, { word: 'Lantern-ish', n: 2 });
  assert.equal(send(s.giver, {}), false, 'second clue');
});

test('clues too close to a word on the table are refused', () => {
  const words = ['Sleigh', 'Snowman', 'Pie', 'Candle'];
  const none = [false, false, false, false];
  for (const bad of ['sleigh', 'sleighs', 'sleighing', 'snow', 'pies', 'candlelight', 'candles'])
    assert.ok(clueProblem(bad, words, none), bad);
  for (const ok of ['winter', 'piano', 'can', 'magpie']) assert.equal(clueProblem(ok, words, none), null, ok);
  assert.equal(clueProblem('sleigh', words, [true, false, false, false]), null, 'found words are free to use');
});

test('a gift is found and the guesser may carry on', () => {
  const s = fresh();
  clue(s);
  const [a, b] = onKey(s, s.giver, 'g');
  assert.equal(guess(s, a, s.giver), false, 'giver cannot guess');
  assert.equal(guess(s, a), true);
  assert.equal(s.found[a], true);
  assert.equal(s.phase, 'guess');
  assert.equal(guess(s, a), false, 'already found');
  assert.equal(guess(s, b), true);
  assert.equal(s.candles, CANDLES);
});

test('bad guesses are refused', () => {
  const s = fresh();
  assert.equal(guess(s, 0), false, 'before a clue');
  clue(s);
  for (const i of [-1, 25, 1.5, '3', null, undefined, 'length', '__proto__'])
    assert.equal(guess(s, i), false, String(i));
  for (const a of [null, undefined, 4, 'guess', {}, { type: 'nope' }]) assert.equal(apply(s, 0, a), false);
  assert.equal(apply(s, 2, { type: 'guess', i: 0, turn: 1 }), false);
});

test('stopping needs at least one guess, then passes the turn and burns a candle', () => {
  const s = fresh();
  const first = s.giver;
  clue(s);
  assert.equal(stop(s), false);
  guess(s, onKey(s, s.giver, 'g')[0]);
  assert.equal(stop(s, first), false, 'giver cannot stop');
  assert.equal(stop(s), true);
  assert.deepEqual([s.giver, s.phase, s.clue, s.candles, s.turnNo], [1 - first, 'clue', null, CANDLES - 1, 2]);
});

test('snow ends the turn and is remembered for that guesser only', () => {
  const s = fresh();
  const first = s.giver;
  const i = idx(s, (...k) => k[first] === 's' && k[1 - first] === 'g')[0];
  clue(s);
  assert.equal(guess(s, i), true);
  assert.deepEqual([s.candles, s.giver, s.found[i]], [CANDLES - 1, 1 - first, false]);
  assert.deepEqual(view(s, 1 - first).snowedMe, [i]);
  assert.deepEqual(view(s, first).snowedThem, [i]);
  // the partner can still find it from the other key
  clue(s);
  assert.equal(guess(s, i), true);
  assert.equal(s.found[i], true);
});

test('the same guesser cannot dig in the same snow twice', () => {
  const s = fresh();
  const i = idx(s, (a, b) => a === 's' && b === 's')[0];
  clue(s); guess(s, i);
  snowTurn(s);
  clue(s);
  assert.equal(guess(s, i), false);
});

test('a late move from an earlier turn is ignored', () => {
  const s = fresh();
  snowTurn(s);
  clue(s);
  assert.equal(apply(s, 1 - s.giver, { type: 'guess', i: onKey(s, s.giver, 'g')[0], turn: 1 }), false);
});

test('coal ends the game, and nothing moves afterwards', () => {
  const s = fresh();
  clue(s);
  const i = onKey(s, s.giver, 'c')[0];
  assert.equal(guess(s, i), true);
  assert.deepEqual([s.phase, s.result], ['over', 'coal']);
  assert.equal(guess(s, onKey(s, s.giver, 'g')[0]), false);
  assert.equal(clue(s), false);
  assert.equal(stop(s), false);
});

test('finding the last of a key ends the turn; a finished key gives no more clues', () => {
  const s = fresh();
  const first = s.giver;
  clue(s);
  for (const i of onKey(s, first, 'g')) assert.equal(guess(s, i), true);
  assert.equal(s.phase, 'clue');
  assert.equal(s.giver, 1 - first);
  snowTurn(s);
  assert.equal(s.giver, 1 - first, 'the finished key is skipped');
});

test('finding every gift wins', () => {
  const s = fresh();
  while (s.phase !== 'over') {
    clue(s);
    for (const i of onKey(s, s.giver, 'g')) guess(s, i);
  }
  assert.equal(s.result, 'won');
  assert.equal(view(s, 0).left, 0);
});

test('when the candles run out both may guess without clues', () => {
  const s = fresh();
  for (let t = 0; t < CANDLES; t++) snowTurn(s);
  assert.deepEqual([s.phase, s.candles, s.clue], ['ember', 0, null]);
  assert.equal(clue(s), false);
  assert.equal(stop(s, 0), false);
  assert.equal(apply(s, 0, { type: 'guess', i: onKey(s, 1, 'g')[0], turn: s.turnNo }), true);
  assert.equal(apply(s, 1, { type: 'guess', i: onKey(s, 0, 'g')[0], turn: s.turnNo }), true);
  for (const who of [0, 1])
    for (const i of onKey(s, 1 - who, 'g')) apply(s, who, { type: 'guess', i, turn: s.turnNo });
  assert.equal(s.result, 'won');
});

test('one miss by the last ember loses', () => {
  const s = fresh();
  for (let t = 0; t < CANDLES; t++) snowTurn(s);
  const i = onKey(s, 1, 's').find(i => !s.snow[0].includes(i));
  assert.equal(apply(s, 0, { type: 'guess', i, turn: s.turnNo }), true);
  assert.deepEqual([s.phase, s.result], ['over', 'ember']);
});

test('by the last ember a player with nothing left to find cannot guess', () => {
  const s = fresh();
  const first = s.giver, seeker = 1 - first;
  clue(s);
  for (const i of onKey(s, first, 'g')) guess(s, i);
  while (s.phase === 'clue') snowTurn(s);
  const i = s.words.findIndex((_, i) => !s.found[i] && !s.snow[seeker].includes(i));
  assert.equal(apply(s, seeker, { type: 'guess', i, turn: s.turnNo }), false);
});

test('random play never breaks the state', () => {
  for (let seed = 1; seed < 300; seed++) {
    const rnd = seeded(seed), s = newGame(['Ana', 'Ben'], rnd);
    const pick = n => Math.floor(rnd() * n);
    for (let step = 0; step < 300 && s.phase !== 'over'; step++) {
      const type = ['clue', 'guess', 'guess', 'guess', 'stop'][pick(5)];
      apply(s, pick(2), { type, word: 'zzyzx', n: 1 + pick(8), i: pick(25), turn: s.turnNo });
      assert.ok(s.candles >= 0);
      assert.ok(['clue', 'guess', 'ember', 'over'].includes(s.phase));
      if (s.phase === 'clue') assert.ok(onKey(s, s.giver, 'g').length, 'giver has something to hint at');
    }
    assert.equal(s.phase, 'over', `seed ${seed} stuck`);
  }
});

test('once over, either player can deal again, and old moves stay dead', () => {
  for (const who of [0, 1]) {
    const s = fresh();
    assert.equal(apply(s, who, { type: 'again', turn: s.turnNo }), false, 'not while playing');
    clue(s);
    guess(s, onKey(s, s.giver, 'c')[0]);
    const { id, turnNo } = s;
    assert.equal(apply(s, who, { type: 'again', turn: turnNo }), true);
    assert.deepEqual([s.phase, s.candles, s.log, s.names], ['clue', CANDLES, [], ['Ana', 'Ben']]);
    assert.notEqual(s.id, id);
    assert.ok(s.turnNo > turnNo);
  }
});

test('the history marks where the candles ran out', () => {
  const s = fresh();
  for (let t = 0; t < CANDLES; t++) snowTurn(s);
  assert.deepEqual(s.log.at(-1), { type: 'ember' });
  assert.equal(s.log.filter(e => e.type === 'ember').length, 1);
});
