// games/cards/ui.js — view layer for the question-card game.
// mount(root, { send }) -> { update(view, { you, names }), destroy() }
//
// Chapters are identified by icon only here: this file never uses a chapter name and
// never renders one. Everything shown comes from the view (icons, lock flags, points,
// round number, cards, discard log).
//
// Local state (selected chapter, open tab, armed confirmations) never goes into the
// game state; it survives repeated updates with the same view and is only reset when
// the turn, phase or open card changes (or the saved game is reset).

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';
const SVG_NS = 'http://www.w3.org/2000/svg';
const ANY = 'any';
const TAB_ORDER = ['deck', 'saved', 'discard'];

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
  let tab = 'deck';          // 'deck' | 'saved' | 'discard'
  let pick = null;           // locally selected open chapter for the drawer, or 'any'
  let armed = null;          // null | 'pass' | 'skip' (open phase confirm)
  let armedUnlock = null;    // chapter id waiting for its unlock confirmation
  let armedRemove = null;    // favourite id waiting for removal confirmation
  let busy = null;           // null | 'draw' | 'pass' | 'skip' | 'unlock'
  let busyTimer = 0;
  let flipTimer = 0;
  let popTimer = 0;
  let toastTimer = 0;
  let tileTimer = 0;
  let key = null;            // phase | turn | card id of the last applied view
  let shownCard = null;      // card id currently built into the DOM
  let favoured = false;      // whether the shown card was saved on the previous render
  let catsBuilt = false;
  let catTiles = [];         // one entry per view.choices item, in order
  let savedSig = null;       // signature of the saved list currently in the DOM
  let lastFavSig = null;     // favourites signature when the saved list was last built
  let discardSig = null;     // signature of the discard list currently in the DOM
  let lastDiscardCount = 0;  // entries when the discard list was last built
  let focusNext = null;      // data-focus value to focus after the next render
  let meta = {};             // choice metadata by id, refreshed from the view
  let choiceIndex = new Map();
  let dead = false;
  const uid = 'gc' + Math.random().toString(36).slice(2, 8);

  // ---------- skeleton ----------

  const toastEl = make('div', { class: 'gc-toast', hidden: true, attrs: { 'aria-hidden': 'true' } });

  const whoIco = el('span', 'gc-who-ico', '🕯️');
  whoIco.setAttribute('aria-hidden', 'true');
  const whoText = el('span', 'gc-who-text');
  const whoBox = make('div', { class: 'gc-who' }, whoIco, whoText);

  const tabStar = make('span', { class: 'gc-tab-star', text: '★', attrs: { 'aria-hidden': 'true' } });
  const savedCount = make('span', { class: 'gc-tab-count', hidden: true });
  const discardCount = make('span', { class: 'gc-tab-count', hidden: true });
  const tabDeck = make('button', {
    class: 'gc-tab', type: 'button', text: 'Deck',
    dataset: { tab: 'deck', focus: 'tab-deck' },
    attrs: { role: 'tab', id: `${uid}-tab-deck`, 'aria-controls': `${uid}-deck`, 'aria-selected': 'true' },
  });
  const tabSaved = make('button', {
    class: 'gc-tab', type: 'button',
    dataset: { tab: 'saved', focus: 'tab-saved' },
    attrs: { role: 'tab', id: `${uid}-tab-saved`, 'aria-controls': `${uid}-saved`, 'aria-selected': 'false' },
  }, tabStar, 'Saved', savedCount);
  const tabDiscard = make('button', {
    class: 'gc-tab', type: 'button',
    dataset: { tab: 'discard', focus: 'tab-discard' },
    attrs: { role: 'tab', id: `${uid}-tab-discard`, 'aria-controls': `${uid}-discard`, 'aria-selected': 'false' },
  }, 'Discard', discardCount);
  const tabsEl = make('div', { class: 'gc-tabs', attrs: { role: 'tablist', 'aria-label': 'Question cards views' } }, tabDeck, tabSaved, tabDiscard);
  const bar = make('div', { class: 'gc-bar' }, whoBox, tabsEl);

  const roundEl = make('span', { class: 'gc-chip gc-chip-round' });
  const pointsEl = make('span', { class: 'gc-chip-text' });
  const pointsChip = make('span', { class: 'gc-chip gc-chip-points' },
    make('span', { class: 'gc-chip-ico', text: '⭐', attrs: { 'aria-hidden': 'true' } }), pointsEl);
  const partnerEl = make('span', { class: 'gc-chip-text' });
  const partnerChip = make('span', { class: 'gc-chip gc-chip-partner' }, partnerEl);
  const statusBar = make('div', { class: 'gc-status' }, roundEl, pointsChip, partnerChip);

  // ready phase
  const kickerEl = make('p', { class: 'gc-kicker' });
  const titleEl = make('h2', { class: 'gc-title' });
  const subEl = make('p', { class: 'gc-sub' });
  const catsEl = make('div', { class: 'gc-cats', attrs: { role: 'group', 'aria-label': 'Chapter shelf' } });

  const unlockTextEl = make('p', { class: 'gc-confirm-text' });
  const unlockKeepBtn = make('button', { class: 'gc-keep', type: 'button', text: 'Not now', dataset: { focus: 'unlock-keep' } });
  const unlockYesBtn = make('button', { class: 'btn gc-yes', type: 'button', text: 'Unlock', dataset: { focus: 'unlock-yes' } });
  const unlockEl = make('div', { class: 'gc-confirm gc-unlock', hidden: true },
    unlockTextEl, make('div', { class: 'gc-confirm-row' }, unlockKeepBtn, unlockYesBtn));

  const drawBtn = make('button', {
    class: 'btn red gc-draw', type: 'button',
    dataset: { focus: 'draw' }, attrs: { 'aria-disabled': 'false' },
  });
  const remainEl = make('p', { class: 'gc-remain' });
  const drawWrap = make('div', { class: 'gc-draw-wrap' }, miniDeck(), drawBtn, remainEl);
  const readyWaitText = make('span', { class: 'gc-ready-wait-text' });
  const readyWait = make('div', { class: 'gc-ready-wait' },
    miniDeck('gc-mini-deck-bob'),
    make('p', { class: 'gc-wait-line' }, dots(), readyWaitText));
  const readyEl = make('div', { class: 'gc-ready' },
    kickerEl, titleEl, subEl, catsEl, unlockEl, drawWrap, readyWait);

  // open phase
  const openHead = make('p', { class: 'gc-open-head' });
  // No aria-hidden here: the emoji is the only identifier a card carries, so it should
  // be read out with the card as well as seen.
  const badgeIco = make('span', { class: 'gc-badge-ico' });
  const questionEl = make('p', { class: 'gc-question' });
  const cardHint = make('p', { class: 'gc-card-hint', hidden: true });
  const flourishEl = make('p', { class: 'gc-flourish', text: '✦ ✦ ✦', attrs: { 'aria-hidden': 'true' } });
  const faceFront = make('div', { class: 'gc-face gc-face-front' },
    make('span', { class: 'gc-badge' }, badgeIco),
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

  const discardSub = make('p', { class: 'gc-saved-sub', hidden: true });
  const discardWrap = make('div', { class: 'gc-discard-wrap' });
  const discardPanel = make('section', {
    class: 'gc-discard', hidden: true,
    attrs: { id: `${uid}-discard`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-discard` },
  },
  make('div', { class: 'gc-saved-head' }, make('h2', { class: 'gc-saved-title', text: 'Discard pile' }), discardSub),
  discardWrap);

  const liveEl = make('div', { class: 'gc-live', attrs: { role: 'status', 'aria-live': 'polite' } });
  const body = make('div', { class: 'gc-body' }, deckPanel, savedPanel, discardPanel);
  const scene = make('div', { class: 'gc-scene' }, toastEl, bar, statusBar, body, liveEl);
  root.replaceChildren(scene);

  // ---------- small helpers ----------

  function fire(action) {
    try {
      send(action);
    } catch (err) {
      console.error('cards: could not send action', err);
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

  function setCount(node, count) {
    node.textContent = count ? String(count) : '';
    node.hidden = count === 0;
  }

  function activeChoice() {
    if (!view) return null;
    if (pick) {
      const chosen = meta[pick];
      if (chosen && (!chosen.chapter || chosen.open === true)) return chosen;
    }
    const remembered = view.category ? meta[view.category] : null;
    if (remembered && (!remembered.chapter || remembered.open === true)) return remembered;
    return meta[ANY] || null;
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

  // ---------- chapter shelf ----------

  function buildCats(choices) {
    catsEl.replaceChildren();
    catTiles = [];
    choices.forEach((choice, index) => {
      if (!choice || typeof choice.id !== 'string') return;
      const btn = el('button', 'gc-cat');
      btn.type = 'button';
      btn.dataset.focus = `cat-${index}`;
      const ico = el('span', 'gc-cat-ico');
      const status = el('span', 'gc-cat-status');
      const why = el('span', 'gc-cat-why');
      const check = el('span', 'gc-cat-check', '✓');
      check.setAttribute('aria-hidden', 'true');
      btn.append(ico, status, why, check);
      btn.addEventListener('click', () => onTile(index));
      catsEl.append(btn);
      catTiles.push({ id: choice.id, btn, ico, status, why });
    });
    catsBuilt = true;
  }

  function paintTile(tile, choice, ctx) {
    const { mine, effId, points, armedLock, readyPhase } = ctx;
    const isChapter = choice.chapter === true;
    const open = isChapter && choice.open === true;
    const gated = isChapter && !open && choice.roundLocked === true;
    const canUnlock = isChapter && !open && !gated && choice.canUnlock === true;
    const cost = Number.isFinite(choice.cost) ? choice.cost : 0;
    const shortfall = Math.max(0, cost - points);
    const armedHere = isChapter && !open && armedLock === choice.id;
    const selected = readyPhase && mine && (isChapter ? (open && effId === choice.id) : effId === ANY);
    const selectable = readyPhase && mine && (!isChapter || open);
    const unlockable = readyPhase && canUnlock;
    const actionable = selectable || unlockable;
    const staticChoice = !actionable;

    tile.btn.className = 'gc-cat'
      + (isChapter ? '' : ' is-any')
      + (open ? ' is-open' : '')
      + (isChapter && !open ? (gated ? ' is-gated' : canUnlock ? ' is-unlockable' : ' is-unavailable') : '')
      + (staticChoice ? ' is-static' : ' is-action')
      + (armedHere ? ' is-armed' : '');

    if (selectable) tile.btn.setAttribute('aria-pressed', String(selected));
    else tile.btn.removeAttribute('aria-pressed');

    if (staticChoice) {
      if (isChapter && !open) {
        tile.btn.disabled = true; // locked and not unlockable right now
        tile.btn.tabIndex = 0;
      } else {
        tile.btn.disabled = false;
        tile.btn.tabIndex = -1;
        tile.btn.setAttribute('aria-disabled', 'true');
      }
    } else {
      tile.btn.disabled = false;
      tile.btn.tabIndex = 0;
      tile.btn.removeAttribute('aria-disabled');
    }

    if (!isChapter) {
      tile.ico.textContent = choice.icon || '✨';
      tile.status.textContent = choice.label || 'Surprise me';
      tile.why.textContent = 'any chapter';
      tile.btn.removeAttribute('aria-label');
      tile.btn.removeAttribute('aria-expanded');
      return;
    }

    tile.ico.textContent = choice.icon || '✦';
    if (open) {
      tile.status.textContent = 'Open';
      tile.why.textContent = '';
      tile.btn.removeAttribute('aria-expanded');
      tile.btn.setAttribute('aria-label', `${choice.icon} chapter, open`);
      return;
    }

    tile.status.textContent = `🔒 ${cost} pts`;
    let why;
    let label = `${choice.icon} chapter, locked, ${cost} points`;
    if (gated) {
      why = `from round ${choice.roundGate}`;
      label += `, available from round ${choice.roundGate}`;
    } else if (canUnlock) {
      why = 'tap to unlock';
      label += ', tap to unlock';
    } else {
      why = `${shortfall} more ${shortfall === 1 ? 'pt' : 'pts'}`;
      label += `, ${shortfall} more ${shortfall === 1 ? 'point' : 'points'} needed`;
    }
    tile.why.textContent = why;
    tile.btn.setAttribute('aria-label', label);

    if (armedHere) tile.btn.setAttribute('aria-expanded', 'true');
    else tile.btn.removeAttribute('aria-expanded');
  }

  function onTile(index) {
    if (!view || busy) return;
    const choice = view.choices && view.choices[index];
    if (!choice) return;
    const mineTurn = view.phase === 'ready' && you === view.turn;

    if (!choice.chapter || choice.open) {
      if (!mineTurn) return;
      pick = choice.id;
      armedUnlock = null;
      render();
      return;
    }
    if (choice.roundLocked || !choice.canUnlock) return;
    if (armedUnlock === choice.id) {
      armedUnlock = null;
      focusNext = `cat-${index}`;
      render();
      return;
    }
    armedUnlock = choice.id;
    focusNext = 'unlock-keep'; // land on the gentle option, never straight on Unlock
    render();
  }

  // ---------- saved list ----------

  function buildSavedList(favourites, enter) {
    if (!favourites.length) {
      const panel = el('div', 'panel gc-empty');
      const art = el('div', 'gc-empty-art', '☆');
      art.setAttribute('aria-hidden', 'true');
      const back = el('button', 'btn green', 'Back to the deck');
      back.type = 'button';
      back.dataset.focus = 'saved-back';
      back.addEventListener('click', () => { tab = 'deck'; focusNext = 'tab-deck'; render(); });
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
      const item = el('li', 'gc-saved-item' + (enter ? ' gc-enter' : ''));
      if (enter) item.style.animationDelay = `${Math.min(index * 45, 320)}ms`;

      const top = el('div', 'gc-saved-top');
      const badge = el('span', 'gc-badge gc-badge-sm');
      badge.append(el('span', 'gc-badge-ico', fav.icon || '✦'));
      const star = el('span', 'gc-saved-star', '★');
      star.setAttribute('aria-hidden', 'true');
      top.append(badge, star);

      const foot = el('div', 'gc-saved-foot');
      if (armedRemove === fav.id) {
        const keep = el('button', 'gc-saved-keep', 'Keep it');
        keep.type = 'button';
        keep.dataset.focus = 'saved-keep';
        keep.addEventListener('click', () => {
          armedRemove = null;
          focusNext = `saved-arm-${index}`;
          render();
        });
        const remove = el('button', 'gc-remove-yes', 'Remove');
        remove.type = 'button';
        remove.dataset.focus = 'saved-remove-yes';
        remove.addEventListener('click', () => {
          if (!view) return;
          armedRemove = null;
          focusNext = 'tab-saved';
          fire({ type: 'favourite', id: fav.id, on: false });
          render();
        });
        foot.append(el('span', 'gc-saved-ask', 'Remove this card?'), keep, remove);
      } else {
        const remove = el('button', 'gc-remove', 'Remove');
        remove.type = 'button';
        remove.dataset.focus = `saved-arm-${index}`;
        remove.addEventListener('click', () => {
          if (!view) return;
          armedRemove = fav.id;
          focusNext = 'saved-keep';
          render();
        });
        foot.append(remove);
      }

      item.append(top, el('p', 'gc-saved-q', String(fav.text ?? '')), foot);
      list.append(item);
    });
    savedWrap.replaceChildren(list);
  }

  // ---------- discard list ----------

  function buildDiscardList(items, names, favSet, enterTop) {
    if (!items.length) {
      const panel = el('div', 'panel gc-empty');
      const art = el('div', 'gc-empty-art', '↺');
      art.setAttribute('aria-hidden', 'true');
      const back = el('button', 'btn green', 'Back to the deck');
      back.type = 'button';
      back.dataset.focus = 'discard-back';
      back.addEventListener('click', () => { tab = 'deck'; focusNext = 'tab-deck'; render(); });
      panel.append(
        art,
        el('h3', 'gc-empty-title', 'Nothing here yet'),
        el('p', 'gc-empty-text', 'Every card you answer or skip lands here, newest first, so you can look back — and save a favourite.'),
        back,
      );
      discardWrap.replaceChildren(panel);
      return;
    }

    const list = el('ul', 'gc-saved-list');
    items.forEach((item, index) => {
      const row = el('li', 'gc-saved-item gc-discard-item' + (enterTop && index === 0 ? ' gc-enter' : ''));
      const top = el('div', 'gc-discard-top');
      const badge = el('span', 'gc-badge gc-badge-sm');
      badge.append(el('span', 'gc-badge-ico', item.icon || '✦'));
      const who = names[item.by] || 'Someone';
      const by = el('span', 'gc-discard-by', `Drawn by ${who}`);
      const flag = el('span', 'gc-discard-flag ' + (item.skipped ? 'is-skip' : 'is-answered'), item.skipped ? 'Skipped' : 'Answered');
      const savedNow = favSet.has(item.id);
      const star = el('button', 'gc-discard-star' + (savedNow ? ' is-saved' : ''), savedNow ? '★ Saved' : '☆ Save');
      star.type = 'button';
      star.dataset.focus = `discard-star-${index}`;
      star.setAttribute('aria-pressed', String(savedNow));
      star.setAttribute('aria-label', savedNow ? 'Saved to favourites' : 'Save to favourites');
      star.addEventListener('click', () => {
        if (!view) return;
        const on = !(Array.isArray(view.favourites) && view.favourites.some(f => f.id === item.id));
        fire({ type: 'favourite', id: item.id, on });
      });
      top.append(badge, by, flag, star);
      row.append(top, el('p', 'gc-saved-q', String(item.text ?? '')));
      list.append(row);
    });
    discardWrap.replaceChildren(list);
  }

  // ---------- deck rendering ----------

  function fillDeck(ctx) {
    const { mine, myName, drawerName, nextName, card, open, favSet, deckHidden, choices } = ctx;
    readyEl.hidden = open;
    openEl.hidden = !open;

    if (!open) {
      shownCard = null;
      clearTimeout(flipTimer);
      flipTimer = 0;

      for (let i = 0; i < catTiles.length; i++) {
        const choice = choices[i];
        if (choice) paintTile(catTiles[i], choice, ctx);
      }

      kickerEl.textContent = mine ? 'A cosy question is waiting' : `The deck is in ${drawerName}’s hands`;
      titleEl.textContent = mine ? 'Pick a chapter' : `${drawerName} is choosing`;
      subEl.textContent = mine
        ? 'Pass a card to earn a point, then spend your points to unlock more chapters for your own draws.'
        : 'You can unlock a chapter for your own draws while you wait.';

      const eff = ctx.eff;
      const unlocking = !!ctx.armedLock;
      unlockEl.hidden = !unlocking;
      if (unlocking) {
        const lockChoice = meta[ctx.armedLock];
        const cost = lockChoice.cost;
        const after = Math.max(0, ctx.points - cost);
        unlockTextEl.textContent = `Unlock ${lockChoice.icon} for ${cost} ${cost === 1 ? 'point' : 'points'}? You’ll have ${after} left.`;
        unlockYesBtn.textContent = `Unlock ${lockChoice.icon} · ${cost} pts`;
        unlockKeepBtn.textContent = 'Not now';
        unlockYesBtn.disabled = busy === 'unlock';
      }

      drawWrap.hidden = !mine || unlocking;
      readyWait.hidden = mine || unlocking;
      readyWaitText.textContent = `${drawerName} is picking from the deck`;

      if (eff) {
        // Keep these fresh even while hidden for the waiting player.
        const drawing = mine && !unlocking && busy === 'draw';
        drawBtn.classList.toggle('is-busy', drawing);
        drawBtn.setAttribute('aria-disabled', String(drawing));
        if (drawing) drawBtn.textContent = 'Drawing…';
        else if (!eff.chapter) drawBtn.textContent = `${eff.icon} Draw a surprise card`;
        else drawBtn.textContent = `Draw from ${eff.icon}`;

        const rawLeft = ctx.remaining[eff.id];
        const left = Number.isFinite(rawLeft) ? Math.max(0, rawLeft) : 0;
        const amount = `${left} ${left === 1 ? 'card' : 'cards'}`;
        remainEl.textContent = eff.chapter ? `${amount} left in ${eff.icon}` : `${amount} in the deck`;
      }
      return;
    }

    // --- a card is face up ---
    openHead.textContent = mine ? `Read it aloud, ${myName}` : `${drawerName} is reading this one`;
    const isNew = shownCard !== card.id;
    const savedNow = favSet.has(card.id);
    const guess = card.guess === true;

    if (isNew) {
      shownCard = card.id;
      badgeIco.textContent = card.icon || '✦';
      questionEl.textContent = String(card.text ?? '');
      cardHint.hidden = !guess;
      cardHint.textContent = guess
        ? (mine
          ? `You ask · ${nextName} guesses first, then you reveal.`
          : `${drawerName} asks · you guess first, then ${drawerName} reveals.`)
        : '';
      favoured = savedNow;

      clearTimeout(flipTimer);
      flipTimer = 0;
      const quiet = prefersReduced() || deckHidden;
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
    } else if (deckHidden && !cardEl.classList.contains('gc-settled')) {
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
      tipEl.textContent = guess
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
        confirmText.textContent = guess
          ? `All revealed? Pass the deck to ${nextName} and earn 1 point.`
          : `Ready for the next one? Pass the deck to ${nextName} and earn 1 point.`;
        yesBtn.className = 'btn green gc-yes';
        yesBtn.textContent = `Pass to ${nextName} →`;
        keepBtn.textContent = 'Not yet';
      } else if (armed === 'skip') {
        confirmText.textContent = 'Swap this card for another? Skipped cards earn no points.';
        yesBtn.className = 'btn gc-yes';
        yesBtn.textContent = 'Skip this card';
        keepBtn.textContent = 'Keep this one';
      }
    } else {
      tipEl.textContent = guess
        ? `This one is about ${drawerName}. Say your guess out loud first — then ${drawerName} reveals the truth.`
        : `Listen, laugh, and answer if you’d like. ${drawerName} will pass the deck when you’re both ready.`;
      controlsEl.hidden = true;
      rowEl.hidden = false;
      confirmEl.hidden = true;
      openWait.hidden = false;
      openWaitText.textContent = guess
        ? `Waiting for ${drawerName}’s big reveal`
        : `Waiting for ${drawerName} to pass the deck`;
    }
  }

  // ---------- saved & discard rendering ----------

  function fillSaved(ctx) {
    const favourites = Array.isArray(view.favourites) ? view.favourites : [];
    const count = favourites.length;
    savedSub.textContent = count ? `${count} ${count === 1 ? 'question' : 'questions'} tucked away for later.` : '';
    savedSub.hidden = count === 0;
    if (!ctx.savedOpen) {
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

  function fillDiscard(ctx) {
    const items = Array.isArray(view.discard) ? view.discard : [];
    const count = items.length;
    discardSub.textContent = count ? `${count} ${count === 1 ? 'card' : 'cards'} left the table — newest first.` : '';
    discardSub.hidden = count === 0;
    if (!ctx.discardOpen) {
      discardSig = null;
      return;
    }
    const idsSig = items.map(it => `${it.id}:${it.by}:${it.skipped ? 1 : 0}`).join('|');
    const favSig = [...ctx.favSet].sort().join(',');
    const sig = `${idsSig}|${favSig}`;
    if (sig === discardSig) return;
    discardSig = sig;
    const enterTop = count > lastDiscardCount;
    lastDiscardCount = count;
    buildDiscardList(items, ctx.names, ctx.favSet, enterTop);
  }

  // ---------- celebration ----------

  function celebrate(choice) {
    if (dead || !choice) return;
    toastEl.textContent = `✨ ${choice.icon} unlocked! ✨`;
    toastEl.hidden = true;
    void toastEl.offsetWidth;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = 0;
      toastEl.hidden = true;
    }, 1900);

    const index = choiceIndex.get(choice.id);
    const tile = index !== undefined ? catTiles[index] : null;
    if (!tile) return;
    tile.btn.classList.remove('is-celebrating');
    void tile.btn.offsetWidth;
    tile.btn.classList.add('is-celebrating');
    clearTimeout(tileTimer);
    tileTimer = setTimeout(() => {
      tileTimer = 0;
      tile.btn.classList.remove('is-celebrating');
    }, 900);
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
    const partnerName = String(names[1 - you] ?? '').trim() || 'Partner';
    const drawerName = String(names[drawer] ?? '').trim() || 'your partner';
    const nextName = String(names[1 - drawer] ?? '').trim() || 'your partner';
    const card = view.phase === 'open' && view.card && typeof view.card.text === 'string' ? view.card : null;
    const open = !!card;
    const choices = Array.isArray(view.choices) ? view.choices : [];
    const favourites = Array.isArray(view.favourites) ? view.favourites : [];
    const discardItems = Array.isArray(view.discard) ? view.discard : [];
    const favSet = new Set(favourites.map(f => f.id));
    const points = Number.isFinite(view.points) ? view.points : 0;
    const partnerPoints = Number.isFinite(view.partnerPoints) ? view.partnerPoints : 0;
    const passed = Number.isFinite(view.passed) ? view.passed : 0;
    const round = Number.isFinite(view.round) ? view.round : Math.floor(passed / 2) + 1;
    const savedOpen = tab === 'saved';
    const discardOpen = tab === 'discard';
    const deckHidden = tab !== 'deck';
    const readyPhase = view.phase === 'ready';

    meta = {};
    choiceIndex = new Map();
    choices.forEach((c, i) => {
      if (c && typeof c.id === 'string') {
        meta[c.id] = c;
        choiceIndex.set(c.id, i);
      }
    });
    if (!catsBuilt && choices.length) buildCats(choices);

    // A pending unlock only makes sense while its chapter is still locked and affordable.
    if (armedUnlock) {
      const target = meta[armedUnlock];
      if (!target || !target.chapter || target.open || target.roundLocked || !target.canUnlock) armedUnlock = null;
    }

    whoText.textContent = open
      ? (mine ? 'Your card' : `${drawerName}’s card`)
      : (mine ? `Your turn, ${myName}` : `${drawerName}’s turn`);
    whoBox.classList.toggle('is-you', mine);

    roundEl.textContent = `Round ${round}`;
    pointsEl.textContent = `You: ${points} ${points === 1 ? 'point' : 'points'}`;
    partnerEl.textContent = `${partnerName}: ${partnerPoints} ${partnerPoints === 1 ? 'point' : 'points'}`;

    tabDeck.setAttribute('aria-selected', String(tab === 'deck'));
    tabSaved.setAttribute('aria-selected', String(savedOpen));
    tabDiscard.setAttribute('aria-selected', String(discardOpen));
    tabDeck.tabIndex = tab === 'deck' ? 0 : -1;
    tabSaved.tabIndex = savedOpen ? 0 : -1;
    tabDiscard.tabIndex = discardOpen ? 0 : -1;
    setCount(savedCount, favourites.length);
    setCount(discardCount, discardItems.length);
    deckPanel.hidden = deckHidden;
    savedPanel.hidden = !savedOpen;
    discardPanel.hidden = !discardOpen;

    const eff = activeChoice();
    const ctx = {
      names, mine, myName, drawerName, nextName, card, open, choices, favSet,
      points, passed, round, readyPhase, eff, effId: eff ? eff.id : ANY,
      deckHidden, savedOpen, discardOpen,
      remaining: view.remaining && typeof view.remaining === 'object' ? view.remaining : {},
      armedLock: armedUnlock,
    };

    fillDeck(ctx);
    fillSaved(ctx);
    fillDiscard(ctx);

    // Keep keyboard focus on its control across re-renders and rebuilt lists.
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
      } else if (v.card.guess) {
        msg = `${name} drew a ${v.card.icon || ''} card: ${v.card.text} Guess ${name}’s answer before it’s revealed.`;
      } else {
        msg = `${name} drew a ${v.card.icon || ''} card: ${v.card.text}`;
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
    tab = TAB_ORDER.includes(next) ? next : 'deck';
    armedRemove = null;
    armedUnlock = null;
    if (moveFocus) focusNext = `tab-${tab}`;
    render();
  }

  function onDraw() {
    if (!view || busy || view.phase !== 'ready' || you !== view.turn) return;
    const choice = activeChoice();
    if (!choice || (choice.chapter && choice.open !== true)) return;
    startBusy('draw');
    fire({ type: 'draw', category: choice.id });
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

  function cancelUnlock() {
    const id = armedUnlock;
    armedUnlock = null;
    const index = id ? choiceIndex.get(id) : undefined;
    focusNext = index !== undefined ? `cat-${index}` : null;
    render();
  }

  function confirmUnlock() {
    if (!view || busy || !armedUnlock) return;
    const target = meta[armedUnlock];
    if (!target || !target.chapter || target.open || target.roundLocked || !target.canUnlock) {
      armedUnlock = null;
      render();
      return;
    }
    const id = target.id;
    armedUnlock = null;
    if (view.phase === 'ready' && you === view.turn) pick = id; // drawer gets it selected
    startBusy('unlock');
    fire({ type: 'unlock', category: id });
    render();
  }

  // ---------- listeners ----------

  drawBtn.addEventListener('click', onDraw);
  favBtn.addEventListener('click', onFav);
  passBtn.addEventListener('click', () => armConfirm('pass'));
  skipBtn.addEventListener('click', () => armConfirm('skip'));
  keepBtn.addEventListener('click', cancelConfirm);
  yesBtn.addEventListener('click', confirmConfirm);
  unlockKeepBtn.addEventListener('click', cancelUnlock);
  unlockYesBtn.addEventListener('click', confirmUnlock);

  tabsEl.addEventListener('click', event => {
    const btn = event.target.closest('[data-tab]');
    if (!btn || btn.dataset.tab === tab) return;
    switchTab(btn.dataset.tab, false);
  });

  tabsEl.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const at = TAB_ORDER.indexOf(tab);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    switchTab(TAB_ORDER[(at + step + TAB_ORDER.length) % TAB_ORDER.length], true);
  });

  // ---------- public lifecycle ----------

  function update(next, info) {
    if (dead || !next || typeof next !== 'object') return;
    if (info && (info.you === 0 || info.you === 1)) you = info.you;

    // An unlock answer can arrive without any change to the turn/card key.
    if (busy === 'unlock') {
      busy = null;
      clearTimeout(busyTimer);
      busyTimer = 0;
    }

    const prev = view;
    const prevPassed = prev && Number.isFinite(prev.passed) ? prev.passed : 0;
    const nextPassed = Number.isFinite(next.passed) ? next.passed : 0;
    const prevDiscard = prev && Array.isArray(prev.discard) ? prev.discard.length : 0;
    const nextDiscard = Array.isArray(next.discard) ? next.discard.length : 0;
    const isReset = !!prev && (nextPassed < prevPassed || nextDiscard < prevDiscard);

    const nextKey = `${next.phase}|${next.turn}|${next.card && next.card.id ? next.card.id : '-'}`;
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
        discardSig = null;
        lastDiscardCount = 0;
        armedUnlock = null;
        armedRemove = null;
        toastEl.hidden = true;
        clearTimeout(toastTimer);
        toastTimer = 0;
        for (const tile of catTiles) tile.btn.classList.remove('is-celebrating');
      }
    }
    if (armedRemove && !(Array.isArray(next.favourites) && next.favourites.some(f => f.id === armedRemove))) {
      armedRemove = null;
    }

    // Chapters that just opened since the previous view get a small celebration.
    const openedBefore = new Set(prev && Array.isArray(prev.choices)
      ? prev.choices.filter(c => c.chapter && c.open).map(c => c.id)
      : []);
    const freshOpen = !isReset && prev && Array.isArray(next.choices)
      ? next.choices.filter(c => c.chapter && c.open && !openedBefore.has(c.id))
      : [];

    view = next;
    render();

    if (changed && view.phase === 'open' && view.card && you === view.turn) {
      // A new card for the drawer: let the card itself take focus so it is read out.
      cardEl.focus({ preventScroll: true });
    }
    if (changed) announce(view);
    if (freshOpen.length) {
      const newest = freshOpen[freshOpen.length - 1];
      celebrate(newest);
      const msg = `Chapter ${newest.icon} unlocked!`;
      if (liveEl.textContent !== msg) liveEl.textContent = msg;
      // The confirm button is gone now: land keyboard focus on the next natural control.
      if (tab === 'deck') {
        const index = choiceIndex.get(newest.id);
        const target = view.phase === 'ready' && you === view.turn
          ? findFocus('draw')
          : (index !== undefined ? findFocus(`cat-${index}`) : null);
        if (target && !target.disabled && target.getClientRects().length) target.focus({ preventScroll: true });
      }
    } else if (!isReset && prev && Number.isFinite(prev.partnerPoints) && Number.isFinite(next.partnerPoints)
      && next.partnerPoints < prev.partnerPoints) {
      const other = String((Array.isArray(next.names) && next.names[1 - you]) || '').trim() || 'Your partner';
      const msg = `${other} spent points to unlock a chapter for their own draws.`;
      if (liveEl.textContent !== msg) liveEl.textContent = msg;
    }
  }

  function destroy() {
    dead = true;
    clearTimeout(busyTimer);
    clearTimeout(flipTimer);
    clearTimeout(popTimer);
    clearTimeout(toastTimer);
    clearTimeout(tileTimer);
    busyTimer = flipTimer = popTimer = toastTimer = tileTimer = 0;
    catTiles = [];
  }

  return { update, destroy };
}
