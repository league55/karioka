// games/cards/game.js — pure rules for the question-card game. Runs only on the host.
// No DOM, no imports: every function here is plain JSON in, plain JSON out.
//
// Flow: ready -> (draw) -> open -> (pass) -> ready for the other player.
// While a card is open the drawer can skip it for a fresh one.
// Either player may save the open card, or a card in the discard pile, to favourites.
//
// Chapters are shown to players by icon only: display names never enter a view. Only
// "Surprise me" (ANY) and the base-open chapter are available to both at first. Every
// player has their own point pool (+1 when they pass a card, nothing for a skip) and
// their own unlocks: a chapter one player unlocks is open only for their own draws, so
// views are per-player. One chapter is also held back until round 6 and never appears
// in a draw before then.
//
// Guessing cards (chapter 'knowme') are questions about the drawer: the drawer asks,
// the partner guesses the drawer's answer first, then the drawer reveals it aloud. The
// view marks them `guess: true` so the UI explains that without naming the chapter.
//
// State is plain JSON. Older saves lack `points`, `unlocked` and `discard`; every read
// and write treats those as zero/empty, and illegal actions never mutate the state.
// A round is both players having passed once: round = floor(passed / 2) + 1.
// The pile order lives only in the host state and never appears in a view.

export const ANY = 'any';

// Internal chapter ids and their icons. Display names are deliberately not part of the
// data model: players only ever see the icon.
export const CATEGORIES = [
  { id: 'memories', icon: '🕰️' },
  { id: 'dreams', icon: '🌠' },
  { id: 'silly', icon: '🎈' },
  { id: 'christmas', icon: '🎄' },
  { id: 'deeper', icon: '💛' },
  { id: 'knowme', icon: '🕵️' },
  { id: 'spicy', icon: '🦊' },
];

// Chapters open from the very first draw; everything else has to be unlocked.
export const START_OPEN = Object.freeze(['christmas']);

// Shared-pool prices for the chapters that are not open at the start.
export const UNLOCK_COSTS = Object.freeze({
  memories: 3,
  dreams: 3,
  silly: 3,
  deeper: 5,
  knowme: 5,
  spicy: 5,
});

export const ROUND_PASSES = 2; // one round = both players have passed once
export const FOX_FROM_ROUND = 6; // the gated chapter is off-limits during rounds 1-5
export const FOX_MIN_PASSED = (FOX_FROM_ROUND - 1) * ROUND_PASSES; // 10 passed cards

const FOX = 'spicy';
const KNOWME = 'knowme';
const VERSION = 2;

// All questions are original and written for this game. Warm and gentle by default;
// the last chapter is bold, flirty and frank for two consenting adults, never degrading
// or pushy. `frank(...)` marks the explicitly sexual cards.
const frank = text => ({ text, explicit: true });

