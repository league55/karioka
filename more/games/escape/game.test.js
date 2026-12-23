import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './game.js';

const seeded = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);
const copy = x => JSON.parse(JSON.stringify(x));
const game = seed => G.newGame(['Ana', 'Ben'], seeded(seed));
const at = (seed, room) => Object.assign(game(seed), { phase: 'room', room });
const hands = s => (s.first + s.room) % 2;
const views = s => ({ hands: G.view(s, hands(s)), eyes: G.view(s, 1 - hands(s)) });
const permutations = list => list.length < 2 ? [list]
  : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(p => [x, ...p]));

// Solvers that use ONLY what the two views contain. Each returns every answer it can justify.
const SOLVE = [
  function tracks({ data: h }, { data: e }) {
    const names = h.tracks.map(t => {
      const [name, animal] = Object.entries(G.ANIMALS).find(([, a]) => JSON.stringify(a.print) === JSON.stringify(t.print));
      assert.ok(e.notes.includes(animal.note));
      return { name, flakes: t.flakes };
    });
    assert.equal(new Set(names.map(n => n.flakes)).size, 4);
    return [names.sort((a, b) => b.flakes - a.flakes).map(n => n.name)];
  },
  function spices({ data: h }, { data: e }) {
    const jarOf = label => h.jars.findIndex(j => label.lid ? j.lid === label.lid : j.tag === label.tag);
    const jars = Object.fromEntries(e.labels.map(l => [l.spice, jarOf(l)]));
    assert.equal(new Set(Object.values(jars)).size, 5);
    const parse = line => {
      let m;
      if ((m = line.match(/^(.+) stands somewhere to the left of (.+)\.$/))) return { kind: 'left', a: m[1], b: m[2] };
      if ((m = line.match(/^(.+) and (.+) are neighbours\.$/))) return { kind: 'beside', a: m[1], b: m[2] };
      if ((m = line.match(/^(.+) and (.+) must not touch\.$/))) return { kind: 'apart', a: m[1], b: m[2] };
      return { kind: 'end', a: line.match(/^(.+) is at one end/)[1] };
    };
    const rules = e.rules.map(parse);
    return permutations(G.SPICES).filter(row => rules.every(r => G.obeys(r, row))).map(row => row.map(s => jars[s]));
  },
  function bells({ data: h }, { data: e }) {
    const meaning = Object.fromEntries(h.sampler.map(x => [x.mark, Object.keys(G.EFFECTS).find(k => G.EFFECTS[k] === x.means)]));
    return [G.playedNotes(e.score, meaning).map(n => h.sizes.indexOf(n))];
  },
  function attic({ data: h }, { data: e }) {
    const solutions = [];
    for (const turns of [0, 1, 2, 3]) {
      // only the orientation where the furniture lines up is usable
      if (!h.things.every(t => e.things.some(u => u.icon === t.icon && u.cell === G.rotate(t.cell, turns)))) continue;
      const blocked = new Set([...h.things.map(t => t.cell), ...Array.from({ length: 25 }, (_, c) => c).filter(c => e.creaks.includes(G.rotate(c, turns)))]);
      const queue = [[h.start]], seen = new Set([h.start]);
      for (const path of queue) {
        const here = path.at(-1);
        if (here === h.trunk) { solutions.push(path); break; }
        for (const n of G.neighbours(here)) if (!seen.has(n) && !blocked.has(n)) { seen.add(n); queue.push([...path, n]); }
      }
    }
    return solutions;
  },
  function clock({ data: h }, { data: e }) {
    const rules = e.rules.map(line => {
      const [, name, dir, amount] = line.match(/^For every (.+), turn the hands (back|forward) (.+)\.$/);
      const kind = Object.keys(G.ORNAMENTS).find(k => G.ORNAMENTS[k].name === name);
      return { kind, minutes: (dir === 'back' ? -1 : 1) * (amount === 'one hour' ? 60 : parseInt(amount)) };
    });
    return [G.clockAfter(h.stopped, h.ornaments, rules)];
  },
];

test('every room is solvable from the two views together, for many games', () => {
  for (const seed of SEEDS) for (let room = 0; room < G.ROOMS.length; room++) {
    const s = at(seed, room);
    const v = copy(views(s));
    const answers = SOLVE[room](v.hands, v.eyes);
    assert.equal(answers.length, 1, `seed ${seed} room ${room}: exactly one answer`);
    assert.ok(G.apply(s, hands(s), { type: 'try', room, answer: answers[0] }));
    assert.equal(s.phase, 'solved', `seed ${seed} room ${room}: ${s.msg}`);
  }
});

test('a full game runs from intro to ending, swapping roles each room', () => {
  const s = game(7);
  assert.ok(G.apply(s, 1, { type: 'begin', room: 0 }));
  const roles = [];
  for (let room = 0; room < 5; room++) {
    roles.push(G.view(s, 0).role);
    const v = views(s);
    assert.ok(G.apply(s, hands(s), { type: 'try', room, answer: SOLVE[room](v.hands, v.eyes)[0] }));
    assert.ok(G.apply(s, 0, { type: 'next', room }));
  }
  for (let i = 1; i < roles.length; i++) assert.notEqual(roles[i], roles[i - 1]);
  for (const who of [0, 1]) {
    assert.equal(G.view(s, who).phase, 'end');
    assert.match(G.view(s, who).story.join(' '), /Ana and Ben/);
  }
});

