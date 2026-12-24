import test from 'node:test';
import assert from 'node:assert/strict';
import { findDown, layOff, deck, ROUNDS, points } from '../js/rules.js';
import { newGame, apply, view } from '../js/game.js';

let id = 1000;
const h = s => s.split(' ').map(t => t === 'JK' ? { id: id++, r: 0, s: 'J' }
  : { id: id++, r: ({ A: 1, J: 11, Q: 12, K: 13 })[t.slice(0, -1)] || +t.slice(0, -1), s: t.at(-1) });
const round = name => ROUNDS.findIndex(r => r.name === name);
const run = s => 'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ').map(r => r + s).join(' ');

test('deck and points', () => {
  assert.equal(deck().length, 108);
  assert.deepEqual(h('AS KS 7S JK').map(points), [20, 10, 7, 30]);
});
test('trios and escalas', () => {
  assert.ok(findDown(h('5S 5H 5D 9C 9C JK 2H'), 0));
  assert.equal(findDown(h('5S 5H JK 9C 9D 2H 3H'), 0)?.length, undefined);
  assert.ok(findDown(h('JS QS KS AS 7H 7D 7C'), 1), 'ace high');
  assert.ok(findDown(h('QS KS AS 2S 7H 7D 7C'), 1), 'Q-K-A-2 rolls over');
  assert.ok(findDown(h('KS AS 2S 3S 7H 7D 7C'), 1), 'K-A-2-3 rolls over');
  assert.ok(findDown(h('AH 2H 3H 4H 4H 5H 6H 7H'), 2));
});
test('shared cards are not reused', () => {
  assert.ok(findDown(h('7H 7D 7C 4H 5H 6H 7S'), 1));
  assert.equal(findDown(h('7H 7D 7C 4H 5H 6H 9S'), 1), null);
});
test('final rounds', () => {
  const mixed = 'AS 2H 3D 4C 5S 6H 7D 8C 9S 10H JD QC KS';
  assert.ok(findDown(h(mixed), round('Escala sucia')));
  assert.equal(findDown(h(mixed), round('Escala real')), null);
  assert.ok(findDown(h(run('H')), round('Escala real')));
  assert.equal(findDown(h(run('H').replace('7H', 'JK')), round('Escala real')), null);
  assert.equal(findDown(h(mixed.replace(/^\S+/, 'JK')), round('Escala sucia')), null, 'no jokers in escala sucia');
});
test('lay off', () => {
  const [e] = findDown(h('4H 5H 6H 7H 2S 2D 2C'), 1).filter(m => m.type === 'E');
  assert.equal(layOff(e, h('3H')[0]).start, 3);
  assert.equal(layOff(e, h('8H')[0]).cards.length, 5);
  assert.equal(layOff(e, h('8S')[0]), null);
  assert.equal(layOff(e, h('JK')[0], 'low').start, 3);
  assert.equal(layOff(layOff(e, h('JK')[0]), h('JK')[0]), null);
});
test('a turn, hidden info, and scoring', () => {
  const g = newGame(['a', 'b']);
  assert.equal(apply(g, 1, { type: 'draw', from: 'stock' }), false);
  assert.equal(apply(g, 0, { type: 'discard', card: g.players[0].hand[0].id }), false);
  assert.ok(apply(g, 0, { type: 'draw', from: 'stock' }));
  assert.ok(apply(g, 0, { type: 'discard', card: g.players[0].hand[0].id }));
  assert.equal(g.turn, 1);
  assert.equal(view(g, 0).players[1].hand, undefined);
  g.players[1].hand = h('5S 5H 5D 9C 9D 9H');
  assert.ok(apply(g, 1, { type: 'draw', from: 'discard' }));
  assert.ok(apply(g, 1, { type: 'goDown' }));
  assert.ok(apply(g, 1, { type: 'discard', card: g.players[1].hand[0].id }));
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.players[1].scores[0], 0);
  apply(g, 0, { type: 'next' }); apply(g, 1, { type: 'next' });
  assert.equal(g.round, 1);
});

test('adding to an escala rolls over past the ace, both ways', () => {
  const high = { type: 'E', start: 11, cards: h('JS QS KS AS') };
  assert.equal(layOff(high, h('2S')[0]).cards.length, 5);
  const low = { type: 'E', start: 1, cards: h('AS 2S 3S 4S') };
  assert.equal(layOff(low, h('KS')[0]).start, 13);
  assert.equal(layOff(low, h('KH')[0]), null);
});