const QUESTIONS = {
  memories: [
    'What was your favourite hiding spot as a child, and what made it feel like yours?',
    'Which smell takes you straight back to being small?',
    'What did you believe about grown-ups that turned out to be wonderfully wrong?',
    'What was the best snow day you can remember?',
    'Who was your first best friend, and what did you two always do together?',
    'What family recipe tastes like home no matter where you eat it?',
    'What memory can still make you laugh out loud for no apparent reason?',
    'What did your bedroom look like when you were ten?',
    'What was the first song you remember loving?',
    'What is the kindest thing a stranger ever did for you?',
    'What did you want to be when you grew up, before anyone asked?',
    'What is your favourite memory of a summer evening?',
    'Who taught you something you still use every week?',
    'What was your favourite book or story as a child?',
    'What was the first thing you loved learning to make?',
    'When did you feel really proud of yourself, even if nobody saw it?',
    'What is the earliest photo of you that you love, and what is happening in it?',
    'What game did you play at family gatherings?',
    'What place has always felt like yours?',
    'What did you do on rainy days when you were young?',
    'What was the first trip you ever took without your family?',
  ],
  dreams: [
    'If we could wake up anywhere next Christmas, where would it be?',
    'If money were no object, what would we do next year?',
    'What skill would you love to wake up knowing tomorrow?',
    'What is a dream you have quietly held onto for years?',
    'It’s an ordinary Tuesday, ten years from now. What does our morning look like?',
    'If we opened a little shop together, what would we sell?',
    'What is one thing on your “someday” list that we could actually do this year?',
    'Where would you want to sit to watch the sunrise?',
    'What kind of pet would suit us best, and what would we name it?',
    'What is a food you would travel a long way to eat again?',
    'If we built a blanket fort for the whole weekend, what would be inside?',
    'What is something you hope we still do together when we are old?',
    'What would you plant in a dream garden?',
    'If you could master one hobby for a year, what would it be?',
    'What does the view look like from your dream window?',
    'What is a small dream you keep putting off, and what is step one?',
    'If we took a whole month off, how would you want to spend it?',
    'What sounds like a perfect rainy weekend for the two of us?',
    'What is something you would love to learn together, even badly?',
    'If you wrote a book, what would it be about?',
    'What is a place from your past that you would love to show me one day?',
    'What would make the next five years feel adventurous?',
    'What is a tradition you would like us to invent?',
    'If someone made a film of our ordinary life, what should the poster look like?',
  ],
  silly: [
    'What is the most ridiculous thing you were absolutely sure was true as a kid?',
    'Which animal would you let text you, and what would its first message say?',
    'Which vegetable would be the worst roommate, and what’s their red flag?',
    'Describe our relationship as a sandwich. What’s on it, and what’s the secret sauce?',
    'What useless superpower would you absolutely abuse for the pettiest reasons?',
    'Your shoes have been keeping a diary. What’s the most embarrassing entry?',
    'What is the most cursed food combination you would still defend to the death?',
    'If you were the star of a cheesy Christmas movie, what would the title be?',
    'You find a very ordinary rock on a walk. What do you name it, and what’s its backstory?',
    'Which chore do you do with the most unnecessary drama?',
    'You get one honest answer from a snowman. What do you ask?',
    'What song plays when you walk in as a very polite villain?',
    'What is the single funniest sound in the world, and can you do an impression?',
    'I need a carnival prize. Which game do you hustle, and what’s your trick?',
    'What is the most useless fact you know, and how do you work it into conversation?',
    'If you were a weather forecast today, what would you be saying?',
    'What is the best costume you have ever worn or wanted to wear?',
    'If we were two kitchen utensils, which one am I, and which one are you?',
    'What is the most dramatic thing you have ever done over a tiny inconvenience?',
    'You can be any age for one week. Which age do you pick, and what’s the first thing you do?',
    'What would the title of your memoir be if it were mostly about snacks?',
    'Which Christmas cookie has the strongest personality, and what’s their catchphrase?',
    'What is an emoji you would use far more if people wouldn’t judge you?',
    'If you were a ghost with one harmless mission, what would you do?',
    'If you could ban one word forever and bring back another, which two would you pick?',
  ],
  christmas: [
    'What is the first thing that makes it feel like Christmas for you?',
    'Which Christmas song always gets an unashamed sing-along from you?',
    'If we could keep one Christmas Eve tradition forever, which would it be?',
    'How do you like your hot chocolate: marshmallows, whipped cream, or cinnamon?',
    'What is the greatest decoration you have ever made or seen?',
    'If you could invite any fictional character to Christmas dinner, who gets the seat by the fire?',
    'What is the cosiest thing about winter that has nothing to do with presents?',
    'Which Christmas movie would you happily rewatch every year?',
    'If we lived inside a snow globe, what would your house look like?',
    'Which reindeer would you trust to house-sit for a week?',
    'What would a perfect “nothing to do” Christmas day look like?',
    'How would you decorate our front door for Christmas?',
    'What is the best Christmas gift you have received that cost almost nothing?',
    'If you could send a Christmas card to anyone who once helped you, who would it be?',
    'What would our gingerbread house look like if we built one with no rules?',
    'What do you think the North Pole workshop smells like?',
    'If a team of elves offered to take one Christmas chore off your hands, which would it be?',
    'What colour should Christmas lights be, and how passionately will you defend your choice?',
    'If we were snowed in for a whole day with no power, how would we make it merry?',
  ],
  deeper: [
    'When do you feel most completely yourself around me?',
    'What is a small thing I do that makes you feel cared for?',
    'What is a part of your story that you are glad shaped you?',
    'When have you felt bravest, and what helped you get there?',
    'What does “home” mean to you now?',
    'What are you most grateful for from this past year?',
    'What is a part of yourself you have learned to love?',
    'What do you need most when you have had a hard day?',
    'When did you feel really seen by someone?',
    'What kind of old person do you hope to become?',
    'What is something you are proud of that took years to build?',
    'When do you feel most at peace?',
    'What is a lesson you would pass on to a younger friend?',
    'What is an ordinary ritual with me that you would miss the most?',
    'What do you need more of this season: rest, play, quiet, or company?',
    'What is one way I could make your day lighter this week?',
  ],
  knowme: [
    'What is my go-to comfort meal after a long day?',
    'Which emoji do I use far too much?',
    'What is the first thing I do on a day off?',
    'What was my favourite subject at school?',
    'What is my most-used phrase at home?',
    'What is my favourite way to spend a rainy Sunday?',
    'If I could only eat one dessert forever, what would it be?',
    'What was my dream job when I was seven?',
    'How do I take my tea or coffee?',
    'What is the one food I am worst at sharing?',
    'Which chore do I secretly not mind doing?',
    'What is my most controversial food opinion?',
    'If I won a small lottery, what would I buy first?',
    'What was my very first impression of you?',
    'What am I most likely to be late for?',
    'What does my ideal date night look like?',
    'What is the fastest way to make me laugh?',
    'Which piece of my clothing will I never throw away?',
    'What is my guilty-pleasure show or film?',
    'Which of my habits would drive a new roommate mad?',
    'What is my snack of choice at the cinema?',
    'What is my signature move on the dance floor?',
    'Which three things would I pack for a desert island?',
    'Which mug do I always reach for first?',
    'What is my most irrational pet peeve?',
  ],
  spicy: [
    'What is the most attractive thing I do without even noticing?',
    'What’s the boldest place you’d dare to kiss me?',
    frank('What’s something you want me to do to you in bed that we haven’t tried yet?'),
    'What’s your favourite way to be kissed?',
    frank('What turns you on faster than it probably should?'),
    'Where in our home is the best spot for a stolen kiss?',
    'Which is more tempting: waking you with kisses, or being ready for you when you walk through the door?',
    'What outfit of mine makes you look twice?',
    frank('How do you like to be taken to bed: slowly teased or quickly undone?'),
    'What makes you feel most wanted by me?',
    frank('What is your favourite part of my body to kiss, and where would you go next?'),
    'If we cancelled tonight’s plans, how would the evening go?',
    frank('What sound do I make that turns you on?'),
    'What do I do with my hands that you find distracting?',
    frank('What position do you want to try with me first?'),
    'How would you plan a slow, no-alarm morning for the two of us?',
    frank('What’s the sexiest thing I can whisper to you when we’re in bed?'),
    frank('What’s a touch that always puts you in the mood?'),
    'What’s a small thing I do that makes you want to kiss me?',
    frank('What part of my body do you think about most when we’re apart?'),
    frank('What’s a word or tone of voice that gets you going?'),
    'What’s a song that puts you in a flirtatious mood?',
    frank('If you had a whole hour to do whatever you wanted with me, how would you start?'),
    'What’s the most romantic surprise you’d love me to plan?',
    frank('What do you want me to do with my hands tonight?'),
    frank('What’s a fantasy about the two of us you’d love to make real?'),
    'What should I wear tonight to make it impossible for you to concentrate?',
    frank('What’s something playful you’d love to try in bed, just for fun?'),
    frank('Where is the wildest place you’d love to fool around with me?'),
    frank('What is the one thing I do in bed that you hope I never stop doing?'),
  ],
};

