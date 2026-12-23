import { clueProblem, CANDLES, MAX_NUMBER } from './game.js';

const svg = (cls, body) => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICON = {
  g: svg('gift', '<path fill="currentColor" d="M3 10h8v11H5a2 2 0 0 1-2-2zm10 0h8v9a2 2 0 0 1-2 2h-6zM2 6h9v3H2zm11 0h9v3h-9z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M12 6C9 0 3 4 9 6m3 0c3-6 9-2 3 0"/>'),
  c: svg('coal', '<path fill="currentColor" d="M5 9l5-5 7 2 4 7-4 7-9 1-5-6z"/><path fill="none" stroke="#fff6" stroke-width="1.5" d="M10 4l1 7-6-2m6 2l6-5m-6 5l5 9"/>'),
  s: svg('flake', '<path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 3v18M4 7.5l16 9M4 16.5l16-9M9 4l3 2 3-2M9 20l3-2 3 2"/>'),
};
const CANDLE = '<svg class="candle" viewBox="0 0 16 36" aria-hidden="true"><path class="flame" d="M8 1c4 5 4 10 0 10S4 6 8 1z"/><path class="wick" d="M8 10v4"/><rect class="wax" x="3" y="13" width="10" height="22" rx="2"/></svg>';
const MARK_NAME = { g: 'gift', c: 'coal', s: 'plain snow' };

