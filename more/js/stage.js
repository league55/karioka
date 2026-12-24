// Draws the picker or the current game into an element. Shared by the real app and dev.html.
import { GAMES } from './games.js';
import { play } from './sound.js';

// bump with every release so browsers don't serve a stale game (also in index.html and main.js)
const V = '6';
const cache = {};
/** Loads games/<id>/game.js, or null while the game does not exist yet. */
export const logic = id => id ? cache[id] ||= import(`../games/${id}/game.js?v=${V}`).catch(e => (console.warn(id, e), delete cache[id], null)) : null;

// which sound, if any, fits the change between two views of a game
function cue(game, a, b, you) {
  if (game === 'cards') {
    const open = v => v.choices.filter(c => c.chapter && c.open).length;
    if (open(b) > open(a)) return 'down';
    if (a.phase === 'ready' && b.phase === 'open') return 'draw';
    if (a.turn !== b.turn) return b.turn === you ? 'turn' : 'discard';
    if (a.card?.id !== b.card?.id) return 'draw';
  }
  if (game === 'words') {
    if (a.phase !== 'over' && b.phase === 'over') return 'round';
    const count = v => v.found.filter(Boolean).length;
    if (count(b) > count(a)) return 'layoff';
    if (JSON.stringify(a.clue) !== JSON.stringify(b.clue)) return b.clue ? 'turn' : 'discard';
    if (a.turnNo !== b.turnNo || a.log.length !== b.log.length) return 'discard';
  }
  if (game === 'escape') {
    if (a.phase !== b.phase || a.room !== b.room) return b.phase === 'solved' ? 'down' : b.phase === 'end' ? 'round' : 'deal';
    if ((b.tries ?? 0) > (a.tries ?? 0)) return 'discard';
    if ((b.hints?.length ?? 0) > (a.hints?.length ?? 0)) return 'layoff';
  }
}

export function stage(root, send) {
  let id, ui = null, queue = Promise.resolve(), last = null;
  async function show(s) {
    if (s.gameId !== id) {
      ui?.destroy?.();
      ui = null;
      id = s.gameId;
      last = null;
      root.className = id ? `g-${id}` : '';
      root.innerHTML = '';
      if (!id) {
        root.innerHTML = `<div class="picker">${GAMES.map(g => `<button data-pick="${g.id}"><b>${g.title}</b>${g.blurb}</button>`).join('')}</div>`;
        root.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => send({ shell: 'pick', id: b.dataset.pick }));
      } else {
        if (!document.querySelector(`link[data-game="${id}"]`))
          document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="games/${id}/style.css?v=${V}" data-game="${id}">`);
        const game = id;
        try {
          const mod = await import(`../games/${id}/ui.js?v=${V}`);
          ui = mod.mount(root, { send: a => send({ game, a }) });
        } catch (e) {
          console.warn(e);
          root.innerHTML = '<p style="text-align:center">This game is not ready yet.</p>';
        }
      }
    }
    if (ui && s.view) {
      ui.update(s.view, { you: s.you, names: s.names });
      try { const sound = last && cue(id, last, s.view, s.you); if (sound) play(sound); } catch (e) { console.warn(e); }
      last = s.view;
    }
  }
  return s => queue = queue.then(() => show(s)).catch(e => console.error(e));
}
