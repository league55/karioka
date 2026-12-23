// Draws the picker or the current game into an element. Shared by the real app and dev.html.
import { GAMES } from './games.js';

// bump with every release so browsers don't serve a stale game (also in index.html and main.js)
const V = '4';
const cache = {};
/** Loads games/<id>/game.js, or null while the game does not exist yet. */
export const logic = id => id ? cache[id] ||= import(`../games/${id}/game.js?v=${V}`).catch(e => (console.warn(id, e), delete cache[id], null)) : null;

export function stage(root, send) {
  let id, ui = null, queue = Promise.resolve();
  async function show(s) {
    if (s.gameId !== id) {
      ui?.destroy?.();
      ui = null;
      id = s.gameId;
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
    if (ui && s.view) ui.update(s.view, { you: s.you, names: s.names });
  }
  return s => queue = queue.then(() => show(s)).catch(e => console.error(e));
}