const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function mount(root, { send }) {
  root.innerHTML = `
    <div class="hw">
      <div class="board">
      <div class="top">
        <h2>Hearthside Whispers</h2>
        <div class="candles" role="img">${CANDLE.repeat(CANDLES)}</div>
        <p class="left"></p>
      </div>
      <p class="status" aria-live="polite"></p>
      <div class="grid" role="group" aria-label="Word cards"></div>
      <p class="legend"></p>
      </div>
      <div class="side">
      <div class="panel dock">
        <form class="clue-form" autocomplete="off">
          <input class="word" maxlength="24" placeholder="One-word clue" aria-label="Clue word" enterkeyhint="done" autocapitalize="off" spellcheck="false">
          <div class="stepper">
            <span>for</span>
            <button type="button" class="step" data-d="-1" aria-label="Fewer">−</button>
            <b class="num" aria-live="polite">1</b>
            <button type="button" class="step" data-d="1" aria-label="More">+</button>
            <span>cards</span>
          </div>
          <p class="problem" role="alert"></p>
          <button class="btn red whisper"></button>
        </form>
        <div class="guess-box">
          <p class="clue-show"></p>
          <div class="row">
            <button type="button" class="btn green open"></button>
            <button type="button" class="btn stop">Enough for now</button>
          </div>
        </div>
        <div class="wait-box"></div>
        <div class="over-box">
          <h2></h2><p></p>
          <button type="button" class="btn red again">Play again</button>
        </div>
      </div>
      <ol class="log" aria-label="Clues so far"></ol>
      <details class="rules">
        <summary>How to play</summary>
        <p>You two share 25 cards. Each of you has a secret key that only you can see. It shows <b>8 gifts</b> your partner has to find and <b>3 lumps of coal</b> they must not touch. Your partner's key is different.</p>
        <p>Take turns. The whisperer gives <b>one word</b> and a number: how many gifts it points to. The listener opens cards one at a time, as many as they dare, then says “enough”.</p>
        <p>A gift: carry on. Plain snow: the turn is over. Coal: the evening is over.</p>
        <p>Every turn burns one of ${CANDLES} candles. When all are out, you may still open gifts with no new clues, but a single mistake ends the game.</p>
        <p>Please do not spell it out, gesture, or wink at cards. Faces on the video call should give nothing away.</p>
      </details>
      </div>
    </div>`;

  const $ = s => root.querySelector(s);
  const grid = $('.grid'), input = $('.word');
  let view = null, me = 0, names = [], gameId = null;
  let picked = null, number = 1, armed = false, waiting = null, timer = 0;

  // Only touch the DOM when the content changes, so repeated updates are invisible.
  const html = new Map();
  const set = (el, markup) => { if (html.get(el) !== markup) { html.set(el, markup); el.innerHTML = markup; } };
  const show = (el, on) => { el.hidden = !on; };

  const stamp = v => `${v.id}:${v.turnNo}:${v.log.length}`;
  function act(action) {
    send({ ...action, turn: view.turnNo });
    // the network resends by itself; this only guards against double taps
    waiting = stamp(view);
    clearTimeout(timer);
    timer = setTimeout(() => { waiting = null; render(); }, 6000);
    render();
  }

  const canOpen = i => {
    const v = view;
    const mayGuess = v.phase === 'guess' ? v.giver !== me : v.phase === 'ember' && v.canSeek;
    return mayGuess && !v.found[i] && !v.snowedMe.includes(i);
  };

  function renderCards() {
    const v = view, over = v.phase === 'over';
    if (grid.children.length !== v.words.length)
      grid.innerHTML = v.words.map((_, i) => `<button type="button" class="card" data-i="${i}"></button>`).join('');
    [...grid.children].forEach((card, i) => {
      const mine = v.myKey[i], theirs = v.theirKey?.[i];
      const found = v.found[i];
      const last = [...v.log].reverse().find(e => e.type === 'guess');
      const burnt = over && v.result === 'coal' && last?.i === i;
      card.classList.toggle('g', mine === 'g');
      card.classList.toggle('c', mine === 'c');
      card.classList.toggle('s', mine === 's');
      card.classList.toggle('found', found);
      card.classList.toggle('burnt', burnt);
      card.classList.toggle('can', canOpen(i));
      card.classList.toggle('picked', picked === i);
      card.setAttribute('aria-pressed', picked === i);
      card.disabled = !canOpen(i) || !!waiting;
      const snowMine = v.snowedMe.includes(i) && !found && !over, snowTheirs = v.snowedThem.includes(i) && !found && !over;
      set(card, `<span class="mark">${found ? ICON.g : ICON[mine]}</span>
        <span class="label">${esc(v.words[i])}</span>
        ${theirs ? `<span class="theirs ${theirs}" title="Partner's key">${ICON[theirs]}</span>` : ''}
        ${snowMine ? '<span class="snowed me">not yours</span>' : ''}
        ${snowTheirs ? '<span class="snowed them">they tried</span>' : ''}`);
      card.setAttribute('aria-label', [
        v.words[i], found ? 'found' : `on your key: ${MARK_NAME[mine]}`,
        theirs && `on their key: ${MARK_NAME[theirs]}`,
        snowMine && 'you found only snow here', snowTheirs && 'your partner found only snow here',
      ].filter(Boolean).join(', '));
    });
  }

  function render() {
    const v = view;
    if (!v) return;
    const partner = esc(names[1 - me] || 'your partner');
    const iGive = v.phase === 'clue' && v.giver === me;
    const iGuess = v.phase === 'guess' && v.giver !== me;
    const over = v.phase === 'over';

    [...$('.candles').children].forEach((c, i) => c.classList.toggle('out', i >= v.candles));
    $('.candles').setAttribute('aria-label', `${v.candles} of ${CANDLES} candles still burning`);
    set($('.left'), `<b>${v.left}</b> gift${v.left === 1 ? '' : 's'} still hidden · <b>${v.candles}</b> candle${v.candles === 1 ? '' : 's'}`);

    set($('.status'), over ? 'Both keys are on the table now.'
      : v.phase === 'ember' ? (v.canSeek ? 'The last ember: open only what you are sure of.' : `The last ember: ${partner} is still searching.`)
      : iGive ? 'Your turn to whisper a clue.'
      : v.phase === 'clue' ? `${partner} is thinking of a clue…`
      : iGuess ? 'Your turn to listen and open cards.'
      : `${partner} is opening cards…`);

    renderCards();
    set($('.legend'), over
      ? `Big colour: your key. Small corner mark: ${partner}’s key.`
      : `Colours are <b>your secret key</b>, the cards ${partner} must find:
         <span class="chip g">${ICON.g} gift</span> <span class="chip c">${ICON.c} coal</span> <span class="chip s">${ICON.s} snow</span>`);

    show($('.clue-form'), iGive);
    show($('.guess-box'), iGuess || (v.phase === 'ember' && v.canSeek));
    show($('.wait-box'), !over && !iGive && !iGuess && !(v.phase === 'ember' && v.canSeek));
    show($('.over-box'), over);

    if (iGive) {
      $('.num').textContent = number;
      const word = input.value.trim();
      const problem = word ? clueProblem(word, v.words, v.found) : null;
      set($('.problem'), problem ? esc(problem) : '');
      const button = $('.whisper');
      button.disabled = !word || !!problem || !!waiting;
      button.textContent = waiting ? 'Sending…' : armed ? `Yes, send “${word}” · ${number}` : 'Whisper it';
      button.classList.toggle('green', armed);
      button.classList.toggle('red', !armed);
    }

    const bigClue = v.clue ? `<b>${esc(v.clue.word)}</b><i>${v.clue.n}</i>` : '';
    if (v.phase === 'ember' || iGuess) {
      set($('.clue-show'), v.phase === 'ember' ? 'No more clues. Trust your memory.' : `${partner} whispers ${bigClue}`);
      const button = $('.open');
      button.disabled = picked === null || !!waiting;
      button.textContent = waiting ? 'Opening…' : picked === null ? 'Tap a card' : `Open “${v.words[picked][0].toUpperCase()}${v.words[picked].slice(1)}”`;
      show($('.stop'), v.phase === 'guess');
      $('.stop').disabled = !v.hits || !!waiting;
      $('.stop').title = v.hits ? '' : 'Open at least one card first';
    }

    set($('.wait-box'), v.phase === 'guess'
      ? `<p>Your clue ${bigClue}</p><p class="small">Keep a straight face.</p>`
      : v.phase === 'ember' ? '<p>Nothing left for you to open. Cross your fingers.</p>'
      : '<p>Pour something warm while you wait.</p>');

    if (over) {
      const [title, text] = {
        won: ['Every gift found!', 'You two read each other perfectly. Happy Christmas.'],
        coal: ['A lump of coal!', 'That card was coal. Santa forgives you; deal again?'],
        ember: ['The fire went out', 'So close. The candles are spent, but the night is young.'],
      }[v.result];
      $('.over-box h2').textContent = title;
      $('.over-box p').textContent = text;
      $('.again').disabled = !!waiting;
    }

    const who = i => i === me ? 'You' : esc(names[i] || 'Partner');
    const turns = [];
    let ember = false;
    for (const e of v.log) {
      if (e.type === 'clue') turns.push({ head: `${who(e.who)}: <b>${esc(e.word)}</b> ${e.n}`, hits: [] });
      else if (e.type === 'ember') { ember = true; turns.push({ head: '<i>The candles are out</i>', hits: [] }); }
      else {
        if (ember && turns.at(-1).by !== e.who) turns.push({ head: `${who(e.who)}, by the last ember`, hits: [], by: e.who });
        turns.at(-1).hits.push(`<span class="chip ${e.mark}">${ICON[e.mark]} ${esc(v.words[e.i])}</span>`);
      }
    }
    set($('.log'), turns.reverse().map(t => `<li><span>${t.head}</span> ${t.hits.join(' ')}</li>`).join(''));
  }

  grid.addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (!card || card.disabled) return;
    const i = +card.dataset.i;
    picked = picked === i ? null : i;
    render();
  });
  $('.open').addEventListener('click', () => {
    if (picked === null || !canOpen(picked)) return;
    const i = picked;
    picked = null;
    act({ type: 'guess', i });
  });
  $('.stop').addEventListener('click', () => { picked = null; act({ type: 'stop' }); });
  $('.again').addEventListener('click', () => act({ type: 'again' }));
  input.addEventListener('input', () => { armed = false; render(); });
  $('.stepper').addEventListener('click', e => {
    const d = +e.target.closest('.step')?.dataset.d;
    if (!d) return;
    number = Math.min(MAX_NUMBER, Math.max(1, number + d));
    armed = false;
    render();
  });
  $('.clue-form').addEventListener('submit', e => {
    e.preventDefault();
    const word = input.value.trim();
    if (waiting || clueProblem(word, view.words, view.found)) return;
    // first press arms, second press sends
    if (!armed) { armed = true; render(); return; }
    armed = false;
    act({ type: 'clue', word, n: number });
  });

  return {
    update(next, info) {
      const previous = view;
      view = next;
      me = info.you;
      names = info.names;
      if (next.id !== gameId) {
        gameId = next.id;
        picked = null; number = 1; armed = false; input.value = '';
      } else if (previous && next.log.length > previous.log.length) {
        // clear the draft only once the host has accepted our clue
        if (next.log.slice(previous.log.length).some(e => e.type === 'clue' && e.who === me)) { input.value = ''; number = 1; }
      }
      if (waiting && waiting !== stamp(next)) { waiting = null; clearTimeout(timer); }
      if (picked !== null && !canOpen(picked)) picked = null;
      render();
    },
    destroy() {
      clearTimeout(timer);
      root.innerHTML = '';
    },
  };
}
