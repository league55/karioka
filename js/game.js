// Authoritative game state. Only the host runs apply().
import { ROUNDS, HAND_SIZE, deck, findDown, layOff, points } from './rules.js';

function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newGame(names) {
  const g = { v: 0, round: 0, players: names.map(name => ({ name, scores: [] })) };
  deal(g);
  return g;
}

function deal(g) {
  g.stock = shuffle(deck());
  for (const p of g.players) Object.assign(p, { hand: g.stock.splice(0, HAND_SIZE), downAt: null, ready: false });
  g.discard = [g.stock.pop()];
  g.melds = [];
  g.turn = g.round % 2;
  g.turnNo = 1;
  g.drawn = false;
  g.phase = 'play';
}

function endRound(g, winner) {
  for (const p of g.players) p.scores.push(p.hand.reduce((n, c) => n + points(c), 0));
  g.winner = winner;
  g.phase = g.round === ROUNDS.length - 1 ? 'over' : 'roundEnd';
}

/** Mutates g. Returns true if the action was legal. */
export function apply(g, who, a) {
  const me = g.players[who];
  if (a.type === 'next' && g.phase === 'roundEnd') {
    me.ready = true;
    if (g.players.every(p => p.ready)) { g.round++; deal(g); }
  } else if (a.type === 'rematch' && g.phase === 'over') {
    Object.assign(g, newGame(g.players.map(p => p.name)), { v: g.v });
  } else {
    if (g.phase !== 'play' || g.turn !== who) return false;
    if (a.type === 'draw') {
      if (g.drawn) return false;
      if (a.from === 'discard') {
        if (!g.discard.length) return false;
        me.hand.push(g.discard.pop());
      } else {
        if (!g.stock.length) g.stock = shuffle(g.discard.splice(0, g.discard.length - 1));
        if (!g.stock.length) return false;
        me.hand.push(g.stock.pop());
      }
      g.drawn = true;
    } else {
      if (!g.drawn) return false;
      const card = me.hand.find(c => c.id === a.card);
      const remove = ids => { me.hand = me.hand.filter(c => !ids.includes(c.id)); };
      if (a.type === 'goDown') {
        if (me.downAt !== null) return false;
        const groups = findDown(me.hand, g.round);
        if (!groups) return false;
        for (const m of groups) g.melds.push({ ...m, id: g.melds.length, owner: who });
        remove(groups.flatMap(m => m.cards.map(c => c.id)));
        me.downAt = g.turnNo;
      } else if (a.type === 'layoff') {
        if (!card || me.downAt === null || me.downAt === g.turnNo) return false;
        const i = g.melds.findIndex(m => m.id === a.meld);
        const next = i >= 0 && layOff(g.melds[i], card, a.end);
        if (!next) return false;
        g.melds[i] = next;
        remove([card.id]);
      } else if (a.type === 'discard') {
        if (!card) return false;
        remove([card.id]);
        g.discard.push(card);
        g.turn = 1 - who;
        g.turnNo++;
        g.drawn = false;
      } else return false;
      if (!me.hand.length) endRound(g, who);
    }
  }
  g.v++;
  return true;
}

/** What player `who` is allowed to see. */
export function view(g, who) {
  const { stock, discard, players, ...rest } = g;
  return {
    ...rest,
    you: who,
    stockCount: stock.length,
    top: discard[discard.length - 1] || null,
    players: players.map((p, i) => {
      const { hand, ...pub } = p;
      return { ...pub, count: hand.length, ...(i === who ? { hand } : {}) };
    }),
  };
}