test('each side receives only its own half, and never the solution', () => {
  const allowed = [
    { hands: ['wheels', 'tracks'], eyes: ['notes', 'margin'] },
    { hands: ['jars'], eyes: ['labels', 'rules'] },
    { hands: ['sizes', 'sampler'], eyes: ['score'] },
    { hands: ['side', 'start', 'trunk', 'things'], eyes: ['side', 'things', 'creaks'] },
    { hands: ['stopped', 'ornaments'], eyes: ['rules', 'margin'] },
  ];
  for (const seed of SEEDS.slice(0, 20)) for (let room = 0; room < 5; room++) {
    const s = at(seed, room), v = views(s);
    const secret = JSON.stringify(s.puzzles[room].solution);
    for (const role of ['hands', 'eyes']) {
      assert.deepEqual(Object.keys(v[role].data), allowed[room][role]);
      const text = JSON.stringify(v[role]);
      assert.ok(!text.includes('solution') && !text.includes('puzzles'));
      // the clock answer is two small numbers, which can legitimately appear as the stopped time
      if (room !== 4) assert.ok(!text.includes(secret), `room ${room} ${role} contains the answer`);
    }
    // the prints and jars carry no names, so the hands cannot look the answer up
    if (room === 0) assert.ok(v.hands.data.tracks.every(t => Object.keys(t).join() === 'flakes,print'));
    if (room === 1) assert.ok(!G.SPICES.some(name => JSON.stringify(v.hands.data).includes(name)));
  }
});

test('views do not hand out references into the state that a caller could keep', () => {
  const s = game(3);
  s.phase = 'end';
  G.view(s, 0).stats.tries = 99;
  assert.equal(s.stats.tries, 0);
});

test('the attic plan is always turned, and the path cannot be walked through creaks', () => {
  for (const seed of SEEDS) {
    const p = game(seed).puzzles[3];
    assert.ok(p.turns >= 1 && p.turns <= 3);
    assert.ok(p.solution.every(c => !p.creaks.includes(c) && !p.things.some(t => t.cell === c)));
    assert.equal(p.things.length, 5);
  }
});

test('wrong answers are legal moves that leave a message', () => {
  const wrong = [
    s => [...s.puzzles[0].solution].reverse(),
    s => [...s.puzzles[1].solution].reverse(),
    () => [0],
    s => [s.puzzles[3].start],
    s => ({ h: s.puzzles[4].solution.h % 12 + 1, m: 0 }),
  ];
  for (let room = 0; room < 5; room++) {
    const s = at(11, room);
    assert.ok(G.apply(s, hands(s), { type: 'try', room, answer: wrong[room](s) }), `room ${room}`);
    assert.equal(s.phase, 'room');
    assert.equal(s.tries, 1);
    assert.ok(s.msg);
  }
});

test('a creaky step is reported', () => {
  const s = at(5, 3), p = s.puzzles[3];
  const bad = G.neighbours(p.start).find(c => c !== p.solution[1]);
  assert.ok(G.apply(s, hands(s), { type: 'try', room: 3, answer: [p.start, bad] }));
  assert.match(s.msg, /CREAK! Step 1/);
});

test('illegal and malformed moves are rejected without changing anything', () => {
  for (let room = 0; room < 5; room++) {
    const s = at(2, room), before = JSON.stringify(s), me = hands(s);
    const junk = [null, 5, 'x', {}, { type: 'no-such-action', room }, { type: 'next', room }, { type: 'begin', room },
      { type: 'skip', room }, { type: 'hint', room, have: 1 }, { type: 'try', room: room + 1, answer: [] }];
    for (const answer of [undefined, null, 'abcd', [], [99, 99, 99, 99], [-1], [0.5], { h: 13, m: 0 }, { h: 1, m: 7 }, Array(99).fill(0), ['__proto__', 'x', 'y', 'z']]) {
      junk.push({ type: 'try', room, answer });
    }
    for (const action of junk) assert.equal(G.apply(s, me, action), false, `room ${room} ${JSON.stringify(action)}`);
    assert.equal(G.apply(s, 2, { type: 'hint', room, have: 0 }), false);
    assert.equal(JSON.stringify(s), before);
  }
});

test('only the player with the mechanism can try it', () => {
  const s = at(4, 0);
  assert.equal(G.apply(s, 1 - hands(s), { type: 'try', room: 0, answer: s.puzzles[0].solution }), false);
});

test('hints are counted once, shown to both, and unlock skipping', () => {
  const s = at(9, 0);
  assert.ok(G.apply(s, 0, { type: 'hint', room: 0, have: 0 }));
  assert.equal(G.apply(s, 1, { type: 'hint', room: 0, have: 0 }), false, 'simultaneous request');
  assert.deepEqual(G.view(s, 0).hints, G.view(s, 1).hints);
  assert.ok(G.apply(s, 1, { type: 'hint', room: 0, have: 1 }));
  assert.equal(G.apply(s, 0, { type: 'skip', room: 0 }), false);
  assert.ok(G.apply(s, 0, { type: 'hint', room: 0, have: 2 }));
  assert.equal(G.apply(s, 0, { type: 'hint', room: 0, have: 3 }), false);
  assert.ok(G.apply(s, 0, { type: 'skip', room: 0 }));
  assert.equal(s.phase, 'solved');
  assert.ok(G.apply(s, 1, { type: 'next', room: 0 }));
  assert.equal(G.apply(s, 0, { type: 'next', room: 0 }), false, 'late duplicate');
  assert.deepEqual([s.room, s.hints, s.msg], [1, 0, '']);
});

test('state survives a JSON round trip', () => {
  const s = game(12);
  assert.deepEqual(copy(s), s);
});
