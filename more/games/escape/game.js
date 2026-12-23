// "The Lamp at Juniper Cottage": a split-view escape room. Pure rules, host only.
// Every answer is generated from rnd at newGame, so reading this file spoils nothing.
// In each room one player has the "hands" (the mechanism) and the other the "eyes" (the clues).

/** Optional: a few words of your own, shown at the very end under Nan's letter. */
// TODO(you): write it here. An empty string shows nothing.
export const PERSONAL_NOTE = '';

export const HINTS_PER_ROOM = 3;

// ---------- small helpers ----------

const int = (rnd, n) => Math.floor(rnd() * n);
function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(rnd, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const range = n => Array.from({ length: n }, (_, i) => i);
const permutations = list => list.length < 2 ? [list]
  : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(p => [x, ...p]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isListOf = (a, length, max) => Array.isArray(a) && a.length === length && a.every(x => Number.isInteger(x) && x >= 0 && x < max);
const isPermutation = (a, n) => isListOf(a, n, n) && new Set(a).size === n;

// ---------- room 1: tracks in the snow ----------

// Prints are drawn on a 100x100 canvas: ['e', cx, cy, rx, ry, rotate] or ['p', pathData].
export const ANIMALS = {
  robin: {
    note: 'Robin: three thin toes pointing forward and one pointing back.',
    print: [['p', 'M50 55 L50 15 M50 55 L22 25 M50 55 L78 25 M50 55 L50 88']],
  },
  duck: {
    note: 'Duck: three toes joined by webbing, like a little fan.',
    print: [['p', 'M50 85 L18 30 Q34 42 50 18 Q66 42 82 30 Z']],
  },
  fox: {
    note: 'Fox: four toes and a pad, with a sharp little claw above each toe.',
    print: [['e', 50, 70, 17, 13, 0], ['e', 24, 49, 7, 10, -25], ['e', 41, 35, 7, 10, -8], ['e', 59, 35, 7, 10, 8], ['e', 76, 49, 7, 10, 25],
      ['p', 'M18 34 L15 27 M39 20 L38 12 M61 20 L62 12 M82 34 L85 27']],
  },
  cat: {
    note: 'Cat: four round toes and a pad. Claws tucked away, very polite.',
    print: [['e', 50, 68, 19, 15, 0], ['e', 24, 45, 9, 9, 0], ['e', 41, 29, 9, 9, 0], ['e', 61, 29, 9, 9, 0], ['e', 77, 45, 9, 9, 0]],
  },
  hare: {
    note: 'Hare: two long feet side by side, and two small dots behind them.',
    print: [['e', 32, 35, 9, 26, -8], ['e', 68, 35, 9, 26, 8], ['e', 44, 77, 6, 6, 0], ['e', 56, 87, 6, 6, 0]],
  },
  deer: {
    note: 'Deer: a split hoof, two pointed halves like a broken heart.',
    print: [['p', 'M45 15 Q10 55 30 82 Q45 90 45 70 Z'], ['p', 'M55 15 Q90 55 70 82 Q55 90 55 70 Z']],
  },
};

function makeTracks(rnd) {
  const animals = shuffle(Object.keys(ANIMALS), rnd).slice(0, 4);   // in order of arrival
  const shown = shuffle(range(4), rnd);                             // order along the path
  return {
    wheels: shuffle(Object.keys(ANIMALS), rnd),
    // the earliest visitor's print has gathered the most snow
    tracks: shown.map(i => ({ flakes: 4 - i, print: ANIMALS[animals[i]].print })),
    solution: animals,
  };
}

// ---------- room 2: the spice shelf ----------

export const SPICES = ['Cinnamon', 'Ginger', 'Clove', 'Nutmeg', 'Star anise'];
export const LIDS = ['red', 'green', 'blue', 'gold', 'plum'];
export const TAGS = ['♥', '★', '☾', '♣', '☀'];

/** Does a left-to-right row of spices satisfy this rule? */
export function obeys(rule, row) {
  const a = row.indexOf(rule.a), b = row.indexOf(rule.b);
  if (rule.kind === 'left') return a < b;
  if (rule.kind === 'beside') return Math.abs(a - b) === 1;
  if (rule.kind === 'apart') return Math.abs(a - b) > 1;
  return a === 0 || a === row.length - 1; // 'end'
}

const ruleText = r => ({
  left: `${r.a} stands somewhere to the left of ${r.b}.`,
  beside: `${r.a} and ${r.b} are neighbours.`,
  apart: `${r.a} and ${r.b} must not touch.`,
  end: `${r.a} is at one end of the shelf.`,
})[r.kind];

function makeRules(solution, rnd) {
  const all = [];
  for (const a of SPICES) {
    all.push({ kind: 'end', a });
    for (const b of SPICES) if (a !== b) all.push({ kind: 'left', a, b }, { kind: 'beside', a, b }, { kind: 'apart', a, b });
  }
  const rows = permutations(SPICES);
  const fits = rules => rows.filter(row => rules.every(r => obeys(r, row))).length;
  let rules = [], left = rows.length;
  for (const rule of shuffle(all.filter(r => obeys(r, solution)), rnd)) {
    const n = fits([...rules, rule]);
    if (n < left) { rules.push(rule); left = n; }
    if (left === 1) break;
  }
  for (const rule of [...rules]) {
    const without = rules.filter(r => r !== rule);
    if (fits(without) === 1) rules = without;
  }
  return rules;
}

function makeSpices(rnd) {
  const lids = shuffle(LIDS, rnd), tags = shuffle(TAGS, rnd);
  const jars = range(5).map(i => ({ lid: lids[i], tag: tags[i] }));   // shelf as found
  const holds = shuffle(SPICES, rnd);                                 // what is inside jar i
  const solution = shuffle(SPICES, rnd);
  const byLid = new Set(shuffle(SPICES, rnd).slice(0, 3));            // three are known by lid, two by tag
  const labels = shuffle(SPICES, rnd).map(spice => {
    const jar = jars[holds.indexOf(spice)];
    return byLid.has(spice) ? { spice, lid: jar.lid } : { spice, tag: jar.tag };
  });
  const rules = makeRules(solution, rnd);
  return { jars, labels, rules, text: rules.map(ruleText), solution: solution.map(s => holds.indexOf(s)) };
}

// ---------- room 3: the handbells ----------

export const MARKS = ['🍒', '❄️', '🕊️'];
export const EFFECTS = {
  twice: 'ring that note twice',
  silent: 'do not ring it at all',
  higher: 'ring the next smaller bell instead',
};

export function playedNotes(score, meaning) {
  return score.flatMap(({ note, mark }) => {
    const effect = meaning[mark];
    if (effect === 'twice') return [note, note];
    if (effect === 'silent') return [];
    return [effect === 'higher' ? note + 1 : note];
  });
}

function makeBells(rnd) {
  const sizes = shuffle(range(6), rnd);      // sizes[i]: pitch of the i-th bell, 0 = biggest and lowest
  const effects = shuffle(Object.keys(EFFECTS), rnd);
  const meaning = Object.fromEntries(MARKS.map((m, i) => [m, effects[i]]));
  const marked = shuffle(range(7), rnd).slice(0, 3);
  const score = range(7).map(i => {
    const mark = MARKS[marked.indexOf(i)] || '';
    return { note: int(rnd, meaning[mark] === 'higher' ? 5 : 6), mark };
  });
  return { sizes, meaning, score, solution: playedNotes(score, meaning).map(n => sizes.indexOf(n)) };
}

// ---------- room 4: the creaky attic ----------

export const SIDE = 5;
const THINGS = ['🧸', '🪞', '🎻', '🧺', '🪑'];
export const neighbours = cell => {
  const r = Math.floor(cell / SIDE), c = cell % SIDE;
  return [r > 0 && cell - SIDE, r < SIDE - 1 && cell + SIDE, c > 0 && cell - 1, c < SIDE - 1 && cell + 1].filter(x => x !== false);
};
export const rotate = (cell, turns) => {
  let r = Math.floor(cell / SIDE), c = cell % SIDE;
  for (let i = 0; i < turns; i++) [r, c] = [c, SIDE - 1 - r];
  return r * SIDE + c;
};

function wander(start, rnd) {
  for (;;) {
    const path = [start];
    while (path.length < 14) {
      const here = path[path.length - 1];
      if (here < SIDE && path.length >= 8) return path;
      // never brush against an earlier step, so there is no shortcut
      const next = neighbours(here).filter(n => !path.includes(n) && neighbours(n).every(m => m === here || !path.includes(m)));
      if (!next.length) break;
      path.push(next[int(rnd, next.length)]);
    }
  }
}

function makeAttic(rnd) {
  const start = SIDE * (SIDE - 1) + int(rnd, SIDE);
  const path = wander(start, rnd);
  const free = shuffle(range(SIDE * SIDE).filter(c => !path.includes(c)), rnd);
  const things = THINGS.map((icon, i) => ({ icon, cell: free[i] }));
  const beside = new Set(path.flatMap(neighbours));
  const creaks = free.slice(THINGS.length).filter(c => beside.has(c) || rnd() < .6);
  return { start, trunk: path[path.length - 1], things, creaks, turns: 1 + int(rnd, 3), solution: path };
}

/** 0 if the walk reaches the trunk quietly, otherwise the number of the step that went wrong. */
function walk(p, cells) {
  const blocked = new Set([...p.creaks, ...p.things.map(t => t.cell)]);
  let here = p.start;
  for (let i = 1; i < cells.length; i++) {
    if (!neighbours(here).includes(cells[i]) || blocked.has(cells[i])) return i;
    here = cells[i];
  }
  return here === p.trunk ? 0 : cells.length;
}

// ---------- room 5: the clock and the tree ----------

export const ORNAMENTS = {
  red: { name: 'red bauble', minutes: 10 },
  blue: { name: 'blue bauble', minutes: 25 },
  star: { name: 'gold star', minutes: -5 },
  cane: { name: 'candy cane', minutes: 60 },
};

export function clockAfter(stopped, ornaments, rules) {
  let t = (stopped.h % 12) * 60 + stopped.m;
  for (const o of ornaments) if (o.tier > 0) t += rules.find(r => r.kind === o.kind)?.minutes ?? 0;
  t = ((t % 720) + 720) % 720;
  return { h: Math.floor(t / 60) || 12, m: t % 60 };
}

function makeClock(rnd) {
  // tier 0 is the very top of the tree; 1..3 are the branches that count
  const ornaments = [];
  for (const kind of Object.keys(ORNAMENTS)) {
    const counted = 1 + int(rnd, 3);
    for (let i = 0; i < counted; i++) ornaments.push({ kind, tier: 1 + int(rnd, 3) });
  }
  const tops = shuffle(Object.keys(ORNAMENTS), rnd).slice(0, 2);
  for (const kind of tops) ornaments.push({ kind, tier: 0 });
  const rules = shuffle(Object.entries(ORNAMENTS), rnd).map(([kind, o]) => ({ kind, minutes: o.minutes }));
  const stopped = { h: 1 + int(rnd, 12), m: 5 * int(rnd, 12) };
  return { stopped, ornaments: shuffle(ornaments, rnd), rules, solution: clockAfter(stopped, ornaments, rules) };
}

const clockText = r => {
  const amount = Math.abs(r.minutes) === 60 ? 'one hour' : `${Math.abs(r.minutes)} minutes`;
  return `For every ${ORNAMENTS[r.kind].name}, turn the hands ${r.minutes < 0 ? 'back' : 'forward'} ${amount}.`;
};

// ---------- the story ----------

export const ROOMS = [
  {
    key: 'tracks', title: 'The Porch', make: makeTracks,
    story: 'Snow to your knees, and the door of Juniper Cottage is shut fast. Four brass wheels sit under the knocker, and something has been walking about the porch.',
    hands: 'Turn the four wheels, left to right, and try the door.',
    eyes: "You found Nan's nature notebook in the letterbox. You cannot see the porch from here.",
    hints: [
      'Each of you has half. One can see the prints, the other knows whose prints they are.',
      'Describe every print slowly: how many toes, what shape, anything pointed. Count the snowflakes on each one too.',
      'The wheels go in order of arrival, first visitor on the left. Fresh snow keeps filling a print, so more flakes means older.',
    ],
    done: 'Clunk. The door swings in on the smell of oranges and woodsmoke.',
  },
  {
    key: 'spices', title: 'The Kitchen', make: makeSpices,
    story: 'The pantry is locked until the spice shelf is put back the way Nan likes it. Her labels have all washed off.',
    hands: 'Tap one jar, then another, to swap them. When the shelf looks right, shut the pantry door.',
    eyes: "Nan's recipe card is stuck to the kettle. The shelf is across the room, out of your sight.",
    hints: [
      'Some spices are known by their lid, others by the little sign on their tag. Ask about both.',
      'Work out the order of the spice names first, then turn each name into a jar.',
      'Draw five blanks. Start with the rule that leaves the fewest places, such as an end or two neighbours.',
    ],
    done: 'The pantry pops open. Inside: a tin of shortbread and a small iron key.',
  },
  {
    key: 'bells', title: 'The Parlour', make: makeBells,
    story: "Six handbells wait beside the mantel. Nan's carol box will only open if it hears her tune.",
    hands: 'Ring the bells in order, then offer your tune to the box. The stitched sampler above them may matter to someone.',
    eyes: 'A page of music is tucked in your chair. You have no bells, and no idea what the little marks mean.',
    hints: [
      'The bigger the bell, the lower the note. The bottom line of the music is the biggest bell.',
      'Ask what is stitched on the sampler: it explains the marks beside the notes.',
      'Write out the tune with every mark already applied, then call it out one bell at a time, like "second biggest".',
    ],
    done: 'The box plays your tune back, a little better than you did, and lifts its lid on a paper star map.',
  },
  {
    key: 'attic', title: 'The Attic', make: makeAttic,
    story: 'The star for the tree is in the old trunk. Between you and it: loose floorboards, and one very light-sleeping cat.',
    hands: 'Tap your way from the door to the trunk, one board at a time, then tiptoe.',
    eyes: "Grandpa once drew every creaky board on a plan. He didn't mark the door, and he wasn't particular about which way up he held it.",
    hints: [
      'The furniture is on both pictures. Use it to find out how they line up.',
      'The plan is turned compared with the room. Name two or three objects and where they sit beside each other.',
      'Agree which plan edge is the door wall. Then guide one step at a time, naming a nearby object to check.',
    ],
    done: 'Not one creak. The cat opens one eye, approves, and you lift the star out of the trunk.',
  },
  {
    key: 'clock', title: 'The Window', make: makeClock,
    story: "The star is on the tree. One thing is left: the old clock has stopped, and Nan's lamp lights itself only when the clock shows the right time.",
    hands: 'Set the clock, then wind it.',
    eyes: "Nan's last note was behind the star. The tree and clock are around the corner from your armchair.",
    hints: [
      'Ask where the clock stopped, and ask for a careful count of the tree.',
      'Read the note to the very end: not every decoration counts.',
      'Count one kind at a time, skipping the very top. Add up all the minutes first, then move the hands once.',
    ],
    done: 'The clock strikes, and the lamp in the window blooms gold.',
  },
];

const INTRO = [
  "Christmas Eve. The last bus has gone, the snow hasn't stopped, and you two have walked up the lane to Juniper Cottage, where Nan Juniper promised supper and a fire.",
  'A note on the gate reads: "Gone to take soup to the neighbours. Let yourselves in. You will manage it if you talk to each other. — N."',
  'In every room one of you sees the locks and the other sees the clues. Neither can do it alone, so tell each other everything, and no showing your screen.',
];

const ending = names => [
  `Across the valley, someone sees the lamp and waves. Ten minutes later Nan stamps in, snow on her hat, and finds the kettle on and the two of you by the fire.`,
  `"Dear ${names[0]} and ${names[1]}," says the card under your plates. "The locks were never much of a lock. I only wanted an evening where you had to listen to each other, and you did it beautifully."`,
  '"Stay as long as the snow does. Happy Christmas."',
];

// ---------- game ----------

export function newGame(names, rnd = Math.random) {
  return {
    names: [...names],
    first: int(rnd, 2), // who has the hands in the first room
    phase: 'intro',
    room: 0,
    puzzles: ROOMS.map(r => r.make(rnd)),
    hints: 0,
    tries: 0,
    msg: '',
    stats: { tries: 0, hints: 0, skipped: 0 },
  };
}

const handsIn = s => (s.first + s.room) % 2;

const MISSES = {
  tracks: 'The knocker rattles, but the door stays shut.',
  spices: 'The pantry door bounces open again. Something on the shelf is out of place.',
  bells: 'The box listens politely, and stays closed.',
  clock: 'Tick… tock… nothing. That is not the hour.',
};

/** Returns null if the answer has the wrong shape, else whether it solves the room ('' or the complaint). */
function judge(key, p, answer) {
  if (key === 'tracks') {
    if (!Array.isArray(answer) || answer.length !== 4 || !answer.every(a => p.wheels.includes(a))) return null;
  } else if (key === 'spices') {
    if (!isPermutation(answer, 5)) return null;
    // accept any shelf that obeys Nan's card, judged by what is inside each jar
  } else if (key === 'bells') {
    if (!Array.isArray(answer) || answer.length < 1 || answer.length > 12 || !isListOf(answer, answer.length, 6)) return null;
  } else if (key === 'attic') {
    if (!Array.isArray(answer) || answer.length < 1 || answer.length > 25 || !isListOf(answer, answer.length, SIDE * SIDE) || answer[0] !== p.start) return null;
    const step = walk(p, answer);
    if (!step) return '';
    return step === answer.length && walk({ ...p, trunk: answer[answer.length - 1] }, answer) === 0
      ? "All quiet so far, but you haven't reached the trunk."
      : `CREAK! Step ${step} woke the cat. Back to the door you go.`;
  } else {
    const { h, m } = answer || {};
    if (!Number.isInteger(h) || h < 1 || h > 12 || !Number.isInteger(m) || m < 0 || m > 55 || m % 5) return null;
    return same({ h, m }, p.solution) ? '' : MISSES.clock;
  }
  return same(answer, p.solution) ? '' : MISSES[key];
}

function finishRoom(s, message) {
  s.phase = 'solved';
  s.msg = message;
}

export function apply(s, who, action) {
  if ((who !== 0 && who !== 1) || !action || typeof action !== 'object') return false;
  const { type } = action;
  // every move names the room it was made in, so a late message cannot act on the next one
  if (action.room !== s.room) return false;
  if (type === 'begin') {
    if (s.phase !== 'intro') return false;
    s.phase = 'room';
    return true;
  }
  if (type === 'next') {
    if (s.phase !== 'solved') return false;
    if (s.room === ROOMS.length - 1) s.phase = 'end';
    else {
      s.room++;
      s.phase = 'room';
      s.hints = s.tries = 0;
    }
    s.msg = '';
    return true;
  }
  if (s.phase !== 'room') return false;
  const { key, done } = ROOMS[s.room];
  if (type === 'hint') {
    // 'have' stops two people asking at once from spending two hints
    if (s.hints >= HINTS_PER_ROOM || action.have !== s.hints) return false;
    s.hints++;
    s.stats.hints++;
    return true;
  }
  if (type === 'skip') {
    if (s.hints < HINTS_PER_ROOM) return false;
    s.stats.skipped++;
    finishRoom(s, `Nan's spare key was under the mat all along. ${done}`);
    return true;
  }
  if (type === 'try') {
    if (who !== handsIn(s)) return false;
    const verdict = judge(key, s.puzzles[s.room], action.answer);
    if (verdict === null) return false;
    s.tries++;
    s.stats.tries++;
    if (verdict) s.msg = verdict;
    else finishRoom(s, done);
    return true;
  }
  return false;
}

// What each side of each puzzle is allowed to see. Never include `solution`.
const SIGHT = {
  tracks: {
    hands: p => ({ wheels: p.wheels, tracks: p.tracks }),
    eyes: () => ({
      notes: Object.values(ANIMALS).map(a => a.note),
      margin: 'Snow keeps falling into a footprint, so the oldest is the fullest. The door remembers its visitors in the order they came.',
    }),
  },
  spices: {
    hands: p => ({ jars: p.jars }),
    eyes: p => ({ labels: p.labels, rules: p.text }),
  },
  bells: {
    hands: p => ({ sizes: p.sizes, sampler: MARKS.map(m => ({ mark: m, means: EFFECTS[p.meaning[m]] })) }),
    eyes: p => ({ score: p.score }),
  },
  attic: {
    hands: p => ({ side: SIDE, start: p.start, trunk: p.trunk, things: p.things }),
    eyes: p => ({
      side: SIDE,
      things: p.things.map(t => ({ icon: t.icon, cell: rotate(t.cell, p.turns) })),
      creaks: p.creaks.map(c => rotate(c, p.turns)).sort((a, b) => a - b),
    }),
  },
  clock: {
    hands: p => ({ stopped: p.stopped, ornaments: p.ornaments }),
    eyes: p => ({
      rules: p.rules.map(clockText),
      margin: 'Start from where the hands stopped. Whatever hangs at the very top of the tree belongs to the angels, so leave it out.',
    }),
  },
};

export function view(s, who) {
  const base = { phase: s.phase, room: s.room, rooms: ROOMS.length };
  if (s.phase === 'intro') return { ...base, story: INTRO };
  if (s.phase === 'end') {
    return { ...base, story: ending(s.names), note: PERSONAL_NOTE, stats: { ...s.stats } };
  }
  const room = ROOMS[s.room];
  const role = who === handsIn(s) ? 'hands' : 'eyes';
  const common = { ...base, key: room.key, title: room.title, role };
  if (s.phase === 'solved') return { ...common, msg: s.msg };
  return {
    ...common,
    story: room.story,
    task: room[role],
    data: SIGHT[room.key][role](s.puzzles[s.room]),
    hints: room.hints.slice(0, s.hints),
    hintsMax: HINTS_PER_ROOM,
    tries: s.tries,
    msg: s.msg,
  };
}
