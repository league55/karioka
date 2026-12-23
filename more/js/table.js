// The authoritative shell state around whichever game is open. Pure, host only.
export const newTable = names => ({ v: 0, names, gameId: null, games: {} });

/** msg: {shell:'pick'|'restart', id?} or {game: id, a: action}. mod is the module of the target game. */
export function applyTable(t, who, msg, mod) {
  if (msg.shell === 'pick') {
    t.gameId = msg.id;
    if (msg.id && mod && !t.games[msg.id]) t.games[msg.id] = mod.newGame(t.names);
  } else if (msg.shell === 'restart') {
    if (!t.gameId || !mod) return false;
    t.games[t.gameId] = mod.newGame(t.names);
  } else if (!mod || msg.game !== t.gameId || !mod.apply(t.games[t.gameId], who, msg.a)) return false;
  t.v++;
  return true;
}

export const viewTable = (t, who, mod) => ({
  v: t.v, names: t.names, you: who, gameId: t.gameId,
  view: t.gameId && mod ? mod.view(t.games[t.gameId], who) : null,
});
