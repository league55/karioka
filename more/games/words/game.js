// Hearthside Whispers: rules. Pure, runs on the host (ui.js also borrows clueProblem, which holds no secrets).
import { WORDS } from './words.js';

// The difficulty dial. Each card gets a mark on both keys: g = gift, c = lump of coal, s = plain snow.
// The first letter is player 0's key, the second player 1's. Must add up to 25.
export const PAIRS = { gg: 3, gs: 4, sg: 4, gc: 1, cg: 1, cc: 1, cs: 1, sc: 1, ss: 9 };
export const CANDLES = 9;
export const MAX_NUMBER = 8;
const GIFTS = Object.entries(PAIRS).reduce((sum, [pair, n]) => sum + (pair.includes('g') ? n : 0), 0);

const shuffle = (list, rnd) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export function newGame(names, rnd = Math.random) {
  const marks = shuffle(Object.entries(PAIRS).flatMap(([pair, n]) => Array(n).fill(pair)), rnd);
  return {
    id: Math.floor(rnd() * 1e9),
    names: [...names],
    words: shuffle(WORDS, rnd).slice(0, marks.length),
    keys: [0, 1].map(p => marks.map(m => m[p])),
    found: marks.map(() => false),
    snow: [[], []], // by guesser: cards that turned out to be nothing for them
    candles: CANDLES,
    turnNo: 1,
    giver: rnd() < 0.5 ? 0 : 1,
    phase: 'clue', // clue -> guess -> clue ... -> ember -> over
    clue: null,
    hits: 0,
    result: null, // won | coal | ember
    log: [],
  };
}

// The house rule for "too close": the same word with a common ending, or one word
// of 4+ letters sitting inside the other. Stricter or looser is a matter of taste.
const tooClose = (a, b) => {
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short === long || short.replace(/y$/, 'ies') === long) return true;
  if (long.startsWith(short) && /^(s|es|d|ed|r|er|ing|y)$/.test(long.slice(short.length))) return true;
  return short.length >= 4 && long.includes(short);
};

/** Why `word` may not be used as a clue, or null if it is fine. */
export function clueProblem(word, words, found) {
  if (typeof word !== 'string' || !word.trim()) return 'Type a clue word first';
  const w = word.trim().toLowerCase();
  if (w.length > 24 || !/^\p{L}+(?:['’-]\p{L}+)*$/u.test(w)) return 'One word only, letters please';
  const clash = words.find((card, i) => !found[i] && tooClose(card.toLowerCase(), w));
  return clash ? `Too close to “${clash}” on the table` : null;
}

/** Cards that `seeker` still has to find. Their partner's key says which. */
const unfound = (s, seeker) => s.keys[1 - seeker].filter((m, i) => m === 'g' && !s.found[i]).length;
const allFound = s => !unfound(s, 0) && !unfound(s, 1);

const finish = (s, result) => Object.assign(s, { phase: 'over', result, clue: null });

function endTurn(s) {
  s.candles--;
  s.turnNo++;
  s.clue = null;
  s.hits = 0;
  if (!s.candles) { s.phase = 'ember'; s.log.push({ type: 'ember' }); return; }
  // swap roles, unless the next giver's key has nothing left to hint at
  if (unfound(s, s.giver)) s.giver = 1 - s.giver;
  s.phase = 'clue';
}

function reveal(s, who, i) {
  const mark = s.keys[1 - who][i];
  s.log.push({ type: 'guess', who, i, mark });
  if (mark === 'c') return finish(s, 'coal');
  if (mark === 'g') {
    s.found[i] = true;
    s.hits++;
    if (allFound(s)) finish(s, 'won');
    else if (s.phase === 'guess' && !unfound(s, who)) endTurn(s);
    return;
  }
  s.snow[who].push(i);
  if (s.phase === 'ember') finish(s, 'ember');
  else endTurn(s);
}

export function apply(s, who, action) {
  if ((who !== 0 && who !== 1) || !action || action.turn !== s.turnNo) return false;
  if (s.phase === 'over') {
    if (action.type !== 'again') return false;
    // turn numbers keep climbing so a move stuck in the network can't land in the new round
    Object.assign(s, newGame(s.names), { turnNo: s.turnNo + 1 });
    return true;
  }
  if (action.type === 'clue') {
    const { word, n } = action;
    if (s.phase !== 'clue' || who !== s.giver || !Number.isInteger(n) || n < 1 || n > MAX_NUMBER) return false;
    if (clueProblem(word, s.words, s.found)) return false;
    s.clue = { word: word.trim(), n };
    s.phase = 'guess';
    s.log.push({ type: 'clue', who, word: s.clue.word, n });
    return true;
  }
  if (action.type === 'guess') {
    const { i } = action;
    const may = s.phase === 'ember' ? unfound(s, who) > 0 : s.phase === 'guess' && who !== s.giver;
    if (!may || !Number.isInteger(i) || i < 0 || i >= s.words.length || s.found[i] || s.snow[who].includes(i)) return false;
    reveal(s, who, i);
    return true;
  }
  if (action.type === 'stop') {
    if (s.phase !== 'guess' || who === s.giver || !s.hits) return false;
    endTurn(s);
    return true;
  }
  return false;
}

export function view(s, who) {
  const { id, words, found, candles, turnNo, giver, phase, clue, hits, result, log } = s;
  return {
    id, words, found, candles, turnNo, giver, phase, clue, hits, result, log,
    myKey: s.keys[who],
    theirKey: phase === 'over' ? s.keys[1 - who] : null,
    snowedMe: s.snow[who],
    snowedThem: s.snow[1 - who],
    left: GIFTS - found.filter(Boolean).length, // from public facts only
    canSeek: phase === 'ember' && unfound(s, who) > 0,
  };
}
