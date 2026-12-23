// games/cards/ui.js — view layer for the question-card game.
// mount(root, { send }) -> { update(view, { you, names }), destroy() }
//
// Local state (selected chapter, open tab, armed confirmations) never goes into the
// game state; it survives repeated updates with the same view and is only reset when
// the turn, phase or open card actually changes.

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';
const SVG_NS = 'http://www.w3.org/2000/svg';

function prefersReduced() {
  try {
    return typeof matchMedia === 'function' && matchMedia(REDUCE_QUERY).matches;
  } catch {
    return false;
  }
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

// Small DOM builder: all text goes through textContent, never through markup.
function make(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'attrs') {
        for (const [name, value] of Object.entries(v)) node.setAttribute(name, value);
      } else if (k in node) node[k] = v;
      else node.setAttribute(k, v);
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

function svgNode(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

// Original card-back ornament: a dotted ring, a compass star and its smaller twin.
function backArt() {
  const svg = svgNode('svg', {
    class: 'gc-back-art', viewBox: '0 0 120 120', 'aria-hidden': 'true', focusable: 'false',
  });
  const star = 'M60 16 L66 53 L104 60 L66 67 L60 104 L54 67 L16 60 L54 53 Z';
  const twin = 'M60 31 L64 56 L89 60 L64 64 L60 89 L56 64 L31 60 L56 56 Z';
  svg.append(
    svgNode('circle', { cx: '60', cy: '60', r: '54', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-dasharray': '1 6', 'stroke-linecap': 'round' }),
    svgNode('circle', { cx: '60', cy: '60', r: '44', fill: 'none', stroke: 'currentColor', 'stroke-width': '1', opacity: '.55' }),
    svgNode('path', { d: star, fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linejoin': 'round' }),
    svgNode('path', { d: twin, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linejoin': 'round', opacity: '.7', transform: 'rotate(45 60 60)' }),
    svgNode('circle', { cx: '60', cy: '60', r: '5', fill: 'currentColor' }),
    svgNode('circle', { cx: '60', cy: '24', r: '2', fill: 'currentColor' }),
    svgNode('circle', { cx: '96', cy: '60', r: '2', fill: 'currentColor' }),
    svgNode('circle', { cx: '60', cy: '96', r: '2', fill: 'currentColor' }),
    svgNode('circle', { cx: '24', cy: '60', r: '2', fill: 'currentColor' }),
  );
  return svg;
}

function miniDeck(extraClass) {
  return make('div', { class: `gc-mini-deck${extraClass ? ` ${extraClass}` : ''}`, attrs: { 'aria-hidden': 'true' } },
    make('i'), make('i'), make('i'));
}

function dots() {
  return make('span', { class: 'gc-dots', attrs: { 'aria-hidden': 'true' } }, make('i'), make('i'), make('i'));
}

export function mount(root, { send }) {
  let view = null;
  let you = 0;
  let tab = 'deck';          // 'deck' | 'saved'
  let pick = null;           // locally selected chapter, null = follow view.category
  let armed = null;          // null | 'pass' | 'skip' (waiting for the confirm click)
  let armedRemove = null;    // favourite id waiting for removal confirmation
  let busy = null;           // null | 'draw' | 'pass' | 'skip' (sent, waiting for the new view)
  let busyTimer = 0;
  let flipTimer = 0;
  let popTimer = 0;
  let key = null;            // phase | turn | card id of the last applied view
  let shownCard = null;      // card id currently built into the DOM
  let favoured = false;      // whether the shown card was saved on the previous render
  let catsBuilt = false;
  let savedSig = null;       // signature of the saved list currently in the DOM
  let lastFavSig = null;     // favourites signature when the list was last built
  let focusNext = null;      // data-focus value to focus after the next render
  let meta = {};             // choice metadata by id, refreshed from the view
  let dead = false;
  const catBtns = new Map();
  const uid = 'gc' + Math.random().toString(36).slice(2, 8);

  // ---------- skeleton ----------

  const whoIco = el('span', 'gc-who-ico', '🕯️');
  whoIco.setAttribute('aria-hidden', 'true');
  const whoText = el('span', 'gc-who-text');
  const whoBox = make('div', { class: 'gc-who' }, whoIco, whoText);

  const tabStar = make('span', { class: 'gc-tab-star', text: '★', attrs: { 'aria-hidden': 'true' } });
  const tabCount = make('span', { class: 'gc-tab-count', hidden: true });
  const tabDeck = make('button', {
    class: 'gc-tab', type: 'button', text: 'Deck',
    dataset: { tab: 'deck', focus: 'tab-deck' },
    attrs: { role: 'tab', id: `${uid}-tab-deck`, 'aria-controls': `${uid}-deck`, 'aria-selected': 'true' },
  });
  const tabSaved = make('button', {
    class: 'gc-tab', type: 'button',
    dataset: { tab: 'saved', focus: 'tab-saved' },
    attrs: { role: 'tab', id: `${uid}-tab-saved`, 'aria-controls': `${uid}-saved`, 'aria-selected': 'false' },
  }, tabStar, 'Saved', tabCount);
  const tabsEl = make('div', { class: 'gc-tabs', attrs: { role: 'tablist', 'aria-label': 'Question cards views' } }, tabDeck, tabSaved);
  const bar = make('div', { class: 'gc-bar' }, whoBox, tabsEl);

  // ready phase
  const kickerEl = make('p', { class: 'gc-kicker' });
  const titleEl = make('h2', { class: 'gc-title' });
  const subEl = make('p', { class: 'gc-sub' });
  const catsEl = make('div', { class: 'gc-cats', attrs: { role: 'group', 'aria-label': 'Choose a chapter' } });
  const drawBtn = make('button', {
    class: 'btn red gc-draw', type: 'button',
    dataset: { focus: 'draw' }, attrs: { 'aria-disabled': 'false' },
  });
  const remainEl = make('p', { class: 'gc-remain' });
  const drawWrap = make('div', { class: 'gc-draw-wrap' }, miniDeck(), drawBtn, remainEl);
  const readyWaitText = make('span', { class: 'gc-ready-wait-text' });
  const readyWait = make('div', { class: 'gc-ready-wait', hidden: true },
    miniDeck('gc-mini-deck-bob'),
    make('p', { class: 'gc-wait-line' }, dots(), readyWaitText));
  const readyEl = make('div', { class: 'gc-ready' }, kickerEl, titleEl, subEl, catsEl, drawWrap, readyWait);

  // open phase
  const openHead = make('p', { class: 'gc-open-head' });
  const badgeIco = make('span', { class: 'gc-badge-ico', attrs: { 'aria-hidden': 'true' } });
  const badgeLabel = make('span', { class: 'gc-badge-label' });
  const questionEl = make('p', { class: 'gc-question' });
  const cardHint = make('p', { class: 'gc-card-hint', hidden: true });
  const flourishEl = make('p', { class: 'gc-flourish', text: '✦ ✦ ✦', attrs: { 'aria-hidden': 'true' } });
  const faceFront = make('div', { class: 'gc-face gc-face-front' },
    make('span', { class: 'gc-badge' }, badgeIco, badgeLabel),
    questionEl, cardHint, flourishEl);
  const faceBack = make('div', { class: 'gc-face gc-face-back', attrs: { 'aria-hidden': 'true' } },
    backArt(), make('span', { class: 'gc-back-word', text: 'a question for us' }));
  const cardEl = make('div', { class: 'gc-card', tabIndex: -1 },
    make('div', { class: 'gc-card-inner' }, faceBack, faceFront));
  const cardStage = make('div', { class: 'gc-card-stage' }, cardEl);

  const favIco = make('span', { class: 'gc-fav-ico', text: '☆', attrs: { 'aria-hidden': 'true' } });
  const favLabel = make('span', { class: 'gc-fav-label', text: 'Save to favourites' });
  const favBtn = make('button', {
    class: 'gc-fav', type: 'button',
    dataset: { focus: 'fav' }, attrs: { 'aria-pressed': 'false' },
  }, favIco, favLabel);
  const tipEl = make('p', { class: 'gc-tip' });
  const openMeta = make('div', { class: 'gc-open-meta' }, favBtn, tipEl);

  const passBtn = make('button', {
    class: 'btn green gc-pass', type: 'button', text: 'Pass the deck →', dataset: { focus: 'pass' },
  });
  const skipBtn = make('button', {
    class: 'gc-skip', type: 'button', text: 'Skip this card', dataset: { focus: 'skip' },
  });
  const rowEl = make('div', { class: 'gc-row' }, passBtn, skipBtn);
  const confirmText = make('p', { class: 'gc-confirm-text' });
  const keepBtn = make('button', { class: 'gc-keep', type: 'button', text: 'Not yet', dataset: { focus: 'keep' } });
  const yesBtn = make('button', { class: 'btn gc-yes', type: 'button', text: 'Confirm', dataset: { focus: 'yes' } });
  const confirmEl = make('div', { class: 'gc-confirm', hidden: true },
    confirmText, make('div', { class: 'gc-confirm-row' }, keepBtn, yesBtn));
  const controlsEl = make('div', { class: 'gc-controls' }, rowEl, confirmEl);
  const openWaitText = make('span', { class: 'gc-open-wait-text' });
  const openWait = make('p', { class: 'gc-wait-line gc-open-wait', hidden: true }, dots(), openWaitText);
  const openEl = make('div', { class: 'gc-open', hidden: true }, openHead, cardStage, openMeta, controlsEl, openWait);

  const deckPanel = make('section', {
    class: 'gc-deck',
    attrs: { id: `${uid}-deck`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-deck` },
  }, readyEl, openEl);

  const savedSub = make('p', { class: 'gc-saved-sub', hidden: true });
  const savedWrap = make('div', { class: 'gc-saved-wrap' });
  const savedPanel = make('section', {
    class: 'gc-saved', hidden: true,
    attrs: { id: `${uid}-saved`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-saved` },
  },
  make('div', { class: 'gc-saved-head' }, make('h2', { class: 'gc-saved-title', text: 'Saved for later' }), savedSub),
  savedWrap);

  const footEl = make('p', { class: 'gc-foot', hidden: true });
  const liveEl = make('div', { class: 'gc-live', attrs: { role: 'status', 'aria-live': 'polite' } });
  const scene = make('div', { class: 'gc-scene' }, bar, make('div', { class: 'gc-body' }, deckPanel, savedPanel), footEl, liveEl);
  root.replaceChildren(scene);

  // ---------- helpers ----------

  function fire(action) {
    try {
      send(action);
    } catch (err) {
      console.warn('cards: could not send action', err);
    }
  }

  function findFocus(name) {
    if (!name) return null;
    for (const node of root.querySelectorAll('[data-focus]')) {
      if (node.dataset.focus === name) return node;
    }
    return null;
  }

  function startBusy(kind) {
    busy = kind;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      busyTimer = 0;
      if (dead) return;
      busy = null;
      render();
    }, 3200);
  }

  function activeCat() {
    if (pick && meta[pick]) return pick;
    if (view && view.category && meta[view.category]) return view.category;
    return 'any';
  }

  function popFav() {
    if (prefersReduced()) return;
    favBtn.classList.remove('is-pop');
    void favIco.offsetWidth; // restart the pop animation
    favBtn.classList.add('is-pop');
    clearTimeout(popTimer);
    popTimer = setTimeout(() => {
      popTimer = 0;
      favBtn.classList.remove('is-pop');
    }, 520);
  }

  // Snap the card to its fully revealed state without animating. Used while the deck
  // tab is hidden, and for people who prefer reduced motion.
  function settleCard() {
    clearTimeout(flipTimer);
    flipTimer = 0;
    cardEl.classList.add('gc-no-flip', 'gc-settled', 'is-up');
    cardEl.classList.remove('is-dealing');
    void cardEl.offsetWidth;
    cardEl.classList.remove('gc-no-flip');
  }

  // ---------- building blocks ----------

  function buildCats(choices) {
    catsEl.replaceChildren();
    catBtns.clear();
    for (const choice of choices) {
      if (!choice || typeof choice.id !== 'string') continue;
      const btn = el('button', 'gc-cat');
      btn.type = 'button';
      btn.dataset.cat = choice.id;
      btn.dataset.focus = `cat-${choice.id}`;
      btn.setAttribute('aria-pressed', 'false');
      const ico = el('span', 'gc-cat-ico', choice.icon);
      ico.setAttribute('aria-hidden', 'true');
      const check = el('span', 'gc-cat-check', '✓');
      check.setAttribute('aria-hidden', 'true');
      btn.append(ico, el('span', 'gc-cat-name', choice.label), el('span', 'gc-cat-tag', choice.tagline), check);
      catsEl.append(btn);
      catBtns.set(choice.id, btn);
    }
    catsBuilt = true;
  }

  function buildSavedList(favourites, enter) {
    if (!favourites.length) {
      const panel = el('div', 'panel gc-empty');
      const art = el('div', 'gc-empty-art', '☆');
      art.setAttribute('aria-hidden', 'true');
      const back = el('button', 'btn green', 'Back to the deck');
      back.type = 'button';
      back.dataset.act = 'back';
      back.dataset.focus = 'empty-back';
      panel.append(
        art,
        el('h3', 'gc-empty-title', 'Nothing saved yet'),
        el('p', 'gc-empty-text', 'When a question makes you smile, tap “Save to favourites” and it will be waiting here for you both.'),
        back,
      );
      savedWrap.replaceChildren(panel);
      return;
    }

    const list = el('ul', 'gc-saved-list');
    favourites.forEach((fav, index) => {
      const cm = meta[fav.cat] || { icon: '✦', label: fav.cat || 'Question' };
      const item = el('li', 'gc-saved-item' + (enter ? ' gc-enter' : ''));
      if (enter) item.style.animationDelay = `${Math.min(index * 45, 320)}ms`;

      const top = el('div', 'gc-saved-top');
      const badge = el('span', 'gc-badge gc-badge-sm');
      const bi = el('span', 'gc-badge-ico', cm.icon || '✦');
      bi.setAttribute('aria-hidden', 'true');
      badge.append(bi, el('span', 'gc-badge-label', cm.label || 'Question'));
      const star = el('span', 'gc-saved-star', '★');
      star.setAttribute('aria-hidden', 'true');
      top.append(badge, star);

      const foot = el('div', 'gc-saved-foot');
      if (armedRemove === fav.id) {
        const keep = el('button', 'gc-saved-keep', 'Keep it');
        keep.type = 'button';
        keep.dataset.act = 'keep';
        keep.dataset.id = fav.id;
        keep.dataset.focus = 'saved-keep';
        const remove = el('button', 'gc-remove-yes', 'Remove');
        remove.type = 'button';
        remove.dataset.act = 'remove';
        remove.dataset.id = fav.id;
        remove.dataset.focus = 'saved-remove-yes';
        foot.append(el('span', 'gc-saved-ask', 'Remove this card?'), keep, remove);
      } else {
        const remove = el('button', 'gc-remove', 'Remove');
        remove.type = 'button';
        remove.dataset.act = 'arm';
        remove.dataset.id = fav.id;
        remove.dataset.focus = `saved-arm-${fav.id}`;
        foot.append(remove);
      }

      item.append(top, el('p', 'gc-saved-q', String(fav.text ?? '')), foot);
      list.append(item);
    });
    savedWrap.replaceChildren(list);
  }

  // ---------- deck rendering ----------

  function fillDeck(ctx) {
    const { mine, myName, drawerName, nextName, card, open, favSet, savedOpen } = ctx;
    readyEl.hidden = open;
    openEl.hidden = !open;

    if (!open) {
      shownCard = null;
      clearTimeout(flipTimer);
      flipTimer = 0;

      const cat = activeCat();
      const cm = meta[cat] || { icon: '✨', label: 'Surprise me' };

      kickerEl.textContent = mine ? 'A cosy question is waiting' : `The deck is in ${drawerName}’s hands`;
      titleEl.textContent = mine ? 'Pick a chapter' : `${drawerName} is choosing`;
      subEl.textContent = mine
        ? 'Choose the kind of questions that suit your mood, then draw one from the deck.'
        : 'Your turn comes next — feel free to peek at your saved cards meanwhile.';

      catsEl.hidden = !mine;
      drawWrap.hidden = !mine;
      readyWait.hidden = mine;

      for (const [id, btn] of catBtns) {
        btn.setAttribute('aria-pressed', String(id === cat));
        btn.disabled = busy === 'draw';
      }

      const drawing = busy === 'draw';
      drawBtn.classList.toggle('is-busy', drawing);
      drawBtn.setAttribute('aria-disabled', String(drawing));
      drawBtn.textContent = drawing
        ? 'Drawing…'
        : (cat === 'any' ? `${cm.icon} Draw a surprise card` : `${cm.icon} Draw from ${cm.label}`);
      drawBtn.classList.toggle('is-long', drawBtn.textContent.length > 24);

      const leftRaw = view.remaining && Number.isFinite(view.remaining[cat]) ? view.remaining[cat] : 0;
      const left = Math.max(0, leftRaw);
      const count = `${left} ${left === 1 ? 'card' : 'cards'}`;
      remainEl.textContent = cat === 'any' ? `${count} in the deck` : `${count} left in ${cm.label}`;
      readyWaitText.textContent = `${drawerName} is picking from the deck`;
      return;
    }

    // --- a card is face up ---
    openHead.textContent = mine ? `Read it aloud, ${myName}` : `${drawerName} is reading this one`;
    const isNew = shownCard !== card.id;
    const savedNow = favSet.has(card.id);

    const knowMe = card.cat === 'knowme';

    if (isNew) {
      shownCard = card.id;
      const cm = meta[card.cat] || { icon: '✦', label: card.cat || 'Question' };
      badgeIco.textContent = cm.icon || '✦';
      badgeLabel.textContent = cm.label || 'Question';
      questionEl.textContent = String(card.text ?? '');
      cardEl.dataset.cat = card.cat || '';
      // The guessing cards explain who asks, who guesses and who reveals, on the card itself.
      cardHint.hidden = !knowMe;
      cardHint.textContent = knowMe
        ? (mine
          ? `You ask · ${nextName} guesses first, then you reveal.`
          : `${drawerName} asks · you guess first, then ${drawerName} reveals.`)
        : '';
      favoured = savedNow;

      clearTimeout(flipTimer);
      flipTimer = 0;
      const quiet = prefersReduced() || savedOpen;
      cardEl.classList.add('gc-no-flip');
      cardEl.classList.remove('is-up', 'is-dealing', 'gc-settled');
      if (quiet) cardEl.classList.add('gc-settled', 'is-up');
      void cardEl.offsetWidth; // commit the face-down state before animating
      cardEl.classList.remove('gc-no-flip');

      if (!quiet) {
        cardEl.classList.add('is-dealing');
        flipTimer = setTimeout(() => {
          flipTimer = 0;
          if (dead) return;
          cardEl.classList.add('is-up');
        }, 190);
      }
    } else if (savedOpen && !cardEl.classList.contains('gc-settled')) {
      // The deck tab was hidden mid-reveal: finish quietly so it does not replay on return.
      settleCard();
    }

    favBtn.setAttribute('aria-pressed', String(savedNow));
    favBtn.classList.toggle('is-saved', savedNow);
    favIco.textContent = savedNow ? '★' : '☆';
    favLabel.textContent = savedNow ? 'Saved to favourites' : 'Save to favourites';
    if (!isNew && savedNow !== favoured) {
      favoured = savedNow;
      if (savedNow) popFav();
    }

    if (mine) {
      tipEl.textContent = knowMe
        ? `Ask ${nextName} this about you. Let them guess first, then reveal the real answer aloud.`
        : 'Take all the time you need — no rush at all. Pass the deck when you’re ready.';
      controlsEl.hidden = false;
      openWait.hidden = true;
      rowEl.hidden = !!armed;
      confirmEl.hidden = !armed;

      const working = busy === 'pass' || busy === 'skip';
      passBtn.disabled = working;
      passBtn.textContent = busy === 'pass' ? 'Passing…' : `Pass to ${nextName} →`;
      skipBtn.disabled = working;
      skipBtn.textContent = busy === 'skip' ? 'Skipping…' : 'Skip this card';

      if (armed === 'pass') {
        confirmText.textContent = knowMe
          ? `All revealed? Pass the deck to ${nextName}.`
          : `Ready for the next one? Pass the deck to ${nextName}.`;
        yesBtn.className = 'btn green gc-yes';
        yesBtn.textContent = `Pass to ${nextName} →`;
        keepBtn.textContent = 'Not yet';
      } else if (armed === 'skip') {
        confirmText.textContent = 'Swap this card for a fresh one from the same chapter?';
        yesBtn.className = 'btn gc-yes';
        yesBtn.textContent = 'Skip this card';
        keepBtn.textContent = 'Keep this one';
      }
    } else {
      tipEl.textContent = knowMe
        ? `This one is about ${drawerName}. Say your guess out loud first — then ${drawerName} reveals the truth.`
        : `Listen, laugh, and answer if you’d like. ${drawerName} will pass the deck when you’re both ready.`;
      controlsEl.hidden = true;
      rowEl.hidden = false;
      confirmEl.hidden = true;
      openWait.hidden = false;
      openWaitText.textContent = knowMe
        ? `Waiting for ${drawerName}’s big reveal`
        : `Waiting for ${drawerName} to pass the deck`;
    }
  }

  // ---------- saved list rendering ----------

  function fillSaved(ctx) {
    const { favourites, count, savedOpen } = ctx;
    savedSub.textContent = count
      ? `${count} ${count === 1 ? 'question' : 'questions'} tucked away for later.`
      : '';
    savedSub.hidden = count === 0;

    if (!savedOpen) {
      savedSig = null;
      return;
    }

    if (armedRemove && !favourites.some(f => f.id === armedRemove)) armedRemove = null;
    const favSig = favourites.map(f => f.id).join(',');
    const sig = `${favSig}|${armedRemove || ''}`;
    if (sig === savedSig) return;
    savedSig = sig;

    const enter = lastFavSig !== favSig;
    lastFavSig = favSig;
    buildSavedList(favourites, enter);
  }

  // ---------- full render ----------

  function render() {
    if (!view) return;

    const active = document.activeElement;
    const focusKey = active && root.contains(active) ? active.getAttribute('data-focus') : null;

    const names = Array.isArray(view.names) && view.names.length === 2 ? view.names : ['Host', 'Guest'];
    const drawer = view.turn === 1 ? 1 : 0;
    const mine = you === drawer;
    const myName = String(names[you] ?? '').trim() || 'You';
    const drawerName = String(names[drawer] ?? '').trim() || 'your partner';
    const nextName = String(names[1 - drawer] ?? '').trim() || 'your partner';
    const card = view.phase === 'open' && view.card && typeof view.card.text === 'string' ? view.card : null;
    const open = !!card;
    const choices = Array.isArray(view.choices) ? view.choices : [];
    const favourites = Array.isArray(view.favourites) ? view.favourites : [];
    const favSet = new Set(favourites.map(f => f.id));
    const savedOpen = tab === 'saved';

    meta = {};
    for (const c of choices) if (c && typeof c.id === 'string') meta[c.id] = c;
    if (!catsBuilt && choices.length) buildCats(choices);

    // Top bar: whose turn / whose card, and the two views.
    whoText.textContent = open
      ? (mine ? 'Your card' : `${drawerName}’s card`)
      : (mine ? `Your turn, ${myName}` : `${drawerName}’s turn`);
    whoBox.classList.toggle('is-you', mine);

    tabDeck.setAttribute('aria-selected', String(!savedOpen));
    tabSaved.setAttribute('aria-selected', String(savedOpen));
    tabDeck.tabIndex = savedOpen ? -1 : 0;
    tabSaved.tabIndex = savedOpen ? 0 : -1;
    tabCount.textContent = favourites.length ? String(favourites.length) : '';
    tabCount.hidden = favourites.length === 0;
    deckPanel.hidden = savedOpen;
    savedPanel.hidden = !savedOpen;

    const rounds = Number.isFinite(view.rounds) ? view.rounds : 0;
    if (rounds > 0) {
      footEl.hidden = false;
      footEl.textContent = `✦ ${rounds} ${rounds === 1 ? 'card' : 'cards'} talked about tonight ✦`;
    } else {
      footEl.hidden = true;
      footEl.textContent = '';
    }

    fillDeck({ mine, myName, drawerName, nextName, card, open, favSet, savedOpen });
    fillSaved({ favourites, count: favourites.length, savedOpen });

    // Keep keyboard focus on its control across re-renders and rebuilds.
    let wanted = focusNext;
    focusNext = null;
    if (!wanted && focusKey) {
      const now = document.activeElement;
      if (!now || now === document.body) wanted = focusKey;
    }
    if (wanted) {
      const target = findFocus(wanted);
      if (target && !target.disabled && target.getClientRects().length) target.focus({ preventScroll: true });
    }
  }

  // ---------- announcements ----------

  function announce(v) {
    const names = Array.isArray(v.names) ? v.names : ['Host', 'Guest'];
    const drawer = v.turn === 1 ? 1 : 0;
    const mine = you === drawer;
    const name = String(names[drawer] ?? '').trim() || 'your partner';
    let msg = '';

    if (v.phase === 'open' && v.card) {
      if (mine) {
        msg = ''; // focus moves onto the revealed card, which reads itself out
      } else if (v.card.cat === 'knowme') {
        msg = `${name} drew a “How well do you know me?” card: ${v.card.text} Guess ${name}’s answer before it’s revealed.`;
      } else {
        const choice = (v.choices || []).find(c => c.id === v.card.cat);
        msg = `${name} drew a ${choice ? choice.label : ''} card: ${v.card.text}`;
      }
    } else if (mine) {
      msg = 'Your turn. Pick a chapter, then draw a card.';
    } else {
      msg = `${name} is choosing the next card.`;
    }

    if (liveEl.textContent !== msg) liveEl.textContent = msg;
  }

  // ---------- actions ----------

  function switchTab(next, moveFocus) {
    tab = next === 'saved' ? 'saved' : 'deck';
    armedRemove = null;
    if (moveFocus) focusNext = `tab-${tab}`;
    render();
  }

  function onDraw() {
    if (!view || busy || view.phase !== 'ready' || you !== view.turn) return;
    const cat = activeCat();
    if (!meta[cat]) return;
    startBusy('draw');
    fire({ type: 'draw', category: cat });
    render();
  }

  function onFav() {
    if (!view || !view.card) return;
    const on = !view.favourites.some(f => f.id === view.card.id);
    fire({ type: 'favourite', id: view.card.id, on });
  }

  function armConfirm(kind) {
    if (!view || busy || view.phase !== 'open' || you !== view.turn) return;
    armed = kind;
    focusNext = 'keep'; // land on the gentle option, never on the confirm button
    render();
  }

  function cancelConfirm() {
    const was = armed;
    armed = null;
    focusNext = was === 'skip' ? 'skip' : 'pass';
    render();
  }

  function confirmConfirm() {
    if (!view || busy || !armed) return;
    const kind = armed;
    armed = null;
    startBusy(kind);
    fire({ type: kind });
    render();
  }

  // ---------- listeners ----------

  catsEl.addEventListener('click', event => {
    const btn = event.target.closest('[data-cat]');
    if (!btn || btn.disabled || !view || busy) return;
    pick = btn.dataset.cat;
    render();
  });

  drawBtn.addEventListener('click', onDraw);
  favBtn.addEventListener('click', onFav);
  passBtn.addEventListener('click', () => armConfirm('pass'));
  skipBtn.addEventListener('click', () => armConfirm('skip'));
  keepBtn.addEventListener('click', cancelConfirm);
  yesBtn.addEventListener('click', confirmConfirm);

  tabsEl.addEventListener('click', event => {
    const btn = event.target.closest('[data-tab]');
    if (!btn || btn.dataset.tab === tab) return;
    switchTab(btn.dataset.tab, false);
  });

  tabsEl.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    switchTab(tab === 'deck' ? 'saved' : 'deck', true);
  });

  savedWrap.addEventListener('click', event => {
    const btn = event.target.closest('button');
    if (!btn || !view) return;
    const action = btn.dataset.act;
    const id = btn.dataset.id;

    if (action === 'back') {
      tab = 'deck';
      focusNext = 'tab-deck';
      render();
      return;
    }
    if (action === 'arm' && id) {
      armedRemove = id;
      focusNext = 'saved-keep';
      render();
      return;
    }
    if (action === 'keep' && id) {
      armedRemove = null;
      focusNext = `saved-arm-${id}`;
      render();
      return;
    }
    if (action === 'remove' && id && armedRemove === id) {
      armedRemove = null;
      focusNext = 'tab-saved';
      fire({ type: 'favourite', id, on: false });
      render();
    }
  });

  // ---------- public lifecycle ----------

  function update(next, info) {
    if (dead || !next || typeof next !== 'object') return;
    if (info && (info.you === 0 || info.you === 1)) you = info.you;

    const nextKey = `${next.phase}|${next.turn}|${next.card && next.card.id ? next.card.id : '-'}`;
    const isReset = !!view && Number.isFinite(view.rounds) && Number.isFinite(next.rounds) && next.rounds < view.rounds;
    const changed = nextKey !== key || isReset;

    if (changed) {
      key = nextKey;
      pick = null;
      armed = null;
      busy = null;
      clearTimeout(busyTimer);
      busyTimer = 0;
      clearTimeout(flipTimer);
      flipTimer = 0;
      if (isReset) {
        tab = 'deck';
        savedSig = null;
      }
    }
    if (armedRemove && !(Array.isArray(next.favourites) && next.favourites.some(f => f.id === armedRemove))) {
      armedRemove = null;
    }

    view = next;
    render();

    if (changed && view.phase === 'open' && view.card && you === view.turn) {
      // A new card for the drawer: let the card itself take focus so it is read out.
      cardEl.focus({ preventScroll: true });
    }
    if (changed) announce(view);
  }

  function destroy() {
    dead = true;
    clearTimeout(busyTimer);
    clearTimeout(flipTimer);
    clearTimeout(popTimer);
    busyTimer = flipTimer = popTimer = 0;
    catBtns.clear();
  }

  return { update, destroy };
}