export const CARDS = Object.freeze(
  CATEGORIES.flatMap(({ id: cat }) =>
    QUESTIONS[cat].map((entry, i) => {
      const text = typeof entry === 'string' ? entry : entry.text;
      return Object.freeze({
        id: `${cat}-${String(i + 1).padStart(2, '0')}`,
        cat,
        text,
        explicit: typeof entry === 'object' && entry.explicit === true,
      });
    }),
  ),
);

const CARD_BY_ID = Object.freeze(Object.fromEntries(CARDS.map(c => [c.id, c])));
const ALL_IDS = CARDS.map(c => c.id);
const CAT_ICON = Object.fromEntries(CATEGORIES.map(c => [c.id, c.icon]));
const CHAPTER_IDS = new Set(CATEGORIES.map(c => c.id));
const PAID_IDS = new Set(Object.keys(UNLOCK_COSTS));
const CAT_SIZES = Object.fromEntries(
  CATEGORIES.map(c => [c.id, CARDS.filter(card => card.cat === c.id).length]),
);
const NON_FOX_TOTAL = ALL_IDS.filter(id => CARD_BY_ID[id].cat !== FOX).length;

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isCardId = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(CARD_BY_ID, id);

// The card kept on the host state, and the name-free card shapes that go into a view.
const stateCard = id => ({ id, cat: CARD_BY_ID[id].cat, text: CARD_BY_ID[id].text });
const iconCard = id => ({
  id,
  icon: CAT_ICON[CARD_BY_ID[id].cat],
  text: CARD_BY_ID[id].text,
});

