// games/cards/game.js — pure rules for the question-card game. Runs only on the host.
// No DOM, no imports: every function here is plain JSON in, plain JSON out.
//
// Flow: ready -> (draw) -> open -> (pass) -> ready for the other player.
// While a card is open the drawer can skip it for a fresh one from the same chapter.
// Either player may save the open card to the shared favourites list at any time.
//
// "How well do you know me?" cards are questions about the drawer: the drawer asks,
// the partner guesses the drawer's answer first, then the drawer reveals it aloud.
// "Spicy" cards are for consenting adult partners; some are flagged `explicit`.
//
// No secret is player-specific here, but the pile order lives only in the host state
// and never appears in a view.

export const ANY = 'any';

export const CATEGORIES = [
  { id: 'memories', label: 'Memories', icon: '🕰️', tagline: 'Where we’ve been' },
  { id: 'dreams', label: 'Dreams', icon: '🌠', tagline: 'Where we’re going' },
  { id: 'silly', label: 'Silly', icon: '🎈', tagline: 'Just for giggles' },
  { id: 'christmas', label: 'Christmas', icon: '🎄', tagline: 'Mistletoe & cocoa' },
  { id: 'deeper', label: 'Deeper', icon: '💛', tagline: 'Heart to heart' },
  { id: 'knowme', label: 'How well do you know me?', icon: '🕵️', tagline: 'You ask, they guess' },
  { id: 'spicy', label: 'Spicy', icon: '🌶️', tagline: 'After dark, for two' },
];

// What the category chooser offers: "Surprise me" first, then the seven chapters.
export const CHOICES = [
  { id: ANY, label: 'Surprise me', icon: '✨', tagline: 'A little of everything' },
  ...CATEGORIES,
];

// All questions are original and written for this game. Warm and gentle by default;
// Spicy is bold, flirty and frank for two consenting adults, never degrading or pushy.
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
const CAT_IDS = new Set(CATEGORIES.map(c => c.id));
const CAT_SIZES = Object.fromEntries(
  CATEGORIES.map(c => [c.id, CARDS.filter(card => card.cat === c.id).length]),
);
const VERSION = 1;

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isCardId = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(CARD_BY_ID, id);
const cardOf = id => ({ id, cat: CARD_BY_ID[id].cat, text: CARD_BY_ID[id].text });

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
  const fits = id => category === ANY || CARD_BY_ID[id].cat === category;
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
  };
}

function applyFavourite(state, action) {
  const { id, on } = action;
  if (!isCardId(id) || typeof on !== 'boolean') return false;
  if (!Array.isArray(state.favourites)) return false;
  const saved = state.favourites.includes(id);
  if (on) {
    // Only the card currently on the table may be saved.
    if (!state.card || state.card.id !== id) return false;
    if (!saved) state.favourites.push(id);
  } else if (saved) {
    state.favourites = state.favourites.filter(x => x !== id);
  }
  // Idempotent: asking for a state that already holds is allowed and changes nothing.
  return true;
}

/** Applies an action for player `who` (0 or 1). Mutates and returns true, or false if illegal. */
export function apply(state, who, action) {
  if (!isObj(state) || (who !== 0 && who !== 1) || !isObj(action)) return false;
  if (state.turn !== 0 && state.turn !== 1) return false;
  if (!Array.isArray(state.pile) || !Array.isArray(state.favourites)) return false;

  // Saving and unsaving are open to both players in either phase.
  if (action.type === 'favourite') return applyFavourite(state, action);

  if (who !== state.turn) return false;

  if (state.phase === 'ready') {
    if (action.type !== 'draw') return false;
    const cat = action.category;
    if (cat !== ANY && !CAT_IDS.has(cat)) return false;
    if (state.card !== null) return false;
    const id = takeNext(state, cat, null);
    if (!id) return false;
    state.category = cat;
    state.card = cardOf(id);
    state.phase = 'open';
    return true;
  }

  if (state.phase === 'open') {
    if (!state.card || !isCardId(state.card.id)) return false;
    if (state.category !== ANY && !CAT_IDS.has(state.category)) return false;

    if (action.type === 'pass') {
      state.card = null;
      state.phase = 'ready';
      state.turn = 1 - state.turn;
      state.rounds += 1;
      return true;
    }

    // Skipping is always allowed for the drawer, on every card including Spicy ones.
    if (action.type === 'skip') {
      const previous = state.card;
      const id = takeNext(state, state.category, previous.id);
      if (!id) return false;
      state.pile.push(previous.id); // skipped cards go to the bottom of the pile, never lost
      state.card = cardOf(id);
      state.skips += 1;
      return true;
    }
  }

  return false;
}

/**
 * What player `who` may see. The pile order never leaves the host: only counts,
 * the open card, and the saved favourites come through. Both players see the same
 * table (there are no per-player secrets in this game).
 */
export function view(state, who) {
  if (who !== 0 && who !== 1) return null;
  if (!isObj(state)) return null;

  const rawNames = Array.isArray(state.names) ? state.names : [];
  const names = [0, 1].map(i => String(rawNames[i] ?? '').trim() || (i ? 'Guest' : 'Host'));

  const open = state.phase === 'open' && state.card && isCardId(state.card.id);
  const card = open ? cardOf(state.card.id) : null;

  const favourites = [];
  const seen = new Set();
  for (const id of Array.isArray(state.favourites) ? state.favourites : []) {
    if (isCardId(id) && !seen.has(id)) {
      seen.add(id);
      favourites.push(cardOf(id));
    }
  }

  // Counts per chapter that can still be drawn before a shuffle is needed.
  // When a chapter's cards are used up the next draw refills from the full deck,
  // so the count falls back to the size of the chapter rather than showing zero.
  const counts = { [ANY]: 0 };
  for (const c of CATEGORIES) counts[c.id] = 0;
  for (const id of Array.isArray(state.pile) ? state.pile : []) {
    if (!isCardId(id)) continue;
    counts[CARD_BY_ID[id].cat] += 1;
    counts[ANY] += 1;
  }
  const remaining = { [ANY]: counts[ANY] || ALL_IDS.length };
  for (const c of CATEGORIES) remaining[c.id] = counts[c.id] || CAT_SIZES[c.id];

  return {
    v: state.v,
    names,
    turn: state.turn === 1 ? 1 : 0,
    phase: open ? 'open' : 'ready',
    category: state.category === ANY || CAT_IDS.has(state.category) ? state.category : ANY,
    card,
    choices: CHOICES.map(c => ({ ...c })),
    favourites,
    remaining,
    rounds: Number.isFinite(state.rounds) ? state.rounds : 0,
    skips: Number.isFinite(state.skips) ? state.skips : 0,
  };
}