// Older saves may not have the newer fields; readers treat them as zero/empty.
const passesOf = s => (Number.isInteger(s.rounds) && s.rounds > 0 ? s.rounds : 0);

// Points and unlocks are per player, indexed by who (0 or 1). A save from the previous
// version has neither field at all, so both default to zero/empty per player.
const pointsOf = (s, who) => {
  const raw = Array.isArray(s.points) ? s.points[who] : 0;
  return Number.isInteger(raw) && raw > 0 ? raw : 0;
};
const skipsOf = s => (Number.isInteger(s.skips) && s.skips > 0 ? s.skips : 0);
const discardOf = s => (Array.isArray(s.discard) ? s.discard : []);
const unlockedOf = (s, who) => {
  const raw = Array.isArray(s.unlocked) && Array.isArray(s.unlocked[who]) ? s.unlocked[who] : [];
  const out = [];
  for (const id of raw) {
    if (PAID_IDS.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
};
const roundOf = passes => Math.floor(passes / ROUND_PASSES) + 1;
const foxBanned = s => passesOf(s) < FOX_MIN_PASSED;
// Base-open chapters are open to both; a paid unlock only opens the chapter for the
// player who bought it.
const isOpenFor = (s, who, cat) => START_OPEN.includes(cat) || unlockedOf(s, who).includes(cat);

// Only called on the success path of a mutating action, so a rejected action never
// alters an old save by quietly adding the new fields.
function ensureExtras(state) {
  state.points = [pointsOf(state, 0), pointsOf(state, 1)];
  state.unlocked = [unlockedOf(state, 0), unlockedOf(state, 1)];
  if (!Array.isArray(state.discard)) state.discard = [];
}

// rnd is expected to return a number in [0, 1); clamp anyway so a bad rnd can never hang.
function randInt(r, n) {
  const x = Math.floor(Number(r()) * n);
  return Number.isFinite(x) ? Math.min(n - 1, Math.max(0, x)) : 0;
}

function shuffle(list, r) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(r, i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Refill the pile from the whole deck. `excludeId` keeps a just-skipped card out of
// the refill so it can never be handed straight back; the caller returns it to the
// bottom of the pile afterwards.
function refill(state, excludeId) {
  const pool = excludeId ? ALL_IDS.filter(id => id !== excludeId) : ALL_IDS;
  state.pile = shuffle(pool.slice(), Math.random);
}

function takeNext(state, category, excludeId) {
  const banned = foxBanned(state);
  const fits = id => {
    const card = CARD_BY_ID[id];
    if (!card) return false;
    if (banned && card.cat === FOX) return false;
    return category === ANY || card.cat === category;
  };
  let at = state.pile.findIndex(fits);
  if (at === -1) {
    refill(state, excludeId);
    at = state.pile.findIndex(fits);
  }
  return at === -1 ? null : state.pile.splice(at, 1)[0];
}

/** Creates a plain JSON game state. names = [host, guest]; rnd defaults to Math.random. */
export function newGame(names, rnd = Math.random) {
  const r = typeof rnd === 'function' ? rnd : Math.random;
  const given = Array.isArray(names) ? names : [];
  const clean = i => {
    const s = String(given[i] ?? '').trim();
    return s || (i === 0 ? 'Host' : 'Guest');
  };
  return {
    v: VERSION,
    names: [clean(0), clean(1)],
    turn: r() < 0.5 ? 0 : 1,
    phase: 'ready',
    category: ANY,
    card: null,
    pile: shuffle(ALL_IDS.slice(), r),
    favourites: [],
    rounds: 0,
    skips: 0,
    points: [0, 0],
    unlocked: [[], []],
    discard: [],
  };
}

function applyFavourite(state, action) {
  const { id, on } = action;
  if (!isCardId(id) || typeof on !== 'boolean') return false;
  if (!Array.isArray(state.favourites)) return false;
  const saved = state.favourites.includes(id);
  if (on) {
    // The open card, or any card that has already left the table, may be saved.
    const onTable = !!state.card && state.card.id === id;
    const discarded = discardOf(state).some(rec => isObj(rec) && rec.id === id);
    if (!onTable && !discarded) return false;
    if (!saved) {
      ensureExtras(state);
      state.favourites.push(id);
    }
  } else if (saved) {
    state.favourites = state.favourites.filter(x => x !== id);
  }
  // Idempotent: asking for a state that already holds is allowed and changes nothing.
  return true;
}

function applyUnlock(state, who, action) {
  const cat = action.category;
  if (typeof cat !== 'string' || !CHAPTER_IDS.has(cat)) return false;
  if (isOpenFor(state, who, cat)) return false; // base-open or already unlocked by them
  const cost = UNLOCK_COSTS[cat];
  if (!Number.isFinite(cost)) return false;
  if (cat === FOX && foxBanned(state)) return false; // closed for the first 5 rounds
  const points = pointsOf(state, who); // only the acting player's own points
  if (points < cost) return false;
  ensureExtras(state);
  state.points[who] = points - cost;
  state.unlocked[who] = [...unlockedOf(state, who), cat];
  return true;
}

/** Applies an action for player `who` (0 or 1). Mutates and returns true, or false if illegal. */
export function apply(state, who, action) {
  if (!isObj(state) || (who !== 0 && who !== 1) || !isObj(action)) return false;
  if (state.turn !== 0 && state.turn !== 1) return false;
  if (!Array.isArray(state.pile) || !Array.isArray(state.favourites)) return false;
  if (state.phase !== 'ready' && state.phase !== 'open') return false;

  const type = action.type;

  // Either player may save favourites; either player may unlock with their own points.
  if (type === 'favourite') return applyFavourite(state, action);
  if (type === 'unlock') return applyUnlock(state, who, action);

  if (who !== state.turn) return false;

  if (state.phase === 'ready') {
    if (type !== 'draw') return false;
    const cat = action.category;
    if (typeof cat !== 'string') return false;
    if (cat !== ANY) {
      if (!CHAPTER_IDS.has(cat)) return false;
      if (!isOpenFor(state, who, cat)) return false; // only their own unlocks count
      if (cat === FOX && foxBanned(state)) return false; // held back until round 6
    }
    if (state.card !== null) return false;
    const id = takeNext(state, cat, null);
    if (!id) return false;
    ensureExtras(state);
    state.category = cat;
    state.card = stateCard(id);
    state.phase = 'open';
    return true;
  }

  // open phase
  if (!state.card || !isCardId(state.card.id)) return false;
  if (state.category !== ANY && !CHAPTER_IDS.has(state.category)) return false;

  if (type === 'pass') {
    ensureExtras(state);
    state.discard.push({ id: state.card.id, by: state.turn, skipped: false });
    state.rounds = passesOf(state) + 1;
    state.points[state.turn] = pointsOf(state, state.turn) + 1; // the passer earns it
    state.card = null;
    state.phase = 'ready';
    state.turn = 1 - state.turn;
    return true;
  }

  if (type === 'skip') {
    const previous = state.card;
    let cat = state.category;
    // A save from the previous version might hold a card from a chapter that is now
    // closed (or the round-gated chapter before round 6). Skips stay playable: they
    // fall back to the surprise pool instead of drawing from a chapter that is shut.
    if (cat !== ANY && (!isOpenFor(state, state.turn, cat) || (cat === FOX && foxBanned(state)))) cat = ANY;
    const id = takeNext(state, cat, previous.id);
    if (!id) return false;
    ensureExtras(state);
    state.category = cat;
    state.pile.push(previous.id); // skipped cards go to the bottom of the pile, never lost
    state.card = stateCard(id);
    state.skips = skipsOf(state) + 1;
    state.discard.push({ id: previous.id, by: state.turn, skipped: true });
    return true;
  }

  return false;
}

/**
 * What player `who` may see. The pile order never leaves the host: only counts, the
 * open card, favourite cards, the discard log and icon-only chapter metadata come
 * through. No chapter name, tagline or other identifying wording is ever included.
 * Views are per-player: each player sees their own points and locks, plus the
 * partner's point total. Shared table state (card, discard, favourites) is the same.
 */
export function view(state, who) {
  if (who !== 0 && who !== 1) return null;
  if (!isObj(state)) return null;

  const rawNames = Array.isArray(state.names) ? state.names : [];
  const names = [0, 1].map(i => String(rawNames[i] ?? '').trim() || (i ? 'Guest' : 'Host'));

  const passed = passesOf(state);
  const round = roundOf(passed);
  const points = pointsOf(state, who);
  const partnerPoints = pointsOf(state, 1 - who);
  const banned = passed < FOX_MIN_PASSED;
  const unlocked = unlockedOf(state, who);

  const open = state.phase === 'open' && state.card && isCardId(state.card.id);
  const card = open
    ? { ...iconCard(state.card.id), guess: CARD_BY_ID[state.card.id].cat === KNOWME }
    : null;

  const favourites = [];
  const seen = new Set();
  for (const id of Array.isArray(state.favourites) ? state.favourites : []) {
    if (isCardId(id) && !seen.has(id)) {
      seen.add(id);
      favourites.push(iconCard(id));
    }
  }

  // Newest first. Only icon/text/who/skipped leave the host; never a chapter name.
  const discard = [];
  const log = discardOf(state);
  for (let i = log.length - 1; i >= 0; i--) {
    const rec = log[i];
    if (!isObj(rec) || !isCardId(rec.id)) continue;
    discard.push({
      ...iconCard(rec.id),
      by: rec.by === 1 ? 1 : 0,
      skipped: rec.skipped === true,
    });
  }

  // Chooser metadata: "Surprise me" first, then each chapter as an icon plus this
  // player's own lock state. No label or tagline is attached to a chapter.
  const choices = [{ id: ANY, icon: '✨', label: 'Surprise me', chapter: false }];
  for (const c of CATEGORIES) {
    const base = START_OPEN.includes(c.id);
    const opened = base || unlocked.includes(c.id);
    const cost = UNLOCK_COSTS[c.id] ?? 0;
    const roundGate = c.id === FOX ? FOX_FROM_ROUND : 0;
    const roundLocked = roundGate > 0 && round < roundGate;
    choices.push({
      id: c.id,
      icon: c.icon,
      chapter: true,
      open: opened,
      cost,
      base,
      roundGate,
      roundLocked,
      canUnlock: !opened && !roundLocked && points >= cost,
    });
  }

  // The remembered choice only counts if it can still be drawn directly.
  let category = ANY;
  if (state.category !== ANY) {
    const choice = choices.find(c => c.chapter && c.id === state.category);
    if (choice && choice.open && !(choice.id === FOX && banned)) category = choice.id;
  }

  // Cards per chapter that can still be drawn before a shuffle is needed. While the
  // gated chapter is closed its cards are not counted at all (they cannot be drawn).
  const counts = { [ANY]: 0 };
  for (const c of CATEGORIES) counts[c.id] = 0;
  for (const id of Array.isArray(state.pile) ? state.pile : []) {
    const cardDef = CARD_BY_ID[id];
    if (!cardDef) continue;
    if (banned && cardDef.cat === FOX) continue;
    counts[cardDef.cat] += 1;
    counts[ANY] += 1;
  }
  const remaining = { [ANY]: counts[ANY] || (banned ? NON_FOX_TOTAL : ALL_IDS.length) };
  for (const c of CATEGORIES) {
    if (banned && c.id === FOX) remaining[c.id] = 0;
    else remaining[c.id] = counts[c.id] || CAT_SIZES[c.id];
  }

  return {
    v: state.v,
    names,
    turn: state.turn === 1 ? 1 : 0,
    phase: open ? 'open' : 'ready',
    category,
    card,
    choices,
    favourites,
    discard,
    remaining,
    round,
    passed,
    skips: skipsOf(state),
    points,
    partnerPoints,
  };
}
